import Ionicons from "@expo/vector-icons/Ionicons";

import { DEFAULT_FOLDER_ICON } from "../../data/folderIconKeys";
import { iconSize } from "../tokens";
import { useColors } from "../useColors";
import { isKnownGlyph } from "../folderIcons";

interface FolderIconProps {
  /** Stored glyph name; null renders the default folder glyph. */
  readonly icon: string | null;
  readonly size?: number;
  /** Tint override; the default is the secondary ink, like the row text. */
  readonly color?: string;
}

/**
 * The glyph for one category's stored icon name.
 *
 * Ionicons rather than MaterialCommunityIcons: MCI renders the wrong glyph on the
 * target device for any name above U+FFFF (see src/ui/folderIcons.ts for the
 * evidence). Ionicons renders correctly there and covers the same subjects.
 *
 * The stored value is validated against the bundled glyphmap HERE rather than in
 * the database: a name this build does not have (an older or newer build wrote it)
 * falls back to the default folder glyph instead of rendering nothing, because a
 * missing icon would leave a hole in the tree's left gutter and break the column.
 */
export function FolderIcon({ icon, size = iconSize.lg, color }: FolderIconProps) {
  const colors = useColors();
  const name = icon !== null && isKnownGlyph(icon) ? icon : DEFAULT_FOLDER_ICON;
  return <Ionicons name={name as never} size={size} color={color ?? colors.inkMuted} />;
}
