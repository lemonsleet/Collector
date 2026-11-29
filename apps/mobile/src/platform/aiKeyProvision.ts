import { readApiKey, writeApiKey } from "./secureStore";

/**
 * Provisioning the AI key without a settings page.
 *
 * REQUIREMENTS-V2 decision 4 removed the provider/key screen, but a key still has
 * to get onto the phone or auto-organize can never run. Option A (owner,
 * 2026-11-29) keeps the key out of the APK and out of git: a provisioning call
 * seeds secure storage once, and nothing in the UI ever shows the value again.
 *
 * The seed is EXPO_PUBLIC_DEEPSEEK_API_KEY in apps/mobile/.env. That file is
 * gitignored and is the only place the value lives at build time. It IS inlined
 * into the JS bundle (babel-preset-expo inlines EXPO_PUBLIC_*), so this is a
 * deliberate trade: the key is extractable from the APK. Its advantage over
 * seeding by hand is that it is one call in one file, deletable the moment a
 * real first-run entry exists.
 *
 * The write happens once: an existing stored key is never overwritten, so a
 * later build with a different seed cannot silently replace what the user has.
 */
const SEED_KEY = process.env.EXPO_PUBLIC_DEEPSEEK_API_KEY ?? "";

/** True when this build carries a seed at all; the settings row uses it. */
export function hasProvisionedKey(): boolean {
  return SEED_KEY.trim().length > 0;
}

/**
 * Seed the key on launch when the build carries one and the phone has none.
 * Resolves true only when this call actually wrote a key.
 */
export async function provisionApiKeyOnce(): Promise<boolean> {
  const seed = SEED_KEY.trim();
  if (seed.length === 0) {
    return false;
  }
  try {
    if ((await readApiKey()) !== null) {
      return false;
    }
    await writeApiKey(seed);
    return true;
  } catch {
    // A failed seed is not fatal: auto-organize simply stays off until a later
    // launch succeeds, and the settings row keeps reporting the real state.
    return false;
  }
}
