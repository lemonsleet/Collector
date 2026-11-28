import { describe, expect, it } from "vitest";

import {
  ALL_ICONS_GROUP_ID,
  COMMON_ICONS,
  ICON_GROUPS,
  iconsForGroup,
  isKnownGlyph,
  searchIcons,
} from "./folderIcons";

/**
 * Icon catalog for the category picker.
 *
 * The thing that can actually break is the link between the stored keys
 * (`folders.icon`, an 18-key whitelist in folderRepo) and the glyphs the bundled
 * font really has: a key the font cannot render would leave a blank square in the
 * category tree. That link is asserted first; the search ranking is asserted
 * because "book" must not surface `account-book-open-outline` before `book-outline`.
 */

describe("common icons", () => {
  it("are all real glyphs in the bundled font", () => {
    expect(COMMON_ICONS.length).toBe(18);
    for (const key of COMMON_ICONS) {
      expect(isKnownGlyph(key)).toBe(true);
    }
  });

  it("are unique", () => {
    expect(new Set(COMMON_ICONS).size).toBe(COMMON_ICONS.length);
  });
});

describe("groups", () => {
  it("every group returns something and stays inside its limit", () => {
    for (const group of ICON_GROUPS) {
      const icons = iconsForGroup(group.id);
      expect(icons.length).toBeGreaterThan(0);
      expect(icons.length).toBeLessThanOrEqual(group.limit);
      // A group may only return names the font has.
      expect(icons.every(isKnownGlyph)).toBe(true);
    }
  });

  it("common and all are addressable by id", () => {
    expect(iconsForGroup("common")).toBe(COMMON_ICONS);
    expect(iconsForGroup(ALL_ICONS_GROUP_ID).length).toBeGreaterThan(1000);
  });

  it("an unknown group is empty rather than throwing", () => {
    expect(iconsForGroup("nope")).toEqual([]);
  });
});

describe("searchIcons", () => {
  it("returns the curated set for an empty query", () => {
    expect(searchIcons("")).toBe(COMMON_ICONS);
    expect(searchIcons("   ")).toBe(COMMON_ICONS);
  });

  it("ranks the obvious answer first", () => {
    const hits = searchIcons("book");
    // The outline variant is the answer to "book", not the filled one.
    expect(hits[0]).toBe("book-outline");
    expect(hits).toContain("bookmarks-outline");
    // A substring-only match (`logo-facebook`) must not outrank the plain name.
    expect(hits.indexOf("book-outline")).toBeLessThan(hits.indexOf("logo-facebook"));
  });

  it("is case-insensitive and bounded", () => {
    const lower = searchIcons("camera");
    const upper = searchIcons("CAMERA");
    expect(upper).toEqual(lower);
    expect(lower.length).toBeLessThanOrEqual(120);
    expect(lower.every(isKnownGlyph)).toBe(true);
  });

  it("returns nothing for a miss", () => {
    expect(searchIcons("zzzznotanicon")).toEqual([]);
  });
});
