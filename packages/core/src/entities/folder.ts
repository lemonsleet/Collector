/**
 * User-defined collection folder (ARCHITECTURE §3.2 `folders`).
 *
 * `parentId` is the self-reference added in schema v3 (REQUIREMENTS-V2 §6.1):
 * NULL means a top-level category, otherwise the id of the containing one.
 * Nesting is unlimited; folderRepo owns the two invariants SQLite cannot
 * express here -- the parent must exist, and a move must not create a cycle.
 */
export interface Folder {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly sortOrder: number;
  readonly createdAt: number;
}

/** Folder membership. Deleting a folder must not delete its items (AC-24). */
export interface FolderItem {
  readonly folderId: string;
  readonly itemId: string;
  readonly addedAt: number;
}
