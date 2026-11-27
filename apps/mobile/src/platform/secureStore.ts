import type { BilibiliCredentials } from "@collector/core";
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

/**
 * Bilibili import credentials (IMPORT-BILIBILI §5).
 *
 * One JSON document under one key: SESSDATA / bili_jct / DedeUserID plus the
 * profile facts the account row needs. It is written only after nav confirmed
 * isLogin, and read by the importer at the start of a run. It is never rendered,
 * logged, put in an error, exported, or included in a crash report.
 */
export const BILIBILI_ACCOUNT_STORAGE_KEY = "collector.bilibili.account";

export type BilibiliAuthState = "connected" | "expired";

export interface BilibiliStoredAccount {
  readonly credentials: BilibiliCredentials;
  /** Nickname from nav; null until a nav check succeeds. */
  readonly name: string | null;
  /** Account mid (DedeUserID); used for the folder list. */
  readonly mid: string;
  readonly authState: BilibiliAuthState;
  /** 0 means "logged in but never verified"; the store re-verifies then. */
  readonly verifiedAt: number;
  readonly savedAt: number;
}

/** Read the stored account, or null when absent/corrupt. */
export async function readBilibiliAccount(): Promise<BilibiliStoredAccount | null> {
  const raw = await readRaw(BILIBILI_ACCOUNT_STORAGE_KEY);
  if (raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return parseStoredAccount(parsed);
  } catch {
    // A corrupt blob is "not connected": do not surface raw JSON anywhere.
    return null;
  }
}

export async function writeBilibiliAccount(account: BilibiliStoredAccount): Promise<void> {
  const payload = JSON.stringify({
    credentials: {
      sessData: account.credentials.sessData,
      biliJct: account.credentials.biliJct,
      dedeUserId: account.credentials.dedeUserId,
    },
    name: account.name,
    mid: account.mid,
    authState: account.authState,
    verifiedAt: account.verifiedAt,
    savedAt: account.savedAt,
  });
  await writeRaw(BILIBILI_ACCOUNT_STORAGE_KEY, payload, account.credentials.sessData);
}

/** Logout: remove the only on-device copy of the session. */
export async function clearBilibiliAccount(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(BILIBILI_ACCOUNT_STORAGE_KEY);
  } catch (cause) {
    throw new SecureStorageError("write", "bilibili credentials clear failed: " + describe(cause));
  }
}

/** Flip the stored account to 已过期 without deleting the user's imported data. */
export async function markBilibiliAccountExpired(): Promise<void> {
  const account = await readBilibiliAccount();
  if (account === null) {
    return;
  }
  await writeBilibiliAccount({
    ...account,
    authState: "expired",
    verifiedAt: Date.now(),
  });
}

function parseStoredAccount(value: unknown): BilibiliStoredAccount | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const credentials = record.credentials;
  if (typeof credentials !== "object" || credentials === null || Array.isArray(credentials)) {
    return null;
  }
  const cookie = credentials as Record<string, unknown>;
  const sessData = readNonEmptyString(cookie.sessData);
  const biliJct = readNonEmptyString(cookie.biliJct);
  const dedeUserId = readNonEmptyString(cookie.dedeUserId);
  const mid = readNonEmptyString(record.mid);
  if (sessData === null || biliJct === null || dedeUserId === null || mid === null) {
    return null;
  }
  const name =
    record.name === null || record.name === undefined ? null : readNonEmptyString(record.name);
  const authState = record.authState === "expired" ? "expired" : "connected";
  return {
    credentials: { sessData, biliJct, dedeUserId },
    name,
    mid,
    authState,
    verifiedAt: typeof record.verifiedAt === "number" ? record.verifiedAt : 0,
    savedAt: typeof record.savedAt === "number" ? record.savedAt : 0,
  };
}

function readNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}
