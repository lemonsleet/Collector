/**
 * Minimal in-process change bus.
 *
 * Repositories live below the UI and must not import Zustand. They announce
 * "items changed" here; the feed store subscribes once and reloads, so an
 * enrich job that finishes while the user is on another screen still updates
 * the list without polling.
 */
export type ItemsChangedListener = () => void;

const listeners = new Set<ItemsChangedListener>();

export function notifyItemsChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeItemsChanged(listener: ItemsChangedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
