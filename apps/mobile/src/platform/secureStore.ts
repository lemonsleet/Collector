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
