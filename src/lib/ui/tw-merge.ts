// One tailwind-merge for the whole app (design system v4).
//
// Plain `twMerge` does not know the v4 theme keys in tailwind.config.ts, so it guesses: `text-footnote` looks like a
// text colour (cn("text-footnote text-muted") would drop the type role), `shadow-card` looks like a shadow colour, and
// `rounded-card` is not a radius. This merger registers every v4 key so conflicts resolve by group:
// a type role conflicts with another type role or text-[Npx], never with a colour.
//
// Keep the lists in step with tailwind.config.ts (fontSize, borderRadius, boxShadow, zIndex, opacity, spacing).
// `cn` in src/lib/utils.ts and every kit file use it. Pure, server-safe.
import { extendTailwindMerge } from "tailwind-merge";
import { clsx, type ClassValue } from "clsx";

/** The v4 type roles (tailwind.config.ts `fontSize`; docs/DESIGN.md §2). */
export const TYPE_ROLES = [
  "large-title",
  "title-2",
  "headline-lg",
  "headline",
  "body",
  "callout",
  "subhead",
  "button",
  "post",
  "tile",
  "footnote",
  "label",
  "sbar",
  "badge",
  "tab",
  "count",
  "score",
  "score-row",
  "slot",
  "manager",
] as const;

/** Named radii (tailwind.config.ts `borderRadius`, beyond Tailwind's own sm…3xl). */
export const RADIUS_KEYS = ["2xs", "chip", "control", "bcard", "field", "tile", "card", "banner", "box", "sheet"] as const;

/** Named shadows (tailwind.config.ts `boxShadow`). */
export const SHADOW_KEYS = [
  "panel",
  "card",
  "you",
  "bcard",
  "raised",
  "pop",
  "cbtn",
  "float",
  "btn",
  "bar-top",
  "bar-bottom",
  "glow-live",
  "glow-gold",
] as const;

/** Named layers (tailwind.config.ts `zIndex`). */
export const Z_KEYS = ["sticky", "topbar", "tabbar", "scrim", "sheet", "toast"] as const;

/** tailwind-merge that knows the v4 theme keys. */
export const twMergeV4 = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...TYPE_ROLES] }],
      rounded: [{ rounded: [...RADIUS_KEYS] }],
      shadow: [{ shadow: [...SHADOW_KEYS] }],
      z: [{ z: [...Z_KEYS] }],
      opacity: [{ opacity: ["dim"] }],
    },
  },
});

/** clsx + the v4-aware merge: the kit's (and the app's) class combiner. */
export function cnV4(...inputs: ClassValue[]): string {
  return twMergeV4(clsx(inputs));
}
