import * as FileSystem from "expo-file-system/legacy";

/**
 * Images are copied into the app-private directory the moment a share arrives
 * (ARCHITECTURE 4.1 rule 4): the content:// grant can be revoked later.
 */
const COVERS_DIR_SEGMENT = "covers/";

const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "image/bmp": ".bmp",
  "image/avif": ".avif",
};

const ALLOWED_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".heic",
  ".heif",
  ".bmp",
  ".avif",
];

function documentsDirectory(): string {
  const dir = FileSystem.documentDirectory;
  if (dir === null) {
    throw new Error("document directory unavailable");
  }
  return dir;
}

function extensionOf(fileName: string | null | undefined): string {
  if (fileName === null || fileName === undefined) {
    return "";
  }
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) {
    return "";
  }
  const extension = fileName.slice(dot).toLowerCase();
  return ALLOWED_EXTENSIONS.includes(extension) ? extension : "";
}

export interface ImageCopyOptions {
  readonly fileName?: string | null;
  readonly mimeType?: string | null;
}

/**
 * Copy a shared image into covers/. Returns the path stored in items.cover_path:
 * relative to the document directory (export contract, ARCHITECTURE 3.5).
 */
export async function copyImageToPrivate(
  source: string,
  itemId: string,
  options: ImageCopyOptions = {},
): Promise<string> {
  const dir = documentsDirectory();
  await FileSystem.makeDirectoryAsync(dir + COVERS_DIR_SEGMENT, { intermediates: true });

  const mimeExtension =
    options.mimeType === null || options.mimeType === undefined
      ? ""
      : (MIME_EXTENSIONS[options.mimeType.toLowerCase()] ?? "");
  const extension = extensionOf(options.fileName) || mimeExtension || ".jpg";
  const relativePath = COVERS_DIR_SEGMENT + itemId + extension;

  await FileSystem.copyAsync({ from: source, to: dir + relativePath });
  return relativePath;
}

/** Resolve a stored cover path to something Image can render. */
export function resolveCoverUri(coverPath: string | null | undefined): string | null {
  if (coverPath === null || coverPath === undefined || coverPath.length === 0) {
    return null;
  }
  if (/^(file|content|https?):/i.test(coverPath)) {
    return coverPath;
  }
  const dir = FileSystem.documentDirectory;
  return dir === null ? null : dir + coverPath;
}
