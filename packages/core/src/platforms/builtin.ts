import type { PlatformDef } from "./types";

/**
 * The built-in registry seeded into `platforms` by migration v2
 * (apps/mobile/src/data/schema.ts) and used as the offline / pre-migration
 * fallback by the app.
 *
 * Order is resolution order AND chip order (ascending sortOrder):
 * bilibili / youtube first, the generic `web` catch-all after them, local-only
 * record kinds (`image`, `note`) last. A future platform is one more entry here
 * plus one row in the table -- no union type, no switch, no UI change.
 *
 * Colors are brand hex values kept as DATA for future surfaces; the M1.5 chips
 * stay neutral (docs/ui/SPEC.md §2.3-3 forbids platform-colored chip surfaces,
 * see PlatformChip for how the color is used instead).
 */
export const BUILTIN_PLATFORMS: readonly PlatformDef[] = [
  {
    id: "bilibili",
    name: "B站",
    icon: "play-circle-outline",
    color: "#FB7299",
    urlPatterns: [
      "^https?://(?:[a-z0-9-]+\\.)?bilibili\\.com/video/",
      // Share sheet hands out short links; they must resolve before canonicalization
      // expands them (ARCHITECTURE §4.1 rule 1).
      "^https?://b23\\.tv/",
      "^https?://b23\\.cn/",
      "^https?://bili2233\\.cn/",
    ],
    parserKey: "bilibili",
    deepLinkScheme: "bilibili://",
    enabled: true,
    sortOrder: 10,
  },
  {
    id: "youtube",
    name: "YouTube",
    icon: "logo-youtube",
    color: "#FF0000",
    urlPatterns: [
      "^https?://(?:[a-z0-9-]+\\.)?youtube\\.com/watch",
      "^https?://(?:[a-z0-9-]+\\.)?youtube\\.com/shorts/",
      "^https?://youtu\\.be/",
    ],
    parserKey: "youtube",
    deepLinkScheme: "youtube://",
    enabled: true,
    sortOrder: 20,
  },
  {
    // Catch-all: every http(s) page no specific platform claimed. Keep it after
    // the specific platforms so their patterns win.
    id: "web",
    name: "网页",
    icon: "globe-outline",
    color: "#6B7280",
    urlPatterns: ["^https?://"],
    parserKey: "web",
    deepLinkScheme: null,
    enabled: true,
    sortOrder: 30,
  },
  {
    // Local record kinds are caller-designated, never URL-routed; their patterns
    // only match this app's own pseudo-URLs (ARCHITECTURE §3.2 cover_path).
    id: "image",
    name: "图片",
    icon: "image-outline",
    color: "#0EA5E9",
    urlPatterns: ["^collector://image/"],
    parserKey: "image",
    deepLinkScheme: null,
    enabled: true,
    sortOrder: 40,
  },
  {
    id: "note",
    name: "笔记",
    icon: "document-text-outline",
    color: "#8B5CF6",
    urlPatterns: ["^collector://note/"],
    // No parser at all: a note is text the user typed (ARCHITECTURE §9.1).
    parserKey: null,
    deepLinkScheme: null,
    enabled: true,
    sortOrder: 50,
  },
];
