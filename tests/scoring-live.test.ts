// Live score patchers for multi-week playoff games and live-week rules: the Schedule's rows (applyScheduleScore,
// livePartId, LiveGameRight), the scoreboard's cards (applyCardScore), the Matchup page's state (applyMatchupScore)
// and which matchup pages follow live events at all (isLiveMatchupWeek). A score.update must move every view of the
// game to the same combined score, carry the whole game's odds, and change nothing when it arrives twice.
// Invented teams, ids and scores only.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createElement, Fragment } from "react";
import { renderToString } from "react-dom/server";
import type { Matchup } from "@prisma/client";
import { playoffGameContexts, type PlayoffGameContext } from "@/lib/playoffs/bracket";
import { applyScoreAndOdds } from "@/lib/realtime/live-merge";
import { createLiveStore, liveStore } from "@/lib/realtime/live-store";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import type { ScheduleGame } from "@/lib/live/schedule";
import type { CardSide, TeamRef } from "@/lib/live/types";
import { isLiveMatchupWeek } from "@/lib/league-week";
import { livePartId } from "@/app/(league)/schedule/logic";

// the client modules' .tsx compiles to React.createElement under tsx: give them the global React, then load them
async function load() {
  (globalThis as { React?: typeof React }).React = React;
  const [{ applyScheduleScore, LiveGameRight, liveScheduleRow, movesScheduleRow }, { gameRight }, { applyCardScore }, { applyMatchupScore }, { patchGameWeek }] = await Promise.all([
    import("@/app/(league)/schedule/live-game-right"),
    import("@/app/(league)/schedule/game-right"),
    import("@/components/scoring/live-scoreboard"),
    import("@/components/scoring/matchup-live"),
    import("@/components/scoring/playoff-game"),
  ]);
  return { applyScheduleScore, LiveGameRight, liveScheduleRow, movesScheduleRow, gameRight, applyCardScore, applyMatchupScore, patchGameWeek };
}

function row(p: Partial<Matchup>): Matchup {
  return {
    id: "x", leagueId: "lg-test", season: 2026, week: 16, homeTeamId: "A", awayTeamId: "B", homeScore: 0, awayScore: 0,
    homeProjected: 100, awayProjected: 100, homeWinProb: 0.5, status: "UPCOMING", winnerTeamId: null, isPlayoff: true, isConsolation: false,
    isChampionship: false, bracketRound: 3, bracketSlot: 1, homeSeed: 1, awaySeed: 2, label: null, locked: false, source: null, updatedAt: new Date(0), ...p,
  };
}
const team = (id: string): TeamRef => ({ id, name: `Team ${id}`, abbrev: id, logoUrl: null, primaryColor: "#123456", secondaryColor: "#abcdef", record: "10-4", rank: null, managers: [] });

// a two-week game: week 16 final 120–100 with A at home; week 17 just started, with B at home (the weeks' home teams differ)
const rows = [row({ id: "w16", week: 16, homeTeamId: "A", awayTeamId: "B", homeScore: 120, awayScore: 100, status: "FINAL" }), row({ id: "w17", week: 17, homeTeamId: "B", awayTeamId: "A", status: "LIVE" })];
const contexts = playoffGameContexts(rows);
function sched(r: Matchup, homeWinProb: number): ScheduleGame {
  return {
    id: r.id, week: r.week, status: r.status, label: "Final", isPlayoff: true, winnerTeamId: null, homeWinProb,
    home: { team: team(r.homeTeamId!), score: r.homeScore, projected: r.homeProjected, seed: 1, pfRank: 1 },
    away: { team: team(r.awayTeamId!), score: r.awayScore, projected: r.awayProjected, seed: 2, pfRank: 2 },
    game: contexts.get(r.id)!,
  };
}
// the whole game's odds as stored: A's chance 0.7 on A's row, so B's row holds 0.3
const g16 = sched(rows[0]!, 0.7);
const g17 = sched(rows[1]!, 0.3);
// week 17's update: B 41.5, A 18.2; the whole game's chance for that week's home team B is 0.48
const u: ScoreUpdateEvent = { matchupId: "w17", week: 17, homeTeamId: "B", awayTeamId: "A", homeScore: 41.5, awayScore: 18.2, homeProjected: 110, awayProjected: 95, homeWinProb: 0.48, status: "LIVE" };

/** a game's combined score from one team's side: [that team's, the other's] */
function gameScoreFor(g: { home: { team: { id: string } } | null; game?: PlayoffGameContext | null }, teamId: string): [number, number] {
  const c = g.game!;
  return g.home?.team.id === teamId ? [c.homeTotal, c.awayTotal] : [c.awayTotal, c.homeTotal];
}
const cents = (n: number) => Math.round(n * 100) / 100;
function assertTotalsAreSums(c: PlayoffGameContext) {
  assert.equal(c.homeTotal, cents(c.parts.reduce((a, p) => a + p.home, 0)), "home total = the sum of the weeks");
  assert.equal(c.awayTotal, cents(c.parts.reduce((a, p) => a + p.away, 0)), "away total = the sum of the weeks");
}
const text = (node: React.ReactNode) =>
  renderToString(createElement(Fragment, null, node))
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

test("applyScheduleScore: both weeks' rows of a two-week game show the same game score for each team after a live update", async () => {
  const { applyScheduleScore, gameRight } = await load();
  const live17 = applyScheduleScore(g17, u); // the live week's own row
  const live16 = applyScheduleScore(g16, u); // week 16's row, whose home team is the other team
  for (const [teamId, expected] of [
    ["A", [138.2, 141.5]],
    ["B", [141.5, 138.2]],
  ] as const) {
    assert.deepEqual(gameScoreFor(live16, teamId), expected, `week 16's row for ${teamId}`);
    assert.deepEqual(gameScoreFor(live17, teamId), expected, `week 17's row for ${teamId}`);
    const shown = `${expected[0].toFixed(1)}–${expected[1].toFixed(1)}`;
    assert.ok(text(gameRight(live16, teamId, 1).right).includes(shown), `week 16's row reads ${shown} for ${teamId}`);
    assert.ok(text(gameRight(live17, teamId, 1).right).includes(shown), `week 17's row reads ${shown} for ${teamId}`);
  }
  assertTotalsAreSums(live16.game!);
  assertTotalsAreSums(live17.game!);
  // the whole game's odds: as published on the live week's row, turned around on the row whose home team is the other team
  assert.equal(live17.homeWinProb, 0.48);
  assert.equal(live16.homeWinProb, 1 - 0.48);
  // week 16's own week stays as it was
  assert.equal(live16.status, "FINAL");
  assert.deepEqual([live16.home!.score, live16.away!.score], [120, 100]);
  assert.equal(live16.game!.parts.find((p) => p.id === "w16")!.status, "FINAL");
  // twice is once
  assert.deepEqual(applyScheduleScore(live16, u), live16);
  assert.deepEqual(applyScheduleScore(live17, u), live17);
});

test("applyScheduleScore: the live week's own row is patched as before; other events leave a row alone", async () => {
  const { applyScheduleScore, patchGameWeek } = await load();
  assert.deepEqual(applyScheduleScore(g17, u), { ...applyScoreAndOdds(g17, u), game: patchGameWeek(g17.game!, "w17", 41.5, 18.2, "LIVE") });
  // a regular-season row: the score, the state and the odds
  const plain: ScheduleGame = { ...sched(row({ id: "r5", week: 5, isPlayoff: false, bracketRound: null, bracketSlot: null }), 0.5), game: null };
  const u5: ScoreUpdateEvent = { ...u, matchupId: "r5", week: 5, homeTeamId: "A", awayTeamId: "B" };
  assert.deepEqual(applyScheduleScore(plain, u5), { ...applyScoreAndOdds(plain, u5), game: null });
  // another matchup's event, and a week of the game whose teams don't match the row: the same object
  assert.equal(applyScheduleScore(g16, { ...u, matchupId: "elsewhere" }), g16);
  assert.equal(applyScheduleScore(plain, u), plain);
  assert.equal(applyScheduleScore(g16, { ...u, homeTeamId: "C" }), g16);
});

test("applyScheduleScore: weeks with the same home team take the odds and scores as they come", async () => {
  const { applyScheduleScore } = await load();
  const same = [row({ id: "s1", week: 16, homeScore: 90, awayScore: 80, status: "FINAL" }), row({ id: "s2", week: 17, status: "LIVE" })];
  const ctx = playoffGameContexts(same);
  const s1: ScheduleGame = { ...sched(same[0]!, 0.6), game: ctx.get("s1")! };
  const us2: ScoreUpdateEvent = { ...u, matchupId: "s2", homeTeamId: "A", awayTeamId: "B", homeScore: 30, awayScore: 12, homeWinProb: 0.81 };
  const live = applyScheduleScore(s1, us2);
  assert.equal(live.homeWinProb, 0.81);
  assert.deepEqual(gameScoreFor(live, "A"), [120, 92]);
  assertTotalsAreSums(live.game!);
});

test("livePartId: the row's own game in its week, a multi-week game's week played now, else nothing", () => {
  assert.equal(livePartId(g17, 17), "w17");
  assert.equal(livePartId(g16, 17), "w17", "week 16's row follows week 17's matchup");
  assert.equal(livePartId(g16, 16), "w16");
  assert.equal(livePartId(g17, 16), "w16", "week 17's row (still to play) follows week 16's matchup");
  assert.equal(livePartId(g16, 18), null);
  assert.equal(livePartId({ id: "r5", week: 5, game: null }, 6), null);
  assert.equal(livePartId({ id: "r5", week: 5, game: null }, 5), "r5");
});

test("LiveGameRight: the server render draws the props even when the live store already holds a newer score", async () => {
  const { LiveGameRight, gameRight, applyScheduleScore } = await load();
  const leagueId = "lg-ssr";
  const asOf = Date.parse("2026-12-20T18:00:00.000Z");
  liveStore.record({ topic: `league:${leagueId}`, type: "score.update", data: u, at: new Date(asOf + 5000).toISOString() });
  assert.ok(liveStore.score(leagueId, "w17", asOf), "the store holds the newer score");
  for (const [g, teamId] of [
    [g17, "A"],
    [g16, "A"],
    [g16, "B"],
  ] as const) {
    const ssr = renderToString(createElement(LiveGameRight, { leagueId, asOf, g, partId: "w17", teamId, decimals: 1 }));
    // no store value before hydration ends: the same markup as the server's own column (no hydration mismatch)
    assert.equal(ssr, renderToString(createElement(Fragment, null, gameRight(g, teamId, 1).right)));
    // the store's value would change it once hydrated (so the check above is not trivially true)
    assert.notEqual(ssr, renderToString(createElement(Fragment, null, gameRight(applyScheduleScore(g, u), teamId, 1).right)));
  }
});

test("liveScheduleRow: week 16's row follows week 17's live score through the store (partId), and only that matchup's events move it", async () => {
  const { liveScheduleRow, movesScheduleRow, applyScheduleScore, gameRight } = await load();
  const store = createLiveStore();
  const leagueId = "lg-part";
  const asOf = Date.parse("2026-12-27T18:00:00.000Z");
  store.record({ topic: `league:${leagueId}`, type: "score.update", data: u, at: new Date(asOf + 5000).toISOString() });
  // week 16's row reads the matchup played this week (w17): the game's combined score moves
  const live16 = liveScheduleRow(g16, livePartId(g16, 17)!, leagueId, asOf, store);
  assert.deepEqual(live16, applyScheduleScore(g16, u));
  assert.notEqual(text(gameRight(live16, "A", 1).right), text(gameRight(g16, "A", 1).right), "the drawn score changes");
  assert.deepEqual(gameScoreFor(live16, "A"), [cents(120 + 18.2), cents(100 + 41.5)]);
  // reading the row's own id (w16, no event since asOf) leaves it as it is: the same object
  assert.equal(liveScheduleRow(g16, g16.id, leagueId, asOf, store), g16);
  // an event published before the render's asOf is not newer than its props: the row stays
  assert.equal(liveScheduleRow(g16, "w17", leagueId, asOf + 5001, store), g16);
  // the row redraws on week 17's score.update only
  assert.equal(movesScheduleRow({ type: "score.update", data: u }, "w17"), true);
  assert.equal(movesScheduleRow({ type: "score.update", data: u }, "w16"), false);
  assert.equal(movesScheduleRow({ type: "player.points", data: { matchupId: "w17" } }, "w17"), false);
});

function cardSide(id: string, score: number): CardSide {
  return { team: team(id), seed: null, score, projected: 100, yetToPlay: 9, inProgress: 0, done: 0, top: null };
}

test("applyCardScore: a multi-week card takes the week's score into the game, the whole game's odds, and twice is once", async () => {
  const { applyCardScore } = await load();
  const card = { id: "w17", week: 17, status: "LIVE", label: null, homeWinProb: 0.3, isMine: false, home: cardSide("B", 0), away: cardSide("A", 0), game: contexts.get("w17")! };
  const live = applyCardScore(card, u);
  assert.deepEqual([live.home!.score, live.away!.score], [41.5, 18.2], "the week's own score");
  assert.deepEqual([live.home!.projected, live.away!.projected], [110, 95]);
  assert.equal(live.homeWinProb, 0.48, "the whole game's odds, as published");
  assert.deepEqual([live.game!.homeTotal, live.game!.awayTotal], [141.5, 138.2], "the game's combined score");
  assertTotalsAreSums(live.game!);
  assert.equal(live.game!.status, "LIVE");
  assert.deepEqual(applyCardScore(live, u), live);
  // a single-week card: no game to patch
  const plain = { ...card, game: null };
  assert.equal(applyCardScore(plain, u).game, null);
});

test("applyMatchupScore: a multi-week week keeps its own odds and moves the game's score and odds; twice is once", async () => {
  const { applyMatchupScore } = await load();
  const state = { id: "w17", week: 17, status: "UPCOMING", homeWinProb: 0.55, label: null, game: { ...contexts.get("w17")!, homeWinProb: 0.3 } };
  const live = applyMatchupScore(state, u);
  assert.equal(live.status, "LIVE");
  assert.equal(live.homeWinProb, 0.55, "the week's own odds stay until a refresh");
  assert.equal(live.game!.homeWinProb, 0.48, "the whole game's odds");
  assert.deepEqual([live.game!.homeTotal, live.game!.awayTotal], [141.5, 138.2]);
  assertTotalsAreSums(live.game!);
  assert.deepEqual(applyMatchupScore(live, u), live);
  // a single-week matchup: the week's odds
  const single = applyMatchupScore({ id: "w17", week: 17, status: "UPCOMING", homeWinProb: 0.55, label: null, game: null }, u);
  assert.equal(single.homeWinProb, 0.48);
  assert.equal(single.game, null);
});

test("isLiveMatchupWeek: this season's current week or the simulated one; a past season's same week is not live", () => {
  const now = { season: 2026, week: 14 };
  assert.equal(isLiveMatchupWeek({ season: 2026, week: 14 }, now), true);
  assert.equal(isLiveMatchupWeek({ season: 2025, week: 14 }, now), false, "last season's week 14");
  assert.equal(isLiveMatchupWeek({ season: 2026, week: 13 }, now), false);
  assert.equal(isLiveMatchupWeek({ season: 2026, week: 13 }, now, { season: 2026, week: 13 }), true, "the simulated week");
  assert.equal(isLiveMatchupWeek({ season: 2025, week: 13 }, now, { season: 2026, week: 13 }), false, "the simulated week number in another season");
  assert.equal(isLiveMatchupWeek({ season: 2026, week: 13 }, now, null), false);
});
