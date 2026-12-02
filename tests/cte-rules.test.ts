// CBS-style league rules: conferences, same-division division record, conference playoffs (bracket + odds),
// rookie-pick consolation brackets, payouts, the soft in-season cap, imported-result locks, the field goal yardage
// cap and the "CTE (CBS rules)" settings preset. Synthetic fixtures only (made-up teams).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Matchup, Team } from "@prisma/client";
import { DEFAULT_SETTINGS, deepMerge, resolveSettings, type LeagueSettings } from "@/lib/settings/schema";
import { conferenceIssues, conferenceOf, conferencePlayoffs, divisionsByConference, hasConferences } from "@/lib/conferences";
import { playoffSeeds, rankTeams, standingsFromMatchups, type StandingRow, type TieTable } from "@/lib/standings";
import { leagueSeeds } from "@/lib/playoffs/seeding";
import { bracketPlan, conferenceHalves, interleaveConferenceSeeds, roundPairings, SLOT_BASE, playoffSchedule } from "@/lib/playoffs/structure";
import { bracketGames, buildBracketSeeds, rookiePickSides, sideFinishOrder, sideRoundLabel, sideTitle, winnersGameLabel, SIDE_THIRD_SLOT, type StoredBracket } from "@/lib/playoffs/bracket";
import { rankAndSeed, simulatePlayoffOdds, type SimInput } from "@/lib/sim/core";
import { headToHead, simDataFrom, toSimTeams } from "@/lib/sim/inputs";
import { clinchFor } from "@/lib/sim/playoff-odds";
import { composeBracketRookieOrder, type OrderTeamInput } from "@/lib/draft/logic";
import { payoutStatuses, prizePot } from "@/lib/payouts";
import { conferenceTables, readConferences } from "@/lib/playoffs/breakdown";
import { capEnforcement } from "@/lib/roster-rules";
import { rulesSummary } from "@/lib/trades/assets";
import { calcPoints, fieldGoalExcessYards } from "@/lib/scoring/engine";
import { firstWeekAfterLocked, importSourceLabel, isLockedMatchup, lockedRangeMessage, lockedWeekMessage } from "@/lib/matchup-lock";
import { upcomingDeadlines } from "@/lib/commissioner/deadlines";
import { CTE_CBS_RULES, CTE_CBS_SETTINGS, ctePresetSettings } from "@/lib/settings/presets/cte-cbs";
import { crossFieldIssues, parseScoring, parseSection, scoringIssues } from "@/lib/commissioner/settings-validate";
import { SECTIONS } from "@/lib/commissioner/settings-meta";
import { playoffProse, standingsTiebreakProse } from "@/lib/commissioner/rulebook";

// ───────── fixtures: 16 teams, 2 conferences × 2 divisions ─────────

const DIVS = ["a1", "a2", "b1", "b2"];
const CONF_SETTINGS = (extra: Record<string, unknown> = {}): LeagueSettings =>
  resolveSettings(
    deepMerge(
      {
        general: {
          teamCount: 16,
          divisions: DIVS.map((id) => ({ id, name: `Div ${id.toUpperCase()}` })),
          conferences: [
            { id: "ca", name: "Alpha", divisionIds: ["a1", "a2"] },
            { id: "cb", name: "Bravo", divisionIds: ["b1", "b2"] },
          ],
        },
        standings: { tiebreakers: ["H2H", "DIVISION_RECORD", "POINTS_FOR"], divisionTiebreakers: ["H2H", "DIVISION_RECORD", "POINTS_FOR"], divisionRecordSameDivisionOnly: true, divisionWinnersTopSeeds: true },
        playoffs: { teams: 8, byes: 0, seeding: "CONFERENCE", divisionWinnersQualify: true, reseed: false, placementGames: ["FIFTH", "SEVENTH"], rookiePickBrackets: true },
      },
      extra,
    ),
  );

const tid = (i: number) => `t${String(i).padStart(2, "0")}`;

function makeTeams(): Team[] {
  return Array.from({ length: 16 }, (_, k) => {
    const i = k + 1;
    return {
      id: tid(i),
      leagueId: "L",
      ownerId: null,
      name: `Team ${i}`,
      abbrev: `T${i}`,
      logoUrl: null,
      primaryColor: "#000",
      secondaryColor: "#fff",
      division: DIVS[Math.floor(k / 4)]!,
      motto: null,
      waiverPriority: k,
      faabBalance: 0,
      faabUnknown: false,
      placeholderManager: null,
      createdAt: new Date(2026, 0, 1, 0, k),
      updatedAt: new Date(),
    };
  });
}

/** Alpha teams (t01-t08) have power = index, Bravo (t09-t16) 100 + index: the stronger team always wins. */
const power = (id: string) => {
  const i = Number(id.slice(1));
  return i <= 8 ? i : 100 + i;
};

function makeMatchups(teams: Team[], weeks: number, finalWeeks = weeks): Matchup[] {
  const arr = teams.map((t) => t.id);
  const out: Matchup[] = [];
  for (let w = 1; w <= weeks; w++) {
    for (let i = 0; i < arr.length / 2; i++) {
      const h = arr[i]!;
      const a = arr[arr.length - 1 - i]!;
      const final = w <= finalWeeks;
      const hs = final ? 80 + power(h) / 2 : 0;
      const as = final ? 80 + power(a) / 2 : 0;
      out.push({
        id: `m${w}-${h}`, leagueId: "L", season: 2026, week: w, homeTeamId: h, awayTeamId: a, homeScore: hs, awayScore: as, homeProjected: 0, awayProjected: 0,
        homeWinProb: 0.5, status: final ? "FINAL" : "UPCOMING", winnerTeamId: final ? (hs > as ? h : a) : null, isPlayoff: false, isConsolation: false, isChampionship: false,
        bracketRound: null, bracketSlot: null, homeSeed: null, awaySeed: null, label: null, locked: false, source: null, updatedAt: new Date(),
      });
    }
    arr.splice(1, 0, arr.pop()!);
  }
  return out;
}

/** One final regular-season game (home team listed first). */
const game = (week: number, h: string, a: string, hs: number, as: number): Matchup => ({
  id: `g${week}-${h}-${a}`, leagueId: "L", season: 2026, week, homeTeamId: h, awayTeamId: a, homeScore: hs, awayScore: as, homeProjected: 0, awayProjected: 0,
  homeWinProb: 0.5, status: "FINAL", winnerTeamId: hs > as ? h : as > hs ? a : null, isPlayoff: false, isConsolation: false, isChampionship: false,
  bracketRound: null, bracketSlot: null, homeSeed: null, awaySeed: null, label: null, locked: false, source: null, updatedAt: new Date(),
});

// ───────── conferences ─────────

test("conferenceOf / divisionsByConference / conferenceIssues", () => {
  const s = CONF_SETTINGS();
  assert.ok(hasConferences(s));
  assert.equal(conferenceOf({ division: "b2" }, s)?.id, "cb");
  assert.equal(conferenceOf({ division: null }, s), null);
  assert.equal(conferenceOf("zz", s), null);
  assert.deepEqual(conferencePlayoffs(s), { conferences: s.general.conferences, perConference: 4 });
  assert.equal(conferencePlayoffs({ ...s, playoffs: { ...s.playoffs, seeding: "RECORD" } }), null);
  assert.deepEqual(
    divisionsByConference(s, ["b1", "a2", "a1", "x9"]).map((g) => [g.conference?.id ?? null, g.divisionIds]),
    [
      ["ca", ["a1", "a2"]],
      ["cb", ["b1"]],
      [null, ["x9"]],
    ],
  );
  assert.deepEqual(conferenceIssues(s), []);
  const bad = deepMerge(s, { general: { conferences: [{ id: "ca", name: "Alpha", divisionIds: ["a1", "b1"] }, { id: "cb", name: "Bravo", divisionIds: ["b1", "gone"] }] } });
  const issues = conferenceIssues(bad).join(" | ");
  assert.match(issues, /in both Alpha and Bravo/);
  assert.match(issues, /no longer exists/);
  assert.match(issues, /Div A2, Div B2 aren't in a conference/);
  // the default league is unchanged: no conferences
  assert.equal(hasConferences(DEFAULT_SETTINGS), false);
  assert.deepEqual(DEFAULT_SETTINGS.general.conferences, []);
});

test("settings: conferences validate in the general section; duplicates and shared divisions are refused", () => {
  const s = CONF_SETTINGS();
  assert.equal(parseSection("general", s.general).ok, true);
  const dup = parseSection("general", { ...s.general, conferences: [{ id: "x", name: "A", divisionIds: ["a1"] }, { id: "y", name: "B", divisionIds: ["a1"] }] });
  assert.equal(dup.ok, false);
  const ids = makeTeams().map((t) => t.id);
  const uneven = deepMerge(s, { general: { conferences: [{ id: "ca", name: "Alpha", divisionIds: ["a1", "a2", "b1"] }, { id: "cb", name: "Bravo", divisionIds: ["b2"] }] } });
  assert.ok(crossFieldIssues("general", uneven, { teamIds: ids }).warnings.some((w) => /different numbers of divisions/.test(w)));
});

// ───────── tiebreakers ─────────

function table(over: Partial<TieTable>): TieTable {
  const n = 3;
  return {
    n,
    ids: ["x", "y", "z"],
    W: [8, 8, 8],
    L: [6, 6, 6],
    T: [0, 0, 0],
    PF: [1000, 1100, 900],
    PA: [0, 0, 0],
    dW: [5, 2, 3],
    dL: [1, 4, 3],
    dT: [0, 0, 0],
    apW: [0, 0, 0],
    coin: [0.1, 0.2, 0.3],
    h2hW: new Int32Array(n * n),
    h2hT: new Int32Array(n * n),
    div: [0, 1, 0],
    ...over,
  };
}

test("division record breaks a tie only within one division when divisionRecordSameDivisionOnly is on", () => {
  const chain = ["H2H", "DIVISION_RECORD", "POINTS_FOR"];
  // x (div 0) and y (div 1): same record, never met; x has the better division record, y more points
  assert.deepEqual(rankTeams(table({ sameDivisionRecordOnly: true }), [0, 1], chain), [1, 0], "different divisions: skip division record → points for");
  assert.deepEqual(rankTeams(table({ sameDivisionRecordOnly: false }), [0, 1], chain), [0, 1], "default (flag off): division record compared anyway");
  // x and z share a division: division record applies
  assert.deepEqual(rankTeams(table({ sameDivisionRecordOnly: true }), [0, 2], chain), [0, 2]);
  assert.deepEqual(rankTeams(table({ sameDivisionRecordOnly: true }), [2, 0], chain), [0, 2]);
});

// ───────── conference playoffs ─────────

test("interleaveConferenceSeeds keeps each conference on one half of the bracket", () => {
  const seeds = interleaveConferenceSeeds([
    ["A1", "A2", "A3", "A4"],
    ["B1", "B2", "B3", "B4"],
  ]);
  assert.deepEqual(seeds, ["A1", "B1", "B2", "A2", "A3", "B3", "B4", "A4"]);
  const plan = bracketPlan(8);
  const qf = roundPairings(plan, 1, false, new Map())!.map((p) => [seeds[p.home! - 1], seeds[p.away! - 1]]);
  assert.deepEqual(qf, [
    ["A1", "A4"],
    ["A2", "A3"],
    ["B1", "B4"],
    ["B2", "B3"],
  ]);
  // semis are the conference finals: winners of games 1+2 meet, 3+4 meet
  const adv = new Map([["1:1", 1], ["1:2", 4], ["1:3", 2], ["1:4", 3]]);
  const sf = roundPairings(plan, 2, false, adv)!.map((p) => [seeds[p.home! - 1], seeds[p.away! - 1]]);
  assert.deepEqual(sf, [
    ["A1", "A2"],
    ["B1", "B2"],
  ]);
  assert.equal(conferenceHalves([4, 4]), true);
  assert.equal(conferenceHalves([3, 3]), false);
  assert.deepEqual(interleaveConferenceSeeds([["A1", "A2", "A3"], ["B1", "B2", "B3"]]), ["A1", "B1", "A2", "B2", "A3", "B3"]);
});

test("conference seeding: 4 per conference (division winners first), interleaved; the simulation seeds the same", () => {
  const settings = CONF_SETTINGS();
  const teams = makeTeams();
  const matchups = makeMatchups(teams, 14);
  const standings = standingsFromMatchups(teams, matchups, settings, { season: 2026 });
  // the league-wide top 8 would be all Bravo teams; conference seeding sends 4 from each
  assert.deepEqual(standings.slice(0, 8).map((r) => r.team.id).sort(), ["t09", "t10", "t11", "t12", "t13", "t14", "t15", "t16"]);
  const seeds = playoffSeeds(standings, settings).map((r) => r.team.id);
  // Bravo's #1 is better overall → global seed 1. Bravo: t16 (div b2 winner), t12 (b1 winner), t15, t14.
  // Alpha: t08 (a2 winner), t04 (a1 winner), t07, t06.
  assert.deepEqual(seeds, ["t16", "t08", "t04", "t12", "t15", "t07", "t06", "t14"]);
  assert.deepEqual(leagueSeeds(standings, settings).map((r) => r.team.id), seeds);
  // conference ranks are set
  assert.equal(standings.find((r) => r.team.id === "t08")!.conferenceRank, 1);
  assert.equal(standings.find((r) => r.team.id === "t16")!.conferenceRank, 1);
  // division winners seeded by record with the rest when divisionWinnersTopSeeds is off: Alpha = t08, t07, t06, t04
  const byRecord = CONF_SETTINGS({ standings: { divisionWinnersTopSeeds: false } });
  const s2 = playoffSeeds(standingsFromMatchups(teams, matchups, byRecord, { season: 2026 }), byRecord).map((r) => r.team.id);
  assert.deepEqual(s2, ["t16", "t08", "t07", "t15", "t14", "t06", "t04", "t12"]);
  // the simulation's ranking + seeding (sim/core seedsFromOrder) gives the same field and order
  for (const s of [settings, byRecord]) {
    const st = standingsFromMatchups(teams, matchups, s, { season: 2026 });
    const sim = rankAndSeed(toSimTeams(st, teams, 2026, s), headToHead(matchups), {
      playoffTeams: 8,
      seeding: "CONFERENCE",
      conference: { perConference: 4 },
      sameDivisionRecordOnly: true,
      wildcardsByPoints: 0,
      divisionWinnersTopSeeds: s.standings.divisionWinnersTopSeeds,
      divisionWinnersQualify: true,
      tiebreakers: s.standings.tiebreakers,
      divisionTiebreakers: s.standings.divisionTiebreakers,
    });
    assert.deepEqual(sim.seeds, playoffSeeds(st, s).map((r) => r.team.id));
    assert.deepEqual(sim.order, st.map((r) => r.team.id));
  }
  // league-wide seeding is unchanged for other leagues
  const league = CONF_SETTINGS({ playoffs: { seeding: "RECORD" } });
  assert.deepEqual(playoffSeeds(standingsFromMatchups(teams, matchups, league, { season: 2026 }), league).length, 8);
});

test("conference bracket: conference seeds shown, halves kept (no reseed), conference round labels", () => {
  const settings = CONF_SETTINGS({ playoffs: { reseed: true } });
  const teams = makeTeams();
  const standings = standingsFromMatchups(teams, makeMatchups(teams, 14), settings, { season: 2026 });
  const b = buildBracketSeeds(standings, settings, 2026);
  assert.equal(b.conferenceMode, true);
  assert.equal(b.reseed, false, "re-seeding would break the conference halves");
  assert.deepEqual(b.winners.map((e) => [e.teamId, e.seed, e.displaySeed, e.conference]), [
    ["t16", 1, 1, "Bravo"],
    ["t08", 2, 1, "Alpha"],
    ["t04", 3, 2, "Alpha"],
    ["t12", 4, 2, "Bravo"],
    ["t15", 5, 3, "Bravo"],
    ["t07", 6, 3, "Alpha"],
    ["t06", 7, 4, "Alpha"],
    ["t14", 8, 4, "Bravo"],
  ]);
  assert.equal(winnersGameLabel(1, 3, { conference: "Alpha" }, { conference: "Alpha" }), "Alpha quarterfinal");
  assert.equal(winnersGameLabel(2, 3, { conference: "Bravo" }, { conference: "Bravo" }), "Bravo semifinal");
  assert.equal(winnersGameLabel(3, 3, { conference: "Alpha" }, { conference: "Bravo" }), "Championship");
  assert.equal(b.thirdPlace, true);
  assert.deepEqual(playoffSchedule(settings, 16).roundWeeks, [[15], [16], [17]]);
});

test("conference playoff odds: every simulated season sends exactly 4 teams per conference", () => {
  const settings = CONF_SETTINGS();
  const teams = makeTeams();
  const matchups = makeMatchups(teams, 14, 9);
  const data = simDataFrom(teams, matchups, settings, undefined, 2026);
  const sched = playoffSchedule(settings, teams.length);
  const mean: SimInput["mean"] = {};
  const sd: SimInput["sd"] = {};
  for (const t of teams) {
    mean[t.id] = {};
    sd[t.id] = {};
    for (let w = 10; w <= 17; w++) (mean[t.id]![w] = 110), (sd[t.id]![w] = 25);
  }
  const res = simulatePlayoffOdds({
    teams: data.simTeams,
    h2h: data.h2h,
    games: data.games,
    mean,
    sd,
    rules: {
      playoffTeams: 8,
      seeding: "CONFERENCE",
      conference: { perConference: 4 },
      sameDivisionRecordOnly: true,
      wildcardsByPoints: 0,
      divisionWinnersTopSeeds: true,
      divisionWinnersQualify: true,
      reseed: false,
      tiebreakers: settings.standings.tiebreakers,
      divisionTiebreakers: settings.standings.divisionTiebreakers,
      medianGame: false,
      highScoreBonus: false,
      roundWeeks: sched.roundWeeks,
    },
    simulations: 400,
    seed: 11,
    tau: 6,
    commonShockSD: 9.5,
  });
  const sum = (pred: (id: string) => boolean) => res.odds.filter((o) => pred(o.teamId)).reduce((a, o) => a + o.playoffPct, 0);
  assert.ok(Math.abs(sum((id) => Number(id.slice(1)) <= 8) - 4) < 1e-9, "Alpha sends 4");
  assert.ok(Math.abs(sum((id) => Number(id.slice(1)) > 8) - 4) < 1e-9, "Bravo sends 4");
  // the final is always Alpha vs Bravo: each conference's finals odds add up to 1
  const finals = (pred: (id: string) => boolean) => res.odds.filter((o) => pred(o.teamId)).reduce((a, o) => a + o.finalsPct, 0);
  assert.ok(Math.abs(finals((id) => Number(id.slice(1)) <= 8) - 1) < 1e-9);
  // clinch: with the season over, exactly the seeded teams are in
  const done = simDataFrom(teams, makeMatchups(teams, 14), settings, undefined, 2026);
  const clinch = clinchFor(done, settings, 0);
  const inField = [...clinch.entries()].filter(([, c]) => c.playoffs === "clinched").map(([id]) => id).sort();
  assert.deepEqual(inField, ["t04", "t06", "t07", "t08", "t12", "t14", "t15", "t16"]);
  // mid-season clinch math runs per conference: a Bravo team can't be shut out by the Alpha race
  const mid = clinchFor(data, settings, 0);
  assert.equal(mid.size, 16);
});

// ───────── rookie-pick consolation brackets ─────────

test("rookie-pick brackets: worst four play for picks 1-4, the next four for 5-8, seeded worst record then fewest points", () => {
  const settings = CONF_SETTINGS();
  const teams = makeTeams();
  const standings = standingsFromMatchups(teams, makeMatchups(teams, 14), settings, { season: 2026 });
  const b = buildBracketSeeds(standings, settings, 2026);
  const seeded = new Set(b.winners.map((w) => w.teamId));
  const non = standings.filter((r) => !seeded.has(r.team.id));
  assert.equal(non.length, 8);
  const bottom = b.sides.find((s) => s.kind === "TOILET")!;
  const middle = b.sides.find((s) => s.kind === "CONSOLATION")!;
  assert.deepEqual(bottom.picks, [1, 4]);
  assert.deepEqual(middle.picks, [5, 8]);
  assert.equal(bottom.loserAdvances, false);
  assert.equal(bottom.thirdPlace, true);
  assert.equal(sideTitle(bottom), "Rookie picks 1–4");
  // the worse half by standings rank, seed 1 = worst record
  const worst4 = non.slice(4).map((r) => r.team.id);
  assert.deepEqual([...bottom.entries.map((e) => e.teamId)].sort(), [...worst4].sort());
  assert.equal(bottom.entries[0]!.teamId, standings[standings.length - 1]!.team.id);
  for (let i = 1; i < bottom.entries.length; i++) {
    const a = standings.find((r) => r.team.id === bottom.entries[i - 1]!.teamId)!;
    const c = standings.find((r) => r.team.id === bottom.entries[i]!.teamId)!;
    assert.ok(a.pct < c.pct || (a.pct === c.pct && a.pointsFor <= c.pointsFor));
  }
  // ties on record: fewer points for is the higher seed
  const rows = (spec: [string, number, number, number][]) => spec.map(([id, pct, pf, rank]) => ({ team: { id }, pct, pointsFor: pf, rank }) as unknown as StandingRow);
  const sides = rookiePickSides(rows([["m1", 0.5, 900, 9], ["m2", 0.5, 950, 10], ["m3", 0.4, 990, 11], ["m4", 0.4, 980, 12], ["b1", 0.3, 800, 13], ["b2", 0.2, 850, 14], ["b3", 0.2, 840, 15], ["b4", 0.1, 990, 16]]), 3);
  assert.deepEqual(sides.find((s) => s.kind === "TOILET")!.entries.map((e) => e.teamId), ["b4", "b3", "b2", "b1"]);
  assert.deepEqual(sides.find((s) => s.kind === "CONSOLATION")!.entries.map((e) => e.teamId), ["m4", "m3", "m1", "m2"]);
  assert.equal(sideRoundLabel(sides[0]!, 1, 2), "Rookie picks 1–4 semifinal");
  assert.equal(sideRoundLabel(sides[0]!, 2, 2), "Rookie picks 1–4 final");
  assert.equal(sideRoundLabel(sides[0]!, 2, 2, SIDE_THIRD_SLOT), "Rookie picks 1–4 3rd place");
});

function sideRow(kind: "TOILET" | "CONSOLATION", globalRound: number, slot: number, home: string, away: string, hs: number, as: number): Matchup {
  return {
    id: `${kind}-${globalRound}-${slot}`, leagueId: "L", season: 2026, week: 14 + globalRound, homeTeamId: home, awayTeamId: away, homeScore: hs, awayScore: as,
    homeProjected: 0, awayProjected: 0, homeWinProb: 0.5, status: "FINAL", winnerTeamId: null, isPlayoff: true, isConsolation: true, isChampionship: false,
    bracketRound: globalRound, bracketSlot: SLOT_BASE[kind] + slot, homeSeed: null, awaySeed: null, label: null, locked: false, source: null, updatedAt: new Date(),
  };
}

test("sideFinishOrder: winner, runner-up, then the 3rd place game; undecided brackets fall back to seeds", () => {
  const side = { kind: "TOILET" as const, offset: 1, entries: ["s1", "s2", "s3", "s4"].map((id, i) => ({ teamId: id, seed: i + 1, displaySeed: 13 + i })), loserAdvances: false, thirdPlace: true, picks: [1, 4] as [number, number] };
  const stored = { version: 1, season: 2026, createdAt: "", winners: [], sides: [side], thirdPlace: true, reseed: false } as StoredBracket;
  assert.deepEqual(sideFinishOrder(side, [], false), { order: ["s1", "s2", "s3", "s4"], decided: false });
  // semis (global round 2): s4 upsets s1, s2 beats s3; final (round 3 slot 1): s2 beats s4; 3rd (slot 2): s1 beats s3
  const semis = [sideRow("TOILET", 2, 1, "s1", "s4", 90, 100), sideRow("TOILET", 2, 2, "s2", "s3", 110, 100)];
  const midway = sideFinishOrder(side, bracketGames(semis, stored, 3), false);
  assert.equal(midway.decided, false);
  assert.deepEqual(midway.order.slice(0, 2).sort(), ["s2", "s4"]);
  const all = [...semis, sideRow("TOILET", 3, 1, "s2", "s4", 120, 100), sideRow("TOILET", 3, SIDE_THIRD_SLOT, "s1", "s3", 95, 90)];
  assert.deepEqual(sideFinishOrder(side, bracketGames(all, stored, 3), false), { order: ["s2", "s4", "s1", "s3"], decided: true });
});

test("composeBracketRookieOrder: brackets fill picks 1-8, first-round losers 9-12, the final four 13-16 in reverse finish", () => {
  const t = (id: string, rank: number, playoffFinish: number | null): OrderTeamInput => ({ teamId: id, rank, pct: (17 - rank) / 16, pointsFor: 1000 - rank, potentialPoints: 0, madePlayoffs: playoffFinish !== null, playoffFinish });
  const teams = [
    ...Array.from({ length: 8 }, (_, i) => t(`p${i + 1}`, i + 1, i + 1)), // playoff teams, finish = seed for simplicity
    ...Array.from({ length: 8 }, (_, i) => t(`n${i + 9}`, i + 9, null)),
  ];
  const pools = [
    { teamIds: ["n14", "n16", "n13", "n15"], title: "Rookie picks 1–4", decided: true },
    { teamIds: ["n10", "n12", "n9", "n11"], title: "Rookie picks 5–8", decided: false },
  ];
  const order = composeBracketRookieOrder({ teams, pools, placementDecided: true, winnerBestPick: true, finalTeams: 4 });
  assert.deepEqual(order.map((s) => s.teamId), ["n14", "n16", "n13", "n15", "n10", "n12", "n9", "n11", "p5", "p6", "p7", "p8", "p4", "p3", "p2", "p1"]);
  assert.deepEqual(order.map((s) => s.slot), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.match(order[0]!.basis, /won the bracket/);
  assert.match(order[4]!.basis, /not decided/);
  assert.equal(order[15]!.basis, "Champion");
  // winner takes the last pick of each range instead
  const rev = composeBracketRookieOrder({ teams, pools, placementDecided: true, winnerBestPick: false, finalTeams: 4 });
  assert.deepEqual(rev.map((s) => s.teamId).slice(0, 12), ["n15", "n13", "n16", "n14", "n11", "n9", "n12", "n10", "p8", "p7", "p6", "p5"]);
});

// ───────── payouts ─────────

test("payouts: pot after the platform fee, and who leads each prize", () => {
  const s = CONF_SETTINGS({
    general: {
      leagueDues: 110,
      platformFeePerTeam: 10,
      payouts: [
        { place: "1st", amount: 600, award: "FINISH_1" },
        { place: "2nd", amount: 400, award: "FINISH_2" },
        { place: "Best record", amount: 150, award: "BEST_RECORD" },
        { place: "Best record, other conference", amount: 100, award: "BEST_RECORD_OTHER_CONFERENCE" },
        { place: "Most points", amount: 50, award: "MOST_POINTS" },
        { place: "Party", amount: 10 },
      ],
    },
  });
  assert.equal(prizePot(s.general, 16), 1600);
  const teams = makeTeams();
  const standings = standingsFromMatchups(teams, makeMatchups(teams, 10, 10), s, { season: 2026 });
  const confOf = (id: string) => conferenceOf(teams.find((t) => t.id === id) ?? null, s)?.id ?? null;
  const mid = payoutStatuses(s, { standings, regularSeasonComplete: false, placings: new Map(), conferenceOf: confOf });
  assert.deepEqual(mid.map((p) => [p.state, p.teamId]), [
    ["OPEN", null],
    ["OPEN", null],
    ["LEADS", standings[0]!.team.id],
    ["LEADS", standings.find((r) => confOf(r.team.id) !== confOf(standings[0]!.team.id))!.team.id],
    ["LEADS", [...standings].sort((a, b) => b.pointsFor - a.pointsFor)[0]!.team.id],
    ["MANUAL", null],
  ]);
  assert.equal(confOf(mid[3]!.teamId!), "ca", "the other conference's best record");
  const done = payoutStatuses(s, { standings, regularSeasonComplete: true, placings: new Map([[1, "t09"], [2, "t03"]]), conferenceOf: confOf });
  assert.deepEqual(done.slice(0, 3).map((p) => [p.state, p.teamId]), [["WON", "t09"], ["WON", "t03"], ["WON", standings[0]!.team.id]]);
  // no conferences: the other-conference prize waits for them
  const plain = payoutStatuses(DEFAULT_SETTINGS, { standings, regularSeasonComplete: false, placings: new Map(), conferenceOf: () => null });
  assert.ok(plain.every((p) => p.state !== "WON"));
  const noConf = payoutStatuses(deepMerge(DEFAULT_SETTINGS, { general: { payouts: [{ place: "x", amount: 1, award: "BEST_RECORD_OTHER_CONFERENCE" }] } }), { standings, regularSeasonComplete: true, placings: new Map(), conferenceOf: () => null });
  assert.equal(noConf[0]!.state, "OPEN");
  assert.match(noConf[0]!.note, /conferences/);
});

test("payouts: the other conference's best record is its own #1, not its first team in a league-wide tie", () => {
  const s = CONF_SETTINGS({ general: { payouts: [{ place: "Best record, other conference", amount: 100, award: "BEST_RECORD_OTHER_CONFERENCE" }] } });
  const teams = makeTeams();
  // t01 (Alpha) 3-0 is #1. Five teams are 2-1: Alpha t05, t06 and Bravo t09, t13, t14; t09 beat t13 and t14.
  // League-wide, head-to-head can't split the five (t09 never met t05 / t06) and they span divisions, so points
  // decide (t13 400, t14 360, t05 300, t06 295, t09 292); inside Bravo t09 beat both other 2-1 teams.
  const matchups = [
    game(1, "t01", "t02", 110, 90), game(1, "t09", "t13", 101, 100), game(1, "t05", "t07", 100, 90), game(1, "t06", "t04", 100, 90),
    game(1, "t12", "t11", 100, 90), game(1, "t14", "t15", 130, 90), game(1, "t16", "t10", 100, 90),
    game(2, "t01", "t03", 110, 90), game(2, "t09", "t14", 101, 100), game(2, "t05", "t08", 100, 90), game(2, "t06", "t07", 100, 90),
    game(2, "t13", "t15", 150, 90), game(2, "t10", "t11", 100, 90),
    game(3, "t01", "t05", 110, 100), game(3, "t11", "t09", 95, 90), game(3, "t13", "t16", 150, 90), game(3, "t14", "t12", 130, 90), game(3, "t02", "t06", 100, 95),
  ];
  const standings = standingsFromMatchups(teams, matchups, s, { season: 2026 });
  const ids = standings.map((r) => r.team.id);
  assert.equal(ids[0], "t01");
  assert.ok(ids.indexOf("t13") < ids.indexOf("t09"), "league-wide, points put t13 ahead of t09");
  const row = (id: string) => standings.find((r) => r.team.id === id)!;
  assert.equal(row("t09").conferenceRank, 1);
  const confOf = (id: string) => conferenceOf(teams.find((t) => t.id === id) ?? null, s)?.id ?? null;
  const [prize] = payoutStatuses(s, { standings, regularSeasonComplete: false, placings: new Map(), conferenceOf: confOf });
  assert.equal(prize!.teamId, "t09");
  assert.match(prize!.note, /2-1 · best in the Bravo conference/);
  // rows without conference ranks fall back to the standings order
  const plainRows = standings.map((r) => ({ ...r, conferenceRank: undefined }));
  assert.equal(payoutStatuses(s, { standings: plainRows, regularSeasonComplete: false, placings: new Map(), conferenceOf: confOf })[0]!.teamId, "t13");
  // /standings/breakdown's conference table agrees: Bravo starts with t09 (its conference #1), not t13
  const input = standings.map((r) => ({ ...r, teamId: r.team.id, division: r.team.division }));
  const confs = conferenceTables(input, readConferences(s.general, s.general.divisions.map((d) => d.id)), s.general.divisions);
  const bravo = confs.find((c) => c.rows.some((x) => x.row.teamId === "t09"))!;
  assert.equal(bravo.rows[0]!.row.teamId, "t09");
  assert.deepEqual(bravo.rows.map((x) => x.row.teamId), standings.filter((r) => confOf(r.team.id) === confOf("t09")).sort((a, b) => a.conferenceRank! - b.conferenceRank!).map((r) => r.team.id));
});

test("conference seeding: wildcard ties are broken among the wildcard candidates only", () => {
  const settings = CONF_SETTINGS();
  const teams = makeTeams();
  // Bravo: t09 (b1) 3-0 and t13 (b2) 2-1 win the divisions; t10, t11, t12 (b1) are 2-1 wildcard candidates and t10
  // beat both others. Conference-wide the 2-1 group includes division winner t13, so head-to-head is uneven and
  // points decide (t11 340, t12 338, t13 330, t10 292), which would leave t10 out. Among the candidates t10 is first.
  const matchups = [
    game(1, "t09", "t10", 100, 90), game(1, "t11", "t15", 120, 90), game(1, "t12", "t16", 119, 90), game(1, "t13", "t14", 120, 90),
    game(2, "t10", "t11", 101, 100), game(2, "t09", "t15", 100, 90), game(2, "t12", "t14", 119, 90), game(2, "t16", "t13", 100, 90),
    game(3, "t10", "t12", 101, 100), game(3, "t09", "t16", 100, 90), game(3, "t11", "t16", 120, 90), game(3, "t13", "t15", 120, 90),
  ];
  const standings = standingsFromMatchups(teams, matchups, settings, { season: 2026 });
  const row = (id: string) => standings.find((r) => r.team.id === id)!;
  assert.deepEqual(["t09", "t13"].map((id) => row(id).divisionRank), [1, 1]);
  // conference order (overall chain among Bravo's teams): t09, t11, t12, t13, t10
  assert.deepEqual(["t09", "t11", "t12", "t13", "t10"].map((id) => row(id).conferenceRank), [1, 2, 3, 4, 5]);
  // seeding pools: winners t09, t13; candidates t10 (swept the others), t11, t12
  assert.deepEqual(["t09", "t13", "t10", "t11", "t12"].map((id) => row(id).seedPoolRank), [1, 2, 1, 2, 3]);
  const seeds = playoffSeeds(standings, settings).map((r) => r.team.id);
  const bravo = seeds.filter((id) => Number(id.slice(1)) > 8);
  assert.deepEqual(bravo, ["t09", "t13", "t10", "t11"]);
  // the simulation seeds the same field
  const sim = rankAndSeed(toSimTeams(standings, teams, 2026, settings), headToHead(matchups), {
    playoffTeams: 8,
    seeding: "CONFERENCE",
    conference: { perConference: 4 },
    sameDivisionRecordOnly: true,
    wildcardsByPoints: 0,
    divisionWinnersTopSeeds: true,
    divisionWinnersQualify: true,
    tiebreakers: settings.standings.tiebreakers,
    divisionTiebreakers: settings.standings.divisionTiebreakers,
  });
  assert.deepEqual(sim.seeds, seeds);
});

// ───────── salary cap ─────────

test("cap: hard before the auction, soft in season (trades and waiver pickups may go over)", () => {
  const s = CTE_CBS_SETTINGS;
  assert.equal(capEnforcement(s, "REGULAR"), "OFF");
  assert.equal(capEnforcement(s, "PLAYOFFS"), "OFF");
  assert.equal(capEnforcement(s, "OFFSEASON"), "WARN", "no compliance date yet: only a warning");
  const dated = deepMerge(s, { salaryCap: { complianceDate: "2027-07-31T04:00:00.000Z" } });
  assert.equal(capEnforcement(dated, "KEEPER", new Date("2027-07-20T12:00:00Z")), "WARN");
  assert.equal(capEnforcement(dated, "KEEPER", new Date("2027-08-01T12:00:00Z")), "BLOCK");
  assert.equal(capEnforcement(dated, "REGULAR", new Date("2027-10-01T12:00:00Z")), "OFF");
  // trades in season don't require cap compliance; in the offseason after the deadline they do
  assert.equal(rulesSummary(s, "REGULAR", 5, 2026).requireCapCompliance, false);
  assert.equal(rulesSummary(dated, "OFFSEASON", 0, 2027, new Date("2027-08-01T12:00:00Z")).requireCapCompliance, true);
});

// ───────── imported results lock ─────────

test("imported results lock helpers", () => {
  assert.equal(isLockedMatchup({ locked: true }), true);
  assert.equal(isLockedMatchup({ locked: false }), false);
  assert.equal(isLockedMatchup(null), false);
  assert.equal(firstWeekAfterLocked([{ week: 3, locked: true }, { week: 12, locked: true }, { week: 13, locked: false }]), 13);
  assert.equal(firstWeekAfterLocked([{ week: 13, locked: false }]), null);
  assert.match(lockedWeekMessage(7, "recalculated"), /Week 7.*locked.*recalculated/);
  assert.equal(lockedRangeMessage(12, 13), "Week 12 includes imported results, which are locked. Regenerate from Week 13 on.");
  assert.match(lockedRangeMessage(3, 13), /^Weeks 3-12 include imported results/);
  assert.equal(importSourceLabel("CBS_IMPORT"), "CBS");
  assert.equal(importSourceLabel("cbs"), "CBS");
  assert.equal(importSourceLabel("SLEEPER_IMPORT"), "Sleeper");
  assert.equal(importSourceLabel(null), null);
  assert.equal(importSourceLabel("IMPORT"), null);
});

test("cap compliance date: listed as not set on the commissioner's deadlines until a commissioner sets it", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const unset = upcomingDeadlines(CTE_CBS_SETTINGS, { now, week: 13 });
  const row = unset.find((d) => d.key === "compliance-unset");
  assert.ok(row, "listed");
  assert.equal(row!.unset, true);
  assert.equal(row!.at, null);
  assert.equal(row!.href, "/commissioner/settings?tab=salaryCap");
  assert.match(row!.detail!, /only warns/);
  assert.equal(unset[unset.length - 1]!.key, "compliance-unset", "listed last");
  const dated = deepMerge(CTE_CBS_SETTINGS, { salaryCap: { complianceDate: "2027-08-01" } });
  const list = upcomingDeadlines(dated, { now, week: 13 });
  assert.ok(!list.some((d) => d.key === "compliance-unset"));
  assert.ok(list.some((d) => d.key === "compliance"));
  // other enforcement modes don't need a date
  assert.ok(!upcomingDeadlines(DEFAULT_SETTINGS, { now, week: 13 }).some((d) => d.key === "compliance-unset"));
});

// ───────── scoring: the field goal yardage cap ─────────

const K = (o: Record<string, number>) => calcPoints(o, "K", CTE_CBS_SETTINGS.scoring).points;

test("field goals: 3 + 0.1 per yard past 30, capped at +2 (50+ yards); misses by distance", () => {
  // 25 + 44 + 60 yards: 3 + 4.4 + 5 = 12.4 (uncapped would be 13.4)
  assert.equal(K({ fgm: 3, fga: 3, fgm_yds: 129, fgm_yds_over_30: 44, fgm_lng: 60, fgm_20_29: 1, fgm_40_49: 1, fgm_60p: 1, fgm_50p: 1 }), 12.4);
  // a single 50-yarder: 3 + 2
  assert.equal(K({ fgm: 1, fga: 1, fgm_yds: 50, fgm_yds_over_30: 20, fgm_lng: 50, fgm_50p: 1, fgm_50_59: 1 }), 5);
  // 31 and 49: 3.1 + 4.9
  assert.equal(K({ fgm: 2, fga: 2, fgm_yds: 80, fgm_yds_over_30: 20, fgm_lng: 49, fgm_30_39: 1, fgm_40_49: 1 }), 8);
  // every make past 50 (51 + 57): exact from the total yards: 5 + 5
  assert.equal(K({ fgm: 2, fga: 2, fgm_yds: 108, fgm_yds_over_30: 48, fgm_lng: 57, fgm_50p: 2, fgm_50_59: 2 }), 10);
  // two 50+ makes plus a short one (52, 55, 30): CBS 13; estimated 12.9 (documented approximation)
  assert.equal(K({ fgm: 3, fga: 3, fgm_yds: 137, fgm_yds_over_30: 47, fgm_lng: 55, fgm_50p: 2, fgm_50_59: 2, fgm_30_39: 1 }), 12.9);
  assert.equal(fieldGoalExcessYards({ fgm: 1, fgm_lng: 45 }, 50), 0);
  // misses: -3 (0-19), -2 (20-29), -1 (30-39 and 40-49), 0 (50+); fgmiss itself scores nothing; XP 1, missed XP -1
  assert.equal(K({ fgmiss: 4, fgmiss_20_29: 1, fgmiss_30_39: 1, fgmiss_40_49: 1, fgmiss_50p: 1, xpm: 2, xpmiss: 1 }), -2 - 1 - 1 + 2 - 1);
  // the cap is off by default (other leagues unchanged)
  assert.equal(DEFAULT_SETTINGS.scoring.fieldGoalYardBonusMax, null);
  const uncapped = deepMerge(CTE_CBS_SETTINGS, { scoring: { fieldGoalYardBonusMax: null } }).scoring;
  assert.equal(calcPoints({ fgm: 1, fgm_yds: 60, fgm_yds_over_30: 30, fgm_lng: 60, fgm_50p: 1 }, "K", uncapped).points, 6);
});

// ───────── the CTE (CBS rules) preset ─────────

test("CTE preset: scoring matches the CBS rules", () => {
  const sc = CTE_CBS_SETTINGS.scoring;
  // QB: 300 pass yd, 2 TD, 1 INT, 20 rush yd = 15 + 8 - 2 + 2
  assert.equal(calcPoints({ pass_yd: 300, pass_td: 2, pass_int: 1, rush_yd: 20 }, "QB", sc).points, 23);
  // non-PPR, no TE premium, no yardage bonuses: 5 rec / 60 yd / 1 TD = 12 for WR and TE; 150 rush yd + TD = 21
  assert.equal(calcPoints({ rec: 5, rec_yd: 60, rec_td: 1 }, "WR", sc).points, 12);
  assert.equal(calcPoints({ rec: 5, rec_yd: 60, rec_td: 1 }, "TE", sc).points, 12);
  assert.equal(calcPoints({ rush_yd: 150, rush_td: 1, rush_2pt: 1, fum_lost: 1, rush_td_40p: 1 }, "RB", sc).points, 15 + 6 + 2 - 2);
  // DST: 3 sacks, 1 INT, 17 points allowed = 3 + 2 + 2; shutout 10; 35+ -5; blocks 1, safety 2, return TD 6, return 2-pt 2
  assert.equal(calcPoints({ sack: 3, int: 1, pts_allow: 17 }, "DEF", sc).points, 7);
  assert.equal(calcPoints({ pts_allow: 0 }, "DEF", sc).points, 10);
  assert.equal(calcPoints({ pts_allow: 40, yds_allow: 500 }, "DEF", sc).points, -5);
  assert.equal(calcPoints({ blk_kick: 1, safe: 1, def_st_td: 1, def_2pt: 1, fum_rec: 1, pts_allow: 3 }, "DEF", sc).points, 1 + 2 + 6 + 2 + 2 + 8);
  assert.deepEqual(sc.positionOverrides, {});
  assert.deepEqual(sc.bonuses, []);
  assert.deepEqual(sc.yardsAllowedTiers, []);
  const parsed = parseScoring(sc);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(scoringIssues(parsed.data).errors, []);
});

test("scoring: individual defensive (IDP) rules never score offensive players, kickers or team defenses", () => {
  // the stat feed credits offensive players with tackles / forced fumbles after a turnover
  const wr = { rec: 1, rec_yd: 10 };
  const withTackles = { ...wr, idp_tkl_solo: 2, idp_tkl_ast: 1, idp_ff: 1, idp_tkl: 3 };
  for (const sc of [CTE_CBS_SETTINGS.scoring, DEFAULT_SETTINGS.scoring]) {
    for (const pos of ["QB", "RB", "WR", "TE", "K", "DEF"]) {
      assert.equal(calcPoints(withTackles, pos, sc).points, calcPoints(wr, pos, sc).points, pos);
      assert.ok(!calcPoints(withTackles, pos, sc).breakdown.some((l) => l.key.startsWith("idp_")), pos);
    }
  }
  assert.equal(calcPoints(withTackles, "WR", CTE_CBS_SETTINGS.scoring).points, 1);
  // IDP players still score IDP rules where the league has them (default: solo 1, assisted 0.5, forced fumble 2)
  assert.equal(calcPoints({ idp_tkl_solo: 2, idp_tkl_ast: 1, idp_ff: 1 }, "LB", DEFAULT_SETTINGS.scoring).points, 4.5);
  assert.equal(calcPoints({ idp_tkl_solo: 2 }, "CB", DEFAULT_SETTINGS.scoring).points, 2);
  // the CTE preset turns every IDP rule off (CBS has no IDP scoring)
  const idpKeys = Object.keys(DEFAULT_SETTINGS.scoring.rules).filter((k) => k.startsWith("idp_"));
  assert.ok(idpKeys.length >= 12);
  for (const k of idpKeys) assert.equal(CTE_CBS_SETTINGS.scoring.rules[k], 0, k);
  assert.equal(calcPoints({ idp_tkl_solo: 2, idp_ff: 1 }, "LB", CTE_CBS_SETTINGS.scoring).points, 0);
});

test("CTE preset: lineup, roster, waivers, trades, drafts, cap, votes and playoffs", () => {
  const s = CTE_CBS_SETTINGS;
  assert.deepEqual(s.roster.slots.map((x) => `${x.count}${x.key}`), ["1QB", "1RB", "2WR", "1TE", "1FLEX", "1K", "1DEF"]);
  assert.equal(s.roster.benchSize, 12);
  assert.equal(s.roster.maxActiveRoster, 20);
  assert.equal(s.roster.irSlots, 1);
  assert.deepEqual(s.roster.irEligibleStatuses, ["IR", "PUP"]);
  assert.equal(s.roster.taxiSlots, 0);
  assert.deepEqual(Object.fromEntries(Object.entries(s.roster.positionLimits).map(([p, l]) => [p, l.max])), { QB: 4, RB: null, WR: null, TE: null, K: 2, DEF: 2 });
  assert.equal(s.lineup.lockType, "PER_GAME");
  assert.equal(s.lineup.lockOffsetMinutes, 5);
  assert.equal(s.waivers.faabBudget, 50);
  assert.equal(s.waivers.minBid, 0);
  assert.equal(s.waivers.salaryEqualsBid, true);
  assert.deepEqual(s.waivers.processDays, ["WED", "SAT"]);
  assert.equal(s.waivers.waiverPeriodHours, 24);
  assert.equal(s.waivers.priorityType, "RESET_WEEKLY_BY_RECORD");
  assert.equal(s.trades.reviewType, "COMMISSIONER");
  assert.equal(s.trades.deadlineWeek, 10);
  assert.equal(s.trades.allowOffseasonTrades, true);
  assert.equal(s.trades.futurePickYears, 3);
  assert.equal(s.draft.rookie.rounds, 2);
  assert.deepEqual(s.contracts.rookieScale["1"]!.slice(0, 9), [8, 8, 8, 8, 8, 8, 8, 8, 6]);
  assert.deepEqual(s.contracts.rookieScale["2"]!.slice(7, 9), [4, 2]);
  assert.equal(s.contracts.rookieContractYears, 3);
  assert.equal(s.draft.auction.fixedContractYears, 3);
  assert.equal(s.salaryCap.cap, 200);
  assert.equal(s.salaryCap.enforceInSeason, false);
  assert.equal(s.commissioner.voteThresholdPercent, 56);
  assert.equal(Math.ceil((s.commissioner.voteThresholdPercent / 100) * 16), 9, "9 yes votes of 16");
  assert.equal(s.playoffs.teams, 8);
  assert.equal(s.playoffs.seeding, "CONFERENCE");
  assert.equal(s.playoffs.byes, 0);
  assert.equal(conferencePlayoffs(s)?.perConference, 4);
  assert.equal(prizePot(s.general, 16), 1600);
  assert.equal(s.general.payouts.reduce((a, p) => a + p.amount, 0), 1600);
  // applying the preset over a league that had the default TE premium removes it (tombstone)
  const applied = ctePresetSettings({ scoring: { positionOverrides: { TE: { rec: 1.5 } } } });
  assert.deepEqual(applied.scoring.positionOverrides, {});
  // the preset is league rules only: no team, owner or dues-tracker data
  assert.ok(!/"(ownerId|teamId|teamIds|duesPaidTeamIds|rivalries|rivalryTrophies|undroppablePlayerIds)"/.test(JSON.stringify(CTE_CBS_RULES)));
});

test("CTE preset: every editable section validates with no errors for a 16-team league", () => {
  const ids = Array.from({ length: 16 }, (_, i) => `team-${i}`);
  for (const sec of SECTIONS) {
    const parsed = parseSection(sec.key, CTE_CBS_SETTINGS[sec.key]);
    assert.equal(parsed.ok, true, `${sec.key}: ${parsed.ok ? "" : JSON.stringify(parsed.issues)}`);
    const issues = crossFieldIssues(sec.key, CTE_CBS_SETTINGS, { teamIds: ids });
    assert.deepEqual(issues.errors, [], sec.key);
  }
  // the rulebook describes the conference playoffs and the same-division rule
  assert.match(playoffProse(CTE_CBS_SETTINGS, { teamCount: 16 } as never).join(" "), /4 from each conference/);
  assert.match(standingsTiebreakProse(CTE_CBS_SETTINGS), /same division/);
});
