import { describe, expect, it } from "vitest";

import { buildSummarizePrompt, PROMPT_BODY_MAX_CHARS } from "./prompt";
import type { SummarizeInput } from "./provider";

const RICH_INPUT: SummarizeInput = {
  platform: "bilibili",
  title: "用 SQLite 做全文搜索",
  authorName: "某个 UP 主",
  durationSec: 95,
  bodyText: "这条视频讲 FTS5 的 trigram 分词，以及为什么两字词要走 LIKE。".repeat(3),
};

describe("buildSummarizePrompt", () => {
  it("feeds title, author, duration and description when a description exists", () => {
    const prompt = buildSummarizePrompt(RICH_INPUT);
    expect(prompt.user).toContain("标题：用 SQLite 做全文搜索");
    expect(prompt.user).toContain("作者：某个 UP 主");
    expect(prompt.user).toContain("时长：1 分 35 秒");
    expect(prompt.user).toContain("简介：这条视频讲 FTS5");
    expect(prompt.system).not.toContain("不要编造");
  });

  it("asks for a JSON object with the documented keys", () => {
    const prompt = buildSummarizePrompt(RICH_INPUT);
    expect(prompt.system).toContain('"summary"');
    expect(prompt.system).toContain('"category"');
    expect(prompt.system).toContain('"tags"');
    expect(prompt.system).toContain("JSON");
  });

  it("lists the seven categories and the controlled tags", () => {
    const prompt = buildSummarizePrompt(RICH_INPUT);
    expect(prompt.system).toContain("待定");
    expect(prompt.system).toContain("llm");
    expect(prompt.system).toContain("react-native");
  });

  it("uses only the title when there is no description (M0 §8.2)", () => {
    const prompt = buildSummarizePrompt({ ...RICH_INPUT, bodyText: null });
    expect(prompt.user).toBe("标题：用 SQLite 做全文搜索");
    expect(prompt.user).not.toContain("简介");
    expect(prompt.user).not.toContain("某个 UP 主");
    expect(prompt.system).toContain("信息有限时保守陈述");
    expect(prompt.system).toContain("不要编造");
  });

  it("treats a whitespace-only description as no description", () => {
    const prompt = buildSummarizePrompt({ ...RICH_INPUT, bodyText: "   \n\t " });
    expect(prompt.user).toBe("标题：用 SQLite 做全文搜索");
    expect(prompt.system).toContain("不要编造");
  });

  it("falls back to 未知 for a missing title", () => {
    const prompt = buildSummarizePrompt({ ...RICH_INPUT, title: null, bodyText: null });
    expect(prompt.user).toBe("标题：未知");
  });

  it("truncates a huge description instead of shipping 20 KB", () => {
    const bodyText = "字".repeat(PROMPT_BODY_MAX_CHARS + 500);
    const prompt = buildSummarizePrompt({ ...RICH_INPUT, bodyText });
    const body = prompt.user.slice(prompt.user.indexOf("简介：") + 3);
    expect(Array.from(body).length).toBe(PROMPT_BODY_MAX_CHARS + 1);
    expect(body.endsWith("…")).toBe(true);
  });
});
