import { decodeHostname, type Item } from "@collector/core";

import { resolveCoverUri } from "../data/files";

/** The six visible item states (SPEC 9.1 / PRD 6.2). */
export type ItemCardState =
  | "enriching_placeholder"
  | "enriching_titled"
  | "summary_high"
  | "summary_low"
  | "unorganized"
  | "title_only";

export function cardState(item: Item): ItemCardState {
  if (item.status === "failed") {
    return "title_only";
  }
  if (item.status === "pending_enrich") {
    return item.title !== null || item.coverUrl !== null || item.coverPath !== null
      ? "enriching_titled"
      : "enriching_placeholder";
  }
  if (item.summary === null || item.summary.trim().length === 0) {
    return "unorganized";
  }
  // Badge comes from the persisted provenance only (PRD §7.7.2): enrich() decides
  // it from material length, never from a model self-assessment. YouTube is
  // forced low because oEmbed always reports no description.
  const thinMaterial = item.platform === "youtube" || item.summarySource === "meta";
  return thinMaterial ? "summary_low" : "summary_high";
}

/** Title fallback order: platform title -> share text -> decoded domain -> label. */
export function displayTitle(item: Item): string {
  const title = item.title?.trim();
  if (title !== undefined && title.length > 0) {
    return title;
  }
  const domain = displayDomain(item);
  if (domain.length > 0) {
    return domain;
  }
  if (item.platform === "image") {
    return "图片";
  }
  if (item.platform === "note") {
    return "笔记";
  }
  return "无标题";
}

/** IDN-decoded, www-stripped host; empty for local note/image records. */
export function displayDomain(item: Item): string {
  try {
    const url = new URL(item.urlCanonical);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "";
    }
    const host = decodeHostname(url.hostname);
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}

export function coverSource(item: Item): string | null {
  const local = resolveCoverUri(item.coverPath);
  if (local !== null) {
    return local;
  }
  return item.coverUrl;
}

export function platformLabel(platform: Item["platform"]): string {
  switch (platform) {
    case "bilibili":
      return "B站";
    case "youtube":
      return "YouTube";
    case "web":
      return "网页";
    case "image":
      return "图片";
    case "note":
      return "笔记";
  }
}

export function statePhrase(state: ItemCardState): string {
  switch (state) {
    case "enriching_placeholder":
    case "enriching_titled":
      return "整理中";
    case "summary_high":
      return "有摘要";
    case "summary_low":
      return "AI 推测";
    case "unorganized":
      return "未整理";
    case "title_only":
      return "无法获取";
  }
}
