import * as SecureStore from "expo-secure-store";

/**
 * The only place the AI credential touches storage (ARCHITECTURE §6: keys live
 * in expo-secure-store / Android Keystore and nowhere else).
 *
 * Rules enforced here:
 * - no function ever logs, returns in an error, or re-exports the key value;
 * - an error message is scrubbed of the key before it leaves this module;
 * - the keys below are part of the on-device contract: renaming one makes an
 *   already-configured phone look unconfigured.
 *
 * Preferences live beside the key rather than in SQLite on purpose: the schema
 * is frozen for M1 and no migration is worth a boolean.
 */
export const AI_API_KEY_STORAGE_KEY = "collector.ai.deepseek.apiKey";
export const AI_MODEL_STORAGE_KEY = "collector.ai.deepseek.model";
export const AI_SEND_TO_PROVIDER_STORAGE_KEY = "collector.ai.sendToProvider";
export const HAPTICS_ENABLED_STORAGE_KEY = "collector.ui.hapticsEnabled";

const FLAG_ON = "1";
const FLAG_OFF = "0";

export type SecureStorageFailure = "unavailable" | "read" | "write";

/** Carries no secret: the key value never appears in `message`. */
export class SecureStorageError extends Error {
  readonly failure: SecureStorageFailure;

  constructor(failure: SecureStorageFailure, message: string) {
    super(message);
    this.name = "SecureStorageError";
    this.failure = failure;
  }
}

async function readRaw(storageKey: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(storageKey);
  } catch (cause) {
    throw new SecureStorageError("read", "secure storage read failed: " + describe(cause));
  }
}

async function writeRaw(storageKey: string, value: string, secret?: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(storageKey, value);
  } catch (cause) {
    throw new SecureStorageError(
      "write",
      "secure storage write failed: " + sanitize(describe(cause), secret),
    );
  }
}

/** Trimmed key, or null when nothing usable is stored. */
export async function readApiKey(): Promise<string | null> {
  const raw = await readRaw(AI_API_KEY_STORAGE_KEY);
  const trimmed = raw?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export async function writeApiKey(key: string): Promise<void> {
  const value = key.trim();
  if (value.length === 0) {
    throw new SecureStorageError("write", "api key is empty");
  }
  await writeRaw(AI_API_KEY_STORAGE_KEY, value, value);
}

/** Model override; null means "use the provider default". */
export async function readModelName(): Promise<string | null> {
  const raw = await readRaw(AI_MODEL_STORAGE_KEY);
  const trimmed = raw?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export async function writeModelName(model: string | null): Promise<void> {
  const value = model?.trim() ?? "";
  if (value.length === 0) {
    await SecureStore.deleteItemAsync(AI_MODEL_STORAGE_KEY).catch(() => undefined);
    return;
  }
  await writeRaw(AI_MODEL_STORAGE_KEY, value);
}

/** Privacy switch; defaults to on (PRD §6.4 P6). */
export async function readSendToProvider(): Promise<boolean> {
  const raw = await readRaw(AI_SEND_TO_PROVIDER_STORAGE_KEY);
  return raw !== FLAG_OFF;
}

export async function writeSendToProvider(enabled: boolean): Promise<void> {
  await writeRaw(AI_SEND_TO_PROVIDER_STORAGE_KEY, enabled ? FLAG_ON : FLAG_OFF);
}

/**
 * Haptic feedback switch; defaults to on (P6).
 *
 * Not a secret, but it rides the same store as the AI switch because that is the
 * app's existing preference mechanism and M1's SQLite schema is frozen — no new
 * table is worth a boolean.
 */
export async function readHapticsEnabled(): Promise<boolean> {
  const raw = await readRaw(HAPTICS_ENABLED_STORAGE_KEY);
  return raw !== FLAG_OFF;
}

export async function writeHapticsEnabled(enabled: boolean): Promise<void> {
  await writeRaw(HAPTICS_ENABLED_STORAGE_KEY, enabled ? FLAG_ON : FLAG_OFF);
}

/**
 * App-level theme preference (P6): "system" follows the OS, the other two pin
 * the app. Stored beside the switches above for the same reason — the M1 schema
 * is frozen and no table is worth three strings.
 */
export const THEME_MODE_STORAGE_KEY = "collector.ui.themeMode";

/** The stored values are part of the on-device contract, like the keys above. */
export type ThemeMode = "system" | "light" | "dark";

const THEME_MODES: readonly string[] = ["system", "light", "dark"];

/** Anything absent, empty or unrecognised reads as "system" (never a broken UI). */
export async function readThemeMode(): Promise<ThemeMode> {
  return normalizeThemeMode(await readRaw(THEME_MODE_STORAGE_KEY));
}

/**
 * The same read on the JS thread, used once at launch.
 *
 * A theme is not a secret and the read is a single small key, but it *is* on the
 * first-frame path: if the app has to wait for an async round trip, a phone set
 * to 深色 shows one light frame first. expo-secure-store exposes a synchronous
 * read, so the store can start already correct. Callers must treat a throw (an
 * old dev build without the sync binding, or a web build with no store at all)
 * as "no preference".
 */
export function readThemeModeSync(): ThemeMode {
  return normalizeThemeMode(SecureStore.getItem(THEME_MODE_STORAGE_KEY));
}

function normalizeThemeMode(raw: string | null | undefined): ThemeMode {
  const value = raw?.trim() ?? "";
  return THEME_MODES.includes(value) ? (value as ThemeMode) : "system";
}

export async function writeThemeMode(mode: ThemeMode): Promise<void> {
  await writeRaw(THEME_MODE_STORAGE_KEY, mode);
}
/**
 * App-level language preference (owner request, 2026-11-29).
 *
 * Same shape as the theme: "system" follows the phone, the other two pin it. The
 * value is a preference, not a locale -- "follow the system" is a real choice the
 * user can come back to, so it cannot be represented by a missing key.
 */
export const LOCALE_PREFERENCE_STORAGE_KEY = "collector.ui.localePreference";

const LOCALE_PREFERENCES: readonly string[] = ["system", "zh", "en"];

export type LocalePreferenceValue = "system" | "zh" | "en";

/** Anything absent, empty or unrecognised reads as "system" (never a broken UI). */
export async function readLocalePreference(): Promise<LocalePreferenceValue> {
  const raw = await readRaw(LOCALE_PREFERENCE_STORAGE_KEY);
  const value = raw?.trim() ?? "";
  return LOCALE_PREFERENCES.includes(value) ? (value as LocalePreferenceValue) : "system";
}

export async function writeLocalePreference(preference: LocalePreferenceValue): Promise<void> {
  await writeRaw(LOCALE_PREFERENCE_STORAGE_KEY, preference);
}

function describe(cause: unknown): string {
  if (cause instanceof Error) {
    return cause.name + ": " + cause.message;
  }
  return String(cause);
}

/** Belt and braces: an adapter failure must never echo the secret it held. */
function sanitize(detail: string, secret?: string): string {
  if (secret === undefined || secret.length === 0) {
    return detail;
  }
  return detail.split(secret).join("[redacted]");
}
