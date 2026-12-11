// Display helpers shared by trade pages and components (pure, client-safe).
import type { LeagueSettings } from "@/lib/settings/schema";
import { lastFantasyWeek } from "@/lib/league-week";
import { ordinal } from "@/lib/utils";

export type TradeStatusKey = "PROPOSED" | "COUNTERED" | "ACCEPTED" | "COMPLETED" | "REJECTED" | "CANCELLED" | "VETOED" | "EXPIRED" | "REVERSED";
export type BadgeTone = "neutral" | "brand" | "gold" | "green" | "red" | "amber" | "purple" | "live";

export const STATUS_META: Record<TradeStatusKey, { label: string; tone: BadgeTone; description: string }> = {
  PROPOSED: { label: "Pending", tone: "amber", description: "Waiting for a response" },
  COUNTERED: { label: "Countered", tone: "purple", description: "Replaced by a counter offer" },
  ACCEPTED: { label: "In Review", tone: "brand", description: "Accepted — in the review period" },
  COMPLETED: { label: "Completed", tone: "green", description: "Processed" },
  REJECTED: { label: "Rejected", tone: "red", description: "Turned down" },
  CANCELLED: { label: "Cancelled", tone: "neutral", description: "Withdrawn or cancelled" },
  VETOED: { label: "Vetoed", tone: "red", description: "Blocked in review" },
  EXPIRED: { label: "Expired", tone: "neutral", description: "No response in time" },
  REVERSED: { label: "Reversed", tone: "purple", description: "Undone by the commissioner" },
};

export function fmtWhen(d: Date | string | null | undefined, tz: string, opts: { withYear?: boolean } = {}): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", ...(opts.withYear ? { year: "numeric" } : {}), hour: "numeric", minute: "2-digit" });
}

export function fmtDay(d: Date | string | null | undefined, tz: string): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric" });
}

/** "2d 4h left", "45m left", "ended" */
export function timeLeft(d: Date | string | null | undefined, now: number = Date.now()): string | null {
  if (!d) return null;
  const ms = new Date(d).getTime() - now;
  if (ms <= 0) return "ended";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)}m left`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ${min % 60}m left`;
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
}

export function signed(n: number, digits = 0): string {
  const r = Number(n.toFixed(digits));
  if (r === 0) return digits ? (0).toFixed(digits) : "0";
  return `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(digits)}`;
}

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n < 0 ? `−$${Math.abs(Math.round(n))}` : `$${Math.round(n)}`;
}

export function contractText(salary: number | null | undefined, years: number | null | undefined): string {
  if (salary === null || salary === undefined) return "—";
  return `$${salary}${years ? ` · ${years} yr${years === 1 ? "" : "s"}` : ""}`;
}

// Theme tokens only (the one blue in three steps, win / warn / loss, the meter grey).
export const COMPONENT_COLORS: Record<string, string> = {
  production: "bg-brand-600",
  age: "bg-brand-300",
  rookie: "bg-win",
  superflex: "bg-brand-800",
  contract: "bg-warn",
  injury: "bg-loss",
  slot: "bg-brand-600",
  year: "bg-track",
  outlook: "bg-brand-300",
  faab: "bg-win",
};

// ───────────────────────────── v4 trade-card words ─────────────────────────────

/** Stored asset labels say "FAB"/"FAAB"; the UI says Waiver Budget (display-time only, stored text is untouched). */
export function budgetWords(label: string): string {
  return label.replace(/\$(\d+)\s*FA{1,2}B\b/g, "$$$1 Waiver Budget").replace(/\bFA{1,2}B\b/g, "Waiver Budget");
}

/** "Blindside's" → names ending in s take a bare apostrophe ("Owls' pick"). */
export function possessive(name: string): string {
  return /s$/i.test(name.trim()) ? `${name.trim()}\u2019` : `${name.trim()}\u2019s`;
}

/** "2027 2nd Round Pick" (+ " · 2.04" once the slot is known). */
export function pickTitle(pick: { season: number; round: number; pickInRound?: number | null }): string {
  return `${pick.season} ${ordinal(pick.round)} Round Pick`;
}

/** Sub-line under a traded pick: "Originally Owls\u2019 pick" / "Their own pick". */
export function pickOrigin(pick: { originalTeamId: string; originalTeamName: string | null }, fromTeamId: string, fromTeamName?: string | null): string {
  if (pick.originalTeamId === fromTeamId) return `Originally ${possessive(fromTeamName ?? pick.originalTeamName ?? "their")} pick`;
  return `Originally ${possessive(pick.originalTeamName ?? "another team")} pick`;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * Finds the team a line of text names (a stored pick label "2027 2nd (via Gridiron Gang)", a verdict "Lopsided for
 * Gridiron Gang") so the UI can set the manager's first name in front of that name (TeamText). Only whole words count
 * ("Gang" is not in "Gangsters") and the longest listed name wins ("Gridiron Gang" over "Gang"); a name mentioned twice
 * uses its last mention. null when the text names none of `teams` (e.g. a label stored before the team was renamed).
 */
export function splitTeamText<T extends { name: string }>(text: string, teams: readonly T[]): { before: string; team: T; after: string } | null {
  let best: { at: number; len: number; team: T } | null = null;
  for (const team of teams) {
    const name = team.name;
    if (!name.trim()) continue;
    const opensWord = WORD_CHAR.test(name[0] ?? "");
    const closesWord = WORD_CHAR.test(name[name.length - 1] ?? "");
    for (let at = text.lastIndexOf(name); at >= 0; at = at > 0 ? text.lastIndexOf(name, at - 1) : -1) {
      const prev = text[at - 1] ?? "";
      const next = text[at + name.length] ?? "";
      if ((opensWord && WORD_CHAR.test(prev)) || (closesWord && WORD_CHAR.test(next))) continue;
      if (!best || name.length > best.len || (name.length === best.len && at > best.at)) best = { at, len: name.length, team };
      break;
    }
  }
  return best ? { before: text.slice(0, best.at), team: best.team, after: text.slice(best.at + best.len) } : null;
}

/** splitTeamText as one plain string with the team's full label ("2027 2nd (via Avery - Gridiron Gang)"): for <option>s and titles. */
export function labelTeamText<T extends { name: string }>(text: string, teams: readonly T[], labelOf: (team: T) => string): string {
  const hit = splitTeamText(text, teams);
  return hit ? `${hit.before}${labelOf(hit.team)}${hit.after}` : text;
}

/** Contract sub-line for a rostered player: "Ends after this season" / "Rookie deal · to 2028" / "Through 2028". */
export function contractEndLine(spot: { contractYears: number | null | undefined; isRookieContract?: boolean | null }, season: number): string {
  const years = Math.max(1, spot.contractYears ?? 1);
  if (years <= 1) return "Ends after this season";
  const last = season + years - 1;
  return spot.isRookieContract ? `Rookie deal \u00b7 to ${last}` : `Through ${last}`;
}

// ───────────────────────────── Trading closed / reopens ─────────────────────────────

const OFFSEASON = ["OFFSEASON", "KEEPER"];

export interface TradeReopen {
  /** fantasy week trading opens again (null = a later season, or never) */
  week: number | null;
  /** header line: "Trading closed · reopens after Week 17" */
  short: string;
  /** rules sheet row: "After the championship, Week 17" */
  label: string;
  /** closed-sheet tile value: "Week 17" */
  tile: string;
  /** closed-sheet sentence after the deadline sentence */
  sentence: string;
}

/**
 * When a closed trade window opens again, read from settings (mirrors trades/rules.ts tradeWindow;
 * tests assert it is null exactly when that window is open).
 */
export function tradingReopens(settings: LeagueSettings, phase: string, week: number, season: number): TradeReopen | null {
  const t = settings.trades;
  const next = season + 1;
  const nextSeason: TradeReopen = { week: null, short: `reopens in ${next}`, label: `Next season (${next})`, tile: String(next), sentence: `Trades reopen when the ${next} season starts.` };
  const afterChampionship = (): TradeReopen => {
    const w = lastFantasyWeek(settings);
    return {
      week: w,
      short: `reopens after Week ${w}`,
      label: `After the championship, Week ${w}`,
      tile: `Week ${w}`,
      sentence: "Trades reopen once the championship is final, so you can start planning offers for the offseason.",
    };
  };
  if (!t.enabled) return { week: null, short: "trading is off", label: "Trading is turned off in this league", tile: "Off", sentence: "The commissioner has turned trading off for this league." };
  const playoffsOpen = t.allowDuringPlayoffs && !settings.playoffs.lockRostersInPlayoffs;
  if (phase === "PLAYOFFS") {
    if (playoffsOpen) return null;
    return t.allowOffseasonTrades ? afterChampionship() : nextSeason;
  }
  if (OFFSEASON.includes(phase)) {
    if (t.allowOffseasonTrades) return null;
    return { week: null, short: "reopens in the preseason", label: "When the new season starts", tile: "Preseason", sentence: "Offseason trading is off here, so trades reopen when the new season starts." };
  }
  if (phase === "REGULAR" && t.deadlineWeek !== null && t.deadlineWeek !== undefined && week > t.deadlineWeek) {
    if (playoffsOpen && week < settings.playoffs.startWeek) {
      const w = settings.playoffs.startWeek;
      return { week: w, short: `reopens in Week ${w}`, label: `Week ${w}, when the playoffs start`, tile: `Week ${w}`, sentence: "Trades reopen when the playoffs start." };
    }
    return t.allowOffseasonTrades ? afterChampionship() : nextSeason;
  }
  return null;
}

/** "End of Week 11" (null when the league has no deadline). */
export function deadlineLabel(settings: LeagueSettings): string | null {
  const w = settings.trades.deadlineWeek;
  return w === null || w === undefined ? null : `End of Week ${w}`;
}
