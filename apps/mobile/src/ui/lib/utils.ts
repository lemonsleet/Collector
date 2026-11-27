import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Reusables-style `cn` helper.
 *
 * tailwind-merge ships without knowledge of the SPEC §11.1 fontSize scale, so it
 * treats `text-label` as a text *color* and drops it whenever a later
 * `text-ink-*` comes along. Registering the scale here keeps size and color in
 * separate conflict groups, which is what makes `cn("text-label text-ink",
 * "text-danger")` degrade into the intended "keep the size, swap the color".
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["display", "title", "heading", "body", "label", "meta", "caption"] },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
