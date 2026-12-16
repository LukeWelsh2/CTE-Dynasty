// How live screens merge fresh server props with what the browser got live (@/lib/realtime/live-merge): score and
// game overlays from the live store under the asOf rule, the Roster rows, and the lists that grow by event (Big Plays,
// the Win Chance line). A refresh must never step a value back. Invented ids and names only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLiveStore, type LiveEnvelope } from "@/lib/realtime/live-store";
import {
  applyScore,
  applyScoreAndOdds,
  liveRosterRows,
  liveWeekGames,
  mergeArrivedPlays,
  mergeWpPoints,
  overlayGameRecord,
  overlayGames,
  overlayPointsPatch,
  overlayScores,
  sameGame,
  type ScoredMatchup,
} from "@/lib/realtime/live-merge";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import type { BigPlay, GameLite, WpPoint } from "@/lib/live/types";
import type { RosterRow } from "@/lib/team/types";
import { gameLine } from "@/lib/team/format";

const T0 = Date.parse("2026-12-13T18:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const L = "lg1";
const TOPIC = `league:${L}`;
const TZ = "America/New_York";
const env = (type: string, data: unknown, at: number): LiveEnvelope => ({ topic: TOPIC, type, data, at: iso(at) });

function update(matchupId: string, home: number, away: number, over: Partial<ScoreUpdateEvent> = {}): ScoreUpdateEvent {
  return { matchupId, week: 14, homeTeamId: "h", awayTeamId: "a", homeScore: home, awayScore: away, homeProjected: 100, awayProjected: 90, homeWinProb: 0.6, status: "LIVE", ...over };
}
type M = ScoredMatchup & { homeWinProb: number | null; label: string };
const matchup = (id: string, home: number, away: number): M => ({ id, status: "UPCOMING", homeWinProb: null, label: "keep", home: { score: home, projected: null }, away: { score: away, projected: null } });
function game(id: string, home: string, away: string, over: Partial<GameLite> = {}): GameLite {
  return { id, homeTeam: home, awayTeam: away, state: "in", statusDetail: null, homeScore: 7, awayScore: 3, period: 2, clock: "5:00", possession: null, redZone: false, startTime: iso(T0), spread: null, overUnder: null, oddsDetails: null, broadcast: null, ...over };
}

test("applyScore / applyScoreAndOdds: both sides and the state; the odds only with AndOdds; other fields kept", () => {
  const m = matchup("m1", 0, 0);
  const a = applyScore(m, update("m1", 12.5, 3));
  assert.equal(a.status, "LIVE");
  assert.deepEqual(a.home, { score: 12.5, projected: 100 });
  assert.deepEqual(a.away, { score: 3, projected: 90 });
  assert.equal(a.homeWinProb, null);
  assert.equal(a.label, "keep");
  assert.equal(applyScoreAndOdds(m, update("m1", 1, 2)).homeWinProb, 0.6);
  const bye = applyScore({ ...m, away: null }, update("m1", 5, 9));
  assert.equal(bye.away, null, "a bye side stays empty");
});

test("overlayScores: the store's newer scores over fresh props; the same array when none applies", () => {
  const store = createLiveStore();
  const list = [matchup("m1", 10, 10), matchup("m2", 20, 20)];
  assert.equal(overlayScores(list, L, T0, applyScore, store), list, "empty store");
  store.record(env("score.update", update("m2", 25, 21), T0 + 50));
  const out = overlayScores(list, L, T0, applyScoreAndOdds, store);
  assert.notEqual(out, list);
  assert.equal(out[0], list[0], "untouched rows keep their identity");
  assert.equal(out[1]!.home!.score, 25);
  assert.equal(out[1]!.homeWinProb, 0.6);
  assert.equal(overlayScores(list, L, T0 + 51, applyScore, store), list, "props read after the event: they win");
  assert.equal(overlayScores(list, L, undefined, applyScore, store), list, "no asOf: no overlay");
});

test("overlayGames / overlayGameRecord: newer NFL game states replace the props; same values keep identity", () => {
  const store = createLiveStore();
  const g1 = game("g1", "KC", "BUF");
  const g2 = game("g2", "DAL", "NYG");
  const games = [g1, g2];
  store.record(env("nfl.games", { season: 2026, week: 14, games: [{ ...g1 }] }, T0));
  assert.equal(overlayGames(games, L, T0, store), games, "same values: nothing to redraw");
  assert.equal(sameGame(g1, { ...g1 }), true);
  const later = { ...g1, homeScore: 14, clock: "1:00" };
  store.record(env("nfl.games", { season: 2026, week: 14, games: [later] }, T0 + 10));
  const out = overlayGames(games, L, T0, store);
  assert.deepEqual(out.map((g) => g.homeScore), [14, 7]);
  assert.equal(out[1], g2);
  const rec = { g1, g2 };
  const outRec = overlayGameRecord(rec, L, T0, store);
  assert.equal(outRec.g1!.clock, "1:00");
  assert.equal(outRec.g2, g2);
  assert.equal(overlayGameRecord(rec, L, T0 + 11, store), rec);
});

test("overlayPointsPatch: the store's newer points for this matchup's players, under the page's own patches", () => {
  const store = createLiveStore();
  const ids = new Set(["p1", "p2"]);
  const patch = { p1: { points: 4, at: 111 } };
  assert.equal(overlayPointsPatch(patch, ids, L, 14, T0, store), patch);
  store.record(env("player.points", { playerId: "p1", week: 14, points: 4, delta: 1, teamIds: [] }, T0 + 1));
  assert.equal(overlayPointsPatch(patch, ids, L, 14, T0, store), patch, "the patch already shows it");
  store.record(env("player.points", { playerId: "p2", week: 14, points: 9.5, delta: 2, teamIds: [] }, T0 + 2));
  store.record(env("player.points", { playerId: "p9", week: 14, points: 30, delta: 6, teamIds: [] }, T0 + 3));
  const out = overlayPointsPatch(patch, ids, L, 14, T0, store);
  assert.deepEqual(out, { p1: { points: 4, at: 111 }, p2: { points: 9.5, at: 0 } }, "not this matchup's p9; no flash for a stored value");
  assert.equal(overlayPointsPatch(patch, ids, L, 13, T0, store), patch, "another week");
});

function row(playerId: string, nflTeam: string | null, pts: number, g: GameLite | null, kickoff: string | null = null): RosterRow {
  return { playerId, nflTeam, points: pts, game: gameLine(g, nflTeam, TZ), kickoff } as unknown as RosterRow;
}

test("liveRosterRows: points and game lines newer than the render; the same array when nothing moved", () => {
  const store = createLiveStore();
  const pre = game("g1", "KC", "BUF", { state: "pre", homeScore: 0, awayScore: 0, period: null, clock: null });
  const weekGames = [{ home: "KC", away: "BUF", startTime: iso(T0), state: "pre" }];
  const rows = [row("p1", "KC", 0, pre, iso(T0 - 60_000)), row("p2", "BUF", 0, pre, iso(T0 - 60_000)), row("p3", null, 0, null)];
  const c = { leagueId: L, week: 14, asOf: T0, timezone: TZ, weekGames };
  assert.equal(liveRosterRows(rows, c, store), rows);

  store.record(env("player.points", { playerId: "p1", week: 14, points: 6.4, delta: 6.4, teamIds: [] }, T0 + 5));
  store.record(env("nfl.games", { season: 2026, week: 14, games: [game("g1", "KC", "BUF", { homeScore: 7, awayScore: 0, period: 1, clock: "9:12" })] }, T0 + 5));
  const out = liveRosterRows(rows, c, store);
  assert.equal(out[0]!.points, 6.4);
  assert.equal(out[0]!.game.state, "in");
  assert.equal(out[0]!.game.status, "Q1 9:12");
  assert.equal(out[0]!.game.score, "7–0");
  assert.equal(out[0]!.kickoff, null, "a game that started has no lock countdown");
  assert.equal(out[1]!.game.score, "0–7", "the other side's line, from its own team");
  assert.equal(out[1]!.points, 0);
  assert.equal(out[2], rows[2], "a free agent row is untouched");
  assert.equal(liveRosterRows(rows, { ...c, asOf: T0 + 6 }, store), rows, "props read after the events win");

  // a stored game that is not one of the shown week's games (another week's pairing) is not applied
  const other = liveRosterRows(rows, { ...c, weekGames: [{ home: "KC", away: "DEN", startTime: iso(T0), state: "pre" }] }, store);
  assert.equal(other[0]!.game.state, "pre");
  assert.equal(other[0]!.points, 6.4);
});

test("liveWeekGames: the week's game states from newer NFL games; the same array when none moved", () => {
  const store = createLiveStore();
  const weekGames = [
    { home: "KC", away: "BUF", startTime: iso(T0), state: "pre" },
    { home: "DAL", away: "NYG", startTime: iso(T0), state: "pre" },
  ];
  assert.equal(liveWeekGames(weekGames, L, T0, store), weekGames);
  store.record(env("nfl.games", { season: 2026, week: 14, games: [game("g1", "KC", "BUF", { state: "post" })] }, T0));
  const out = liveWeekGames(weekGames, L, T0, store);
  assert.deepEqual(out.map((g) => g.state), ["post", "pre"]);
  assert.equal(out[1], weekGames[1]);
});

const play = (id: string, at: number): BigPlay => ({ id, playerId: "p", playerName: "Example Player", position: "WR", nflTeam: "KC", statKey: "recTd", points: 6, description: "TD", fantasyTeam: null, at: iso(at) });

test("mergeArrivedPlays: plays that arrived after the render's read stay; older ones are the server's to keep or drop", () => {
  const initial = [play("a", T0 - 10_000), play("b", T0 - 20_000)];
  assert.equal(mergeArrivedPlays(initial, [], T0, 10), initial);
  const arrived = [
    { play: play("c", T0 + 3000), at: T0 + 3000 },
    { play: play("a", T0 - 10_000), at: T0 - 9000 }, // already in the props
    { play: play("x", T0 - 30_000), at: T0 - 5000 }, // arrived before the read but not in the props: deleted (a reset)
  ];
  assert.deepEqual(
    mergeArrivedPlays(initial, arrived, T0, 10).map((p) => p.id),
    ["c", "a", "b"],
  );
  assert.deepEqual(
    mergeArrivedPlays(initial, arrived, T0, 2).map((p) => p.id),
    ["c", "a"],
    "at most `limit`",
  );
  assert.equal(mergeArrivedPlays(initial, arrived.slice(1), T0, 10), initial, "nothing to add: the props as they are");
});

const wp = (at: number, p: number, h = 10, a = 5): WpPoint => ({ at: iso(at), homeWinProb: p, homeScore: h, awayScore: a });

test("mergeWpPoints: stored history plus live points in time order, a stored twin of a live point once", () => {
  const stored = [wp(T0, 0.5, 0, 0), wp(T0 + 60_000, 0.6)];
  assert.equal(mergeWpPoints(stored, []), stored);
  const live = [wp(T0 + 30_000, 0.55, 5, 5), wp(T0 + 58_000, 0.6), wp(T0 + 90_000, 0.7, 17, 5)];
  const out = mergeWpPoints(stored, live);
  assert.deepEqual(
    out.map((p) => [Date.parse(p.at) - T0, p.homeWinProb]),
    [
      [0, 0.5],
      [30_000, 0.55],
      [58_000, 0.6], // the live twin of the stored T0+60s point, kept once (the live one's time)
      [90_000, 0.7],
    ],
  );
  // live points older than the stored history belong to an earlier run (a simulation reset)
  assert.equal(mergeWpPoints(stored, [wp(T0 - 1000, 0.9)]), stored);
});
