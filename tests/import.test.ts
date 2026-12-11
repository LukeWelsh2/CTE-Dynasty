// League import (CBS bundle → new league): bundle parser, name normalization, player matcher grades, FLEX
// resolution, the standings check, the pick ledger, waiver order, trade-history dates, blockers and the CBS roster
// CSV parser. Synthetic fixtures only: made-up teams, managers and players.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUNDLE_LIMITS, bundleFingerprint, closedBundleStub, parseBundle, stripTradeBoilerplate, type LeagueBundle } from "@/lib/import/bundle";
import { aliasKey, normalizeName, normalizeNflTeam, teamAbbrev } from "@/lib/import/names";
import { buildPlayerIndex, matchPlayer, type MatchablePlayer } from "@/lib/import/match";
import {
  buildImportPlan,
  defaultResolutions,
  defaultWaiverOrder,
  importBlockers,
  importSettings,
  planPicks,
  planTradeHistory,
  resolveLineup,
  resolveRows,
  rosterSummaries,
  SKIP,
  standingsCheck,
} from "@/lib/import/plan";
import { csvRows, parsePlayerCell, parseRosterCsv, teamForTitle } from "@/lib/import/csv";
import { expandSlots } from "@/lib/settings/schema";

// ───────── fixtures ─────────

const KEYS = ["Quinn", "Rory", "Sage", "Toby"];

type Row = LeagueBundle["rosters"][string][number];
const row = (cbsName: string, pos: string, nflTeam: string, section: Row["section"], slot: string | null, salary = 5, contractYears: number | null = 2, extended = false): Row => ({
  cbsName,
  pos,
  nflTeam,
  section,
  slot,
  salary,
  contractYears,
  extended,
});

/** A 4-team bundle (2 conferences × 1 division each), 3 final weeks + 1 upcoming, picks for 2027-2029. */
function bundle4(): LeagueBundle {
  const raw = {
    format: "cte-league-bundle",
    version: 1,
    source: "synthetic test fixture",
    league: {
      name: "Test Gridiron League",
      season: 2026,
      currentWeek: 4,
      teamCount: 4,
      conferences: [
        { id: "east", name: "East", divisionIds: ["e1"] },
        { id: "west", name: "West", divisionIds: ["w1"] },
      ],
      divisions: [
        { id: "e1", name: "East One", conference: "east" },
        { id: "w1", name: "West One", conference: "west" },
      ],
      commissioners: ["Quinn", "Sage"],
      primaryCommissioner: "Quinn",
    },
    teams: [
      { key: "Quinn", ownerFirstName: "Quinn", teamName: "Quokka Express", division: "e1", conference: "east", cbsStandings: { w: 2, l: 1, t: 0, pf: 300.4, pa: 280.1 } },
      { key: "Rory", ownerFirstName: "Rory", teamName: "Rocket Llamas", division: "e1", conference: "east", cbsStandings: { w: 1, l: 1, t: 1, pf: 270.0, pa: 290.0 } },
      { key: "Sage", ownerFirstName: "Sage", teamName: "Sage Advice", division: "w1", conference: "west", cbsStandings: { w: 1, l: 2, t: 0, pf: 250.0, pa: 260.0 } },
      { key: "Toby", ownerFirstName: "Toby", teamName: "Toby Or Not", division: "w1", conference: "west", cbsStandings: { w: 1, l: 1, t: 1, pf: 280.0, pa: 270.0 } },
    ],
    rosters: {
      Quinn: [
        row("Zed Alpha", "QB", "KC", "ACTIVE", "QB", 30, 3),
        row("Kenny Fakeman", "RB", "DET", "ACTIVE", "RB", 20, 2),
        row("Ronnie Runner", "RB", "SF", "ACTIVE", "RB", 10, 1),
        row("Wally Wideout", "WR", "MIA", "ACTIVE", "WR", 15, 2, true),
        row("Will Wing", "WR", "BUF", "ACTIVE", "WR", 8, 3),
        row("Ted Tightend", "TE", "BAL", "ACTIVE", "TE", 6, 2),
        row("Andres Kickerly", "K", "NE", "ACTIVE", "K", 1, 3),
        row("Chiefs", "DST", "KC", "ACTIVE", "DST", 1, 1),
        row("Joe Testo III", "QB", "PHI", "BENCH", "BENCH", 4, 3),
        row("Hurt Guy", "WR", "SEA", "IR", "IR", 3, 2),
      ],
      Rory: [
        row("Jaguars", "DST", "JAC", "ACTIVE", "DST", 1, 1),
        row("Two Way", "WR", "JAX", "BENCH", "BENCH", 2, 3),
        row("Moved Player", "WR", "LAR", "BENCH", "BENCH", 2, 2),
        row("Sam Same", "RB", "NYJ", "BENCH", "BENCH", 1, 1),
      ],
      Sage: [],
      Toby: [],
    },
    schedule: [
      // score = [away, home]
      { week: 1, from: "9/9/26", to: "9/14/26", playoff: false, games: [{ away: "Quinn", home: "Rory", score: [100.2, 90.0] }, { away: "Sage", home: "Toby", score: [80.0, 95.0] }] },
      { week: 2, from: "9/15/26", to: "9/21/26", playoff: false, games: [{ away: "Rory", home: "Sage", score: [90.0, 90.0] }, { away: "Toby", home: "Quinn", score: [85.0, 110.1] }] },
      { week: 3, from: "9/22/26", to: "9/28/26", playoff: false, games: [{ away: "Quinn", home: "Sage", score: [90.1, 80.0] }, { away: "Rory", home: "Toby", score: [90.0, 100.0] }] },
      { week: 4, from: "9/29/26", to: "10/5/26", playoff: false, games: [{ away: "Sage", home: "Quinn" }, { away: "Toby", home: "Rory" }] },
      { week: 5, from: "10/6/26", to: "10/12/26", playoff: true, games: [] },
    ],
    picks: [
      { season: 2027, round: 1, originalTeam: "Rory", owner: "Quinn", status: "confirmed", note: "commissioner message" },
      { season: 2027, round: 2, originalTeam: "Sage", owner: "Toby", status: "conditional", note: "Toby gets the better of two seconds" },
      { season: 2028, round: 2, originalTeam: "Toby", owner: "Rory", status: "from-trade-log", note: "10/1 trade (assumed Toby's own)" },
    ],
    picksUnresolved: ["A note the file couldn't settle."],
    tradeHistory: [
      { section: "2025 In-Season", text: "12/30 - Quinn trades Zed Alpha to Rory for a 2026 1st" },
      { section: "2025 In-Season", text: "1/2 - Robert trades Ted Tightend to Toby for Will Wing" },
      { section: "2026 Pre-Season", text: "5/4 - Sage trades a 2027 2nd to Toby for Hurt Guy" },
      { section: "2026 In-Season", text: "no date here: Quinn trades nobody to nobody" },
    ],
    fab: { budget: 50, remaining: { Quinn: 27 }, waiverPriority: { Quinn: 2 }, note: "Only one team is known." },
  };
  const p = parseBundle(raw);
  if (!p.ok) throw new Error(p.errors.join("; "));
  return p.bundle;
}

// Robert ↔ Rob is a nickname pair; the trade line above uses it for the made-up manager "Rob" below
function bundleWithRob(): LeagueBundle {
  const b = bundle4();
  b.teams[3] = { ...b.teams[3]!, ownerFirstName: "Rob" };
  return b;
}

const P = (id: string, fullName: string, position: string, team: string | null, extra: Partial<MatchablePlayer> = {}): MatchablePlayer => ({ id, fullName, position, team, active: true, fantasyPositions: [position], ...extra });
const PLAYERS: MatchablePlayer[] = [
  P("1", "Zed Alpha", "QB", "KC"),
  P("2", "Kenneth Fakeman", "RB", "DET"),
  P("3", "Ronnie Runner", "RB", "SF"),
  P("4", "Wally Wideout", "WR", "MIA"),
  P("5", "Will Wing", "WR", "BUF"),
  P("6", "Ted Tightend", "TE", "BAL"),
  P("7", "Andy Kickerly", "K", "NE"),
  P("8", "Joe Testo", "QB", "PHI"),
  P("9", "Hurt Guy", "WR", "SEA"),
  P("10", "Two Way", "DB", "JAX", { fantasyPositions: ["DB"] }),
  P("11", "Moved Player", "WR", null),
  P("12", "Sam Same", "RB", "DAL"),
  P("13", "Sam Same", "RB", "CHI"),
  P("14", "Zed Alpha", "QB", null, { active: false }),
  P("KC", "Kansas City Chiefs", "DEF", "KC"),
  P("JAX", "Jacksonville Jaguars", "DEF", "JAX"),
];
const IDX = buildPlayerIndex(PLAYERS);

// ───────── bundle ─────────

test("parseBundle: a valid bundle parses with no problems; sections and statuses normalize", () => {
  const p = parseBundle(JSON.stringify({ ...bundle4(), rosters: { Quinn: [{ ...row("X Y", "WR", "KC", "BENCH", null), section: "Reserves" }] } }));
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.deepEqual(p.problems, []);
    assert.equal(p.bundle.rosters.Quinn![0]!.section, "BENCH");
  }
  const b = bundle4();
  assert.equal(b.teams.length, 4);
  assert.equal(b.schedule[0]!.games[0]!.score![0], 100.2);
});

test("trade notes lose the old site's trailing page footer; the note itself is kept", () => {
  assert.equal(stripTradeBoilerplate("Team A trades X to Team B for a 2027 2nd. Refer to the Terms of Use for more information"), "Team A trades X to Team B for a 2027 2nd.");
  assert.equal(stripTradeBoilerplate("Swap of picks.  Refer to the Terms of Use for more information.  © 2026 Example Media. All rights reserved."), "Swap of picks.");
  assert.equal(stripTradeBoilerplate("Refer to the terms of use for more information"), "");
  assert.equal(stripTradeBoilerplate("Nothing to strip here"), "Nothing to strip here");
  const raw = JSON.parse(JSON.stringify(bundle4())) as { tradeHistory: { section: string; text: string }[] };
  raw.tradeHistory[0]!.text += " Refer to the Terms of Use for more information";
  raw.tradeHistory.push({ section: "x", text: "Refer to the Terms of Use for more information" });
  const p = parseBundle(JSON.stringify(raw));
  assert.ok(p.ok);
  if (p.ok) {
    assert.ok(p.bundle.tradeHistory.every((t) => !/terms of use/i.test(t.text)));
    assert.equal(p.bundle.tradeHistory.length, bundle4().tradeHistory.length, "a note that was only the footer is dropped");
  }
});

test("parseBundle: wrong format, bad JSON and cross-reference problems are reported", () => {
  assert.equal(parseBundle("{nope").ok, false);
  const wrong = parseBundle({ ...bundle4(), format: "something-else" });
  assert.equal(wrong.ok, false);
  const b = bundle4();
  b.schedule[0]!.games[0]!.home = "Nobody";
  b.picks.push({ ...b.picks[0]! });
  const p = parseBundle(b);
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.ok(p.problems.some((x) => x.includes("unknown team")));
    assert.ok(p.problems.some((x) => x.includes("listed twice")));
  }
});

test("bundleFingerprint is stable and content-sensitive", () => {
  const a = bundle4();
  assert.equal(bundleFingerprint(a), bundleFingerprint(bundle4()));
  a.league.name = "Other";
  assert.notEqual(bundleFingerprint(a), bundleFingerprint(bundle4()));
});

// ───────── names + matcher ─────────

test("names: accents, punctuation and suffixes are ignored; nicknames share a key; team codes map", () => {
  assert.equal(normalizeName("Zéd O'Alpha-Smith Jr."), normalizeName("zed oalpha smith"));
  assert.equal(normalizeName("Joe Testo III"), normalizeName("Joe Testo"));
  assert.equal(normalizeName("A.J. Brown II"), "ajbrown");
  assert.equal(aliasKey("Kenny Fakeman"), aliasKey("Kenneth Fakeman"));
  assert.equal(aliasKey("Chig Okafor"), aliasKey("Chigoziem Okafor"));
  assert.equal(aliasKey("Mitch Sample"), aliasKey("Mitchell Sample"));
  assert.equal(normalizeNflTeam("JAC"), "JAX");
  assert.equal(normalizeNflTeam("WSH"), "WAS");
  assert.equal(normalizeNflTeam("FA"), null);
  const taken = new Set<string>();
  assert.equal(teamAbbrev("Quokka Express", taken), "QE");
  assert.notEqual(teamAbbrev("Quokka Express", taken), "QE");
});

test("matcher: Sure for exact / nickname / suffix / team defense, Probably for close matches, Needs you otherwise", () => {
  const m = (name: string, pos: string, team: string) => matchPlayer({ name, pos, nflTeam: team }, IDX);
  assert.deepEqual([m("Zed Alpha", "QB", "KC").grade, m("Zed Alpha", "QB", "KC").playerId], ["SURE", "1"]);
  assert.deepEqual([m("Kenny Fakeman", "RB", "DET").grade, m("Kenny Fakeman", "RB", "DET").playerId], ["SURE", "2"]);
  assert.deepEqual([m("Joe Testo III", "QB", "PHI").grade, m("Joe Testo III", "QB", "PHI").playerId], ["SURE", "8"]);
  assert.deepEqual([m("Chiefs", "DST", "KC").grade, m("Chiefs", "DST", "KC").playerId], ["SURE", "KC"]);
  assert.deepEqual([m("Jaguars", "DST", "JAC").grade, m("Jaguars", "DST", "JAC").playerId], ["SURE", "JAX"]);
  // last name + position + team
  const k = m("Andres Kickerly", "K", "NE");
  assert.deepEqual([k.grade, k.playerId], ["PROBABLY", "7"]);
  // team changed since the export
  const mv = m("Moved Player", "WR", "LAR");
  assert.deepEqual([mv.grade, mv.playerId], ["PROBABLY", "11"]);
  // two-way player: listed WR, we list DB; unique name + team
  const tw = m("Two Way", "WR", "JAX");
  assert.deepEqual([tw.grade, tw.playerId], ["PROBABLY", "10"]);
  // two namesakes on other teams: a person decides, with both as candidates
  const amb = m("Sam Same", "RB", "NYJ");
  assert.equal(amb.grade, "NEEDS_YOU");
  assert.equal(amb.playerId, null);
  assert.deepEqual(amb.candidates.map((c) => c.id).sort(), ["12", "13"]);
  // nobody by that name
  assert.equal(m("Nobody Atall", "WR", "KC").grade, "NEEDS_YOU");
});

// ───────── lineups (FLEX) ─────────

test("resolveLineup: the extra RB / WR / TE among the starters goes to FLEX; extras bench; gaps are reported", () => {
  const s = importSettings(bundle4());
  const slots = expandSlots(s);
  assert.deepEqual(slots.map((x) => x.key), ["QB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"]);
  const two = (pos: string, n: number, pre: string) => Array.from({ length: n }, (_, i) => ({ id: `${pre}${i}`, pos }));
  // 3 WR
  const wr3 = resolveLineup([{ id: "q", pos: "QB" }, ...two("RB", 1, "r"), ...two("WR", 3, "w"), { id: "t", pos: "TE" }, { id: "k", pos: "K" }, { id: "d", pos: "DST" }], s);
  assert.equal(wr3.assignments.find((a) => a.slot === "FLEX")?.rowId, "w2");
  assert.deepEqual(wr3.benched, []);
  assert.deepEqual(wr3.empty, []);
  // 2 RB → the second RB is FLEX
  const rb2 = resolveLineup([{ id: "q", pos: "QB" }, ...two("RB", 2, "r"), ...two("WR", 2, "w"), { id: "t", pos: "TE" }, { id: "k", pos: "K" }, { id: "d", pos: "DST" }], s);
  assert.equal(rb2.assignments.find((a) => a.slot === "FLEX")?.rowId, "r1");
  // 2 TE → the second TE is FLEX
  const te2 = resolveLineup([{ id: "q", pos: "QB" }, ...two("RB", 1, "r"), ...two("WR", 2, "w"), ...two("TE", 2, "t"), { id: "k", pos: "K" }, { id: "d", pos: "DST" }], s);
  assert.equal(te2.assignments.find((a) => a.slot === "FLEX")?.rowId, "t1");
  // too many and too few
  const odd = resolveLineup([{ id: "q1", pos: "QB" }, { id: "q2", pos: "QB" }, ...two("WR", 4, "w")], s);
  assert.deepEqual(odd.benched.sort(), ["q2", "w3"]);
  assert.deepEqual(odd.empty.map((e) => e.slot).sort(), ["DEF", "K", "RB", "TE"]);
});

// ───────── standings ─────────

test("standingsCheck: W-L-T and PF / PA from the final scores against the file (ties count, playoffs skipped)", () => {
  const rows = standingsCheck(bundle4());
  const q = rows.find((r) => r.key === "Quinn")!;
  assert.deepEqual(q.computed, { w: 3, l: 0, t: 0, pf: 300.4, pa: 255 });
  assert.equal(q.recordOk, false); // the file says 2-1
  const r = rows.find((x) => x.key === "Rory")!;
  assert.deepEqual([r.computed.w, r.computed.l, r.computed.t], [0, 2, 1]);
  const t = rows.find((x) => x.key === "Toby")!;
  assert.deepEqual([t.computed.w, t.computed.l, t.computed.t], [2, 1, 0]);
  // within 0.6 points is a match
  const b = bundle4();
  b.teams[0]!.cbsStandings = { w: 3, l: 0, t: 0, pf: 300.9, pa: 254.5, pct: null, gb: null, streak: null, div: null };
  const ok = standingsCheck(b).find((x) => x.key === "Quinn")!;
  assert.equal(ok.recordOk && ok.pointsOk, true);
  b.teams[0]!.cbsStandings = { ...b.teams[0]!.cbsStandings!, pf: 301.1 };
  assert.equal(standingsCheck(b).find((x) => x.key === "Quinn")!.pointsOk, false);
});

// ───────── picks, waivers, trades ─────────

test("planPicks: every team × season × round; the file's owners, conditions and review flags", () => {
  const b = bundle4();
  const picks = planPicks(b, importSettings(b));
  assert.equal(picks.length, 4 * 3 * 2);
  assert.deepEqual([...new Set(picks.map((p) => p.season))], [2027, 2028, 2029]);
  const moved = picks.find((p) => p.season === 2027 && p.round === 1 && p.originalTeam === "Rory")!;
  assert.deepEqual([moved.owner, moved.needsReview, moved.missing], ["Quinn", false, false]);
  const cond = picks.find((p) => p.season === 2027 && p.round === 2 && p.originalTeam === "Sage")!;
  assert.deepEqual([cond.owner, cond.conditional, cond.needsReview], ["Toby", true, true]);
  const log = picks.find((p) => p.season === 2028 && p.round === 2 && p.originalTeam === "Toby")!;
  assert.deepEqual([log.owner, log.conditional, log.needsReview], ["Rory", false, true]);
  const own = picks.find((p) => p.season === 2029 && p.round === 1 && p.originalTeam === "Sage")!;
  assert.deepEqual([own.owner, own.missing, own.status], ["Sage", true, "own"]);
});

test("defaultWaiverOrder: known values stay, the rest follow reverse standings into the free numbers", () => {
  const rows = standingsCheck(bundle4());
  const order = defaultWaiverOrder(rows, { Quinn: 2 });
  assert.equal(order.Quinn, 2);
  // worst record first, then fewer points: Sage 0-2-1 (250 PF) → 1, Rory 0-2-1 (270 PF) → 3 (2 is taken), Toby 2-1 → 4
  assert.deepEqual([order.Sage, order.Rory, order.Toby], [1, 3, 4]);
  assert.deepEqual(Object.values(order).sort(), [1, 2, 3, 4]);
  // invalid known values are ignored
  assert.deepEqual(Object.values(defaultWaiverOrder(rows, { Quinn: 9 })).sort(), [1, 2, 3, 4]);
});

test("planTradeHistory: dates by section (January rolls into the next year), owners by key or nickname", () => {
  const h = planTradeHistory(bundleWithRob());
  assert.equal(h.length, 4);
  assert.equal(h[0]!.date!.slice(0, 10), "2025-12-30");
  assert.deepEqual([h[0]!.fromKey, h[0]!.toKey, h[0]!.season], ["Quinn", "Rory", 2025]);
  assert.equal(h[1]!.date!.slice(0, 10), "2026-01-02");
  assert.deepEqual([h[1]!.fromKey, h[1]!.toKey], ["Toby", "Toby"]); // "Robert" → the manager listed as Rob
  assert.equal(h[2]!.date!.slice(0, 10), "2026-05-04");
  assert.equal(h[3]!.date, null);
});

// ───────── plan, resolutions, blockers ─────────

test("buildImportPlan + blockers: needs-you rows block until resolved; duplicates, team choice and waivers are checked", () => {
  const b = bundle4();
  const plan = buildImportPlan(b, IDX);
  assert.deepEqual(plan.matchCounts, { sure: 8, probably: 3, needsYou: 1, dst: 2 });
  assert.equal(plan.myTeamDefault, "Quinn");
  assert.equal(plan.teams.find((t) => t.key === "Sage")!.commissioner, true);
  assert.equal(plan.teams.find((t) => t.key === "Rory")!.conferenceName, "East");
  const res = defaultResolutions(plan);
  assert.equal(res.fab.Quinn, 27);
  assert.equal(res.fab.Rory, null);
  res.acceptStandings = true;
  let rows = resolveRows(plan, res);
  let blockers = importBlockers(plan, res, rows);
  assert.ok(blockers.some((x) => x.includes("needs you")));
  const sam = plan.rows.find((r) => r.cbsName === "Sam Same")!;
  res.players[sam.id] = "12";
  rows = resolveRows(plan, res);
  assert.deepEqual(importBlockers(plan, res, rows), []);
  // the same player twice
  const moved = plan.rows.find((r) => r.cbsName === "Moved Player")!;
  res.players[moved.id] = "12";
  assert.ok(importBlockers(plan, res, resolveRows(plan, res)).some((x) => x.includes("same player")));
  res.players[moved.id] = SKIP;
  rows = resolveRows(plan, res);
  assert.deepEqual(importBlockers(plan, res, rows), []);
  // roster summary: counts, salaries and the FLEX-resolved lineup
  const q = rosterSummaries(plan, rows).find((s) => s.key === "Quinn")!;
  assert.deepEqual(q.counts, { active: 8, bench: 1, ir: 1, total: 10 });
  assert.equal(q.importSalary, 98);
  assert.equal(q.lineup.assignments.length, 8);
  assert.equal(q.lineup.assignments.find((a) => a.slot === "FLEX")?.rowId, "Quinn#2");
  const r = rosterSummaries(plan, rows).find((s) => s.key === "Rory")!;
  assert.equal(r.skipped, 1);
  // other blockers
  assert.ok(importBlockers(plan, { ...res, myTeamKey: null }, rows).some((x) => x.includes("Choose which team")));
  assert.ok(importBlockers(plan, { ...res, waiver: { ...res.waiver, Rory: res.waiver.Quinn! } }, rows).some((x) => x.includes("same waiver")));
  assert.ok(importBlockers(plan, { ...res, acceptStandings: false }, rows).some((x) => x.includes("standings")));
});

test("importSettings: the CTE preset with the file's teams, divisions, conferences and FAB budget (16 and 4 teams)", () => {
  const b16 = bundle4();
  const divs = ["n1", "n2", "s1", "s2"];
  b16.league.divisions = divs.map((id) => ({ id, name: id.toUpperCase(), conference: id.startsWith("n") ? "n" : "s" }));
  b16.league.conferences = [
    { id: "n", name: "North", divisionIds: ["n1", "n2"] },
    { id: "s", name: "South", divisionIds: ["s1", "s2"] },
  ];
  b16.teams = Array.from({ length: 16 }, (_, i) => ({ key: `T${i}`, ownerFirstName: `Owner${i}`, teamName: `Team ${i}`, division: divs[i % 4]!, conference: null, cbsStandings: null }));
  b16.league.teamCount = 16;
  b16.league.commissioners = ["T0", "T1"];
  b16.league.primaryCommissioner = "T0";
  const s16 = importSettings(b16);
  assert.equal(s16.general.teamCount, 16);
  assert.equal(s16.general.conferences.length, 2);
  assert.equal(s16.playoffs.teams, 8);
  assert.equal(s16.playoffs.seeding, "CONFERENCE");
  assert.equal(s16.waivers.faabBudget, 50);
  assert.equal(s16.commissioner.coCommissionerFullPowers, true);
  const s4 = importSettings(bundle4());
  assert.equal(s4.general.teamCount, 4);
  assert.equal(s4.playoffs.teams, 4);
  // the CBS scoring rules come with the preset: 0+ yards, special-teams recoveries, missed FGs by exact distance
  assert.deepEqual(s4.scoring.countFromZero, ["pass_yd", "rush_yd", "rec_yd"]);
  assert.equal(s4.scoring.rules.def_st_fum_rec, 2);
  assert.deepEqual(s4.scoring.missedFieldGoalsByDistance.map((r) => `${r.min}-${r.max}:${r.points}`), ["0-19:-3", "20-29:-2", "30-45:-1"]);
  // no conferences: seeding falls back to record
  const flat = bundle4();
  flat.league.conferences = [];
  assert.equal(importSettings(flat).playoffs.seeding, "RECORD");
});

// ───────── CBS roster CSV ─────────

const CSV = [
  "Quinn- Quokka Express Players",
  ",,Schedule,,,Odds,Rank,,Trends,,Contracts,,,Fantasy Points,,,",
  "Pos,Players,Opp,Game Time,Bye,O/U,PosRnk,Ovp,Rost,Start,Salary,Contract,Extended,Prd. 3,Avg,Proj,",
  'QB,Zed Alpha QB | KC ,@LAR,"Thu  8:15pm ET",5,43.5,6,7,99%,68%,30,3,,8.90,21.67,18.75',
  'WR,Wally Wideout WR | MIA ,@NYJ,"Sun  1:00pm ET",5,43.5,6,7,99%,68%,15,2,Y,8.90,21.67,18.75',
  'DST,Jaguars DST | JAC ,BYE,,13,,---,,50%,35%,1,1,,14.00,4.75,0.00',
  "Reserves",
  'RB,Sam Same RB | NYJ ,BYE,,13,,---,,93%,30%,1,1,,7.40,8.87,0.00',
  "Injured",
  'WR,Hurt Guy WR | SEA ,BYE,,13,,---,,59%,2%,3,2,,0.00,7.10,0.00',
  "Active: 3 Total Salary: 50",
  "Rory - Rocket Llamas  Players",
  "Pos,Players,Opp,Game Time,Bye,O/U,PosRnk,Ovp,Rost,Start,Salary,Contract,Extended,Prd. 3,Avg,Proj,",
  'K,"Andres Kickerly K | NE ",@BUF,"Sun  4:25pm ET",7,43,5,17,96%,85%,2,3,,11.00,12.03,8.30',
].join("\r\n");

test("parseRosterCsv: team titles, sections, quoted cells, JAC → JAX, extended, salary totals", () => {
  assert.deepEqual(csvRows('a,"b,c",d\r\n"x ""y""",z'), [["a", "b,c", "d"], ['x "y"', "z"]]);
  const b = bundle4();
  assert.equal(teamForTitle("Rory - Rocket Llamas  Players", b.teams), "Rory");
  assert.equal(teamForTitle("Somebody- Quokka Express Players", b.teams), "Quinn");
  const p = parseRosterCsv(CSV, b.teams);
  assert.equal(p.ok, true);
  if (!p.ok) return;
  assert.equal(p.players, 6);
  const q = p.rosters.Quinn!;
  assert.deepEqual(
    q.map((r) => [r.cbsName, r.pos, r.nflTeam, r.section, r.slot, r.salary, r.contractYears, r.extended]),
    [
      ["Zed Alpha", "QB", "KC", "ACTIVE", "QB", 30, 3, false],
      ["Wally Wideout", "WR", "MIA", "ACTIVE", "WR", 15, 2, true],
      ["Jaguars", "DST", "JAX", "ACTIVE", "DST", 1, 1, false],
      ["Sam Same", "RB", "NYJ", "BENCH", "BENCH", 1, 1, false],
      ["Hurt Guy", "WR", "SEA", "IR", "IR", 3, 2, false],
    ],
  );
  assert.equal(p.rosters.Rory!.length, 1);
  assert.equal(p.warnings.length, 0);
  const bad = parseRosterCsv(CSV.replace("Total Salary: 50", "Total Salary: 51"), b.teams);
  assert.equal(bad.ok && bad.warnings.length, 1);
  const unknown = parseRosterCsv("Nobody- Unknown Team Players\nPos,Players\nQB,A B QB | KC ,", b.teams);
  assert.equal(unknown.ok, false);
});

// ───────── untrusted-file limits ─────────

/** The fixture as plain JSON (to break on purpose). */
const rawBundle = () => JSON.parse(JSON.stringify(bundle4())) as Record<string, unknown> & { picks: Record<string, unknown>[]; teams: unknown[]; tradeHistory: unknown[] };

test("bundle limits: far-future pick seasons, huge rounds, too many teams and long text are refused", () => {
  const far = rawBundle();
  far.picks.push({ season: 1_000_000, round: 1, originalTeam: "Quinn", owner: "Quinn", status: "own", note: "" });
  const a = parseBundle(far);
  assert.equal(a.ok, false);
  const past = rawBundle();
  past.picks.push({ season: 2025, round: 1, originalTeam: "Quinn", owner: "Quinn", status: "own", note: "" });
  assert.equal(parseBundle(past).ok, false);
  const ahead = rawBundle();
  ahead.picks.push({ season: 2026 + BUNDLE_LIMITS.pickSeasonsAhead, round: 1, originalTeam: "Quinn", owner: "Quinn", status: "own", note: "" });
  assert.equal(parseBundle(ahead).ok, true, "the last allowed season parses");
  const rounds = rawBundle();
  rounds.picks.push({ season: 2027, round: BUNDLE_LIMITS.rounds + 1, originalTeam: "Quinn", owner: "Quinn", status: "own", note: "" });
  assert.equal(parseBundle(rounds).ok, false);
  const teams = rawBundle();
  teams.teams = Array.from({ length: BUNDLE_LIMITS.teams + 1 }, (_, i) => ({ key: `K${i}`, ownerFirstName: `Owner${i}`, teamName: `Team ${i}` }));
  assert.equal(parseBundle(teams).ok, false);
  const long = rawBundle();
  long.tradeHistory.push({ section: "x", text: "y".repeat(BUNDLE_LIMITS.longText + 1) });
  assert.equal(parseBundle(long).ok, false);
  const name = rawBundle();
  (name.teams[0] as Record<string, unknown>).teamName = "n".repeat(BUNDLE_LIMITS.text + 1);
  assert.equal(parseBundle(name).ok, false);
});

test("planPicks stays bounded: seasons × rounds × teams, whatever the settings", () => {
  const b = bundle4();
  const settings = { trades: { futurePickYears: 500 }, draft: { rookie: { rounds: 500 } } } as unknown as Parameters<typeof planPicks>[1];
  const picks = planPicks(b, settings);
  assert.equal(picks.length, (BUNDLE_LIMITS.pickSeasonsAhead + 1) * BUNDLE_LIMITS.rounds * b.teams.length);
});

test("parsePlayerCell: linear on huge cells (long cells are skipped), normal cells parse", () => {
  assert.deepEqual(parsePlayerCell("Zed Alpha QB | KC "), { name: "Zed Alpha", pos: "QB", team: "KC" });
  assert.deepEqual(parsePlayerCell(" Chiefs DST | "), { name: "Chiefs", pos: "DST", team: null });
  assert.equal(parsePlayerCell("Schedule"), null);
  const t0 = Date.now();
  assert.equal(parsePlayerCell("a" + " ".repeat(3_000_000) + "QB"), null);
  assert.equal(parsePlayerCell("x ".repeat(1_500_000) + "QB | KC"), null);
  assert.ok(Date.now() - t0 < 200, `took ${Date.now() - t0} ms`);
  const csv = `Quinn- Quokka Express Players\r\nPos,Players\r\nQB,"${"q ".repeat(500_000)}QB | KC",\r\nQB,Zed Alpha QB | KC ,`;
  const t1 = Date.now();
  const p = parseRosterCsv(csv, bundle4().teams);
  assert.ok(Date.now() - t1 < 1000, `CSV took ${Date.now() - t1} ms`);
  assert.equal(p.ok && p.players, 1);
});

test("teamForTitle / parseRosterCsv: linear on a huge whitespace title label (1 MB)", () => {
  const teams = bundle4().teams;
  const t0 = Date.now();
  assert.equal(teamForTitle("a" + " ".repeat(1_000_000) + "x", teams), null);
  assert.equal(teamForTitle(" ".repeat(1_000_000) + "Players", teams), null);
  const p = parseRosterCsv(`"a${" ".repeat(1_000_000)}x"\nPos,Players\nQB,Zed Alpha QB | KC ,`, teams);
  assert.ok(Date.now() - t0 < 300, `took ${Date.now() - t0} ms`);
  assert.equal(p.ok, false);
  assert.match(!p.ok ? p.error : "", /doesn't know/);
  // the suffix is still cut on normal titles, in any case
  assert.equal(teamForTitle("Quinn- Quokka Express PLAYERS ", teams), "Quinn");
});

test("closedBundleStub keeps the league name, season and counts, and drops names, rosters, trades and notes", () => {
  const b = bundle4();
  const stub = closedBundleStub(b);
  assert.deepEqual(stub.league, { name: "Test Gridiron League", season: 2026 });
  assert.deepEqual(stub.removed, { teams: 4, rosterRows: 14, weeks: 5, picks: 3, tradeHistory: 4 });
  const text = JSON.stringify(stub);
  for (const gone of ["Quokka", "Quinn", "Zed Alpha", "trades", "commissioner message"]) assert.equal(text.includes(gone), false, gone);
  assert.deepEqual(closedBundleStub(null).removed, { teams: 0, rosterRows: 0, weeks: 0, picks: 0, tradeHistory: 0 });
});

test("review choices: a cleared waiver number is a blocker with the allowed range, not a crash", () => {
  const b = bundle4();
  const plan = buildImportPlan(b, IDX);
  const res = defaultResolutions(plan);
  delete res.waiver.Rory;
  const out = importBlockers(plan, res, resolveRows(plan, res));
  assert.ok(out.some((x) => /Waiver priority must be a number from 1 to 4/.test(x)));
  res.waiver.Rory = 0;
  assert.ok(importBlockers(plan, res, resolveRows(plan, res)).some((x) => /from 1 to 4/.test(x)));
});
