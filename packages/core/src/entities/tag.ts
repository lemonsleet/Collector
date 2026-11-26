/**
 * Tag provenance (ARCHITECTURE §3.2 `tags.kind`):
 * - system: seeded controlled vocabulary
 * - ai: proposed by the model, needs confirmation
 * - user: created by the user
 */
export type TagKind = "system" | "ai" | "user";

export const TAG_KIND_VALUES = ["system", "ai", "user"] as const satisfies readonly TagKind[];

/** Source recorded on the item <-> tag edge (ARCHITECTURE §3.2 `item_tags.source`). */
export type TagSource = "system" | "ai" | "user";

export interface Tag {
  readonly id: string;
  readonly name: string;
  readonly kind: TagKind;
}

/**
 * Item <-> tag edge. `confirmed = false` rows stay in the pending queue and
 * must not be used for filtering (ARCHITECTURE §9.3-3).
 */
export interface ItemTag {
  readonly itemId: string;
  readonly tagId: string;
  readonly source: TagSource;
  readonly confidence: number | null;
  readonly confirmed: boolean;
}
