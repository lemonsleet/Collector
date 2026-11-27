import type { ShareIntent, ShareIntentFile } from "expo-share-intent";

import type { IngestInput } from "../data/ingest";

/**
 * expo-share-intent -> ingest() adapter (ARCHITECTURE 10: platform adapters live
 * in src/platform). Android hands us contentUri; iOS/other paths hand us path.
 */
export interface SharePayload {
  readonly input: IngestInput;
  /** M1 saves only the first image (PRD 7.2). */
  readonly ignoredFiles: number;
}

function fileSource(file: ShareIntentFile): string {
  const extra = file as unknown as { contentUri?: string | null; filePath?: string | null };
  return file.path || extra.contentUri || extra.filePath || "";
}

export function toSharePayload(intent: ShareIntent): SharePayload | null {
  const text = intent.text?.trim() ?? "";
  const files = intent.files ?? [];
  const image = files.find((file) => file.mimeType.toLowerCase().startsWith("image/"));

  if (image !== undefined) {
    return {
      input: {
        kind: "image",
        file: {
          path: fileSource(image),
          fileName: image.fileName,
          mimeType: image.mimeType,
        },
        text,
        origin: "share",
      },
      ignoredFiles: Math.max(0, files.length - 1),
    };
  }

  if (intent.webUrl !== null || text.length > 0) {
    return {
      input: {
        kind: "text",
        url: intent.webUrl,
        text,
        metaTitle: intent.meta?.title ?? null,
        origin: "share",
      },
      ignoredFiles: 0,
    };
  }

  return null;
}
