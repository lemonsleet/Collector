import {
  BilibiliError,
  fetchAnonymousFavoritePage,
  fetchFavoritePageWithFolder,
  isBilibiliFolderPrivate,
  resolveBilibiliFolderLink,
  type BilibiliFolderPage,
} from "@collector/core";

import { readBilibiliAccount } from "../platform/secureStore";
import { appHttpClient } from "./http";

/**
 * Preview step for the paste-a-link import (IMPORT-BILIBILI §7.3).
 *
 * A public folder is read anonymously. Only when Bilibili says the folder is
 * not public does this fall back to an already stored QR session (the advanced
 * path kept for private folders). No item or cursor is written here.
 */
export type BilibiliFolderPreviewAccess = "anonymous" | "authenticated";

export interface BilibiliFolderPreview {
  readonly mediaId: string;
  /** Folder title from the API; null when the payload had no info block. */
  readonly title: string | null;
  /** media_count when known; otherwise the number of items seen on page 1. */
  readonly mediaCount: number;
  /** False when the API gave no info block and more pages exist. */
  readonly countKnown: boolean;
  readonly hasMore: boolean;
  readonly firstPageCount: number;
  readonly access: BilibiliFolderPreviewAccess;
  /** Folder URL used to open Bilibili manually; null for a bare media id. */
  readonly sourceUrl: string | null;
}

export async function previewBilibiliFolder(
  input: string,
  http = appHttpClient,
): Promise<BilibiliFolderPreview> {
  const resolved = await resolveBilibiliFolderLink(input, http);

  try {
    const page = await fetchAnonymousFavoritePage(resolved.mediaId, http, 1);
    return toPreview(resolved.mediaId, resolved.url, page, "anonymous");
  } catch (cause) {
    if (!isBilibiliFolderPrivate(cause)) {
      throw cause;
    }

    const account = await readBilibiliAccount();
    if (account === null || account.authState !== "connected") {
      throw cause;
    }

    try {
      const page = await fetchFavoritePageWithFolder(
        http,
        account.credentials,
        resolved.mediaId,
        1,
      );
      return toPreview(resolved.mediaId, resolved.url, page, "authenticated");
    } catch (signedCause) {
      // An expired session or a folder the signed-in account cannot read must
      // not surface as "logged out": the call site asks the user to make the
      // folder public instead of opening the QR screen.
      if (
        signedCause instanceof BilibiliError &&
        (signedCause.kind === "unauthorized" || signedCause.kind === "api")
      ) {
        throw cause;
      }
      throw signedCause;
    }
  }
}

function toPreview(
  mediaId: string,
  sourceUrl: string | null,
  page: BilibiliFolderPage,
  access: BilibiliFolderPreviewAccess,
): BilibiliFolderPreview {
  const folder = page.folder;
  const firstPageCount = page.items.length;
  const mediaCount =
    folder === null ? firstPageCount : Math.max(Math.max(0, folder.mediaCount), firstPageCount);
  return {
    mediaId,
    title: folder?.title ?? null,
    mediaCount,
    countKnown: folder !== null || !page.hasMore,
    hasMore: page.hasMore,
    firstPageCount,
    access,
    sourceUrl,
  };
}
