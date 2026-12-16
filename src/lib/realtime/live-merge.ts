// Pure merge rules for live screens (no React): how a surface combines its server props with the live values the
// browser already has (./live-store) and the items that arrived by event. Unit-tested in tests/live-merge.test.ts.
//
// The one rule (asOf, see ./live-store): a value whose event the server published at or after the render's asOf may be
// newer than the props, so it wins; anything older is already in the props. Surfaces apply it on every render of
// fresh props (router.refresh, a navigation, the router's back/forward cache), so fresh props never step a score back.
import type { BigPlay, GameLite, WpPoint } from "@/lib/live/types";
import { gameLine, type GameLine } from "@/lib/team/format";
import type { RosterRow } from "@/lib/team/types";
import type { WeekGame } from "@/lib/team/week-sheet";
import type { ScoreUpdateEvent } from "./events";
import { isNewer, liveStore, type AsOf, type LiveStore } from "./live-store";

// ───────────────────────────── matchups (score.update) ─────────────────────────────

/** A matchup as the live lists hold it: its state and both sides' score and projection. */
export interface ScoredMatchup {
  id: string;
  status: string;
  home: { score: number; projected: number | null } | null;
  away: { score: number; projected: number | null } | null;
}

/** A score.update applied to a matchup: its state and both sides' score and projection (win probability: the caller). */
export function applyScore<T extends ScoredMatchup>(m: T, u: ScoreUpdateEvent): T {
  return {
    ...m,
    status: u.status,
    home: m.home ? { ...m.home, score: u.homeScore, projected: u.homeProjected } : m.home,
    away: m.away ? { ...m.away, score: u.awayScore, projected: u.awayProjected } : m.away,
  } as T;
}

/** applyScore plus the event's win probability (ticker tiles, the hub strip, the schedule's live week). */
export function applyScoreAndOdds<T extends ScoredMatchup & { homeWinProb: number | null }>(m: T, u: ScoreUpdateEvent): T {
  return { ...applyScore(m, u), homeWinProb: u.homeWinProb };
}

/** One team's own matchup, seen from that team (`me`, `opp`): the Roster's team facts sheet. */
export interface MyMatchupScore {
  id: string;
  status: string;
  me: { id: string; score: number; projected: number };
  opp: { id: string; score: number; projected: number } | null;
}

/**
 * A score.update applied to a team's own matchup, oriented by team id (`me` is the event's home or away side); the
 * same object for another matchup, or an event that names neither side as `me`. Win probability: the caller.
 */
export function applyMyMatchupScore<T extends MyMatchupScore>(m: T, u: ScoreUpdateEvent): T {
  if (u.matchupId !== m.id) return m;
  const meHome = u.homeTeamId === m.me.id;
  if (!meHome && u.awayTeamId !== m.me.id) return m;
  return {
    ...m,
    status: u.status,
    me: { ...m.me, score: meHome ? u.homeScore : u.awayScore, projected: meHome ? u.homeProjected : u.awayProjected },
    opp: m.opp ? { ...m.opp, score: meHome ? u.awayScore : u.homeScore, projected: meHome ? u.awayProjected : u.homeProjected } : m.opp,
  };
}

/** A team's own matchup with the store's newer score.update over it (the asOf rule); the same object when none applies. */
export function liveMyMatchup<T extends MyMatchupScore>(m: T | null, leagueId: string, asOf: AsOf, store: LiveStore = liveStore): T | null {
  if (!m || asOf == null) return m;
  const hit = store.score(leagueId, m.id, asOf);
  return hit ? applyMyMatchupScore(m, hit.value) : m;
}

/**
 * The store's newer score.updates (by matchup id) applied to a list with `apply`; the same array when none applies,
 * so a caller's memo or state keeps its identity.
 */
export function overlayScores<T extends { id: string }>(list: T[], leagueId: string, asOf: AsOf, apply: (item: T, u: ScoreUpdateEvent) => T, store: LiveStore = liveStore): T[] {
  if (asOf == null || !list.length) return list;
  let changed = false;
  const out = list.map((item) => {
    const hit = store.score(leagueId, item.id, asOf);
    if (!hit) return item;
    changed = true;
    return apply(item, hit.value);
  });
  return changed ? out : list;
}

// ───────────────────────────── NFL games (nfl.games) ─────────────────────────────

/** Two snapshots of a game with every field equal (nothing to redraw). */
export function sameGame(a: GameLite, b: GameLite): boolean {
  for (const k of Object.keys(b) as (keyof GameLite)[]) if (a[k] !== b[k]) return false;
  return true;
}

/** The store's newer NFL game states over a list of games (by id); the same array when none differs. */
export function overlayGames(games: GameLite[], leagueId: string, asOf: AsOf, store: LiveStore = liveStore): GameLite[] {
  if (asOf == null || !games.length) return games;
  let changed = false;
  const out = games.map((g) => {
    const hit = store.game(leagueId, g.id, asOf);
    if (!hit || sameGame(g, hit.value)) return g;
    changed = true;
    return hit.value;
  });
  return changed ? out : games;
}

/** overlayGames for a record of games by id (the Matchup page); the same object when none differs. */
export function overlayGameRecord(games: Record<string, GameLite>, leagueId: string, asOf: AsOf, store: LiveStore = liveStore): Record<string, GameLite> {
  if (asOf == null) return games;
  let out: Record<string, GameLite> | null = null;
  for (const [id, g] of Object.entries(games)) {
    const hit = store.game(leagueId, id, asOf);
    if (hit && !sameGame(g, hit.value)) (out ??= { ...games })[id] = hit.value;
  }
  return out ?? games;
}

// ───────────────────────────── player points (player.points) ─────────────────────────────

/** A player's points patch on the Matchup page: the live points and when the change arrived (its flash; 0 = none). */
export type PointsPatch = Record<string, { points: number; at: number }>;

/**
 * The Matchup page's per-player points: the store's newer player.points for these players under the page's own
 * patches (a patch is the same event's value, carrying its flash time). The same patch object when the store adds
 * nothing.
 */
export function overlayPointsPatch(patch: PointsPatch, ids: ReadonlySet<string>, leagueId: string, week: number, asOf: AsOf, store: LiveStore = liveStore): PointsPatch {
  if (asOf == null) return patch;
  let out: PointsPatch | null = null;
  for (const [pid, hit] of store.pointsSince(leagueId, week, asOf)) {
    if (!ids.has(pid) || patch[pid]?.points === hit.value.points) continue;
    (out ??= { ...patch })[pid] = { points: hit.value.points, at: patch[pid]?.at ?? 0 };
  }
  return out ?? patch;
}

// ───────────────────────────── Roster rows ─────────────────────────────

const pairKey = (away: string, home: string) => `${away}@${home}`;

function sameLine(a: GameLine, b: GameLine): boolean {
  return a.opp === b.opp && a.status === b.status && a.score === b.score && a.result === b.result && a.state === b.state;
}

export interface LiveRowsContext {
  leagueId: string;
  /** the fantasy week the rows show */
  week: number;
  asOf: AsOf;
  /** the league time zone (game lines' kickoff times) */
  timezone: string;
  /** the week's NFL games: a stored game counts only when it is one of them (same away and home team) */
  weekGames: readonly WeekGame[];
}

/** The last live copy made of each props row (keyed by the props row, so a refresh's fresh rows start over). */
const liveCopies = new WeakMap<RosterRow, RosterRow>();

/** Two game lines that read the same (every field). */
function sameLineFields(a: GameLine, b: GameLine): boolean {
  return sameLine(a, b) && a.oppTeam === b.oppTeam;
}

/**
 * Roster rows with the live values the browser has that are newer than the rows' render: a player's points (the
 * shown week's player.points) and his NFL game's line (nfl.games, rebuilt with the server's own gameLine formatter;
 * a game that kicked off drops the row's lock countdown, as the server does). The same array when nothing changes.
 * The Starters / Bench bar totals sum these rows, so they follow. A row whose live values are the ones the last call
 * gave it is that call's object again, so the Roster's memoized rows redraw only the players a burst changed.
 */
export function liveRosterRows(rows: RosterRow[], c: LiveRowsContext, store: LiveStore = liveStore): RosterRow[] {
  if (c.asOf == null || !rows.length) return rows;
  const points = store.pointsSince(c.leagueId, c.week, c.asOf);
  const stored = store.gamesSince(c.leagueId, c.asOf);
  if (!points.size && !stored.size) return rows;
  const byTeam = new Map<string, GameLite>();
  if (stored.size) {
    const week = new Set(c.weekGames.map((g) => pairKey(g.away, g.home)));
    for (const { value: g } of stored.values()) {
      if (!week.has(pairKey(g.awayTeam, g.homeTeam))) continue;
      byTeam.set(g.homeTeam, g);
      byTeam.set(g.awayTeam, g);
    }
  }
  let changed = false;
  const out = rows.map((r) => {
    let next = r;
    const p = points.get(r.playerId);
    if (p && p.value.points !== r.points) next = { ...next, points: p.value.points };
    const g = r.nflTeam ? byTeam.get(r.nflTeam) : undefined;
    if (g) {
      const line = gameLine(g, r.nflTeam, c.timezone);
      if (!sameLine(line, r.game)) next = { ...next, game: line, kickoff: line.state === "pre" ? r.kickoff : null };
    }
    if (next === r) return r;
    changed = true;
    // a copy differs from its props row only in points, game and kickoff: the same three as last time → last time's copy
    const prev = liveCopies.get(r);
    if (prev && prev.points === next.points && prev.kickoff === next.kickoff && sameLineFields(prev.game, next.game)) return prev;
    liveCopies.set(r, next);
    return next;
  });
  return changed ? out : rows;
}

/** The week's games with the store's newer states (the Roster's week-over and lock checks); the same array when none moved. */
export function liveWeekGames(weekGames: WeekGame[], leagueId: string, asOf: AsOf, store: LiveStore = liveStore): WeekGame[] {
  if (asOf == null || !weekGames.length) return weekGames;
  const stored = store.gamesSince(leagueId, asOf);
  if (!stored.size) return weekGames;
  const byPair = new Map<string, GameLite>();
  for (const { value: g } of stored.values()) byPair.set(pairKey(g.awayTeam, g.homeTeam), g);
  let changed = false;
  const out = weekGames.map((w) => {
    const g = byPair.get(pairKey(w.away, w.home));
    if (!g || g.state === w.state) return w;
    changed = true;
    return { ...w, state: g.state };
  });
  return changed ? out : weekGames;
}

// ───────────────────────────── lists that grow by event ─────────────────────────────

/** A play that arrived live, with its event's server time (the envelope's `at`, ms). */
export interface ArrivedPlay {
  play: BigPlay;
  at: number;
}

/**
 * Big Plays after fresh props: the server's plays plus those that arrived live after the render read the database
 * (event at >= asOf) and aren't in its list, newest first, at most `limit`. A play that arrived before the read is in
 * the props already (or was deleted on purpose, a simulation reset), so it is not kept. The same array when nothing
 * is added.
 */
export function mergeArrivedPlays(initial: BigPlay[], arrived: readonly ArrivedPlay[], asOf: AsOf, limit: number): BigPlay[] {
  if (!arrived.length) return initial.length > limit ? initial.slice(0, limit) : initial;
  const have = new Set(initial.map((p) => p.id));
  const keep = arrived.filter((x) => !have.has(x.play.id) && isNewer(x.at, asOf));
  if (!keep.length) return initial.length > limit ? initial.slice(0, limit) : initial;
  const t = (p: BigPlay) => Date.parse(p.at) || 0;
  return [...keep.map((x) => x.play), ...initial].sort((a, b) => t(b) - t(a)).slice(0, limit);
}

/**
 * Live Win Chance points a chart keeps between refreshes (20 minutes of 5 s updates; the oldest go first). A refresh
 * keeps only the ones newer than the stored history (mergeWpPoints), so this bound only matters while refreshes stall.
 */
export const MAX_LIVE_WP = 240;

/** A chart's live Win Chance points after one more arrives: the newest `max` of them, the new one last. */
export function appendLiveWp(list: readonly WpPoint[], p: WpPoint, max = MAX_LIVE_WP): WpPoint[] {
  return [...list.slice(Math.max(0, list.length - (max - 1))), p];
}

/** A stored win-chance point and the live one for the same update are at most this far apart (the tick's own work). */
const WP_SAME_UPDATE_MS = 10_000;

const sameWp = (a: WpPoint, b: WpPoint) => a.homeWinProb === b.homeWinProb && a.homeScore === b.homeScore && a.awayScore === b.awayScore;

/**
 * The Win Chance line after fresh props: the stored history (sampled at most once a minute) followed by the points that
 * arrived live since its newest point, in time order, so a refresh never steps the line back to an older value. Live
 * points the history already covers (older than its newest point, less WP_SAME_UPDATE_MS) are dropped: the line stays
 * about the size a fresh load draws however long the page is open, and live points from an earlier run (a simulation
 * reset) go with them. A stored point and a live one for the same update (equal values, within WP_SAME_UPDATE_MS)
 * count once, at the later of the two times (so the line's end never moves back to an earlier time).
 */
export function mergeWpPoints(stored: WpPoint[], live: readonly WpPoint[]): WpPoint[] {
  if (!live.length) return stored;
  const t = (p: WpPoint) => Date.parse(p.at) || 0;
  const newest = stored.length ? Math.max(...stored.map(t)) : -Infinity;
  const kept = live.filter((p) => t(p) >= newest - WP_SAME_UPDATE_MS);
  if (!kept.length) return stored;
  const all = [...stored.map((p) => ({ p, live: false })), ...kept.map((p) => ({ p, live: true }))].sort((a, b) => t(a.p) - t(b.p));
  const out: { p: WpPoint; live: boolean }[] = [];
  for (const x of all) {
    // the stored twin of a live point (or the other way round) sits right before it: keep the later of the two
    // (`all` is in time order, so that is this one; at the same time the live one, which sorts after the stored)
    const prev = out[out.length - 1];
    if (prev && prev.live !== x.live && sameWp(prev.p, x.p) && Math.abs(t(x.p) - t(prev.p)) <= WP_SAME_UPDATE_MS) {
      out[out.length - 1] = x;
      continue;
    }
    out.push(x);
  }
  return out.map((x) => x.p);
}
