import type { CategoryL1, ItemOrigin, Platform, SummarySource } from "../entities";

/**
 * Export contract version (ARCHITECTURE §3.5).
 * Fields are append-only: never rename or remove one; new fields must be optional
 * so the importer can ignore unknown keys.
 */
export const EXPORT_SCHEMA_VERSION = 1;

/** One item inside an export file (camelCase, unlike the DB rows). */
export interface ExportItemV1 {
  id: string;
  platform: Platform;
  urlCanonical: string;
  title: string | null;
  authorName: string | null;
  /** Relative path inside the app-private cover directory; may be stale after restore. */
  coverPath: string | null;
  bodyText: string | null;
  summary: string | null;
  summarySource: SummarySource | null;
  notes: string | null;
  categoryL1: CategoryL1 | null;
  categoryL2: string | null;
  tags: string[];
  origin: ItemOrigin[];
  savedAt: number;
}

export interface ExportFolderV1 {
  id: string;
  name: string;
  /** Item ids, in the folder's display order. */
  items: string[];
}

export interface ExportCategoryV1 {
  id: string;
  l1: CategoryL1;
  name: string;
}

/**
 * Collector backup v1 -- the only cross-batch contract in M1 (ARCHITECTURE §3.5).
 * Images are NOT included: coverPath is a relative path and may break after a
 * device change, which the export screen must say explicitly.
 */
export interface ExportV1 {
  schemaVersion: typeof EXPORT_SCHEMA_VERSION;
  exportedAt: number;
  appVersion: string;
  items: ExportItemV1[];
  folders: ExportFolderV1[];
  categories: ExportCategoryV1[];
}
