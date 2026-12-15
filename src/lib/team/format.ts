// Pure display helpers for team pages (client-safe): kickoff formatting, game state lines, bye weeks.
import { kickoffTbd } from "@/lib/live/format";
import { stripOutletCredit } from "@/lib/players/news-text";
import { slotWord } from "@/lib/ui/words";
import { fmtMoney, fmtPts, normCdf, scoreline } from "@/lib/utils";

export interface GameLike {
  homeTeam: string;
  awayTeam: string;
  startTime: Date | string;
  state: string;
  statusDetail?: string | null;
  homeScore: number;
  awayScore: number;
  period?: number | null;
  clock?: string | null;
}

export interface GameLine {
  /** "@ BUF" / "vs KC" / "BYE" (the prototype's form: a space after "@", like OppLine) */
  opp: string;
  oppTeam: string | null;
  /** "Sun 1:00 PM", "Q3 7:04", "Final" */
  status: string;
  /** "W 24–17" for finals, "14–10" live (team's score first, en dash) */
  score: string | null;
  result: "W" | "L" | "T" | null;
  state: "pre" | "in" | "post" | "bye";
}

export function formatKickoff(date: Date | string, timeZone: string): string {
  const d = new Date(date);
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).format(d);
  }
}

export function formatDate(date: Date | string, timeZone: string): string {
  const d = new Date(date);
  try {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Game summary from one NFL team's perspective. */
export function gameLine(game: GameLike | null | undefined, team: string | null | undefined, timeZone: string): GameLine {
  if (!game || !team) return { opp: "BYE", oppTeam: null, status: team ? "Bye" : "Free agent", score: null, result: null, state: "bye" };
  const home = game.homeTeam === team;
  const oppTeam = home ? game.awayTeam : game.homeTeam;
  const opp = home ? `vs ${oppTeam}` : `@ ${oppTeam}`;
  const mine = home ? game.homeScore : game.awayScore;
  const theirs = home ? game.awayScore : game.homeScore;
  if (game.state === "post") {
    const result = mine > theirs ? "W" : mine < theirs ? "L" : "T";
    return { opp, oppTeam, status: "Final", score: `${result} ${scoreline(mine, theirs)}`, result, state: "post" };
  }
  if (game.state === "in") {
    const status = game.period && game.clock ? `${game.period > 4 ? "OT" : `Q${game.period}`} ${game.clock}` : game.statusDetail ?? "Live";
    return { opp, oppTeam, status, score: scoreline(mine, theirs), result: null, state: "in" };
  }
  // a kickoff whose time isn't set yet (the feed parks it at midnight US Eastern): "Sun TBD", never "Sun 12:00 AM"
  const status = kickoffTbd({ state: game.state, statusDetail: game.statusDetail ?? null, startTime: game.startTime })
    ? `${new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/New_York" }).format(new Date(game.startTime))} TBD`
    : formatKickoff(game.startTime, timeZone);
  return { opp, oppTeam, status, score: null, result: null, state: "pre" };
}

/**
 * Bye week(s) per NFL team: weeks (inside the span of weeks that have games) where the team has no game.
 */
export function byeWeeksByTeam(games: { week: number; homeTeam: string; awayTeam: string }[]): Map<string, number[]> {
  const weeks = new Set<number>();
  const played = new Map<string, Set<number>>();
  for (const g of games) {
    weeks.add(g.week);
    for (const t of [g.homeTeam, g.awayTeam]) {
      if (!played.has(t)) played.set(t, new Set());
      played.get(t)!.add(g.week);
    }
  }
  const all = [...weeks].sort((a, b) => a - b);
  const out = new Map<string, number[]>();
  for (const [t, set] of played) out.set(t, all.filter((w) => !set.has(w)));
  return out;
}

/** "in 2h 15m" / "in 3d" until a date (null once passed) */
export function countdown(to: Date | string, now = new Date()): string | null {
  const ms = new Date(to).getTime() - now.getTime();
  if (ms <= 0) return null;
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ${min % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const POSITION_ORDER = ["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB"];

export function positionRank(pos: string): number {
  const i = POSITION_ORDER.indexOf(pos);
  return i === -1 ? 99 : i;
}

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

/** "D. Example Jr." — first initial + the rest (team defenses keep their name). */
export function shortName(name: string, pos?: string | null): string {
  if (pos === "DEF") return name;
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]![0]}. ${parts.slice(1).join(" ")}` : name;
}

/** "Example Jr." — the surname with its suffix (team defenses keep their name). */
export function lastName(name: string, pos?: string | null): string {
  if (pos === "DEF") return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  const last = parts[parts.length - 1]!;
  return SUFFIX.test(last) && parts.length > 2 ? `${parts[parts.length - 2]} ${last}` : last;
}

/** The roster row's game line: "vs DAL Sun 1:00 PM" · "● Q3 8:17 · 21–17 vs NO" · "W 27–24 vs DEN · Final" · "Bye". */
export function gameText(g: GameLine): { text: string; live: boolean } {
  if (g.state === "bye") return { text: g.status === "Free agent" ? "Free agent" : "Bye", live: false };
  if (g.state === "in") return { text: `● ${g.status}${g.score ? ` · ${g.score}` : ""} ${g.opp}`, live: true };
  if (g.state === "post") return { text: `${g.score || "Final"} ${g.opp} · Final`, live: false };
  return { text: `${g.opp} ${g.status}`, live: false };
}

// ───────────────────────────── Roster views (the View sheet) ─────────────────────────────

export type RosterView = "overview" | "stats" | "contracts";
export const ROSTER_VIEWS: RosterView[] = ["overview", "stats", "contracts"];
export type RosterCol = "pts" | "proj" | "oprk" | "avg" | "last3" | "total" | "bye" | "salary" | "yrs";
/** Where the week is: no starter's game has started / some have / every game is over. */
export type WeekPhase = "pre" | "live" | "final";
/**
 * The roster's width tiers (I-062): "phone" below md (each row labels its own two columns), "md" 768–1023 (4 columns),
 * "lg" 1024–1279 (6 columns, no Move-to select) and "xl" from 1280 (every column and the Move-to select). From md one
 * caption row per section labels the columns.
 */
export type RosterTier = "phone" | "md" | "lg" | "xl";

/**
 * The number columns a roster row shows. PROJ is always the second column. Phones: two per view — Overview: the
 * row's own game decides the first column (OPRK until that player's kickoff, PTS after; pass the row's phase) with
 * PROJ fixed beside it; Stats: Avg/Last 3; Contracts: Salary/Yrs (Salary alone without contracts). md: the week's pair
 * (OPRK or PTS by the week's phase) + PROJ, AVG and SEASON. lg: PTS, PROJ, OPRK, AVG, LAST 3 and SEASON. xl (or the old
 * `wide`): every column. At md and lg the View sheet still picks Stats (AVG, LAST 3, SEASON, BYE) or Contracts
 * (SALARY, YRS), so every column stays reachable. A view the league can't show (Contracts without a cap or contracts)
 * falls back to Overview.
 */
export function viewColumns(view: RosterView, phase: WeekPhase, opts: { tier?: RosterTier; wide?: boolean; showSalary: boolean; showContracts: boolean }): RosterCol[] {
  const money: RosterCol[] = [...(opts.showSalary ? (["salary"] as const) : []), ...(opts.showContracts ? (["yrs"] as const) : [])];
  const tier: RosterTier = opts.tier ?? (opts.wide ? "xl" : "phone");
  const first: RosterCol = phase === "pre" ? "oprk" : "pts";
  if (tier === "xl") return ["pts", "proj", "oprk", "avg", "last3", "total", "bye", ...money];
  if (view === "contracts" && money.length) return money;
  if (view === "stats") return tier === "phone" ? ["avg", "last3"] : ["avg", "last3", "total", "bye"];
  if (tier === "lg") return ["pts", "proj", "oprk", "avg", "last3", "total"];
  if (tier === "md") return [first, "proj", "avg", "total"];
  return [first, "proj"];
}

/** The views the league can show (Contracts needs a salary cap or contracts). */
export function availableViews(opts: { showSalary: boolean; showContracts: boolean }): RosterView[] {
  return opts.showSalary || opts.showContracts ? ROSTER_VIEWS : ["overview", "stats"];
}

/** The Starters bar's value label for a view ("PROJ" pregame, "PTS" once games start, "AVG", "SALARY"). */
export function viewTotalLabel(view: RosterView, phase: WeekPhase, opts: { showSalary: boolean }): "PROJ" | "PTS" | "AVG" | "SALARY" {
  if (view === "stats") return "AVG";
  if (view === "contracts" && opts.showSalary) return "SALARY";
  return phase === "pre" ? "PROJ" : "PTS";
}

/** One "LABEL: value" pair of a section bar (BarTotal). */
export interface BarPairValue {
  label: string;
  value: string;
}

/**
 * The Starters (and Bench) bar's value (I-013): Overview reads "PTS: 15.30 · PROJ: 134.0" while games are live,
 * "PROJ" alone before kickoff and "PTS" alone once every game is final; Stats "AVG"; Contracts "SALARY".
 */
export function barTotals(view: RosterView, phase: WeekPhase, opts: { showSalary: boolean }, t: { pts: number; proj: number; avg: number; salary: number }): BarPairValue[] {
  const label = viewTotalLabel(view, phase, opts);
  if (label === "AVG") return [{ label: "Avg", value: fmtPts(t.avg, 1) }];
  if (label === "SALARY") return [{ label: "Salary", value: fmtMoney(t.salary) }];
  const pts = { label: "Pts", value: fmtPts(t.pts) };
  const proj = { label: "Proj", value: fmtPts(t.proj, 1) };
  return phase === "pre" ? [proj] : phase === "final" ? [pts] : [pts, proj];
}

/** The week's phase from its starters' games. */
export function weekPhase(states: GameLine["state"][]): WeekPhase {
  const played = states.filter((s) => s !== "bye");
  if (!played.length || played.every((s) => s === "pre")) return "pre";
  return played.every((s) => s === "post") ? "final" : "live";
}

/**
 * A thrown request (offline, the server restarting, a framework error) as a sentence for a toast — never the bare
 * "Failed to fetch". Server actions return their refusals as `{ ok: false, error }`, so a throw is always the request
 * itself failing.
 */
export function friendlyError(e: unknown, fallback = "Couldn't save — check your connection and try again."): string {
  void e;
  return fallback;
}

/**
 * A Roster News sheet headline (I-036): never a reporter or outlet credit (stripOutletCredit); a headline that is
 * nothing but a credit becomes a plain "Update on <player>" line.
 */
export function newsHeadline(headline: string | null | undefined, playerName: string | null | undefined): string {
  return stripOutletCredit(headline) || (playerName ? `Update on ${playerName}` : "Player update");
}

// ───────── Optimize (one set of words for the /team sheet and Insights, I-059) ─────────

/**
 * The words of one Optimize swap, shared by the Roster's Optimize sheet and Insights' Optimize Lineup list: "Start
 * D. Smith" or "Move D. Smith to Flex", over "Over T. Kelce (out)" or "In the empty Flex spot". The slot is named
 * only when it differs from the player's position (I-037): "Over T. Kelce" for a TE spot, "Over T. Kelce at Flex".
 */
export function swapWords(s: { name: string; pos: string; slotKey: string; shuffle: boolean; out: { name: string; note?: string | null } | null }): { title: string; sub: string } {
  const slot = slotWord(s.slotKey);
  const title = s.shuffle ? `Move ${s.name} to ${slot}` : `Start ${s.name}`;
  if (!s.out) return { title, sub: `In the empty ${slot} spot` };
  const at = !s.shuffle && slot !== s.pos ? ` at ${slot}` : "";
  return { title, sub: `Over ${s.out.name}${s.out.note ? ` (${s.out.note})` : ""}${at}` };
}

/** What the Optimize sheet needs for its win chances (I-059): the opponent's projected total and spread, and each of my
 *  players' spread (POSITION_SD² × the share of his game left), by player id. Null without an opponent. */
export interface WinContext {
  opp: { liveProjected: number; variance: number };
  variance: Record<string, number>;
}

/** A lineup's win chance against the opponent: the scoreboard's winProbability formula, client-safe (normCdf of the
 *  projected margin over the combined spread). */
export function winChance(mine: { liveProjected: number; variance: number }, opp: { liveProjected: number; variance: number }): number {
  const diff = mine.liveProjected - opp.liveProjected;
  const sd = Math.sqrt(Math.max(0, mine.variance + opp.variance));
  if (sd < 0.01) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  return normCdf(diff / sd);
}

/** "Apply 3 Changes · +13.4": the Optimize button on both the sheet and Insights, the one place the gain is stated. */
export function applyChangesLabel(n: number, gain: number): string {
  const g = Math.round(gain * 10) / 10;
  return `Apply ${n} Change${n === 1 ? "" : "s"}${g > 0.05 ? ` · +${g.toFixed(1)}` : ""}`;
}
