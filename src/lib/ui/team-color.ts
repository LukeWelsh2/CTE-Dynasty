// Team monogram fill (design system v4, docs/DESIGN.md "Team monogram"): a fantasy team with no uploaded logo shows its
// abbreviation in white on a round disc. The disc is the team's primary colour, 45% desaturated, then mixed toward a
// near-black ink only until the white letters reach WCAG 4.5:1 — so a pale or neon team colour still reads, and a
// dark one is barely touched. Pure (no DOM), so `TeamLogo` (server-safe) and the unit tests share it.

/** White letters on this fill pass 4.5:1 (5.75:1). Used when a team has no colour or an unreadable one. */
export const MONOGRAM_FALLBACK = "#656667";

/** The ink the fill is mixed toward (a near-black with a hint of blue, like the v4 label colour). */
const MIX_INK: Rgb = [28, 28, 30];
/** How much of the team colour's own saturation survives (v4: 55%). */
const KEEP_SATURATION = 0.55;
const TARGET = 4.5;

type Rgb = [number, number, number];

/** "#abc", "#aabbcc", "aabbcc" or "#aabbccdd" (alpha ignored) → [r, g, b]; anything else → null. */
export function parseHexColor(input: string | null | undefined): Rgb | null {
  if (typeof input !== "string") return null;
  const m = input.trim().replace(/^#/, "");
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(m)) return null;
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

/** WCAG 2 relative luminance of an sRGB colour (0–255 channels). */
export function relativeLuminance([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** WCAG contrast ratio between two colours (≥ 1). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const toHex = (c: Rgb) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

const cache = new Map<string, string>();

/**
 * The disc colour behind a team's white monogram letters: the team colour muted toward near-black until white text
 * passes 4.5:1. Invalid or empty input → `MONOGRAM_FALLBACK`. Always returns a `#rrggbb` hex.
 */
export function teamMonogramFill(primaryColor?: string | null): string {
  const raw = parseHexColor(primaryColor);
  if (!raw) return MONOGRAM_FALLBACK;
  const key = toHex(raw);
  const hit = cache.get(key);
  if (hit) return hit;
  const grey = 0.299 * raw[0] + 0.587 * raw[1] + 0.114 * raw[2];
  const muted = raw.map((v) => v * KEEP_SATURATION + grey * (1 - KEEP_SATURATION)) as Rgb;
  const white: Rgb = [255, 255, 255];
  let out: Rgb = muted;
  // start with a light touch of ink (v4: 18%) and add 4% at a time; the ink itself passes 17:1, so this always ends
  for (let t = 0.18; t <= 1.0001; t += 0.04) {
    out = muted.map((v, i) => Math.round(v * (1 - t) + MIX_INK[i]! * t)) as Rgb;
    if (contrastRatio(white, out) >= TARGET) break;
  }
  const hex = toHex(out);
  if (cache.size > 256) cache.clear();
  cache.set(key, hex);
  return hex;
}
