export type {
  AiFailureKind,
  AiProvider,
  SummarizeInput,
  SummarizeOutput,
  TestResult,
} from "./provider";

export { AiTransportError } from "./http";
export type {
  AiHttpClient,
  AiHttpRequestInit,
  AiHttpResponse,
  AiTransportFailure,
} from "./http";

export { AI_MAX_ATTEMPTS, AI_REQUEST_TIMEOUT_MS, DEEPSEEK_DEFAULT_BASE_URL, DEEPSEEK_DEFAULT_MODEL, DeepSeekProvider } from "./deepseek";
export type { DeepSeekProviderOptions, DetailedSummarizeResult } from "./deepseek";

export { AiError, aiErrorFromStatus, toAiError, toAiFailureKind } from "./errors";
export type { AiErrorKind } from "./errors";

export {
  BODY_TEXT_MAX_BYTES,
  SUMMARY_MAX_LENGTH,
  TAG_VOCABULARY,
  TAG_VOCABULARY_SET,
} from "./vocabulary";

export { CATEGORY_L1_SYNONYMS, TAG_SYNONYMS } from "./synonyms";

export { canonicalKey, normalizeCategoryL1, normalizeTag, splitTags } from "./normalize";
export type { TagSplit } from "./normalize";

export type { SummaryValidationResult, ValidationResult } from "./validate";
export {
  validateModelOutput,
  validateSummarizeOutput,
  validateSummaryText,
} from "./validate";

export { PROMPT_BODY_MAX_CHARS, buildSummarizePrompt, formatPromptDuration } from "./prompt";
export type { PromptMessages } from "./prompt";

export { SUMMARY_HIGH_TRUST_MIN_CHARS, decideSummarySource } from "./source";
export type { DecidedSummarySource } from "./source";
