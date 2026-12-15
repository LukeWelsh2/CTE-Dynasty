// Stage 3 League sub-pages (S3-D): display-time words for stored transaction text, the compact trade row's pure
// helpers and the Transactions KPI, the draft-results teaser, the schedule rows / strength of schedule / playoff
// outlook. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Team } from "@prisma/client";
import {
  TX_FILTERS,
  budgetAssetLabel,
  budgetWords,
  describeTransactionType,
  orderTradeSides,
  tradeGetsText,
  tradeKpis,
  tradeLeadAsset,
  rosterStatusWord,
  statusWords,
  txRowNote,
  txStatusMove,
  txTypeLabel,
  txTypesFor,
  txYears,
  type TradeRowAsset,
} from "@/lib/waivers/tx-logic";
import { draftResultsTeaser, type AuctionResultRow, type RookieResultRow } from "@/lib/draft/results";
import { myGameState, pctText, playoffOutlook, sosRanks, strengthOfSchedule, type SchedGame } from "@/app/(league)/schedule/logic";
import { bracketPlan, roundPairings } from "@/lib/playoffs/structure";

test("budgetWords maps stored FAB text to waiver-budget words at display time", () => {
  assert.equal(budgetWords("Claimed A. Player (WR AAA) off waivers for $17 FAB — $1, 1 yr"), "Claimed A. Player (WR AAA) off waivers for $17 waiver budget — $1, 1 yr");
  assert.equal(budgetWords("FAB adjustment"), "Waiver budget adjustment");
  assert.equal(budgetWords("Weekly FAB allowance: +$5 to every team. FAB resets next season."), "Weekly waiver budget allowance: +$5 to every team. Waiver budget resets next season.");
  assert.equal(budgetWords("$4 FAAB"), "$4 waiver budget");
  // words that only contain the letters are left alone, and so is text without the word
  assert.equal(budgetWords("FABRIC and fabulous"), "FABRIC and fabulous");
  assert.equal(budgetWords("Dropped B. Sample"), "Dropped B. Sample");
  assert.equal(budgetWords(""), "");
});

test("txTypeLabel shows Title Case waiver-budget words while describeTransactionType (the CSV) keeps the stored words", () => {
  assert.equal(describeTransactionType("FAAB"), "FAB adjustment");
  assert.equal(txTypeLabel("FAAB"), "Waiver Budget Adjustment");
  assert.equal(txTypeLabel("WAIVER"), "Waiver Claim");
  assert.equal(txTypeLabel("SOMETHING_NEW"), "Something New");
  assert.equal(txTypeLabel("FAB_REFUND"), "Waiver Budget Refund");
  assert.equal(txTypeLabel("IR"), "Moved to IR");
});

test("a log row prints only what its structured line can't say (I-080)", () => {
  const note = (type: string, description: string, hasPlayer = true) => txRowNote({ type, description, hasPlayer });
  // the line says it all: verb, player (POS TEAM), the money and years the chips show
  assert.equal(note("ADD", "Added A. Back (RB AAA) — $1, 1 yr"), null);
  assert.equal(note("WAIVER", "Claimed A. Player (WR AAA) off waivers for $17 FAB — $1, 1 yr"), null);
  assert.equal(note("WAIVER", "Claimed A. Player (WR AAA) off waivers (priority #2) — $1, 2 yrs"), null);
  assert.equal(note("AUCTION", "Won A. Passer (QB AAA) at auction for $23 — 3 yrs"), null);
  assert.equal(note("DROP", "Dropped B. Sample (WR BBB) — $2 dead money"), null);
  assert.equal(note("DROP", "Dropped B. Sample Jr."), null);
  assert.equal(note("IR", "Moved C. Star (QB CCC) to IR"), null);
  // only the extra clause is new
  assert.equal(note("DROP", "Dropped B. Sample (WR BBB) for waiver claim on A. Player — $1 dead money"), "For waiver claim on A. Player");
  assert.equal(note("DROP", "Dropped B. Sample to make room for a trade"), "To make room for a trade");
  assert.equal(note("ROOKIE_DRAFT", "Drafted D. Rookie (WR DDD) with pick 1.03 (autopick) — $15, 4 yrs · taxi squad"), "Pick 1.03 · autopick · taxi squad");
  assert.equal(note("KEEPER", "Kept E. Vet (RB EEE) for 2027 — $5, 2 yrs (was $4)"), "For 2027 (was $4)");
  // the whole sentence: a commissioner action, no player, or wording not known here
  assert.equal(note("COMMISSIONER", "Commissioner added F. Guy (QB FFF) to Team F: $1, 1 yr"), "Commissioner added F. Guy (QB FFF) to Team F: $1, 1 yr");
  assert.equal(note("COMMISSIONER", "Commissioner moved the 2029 2nd pick from A to B", false), "Commissioner moved the 2029 2nd pick from A to B");
  assert.equal(note("ACTIVATE", "Promoted G. Kid from the taxi squad (no longer taxi-eligible)"), "Promoted G. Kid from the taxi squad (no longer taxi-eligible)");
  assert.equal(note("DROP", "Dropped H. Guy for cap room before the deadline"), "Dropped H. Guy for cap room before the deadline");
  assert.equal(note("ADD", ""), null);
  // the years chip, the roster move
  assert.equal(txYears("Added A. Back (RB AAA) — $1, 1 yr"), 1);
  assert.equal(txYears("Kept E. Vet for 2027 — $5, 3 yrs (was $4)"), 3);
  assert.equal(txYears("Contract extended before the move (imported): $5, 2 years left"), 2);
  assert.equal(txYears("Won A. Passer (QB AAA) at auction for $23"), null);
  assert.equal(txStatusMove({ from: "ACTIVE", to: "IR" }), "Active → IR");
  assert.equal(txStatusMove({ from: "TAXI", to: "ACTIVE" }), "Taxi → Active");
  assert.equal(txStatusMove({}), null);
  assert.equal(rosterStatusWord("PRACTICE_SQUAD"), "Practice Squad");
  // stored roster-status enums read as words in a printed sentence
  assert.equal(statusWords("Commissioner edited A. Back (RB AAA) on Team A: ACTIVE → IR, 3 → 2 yrs"), "Commissioner edited A. Back (RB AAA) on Team A: Active → IR, 3 → 2 yrs");
  assert.equal(note("COMMISSIONER", "Commissioner edited A. Back (RB AAA) on Team A: TAXI → ACTIVE"), "Commissioner edited A. Back (RB AAA) on Team A: Taxi → Active");
  assert.equal(statusWords("IR stint over; ACTIVE again"), "IR stint over; ACTIVE again");
});

test("transaction filter chips are Title Case and keep their keys and stored types", () => {
  assert.deepEqual(
    TX_FILTERS.map((f) => f.key),
    ["all", "adds", "drops", "waivers", "trades", "draft", "keepers", "contract", "roster", "commissioner"],
  );
  for (const f of TX_FILTERS) assert.ok(!/\bFA{1,2}B\b/.test(f.label), f.label);
  assert.equal(TX_FILTERS.find((f) => f.key === "draft")!.label, "Draft & Auction");
  assert.deepEqual(txTypesFor("commissioner"), ["COMMISSIONER", "FAAB"]);
  assert.equal(txTypesFor("all"), null);
});

const side = (id: string, abbrev: string, receives: TradeRowAsset[]) => ({ team: { id, abbrev, name: `Team ${abbrev}` }, receives });
const player = (label: string, salary: number): TradeRowAsset => ({ kind: "PLAYER", label, salary, player: { id: label, fullName: label, position: "RB", team: "AAA" } });

test("compact trade rows: the viewer's side first, gets lines, the lead photo", () => {
  const a = side("t1", "AAA", [player("A. Runner", 12), { kind: "BUDGET", label: budgetAssetLabel(10) }, { kind: "PICK", label: "2027 2nd" }]);
  const b = side("t2", "BBB", [player("B. Catcher", 30)]);
  assert.deepEqual(
    orderTradeSides([a, b], "t2").map((s) => s.team.id),
    ["t2", "t1"],
  );
  assert.deepEqual(
    orderTradeSides([a, b], null).map((s) => s.team.id),
    ["t1", "t2"],
  );
  assert.deepEqual(
    orderTradeSides([a, b], "t9").map((s) => s.team.id),
    ["t1", "t2"],
  );
  assert.equal(tradeGetsText(a), "AAA gets A. Runner + 2027 2nd + $10 budget");
  assert.equal(tradeGetsText(side("t3", "CCC", [])), "CCC gets nothing");
  assert.equal(tradeLeadAsset([a, b])?.label, "B. Catcher");
  assert.equal(tradeLeadAsset([side("t1", "AAA", [{ kind: "PICK", label: "2027 1st" }])]), null);
  assert.equal(budgetAssetLabel(null), "$0 budget");
});

test("Transactions KPI: completed and reversed trades; players and picks from completed trades only", () => {
  const done = { status: "COMPLETED", sides: [side("t1", "AAA", [player("A. One", 5), { kind: "PICK", label: "2027 1st" }]), side("t2", "BBB", [player("B. Two", 7)])] };
  const undone = { status: "REVERSED", sides: [side("t1", "AAA", [player("C. Three", 9)]), side("t3", "CCC", [{ kind: "PICK", label: "2027 2nd" }])] };
  const review = { status: "ACCEPTED", sides: [side("t2", "BBB", [player("D. Four", 2)]), side("t3", "CCC", [])] };
  assert.deepEqual(tradeKpis([done, undone, review]), { completed: 1, reversed: 1, players: 2, picks: 1 });
  assert.deepEqual(tradeKpis([]), { completed: 0, reversed: 0, players: 0, picks: 0 });
});

const team = (id: string): Team => ({ id, name: `Team ${id}`, abbrev: id.toUpperCase() }) as unknown as Team;
const p = (id: string, position = "WR") => ({ id, fullName: `Player ${id}`, position, team: "AAA", college: null, injuryStatus: null, espnId: null });

test("draftResultsTeaser: an auction's most expensive sales, a rookie draft's first picks", () => {
  const sale = (key: string, price: number, years: number | null = 2): AuctionResultRow => ({
    key,
    sequence: null,
    player: p(key),
    position: "WR",
    team: team("a"),
    nominatedBy: null,
    price,
    years,
    bids: [],
    at: new Date(0),
  });
  const t = draftResultsTeaser({ kind: "AUCTION", rows: [sale("x", 10), sale("y", 40), sale("z", 25), sale("w", 40)] }, 3);
  assert.equal(t.title, "Most Expensive");
  assert.equal(t.total, 4);
  assert.deepEqual(
    t.rows.map((r) => [r.key, r.price, r.pick]),
    [
      ["w", 40, null],
      ["y", 40, null],
      ["z", 25, null],
    ],
  );

  const pick = (overall: number, round: number, pickInRound: number): RookieResultRow => ({
    overall,
    round,
    pickInRound,
    team: team("b"),
    via: null,
    player: p(`r${overall}`, "RB"),
    salary: 3,
    contractYears: 3,
    isAutopick: false,
    madeAt: new Date(0),
    nowWith: null,
  });
  const r = draftResultsTeaser({ kind: "ROOKIE", rows: [pick(3, 1, 3), pick(1, 1, 1), pick(13, 2, 1), pick(2, 1, 2)] }, 2);
  assert.equal(r.title, "First Picks");
  assert.equal(r.total, 4);
  assert.deepEqual(
    r.rows.map((x) => [x.pick, x.price, x.years, x.position]),
    [
      ["1.01", 3, 3, "RB"],
      ["1.02", 3, 3, "RB"],
    ],
  );
  assert.equal(draftResultsTeaser({ kind: "AUCTION", rows: [] }).rows.length, 0);
});

// ───────── /schedule helpers ─────────

function game(id: string, week: number, home: string, away: string, o: Partial<SchedGame> & { hs?: number; as?: number; hp?: number | null; ap?: number | null } = {}): SchedGame {
  return {
    id,
    week,
    status: o.status ?? "FINAL",
    isPlayoff: o.isPlayoff ?? false,
    winnerTeamId: o.winnerTeamId ?? null,
    homeWinProb: o.homeWinProb ?? null,
    home: { team: { id: home }, score: o.hs ?? 0, projected: o.hp ?? null },
    away: { team: { id: away }, score: o.as ?? 0, projected: o.ap ?? null },
  };
}

test("schedule rows: final W/L from the scores (a stored winner wins), live, pre-game odds, upcoming, bye", () => {
  assert.deepEqual(myGameState(game("g1", 1, "t1", "t2", { hs: 120.5, as: 99 }), "t2"), { kind: "final", result: "L", mine: 99, theirs: 120.5 });
  assert.deepEqual(myGameState(game("g2", 2, "t1", "t2", { hs: 100, as: 100 }), "t1"), { kind: "final", result: "T", mine: 100, theirs: 100 });
  // a decided playoff tiebreak names the winner even on equal scores
  assert.equal((myGameState(game("g3", 15, "t1", "t2", { hs: 100, as: 100, winnerTeamId: "t2", isPlayoff: true }), "t2") as { result: string }).result, "W");
  assert.deepEqual(myGameState(game("g4", 3, "t1", "t2", { status: "LIVE", hs: 40, as: 55, homeWinProb: 0.3 }), "t2"), { kind: "live", mine: 55, theirs: 40, winProb: 0.7 });
  assert.deepEqual(myGameState(game("g5", 4, "t1", "t2", { status: "UPCOMING", hp: 110, ap: 101, homeWinProb: 0.62 }), "t1"), { kind: "pre", winProb: 0.62, mine: 110, theirs: 101 });
  assert.deepEqual(myGameState(game("g6", 5, "t1", "t2", { status: "UPCOMING" }), "t1"), { kind: "upcoming" });
  assert.deepEqual(myGameState(game("g7", 5, "t1", "t2"), "t9"), { kind: "bye" });
});

test("strength of schedule: played vs remaining opponents' win %, playoff games left out; ranks hardest first", () => {
  const pct: Record<string, number> = { t1: 0.5, t2: 0.75, t3: 0.25, t4: 0.5 };
  const games = [
    game("a", 1, "t1", "t2"),
    game("b", 2, "t3", "t1"),
    game("c", 3, "t1", "t4", { status: "UPCOMING" }),
    game("d", 4, "t2", "t1", { status: "UPCOMING" }),
    game("e", 15, "t1", "t3", { status: "UPCOMING", isPlayoff: true }),
    game("f", 3, "t2", "t3", { status: "UPCOMING" }),
  ];
  const s = strengthOfSchedule(games, "t1", (id) => pct[id]);
  assert.deepEqual(s.played, { avg: 0.5, games: 2 });
  assert.deepEqual(s.remaining, { avg: 0.625, games: 2 });
  const ranks = sosRanks(games, ["t1", "t2", "t3", "t4"], (id) => pct[id]);
  // remaining: t1 .625 · t2 (t3, t1) .375 · t3 (t2) .75 · t4 (t1) .5
  assert.deepEqual([ranks.get("t3"), ranks.get("t1"), ranks.get("t4"), ranks.get("t2")], [1, 2, 3, 4]);
  assert.equal(pctText(0.5124), ".512");
  assert.equal(pctText(1), "1.000");
  assert.equal(pctText(null), "–");
});

test("playoff outlook: round 1 opponent (better seed at home), a bye, or out of the field", () => {
  const seeds = ["t1", "t2", "t3", "t4", "t5", "t6"].map((teamId, i) => ({ teamId, seed: i + 1, displaySeed: i + 1 }));
  const pairings = roundPairings(bracketPlan(6), 1, false, new Map())!;
  assert.deepEqual(playoffOutlook(seeds, "t1", pairings), { kind: "bye", seed: 1 });
  assert.deepEqual(playoffOutlook(seeds, "t6", pairings), { kind: "game", seed: 6, home: false, oppTeamId: "t3", oppSeed: 3 });
  assert.deepEqual(playoffOutlook(seeds, "t4", pairings), { kind: "game", seed: 4, home: true, oppTeamId: "t5", oppSeed: 5 });
  assert.deepEqual(playoffOutlook(seeds, "t9", pairings), { kind: "out" });
});
