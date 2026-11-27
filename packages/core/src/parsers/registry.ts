import { BUILTIN_PLATFORMS } from "../platforms";
import type { PlatformDef } from "../platforms";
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

type ParserFactory = (http: HttpClient) => Parser;

/**
 * parserKey -> implementation (ARCHITECTURE §3.6 rule 2).
 *
 * The registry no longer switches on a hardcoded platform string: it walks the
 * platform defs in sortOrder and instantiates the parser named by
 * PlatformDef.parserKey. A new platform only needs an entry here when it has a
 * parser; a registry row without a key ("note") or without an implementation
 * ("image": caller-designated, never URL-routed) is simply not URL-routed.
 */
const PARSER_FACTORIES: Readonly<Record<string, ParserFactory>> = {
  bilibili: (http) => new BilibiliParser(http),
  youtube: () => new YoutubeParser(),
  web: () => new WebParser(),
};

/**
 * Build the parser registry with the injected HTTP client (ARCHITECTURE §10).
 *
 * The Bilibili parser keeps the client because Parser.canonicalize has no
 * ParserContext and short-link expansion is a network step (ARCHITECTURE §9.1).
 * ImageParser is intentionally absent: images are caller-designated, not URL-routed.
 */
export function createParserRegistry(
  http: HttpClient,
  defs: readonly PlatformDef[] = BUILTIN_PLATFORMS,
): ParserRegistry {
  const ordered = [...defs].sort(
    (a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const parsers: Parser[] = [];
  for (const def of ordered) {
    const key = def.parserKey;
    if (key === null) {
      continue;
    }
    const factory = PARSER_FACTORIES[key];
    if (factory === undefined) {
      continue;
    }
    parsers.push(factory(http));
  }

  const webParser = parsers.find((parser) => parser.platform === "web") ?? new WebParser();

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
