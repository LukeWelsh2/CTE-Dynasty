// How live screens merge fresh server props with what the browser got live (@/lib/realtime/live-merge): score and
// game overlays from the live store under the asOf rule, the Roster rows, and the lists that grow by event (Big Plays,
// the Win Chance line). A refresh must never step a value back. Invented ids and names only.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLiveStore, type LiveEnvelope } from "@/lib/realtime/live-store";
import {
  applyMyMatchupScore,
  applyScore,
  applyScoreAndOdds,
  liveMyMatchup,
  liveRosterRows,
  liveWeekGames,
  mergeArrivedPlays,
  appendLiveWp,
  MAX_LIVE_WP,
  mergeWpPoints,
  overlayGameRecord,
  overlayGames,
  overlayPointsPatch,
  overlayScores,
  sameGame,
  type MyMatchupScore,
  type ScoredMatchup,
} from "@/lib/realtime/live-merge";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { sameMoveToOptions, sameRowProps, type MoveToOptions } from "@/components/team/row-memo";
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

test("applyMyMatchupScore / liveMyMatchup: the Roster's team facts line follows its matchup, oriented by team id", () => {
  type Mine = MyMatchupScore & { week: number; myWinProb: number };
  // the sheet's team is the event's away side ("a"), its opponent the home side ("h")
  const mine: Mine = { id: "m1", week: 14, status: "UPCOMING", myWinProb: 0.4, me: { id: "a", score: 0, projected: 95 }, opp: { id: "h", score: 0, projected: 101 } };
  const u = update("m1", 41.5, 37.25, { homeProjected: 110, awayProjected: 104 });
  const live = applyMyMatchupScore(mine, u);
  assert.deepEqual(live, { ...mine, status: "LIVE", me: { id: "a", score: 37.25, projected: 104 }, opp: { id: "h", score: 41.5, projected: 110 } });
  assert.equal(live.myWinProb, 0.4, "win probability: the caller's");
  assert.deepEqual(applyMyMatchupScore(live, u), live, "applying the same event twice changes nothing");
  const asHome = applyMyMatchupScore({ ...mine, me: { ...mine.me, id: "h" }, opp: { ...mine.opp!, id: "a" } }, u);
  assert.deepEqual([asHome.me.score, asHome.me.projected, asHome.opp!.score, asHome.opp!.projected], [41.5, 110, 37.25, 104]);
  const bye = applyMyMatchupScore({ ...mine, me: { ...mine.me, id: "h" }, opp: null }, update("m1", 12, 0, { awayTeamId: null }));
  assert.equal(bye.opp, null, "a bye keeps no opponent");
  assert.equal(bye.me.score, 12);
  assert.equal(applyMyMatchupScore(mine, update("m2", 1, 2)), mine, "another matchup: the same object");
  assert.equal(applyMyMatchupScore(mine, update("m1", 1, 2, { homeTeamId: "x", awayTeamId: "y" })), mine, "neither side is the sheet's team");

  // the store's newer value over the page's render clock (asOf); nothing newer: the props, the same object
  const store = createLiveStore();
  assert.equal(liveMyMatchup(mine, L, T0, store), mine, "empty store");
  assert.equal(liveMyMatchup(null, L, T0, store), null, "no matchup this week");
  store.record(env("score.update", update("m1", 30, 20), T0 - 10));
  assert.equal(liveMyMatchup(mine, L, T0, store), mine, "published before the render: already in the props");
  store.record(env("score.update", u, T0 + 10));
  assert.deepEqual(liveMyMatchup(mine, L, T0, store), live);
  assert.equal(liveMyMatchup(mine, L, T0 + 11, store), mine, "props read after the event: they win");
  assert.equal(liveMyMatchup(mine, L, undefined, store), mine, "no asOf: no overlay");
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

test("liveRosterRows: a row keeps last call's object while its live values stand, so a burst redraws only its rows", () => {
  const store = createLiveStore();
  const inGame = game("g1", "KC", "BUF", { homeScore: 7, awayScore: 0, period: 1, clock: "9:12" });
  const weekGames = [
    { home: "KC", away: "BUF", startTime: iso(T0), state: "in" },
    { home: "DAL", away: "NYG", startTime: iso(T0), state: "pre" },
  ];
  const pre = game("g2", "DAL", "NYG", { state: "pre", homeScore: 0, awayScore: 0, period: null, clock: null });
  const rows = [row("p1", "KC", 0, inGame), row("p2", "BUF", 0, inGame), row("p3", "DAL", 0, pre, iso(T0 + 3_600_000)), row("p4", null, 0, null)];
  const c = { leagueId: L, week: 14, asOf: T0, timezone: TZ, weekGames };
  store.record(env("player.points", { playerId: "p1", week: 14, points: 6.4, delta: 6.4, teamIds: [] }, T0 + 5));
  store.record(env("player.points", { playerId: "p2", week: 14, points: 2, delta: 2, teamIds: [] }, T0 + 5));
  store.record(env("nfl.games", { season: 2026, week: 14, games: [{ ...inGame, clock: "8:40" }] }, T0 + 5));
  const a = liveRosterRows(rows, c, store);
  const b = liveRosterRows(rows, c, store);
  assert.notEqual(b, a, "a fresh array each call (the editor's memo decides when to call)");
  a.forEach((r, i) => assert.equal(b[i], r, `row ${i}: same live values → the same object`));
  assert.notEqual(a[0], rows[0], "a row with live values is a copy of its props row");
  assert.equal(a[2], rows[2], "no live value: the props row itself");

  // the next burst: p2 scores, the KC–BUF clock runs; p1's points stand but his game line moved
  store.record(env("player.points", { playerId: "p2", week: 14, points: 8, delta: 6, teamIds: [] }, T0 + 9));
  const d = liveRosterRows(rows, c, store);
  assert.equal(d[1]!.points, 8);
  assert.notEqual(d[1], a[1], "p2's new points: a new object");
  assert.equal(d[0], a[0], "p1 unchanged: the same object, his memoized row skips");
  store.record(env("nfl.games", { season: 2026, week: 14, games: [{ ...inGame, clock: "7:02" }] }, T0 + 12));
  const e = liveRosterRows(rows, c, store);
  assert.equal(e[0]!.game.status, "Q1 7:02");
  assert.notEqual(e[0], d[0], "a new game clock: a new object");
  assert.equal(e[2], rows[2], "another game's row is untouched");

  // fresh props (a refresh: new row objects) start over and still win when they are newer
  const fresh = rows.map((r) => ({ ...r }));
  const f = liveRosterRows(fresh, { ...c, asOf: T0 + 20 }, store);
  assert.equal(f, fresh);
});

test("sameRowProps: a Roster row skips its redraw only when every prop is the same, the Move to options by value", () => {
  const so = (from: string, disabled?: boolean): MoveToOptions => ({ from, list: [{ value: from, label: "Bench" }, { value: "RB#0", label: "→ RB (swap P. Example)", disabled }] });
  const onSlot = () => {};
  const base = { r: { playerId: "p1" }, code: "RB", lockedNow: false, so: so("BN") as MoveToOptions | null, view: "overview", phase: "live", onSlot };
  assert.equal(sameRowProps(base, { ...base }), true);
  assert.equal(sameRowProps(base, { ...base, so: so("BN") }), true, "options rebuilt with the same values");
  assert.equal(sameRowProps(base, { ...base, so: so("BN", false) }), true, "disabled false reads as not disabled");
  assert.equal(sameRowProps(base, { ...base, so: so("RB#0") }), false, "the player moved");
  assert.equal(sameRowProps(base, { ...base, so: so("BN", true) }), false, "an option became unavailable");
  assert.equal(sameRowProps(base, { ...base, so: null }), false, "the select went away (locked)");
  assert.equal(sameRowProps({ ...base, so: null }, { ...base, so: null }), true);
  assert.equal(sameRowProps(base, { ...base, r: { playerId: "p1" } }), false, "a new row object (new points, a refresh)");
  assert.equal(sameRowProps(base, { ...base, lockedNow: true }), false);
  assert.equal(sameRowProps(base, { ...base, phase: "final" }), false);
  assert.equal(sameRowProps(base, { ...base, onSlot: () => {} }), false, "callbacks by identity: the editor keeps them stable");
  assert.equal(sameRowProps(base, { ...base, extra: 1 } as typeof base), false, "a prop only one side has");
  assert.equal(sameMoveToOptions(so("BN"), { ...so("BN"), list: so("BN").list.slice(0, 1) }), false, "fewer options");
  assert.equal(sameMoveToOptions({ from: "BN", list: [{ value: "BN", label: "Bench" }] }, { from: "BN", list: [{ value: "BN", label: "Taxi Squad" }] }), false);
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

test("mergeWpPoints: stored history plus the live points since its newest one, a stored twin of a live point once", () => {
  const stored = [wp(T0, 0.5, 0, 0), wp(T0 + 60_000, 0.6)];
  assert.equal(mergeWpPoints(stored, []), stored);
  const live = [wp(T0 + 30_000, 0.55, 5, 5), wp(T0 + 58_000, 0.6), wp(T0 + 90_000, 0.7, 17, 5)];
  const out = mergeWpPoints(stored, live);
  assert.deepEqual(
    out.map((p) => [Date.parse(p.at) - T0, p.homeWinProb]),
    [
      [0, 0.5],
      // the T0+30s live point is gone: the stored history already covers the time up to its newest point
      [60_000, 0.6], // the stored T0+60s point and its live twin (T0+58s), kept once at the later time
      [90_000, 0.7],
    ],
  );
  // live points older than the stored history belong to an earlier run (a simulation reset)
  assert.equal(mergeWpPoints(stored, [wp(T0 - 1000, 0.9)]), stored);
  // no stored history yet: the live points are the line
  assert.deepEqual(mergeWpPoints([], live), live);
  // a live point and its stored twin at the same time: the live one (it sorts after the stored one)
  const same = wp(T0 + 60_000, 0.6);
  assert.equal(mergeWpPoints(stored, [same]).at(-1), same);
  // the line's end never moves back: an unchanged value stored at the next tick (T0+65s) after a refresh drew it there,
  // then tick k's delayed live point (T0+60s) arrives; the twin keeps T0+65s
  const late = [wp(T0, 0.5, 0, 0), wp(T0 + 65_000, 0.6)];
  assert.deepEqual(
    mergeWpPoints(late, [wp(T0 + 60_000, 0.6)]).map((p) => Date.parse(p.at) - T0),
    [0, 65_000],
  );
});

test("appendLiveWp: the chart keeps the newest MAX_LIVE_WP live points, the new one last", () => {
  let live: WpPoint[] = [];
  const all: WpPoint[] = [];
  for (let i = 0; i < 1000; i++) {
    const p = wp(T0 + i * 5_000, (i % 100) / 100);
    all.push(p);
    live = appendLiveWp(live, p);
    assert.ok(live.length <= MAX_LIVE_WP);
  }
  assert.equal(MAX_LIVE_WP, 240);
  assert.equal(live.length, 240);
  assert.deepEqual(live, all.slice(-240), "the newest 240 in order");
  assert.equal(live.at(-1), all.at(-1));
  assert.deepEqual(appendLiveWp([wp(T0, 0.1)], wp(T0 + 1, 0.2), 1), [wp(T0 + 1, 0.2)], "max 1: the new point alone");
});

test("mergeWpPoints: three hours of 5 s updates stay bounded by the stored history, the newest point always last", () => {
  // the pipeline publishes a score.update every 5 s; the stored history samples the same updates once a minute
  const HOURS_3 = 3 * 3_600_000;
  const liveAll: WpPoint[] = [];
  for (let ms = 0; ms < HOURS_3; ms += 5_000) liveAll.push(wp(T0 + ms, 0.5 + 0.4 * Math.sin(ms / 600_000), Math.floor(ms / 60_000), 5));
  const storedAll = liveAll.filter((p) => (Date.parse(p.at) - T0) % 60_000 === 0);
  // a refresh every 12 s: the history as stored by then, merged with the live points the chart kept (appendLiveWp)
  let kept: WpPoint[] = [];
  let next = 0;
  for (let r = 12_000; r <= HOURS_3; r += 12_000) {
    const stored = storedAll.filter((p) => Date.parse(p.at) - T0 <= r);
    while (next < liveAll.length && Date.parse(liveAll[next]!.at) - T0 <= r) kept = appendLiveWp(kept, liveAll[next++]!);
    const live = kept;
    const out = mergeWpPoints(stored, live);
    assert.ok(out.length <= stored.length + 14, `${out.length} points for ${stored.length} stored at +${r / 1000} s`);
    assert.equal(out.at(-1), live.at(-1), "the newest point ends the line: a refresh never steps it back");
    const newest = Date.parse(stored.at(-1)!.at);
    for (const p of live) if (Date.parse(p.at) > newest) assert.ok(out.includes(p), "every point since the stored history stays");
    for (let i = 1; i < out.length; i++) assert.ok(Date.parse(out[i]!.at) >= Date.parse(out[i - 1]!.at), "time order");
  }
  const out = mergeWpPoints(storedAll, liveAll);
  assert.ok(out.length <= storedAll.length + 14, `${out.length} points after three hours (${storedAll.length} stored)`);
  assert.equal(out.at(-1), liveAll.at(-1));
});

// the chart's .tsx compiles to React.createElement under tsx: give it the global React, then load it
async function chartModule() {
  (globalThis as { React?: typeof React }).React = React;
  return import("@/components/scoring/wp-chart");
}

test("Win Chance chart: one date formatter per kind and time zone, built once", async () => {
  const { chartDateFormat } = await chartModule();
  const day = chartDateFormat("day", TZ);
  assert.equal(chartDateFormat("day", TZ), day, "the same instance for the same kind and time zone");
  assert.notEqual(chartDateFormat("when", TZ), day);
  assert.notEqual(chartDateFormat("day", "America/Chicago"), day);
  assert.equal(day.format(new Date(T0)), "Sun");
  assert.equal(chartDateFormat("when", TZ).format(new Date(T0)), "Sun 1:00 PM");
});

test("Win Chance chart: draws the merged line with its weekday ticks; one sentence before kickoff or with one point", async () => {
  const { WinProbChart } = await chartModule();
  const base = { leagueId: L, matchupId: "m1", leftIsHome: true, leftName: "Home Team", rightName: "Away Team", tz: TZ };
  const points = [wp(T0, 0.5, 0, 0), wp(T0 + 3_600_000, 0.62, 14, 7), wp(T0 + 26 * 3_600_000, 0.85, 110, 98), wp(T0 + 27 * 3_600_000, 0.91, 120, 98)];
  const html = renderToStaticMarkup(createElement(WinProbChart, { ...base, points, status: "FINAL" }));
  assert.match(html, /Final · <b[^>]*>91%<\/b> · 120\.0–98\.0/);
  assert.match(html, />Sun<\/text>/);
  assert.match(html, />Mon<\/text>/);
  assert.doesNotMatch(html, /NaN/);
  assert.match(html, /Home Team win chance from 50% to 91% against Away Team/);
  const away = renderToStaticMarkup(createElement(WinProbChart, { ...base, leftIsHome: false, points, status: "FINAL" }));
  assert.match(away, /Final · <b[^>]*>9%<\/b> · 98\.0–120\.0/, "the other side's chance and score order");
  const early = renderToStaticMarkup(createElement(WinProbChart, { ...base, points: points.slice(0, 1), status: "LIVE" }));
  assert.match(early, /The chart fills in as scores change\./);
  const pre = renderToStaticMarkup(createElement(WinProbChart, { ...base, points: [], status: "UPCOMING", firstKickoff: "Thu 8:15 PM" }));
  assert.match(pre, /The chart starts with the first kickoff, <span[^>]*>Thu 8:15 PM<\/span>\./);
});
