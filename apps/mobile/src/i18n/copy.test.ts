import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * `expo-localization` pulls in react-native (which vitest cannot parse), so the
 * device language is stubbed. The module under test is the switching mechanism, not
 * the OS lookup, and the stub makes the "system" case deterministic instead of
 * depending on the machine that runs the suite.
 */
vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageCode: "zh", languageTag: "zh-CN" }],
}));

import { copy, detectSystemLocale, getLocale, resolveLocale, setLocale, t } from "./copy";

/**
 * Live locale switching (owner request, 2026-11-29).
 *
 * What can break is subtle and worth locking down: `t` is a Proxy over the active
 * dictionary, and a component that captured `t.feed` before a switch must see the
 * new language on the next read. These tests assert exactly that, plus the rule that
 * "system" resolves to the device language rather than to a fixed value.
 */

const original = getLocale();

afterEach(() => {
  setLocale(original);
});

describe("locale switching", () => {
  it("resolves a pinned locale to itself and system to the device", () => {
    expect(resolveLocale("zh")).toBe("zh");
    expect(resolveLocale("en")).toBe("en");
    expect(detectSystemLocale()).toBe("zh");
    expect(resolveLocale("system")).toBe("zh");
  });

  it("changes what t returns on the next read", () => {
    setLocale("zh");
    const zh = t.common.cancel;
    setLocale("en");
    const en = t.common.cancel;

    expect(zh).toBe(copy.zh.common.cancel);
    expect(en).toBe(copy.en.common.cancel);
    expect(zh).not.toBe(en);
  });

  it("keeps a namespace reference live across a switch", () => {
    // This is the case a plain "export let t" would fail: a module that grabbed
    // `t.feed` at import time must still see the new language.
    setLocale("zh");
    const feed = t.feed;
    const before = feed.countLine(1, "x");

    setLocale("en");
    const after = feed.countLine(1, "x");

    expect(before).toBe(copy.zh.feed.countLine(1, "x"));
    expect(after).toBe(copy.en.feed.countLine(1, "x"));
    expect(before).not.toBe(after);
  });

  it("reports whether anything actually changed", () => {
    setLocale("en");
    expect(setLocale("en")).toBe(false);
    expect(setLocale("zh")).toBe(true);
    expect(getLocale()).toBe("zh");
  });
});
