import { DEFAULT_FOLDER_ICON } from "../data/folderIconKeys";

/**
 * Icon catalog for the category icon picker (v3 requirement: pick any icon, with
 * search and categories).
 *
 * MaterialCommunityIcons ships 7448 glyphs as a flat `name -> codepoint` map and
 * NO category metadata -- FontAwesome's bundled meta files only split
 * brands/regular/solid, which is a style axis, not a subject one. So the
 * categories below are curated here: a keyword match over the glyph names, which
 * is what makes "show me camera-ish icons" possible at all.
 *
 * The catalog is deliberately a UI concern. `folders.icon` stores a plain glyph
 * name (see folderRepo.normalizeFolderIcon), so the database is not tied to this
 * list: adding or regrouping icons never needs a migration.
 */

/**
 * The tab that opens first: the glyphs a category realistically uses.
 *
 * A curated 18 rather than the full font, because "choose an icon" is a decision
 * people want to make in five seconds; the other tabs and the search exist for the
 * times they want something specific.
 */
export const COMMON_ICONS: readonly string[] = [
  "folder-outline",
  "folder-open-outline",
  "bookmark-outline",
  "archive-outline",
  "book-outline",
  "code-tags",
  "database-outline",
  "image-outline",
  "camera-outline",
  "filmstrip",
  "coffee-outline",
  "music",
  "terrain",
  "map-marker-outline",
  "star-outline",
  "lightbulb-outline",
  "link-variant",
  "tray-full",
];

export interface IconGroup {
  readonly id: string;
  readonly label: string;
  /** Glyph-name keywords; an icon belongs to the group when it contains one. */
  readonly keywords: readonly string[];
  /** Ceiling so one broad keyword cannot flood a tab. */
  readonly limit: number;
}

/**
 * Subject groups, in tab order after "Common".
 *
 * Every keyword targets the `-outline` family where it exists, because the design
 * language is line icons; the few solid-only glyphs still match and are fine.
 * `limit` keeps a tab browsable instead of a 350-item scroll.
 */
export const ICON_GROUPS: readonly IconGroup[] = [
  {
    id: "media",
    label: "Media",
    keywords: ["camera", "image", "video", "music", "film", "headphone", "speaker", "play", "record", "microphone", "podcast", "television", "radio"],
    limit: 60,
  },
  {
    id: "reading",
    label: "Reading",
    keywords: ["book", "bookmark", "library", "newspaper", "note", "script", "magazine", "rss", "pencil", "pen"],
    limit: 60,
  },
  {
    id: "tech",
    label: "Tech",
    keywords: ["code", "database", "server", "console", "terminal", "api", "bug", "memory", "chip", "network", "cloud", "linux", "apple", "microsoft", "android", "language-"],
    limit: 60,
  },
  {
    id: "life",
    label: "Life",
    keywords: ["coffee", "food", "drink", "gift", "key", "lock", "wrench", "hammer", "lightbulb", "battery", "umbrella", "bag", "home", "heart", "run", "bike", "cart"],
    limit: 60,
  },
  {
    id: "files",
    label: "Files",
    keywords: ["folder", "file", "tray", "archive", "package", "box", "inbox", "zip", "clipboard", "delete"],
    limit: 60,
  },
];

/** The tab that shows everything, in name order. */
export const ALL_ICONS_GROUP_ID = "all";

let glyphNames: readonly string[] | null = null;
let glyphNameSet: ReadonlySet<string> | null = null;

/**
 * Every renderable glyph name, sorted, loaded once.
 *
 * A lazy `require` instead of a top-level import: the glyphmap is ~250 KB of JSON
 * and the feed never needs it, so the picker pays for it the first time it opens.
 */
function allGlyphNames(): readonly string[] {
  if (glyphNames !== null) {
    return glyphNames;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose
  const map = require("@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json") as Record<string, number>;
  glyphNames = Object.keys(map).sort();
  glyphNameSet = new Set(glyphNames);
  return glyphNames;
}

/** True when the glyph name exists in the bundled icon font. */
export function isKnownGlyph(name: string): boolean {
  allGlyphNames();
  // A Set, not `name in array`: the `in` operator on an array tests INDICES, so
  // every real glyph name would answer false.
  return glyphNameSet !== null && glyphNameSet.has(name);
}

/**
 * Icons for one group tab.
 *
 * `common` returns the curated 18; `all` returns every glyph name; anything else
 * filters by that group's keywords. Outline variants are preferred but not
 * required -- a solid-only glyph that matches the subject is still a better
 * answer than nothing.
 */
export function iconsForGroup(groupId: string): readonly string[] {
  if (groupId === "common") {
    return COMMON_ICONS;
  }
  const names = allGlyphNames();
  if (groupId === ALL_ICONS_GROUP_ID) {
    return names;
  }
  const group = ICON_GROUPS.find((candidate) => candidate.id === groupId);
  if (group === undefined) {
    return [];
  }
  const out: string[] = [];
  for (const name of names) {
    if (name.includes(DEFAULT_FOLDER_ICON)) {
      // The default glyph is not an interesting choice; it is what the row shows
      // before the user picks anything, so it never appears in a browse tab.
      continue;
    }
    if (group.keywords.some((keyword) => name.includes(keyword))) {
      out.push(name);
      if (out.length >= group.limit) {
        break;
      }
    }
  }
  return out;
}

/**
 * Substring search over the glyph names, with the curated set ranked first.
 *
 * Ranking matters: a user typing "book" wants `book-outline` before
 * `account-book-open-outline`. Exact name, then prefix, then the curated 18, then
 * substring -- so the obvious answer is never buried behind a long tail.
 */
export function searchIcons(query: string, limit = 120): readonly string[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return COMMON_ICONS;
  }
  const common = new Set(COMMON_ICONS);
  const scored: Array<{ name: string; rank: number }> = [];
  for (const name of allGlyphNames()) {
    if (!name.includes(needle)) {
      continue;
    }
    // The outline variant wins over the solid one: the design language is line
    // icons, so `book-outline` is the answer to "book", not the filled `book`.
    let rank = 4;
    if (name === needle + "-outline") {
      rank = 0;
    } else if (name === needle) {
      rank = 1;
    } else if (name.startsWith(needle)) {
      rank = 2;
    } else if (common.has(name)) {
      rank = 2;
    }
    scored.push({ name, rank });
  }
  scored.sort((a, b) => (a.rank === b.rank ? a.name.localeCompare(b.name) : a.rank - b.rank));
  return scored.slice(0, limit).map((entry) => entry.name);
}
