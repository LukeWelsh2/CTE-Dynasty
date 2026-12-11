// NFL team colours for the player card's band (Stage 4, S4-F). Public facts, not league data: each club's primary and
// secondary colour (the same values as NFL_TEAMS in ./teams, kept in one place there) and the band fill made from
// them. Pure: no imports beyond ./teams, safe for client and tests.
//
//   bandFor(abbr)        → { fill, from } | null — the primary darkened toward black only until white text and the
//                          84% white of secondary text both reach 4.5:1 (WCAG AA); a light primary that would need more
//                          than 30% darkening (gold, tan) takes its darker secondary instead, as the club's own kit does
//   bandFill(hex)        → the darkened colour for one hex, with how far it was darkened
//   logoNeedsDisc(abbr)  → true when the club's logo is mostly the band's own colour and needs a white disc behind it
//   contrastRatio(a, b)  → WCAG contrast of two hex colours
import { NFL_TEAM_BY_ABBR } from "./teams";

type Rgb = [number, number, number];

function hexRgb(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;

function lum([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function ratio(a: Rgb, b: Rgb): number {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** WCAG contrast ratio of two hex colours (1–21); 1 when either can't be read. */
export function contrastRatio(a: string, b: string): number {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return x && y ? ratio(x, y) : 1;
}

/** The 84% white the band's secondary text uses, mixed over `c`. */
const soft = (c: Rgb): Rgb => c.map((v) => Math.round(v + (255 - v) * 0.84)) as Rgb;

export interface BandFill {
  /** the fill, "#RRGGBB" */
  fill: string;
  /** how far toward black it was darkened, 0–90 (%) */
  darkened: number;
}

/** Darken `hex` toward black in 2% steps until white and 84% white both reach 4.5:1 on it; null for a bad hex. */
export function bandFill(hex: string): BandFill | null {
  const base = hexRgb(hex);
  if (!base) return null;
  for (let step = 0; step <= 45; step++) {
    const t = step * 0.02;
    const c = base.map((v) => Math.round(v * (1 - t))) as Rgb;
    if (ratio([255, 255, 255], c) >= 4.5 && ratio(soft(c), c) >= 4.5) return { fill: toHex(c), darkened: step * 2 };
  }
  return null;
}

/** The band for an NFL team: its primary (or, for a light primary, its darker secondary), darkened for AA. */
export function bandFor(abbr: string | null | undefined): (BandFill & { from: "primary" | "secondary" }) | null {
  const t = abbr ? NFL_TEAM_BY_ABBR[abbr] : undefined;
  if (!t) return null;
  const p = bandFill(t.primary);
  if (!p) return null;
  if (p.darkened > 30) {
    const s = bandFill(t.secondary);
    if (s && s.darkened < p.darkened) return { ...s, from: "secondary" };
  }
  return { ...p, from: "primary" };
}

/** A neutral band for a player with no NFL team (free agent, retired). */
export const NEUTRAL_BAND = "#3A3B3C";

/**
 * Clubs whose logo is mostly the colour of their own band (more than half its pixels within 1.6:1 of it), so the logo
 * sits on a white disc there. A fixed list (the logos are fixed art): never measured on a canvas at run time.
 */
const DISC_LOGOS = new Set(["NYG", "NYJ", "LAR", "IND", "DAL", "DET", "SF", "TB", "WAS"]);

export function logoNeedsDisc(abbr: string | null | undefined): boolean {
  return !!abbr && DISC_LOGOS.has(abbr);
}
