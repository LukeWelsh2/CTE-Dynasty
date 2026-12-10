import { test } from "node:test";
import assert from "node:assert/strict";
import { conferenceTables, divisionTables, gamesBehind, gridRowRecord, pointsRanks, readConferences, scheduleGrid, sortDivision, type BreakdownInput, type GridMatchup } from "@/lib/playoffs/breakdown";
import { gridSectionFor, gridSections, groupForGrid } from "@/lib/team/grid";
import { DEFAULT_SETTINGS, deepMerge, type LeagueSettings } from "@/lib/settings/schema";
import { gamesOutText, roundShort, standingsHubValue } from "@/components/standings/playoff-picture";
import { cutLineIndex } from "@/components/standings/cut-line";
import { divisionShortNames, gbText } from "@/components/standings/standings-tables";
import { tiebreakChainWords } from "@/lib/playoffs/tiebreak-notes";

const row = (teamId: string, division: string | null, rank: number, divisionRank: number, wins: number, losses: number, pointsFor: number, ties = 0): BreakdownInput => ({
  teamId,
  division,
  rank,
  divisionRank,
  wins,
  losses,
  ties,
  pct: wins + losses + ties ? (wins + ties / 2) / (wins + losses + ties) : 0,
  pointsFor,
  pointsAgainst: 0,
  divWins: 0,
  divLosses: 0,
  divTies: 0,
  streak: "",
});

const DIVS = [
  { id: "east", name: "East" },
  { id: "west", name: "West" },
];

test("readConferences: tolerates a missing or malformed setting and drops unknown divisions", () => {
  assert.deepEqual(readConferences(undefined, ["east"]), []);
  assert.deepEqual(readConferences({}, ["east"]), []);
  assert.deepEqual(readConferences({ conferences: "x" }, ["east"]), []);
  assert.deepEqual(
    readConferences(
      {
        conferences: [
          { id: "afc", name: "AFC", divisionIds: ["east", "ghost"] },
          { id: "nfc", name: " ", divisionIds: ["west", "east"] },
          { id: "bad", name: "Bad", divisionIds: [1] },
          { id: "empty", name: "Empty", divisionIds: ["ghost"] },
          null,
        ],
      },
      ["east", "west"],
    ),
    [
      { id: "afc", name: "AFC", divisionIds: ["east"] },
      { id: "nfc", name: "nfc", divisionIds: ["west"] },
    ],
  );
});

test("gamesBehind and pointsRanks", () => {
  assert.equal(gamesBehind({ wins: 8, losses: 3 }, { wins: 6, losses: 5 }), 2);
  assert.equal(gamesBehind({ wins: 8, losses: 3 }, { wins: 7, losses: 3 }), 0.5);
  const pf = pointsRanks([
    { teamId: "a", pointsFor: 100 },
    { teamId: "b", pointsFor: 120.5 },
    { teamId: "c", pointsFor: 100 },
    { teamId: "d", pointsFor: 90 },
  ]);
  assert.deepEqual(Object.fromEntries(pf), { b: 1, a: 2, c: 2, d: 4 });
});

test("sortDivision follows the standings' division rank, then overall rank", () => {
  const rows = [row("a", "east", 5, 2, 6, 5, 1000), row("b", "east", 2, 1, 6, 5, 1100), row("c", "east", 9, 0, 3, 8, 900), row("d", "east", 7, 3, 5, 6, 950)];
  assert.deepEqual(sortDivision(rows).map((r) => r.teamId), ["b", "a", "d", "c"], "a missing division rank (0) sorts last");
});

test("divisionTables: settings order, games back from the division leader, league points rank, orphans last", () => {
  const rows = [
    row("w1", "west", 1, 1, 9, 2, 1300),
    row("e2", "east", 4, 2, 6, 5, 1250),
    row("e1", "east", 2, 1, 8, 3, 1200),
    row("w2", "west", 3, 2, 7, 4, 1100),
    row("x", "gone", 5, 1, 2, 9, 800),
  ];
  const t = divisionTables(rows, DIVS);
  assert.deepEqual(t.map((g) => g.name), ["East", "West", "No division"]);
  assert.deepEqual(t[0]!.rows.map((r) => [r.row.teamId, r.place, r.gb, r.pfRank]), [
    ["e1", 1, 0, 3],
    ["e2", 2, 2, 2],
  ]);
  assert.deepEqual(t[1]!.rows.map((r) => [r.row.teamId, r.gb]), [
    ["w1", 0],
    ["w2", 2],
  ]);
  // no divisions configured: one league table in overall order
  const league = divisionTables(rows, []);
  assert.equal(league.length, 1);
  assert.deepEqual(league[0]!.rows.map((r) => r.row.teamId), ["w1", "e1", "w2", "e2", "x"]);
});

test("conferenceTables: the conference rank orders the table (a 3-way tie the conference sweep breaks)", () => {
  const divs = [...DIVS, { id: "north", name: "North" }];
  // three teams tied 8-4 in conference A: league-wide e2 is ahead on points, but inside the conference n1 swept both
  const rows = [
    { ...row("e2", "east", 1, 2, 8, 4, 1400), conferenceRank: 2 },
    { ...row("e1", "east", 2, 1, 8, 4, 1350), conferenceRank: 3 },
    { ...row("n1", "north", 3, 1, 8, 4, 1200), conferenceRank: 1 },
    { ...row("w1", "west", 4, 1, 7, 5, 1300), conferenceRank: 1 },
    { ...row("n2", "north", 5, 2, 5, 7, 1100), conferenceRank: 4 },
  ];
  const [a, b] = conferenceTables(rows, [
    { id: "a", name: "A", divisionIds: ["east", "north"] },
    { id: "b", name: "B", divisionIds: ["west"] },
  ], divs);
  assert.deepEqual(a!.rows.map((r) => [r.row.teamId, r.place, r.gb]), [
    ["n1", 1, 0],
    ["e2", 2, 0],
    ["e1", 3, 0],
    ["n2", 4, 3],
  ]);
  assert.deepEqual(b!.rows.map((r) => r.row.teamId), ["w1"]);
  // without conference ranks (older data) the overall rank still orders it
  const plain = conferenceTables(rows.map((r) => ({ ...r, conferenceRank: 0 })), [{ id: "a", name: "A", divisionIds: ["east", "north"] }], divs);
  assert.deepEqual(plain[0]!.rows.map((r) => r.row.teamId), ["e2", "e1", "n1", "n2"]);
});

test("conferenceTables: overall order inside the conference, its divisions attached", () => {
  const divs = [...DIVS, { id: "north", name: "North" }];
  const rows = [row("e1", "east", 2, 1, 8, 3, 1200), row("w1", "west", 1, 1, 9, 2, 1300), row("n1", "north", 3, 1, 7, 4, 1000), row("e2", "east", 4, 2, 6, 5, 1250)];
  const confs = conferenceTables(rows, [
    { id: "a", name: "A", divisionIds: ["east", "north"] },
    { id: "b", name: "B", divisionIds: ["west"] },
  ], divs);
  assert.deepEqual(confs.map((c) => c.name), ["A", "B"]);
  assert.deepEqual(confs[0]!.rows.map((r) => [r.row.teamId, r.place, r.gb]), [
    ["e1", 1, 0],
    ["n1", 2, 1],
    ["e2", 3, 2],
  ]);
  assert.deepEqual(confs[0]!.divisions.map((d) => d.name), ["East", "North"]);
});

const m = (week: number, homeTeamId: string, awayTeamId: string, homeScore: number, awayScore: number, status = "FINAL", winnerTeamId: string | null = null): GridMatchup => ({ week, homeTeamId, awayTeamId, homeScore, awayScore, status, winnerTeamId });

test("scheduleGrid: symmetric results from each side, upcoming weeks, ties, stored winners", () => {
  const grid = scheduleGrid(["a", "b", "c"], [
    m(3, "b", "a", 90, 110),
    m(1, "a", "b", 120, 100),
    m(2, "a", "c", 95, 95),
    m(4, "c", "a", 100, 100, "FINAL", "c"), // tiebreak winner stored on the matchup
    m(12, "b", "c", 0, 0, "UPCOMING"),
    m(11, "c", "b", 70.5, 60, "LIVE"),
    m(5, "a", null as unknown as string, 0, 0), // bye / missing team ignored
  ]);
  const ab = grid.get("a")!.get("b")!;
  assert.deepEqual(ab.games.map((g) => [g.week, g.result, g.pf, g.pa]), [
    [1, "W", 120, 100],
    [3, "W", 110, 90],
  ]);
  assert.deepEqual([ab.w, ab.l, ab.t], [2, 0, 0]);
  const ba = grid.get("b")!.get("a")!;
  assert.deepEqual([ba.w, ba.l, ba.t], [0, 2, 0]);
  const ac = grid.get("a")!.get("c")!;
  assert.deepEqual(ac.games.map((g) => g.result), ["T", "L"]);
  assert.deepEqual([ac.w, ac.l, ac.t], [0, 1, 1]);
  const bc = grid.get("b")!.get("c")!;
  assert.deepEqual(bc.games.map((g) => [g.week, g.status, g.result, g.pf]), [
    [11, "LIVE", null, 60],
    [12, "UPCOMING", null, 0],
  ]);
  assert.equal(grid.get("a")!.has("a"), false, "no diagonal cell");
  assert.deepEqual(gridRowRecord(grid.get("a")), { w: 2, l: 1, t: 1 });
  assert.deepEqual(gridRowRecord(undefined), { w: 0, l: 0, t: 0 });
});

test("roster grid sections and grouping", () => {
  const settings = DEFAULT_SETTINGS as LeagueSettings;
  const sections = gridSections(settings);
  const keys = sections.map((s) => s.key);
  assert.deepEqual(keys.slice(0, 4), ["QB", "RB", "WR", "TE"]);
  if (settings.roster.irSlots > 0) assert.ok(keys.includes("IR"));
  if (settings.roster.taxiSlots > 0) assert.ok(keys.includes("TAXI"));
  const idp = deepMerge(settings, { roster: { idpEnabled: true } } as Partial<LeagueSettings>) as LeagueSettings;
  assert.ok(gridSections(idp).some((s) => s.key === "LB"));
  const noTaxi = deepMerge(settings, { roster: { taxiSlots: 0, irSlots: 0 } } as Partial<LeagueSettings>) as LeagueSettings;
  const s2 = gridSections(noTaxi);
  assert.equal(gridSectionFor({ status: "TAXI", position: "WR" }, s2), "WR", "a taxi player still shows when the league has no taxi row");
  assert.equal(gridSectionFor({ status: "ACTIVE", position: "OLB" }, s2), "OTHER");
  const g = groupForGrid(
    [
      { status: "ACTIVE", position: "QB", id: 1 },
      { status: "IR", position: "RB", id: 2 },
      { status: "ACTIVE", position: "RB", id: 3 },
      { status: "ACTIVE", position: "QB", id: 4 },
    ],
    sections,
  );
  assert.deepEqual(g.get("QB")!.map((x) => x.id), [1, 4]);
  assert.deepEqual(g.get("RB")!.map((x) => x.id), [3]);
  if (keys.includes("IR")) assert.deepEqual(g.get("IR")!.map((x) => x.id), [2]);
});

// ───────── Standings page helpers (S3-B): the hub value, the cut lines, the row words ─────────

const hubRow = (id: string, rank: number, wins: number, losses: number, ties = 0) => ({ team: { id }, rank, wins, losses, ties });

test("standingsHubValue: ordinal rank and an en-dash record for the viewer's team", () => {
  const rows = [hubRow("t-a", 1, 9, 2), hubRow("t-b", 2, 8, 3), hubRow("t-c", 6, 6, 5), hubRow("t-d", 11, 3, 7, 1), hubRow("t-e", 12, 1, 10)];
  assert.equal(standingsHubValue(rows, "t-c"), "6th · 6–5");
  assert.equal(standingsHubValue(rows, "t-a"), "1st · 9–2");
  assert.equal(standingsHubValue(rows, "t-b"), "2nd · 8–3");
  assert.equal(standingsHubValue(rows, "t-d"), "11th · 3–7–1");
  assert.equal(standingsHubValue(rows, "t-e"), "12th · 1–10");
  assert.equal(standingsHubValue(rows, null), null);
  assert.equal(standingsHubValue(rows, "nobody"), null);
});

/** twelve teams in rank order; the first `n` are seeded 1..n unless `seeds` says otherwise */
function cutInput(n: number, byes: number, seeds?: string[]) {
  const order = Array.from({ length: 12 }, (_, i) => `t${i + 1}`);
  const seeded = seeds ?? order.slice(0, n);
  return { order, seedOf: new Map(seeded.map((id, i) => [id, i + 1] as const)), playoffTeams: n, byes };
}

test("cutLineIndex: the playoff line under seed N and the bye line under seed B (4, 6 and 8 teams)", () => {
  assert.deepEqual(cutLineIndex(cutInput(4, 0)), { playoffAfter: 4, byeAfter: null });
  assert.deepEqual(cutLineIndex(cutInput(6, 2)), { playoffAfter: 6, byeAfter: 2 });
  assert.deepEqual(cutLineIndex(cutInput(8, 0)), { playoffAfter: 8, byeAfter: null });
  // byes in an 8-team field (a 4-bye bracket) and a 6-team field with 2 byes that are not the top two rows
  assert.deepEqual(cutLineIndex(cutInput(8, 4)), { playoffAfter: 8, byeAfter: 4 });
  assert.deepEqual(cutLineIndex(cutInput(4, 2)), { playoffAfter: 4, byeAfter: 2 });
});

test("cutLineIndex: no lines when the seeds are not simply the top rows, or nobody is left out", () => {
  // a division winner ranked 9th takes the 4th seed: no single playoff line in standings order
  const divWinner = cutInput(6, 2, ["t1", "t2", "t3", "t9", "t4", "t5"]);
  assert.deepEqual(cutLineIndex(divWinner), { playoffAfter: null, byeAfter: 2 });
  // the 3rd-ranked team holds a bye seed (seed 2): no bye line either
  assert.deepEqual(cutLineIndex(cutInput(6, 2, ["t1", "t3", "t2", "t4", "t5", "t6"])), { playoffAfter: 6, byeAfter: null });
  // every team makes it: nothing below the line
  const all = { order: ["a", "b", "c", "d"], seedOf: new Map([["a", 1], ["b", 2], ["c", 3], ["d", 4]] as const), playoffTeams: 4, byes: 0 };
  assert.deepEqual(cutLineIndex(all), { playoffAfter: null, byeAfter: null });
  // no playoffs configured
  assert.deepEqual(cutLineIndex({ ...cutInput(0, 0), seedOf: new Map() }), { playoffAfter: null, byeAfter: null });
  // byes can't reach the playoff line
  assert.deepEqual(cutLineIndex(cutInput(4, 4)), { playoffAfter: 4, byeAfter: null });
});

test("standings row words: games back, games out, round short names, division letters", () => {
  assert.equal(gbText(0), "–");
  assert.equal(gbText(-1), "–");
  assert.equal(gbText(1), "1");
  assert.equal(gbText(0.5), "½");
  assert.equal(gbText(2.5), "2½");
  assert.equal(gamesOutText(0), "Out on tiebreaker");
  assert.equal(gamesOutText(1), "1 game out");
  assert.equal(gamesOutText(1.5), "1½ games out");
  assert.equal(gamesOutText(3), "3 games out");
  assert.equal(roundShort("Quarterfinals"), "QF");
  assert.equal(roundShort("Semifinals"), "SF");
  assert.equal(roundShort("Championship"), "Final");
  assert.equal(roundShort("Round of 16"), "R16");
  assert.deepEqual([...divisionShortNames(DIVS).entries()], [["east", "E"], ["west", "W"]]);
  assert.deepEqual([...divisionShortNames([{ id: "n1", name: "North" }, { id: "n2", name: "Northeast" }, { id: "s", name: "South" }]).values()], ["NORTH", "NORTHE", "SOUTH"]);
  assert.deepEqual([...divisionShortNames([{ id: "a", name: "Lakeshore One" }, { id: "b", name: "Lakeshore Two" }]).values()], ["D1", "D2"]);
});

test("tiebreakChainWords: the configured steps, then the tail unless a coin flip ends it", () => {
  const withFlip = tiebreakChainWords(["H2H", "POINTS_FOR", "COIN_FLIP"]);
  assert.deepEqual(withFlip.steps, ["Head-to-head record", "Total points for", "Coin flip"]);
  assert.deepEqual(withFlip.tail, []);
  const noFlip = tiebreakChainWords(["H2H"]);
  assert.deepEqual(noFlip.steps, ["Head-to-head record"]);
  assert.ok(noFlip.tail.length > 0, "the ranking adds steps after the configured ones");
  assert.ok(noFlip.tail.every((s) => s === s.toLowerCase()), "the tail reads inside a sentence");
  assert.ok(!noFlip.tail.includes("head-to-head record"), "a configured step is not repeated");
});
