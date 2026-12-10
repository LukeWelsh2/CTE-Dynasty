// Championship odds as text (pure; shared by the Playoff Bracket page, the League hub's bracket preview and Standings).
// One switch, ODDS_STYLE, decides how every odds string on screen reads:
//   "american": fair American odds rounded to board steps ("+325", "−170"; owner decision D6, the default)
//   "percent":  the chance as a whole percent ("24%")
// The odds are fair (no margin), just for fun: no sportsbook names, no bet wording, no calls to action.

export type OddsStyle = "american" | "percent";

/** The one place the odds format is chosen. */
export const ODDS_STYLE: OddsStyle = "american";

/** True minus sign for negative odds on screen (the data keeps ASCII). */
export const MINUS = "−";

/** Largest price shown either way (a near-certain or near-hopeless team reads ±50000, never more). */
export const ODDS_CAP = 50_000;

/** Board rounding: under 1000 to the nearest 5, 1000–4999 to the nearest 50, 5000+ to the nearest 100. */
export function boardRound(abs: number): number {
  const step = abs < 1000 ? 5 : abs < 5000 ? 50 : 100;
  return Math.min(ODDS_CAP, Math.round(abs / step) * step);
}

/**
 * Fair American odds for a probability, with an ASCII sign ("+325", "-170"), or null when there is no price:
 * p ≥ 0.5 → −100p/(1−p); p < 0.5 → +100(1−p)/p; p = 0.5 → +100. Board-rounded (`boardRound`), capped at ±50000;
 * a rounded −100 reads +100. p ≤ 0 (can't win), p ≥ 1 (decided) and non-numbers → null.
 */
export function americanOdds(p: number | null | undefined): string | null {
  if (p === null || p === undefined || !Number.isFinite(p) || p <= 0 || p >= 1) return null;
  const raw = p > 0.5 ? -(100 * p) / (1 - p) : p < 0.5 ? (100 * (1 - p)) / p : 100;
  const v = boardRound(Math.abs(raw));
  if (v <= 100) return "+100";
  return raw < 0 ? `-${v}` : `+${v}`;
}

/**
 * A chance as a whole percent: "<1%" and ">99%" until decided, so a real price never sits beside "0%" and an
 * unclinched 99.8% never reads as a lock. Exactly 0 (never in any simulation) reads "0%". `decided` "won" → "100%",
 * "out" → "0%".
 */
export function pctText(p: number | null | undefined, decided?: "won" | "out" | null): string {
  if (decided === "won") return "100%";
  if (decided === "out") return "0%";
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  if (p <= 0) return "0%";
  if (p >= 1) return "100%";
  if (p >= 0.995) return ">99%";
  if (p < 0.005) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export interface FormatOddsOptions {
  /** the title is decided: "won" (the champion) reads "Champion", "out" reads "—" */
  decided?: "won" | "out" | null;
}

/**
 * The odds string for a probability in the chosen style. American: "+325" / "−170" (a true minus), "—" when the team
 * can't win (p = 0 or out), "Champion" once won. Percent: "24%", "<1%", "0%" once out, "100%" once won.
 */
export function formatOdds(p: number | null | undefined, style: OddsStyle = ODDS_STYLE, opts: FormatOddsOptions = {}): string {
  const decided = opts.decided ?? null;
  if (style === "percent") return pctText(p, decided);
  if (decided === "won") return "Champion";
  if (decided === "out") return "—";
  if (p !== null && p !== undefined && Number.isFinite(p) && p >= 1) return `${MINUS}${ODDS_CAP}`;
  const a = americanOdds(p);
  return a === null ? "—" : a.replace(/^-/, MINUS);
}

/** Odds read aloud: "plus 325", "minus 170", "no odds", "champion" (accessible names). */
export function oddsWords(text: string): string {
  if (text === "—") return "no odds";
  if (text === "Champion") return "champion";
  return text
    .replace(/^\+/, "plus ")
    .replace(new RegExp(`^[-${MINUS}]`), "minus ")
    .replace(/^</, "under ")
    .replace(/^>/, "over ");
}

/** The odds label for a column head in the chosen style ("Odds" in American, "Chance" in percent). */
export function oddsLabel(style: OddsStyle = ODDS_STYLE): string {
  return style === "percent" ? "Chance" : "Odds";
}

/**
 * Which way a price moved between two probabilities: "up" when the chance grew (a shorter price), "down" when it fell,
 * "same" when the shown strings are equal, null when either side has no price to compare.
 */
export function oddsMove(p: number | null | undefined, prev: number | null | undefined, style: OddsStyle = ODDS_STYLE): "up" | "down" | "same" | null {
  if (p === null || p === undefined || prev === null || prev === undefined) return null;
  const a = formatOdds(p, style);
  const b = formatOdds(prev, style);
  if (a === "—" || b === "—") return null;
  if (a === b) return "same";
  return p > prev ? "up" : "down";
}
