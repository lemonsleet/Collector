import type { Item } from "../entities";
import {
  EXPORT_SCHEMA_VERSION,
  type ExportCategoryV1,
  type ExportFolderV1,
  type ExportItemV1,
  type ExportV1,
} from "./schema";

/**
 * Everything an export needs that is neither an item nor a folder.
 *
 * The L2 category dictionary travels here because an item only carries
 * `categoryL2Id`: the id -> (l1, name) mapping cannot be derived from the items
 * themselves, and the caller already has the rows next to the folders.
 */
export interface ExportMeta {
  readonly exportedAt: number;
  readonly appVersion: string;
  /** L2 category rows (ARCHITECTURE §3.2); omitted or empty is a valid export. */
  readonly categories?: readonly ExportCategoryV1[];
}

/** One folder plus its membership, in the folder's display order. */
export interface ExportFolderInput {
  readonly id: string;
  readonly name: string;
  readonly itemIds: readonly string[];
}

/**
 * An item plus the confirmed tag names. Tags live in item_tags, not on Item, so
 * the caller supplies them; an Item on its own is still accepted.
 */
export interface ExportItemInput extends Item {
  readonly tags?: readonly string[];
}

/**
 * Project one item onto the v1 contract. Pure shape mapping: the caller is
 * responsible for soft-delete filtering, this function never invents values.
 */
export function toExportItem(item: ExportItemInput): ExportItemV1 {
  return {
    id: item.id,
    platform: item.platform,
    urlCanonical: item.urlCanonical,
    title: item.title,
    authorName: item.authorName,
    coverPath: item.coverPath,
    bodyText: item.bodyText,
    summary: item.summary,
    summarySource: item.summarySource,
    notes: item.notes,
    categoryL1: item.categoryL1,
    // The id into `categories`, not the display name: L2 names are user-editable
    // and not unique, so a name would be lossy and ambiguous to import.
    categoryL2: item.categoryL2Id,
    // Copy the arrays: the export file must not alias mutable in-memory state.
    tags: item.tags === undefined ? [] : [...item.tags],
    origin: [...item.origin],
    savedAt: item.savedAt,
  };
}

/**
 * Assemble the complete v1 document (ARCHITECTURE §3.5).
 *
 * Field order follows the contract so a human can read a diff. Folder
 * membership is filtered to the exported items: a membership row pointing at a
 * soft-deleted item must not resurrect it on import.
 */
export function buildExportPayload(
  items: readonly ExportItemInput[],
  folders: readonly ExportFolderInput[],
  meta: ExportMeta,
): ExportV1 {
  const exportedIds = new Set(items.map((item) => item.id));
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: meta.exportedAt,
    appVersion: meta.appVersion,
    items: items.map(toExportItem),
    folders: folders.map((folder): ExportFolderV1 => ({
      id: folder.id,
      name: folder.name,
      items: folder.itemIds.filter((id) => exportedIds.has(id)),
    })),
    categories: (meta.categories ?? []).map((category): ExportCategoryV1 => ({
      id: category.id,
      l1: category.l1,
      name: category.name,
    })),
  };
}
