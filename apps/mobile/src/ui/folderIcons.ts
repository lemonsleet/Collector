/* eslint-disable @typescript-eslint/no-require-imports -- see allGlyphNames(): the
   glyphmap is loaded lazily so the feed does not pay for ~90 KB of JSON. */

import { DEFAULT_FOLDER_ICON } from "../data/folderIconKeys";

/**
 * Icon catalog for the category icon picker (v3 requirement: pick any icon, with
 * search and categories).
 *
 * FAMILY: Ionicons, not MaterialCommunityIcons.
 *
 * MCI has more glyphs (7,448 vs 1,357), but on the target device it renders the
 * WRONG glyph for every name whose codepoint is above U+FFFF: asking for
 * `folder-outline` (U+F0256) drew `book-music-outline` (U+F1693) instead. The
 * bundled .ttf is byte-identical to the one on disk and its cmap maps both
 * codepoints correctly, so the fault is in how the supplementary-plane character
 * reaches Android's text stack -- not something this app can fix from JS.
 *
 * Ionicons renders correctly on the same device (the search, plus and check glyphs
 * in the running app all come from it), and it has a folder/photo/video/code family
 * that covers every subject this picker needs. Correct glyphs beat more glyphs.
 *
 * The catalog is a UI concern: `folders.icon` stores a plain glyph name, so the
 * database is not tied to this list and regrouping icons never needs a migration.
 */

/** The tab that opens first: the glyphs a category realistically uses. */
export const COMMON_ICONS: readonly string[] = [
  "folder-outline",
  "folder-open-outline",
  "bookmark-outline",
  "archive-outline",
  "book-outline",
  "code-slash-outline",
  "server-outline",
  "image-outline",
  "camera-outline",
  "film-outline",
  "cafe-outline",
  "musical-notes-outline",
  "trail-sign-outline",
  "location-outline",
  "star-outline",
  "bulb-outline",
  "link-outline",
  "file-tray-outline",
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
 * Keywords target the `-outline` family, because the design language is line
 * icons; a solid glyph that matches the subject is still a better answer than
 * nothing, so it is not excluded.
 */
export const ICON_GROUPS: readonly IconGroup[] = [
  {
    id: "media",
    label: "Media",
    keywords: [
      "camera",
      "image",
      "images",
      "videocam",
      "film",
      "musical",
      "mic",
      "headset",
      "radio",
      "tv",
      "play",
    ],
    limit: 60,
  },
  {
    id: "reading",
    label: "Reading",
    keywords: [
      "book",
      "bookmark",
      "library",
      "newspaper",
      "document",
      "reader",
      "pencil",
      "create",
      "school",
    ],
    limit: 60,
  },
  {
    id: "tech",
    label: "Tech",
    keywords: [
      "code",
      "terminal",
      "server",
      "cloud",
      "hardware",
      "wifi",
      "bug",
      "analytics",
      "cube",
      "git",
    ],
    limit: 60,
  },
  {
    id: "life",
    label: "Life",
    keywords: [
      "cafe",
      "restaurant",
      "pint",
      "gift",
      "key",
      "home",
      "heart",
      "fitness",
      "bicycle",
      "cart",
      "bag",
      "umbrella",
    ],
    limit: 60,
  },
  {
    id: "places",
    label: "Places",
    keywords: [
      "location",
      "map",
      "trail",
      "compass",
      "earth",
      "globe",
      "airplane",
      "train",
      "car",
      "boat",
      "sunny",
      "leaf",
    ],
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
 * A lazy `require` instead of a top-level import: the glyphmap is ~90 KB of JSON
 * and the feed never needs it, so the picker pays for it the first time it opens.
 */
function allGlyphNames(): readonly string[] {
  if (glyphNames !== null) {
    return glyphNames;
  }
  // Lazy on purpose: the glyphmap is ~90 KB of JSON and the feed never needs it,
  // so the picker pays for it the first time it opens.
  const map =
    require("@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json") as Record<
      string,
      number
    >;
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
 * filters by that group's keywords.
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
    if (name === DEFAULT_FOLDER_ICON) {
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
 * Substring search over the glyph names, with the outline variant ranked first.
 *
 * Ranking matters: a user typing "book" wants `book-outline` before
 * `bookmarks-outline`. Exact name, then the outline variant, then prefix, then
 * the curated 18, then substring -- so the obvious answer is never buried.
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
