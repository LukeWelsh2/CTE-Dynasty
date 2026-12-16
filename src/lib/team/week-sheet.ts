// The lock rule in words and in time, for the Roster page's footnote and the Week sheet (client-safe, pure).
//
// `lockAtFor` is the instant a player's lineup spot locks under settings.lineup.lockType and lockOffsetMinutes. It is
// the closed form of `isLocked` in @/lib/lineup (that file reads the database, so it can't be bundled for the
// browser): for every time t, isLocked(team, games, settings, t) === (lockAtFor(...) <= t), except that PER_GAME also
// locks a game that is no longer "pre" (live early, or before its stored start time). `clientLocked` is the whole rule
// for a Roster row on the client: the server's row.locked, lockAtFor on the client's clock, and that PER_GAME game
// state (which the Roster overlays live from nfl.games). tests/team.test.ts checks both agree with isLocked.
import type { SaveMode } from "@/lib/team/save-mode";
import { formatKickoff } from "@/lib/team/format";

export type LockType = "PER_GAME" | "FIRST_GAME_OF_WEEK" | "SUNDAY_FIRST_GAME";

/** The bits of LeagueSettings the lock rule reads. */
export interface LockSettings {
  lineup: { lockType: LockType | string; lockOffsetMinutes?: number | null };
}

/** One NFL game of the week (ISO or Date start). */
export interface WeekGame {
  home: string;
  away: string;
  startTime: string | Date;
  state: string;
}

const ms = (d: string | Date) => new Date(d).getTime();

const NFL_WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/New_York" });
/**
 * Is this kickoff on an NFL Sunday? The schedule's days are US Eastern days: a Saturday 8:15 PM ET game is already
 * Sunday in UTC, but it still locks on its own (SUNDAY_FIRST_GAME). Shared with isLocked in @/lib/lineup.
 */
export function isNflSunday(d: string | Date): boolean {
  return NFL_WEEKDAY.format(new Date(d)) === "Sun";
}
const offsetMs = (settings: LockSettings) => Math.max(0, settings.lineup.lockOffsetMinutes ?? 0) * 60_000;

/** NFL team → its game this week. */
export function gamesByTeam(games: WeekGame[]): Map<string, WeekGame> {
  const m = new Map<string, WeekGame>();
  for (const g of games) {
    m.set(g.home, g);
    m.set(g.away, g);
  }
  return m;
}

/**
 * When this player's spot locks this week (null: it never does — a bye or a free agent under PER_GAME, or a week
 * with no games). Same rule as isLocked: kickoff minus lockOffsetMinutes; FIRST_GAME_OF_WEEK locks everyone at the
 * week's first kickoff; SUNDAY_FIRST_GAME locks a Thursday–Saturday player at his own kickoff and everyone else
 * (byes included) at Sunday's first kickoff.
 */
export function lockAtFor(team: string | null | undefined, games: WeekGame[] | Map<string, WeekGame>, settings: LockSettings): Date | null {
  const byTeam = games instanceof Map ? games : gamesByTeam(games);
  const all = [...new Set(byTeam.values())];
  const off = offsetMs(settings);
  const own = team ? byTeam.get(team) : undefined;
  const at = (t: number | null) => (t == null ? null : new Date(t - off));
  const minStart = (list: WeekGame[]) => list.reduce<number | null>((a, g) => (a == null || ms(g.startTime) < a ? ms(g.startTime) : a), null);
  if (settings.lineup.lockType === "FIRST_GAME_OF_WEEK") return at(minStart(all));
  if (settings.lineup.lockType === "SUNDAY_FIRST_GAME") {
    const sunday = minStart(all.filter((g) => isNflSunday(g.startTime)));
    const mine = own ? ms(own.startTime) : null;
    if (mine == null) return at(sunday);
    if (sunday == null) return at(mine);
    return at(Math.min(mine, sunday));
  }
  if (!own) return null;
  return at(ms(own.startTime));
}

/**
 * Is a Roster row's spot locked on the client: the server's verdict from its render (`row.locked`), the lock instant
 * passing on the client's clock (`nowMs`; null until the clock starts after hydration), and under PER_GAME the row's
 * game no longer "pre" (a game that went live early, its state overlaid from nfl.games) — isLocked reads the game's
 * state under PER_GAME only (the other lock types read start times only). The server's row.locked already holds the
 * state rule for the games it rendered, so the server render and the first client render agree.
 */
export function clientLocked(row: { locked: boolean; nflTeam: string | null | undefined }, games: Map<string, WeekGame>, settings: LockSettings, nowMs: number | null): boolean {
  if (row.locked) return true;
  if (settings.lineup.lockType === "PER_GAME") {
    const g = row.nflTeam ? games.get(row.nflTeam) : undefined;
    if (g && g.state !== "pre") return true;
  }
  if (nowMs == null) return false;
  const at = lockAtFor(row.nflTeam, games, settings);
  return at != null && at.getTime() <= nowMs;
}

export interface LockGroup {
  /** ISO lock instant */
  at: string;
  /** "Sun 1:00 PM" in the league timezone */
  label: string;
  playerIds: string[];
  /** one starter's short name, else "8 starters" */
  who: string;
  locked: boolean;
}

/**
 * Your starters grouped by the moment their spots lock, soonest first (the Week sheet's Next Locks): PER_GAME one group
 * per kickoff, FIRST_GAME_OF_WEEK one group, SUNDAY_FIRST_GAME each Thursday–Saturday kickoff, then one Sunday group.
 * Starters whose spot never locks (a PER_GAME bye) are left out.
 */
export function lockGroups(
  starters: { playerId: string; team: string | null; short: string }[],
  games: WeekGame[] | Map<string, WeekGame>,
  settings: LockSettings & { general?: { timezone?: string } },
  now: Date,
  timeZone = settings.general?.timezone ?? "America/New_York",
): LockGroup[] {
  const byTeam = games instanceof Map ? games : gamesByTeam(games);
  const groups = new Map<number, { playerIds: string[]; shorts: string[] }>();
  for (const s of starters) {
    const at = lockAtFor(s.team, byTeam, settings);
    if (!at) continue;
    const k = at.getTime();
    if (!groups.has(k)) groups.set(k, { playerIds: [], shorts: [] });
    groups.get(k)!.playerIds.push(s.playerId);
    groups.get(k)!.shorts.push(s.short);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, g]) => ({
      at: new Date(k).toISOString(),
      label: formatKickoff(new Date(k), timeZone),
      playerIds: g.playerIds,
      who: g.playerIds.length === 1 ? g.shorts[0]! : `${g.playerIds.length} starters`,
      locked: k <= now.getTime(),
    }));
}

const minutes = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;

/**
 * The footnote under the roster: how changes save, then the lock rule in words. `mode` "view": the lock rule only.
 * `firstLock` (FIRST_GAME_OF_WEEK): the week's lock instant, shown in the league timezone when known.
 */
export function lockFootnote(settings: LockSettings & { general?: { timezone?: string } }, mode: SaveMode | "view", opts: { firstLock?: Date | string | null } = {}): string {
  const off = Math.max(0, settings.lineup.lockOffsetMinutes ?? 0);
  const tz = settings.general?.timezone ?? "America/New_York";
  let rule: string;
  if (settings.lineup.lockType === "FIRST_GAME_OF_WEEK") {
    rule = off ? `Your whole lineup locks ${minutes(off)} before the week's first kickoff` : "Your whole lineup locks at the week's first kickoff";
    if (opts.firstLock) rule += ` (${formatKickoff(opts.firstLock, tz)})`;
  } else if (settings.lineup.lockType === "SUNDAY_FIRST_GAME") {
    rule = off
      ? `Thursday to Saturday players lock ${minutes(off)} before their own kickoff; everyone else locks ${minutes(off)} before Sunday's first kickoff`
      : "Thursday to Saturday players lock at their own kickoff; everyone else locks at Sunday's first kickoff";
  } else {
    rule = off ? `Players lock ${minutes(off)} before their game's kickoff` : "Players lock at their game's kickoff";
  }
  const save = mode === "auto" ? "Changes save as you make them. " : mode === "batch" ? "Commissioner mode: changes save when you tap Save. " : "";
  return `${save}${rule}.`;
}

/** Why a locked player can't move, in the words of the lock rule (the locked sheet). `they`: a team defense. */
export function lockedReason(
  p: { short: string; gameState: string; kickoffLabel: string | null; slotLabel: string | null; they?: boolean },
  week: number,
  settings: LockSettings,
): string {
  // "QB" → "at QB"; a phrase ("on your bench") is used as is
  const where = !p.slotLabel ? "where he is" : /^(on|at|in) /.test(p.slotLabel) ? p.slotLabel : `at ${p.slotLabel}`;
  const his = p.they ? "Their" : "His";
  const off = Math.max(0, settings.lineup.lockOffsetMinutes ?? 0);
  let why: string;
  if (p.gameState === "post") why = `${his} game is over`;
  else if (p.gameState === "in") why = p.kickoffLabel ? `${his} game started ${p.kickoffLabel}` : `${his} game has started`;
  else if (settings.lineup.lockType === "FIRST_GAME_OF_WEEK") why = off ? `Lineups locked ${minutes(off)} before the week's first kickoff` : "Lineups locked at the week's first kickoff";
  else if (settings.lineup.lockType === "SUNDAY_FIRST_GAME") why = off ? `Lineups locked ${minutes(off)} before Sunday's first kickoff` : "Lineups locked at Sunday's first kickoff";
  else why = off && p.kickoffLabel ? `${his} spot locked ${minutes(off)} before the ${p.kickoffLabel} kickoff` : `${his} game has started`;
  const stays = p.they ? "stay" : "stays";
  return `${why}, so ${p.short} ${stays} ${where.replace("he is", p.they ? "they are" : "he is")} for the rest of Week ${week}. Lineups open again for Week ${week + 1}.`;
}

export interface ByeAhead {
  week: number;
  players: { playerId: string; short: string; pos: string; starter: boolean }[];
}

/** Your players on bye in the next `horizon` weeks (the Week sheet's Byes Ahead): starters first, then by name. */
export function byesAhead(
  rows: { playerId: string; short: string; pos: string; byeWeeks: number[]; rosterStatus?: string }[],
  starters: Set<string>,
  week: number,
  horizon = 2,
  lastWeek = Infinity,
): ByeAhead[] {
  const out: ByeAhead[] = [];
  for (let w = week + 1; w <= week + horizon && w <= lastWeek; w++) {
    const players = rows
      .filter((r) => r.byeWeeks.includes(w) && (r.rosterStatus ?? "ACTIVE") !== "GONE")
      .map((r) => ({ playerId: r.playerId, short: r.short, pos: r.pos, starter: starters.has(r.playerId) }))
      .sort((a, b) => Number(b.starter) - Number(a.starter) || a.short.localeCompare(b.short));
    out.push({ week: w, players });
  }
  return out;
}

/** "Nov 25 – Nov 30": the first and last kickoff dates of the week in the league timezone (null: no games). */
export function weekSpan(games: WeekGame[], timeZone: string): string | null {
  if (!games.length) return null;
  const times = games.map((g) => ms(g.startTime));
  const fmt = (t: number) => {
    try {
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(new Date(t));
    } catch {
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(t));
    }
  };
  const a = fmt(Math.min(...times));
  const b = fmt(Math.max(...times));
  return a === b ? a : `${a} – ${b}`;
}
