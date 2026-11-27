import { BilibiliParser } from "./bilibili";
import type { Parser } from "./parser";
import type { HttpClient } from "./types";
import { WebParser } from "./web";
import { YoutubeParser } from "./youtube";

/** URL-routed parsers in priority order; the web parser is the fallback. */
export interface ParserRegistry {
  readonly parsers: readonly Parser[];
  /** First parser that accepts the URL; always resolves (web accepts every http(s) URL). */
  resolve(url: URL): Parser;
}

/**
 * Build the parser registry with the injected HTTP client (ARCHITECTURE §10).
 *
 * The Bilibili parser keeps the client because Parser.canonicalize has no
 * ParserContext and short-link expansion is a network step (ARCHITECTURE §9.1).
 * ImageParser is intentionally absent: images are caller-designated, not URL-routed.
 */
export function createParserRegistry(http: HttpClient): ParserRegistry {
  const webParser = new WebParser();
  const parsers: readonly Parser[] = [new BilibiliParser(http), new YoutubeParser(), webParser];
  return {
    parsers,
    resolve(url: URL): Parser {
      for (const parser of parsers) {
        if (parser.canHandle(url)) {
          return parser;
        }
      }
      return webParser;
    },
  };
}
