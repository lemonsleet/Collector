import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Theme preference tests.
 *
 * The store is the one place that decides what the UI paints, so the two things
 * worth pinning down are: (a) folding the preference with the OS scheme, and
 * (b) what a failed storage write does — it must roll the native override back,
 * or the app would show a theme it cannot remember after a restart.
 *
 * react-native and expo-secure-store are replaced at their module boundary; the
 * native appearance module does not exist off-device.
 */

const native = vi.hoisted(() => ({
  applied: [] as string[],
  throwOnSet: false,
}));

const storage = vi.hoisted(() => ({
  stored: null as string | null,
  failWrite: false,
}));

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Appearance: {
    setColorScheme: (value: string): void => {
      if (native.throwOnSet) {
        throw new Error("no appearance module");
      }
      native.applied.push(value);
    },
  },
  useColorScheme: (): string => "light",
}));

vi.mock("../platform/secureStore", () => ({
  readThemeModeSync: (): string => storage.stored ?? "system",
  readThemeMode: async (): Promise<string> => storage.stored ?? "system",
  writeThemeMode: async (mode: string): Promise<void> => {
    if (storage.failWrite) {
      throw new Error("keystore unavailable");
    }
    storage.stored = mode;
  },
}));

const { resolveScheme, useThemeStore } = await import("./themeStore");

beforeEach(() => {
  native.applied.length = 0;
  native.throwOnSet = false;
  storage.stored = null;
  storage.failWrite = false;
  useThemeStore.setState({ mode: "system" });
});

describe("resolveScheme", () => {
  it("follows the OS while the mode is system", () => {
    expect(resolveScheme("system", "dark")).toBe("dark");
    expect(resolveScheme("system", "light")).toBe("light");
  });

  it("pins the scheme when the user picked one", () => {
    expect(resolveScheme("light", "dark")).toBe("light");
    expect(resolveScheme("dark", "light")).toBe("dark");
  });

  it("treats an unknown OS scheme as light", () => {
    expect(resolveScheme("system", null)).toBe("light");
    expect(resolveScheme("system", undefined)).toBe("light");
    expect(resolveScheme("system", "unspecified")).toBe("light");
  });
});

describe("useThemeStore", () => {
  it("hands the preference to the OS, mapping system to unspecified", async () => {
    await useThemeStore.getState().setMode("dark");
    expect(native.applied).toEqual(["dark"]);
    expect(useThemeStore.getState().mode).toBe("dark");

    await useThemeStore.getState().setMode("system");
    expect(native.applied).toEqual(["dark", "unspecified"]);
  });

  it("persists the choice", async () => {
    await useThemeStore.getState().setMode("light");
    expect(storage.stored).toBe("light");
  });

  it("rolls the native override back when the write fails", async () => {
    useThemeStore.setState({ mode: "light" });
    native.applied.length = 0;
    storage.failWrite = true;

    const saved = await useThemeStore.getState().setMode("dark");

    expect(saved).toBe(false);
    expect(useThemeStore.getState().mode).toBe("light");
    expect(native.applied).toEqual(["dark", "light"]);
  });

  it("does nothing when the same mode is picked again", async () => {
    useThemeStore.setState({ mode: "dark" });
    native.applied.length = 0;

    const saved = await useThemeStore.getState().setMode("dark");

    expect(saved).toBe(true);
    expect(native.applied).toEqual([]);
  });

  it("survives a native module that rejects the override", async () => {
    native.throwOnSet = true;
    const saved = await useThemeStore.getState().setMode("dark");
    expect(saved).toBe(true);
    expect(useThemeStore.getState().mode).toBe("dark");
  });

  it("falls back to system when the stored preference is unreadable", async () => {
    useThemeStore.setState({ mode: "dark" });
    native.applied.length = 0;

    await useThemeStore.getState().refresh();

    expect(useThemeStore.getState().mode).toBe("system");
    expect(native.applied).toEqual(["unspecified"]);
  });
});
