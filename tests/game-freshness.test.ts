// Stale NFL game rows and the matchup status they imply (src/lib/live/game-freshness.ts): the rules behind the
// page-load self-heal (re-sync a week whose game row was left at "pre" / "in" by a server that was down through the
// game) and the display that never shows 0.00 / "Starts ..." while starters already have points.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anyPlayedStats,
  displayMatchupStatus,
  gameRowsChanged,
  hasPlayedStats,
  healDue,
  HEAL_THROTTLE_MS,
  hubMatchupRefreshDue,
  IN_STALE_MS,
  isStaleGameRow,
  MATCHUP_REFRESH_GAP_MS,
  matchupRefreshDue,
  playStateCounts,
  PRE_KICKOFF_GRACE_MS,
  PRE_RECHECK_MS,
  staleGameRows,
  weekMatchupStatus,
} from "@/lib/live/game-freshness";

const MIN = 60_000;
const HOUR = 60 * MIN;
// a made-up Thursday night kickoff and "now" the next afternoon
const kickoff = new Date("2030-12-06T01:15:00Z");
const nextDay = new Date(kickoff.getTime() + 18 * HOUR);

test("a game still 'pre' long after kickoff, untouched since before it, is stale", () => {
  assert.equal(isStaleGameRow({ state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - 6 * HOUR) }, nextDay), true);
  // the hourly sync wrote it a minute before kickoff: still stale (nothing looked at it after the game started)
  assert.equal(isStaleGameRow({ state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - MIN) }, nextDay), true);
});

test("a 'pre' game is not stale before kickoff or within the grace minutes after it", () => {
  const before = new Date(kickoff.getTime() - 10 * MIN);
  assert.equal(isStaleGameRow({ state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - HOUR) }, before), false);
  const justAfter = new Date(kickoff.getTime() + PRE_KICKOFF_GRACE_MS - MIN);
  assert.equal(isStaleGameRow({ state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - HOUR) }, justAfter), false);
  // TBD / future kickoffs (the row of next Sunday's game) are never stale
  assert.equal(isStaleGameRow({ state: "pre", startTime: new Date(nextDay.getTime() + 2 * 24 * HOUR), updatedAt: new Date(nextDay.getTime() - 3 * HOUR) }, nextDay), false);
});

test("a delayed / postponed game ESPN still calls 'pre' is rechecked only every PRE_RECHECK_MS", () => {
  const now = new Date(kickoff.getTime() + 2 * HOUR);
  const checked = (agoMs: number) => ({ state: "pre", startTime: kickoff, updatedAt: new Date(now.getTime() - agoMs) });
  assert.equal(isStaleGameRow(checked(MIN), now), false);
  assert.equal(isStaleGameRow(checked(PRE_RECHECK_MS - MIN), now), false);
  assert.equal(isStaleGameRow(checked(PRE_RECHECK_MS + MIN), now), true);
});

test("an 'in' game is stale once nothing has written it for IN_STALE_MS (frozen clock)", () => {
  const now = new Date(kickoff.getTime() + 2 * HOUR);
  assert.equal(isStaleGameRow({ state: "in", startTime: kickoff, updatedAt: new Date(now.getTime() - 20_000) }, now), false);
  assert.equal(isStaleGameRow({ state: "in", startTime: kickoff, updatedAt: new Date(now.getTime() - IN_STALE_MS - MIN) }, now), true);
  // a commissioner simulation's game: "in" with the real kickoff days away, never re-synced from ESPN
  const simulated = { state: "in", startTime: new Date(now.getTime() + 3 * 24 * HOUR), updatedAt: new Date(now.getTime() - HOUR) };
  assert.equal(isStaleGameRow(simulated, now), false);
});

test("final games are never stale; staleGameRows picks the stale rows of a week", () => {
  assert.equal(isStaleGameRow({ state: "post", startTime: kickoff, updatedAt: kickoff }, nextDay), false);
  const week = [
    { id: "thu", state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - HOUR) },
    { id: "sun", state: "pre", startTime: new Date(nextDay.getTime() + 2 * 24 * HOUR), updatedAt: new Date(nextDay.getTime() - HOUR) },
    { id: "old", state: "post", startTime: new Date(kickoff.getTime() - 7 * 24 * HOUR), updatedAt: kickoff },
  ];
  assert.deepEqual(staleGameRows(week, nextDay).map((g) => g.id), ["thu"]);
});

test("healDue throttles one week's re-sync per process", () => {
  const t = nextDay.getTime();
  assert.equal(healDue(0, t), true);
  assert.equal(healDue(t - MIN, t), false);
  assert.equal(healDue(t - HEAL_THROTTLE_MS, t), true);
});

test("gameRowsChanged notices a state, score, clock or kickoff change, or a new game", () => {
  const row = { id: "g1", state: "pre", homeScore: 0, awayScore: 0, period: null, clock: null, startTime: kickoff };
  assert.equal(gameRowsChanged([row], [{ ...row }]), false);
  assert.equal(gameRowsChanged([row], [{ ...row, startTime: new Date(kickoff.getTime()) }]), false);
  assert.equal(gameRowsChanged([row], [{ ...row, state: "post", homeScore: 24, awayScore: 17, period: 4, clock: "0:00" }]), true);
  assert.equal(gameRowsChanged([row], [{ ...row, clock: "12:01" }]), true);
  assert.equal(gameRowsChanged([row], [{ ...row, startTime: new Date(kickoff.getTime() + 24 * HOUR) }]), true);
  assert.equal(gameRowsChanged([row], [row, { ...row, id: "g2" }]), true);
});

test("matchupRefreshDue: a game re-sync newer than the stored rows forces a refresh, even inside the 90-second guard", () => {
  const now = nextDay.getTime();
  // rows written 30 seconds ago (an import), never refreshed by this process, games just healed
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - 30_000, lastRefreshMs: 0, gamesHealedMs: now - 1_000 }), true);
  // the same without a heal: the guard holds
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - 30_000, lastRefreshMs: 0, gamesHealedMs: 0 }), false);
  // already refreshed after the heal: back to the guard
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - 30_000, lastRefreshMs: now - 20_000, gamesHealedMs: now - 25_000 }), false);
  // rows computed after the heal (another process refreshed them): no forced refresh
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - 10_000, lastRefreshMs: 0, gamesHealedMs: now - 20_000 }), false);
  // the plain guard
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - MATCHUP_REFRESH_GAP_MS, lastRefreshMs: now - MATCHUP_REFRESH_GAP_MS, gamesHealedMs: 0 }), true);
  assert.equal(matchupRefreshDue({ nowMs: now, oldestRowMs: now - 10 * MIN, lastRefreshMs: now - MIN, gamesHealedMs: 0 }), false);
});

test("hubMatchupRefreshDue: the hub recomputes only rows behind the week's games or older than a game re-sync, never routinely", () => {
  const now = nextDay.getTime();
  const long = { nowMs: now, oldestRowMs: now - HOUR, lastRefreshMs: now - HOUR, gamesHealedMs: 0 };
  const pre = [{ state: "pre" }, { state: "pre" }];
  const started = [{ state: "post" }, { state: "pre" }];
  const done = [{ state: "post" }, { state: "post" }];
  // an off day: rows and games agree, nothing re-synced — no recompute however old the rows are
  assert.equal(hubMatchupRefreshDue({ ...long, statuses: ["UPCOMING", "UPCOMING"], games: pre }), false);
  assert.equal(hubMatchupRefreshDue({ ...long, statuses: ["LIVE", "LIVE"], games: started }), false);
  // (the routine rule would have recomputed these)
  assert.equal(matchupRefreshDue(long), true);
  // rows still Upcoming once a game has started, or not Final once every game is
  assert.equal(hubMatchupRefreshDue({ ...long, statuses: ["UPCOMING", "UPCOMING"], games: started }), true);
  assert.equal(hubMatchupRefreshDue({ ...long, statuses: ["LIVE", "LIVE"], games: done }), true);
  // imported results (always Final) are never behind
  assert.equal(hubMatchupRefreshDue({ ...long, statuses: ["FINAL", "FINAL"], games: started }), false);
  // behind, but a page load recomputed the week moments ago (a burst of loads): one recompute, not one per load
  assert.equal(hubMatchupRefreshDue({ ...long, lastRefreshMs: now - 5_000, statuses: ["UPCOMING"], games: started }), false);
  assert.equal(hubMatchupRefreshDue({ ...long, lastRefreshMs: now - MATCHUP_REFRESH_GAP_MS, statuses: ["UPCOMING"], games: started }), true);
  // a game re-sync newer than the rows and the last recompute: at once, even inside the gap and with the rows not behind
  assert.equal(hubMatchupRefreshDue({ nowMs: now, oldestRowMs: now - 30_000, lastRefreshMs: now - 20_000, gamesHealedMs: now - 1_000, statuses: ["UPCOMING"], games: pre }), true);
  assert.equal(hubMatchupRefreshDue({ nowMs: now, oldestRowMs: now - 30_000, lastRefreshMs: now - 1_000, gamesHealedMs: now - 20_000, statuses: ["UPCOMING"], games: pre }), false);
});

test("hasPlayedStats: games played, or any non-zero stat without a gp key", () => {
  assert.equal(hasPlayedStats(null), false);
  assert.equal(hasPlayedStats({}), false);
  assert.equal(hasPlayedStats({ gp: 0, rec: 0 }), false);
  assert.equal(hasPlayedStats({ gp: 1, rec: 0 }), true);
  assert.equal(hasPlayedStats({ rec: 3, rec_yd: 21 }), true);
  assert.equal(hasPlayedStats({ rec: 0 }), false);
});

test("weekMatchupStatus: the stats show play started even while every game row still says 'pre'", () => {
  const pre = [{ state: "pre" }, { state: "pre" }];
  assert.equal(weekMatchupStatus(pre, false), "UPCOMING");
  assert.equal(weekMatchupStatus(pre, true), "LIVE");
  assert.equal(weekMatchupStatus([{ state: "post" }, { state: "pre" }], false), "LIVE");
  assert.equal(weekMatchupStatus([{ state: "in" }, { state: "pre" }], false), "LIVE");
  assert.equal(weekMatchupStatus([{ state: "post" }, { state: "post" }], true), "FINAL");
  assert.equal(weekMatchupStatus([], false), "UPCOMING");
  assert.equal(weekMatchupStatus([], true), "LIVE");
});

test("displayMatchupStatus: a stored UPCOMING row reads LIVE once play started, never FINAL; other rows keep theirs", () => {
  assert.equal(displayMatchupStatus("UPCOMING", "UPCOMING"), "UPCOMING");
  assert.equal(displayMatchupStatus("UPCOMING", "LIVE"), "LIVE");
  assert.equal(displayMatchupStatus("UPCOMING", "FINAL"), "LIVE");
  assert.equal(displayMatchupStatus("LIVE", "UPCOMING"), "LIVE");
  assert.equal(displayMatchupStatus("LIVE", "FINAL"), "LIVE");
  assert.equal(displayMatchupStatus("FINAL", "LIVE"), "FINAL");
});

// the bug report's matchup: eight starters, one of them from Thursday's game (already played, 5.1 points) while the
// game's row still says "pre"
const starter = (gameState: string, stats: Record<string, number> | null, player: unknown = { id: "p" }) => ({ player, gameState, pts: stats ? { stats } : null });

test("playStateCounts: a starter with stats in a game whose row still says 'pre' has played", () => {
  const lineup = [starter("pre", { gp: 1, rec: 4, rec_yd: 31 }), ...Array.from({ length: 7 }, () => starter("pre", null))];
  assert.deepEqual(playStateCounts(lineup), { yetToPlay: 7, inProgress: 0, done: 1 });
  assert.deepEqual(playStateCounts([starter("in", { gp: 1 }), starter("post", { gp: 1 }), starter("bye", null), starter("pre", null), starter("pre", null, null)]), {
    yetToPlay: 1,
    inProgress: 1,
    done: 2,
  });
});

test("anyPlayedStats looks at starters and bench of every team score given", () => {
  const quiet = { starters: [starter("pre", null)], bench: [starter("pre", { gp: 0 })] };
  const benchPlayed = { starters: [starter("pre", null)], bench: [starter("pre", { gp: 1, rush_yd: 12 })] };
  const emptySlotWithStats = { starters: [starter("pre", { gp: 1 }, null)], bench: [] };
  assert.equal(anyPlayedStats([quiet, null, undefined]), false);
  assert.equal(anyPlayedStats([quiet, benchPlayed]), true);
  assert.equal(anyPlayedStats([emptySlotWithStats]), false);
  assert.equal(anyPlayedStats(new Map([["a", quiet]]).values()), false);
});
