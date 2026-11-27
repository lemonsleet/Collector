import { CATEGORY_L1_VALUES } from "../entities";

import type { SummarizeInput } from "./provider";
import { TAG_VOCABULARY } from "./vocabulary";

/**
 * Prompt template for summarization (ARCHITECTURE §9.3).
 *
 * The prompt only carries material and the output contract. Confidence tiers
 * are decided locally from material length (see decideSummarySource): the model
 * is never asked to rate its own reliability.
 *
 * M0 §8.2: with an empty description the model invented a plot from a title, so
 * a title-only call gets an explicit conservative-instruction system message and
 * a user message that contains nothing but the title.
 */

/** Long bodies are cut here; 20 KB of description is ~10k tokens for no gain. */
export const PROMPT_BODY_MAX_CHARS = 4_000;

export interface PromptMessages {
  readonly system: string;
  readonly user: string;
}

const SYSTEM_OUTPUT_CONTRACT = [
  "你是收藏整理助手。根据给出的素材，用中文写一条摘要，并给出分类与标签。",
  '只输出一个 JSON 对象，不要输出其它任何文字，格式为 {"summary": "…", "category": "…", "tags": ["…"]}。',
  "category 必须是以下之一：" + CATEGORY_L1_VALUES.join(" / ") + "。",
  "tags 从候选词里挑 1–4 个，不要自创，不要重复：" + TAG_VOCABULARY.join("、") + "。",
  "summary 用一到两句话说清这条收藏讲什么，最多 80 个字。",
  "只写素材里出现的信息。",
].join("\n");

/** Title-only material: the anti-fabrication clause M0 §8.2 requires. */
const SYSTEM_THIN_MATERIAL =
  "信息有限时保守陈述，不要编造：不确定的东西不要写，宁可写得笼统，也不要补出猜测的情节、数字、人名或结论。";

function hasBody(input: SummarizeInput): boolean {
  const body = input.bodyText?.trim() ?? "";
  return body.length > 0;
}

export function buildSummarizePrompt(input: SummarizeInput): PromptMessages {
  if (!hasBody(input)) {
    return {
      system: SYSTEM_OUTPUT_CONTRACT + "\n" + SYSTEM_THIN_MATERIAL,
      user: "标题：" + shown(input.title),
    };
  }

  const limit = PROMPT_BODY_MAX_CHARS;
  const bodyChars = Array.from(input.bodyText?.trim() ?? "");
  const body =
    bodyChars.length <= limit ? bodyChars.join("") : bodyChars.slice(0, limit).join("") + "…";

  const lines = [
    "标题：" + shown(input.title),
    "作者：" + shown(input.authorName),
  ];
  const duration = formatPromptDuration(input.durationSec);
  if (duration.length > 0) {
    lines.push("时长：" + duration);
  }
  lines.push("简介：" + body);
  return {
    system: SYSTEM_OUTPUT_CONTRACT,
    user: lines.join("\n"),
  };
}

function shown(value: string | null): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : "未知";
}

/** "3 分 20 秒" / "1 小时 2 分"; empty when the platform did not report it. */
export function formatPromptDuration(durationSec: number | null): string {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return "";
  }
  const total = Math.round(durationSec);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return hours + " 小时 " + minutes + " 分";
  }
  if (minutes > 0) {
    return minutes + " 分 " + seconds + " 秒";
  }
  return seconds + " 秒";
}
