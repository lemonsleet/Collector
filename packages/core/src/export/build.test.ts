import { describe, expect, it } from "vitest";

import type { Item } from "../entities";
import {
  buildExportPayload,
  toExportItem,
  type ExportFolderInput,
  type ExportItemInput,
} from "./build";
import { EXPORT_SCHEMA_VERSION } from "./schema";

const ITEM: Item = {
  id: "0192f3c4-0000-7000-8000-000000000001",
  platform: "bilibili",
  sourceItemId: "BV1xx411c7mD",
  urlCanonical: "https://www.bilibili.com/video/BV1xx411c7mD",
  urlRaw: "https://b23.tv/abc",
  contentType: "video",
  title: "示例标题",
  authorName: "示例作者",
  coverUrl: "https://i0.hdslb.com/cover.jpg",
  coverPath: "covers/ab12.jpg",
  publishedAt: 1732400000000,
  durationSec: 600,
  bodyText: "简介",
  summary: "摘要",
  summarySource: "meta",
  notes: "备注",
  categoryL1: "技术",
  categoryL2Id: "cat-1",
  origin: ["share"],
  status: "ready",
  savedAt: 1732500000000,
  updatedAt: 1732500000000,
  deletedAt: null,
  archivedAt: null,
  favoritedAt: null,
  dedupeHash: "hash",
};

describe("toExportItem", () => {
  it("keeps exactly the documented item fields and maps categoryL2Id to categoryL2", () => {
    const exported = toExportItem(ITEM);
    expect(Object.keys(exported)).toEqual([
      "id",
      "platform",
      "urlCanonical",
      "title",
      "authorName",
      "coverPath",
      "bodyText",
      "summary",
      "summarySource",
      "notes",
      "categoryL1",
      "categoryL2",
      "tags",
      "origin",
      "savedAt",
    ]);
    expect(exported.categoryL2).toBe("cat-1");
    expect(exported.coverPath).toBe("covers/ab12.jpg");
    expect(exported.summarySource).toBe("meta");
    expect(exported.savedAt).toBe(1732500000000);
    expect(exported.tags).toEqual([]);
  });

  it("carries confirmed tags and never aliases the source arrays", () => {
    const withTags: ExportItemInput = { ...ITEM, tags: ["llm"] };
    const exported = toExportItem(withTags);
    exported.origin.push("manual");
    exported.tags.push("extra");
    expect(exported.origin).toEqual(["share", "manual"]);
    expect(withTags.origin).toEqual(["share"]);
    expect(withTags.tags).toEqual(["llm"]);
  });
});

describe("buildExportPayload", () => {
  it("stamps the contract version and keeps the §3.5 top-level order", () => {
    const payload = buildExportPayload([ITEM], [], {
      exportedAt: 1732600000000,
      appVersion: "1.0.0",
    });
    expect(Object.keys(payload)).toEqual([
      "schemaVersion",
      "exportedAt",
      "appVersion",
      "items",
      "folders",
      "categories",
    ]);
    expect(payload.schemaVersion).toBe(EXPORT_SCHEMA_VERSION);
    expect(payload.exportedAt).toBe(1732600000000);
    expect(payload.appVersion).toBe("1.0.0");
    expect(payload.folders).toEqual([]);
    expect(payload.categories).toEqual([]);
  });

  it("produces a valid empty document", () => {
    const payload = buildExportPayload([], [], { exportedAt: 1, appVersion: "1.0.0" });
    expect(payload.items).toEqual([]);
    expect(payload.folders).toEqual([]);
    expect(payload.categories).toEqual([]);
  });

  it("filters folder membership down to the exported items and keeps display order", () => {
    const folders: ExportFolderInput[] = [
      { id: "folder-1", name: "AI学习", itemIds: ["gone", ITEM.id, "other"] },
    ];
    const second: Item = { ...ITEM, id: "item-2" };
    const payload = buildExportPayload([ITEM, second], folders, {
      exportedAt: 1,
      appVersion: "1.0.0",
      categories: [{ id: "cat-1", l1: "技术", name: "前端" }],
    });
    expect(payload.folders).toEqual([{ id: "folder-1", name: "AI学习", items: [ITEM.id] }]);
    expect(payload.categories).toEqual([{ id: "cat-1", l1: "技术", name: "前端" }]);
  });
});
