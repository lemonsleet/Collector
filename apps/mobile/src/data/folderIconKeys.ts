/**
 * The icon stored on a category (`folders.icon`, schema v4).
 *
 * WHAT IS STORED: a MaterialCommunityIcons glyph name such as `database-outline`.
 * Not an image, not a numeric id -- a name is readable in the database, survives a
 * font upgrade that keeps the name, and needs no lookup table to interpret.
 *
 * WHY THERE IS NO CLOSED WHITELIST ANY MORE: the picker offers the whole font
 * (7,448 glyphs, searchable), so a fixed 18-key set would be a wall the user hits
 * one tap after the sheet opens. The data layer therefore validates the SHAPE of
 * the value (a safe glyph-name string) and the UI resolves it against the bundled
 * glyphmap when drawing, falling back to the plain folder glyph for a name this
 * build does not have. That keeps the repository free of UI imports and lets the
 * icon set grow without a migration.
 *
 * NULL stays a legitimate value: "never chosen" -> the default folder glyph.
 */

/** The glyph a category shows until the user picks one. */
export const DEFAULT_FOLDER_ICON = "folder-outline";

/**
 * Glyph names are lowercase letters, digits and hyphens (MaterialCommunityIcons
 * naming). Anchored so a stored value can never carry quotes, markup or a path.
 */
const GLYPH_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Longest accepted glyph name; the longest real one is far shorter. */
export const FOLDER_ICON_MAX_LENGTH = 64;

/** True when `value` has the shape of a glyph name (not that the font has it). */
export function isFolderIconName(value: string): boolean {
  return GLYPH_NAME_PATTERN.test(value);
}

/**
 * Normalize a value about to be stored: a well-shaped name is kept, anything else
 * becomes null (the default glyph) instead of failing the write.
 *
 * Dropping rather than throwing is deliberate -- the caller is a picker tap, and a
 * rejected icon must not lose the rest of the edit.
 */
export function normalizeFolderIcon(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > FOLDER_ICON_MAX_LENGTH) {
    return null;
  }
  return isFolderIconName(trimmed) ? trimmed : null;
}
