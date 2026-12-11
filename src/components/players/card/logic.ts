// Player card (Stage 4, S4-F): pure helpers shared by the card's server loader (@/lib/players/profile), its client
// components and tests/player-card.test.ts. No React, no database: safe for client, server and node:test.
//
//   CARD_TABS · cardTabFromParam   the five tabs and the ?tab= values (old ones mapped: gamelog → log,
//                                  projections → stats, transactions → contract)
//   ytdRank · ytdRankText          the YTD position rank and its population (see ytdRank)
//   startedCount · startedLabel    "Started n of m for this manager"
//   compactTitle                   the scrolled card's second title line, fullest form first
//   moneylineText · spreadText · impliedPoints · halfText   the Week N Matchup lines (ODDS_STYLE aware)
//   rankWords · rankTone           an opponent's rank against the position, in words and the roster rows' thirds
//   posPlural · heightText · minus · isBettingStory · scoringNote · dropWords
import { MINUS, pctText, type OddsStyle } from "@/lib/playoffs/odds-format";
import type { LeagueSettings } from "@/lib/settings/schema";

// ───────────────────────────── Tabs ─────────────────────────────

export const CARD_TABS = [
  { key: "overview", label: "Overview" },
  { key: "log", label: "Game Log" },
  { key: "news", label: "News" },
  { key: "stats", label: "Stats" },
  { key: "contract", label: "Contract" },
] as const;

export type CardTab = (typeof CARD_TABS)[number]["key"];

const OLD_TABS: Record<string, CardTab> = { gamelog: "log", "game-log": "log", projections: "stats", transactions: "contract" };

/** ?tab= → the card's tab. Old profile values keep working (gamelog, projections, transactions); anything else → overview. */
export function cardTabFromParam(raw: string | string[] | null | undefined): CardTab {
  const v = (Array.isArray(raw) ? raw[0] : raw)?.toLowerCase().trim() ?? "";
  if (CARD_TABS.some((t) => t.key === v)) return v as CardTab;
  return OLD_TABS[v] ?? "overview";
}

/** The ?tab= value a tab writes to the URL (none for Overview, the default). */
export function cardTabParam(tab: CardTab): string | null {
  return tab === "overview" ? null : tab;
}

// ───────────────────────────── Words ─────────────────────────────

const PLURAL: Record<string, string> = { QB: "QBs", RB: "RBs", WR: "WRs", TE: "TEs", K: "kickers", DEF: "defenses", DL: "linemen", LB: "linebackers", DB: "defensive backs" };

/** "QBs", "kickers", "defenses" (a sentence word for the position's population). */
export function posPlural(pos: string): string {
  return PLURAL[pos] ?? `${pos}s`;
}

/** The on-screen code for a position ("DEF" stays the app's code, as the position badge shows it). */
export const posCode = (pos: string) => (pos === "DST" ? "DEF" : pos);

/** "1st", "2nd", "11th" */
export function ord(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]!);
}

/** A true minus sign for negative numbers on screen ("-3.5" → "−3.5"); the data keeps ASCII. */
export function minus(s: string | number): string {
  return String(s).replace(/(^|[\s(])-(?=\d)/g, `$1${MINUS}`);
}

/** One decimal, true minus: 26.75 → "26.8", -1.2 → "−1.2"; null → "–". */
export function f1(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return minus((Math.round(n * 10) / 10).toFixed(1));
}

/** Height in inches (or the feed's "6'4\"" string) → "6′ 4″"; unknown → "–". */
export function heightText(h: string | number | null | undefined): string {
  if (h === null || h === undefined || h === "") return "–";
  const n = Number(h);
  if (Number.isFinite(n) && n > 0) return `${Math.floor(n / 12)}′ ${n % 12}″`;
  const m = /^(\d+)'\s*(\d+)/.exec(String(h));
  return m ? `${m[1]}′ ${m[2]}″` : String(h);
}

// ───────────────────────────── YTD rank ─────────────────────────────

export interface RankEntry {
  id: string;
  /** fantasy position (normalized; a team defense is its own position, DEF) */
  pos: string;
  /** games played this season */
  games: number;
  /** season fantasy points under the league's scoring */
  points: number;
}

/**
 * The YTD position rank. Population: every player at the player's position with at least one game played this
 * season; ordered by season fantasy points; ties share the better rank (rank = 1 + the number who scored more);
 * `of` is the population's size. A player with no game yet (or not in the list) has no rank: null.
 */
export function ytdRank(entries: readonly RankEntry[], playerId: string): { rank: number; of: number } | null {
  const me = entries.find((e) => e.id === playerId);
  if (!me || me.games < 1) return null;
  let of = 0;
  let better = 0;
  for (const e of entries) {
    if (e.pos !== me.pos || e.games < 1) continue;
    of++;
    if (e.points > me.points + 1e-9) better++;
  }
  return { rank: better + 1, of };
}

/** "12th of 38 QBs"; no rank → "–". */
export function ytdRankText(r: { rank: number; of: number } | null, pos: string): string {
  return r ? `${ord(r.rank)} of ${r.of} ${posPlural(pos)}` : "–";
}

// ───────────────────────────── Started n of m ─────────────────────────────

/**
 * How often his manager started him: m = the weeks in [fromWeek, throughWeek] in which he played a game (his
 * manager's weeks: from the week he joined the roster), n = those weeks he was in the starting lineup. Byes and
 * weeks he didn't play don't count.
 */
export function startedCount(i: { playedWeeks: readonly number[]; startedWeeks: readonly number[]; fromWeek: number; throughWeek: number }): { n: number; m: number } {
  const started = new Set(i.startedWeeks);
  let n = 0;
  let m = 0;
  for (const w of new Set(i.playedWeeks)) {
    if (w < i.fromWeek || w > i.throughWeek) continue;
    m++;
    if (started.has(w)) n++;
  }
  return { n, m };
}

/** The chip: "Started for You" (mine) · "Started by ABC" (another team's) · "Weeks Started" (nobody's). */
export function startedLabel(owner: { isMine: boolean; abbrev: string } | null): string {
  if (!owner) return "Weeks Started";
  return owner.isMine ? "Started for You" : `Started by ${owner.abbrev}`;
}

// ───────────────────────────── Compact title ─────────────────────────────

export interface CompactTitleInput {
  pos: string;
  nflTeam: string | null;
  /** this week's game: pre (or none yet), in (live), post (final), bye */
  state: "pre" | "in" | "post" | "bye" | "none";
  proj: number | null;
  pts: number | null;
  /** live clock ("Q3 8:17") */
  clock?: string | null;
  /** a reserve spot he can't score from */
  reserve?: "IR" | "TAXI" | null;
  /** ruled out (Out, IR, …) */
  out?: boolean;
  /** the injury word ("Out") */
  injuryWord?: string | null;
}

/**
 * The scrolled card's second title line, fullest form first (the UI takes the fullest that fits): the position and
 * NFL team, then the one number that matters now. Live forms carry `live` (the UI draws the live dot before them).
 *   pregame "QB CIN · Proj 18.2" → "Proj 18.2"
 *   live    "QB CIN · 12.4 Pts · Q3 8:17" → "12.4 Pts · Q3 8:17" → "12.4 · Q3 8:17"
 *   final   "QB CIN · Final · 21.5 Pts" → "Final · 21.5 Pts" → "Final · 21.5"
 */
export function compactTitle(i: CompactTitleInput): { live: boolean; forms: string[] } {
  const head = `${posCode(i.pos)}${i.nflTeam && i.pos !== "DEF" ? ` ${i.nflTeam}` : ""}`;
  const pts = f1(i.pts ?? 0);
  if ((i.state === "in" || i.state === "post") && i.out && !i.pts) {
    const w = i.injuryWord || "Out";
    return { live: false, forms: [`${head} · ${w} · ${pts} Pts`, `${w} · ${pts} Pts`, `${w} · ${pts}`] };
  }
  if (i.state === "in") {
    const c = i.clock ? ` · ${i.clock}` : "";
    return { live: true, forms: [`${head} · ${pts} Pts${c}`, `${pts} Pts${c}`, `${pts}${c}`] };
  }
  if (i.state === "post") return { live: false, forms: [`${head} · Final · ${pts} Pts`, `Final · ${pts} Pts`, `Final · ${pts}`] };
  if (i.state === "bye") return { live: false, forms: [`${head} · Bye Week`, "Bye Week"] };
  if (i.reserve) {
    const w = i.reserve === "IR" ? "Injured reserve" : "Taxi squad";
    return { live: false, forms: [`${head} · ${w}`, w, i.reserve === "IR" ? "IR" : "Taxi"] };
  }
  const proj = `Proj ${f1(i.proj)}`;
  if (i.out && i.injuryWord) return { live: false, forms: [`${head} · ${i.injuryWord} · ${proj}`, `${i.injuryWord} · ${proj}`, proj] };
  return { live: false, forms: [`${head} · ${proj}`, proj] };
}

// ───────────────────────────── Matchup lines (D6) ─────────────────────────────

/** A half-point line: 50.5 → "50.5", 41 → "41"; null → "–". */
export function halfText(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return minus(Number.isInteger(n) ? String(n) : (Math.round(n * 10) / 10).toFixed(1));
}

/** A team's spread: −10, +3.5, "Pick" at 0; null → "–". */
export function spreadText(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  if (n === 0) return "Pick";
  return n > 0 ? `+${halfText(n)}` : halfText(n);
}

/** Implied win chance of an American moneyline (−588 → 0.855, +438 → 0.186). */
export function moneylineChance(ml: number): number {
  return ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100);
}

/**
 * A stored moneyline in the league's odds style (ODDS_STYLE, @/lib/playoffs/odds-format): American "+438" / "−588"
 * (a true minus), or the implied chance "86%" in the percent style. null → "–".
 */
export function moneylineText(ml: number | null | undefined, style: OddsStyle): string {
  if (ml === null || ml === undefined || !Number.isFinite(ml) || ml === 0) return "–";
  if (style === "percent") return pctText(moneylineChance(ml));
  return ml > 0 ? `+${ml}` : minus(String(ml));
}

/** A team's points implied by its spread and the total: (total − spread) / 2 (favoured by 10 at 50.5 → 30.25). */
export function impliedPoints(teamSpread: number | null | undefined, total: number | null | undefined): number | null {
  if (teamSpread === null || teamSpread === undefined || total === null || total === undefined) return null;
  if (!Number.isFinite(teamSpread) || !Number.isFinite(total)) return null;
  return (total - teamSpread) / 2;
}

// ───────────────────────────── Opponent rank ─────────────────────────────

export type RankTone = "tough" | "easy" | "avg";

/** The roster rows' thirds: 1 … N/3 tough (red), the last third easy (green), the rest neutral. */
export function rankTone(rank: number, of: number): RankTone {
  if (!of) return "avg";
  if (rank <= Math.round(of / 3)) return "tough";
  if (rank > Math.round((2 * of) / 3)) return "easy";
  return "avg";
}

/** "12th toughest" (the top half) / "9th easiest" (the bottom half, counted from the easy end). */
export function rankWords(rank: number, of: number): string {
  const tough = rank <= of / 2;
  return `${ord(tough ? rank : of + 1 - rank)} ${tough ? "toughest" : "easiest"}`;
}

/** "(12th fewest)" / "(9th most)": the same count in points-allowed words. */
export function allowedWords(rank: number, of: number): string {
  const tough = rank <= of / 2;
  return `${ord(tough ? rank : of + 1 - rank)} ${tough ? "fewest" : "most"}`;
}

// ───────────────────────────── News ─────────────────────────────

/** Sportsbook and betting stories are left out of the card (one rule for every list: src/lib/players/logic.ts). */
export { isBettingStory } from "@/lib/players/logic";

// ───────────────────────────── Scoring note ─────────────────────────────

const PRESET_WORD: Record<string, string> = { PPR: "PPR", HALF_PPR: "Half PPR", STANDARD: "Standard (no PPR)", CUSTOM: "Custom scoring" };

/** "PPR · 4 pts a passing TD · TEs 1.5 a catch": the league's scoring, in the facts that move this position. */
export function scoringNote(
  scoring: Pick<LeagueSettings["scoring"], "preset" | "rules" | "positionOverrides"> & { useFieldGoalDistance?: boolean },
  pos: string,
): string {
  const parts = [PRESET_WORD[scoring.preset] ?? "Custom scoring"];
  const r = scoring.rules;
  const ov = scoring.positionOverrides?.[pos] ?? {};
  const v = (k: string) => ov[k] ?? r[k];
  const n = (x: number) => String(Math.round(x * 100) / 100);
  if (pos === "QB" && v("pass_td") !== undefined) parts.push(`${n(v("pass_td")!)} pts a passing TD`);
  if (["RB", "WR", "TE"].includes(pos) && v("rec") !== undefined && ov.rec !== undefined) parts.push(`${posPlural(pos)} ${n(v("rec")!)} a catch`);
  if (pos === "K") parts.push(scoring.useFieldGoalDistance ? "field goals by distance" : `${n(r.fgm ?? 3)} pts a field goal`);
  return parts.join(" · ");
}

// ───────────────────────────── Drops ─────────────────────────────

export interface DeadMoney {
  /** this season */
  now: number;
  /** later contract years */
  later: { season: number; amount: number }[];
  total: number;
}

/** Split dead-money charges into this season, later seasons and the total. */
export function splitDead(charges: readonly { season: number; amount: number }[], season: number): DeadMoney {
  const now = charges.filter((c) => c.season === season).reduce((a, c) => a + c.amount, 0);
  const later = charges.filter((c) => c.season > season && c.amount > 0).sort((a, b) => a.season - b.season);
  return { now, later, total: now + later.reduce((a, c) => a + c.amount, 0) };
}

/**
 * What a drop costs, in one sentence: "Dropping him costs $45 in dead money ($30 this season, $15 in 2027); cap room
 * this season goes from $4 to $34." / "If ABC dropped him: $45 in dead money (…)." / "No dead money: …".
 */
export function dropWords(i: { dead: DeadMoney; mine: boolean; ownerAbbrev: string | null; salary: number; capRoom?: number | null; capAfter?: number | null; minSalary?: number | null }): string {
  const { dead } = i;
  if (!dead.total) return i.mine ? `No dead money: dropping him frees all $${i.salary}.` : "No dead money if he's dropped.";
  const later = dead.later.length ? `, ${dead.later.map((x) => `$${x.amount} in ${x.season}`).join(", ")}` : "";
  if (i.mine) {
    // capAfter (when given) is the drop confirm's own number: his cap hit by roster status, not the bare salary
    const room = i.capRoom ?? null;
    const after = room === null ? null : (i.capAfter ?? room + i.salary - dead.now);
    const cap = room !== null && after !== null ? `; cap room this season goes from $${room} to $${after}` : "";
    return `Dropping him costs $${dead.total} in dead money ($${dead.now} this season${later})${cap}.`;
  }
  return `If ${i.ownerAbbrev ?? "his team"} dropped him: $${dead.total} in dead money ($${dead.now} this season${later}).`;
}
