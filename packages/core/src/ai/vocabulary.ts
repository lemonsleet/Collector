/**
 * Controlled tag vocabulary (ARCHITECTURE §5). AI may only pick from here.
 *
 * This is the documented seed; the full ~60-entry list is a stage 6 deliverable.
 * Unknown tags become kind="ai" + confirmed=0 rows and never reach filters.
 */
export const TAG_VOCABULARY = [
  "llm",
  "agent",
  "rag",
  "prompt",
  "react-native",
  "sqlite",
  "性能优化",
  "架构设计",
  "踩坑",
  "面试",
  "算法",
  "论文",
  "教程",
  "工具测评",
] as const;

export const TAG_VOCABULARY_SET: ReadonlySet<string> = new Set(TAG_VOCABULARY);

/** Summary truncation limit in characters (ARCHITECTURE §9.3-4). */
export const SUMMARY_MAX_LENGTH = 120;

/** body_text is truncated to 20 KB on insert (ARCHITECTURE §3.2). */
export const BODY_TEXT_MAX_BYTES = 20 * 1024;
