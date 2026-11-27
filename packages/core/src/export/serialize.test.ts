import { describe, expect, it } from "vitest";

import { buildExportPayload } from "./build";
import type { ExportV1 } from "./schema";
import { serializeExport } from "./serialize";

function payloadOf(notes: readonly string[]): ExportV1 {
  return {
    schemaVersion: 1,
    exportedAt: 1732600000000,
    appVersion: "1.0.0",
    items: notes.map((note, index) => ({
      id: "item-" + String(index),
      platform: "web" as const,
      urlCanonical: "https://example.com/" + String(index),
      title: "标题 " + String(index),
      authorName: null,
      coverPath: null,
      bodyText: null,
      summary: null,
      summarySource: null,
      notes: note,
      categoryL1: null,
      categoryL2: null,
      tags: [],
      origin: ["manual" as const],
      savedAt: 1732500000000 + index,
    })),
    folders: [{ id: "folder-1", name: "AI学习", items: ["item-0"] }],
    categories: [{ id: "cat-1", l1: "技术", name: "前端" }],
  };
}

async function collect(payload: ExportV1, pageSize: number) {
  const chunks: string[] = [];
  const progress: number[] = [];
  await serializeExport(payload, (chunk) => void chunks.push(chunk), {
    pageSize,
    onProgress: (written) => void progress.push(written),
  });
  return { text: chunks.join(""), chunks, progress };
}

describe("serializeExport", () => {
  it("emits one chunk per page instead of one giant string", async () => {
    const { text, chunks, progress } = await collect(payloadOf(["a", "b", "c"]), 2);
    expect(chunks).toHaveLength(4); // head + 2 item pages + tail
    expect(progress).toEqual([2, 3]);
    expect(JSON.parse(text)).toEqual(payloadOf(["a", "b", "c"]));
  });

  it("round-trips Chinese and JSON-hostile characters unchanged", async () => {
    const tricky = '中文 "引号" \\ 反斜杠 \n 换行\t制表符 <tag> & 😀';
    const { text } = await collect(payloadOf([tricky]), 200);
    const parsed = JSON.parse(text) as ExportV1;
    expect(parsed.items[0]?.notes).toBe(tricky);
    expect(parsed.folders[0]?.name).toBe("AI学习");
  });

  it("serializes an empty library into a parseable, complete document", async () => {
    const empty = buildExportPayload([], [], { exportedAt: 1732600000000, appVersion: "1.0.0" });
    const { text, chunks } = await collect(empty, 200);
    expect(chunks).toHaveLength(2); // head + tail, no item page
    const parsed = JSON.parse(text) as ExportV1;
    expect(parsed).toEqual(empty);
    expect(text).toContain('"items":[]');
    expect(text).toContain('"folders":[]');
    expect(text).toContain('"categories":[]');
  });

  it("rejects a non-finite exportedAt instead of writing null", async () => {
    const payload = payloadOf([]);
    await expect(
      serializeExport({ ...payload, exportedAt: Number.NaN }, () => undefined),
    ).rejects.toThrow(/exportedAt/);
  });
});
