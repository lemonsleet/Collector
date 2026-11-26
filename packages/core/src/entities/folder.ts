/** User-defined collection folder (ARCHITECTURE §3.2 `folders`). */
export interface Folder {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly createdAt: number;
}

/** Folder membership. Deleting a folder must not delete its items (AC-24). */
export interface FolderItem {
  readonly folderId: string;
  readonly itemId: string;
  readonly addedAt: number;
}
