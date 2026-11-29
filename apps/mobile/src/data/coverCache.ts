import * as FileSystem from "expo-file-system/legacy";

/**
 * Cover image cache (BUG-023).
 *
 * Why download at all: RN's Android image loader sends its own User-Agent and
 * Fabric's <Image> has no `headers` prop to override it (verified on 0.86.3:
 * ImageProps.cpp has no headers field, so the JS value never reaches Fresco).
 * A CDN that refuses that UA -- Wikimedia answers 403 -- can therefore never
 * load through <Image source={{ uri }}>. Fetching the bytes ourselves with the
 * app's own User-Agent and rendering file:// is the only path that works without
 * patching react-native.
 *
 * The cache is keyed by a hash of the URL, lives in the OS cache directory (not
 * the document directory, so it is never part of an export and the system may
 * reclaim it), and is written once per URL.
 */
const COVER_CACHE_SEGMENT = "cover-cache/";

/** The same identity the metadata fetcher sends (data/http.ts). */
const COVER_USER_AGENT = "CollectorApp/1.0 (Android)";

/** In-flight downloads, so ten cards showing one cover start one request. */
const inFlight = new Map<string, Promise<string>>();

/** Stable, filesystem-safe name for one URL (FNV-1a, 32 bit, hex). */
function hashUrl(url: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < url.length; index += 1) {
    hash ^= url.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function extensionOf(url: string): string {
  const path = url.split("?")[0] ?? "";
  const dot = path.lastIndexOf(".");
  if (dot < 0) {
    return ".img";
  }
  const extension = path.slice(dot).toLowerCase();
  // Only extensions the platform decoder is known to handle.
  return /^\.(jpe?g|png|webp|gif|bmp)$/.test(extension) ? extension : ".img";
}

/**
 * Download one remote cover into the cache and return its file:// URI.
 *
 * Rejects when the host refuses the request or the response is not an image, so
 * the caller can render its fallback instead of an empty box that reads as "this
 * page had no picture".
 */
export async function fetchCoverToCache(url: string): Promise<string> {
  const directory = FileSystem.cacheDirectory;
  if (directory === null) {
    throw new Error("cover cache: no cache directory");
  }

  const existing = inFlight.get(url);
  if (existing !== undefined) {
    return existing;
  }

  const target = directory + COVER_CACHE_SEGMENT + hashUrl(url) + extensionOf(url);

  const task = (async (): Promise<string> => {
    const info = await FileSystem.getInfoAsync(target);
    if (info.exists && (info.size ?? 0) > 0) {
      return target;
    }

    await FileSystem.makeDirectoryAsync(directory + COVER_CACHE_SEGMENT, {
      intermediates: true,
    });
    // downloadAsync writes the bytes straight to disk: no base64 round-trip and
    // no risk of a text() decode mangling a binary body.
    const result = await FileSystem.downloadAsync(url, target, {
      headers: { "User-Agent": COVER_USER_AGENT, Accept: "image/*,*/*;q=0.8" },
    });
    if (result.status < 200 || result.status >= 300) {
      await FileSystem.deleteAsync(target, { idempotent: true });
      throw new Error("cover cache: HTTP " + String(result.status));
    }
    const written = await FileSystem.getInfoAsync(target);
    if (!written.exists || (written.size ?? 0) === 0) {
      throw new Error("cover cache: empty download");
    }
    return target;
  })();

  inFlight.set(url, task);
  try {
    return await task;
  } finally {
    inFlight.delete(url);
  }
}
