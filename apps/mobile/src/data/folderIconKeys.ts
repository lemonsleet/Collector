/**
 * The icon keys a category may store (`folders.icon`, schema v4).
 *
 * A pure module on purpose: the repository needs the whitelist to validate writes,
 * and the icon picker needs the same list to render its "Common" tab. Keeping it
 * here means neither side has to import the other, and a UI test can load the keys
 * without dragging expo-sqlite into the bundle.
 *
 * The value stored is a KEY, not an image: the UI maps it to a glyph, so changing
 * the icon set is a UI change and never a migration. NULL stays a legitimate value
 * ("never chosen" -> the default folder glyph).
 */
export const FOLDER_ICONS = [
  "folder",
  "folder-open",
  "bookmark",
  "archive",
  "book",
  "code",
  "database",
  "image",
  "camera",
  "film",
  "coffee",
  "music",
  "terrain",
  "pin",
  "star",
  "bulb",
  "link",
  "tray",
] as const;

export type FolderIcon = (typeof FOLDER_ICONS)[number];

/**
 * The MaterialCommunityIcons glyph each key renders as.
 *
 * Separate from the key so a key is a stable contract ("this category is about
 * cameras") while the glyph is a presentation choice that can be restyled without
 * touching stored data.
 */
export const FOLDER_ICON_GLYPHS: Readonly<Record<FolderIcon, string>> = {
  folder: "folder-outline",
  "folder-open": "folder-open-outline",
  bookmark: "bookmark-outline",
  archive: "archive-outline",
  book: "book-outline",
  code: "code-tags",
  database: "database-outline",
  image: "image-outline",
  camera: "camera-outline",
  film: "filmstrip",
  coffee: "coffee-outline",
  music: "music",
  terrain: "terrain",
  pin: "map-marker-outline",
  star: "star-outline",
  bulb: "lightbulb-outline",
  link: "link-variant",
  tray: "tray-full",
};

/** True when `key` is one the picker offers. */
export function isFolderIcon(key: string): key is FolderIcon {
  return (FOLDER_ICONS as readonly string[]).includes(key);
}

/** null stays null (the default glyph); an unknown key is dropped to null too. */
export function normalizeFolderIcon(key: string | null): FolderIcon | null {
  if (key === null) {
    return null;
  }
  return isFolderIcon(key) ? key : null;
}
