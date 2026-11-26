import type { ParsedMeta, ParserContext } from "./types";

/**
 * Parser contract (ARCHITECTURE §9.1). Implementations may change; signatures and
 * error semantics may not.
 */
export interface Parser {
  readonly platform: ParsedMeta["platform"];
  canHandle(url: URL): boolean;
  /** Bilibili short-link expansion happens here. */
  canonicalize(url: URL): Promise<URL>;
  fetchMeta(url: URL, ctx: ParserContext): Promise<ParsedMeta>;
}
