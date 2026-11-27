import { describe, expect, it } from "vitest";

import { SUMMARY_MAX_LENGTH, TAG_VOCABULARY } from "./vocabulary";
import { validateModelOutput, validateSummarizeOutput, validateSummaryText } from "./validate";

describe("validateSummaryText", () => {
  it("accepts a normal summary", () => {
    const result = validateSummaryText("讲了 SQLite 的 trigram 分词");
    expect(result.ok).toBe(true);
    expect(result.value).toBe("讲了 SQLite 的 trigram 分词");
  });

  it("rejects an empty summary", () => {
    expect(validateSummaryText("").ok).toBe(false);
    expect(validateSummaryText("   \n ").ok).toBe(false);
  });

  it("truncates to SUMMARY_MAX_LENGTH characters", () => {
    const result = validateSummaryText("字".repeat(200));
    expect(result.ok).toBe(true);
    expect(Array.from(result.value ?? "").length).toBe(SUMMARY_MAX_LENGTH);
  });

  it("collapses whitespace so a card stays two lines", () => {
    expect(validateSummaryText("第一行\n\n第二行").value).toBe("第一行 第二行");
  });
});

describe("validateModelOutput", () => {
  it("accepts the documented shape", () => {
    const result = validateModelOutput({
      summary: "讲了 FTS5 的 trigram 分词",
      category: "技术",
      tags: ["sqlite", "数据库"],
    });
    expect(result.ok).toBe(true);
    expect(result.value).toEqual({
      summary: "讲了 FTS5 的 trigram 分词",
      categoryL1: "技术",
      tags: ["sqlite", "数据库"],
    });
    expect(result.rejectedTags).toEqual([]);
  });

  it("rejects a non-object payload", () => {
    expect(validateModelOutput(null).ok).toBe(false);
    expect(validateModelOutput([]).ok).toBe(false);
    expect(validateModelOutput("{}").ok).toBe(false);
  });

  it("fails when the summary is missing or not a string", () => {
    expect(validateModelOutput({ category: "技术" }).ok).toBe(false);
    expect(validateModelOutput({ summary: 42, category: "技术" }).ok).toBe(false);
  });

  it("fails on an empty summary", () => {
    const result = validateModelOutput({ summary: "  ", category: "技术", tags: [] });
    expect(result.ok).toBe(false);
    expect(result.value).toBeNull();
  });

  it("truncates an over-long summary", () => {
    const result = validateModelOutput({ summary: "字".repeat(300), category: "技术" });
    expect(result.ok).toBe(true);
    expect(Array.from(result.value?.summary ?? "").length).toBe(SUMMARY_MAX_LENGTH);
  });

  it("maps an out-of-vocabulary category to 待定", () => {
    const result = validateModelOutput({ summary: "摘要", category: "玄学" });
    expect(result.value?.categoryL1).toBe("待定");
    expect(result.errors.join(" ")).toContain("玄学");
  });

  it("maps the M0 out-of-vocabulary category 游戏 to 娱乐", () => {
    const result = validateModelOutput({ summary: "摘要", category: "游戏" });
    expect(result.value?.categoryL1).toBe("娱乐");
  });

  it("accepts categoryL1 as an alias for category", () => {
    const result = validateModelOutput({ summary: "摘要", categoryL1: "学习" });
    expect(result.value?.categoryL1).toBe("学习");
  });

  it("keeps only in-vocabulary tags and reports the rest", () => {
    const result = validateModelOutput({
      summary: "摘要",
      category: "技术",
      tags: ["SQLite", "数码", "影视", "llm"],
    });
    expect(result.value?.tags).toEqual(["sqlite", "电影", "llm"]);
    expect(result.rejectedTags).toEqual(["数码"]);
  });

  it("normalizes tag aliases and leading #", () => {
    const result = validateModelOutput({
      summary: "摘要",
      category: "技术",
      tags: ["#React Native", "大语言模型", "提示词"],
    });
    expect(result.value?.tags).toEqual(["react-native", "llm", "prompt"]);
  });

  it("dedupes tags after normalization", () => {
    const result = validateModelOutput({
      summary: "摘要",
      category: "技术",
      tags: ["sqlite", "SQLite", " sqlite "],
    });
    expect(result.value?.tags).toEqual(["sqlite"]);
  });

  it("never returns a tag outside the controlled vocabulary", () => {
    const result = validateModelOutput({
      summary: "摘要",
      category: "技术",
      tags: [...TAG_VOCABULARY, "赛博朋克", "生活记录"],
    });
    for (const tag of result.value?.tags ?? []) {
      expect(TAG_VOCABULARY as readonly string[]).toContain(tag);
    }
    expect(result.rejectedTags).toEqual(["赛博朋克", "生活记录"]);
  });

  it("tolerates missing or non-array tags", () => {
    expect(validateModelOutput({ summary: "摘要", category: "技术" }).value?.tags).toEqual([]);
    const broken = validateModelOutput({ summary: "摘要", category: "技术", tags: "sqlite" });
    expect(broken.ok).toBe(true);
    expect(broken.value?.tags).toEqual([]);
    expect(broken.errors.join(" ")).toContain("tags");
  });

  it("drops non-string tag entries", () => {
    const result = validateModelOutput({
      summary: "摘要",
      category: "技术",
      tags: ["sqlite", 7, null, { name: "x" }],
    });
    expect(result.value?.tags).toEqual(["sqlite"]);
  });
});

describe("validateSummarizeOutput", () => {
  it("mirrors validateModelOutput without the rejected list", () => {
    const result = validateSummarizeOutput({ summary: "摘要", category: "技术", tags: ["数码"] });
    expect(result.ok).toBe(true);
    expect(result.value?.tags).toEqual([]);
    expect(result.errors).toEqual([]);
  });
});
