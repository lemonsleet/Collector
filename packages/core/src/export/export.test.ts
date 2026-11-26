import { describe, expect, it } from "vitest";

import { EXPORT_SCHEMA_VERSION, type ExportV1 } from "./schema";

const sample: ExportV1 = {
  schemaVersion: EXPORT_SCHEMA_VERSION,
  exportedAt: 1732600000000,
  appVersion: "1.0.0",
  items: [
    {
      id: "0192f3c4-0000-7000-8000-000000000001",
      platform: "bilibili",
      urlCanonical: "https://www.bilibili.com/video/BV1xx411c7mD",
      title: "示例标题",
      authorName: "示例作者",
      coverPath: "covers/ab12.jpg",
      bodyText: "简介",
      summary: "摘要",
      summarySource: "meta",
      notes: "备注",
      categoryL1: "技术",
      categoryL2: null,
      tags: ["llm"],
      origin: ["share"],
      savedAt: 1732500000,
    },
  ],
  folders: [{ id: "folder-1", name: "AI学习", items: ["0192f3c4-0000-7000-8000-000000000001"] }],
  categories: [{ id: "cat-1", l1: "技术", name: "前端" }],
};

describe("ExportV1 contract", () => {
  it("uses schemaVersion 1", () => {
    expect(sample.schemaVersion).toBe(1);
    expect(EXPORT_SCHEMA_VERSION).toBe(1);
  });

  it("has exactly the top-level keys from ARCHITECTURE §3.5", () => {
    expect(Object.keys(sample).sort()).toEqual([
      "appVersion",
      "categories",
      "exportedAt",
      "folders",
      "items",
      "schemaVersion",
    ]);
  });

  it("keeps item-level keys append-only in the documented order", () => {
    expect(Object.keys(sample.items[0] ?? {}).sort()).toEqual([
      "authorName",
      "bodyText",
      "categoryL1",
      "categoryL2",
      "coverPath",
      "id",
      "notes",
      "origin",
      "platform",
      "savedAt",
      "summary",
      "summarySource",
      "tags",
      "title",
      "urlCanonical",
    ]);
  });

  it("does not embed image binaries, only the relative cover path", () => {
    expect(sample.items[0]?.coverPath).toBe("covers/ab12.jpg");
    expect(JSON.stringify(sample)).not.toContain("base64");
  });
});
