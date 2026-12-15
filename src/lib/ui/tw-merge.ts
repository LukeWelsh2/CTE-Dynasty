// One tailwind-merge for the whole app (design system v5 Press Box).
//
// Plain `twMerge` does not know the theme keys in tailwind.config.ts, so it guesses: `text-footnote` looks like a
// text colour (cn("text-footnote text-muted") would drop the type role), `shadow-card` looks like a shadow colour,
// `rounded-card` is not a radius, `font-demi` reads as a font family (so it would drop `font-voice`) and
// `tracking-label` is not grouped at all. This merger registers every key so conflicts resolve by group:
// a type role conflicts with another type role or text-[Npx], never with a colour.
//
// Keep the lists in step with tailwind.config.ts (fontSize, fontFamily, fontWeight, letterSpacing, borderRadius,
// boxShadow, zIndex, opacity). `cn` in src/lib/utils.ts and every kit file use it. Pure, server-safe.
import { extendTailwindMerge } from "tailwind-merge";
import { clsx, type ClassValue } from "clsx";

/** The type roles (tailwind.config.ts `fontSize`; docs/DESIGN.md §2). */
export const TYPE_ROLES = [
  // Figtree text
  "large-title",
  "title-2",
  "headline-lg",
  "headline",
  "body",
  "callout",
  "subhead",
  "button",
  "post",
  "footnote",
  "badge",
  "count",
  "manager",
  // the voice (Barlow Semi Condensed)
  "display",
  "display-lg",
  "display-sm",
  "display-xs",
  "kicker",
  "head",
  "sbar",
  "sbar-sm",
  "banner",
  "chip",
  "chip-sm",
  "tab",
  "tabbar",
  "switch",
  "nav",
  "nav-sm",
  "bar",
  "wordmark",
  "status",
  "week",
  "abbr",
  "tile",
  "label",
  "figure-lg",
  "figure",
  "figure-md",
  "figure-sm",
  "rank",
  "watermark",
  // Saira numerals
  "score",
  "score-row",
  "score-lg",
  "score-xl",
  "score-md",
  "score-tile",
  "slot",
] as const;

/** Named font families (tailwind.config.ts `fontFamily`, beyond sans / mono). */
export const FONT_KEYS = ["voice", "label", "score", "num"] as const;

/** Named weights beyond Tailwind's own (tailwind.config.ts `fontWeight`): `font-demi` = 600, the voice only. */
export const WEIGHT_KEYS = ["demi"] as const;

/** Named letter spacings (tailwind.config.ts `letterSpacing`). */
export const TRACKING_KEYS = ["label", "head", "tab"] as const;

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

/** tailwind-merge that knows the theme keys. */
export const twMergeV4 = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...TYPE_ROLES] }],
      "font-family": [{ font: [...FONT_KEYS] }],
      "font-weight": [{ font: [...WEIGHT_KEYS] }],
      tracking: [{ tracking: [...TRACKING_KEYS] }],
      rounded: [{ rounded: [...RADIUS_KEYS] }],
      shadow: [{ shadow: [...SHADOW_KEYS] }],
      z: [{ z: [...Z_KEYS] }],
      opacity: [{ opacity: ["dim"] }],
    },
  },
});

/** clsx + the theme-aware merge: the kit's (and the app's) class combiner. */
export function cnV4(...inputs: ClassValue[]): string {
  return twMergeV4(clsx(inputs));
}
