import type { Item } from "@collector/core";
import { useCallback, useEffect, useRef, useState } from "react";

import { listInvalidItemIds, type FeedPage } from "../../data/itemRepo";

/** Same page size as the Feed, so every list scrolls identically. */
export const ITEM_PAGE_SIZE = 50;

export interface PagedItemsState {
  readonly items: readonly Item[];
  readonly invalidIds: ReadonlySet<string>;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly loadMoreFailed: boolean;
  readonly atEnd: boolean;
  readonly error: string | null;
  /** Re-read the first page (focus, change bus, pull-to-refresh equivalent). */
  readonly reload: () => Promise<void>;
  readonly loadMore: () => Promise<void>;
}

/**
 * One cursor-paged list of items, shared by the 归档 page and the tag page.
 *
 * The screen supplies only the loader; everything else (the +1 has-more probe,
 * invalid-mark batching, append-without-duplicates, retryable footer) is the same
 * as the Feed, so the three lists cannot drift apart. A change of `key` restarts
 * paging, which is exactly what "another tag" or "another archive state" means.
 */
export function usePagedItems(
  key: string,
  loader: (cursor: string | null) => Promise<FeedPage>,
): PagedItemsState {
  const [items, setItems] = useState<readonly Item[]>([]);
  const [invalidIds, setInvalidIds] = useState<ReadonlySet<string>>(new Set<string>());
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The loader is rebuilt on every render by the caller; keeping it in a ref
  // stops the callbacks below from being re-created on each of those rebuilds.
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  // Guards a page that lands after the key changed (tag A -> tag B).
  const generation = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const current = ++generation.current;
    try {
      const page = await loaderRef.current(null);
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      if (current !== generation.current) {
        return;
      }
      setItems(page.items);
      setInvalidIds(invalid);
      setNextCursor(page.nextCursor);
      setLoadMoreFailed(false);
      setError(null);
    } catch (cause) {
      if (current !== generation.current) {
        return;
      }
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (current === generation.current) {
        setLoading(false);
      }
    }
  }, []);

  const loadMore = useCallback(async (): Promise<void> => {
    if (nextCursor === null || loadingMore) {
      return;
    }
    const current = generation.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await loaderRef.current(nextCursor);
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      if (current !== generation.current) {
        return;
      }
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setInvalidIds((previous) => {
        const merged = new Set(previous);
        for (const id of invalid) {
          merged.add(id);
        }
        return merged;
      });
      setNextCursor(page.nextCursor);
    } catch {
      if (current === generation.current) {
        setLoadMoreFailed(true);
      }
    } finally {
      if (current === generation.current) {
        setLoadingMore(false);
      }
    }
  }, [loadingMore, nextCursor]);

  useEffect(() => {
    setLoading(true);
    setItems([]);
    setInvalidIds(new Set<string>());
    setNextCursor(null);
    setLoadMoreFailed(false);
    setError(null);
    void reload();
  }, [key, reload]);

  return {
    items,
    invalidIds,
    loading,
    loadingMore,
    loadMoreFailed,
    atEnd: nextCursor === null,
    error,
    reload,
    loadMore,
  };
}
