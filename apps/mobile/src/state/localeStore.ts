import { create } from "zustand";

import {
  detectSystemLocale,
  getLocale,
  resolveLocale,
  setLocale,
  type Locale,
  type LocalePreference,
} from "../i18n/copy";

export type { Locale, LocalePreference };
import { readLocalePreference, writeLocalePreference } from "../platform/secureStore";

/**
 * The language preference (owner request, 2026-11-29: switchable, effective at once).
 *
 * The mechanism lives in `i18n/copy`: this store owns the *preference*, copy owns
 * the *active dictionary*, and `t` is a live view over it. Setting the store is
 * therefore enough to change the language -- there is no reload and no second copy
 * of the strings.
 *
 * Why a store at all instead of a plain module variable: the settings row has to
 * show the current choice and repaint when it changes, which means React has to be
 * able to subscribe. The render pass is what makes the switch visible: every screen
 * reads `t` during render, so the next render after this state update is already in
 * the new language.
 */
export interface LocaleState {
  /** Stored preference; "system" until the first read finishes. */
  readonly preference: LocalePreference;
  /** The locale in force (the preference resolved against the phone). */
  readonly locale: Locale;
  refresh: () => Promise<void>;
  /** Writes the preference; false when storage rejected it (UI keeps old value). */
  setPreference: (next: LocalePreference) => Promise<boolean>;
}

export const useLocaleStore = create<LocaleState>((set, get) => ({
  preference: "system",
  locale: getLocale(),

  async refresh() {
    let preference: LocalePreference = "system";
    try {
      preference = await readLocalePreference();
    } catch {
      // Unreadable storage must not pin a language the user never chose.
      preference = "system";
    }
    const locale = resolveLocale(preference);
    setLocale(locale);
    set({ preference, locale });
  },

  async setPreference(next) {
    if (next === get().preference) {
      return true;
    }
    const locale = resolveLocale(next);
    // Optimistic: the repaint is the feedback, the write only has to survive a
    // restart. A rejected write restores both halves so the UI cannot lie.
    const previous = { preference: get().preference, locale: get().locale };
    setLocale(locale);
    set({ preference: next, locale });
    try {
      await writeLocalePreference(next);
      return true;
    } catch {
      setLocale(previous.locale);
      set(previous);
      return false;
    }
  },
}));

/** The system's own language, for the "follow the phone" row's value. */
export function systemLocale(): Locale {
  return detectSystemLocale();
}
