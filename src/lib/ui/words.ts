// The words the site writes the same way everywhere (docs/DESIGN.md §4): slot names, waiver budget amounts and the
// season line. Pure and server-safe, so pages, server-built strings (chat posts, recaps, errors) and tests share them.
// tests/format.test.ts pins them.
import { fmtMoney } from "@/lib/utils";

// ───────── Slot words ─────────
// A lineup slot written as a word (a sentence, an option, a sheet title). Slot pills keep the short codes (SlotPill).
// Keys and the labels leagues store (imported leagues keep "W/R/T" or "SUPERFLEX") both map here.
const SLOT_WORDS: Record<string, string> = {
  FLEX: "Flex",
  "W/R/T": "Flex",
  WRT: "Flex",
  WRRB: "RB/WR Flex",
  "W/R": "RB/WR Flex",
  "RB/WR": "RB/WR Flex",
  "WR/RB": "RB/WR Flex",
  REC: "WR/TE Flex",
  "W/T": "WR/TE Flex",
  "WR/TE": "WR/TE Flex",
  SFLEX: "Superflex",
  SUPERFLEX: "Superflex",
  "Q/W/R/T": "Superflex",
  // OP also takes a kicker, so it is not a superflex
  OP: "Offensive Player",
  DST: "DEF",
  "D/ST": "DEF",
  DEF: "DEF",
  IR: "Injured Reserve",
  TAXI: "Taxi Squad",
  TX: "Taxi Squad",
  BN: "Bench",
  BENCH: "Bench",
};

/** A slot key or stored slot label as a word: FLEX or W/R/T → "Flex", WRRB or W/R → "RB/WR Flex", REC or W/T →
 *  "WR/TE Flex", SFLEX or SUPERFLEX → "Superflex", OP → "Offensive Player", DST → "DEF", IR → "Injured Reserve",
 *  TAXI → "Taxi Squad", BN → "Bench". Positions ("QB") and anything unknown stay as written. */
export function slotWord(keyOrLabel: string | null | undefined): string {
  const raw = (keyOrLabel ?? "").trim();
  if (!raw) return "";
  return SLOT_WORDS[raw.toUpperCase().replace(/\s+/g, "")] ?? raw;
}

/** A league's lineup slot as a word, from its definition: a known key gives slotWord(key), else a known stored label
 *  gives slotWord(label), else the league's own label (or the key) as written — so an IDP or a commissioner's custom
 *  slot reads by its label ("IDP Flex"), never its key ("IDP_FLEX"). Same order as the player card's slot phrase. */
export function slotName(s: { key: string; label?: string | null }): string {
  const known = (raw: string | null | undefined) => !!raw && !!raw.trim() && slotWord(raw) !== raw.trim();
  if (known(s.key)) return slotWord(s.key);
  if (known(s.label)) return slotWord(s.label);
  return s.label?.trim() || s.key;
}

// ───────── Waiver budget ─────────

/** A waiver budget amount shown as an asset or a value label: fmtBudget(10) → "$10 Waiver Budget". Inside a sentence
 *  write "waiver budget" in sentence case instead; never "FAB". */
export function fmtBudget(n: number | null | undefined): string {
  return `${fmtMoney(n)} Waiver Budget`;
}

// ───────── The season line ─────────

export interface SeasonLineInput {
  /** the season (year) */
  season: number;
  /** the league phase: PRESEASON | REGULAR | PLAYOFFS | OFFSEASON | KEEPER | … */
  phase: string;
  /** the current week */
  week: number;
  /** settings.general.firstWeek (default 1) */
  firstWeek?: number;
  /** the last regular-season week (regularSeasonLastWeek(settings)) */
  lastRegularWeek: number;
  /** settings.playoffs.startWeek; 0 when the league has no playoffs */
  playoffStartWeek: number;
  /** settings.playoffs.teams; 0 when the league has no playoffs (default: playoffs when playoffStartWeek > 0) */
  playoffTeams?: number;
  /** the playoff round `week` belongs to ("Semifinals"); null outside the playoffs */
  roundName?: string | null;
  /** the last fantasy week (the championship's last week): a later week reads "Season complete" */
  lastWeek?: number;
  /** standings: the last week whose games count (default: the current week, capped at the last regular week) */
  throughWeek?: number;
  /** standings of a finished, earlier season */
  past?: boolean;
}

/** `standings`: the standings family's line ("Through Week 12 · Playoffs start Week 15"). `hub`: the League hub's
 *  kicker, without the week (its This Week module says it): "Playoffs start Week 15". */
export type SeasonLineForm = "standings" | "hub";

const PHASE_WORDS: Record<string, string> = {
  PRESEASON: "Preseason",
  REGULAR: "Regular season",
  PLAYOFFS: "Playoffs",
  OFFSEASON: "Offseason",
  KEEPER: "Keeper window",
};

/**
 * Where the season stands, in sentence case (a kicker sets it in caps): the one builder for the standings family and
 * the League hub. `size: "short"` is the form for narrow screens (a FitText pair), never longer than the full one.
 *
 * standings: "Through Week 12 · Playoffs start Week 15" · "Season starts Week 1 · Playoffs start Week 15" ·
 *   "Semifinals · Week 16" · "Season complete" · "2025 Season · Final standings"
 * hub: "Playoffs start Week 15" · "Last regular-season week · Playoffs start Week 15" · "Playoffs · Semifinals" ·
 *   "2026 Season" (no playoffs) · "Offseason · 2026"
 */
export function seasonLine(i: SeasonLineInput, form: SeasonLineForm, size: "full" | "short" = "full"): string {
  const short = size === "short";
  const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");
  if (i.past) return form === "standings" ? `${i.season} Season · Final standings` : `${i.season} Season`;

  const phase = i.phase.toUpperCase();
  const P = i.playoffStartWeek;
  const hasPlayoffs = P > 0 && (i.playoffTeams ?? 1) > 0;
  const starts = hasPlayoffs ? (short ? `Playoffs Week ${P}` : `Playoffs start Week ${P}`) : null;
  const first = i.firstWeek ?? 1;

  const inPlayoffs = phase === "PLAYOFFS" || (phase === "REGULAR" && hasPlayoffs && i.week >= P);
  if (inPlayoffs) {
    if (i.lastWeek != null && i.week > i.lastWeek) return "Season complete";
    const round = i.roundName || null;
    if (form === "hub") return round ? (short ? round : `Playoffs · ${round}`) : "Playoffs";
    return round ? `${round} · Week ${i.week}` : `Playoffs · Week ${i.week}`;
  }

  if (phase === "REGULAR") {
    if (i.week < first) return join(`Season starts Week ${first}`, starts);
    if (form === "standings") return join(`Through Week ${Math.max(first, i.throughWeek ?? Math.min(i.week, i.lastRegularWeek))}`, starts);
    if (!hasPlayoffs) return `${i.season} Season`;
    if (i.week >= i.lastRegularWeek) return join(short ? "Last regular week" : "Last regular-season week", starts);
    return `Playoffs start Week ${P}`;
  }

  const word = PHASE_WORDS[phase] ?? (phase ? phase.charAt(0) + phase.slice(1).toLowerCase() : "Season");
  return `${word} · ${i.season}`;
}
