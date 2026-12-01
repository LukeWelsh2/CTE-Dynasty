import { test } from "node:test";
import assert from "node:assert/strict";
import {
  depthColumns,
  hotColdFor,
  lastCompletedWeek,
  lineupRisk,
  matchesAvailability,
  mergeWrDepth,
  onDepthChart,
  parseAvailability,
  parseDepthPosition,
  parseTrending,
  positionRanks,
  rankHotCold,
  readTrendingSnapshot,
  tookTheField,
  weeklyPointsLine,
} from "@/lib/players/research";

const p = (fullName: string, depthChartPosition: string | null, depthChartOrder: number | null, searchRank: number | null = null) => ({ fullName, depthChartPosition, depthChartOrder, searchRank });

test("mergeWrDepth: tiers take the n-th receiver of each spot, ordered by depth order then spot", () => {
  // Sleeper-style numbering (KC): orders are not 1..n inside each spot
  const players = [
    p("Downs", "LWR", 2),
    p("Thornton", "LWR", 8),
    p("Worthy", "RWR", 3),
    p("Armstrong", "RWR", 6),
    p("Holiday", "RWR", 9),
    p("Rice", "SWR", 1),
    p("Forson", "SWR", 3),
    p("Allen", "SWR", 4),
    p("Royals", "SWR", 5),
    p("Returner", "KR", 1),
    p("NoOrder", "LWR", null),
    p("NoSpot", null, 10),
  ];
  const { tiers, list } = mergeWrDepth(players);
  assert.deepEqual(
    tiers.map((t) => t.map((x) => x.fullName)),
    [["Rice", "Downs", "Worthy"], ["Forson", "Armstrong", "Thornton"], ["Allen", "Holiday"], ["Royals"]],
  );
  assert.deepEqual(list.map((x) => x.fullName), ["Rice", "Downs", "Worthy", "Forson", "Armstrong", "Thornton", "Allen", "Holiday", "Royals"]);
});

test("mergeWrDepth: equal orders inside a tier fall back to LWR, RWR, SWR; equal orders inside a spot use searchRank", () => {
  const { tiers } = mergeWrDepth([p("S1", "SWR", 1), p("R1", "RWR", 1), p("L1", "LWR", 1), p("L2b", "LWR", 2, 300), p("L2a", "LWR", 2, 40)]);
  assert.deepEqual(tiers[0]!.map((x) => x.fullName), ["L1", "R1", "S1"]);
  assert.deepEqual(tiers[1]!.map((x) => x.fullName), ["L2a"]);
  assert.deepEqual(tiers[2]!.map((x) => x.fullName), ["L2b"]);
});

test("mergeWrDepth: a two-receiver base (no slot spot) and an empty list", () => {
  assert.deepEqual(
    mergeWrDepth([p("B", "RWR", 2), p("A", "LWR", 1), p("C", "LWR", 3)]).tiers.map((t) => t.map((x) => x.fullName)),
    [["A", "B"], ["C"]],
  );
  assert.deepEqual(mergeWrDepth([]), { list: [], tiers: [] });
});

test("depthColumns: starter / backup / 3rd plus the rest; receivers fill each column with a tier", () => {
  const qbs = [p("QB3", "QB", 3), p("QB1", "QB", 1), p("QB2", "QB", 2), p("QB4", "QB", 4), p("TE", "TE", 1)];
  const q = depthColumns("QB", qbs);
  assert.deepEqual(q.columns.map((c) => c.map((x) => x.fullName)), [["QB1"], ["QB2"], ["QB3"]]);
  assert.deepEqual(q.rest.map((x) => x.fullName), ["QB4"]);
  const k = depthColumns("K", [p("Kicker", "K", 1)]);
  assert.deepEqual(k.columns.map((c) => c.length), [1, 0, 0]);
  const wr = depthColumns("WR", [p("A", "LWR", 1), p("B", "RWR", 2), p("C", "SWR", 3), p("D", "LWR", 4), p("E", "LWR", 5), p("F", "LWR", 6)]);
  assert.deepEqual(wr.columns.map((c) => c.map((x) => x.fullName)), [["A", "B", "C"], ["D"], ["E"]]);
  assert.deepEqual(wr.rest.map((x) => x.fullName), ["F"]);
});

test("onDepthChart / parseDepthPosition", () => {
  assert.equal(onDepthChart("WR", { depthChartPosition: "swr", depthChartOrder: 1 }), true);
  assert.equal(onDepthChart("WR", { depthChartPosition: "KR", depthChartOrder: 1 }), false);
  assert.equal(onDepthChart("K", { depthChartPosition: "PK", depthChartOrder: 1 }), true);
  assert.equal(onDepthChart("QB", { depthChartPosition: "QB", depthChartOrder: null }), false);
  assert.equal(parseDepthPosition("te"), "TE");
  assert.equal(parseDepthPosition("DEF"), "QB");
  assert.equal(parseDepthPosition(undefined), "QB");
});

const line = (pts: Record<number, number>, played?: number[]) => ({ byWeek: new Map(Object.entries(pts).map(([w, v]) => [Number(w), v])), playedWeeks: played ?? Object.keys(pts).map(Number) });

test("hotColdFor: last 3 completed weeks vs every game this season", () => {
  const hc = hotColdFor(line({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 20, 6: 20, 7: 20 }), 7)!;
  assert.equal(hc.seasonAvg, 14.29);
  assert.equal(hc.recentAvg, 20);
  assert.equal(hc.delta, 5.71);
  assert.equal(hc.games, 7);
  assert.equal(hc.recentGames, 3);
  assert.equal(hc.from, 5);
  assert.equal(hc.through, 7);
});

test("hotColdFor: ignores weeks after throughWeek (the week in progress)", () => {
  const hc = hotColdFor(line({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 40 }), 5)!;
  assert.equal(hc.delta, 0);
  assert.equal(hc.games, 5);
});

test("hotColdFor: needs 4 games and 2 games inside the window", () => {
  assert.equal(hotColdFor(line({ 5: 20, 6: 20, 7: 20 }), 7), null, "3 games is too few");
  // played weeks 1-4, hurt weeks 5-6, back in week 7: only one recent game
  assert.equal(hotColdFor(line({ 1: 10, 2: 10, 3: 10, 4: 10, 7: 30 }), 7), null);
  // a bye inside the window still leaves 2 games
  const hc = hotColdFor(line({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 4, 7: 4 }), 7)!;
  assert.equal(hc.recentGames, 2);
  assert.equal(hc.recentAvg, 4);
  // zero-point weeks the player didn't appear in don't count as games
  const dnp = hotColdFor(line({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 0, 6: 12, 7: 12 }, [1, 2, 3, 4, 6, 7]), 7)!;
  assert.equal(dnp.games, 6);
  assert.equal(dnp.recentAvg, 12);
  assert.equal(hotColdFor(null, 7), null);
  assert.equal(hotColdFor(line({ 1: 1, 2: 2, 3: 3, 4: 4 }), 0), null);
});

test("tookTheField: gp, snaps or points count; a gms_active-only line (inactive / IR) does not", () => {
  assert.equal(tookTheField({ gms_active: 1 }, 0), false);
  assert.equal(tookTheField({ gms_active: "1" }, 0), false);
  assert.equal(tookTheField({ gp: 1, gms_active: 1, off_snp: 40 }, 12.5), true);
  assert.equal(tookTheField({ gp: 1 }, 0), true, "played without scoring");
  assert.equal(tookTheField({ gms_active: 1, st_snp: 6 }, 0), true, "special-teams snaps only");
  assert.equal(tookTheField({ gms_active: 1, def_snp: "12" }, 0), true);
  assert.equal(tookTheField({ gp: 0, off_snp: 0 }, -2), true, "negative points mean he played");
  assert.equal(tookTheField({ gp: 0, gms_active: 1, off_snp: 0, def_snp: 0, st_snp: 0 }, 0), false);
  assert.equal(tookTheField(null, 0), false);
});

test("weeklyPointsLine + hotColdFor: gms_active-only DNP weeks are not games", () => {
  // Davante Adams pattern: six real games, then four inactive weeks Sleeper still stamps gms_active: 1
  const played = { gp: 1, gms_active: 1, off_snp: 50 };
  const dnp = { gms_active: 1 };
  const weeks = new Map<number, { stats: Record<string, unknown> }>([
    [1, { stats: played }], [2, { stats: played }], [3, { stats: played }], [4, { stats: played }], [5, { stats: played }], [6, { stats: played }],
    [7, { stats: dnp }], [8, { stats: dnp }], [9, { stats: dnp }], [10, { stats: dnp }],
  ]);
  const byWeek = new Map([[1, 5.6], [2, 39.5], [3, 20.7], [4, 7.2], [5, 22.1], [6, 6.9], [7, 0], [8, 0], [9, 0], [10, 0]]);
  const l = weeklyPointsLine(weeks, byWeek)!;
  assert.deepEqual(l.playedWeeks, [1, 2, 3, 4, 5, 6]);
  // no game in weeks 8-10: not on the cold list at all (instead of "0.0 over 3 games")
  assert.equal(hotColdFor(l, 10), null);
  // back in week 11 with one game in the window: still too little to say
  weeks.set(11, { stats: played });
  byWeek.set(11, 18);
  assert.equal(hotColdFor(weeklyPointsLine(weeks, byWeek), 11), null);
  // the season average ignores the DNP weeks: (5.6+39.5+20.7+7.2+22.1+6.9+18+18) / 8
  weeks.set(12, { stats: played });
  byWeek.set(12, 18);
  const hc = hotColdFor(weeklyPointsLine(weeks, byWeek), 12)!;
  assert.equal(hc.games, 8);
  assert.equal(hc.recentGames, 2);
  assert.equal(hc.recentAvg, 18);
  assert.equal(hc.seasonAvg, 17.25);
  assert.equal(weeklyPointsLine(null, byWeek), null);
  assert.deepEqual(weeklyPointsLine(weeks, null)!.playedWeeks, [1, 2, 3, 4, 5, 6, 11, 12], "no points line: snaps / gp decide");
});

test("rankHotCold: hot = biggest risers, cold = biggest fallers, ties by season average", () => {
  const rows = [
    { id: "a", hc: { delta: 3, seasonAvg: 10 } },
    { id: "b", hc: { delta: 6, seasonAvg: 8 } },
    { id: "c", hc: { delta: -4, seasonAvg: 15 } },
    { id: "d", hc: { delta: 0, seasonAvg: 15 } },
    { id: "e", hc: { delta: 3, seasonAvg: 18 } },
    { id: "f", hc: { delta: -9, seasonAvg: 12 } },
  ].map((r) => ({ ...r, hc: { ...r.hc, recentAvg: 0, games: 5, recentGames: 3, from: 1, through: 5 } }));
  assert.deepEqual(rankHotCold(rows, "hot").map((r) => r.id), ["b", "e", "a"]);
  assert.deepEqual(rankHotCold(rows, "cold").map((r) => r.id), ["f", "c"]);
  assert.deepEqual(rankHotCold(rows, "hot", 1).map((r) => r.id), ["b"]);
});

test("lastCompletedWeek", () => {
  assert.equal(lastCompletedWeek(12, ["pre", "pre"]), 11);
  assert.equal(lastCompletedWeek(12, ["post", "in"]), 11);
  assert.equal(lastCompletedWeek(12, ["post", "post"]), 12);
  assert.equal(lastCompletedWeek(12, []), 11);
});

test("parseTrending / readTrendingSnapshot", () => {
  assert.deepEqual(parseTrending([{ player_id: "1", count: 5 }, { player_id: 2, count: "9" }, { count: 3 }, null, { player_id: "3", count: "x" }]), [
    { playerId: "2", count: 9 },
    { playerId: "1", count: 5 },
  ]);
  assert.deepEqual(parseTrending({ nope: true }), []);
  const snap = readTrendingSnapshot({ capturedAt: "2026-11-30T12:25:00.000Z", lookbackHours: 24, limit: 50, add: [{ playerId: "1", count: 4 }, { bad: 1 }], drop: "x" });
  assert.ok(snap);
  assert.deepEqual(snap.add, [{ playerId: "1", count: 4 }]);
  assert.deepEqual(snap.drop, []);
  assert.equal(readTrendingSnapshot({ capturedAt: "not a date" }), null);
  assert.equal(readTrendingSnapshot(null), null);
});

test("availability filter", () => {
  assert.equal(parseAvailability("FA", true), "fa");
  assert.equal(parseAvailability("mine", false), "all");
  assert.equal(parseAvailability("bogus", true, "fa"), "fa");
  assert.equal(matchesAvailability("all", null, "t1"), true);
  assert.equal(matchesAvailability("fa", null, "t1"), true);
  assert.equal(matchesAvailability("fa", "t2", "t1"), false);
  assert.equal(matchesAvailability("rostered", "t2", "t1"), true);
  assert.equal(matchesAvailability("mine", "t2", "t1"), false);
  assert.equal(matchesAvailability("mine", "t1", "t1"), true);
  assert.equal(matchesAvailability("mine", null, null), false);
});

test("positionRanks numbers each position in list order", () => {
  const rows = [{ pos: "WR" }, { pos: "RB" }, { pos: "WR" }, { pos: "QB" }, { pos: "WR" }];
  const ranks = positionRanks(rows, (r) => r.pos);
  assert.deepEqual(rows.map((r) => `${r.pos}${ranks.get(r)}`), ["WR1", "RB1", "WR2", "QB1", "WR3"]);
});

test("lineupRisk buckets injury designations", () => {
  assert.equal(lineupRisk(null), null);
  assert.equal(lineupRisk("Active"), null);
  assert.equal(lineupRisk("Questionable"), "questionable");
  assert.equal(lineupRisk("Doubtful"), "doubtful");
  for (const s of ["Out", "IR", "PUP", "Sus", "Injured Reserve"]) assert.equal(lineupRisk(s), "out", s);
});
