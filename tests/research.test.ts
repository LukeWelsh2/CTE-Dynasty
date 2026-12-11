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

// ───────────────────────────── Research tab (Stage 4) ─────────────────────────────

import {
  ADP_POSITIONS,
  TALENT_ONLY_CONTRACT,
  adpBoard,
  availabilityOptions,
  compactCount,
  isVideoUrl,
  matchesRankAvailability,
  noneSentence,
  parseNewsScope,
  parseRankAvailability,
  rankBoard,
  researchRedirect,
  storyHeadPlayer,
} from "@/lib/players/research";
import { newsNewMessages, publishNewsArrivals } from "@/lib/players/news-live";
import { LINEUP_STATUS_EVENTS, type NewsNewEvent } from "@/lib/realtime/events";
import { playerValue, type PlayerValueInput, type ValueEnv } from "@/lib/value/model";
import { DEFAULT_SETTINGS } from "@/lib/settings/schema";
import { STATS_PATH } from "@/lib/players/filters";

test("newsNewMessages: one news.new per league (deduplicated), none when the run stored nothing", () => {
  assert.deepEqual(newsNewMessages(3, "n9", ["lg-a", "lg-b", "lg-a"]), [
    { topic: "league:lg-a", type: "news.new", data: { count: 3, newestId: "n9" } },
    { topic: "league:lg-b", type: "news.new", data: { count: 3, newestId: "n9" } },
  ]);
  assert.deepEqual(newsNewMessages(0, "n9", ["lg-a"]), []);
  assert.deepEqual(newsNewMessages(-2, null, ["lg-a"]), []);
  assert.deepEqual(newsNewMessages(2.7, null, []), []);
});

test("publishNewsArrivals: publishes once per league with the newest id; nothing (and no lookups) for an empty run", async () => {
  const sent: { topic: string; type: string; data: NewsNewEvent }[] = [];
  let lookups = 0;
  const deps = {
    publish: (topic: string, type: string, data: NewsNewEvent) => void sent.push({ topic, type, data }),
    newestId: async () => (lookups++, "story-2"),
    leagueIds: async () => (lookups++, ["one", "two"]),
  };
  assert.equal(await publishNewsArrivals({ news: 4 }, deps), 2);
  assert.deepEqual(sent, [
    { topic: "league:one", type: "news.new", data: { count: 4, newestId: "story-2" } },
    { topic: "league:two", type: "news.new", data: { count: 4, newestId: "story-2" } },
  ]);
  sent.length = 0;
  lookups = 0;
  assert.equal(await publishNewsArrivals({ news: 0 }, deps), 0);
  assert.equal(sent.length, 0);
  assert.equal(lookups, 0);
});

test("LINEUP_STATUS_EVENTS includes news.new so the Roster dot rechecks injuries", () => {
  assert.ok((LINEUP_STATUS_EVENTS as readonly string[]).includes("news.new"));
});

test("rankBoard: best first, ties share the better rank and break by name, missing values dropped", () => {
  const rows = [
    { n: "Delta", v: 50 },
    { n: "Alpha", v: 80 },
    { n: "Charlie", v: 50 },
    { n: "Bravo", v: null },
    { n: "Echo", v: Number.NaN },
    { n: "Foxtrot", v: 20 },
  ];
  const desc = rankBoard(rows, (r) => r.v, (r) => r.n);
  assert.deepEqual(
    desc.map((x) => [x.row.n, x.rank]),
    [
      ["Alpha", 1],
      ["Charlie", 2],
      ["Delta", 2],
      ["Foxtrot", 4],
    ],
  );
  const asc = rankBoard(rows, (r) => r.v, (r) => r.n, "asc");
  assert.deepEqual(
    asc.map((x) => [x.row.n, x.rank]),
    [
      ["Foxtrot", 1],
      ["Charlie", 2],
      ["Delta", 2],
      ["Alpha", 4],
    ],
  );
});

function valueEnv(): ValueEnv {
  return {
    settings: DEFAULT_SETTINGS,
    teams: 12,
    remainingWeeks: 7,
    seasonWeeks: 17,
    remainingRegularWeeks: 4,
    replacement: { QB: 13, RB: 10, WR: 10, TE: 10, K: 8, DEF: 6 },
    dollarsPerPoint: 0.35,
    scale: 0.125,
    nextDraftSeason: 2027,
    projectedSlots: { worst: 1, best: 12 },
    slotConfidence: 1,
  };
}

function valueInput(over: Partial<PlayerValueInput>): PlayerValueInput {
  return {
    id: "x",
    position: "WR",
    age: 25,
    yearsExp: 3,
    injuryStatus: null,
    rosPoints: 7 * 15,
    rosGames: 7,
    scheduledGames: 7,
    seasonPpg: 15,
    gamesPlayed: 10,
    salary: 10,
    contractYears: 2,
    isRookieContract: false,
    ...over,
  };
}

test("Talent Only: the contract drops out, so production orders the board where Dynasty lets a big salary drag a player down", () => {
  const e = valueEnv();
  // invented players: a productive receiver on a huge deal and a lesser one on a minimum deal
  const pricey = valueInput({ id: "pricey", seasonPpg: 17, rosPoints: 7 * 17, salary: 90, contractYears: 4 });
  const bargain = valueInput({ id: "bargain", seasonPpg: 15, rosPoints: 7 * 15, salary: 1, contractYears: 4 });
  const fa = valueInput({ id: "fa", seasonPpg: 16, rosPoints: 7 * 16, salary: null, contractYears: null });
  const dynasty = (p: PlayerValueInput) => playerValue(p, e).value;
  const talent = (p: PlayerValueInput) => playerValue({ ...p, ...TALENT_ONLY_CONTRACT }, e).value;
  if (DEFAULT_SETTINGS.salaryCap.enabled && DEFAULT_SETTINGS.contracts.enabled) {
    assert.ok(dynasty(pricey) < talent(pricey), "a big salary lowers the dynasty value");
    assert.ok(dynasty(bargain) > talent(bargain), "a bargain contract adds surplus");
  }
  // a free agent has no contract either way
  assert.equal(talent(fa), dynasty(fa));
  const board = rankBoard([pricey, bargain, fa], talent, (p) => p.id);
  assert.deepEqual(
    board.map((b) => b.row.id),
    ["pricey", "fa", "bargain"],
  );
  assert.deepEqual(TALENT_ONLY_CONTRACT, { salary: null, contractYears: null });
});

test("adpBoard: QB–TE only, ADP RK ascending with shared ties, VAL RK among the same players (or the position's)", () => {
  const e = (id: string, position: string, adp: number, value: number | null) => ({ id, name: id, position, adp, value });
  const entries = [e("qb1", "QB", 12, 70), e("rb1", "RB", 3, 60), e("wr1", "WR", 3, 90), e("te1", "TE", 40, null), e("k1", "K", 200, 10), e("rb2", "RB", 20, 65)];
  assert.deepEqual([...ADP_POSITIONS], ["QB", "RB", "WR", "TE"]);
  const all = adpBoard(entries, "ALL");
  assert.deepEqual(
    all.map((b) => [b.entry.id, b.adpRank, b.valueRank]),
    [
      ["rb1", 1, 4],
      ["wr1", 1, 1],
      ["qb1", 3, 2],
      ["rb2", 4, 3],
      ["te1", 5, null],
    ],
  );
  const rbs = adpBoard(entries, "RB");
  assert.deepEqual(
    rbs.map((b) => [b.entry.id, b.adpRank, b.valueRank]),
    [
      ["rb1", 1, 2],
      ["rb2", 2, 1],
    ],
  );
  assert.deepEqual(adpBoard(entries, "K"), []);
});

test("Players filters: rookies, availability parsing and the picker's options", () => {
  assert.equal(parseRankAvailability("ROOKIE", true), "rookie");
  assert.equal(parseRankAvailability("mine", false), "all");
  assert.equal(parseRankAvailability("nope", true), "all");
  assert.equal(matchesRankAvailability("rookie", null, "t1", 0), true);
  assert.equal(matchesRankAvailability("rookie", null, "t1", 2), false);
  assert.equal(matchesRankAvailability("fa", null, "t1", 2), true);
  assert.equal(matchesRankAvailability("mine", "t1", "t1", 4), true);
  assert.equal(matchesRankAvailability("rostered", "t2", "t1", 4), true);
  assert.deepEqual(
    availabilityOptions({ hasTeam: true, teamName: "Team A", rookies: true }).map((o) => o.value),
    ["all", "mine", "fa", "rostered", "rookie"],
  );
  assert.deepEqual(
    availabilityOptions({ hasTeam: false, myTeams: true }).map((o) => o.value),
    ["all", "fa", "rostered"],
  );
  assert.deepEqual(
    availabilityOptions({ hasTeam: true, myTeams: true }).map((o) => o.value),
    ["all", "mine", "myteams", "fa", "rostered"],
  );
});

test("News: scope parsing keeps today's values, video stories, the head player", () => {
  assert.equal(parseNewsScope("mine"), "mine");
  assert.equal(parseNewsScope("MyTeams"), "myteams");
  assert.equal(parseNewsScope("fa"), "fa");
  assert.equal(parseNewsScope("rostered"), "rostered");
  assert.equal(parseNewsScope("everything"), "all");
  assert.equal(parseNewsScope(undefined), "all");
  assert.equal(isVideoUrl("https://example.com/nfl/video/clip-1"), true);
  assert.equal(isVideoUrl("https://example.com/nfl/story/1"), false);
  assert.equal(isVideoUrl(null), false);
  const ps = [
    { id: "a", position: "QB" },
    { id: "b", position: "TE" },
    { id: "c", position: "WR" },
  ];
  assert.equal(storyHeadPlayer(ps, new Set(["c"]), null)?.id, "c");
  assert.equal(storyHeadPlayer(ps, new Set(), ["TE"])?.id, "b");
  assert.equal(storyHeadPlayer(ps, new Set(), null)?.id, "a");
  assert.equal(storyHeadPlayer([], new Set(), null), null);
});

test("compactCount: trend counts never get cut", () => {
  assert.equal(compactCount(343_413), "343K");
  assert.equal(compactCount(16_640), "16.6K");
  assert.equal(compactCount(99_700), "99.7K");
  assert.equal(compactCount(99_960), "100K");
  assert.equal(compactCount(1_000), "1K");
  assert.equal(compactCount(950), "950");
  assert.equal(compactCount(-4), "0");
});

test("researchRedirect: old addresses keep every parameter (repeated ones too), extras first", () => {
  assert.equal(researchRedirect("/research", { scope: "mine" }), "/research?scope=mine");
  assert.equal(researchRedirect("/research/injuries", {}), "/research/injuries");
  assert.equal(researchRedirect("/research/injuries", { by: "team", view: "old" }, { view: "inactives" }), "/research/injuries?view=inactives&by=team");
  assert.equal(researchRedirect("/research/rankings", { view: "week", pos: ["RB", "WR"], x: undefined }), "/research/rankings?view=week&pos=RB&pos=WR");
});

test("noneSentence: the empty list's sentence from the universe, the Players filter and the position", () => {
  assert.equal(noneSentence("the 25 hot players", "fa", "TE"), "None of the 25 hot players are free agent tight ends.");
  assert.equal(noneSentence("the 25 cold players", "fa", "ALL"), "None of the 25 cold players are free agents.");
  assert.equal(noneSentence("the 600 players on this board", "rookie", "DEF"), "None of the 600 players on this board are rookie defenses.");
  assert.equal(noneSentence("the 300 in ADP", "mine", "QB"), "None of the 300 in ADP are quarterbacks on your roster.");
});

test("Stats links stay on Research (tests/players.test.ts pins playersHref's paths)", () => {
  assert.equal(STATS_PATH, "/research/stats");
});

// ───────────────────────────── Stage 4 fix round 1 ─────────────────────────────

import { BETTING_SQL, isBettingStory, newsAgo } from "@/lib/players/logic";

test("storyHeadPlayer: with position/team filters the head matches both (mine first), else mine, else the first", () => {
  const ps = [
    { id: "r1", position: "RB", team: "AAA" },
    { id: "q1", position: "QB", team: "BBB" },
    { id: "q2", position: "QB", team: "CCC" },
    { id: "q3", position: "QB", team: "CCC" },
  ];
  // a roster player who does not match the filters no longer heads the story
  assert.equal(storyHeadPlayer(ps, new Set(["r1"]), ["QB"], "CCC")?.id, "q2");
  assert.equal(storyHeadPlayer(ps, new Set(["r1", "q3"]), ["QB"], "CCC")?.id, "q3");
  assert.equal(storyHeadPlayer(ps, new Set(["r1"]), ["QB"])?.id, "q1");
  assert.equal(storyHeadPlayer(ps, new Set(["r1"]), null, "BBB")?.id, "q1");
  // nobody matches: mine, then the first tagged
  assert.equal(storyHeadPlayer(ps, new Set(["q2"]), ["TE"], "CCC")?.id, "q2");
  assert.equal(storyHeadPlayer(ps, new Set(), ["TE"], null)?.id, "r1");
  // no filter: mine first
  assert.equal(storyHeadPlayer(ps, new Set(["q3"]), null, null)?.id, "q3");
});

test("isBettingStory: betting addresses and bet wording; BETTING_SQL is the same rule for Postgres", () => {
  assert.equal(isBettingStory({ headline: "How to bet the late game: tips and our top prop plays" }), true);
  assert.equal(isBettingStory({ headline: "Early bets for Week 9" }), true);
  assert.equal(isBettingStory({ headline: "Weekly lines and totals", url: "https://example.test/x/betting/story/_/id/1" }), true);
  assert.equal(isBettingStory({ headline: "Receiver says his knee is feeling better" }), false);
  assert.equal(isBettingStory({ headline: "His odds to play again this season depend on rehab" }), false);
  assert.equal(isBettingStory({ headline: "Quarterback limited at practice", url: "https://example.test/nfl/player/_/id/2" }), false);
  // Postgres: \m / \M are the word boundaries JavaScript writes as \b
  const words = BETTING_SQL.headline.replace(/^\\m/, "").replace(/\\M$/, "");
  const js = new RegExp(`\\b${words}\\b`, "i");
  for (const h of ["How to bet the game", "Early bets", "Sports betting scandals", "Best player props", "Feeling better", "A tebow-style run"]) {
    assert.equal(js.test(h), isBettingStory({ headline: h }), h);
  }
  assert.equal(new RegExp(BETTING_SQL.url, "i").test("https://example.test/a/odds/b"), true);
});

test("newsAgo: minutes, hours, days, then the date in the league time zone", () => {
  const now = Date.UTC(2026, 11, 10, 12, 0);
  assert.equal(newsAgo(new Date(now - 20_000), now, "America/New_York"), "Just now");
  assert.equal(newsAgo(new Date(now - 12 * 60_000), now, "America/New_York"), "12m ago");
  assert.equal(newsAgo(new Date(now - 3 * 3_600_000), now, "America/New_York"), "3h ago");
  assert.equal(newsAgo(new Date(now - 2 * 86_400_000), now, "America/New_York"), "2d ago");
  // 02:30 UTC on Dec 3 is still Dec 2 in New York and Los Angeles, already Dec 3 in UTC
  const old = new Date(Date.UTC(2026, 11, 3, 2, 30)).toISOString();
  assert.equal(newsAgo(old, now, "America/New_York"), "Dec 2");
  assert.equal(newsAgo(old, now, "America/Los_Angeles"), "Dec 2");
  assert.equal(newsAgo(old, now, "UTC"), "Dec 3");
});
