import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, expandSlots, type LeagueSettings } from "@/lib/settings/schema";
import {
  applyFix,
  applyMove,
  changedSlotCount,
  lineupIssues,
  moveTargets,
  slotId,
  toAssignment,
  toList,
  type LineupPlayerInfo,
} from "@/lib/team/lineup-model";
import {
  capEnforced,
  capForSeason,
  consecutiveTagCount,
  contractCapCheck,
  contractOffers,
  contractTags,
  deadMoneyPreview,
  extensionEligibility,
  extensionSalary,
  extensionWindowCheck,
  franchiseTagContractYears,
  franchiseTagEligibility,
  franchiseTagSalary,
  lengthLimitProblem,
  maxExtensionYears,
  rookieOptionEligibility,
  rookieOptionSalary,
  taxiPromotionOpen,
  taxiWindowOpen,
} from "@/lib/team/contracts";
import { pickTier, projectedPickOrder, rookieScaleSalary } from "@/lib/team/picks";
import { byeWeeksByTeam, countdown, gameLine } from "@/lib/team/format";

const S: LeagueSettings = structuredClone(DEFAULT_SETTINGS);
const slots = expandSlots(S);

function player(id: string, pos: string, extra: Partial<LineupPlayerInfo> = {}): LineupPlayerInfo {
  return { id, name: id, pos, rosterStatus: "ACTIVE", locked: false, onBye: false, injuryStatus: null, projected: 10, ...extra };
}

function baseRoster() {
  const list = [
    player("qb1", "QB", { projected: 22 }),
    player("qb2", "QB", { projected: 18 }),
    player("rb1", "RB", { projected: 15 }),
    player("rb2", "RB", { projected: 12 }),
    player("rb3", "RB", { projected: 9 }),
    player("wr1", "WR", { projected: 16 }),
    player("wr2", "WR", { projected: 14 }),
    player("wr3", "WR", { projected: 11 }),
    player("wr4", "WR", { projected: 8 }),
    player("te1", "TE", { projected: 9 }),
    player("k1", "K", { projected: 8 }),
    player("def1", "DEF", { projected: 7 }),
  ];
  return new Map(list.map((p) => [p.id, p]));
}

function baseAssign() {
  return toAssignment(
    [
      { slot: "QB", slotIndex: 0, playerId: "qb1" },
      { slot: "RB", slotIndex: 0, playerId: "rb1" },
      { slot: "RB", slotIndex: 1, playerId: "rb2" },
      { slot: "WR", slotIndex: 0, playerId: "wr1" },
      { slot: "WR", slotIndex: 1, playerId: "wr2" },
      { slot: "WR", slotIndex: 2, playerId: "wr3" },
      { slot: "TE", slotIndex: 0, playerId: "te1" },
      { slot: "FLEX", slotIndex: 0, playerId: "rb3" },
      { slot: "SFLEX", slotIndex: 0, playerId: "qb2" },
      { slot: "K", slotIndex: 0, playerId: "k1" },
      { slot: "DEF", slotIndex: 0, playerId: "def1" },
    ],
    slots,
  );
}

test("toAssignment/toList round-trip keeps settings slot order", () => {
  const a = baseAssign();
  const list = toList(a, slots);
  assert.equal(list.length, slots.length);
  assert.deepEqual(list.map((l) => l.slot), slots.map((s) => s.key));
  assert.equal(list.find((l) => l.slot === "FLEX")?.playerId, "rb3");
});

test("moveTargets: bench WR can go to WR, FLEX and SFLEX slots only", () => {
  const players = baseRoster();
  const t = moveTargets(baseAssign(), slots, players, "wr4");
  assert.deepEqual([...t.slots].sort(), ["FLEX#0", "SFLEX#0", "WR#0", "WR#1", "WR#2"]);
  assert.equal(t.bench, false);
});

test("moveTargets: starters can go to the bench and swap with eligible bench players", () => {
  const players = baseRoster();
  const t = moveTargets(baseAssign(), slots, players, "wr3");
  assert.equal(t.bench, true);
  assert.ok(t.players.has("wr4"));
  assert.ok(!t.players.has("qb1"));
});

test("moveTargets: locked slots and locked players are excluded", () => {
  const players = baseRoster();
  players.get("wr1")!.locked = true;
  const t = moveTargets(baseAssign(), slots, players, "wr4");
  assert.ok(!t.slots.has("WR#0"));
  const none = moveTargets(baseAssign(), slots, players, "wr1");
  assert.equal(none.slots.size + none.players.size, 0);
  assert.equal(none.bench, false);
});

test("applyMove swaps starters when the occupant is eligible, else benches it", () => {
  const players = baseRoster();
  const a = baseAssign();
  // RB in FLEX -> RB#0: rb1 is eligible for FLEX so they swap
  const swapped = applyMove(a, slots, players, "rb3", { kind: "slot", slot: "RB#0" });
  assert.equal(swapped["RB#0"], "rb3");
  assert.equal(swapped["FLEX#0"], "rb1");
  // QB2 (SFLEX) -> WR? not eligible; move WR3 into SFLEX: qb2 can't play WR so it goes to the bench
  const s2 = applyMove(a, slots, players, "wr3", { kind: "slot", slot: "SFLEX#0" });
  assert.equal(s2["SFLEX#0"], "wr3");
  assert.equal(s2["WR#2"], null);
  // bench player into occupied slot: occupant to bench
  const s3 = applyMove(a, slots, players, "wr4", { kind: "slot", slot: "WR#1" });
  assert.equal(s3["WR#1"], "wr4");
  assert.equal(Object.values(s3).includes("wr2"), false);
  // starter to bench
  const s4 = applyMove(a, slots, players, "k1", { kind: "bench" });
  assert.equal(s4["K#0"], null);
  // swap with bench player
  const s5 = applyMove(a, slots, players, "wr3", { kind: "player", playerId: "wr4" });
  assert.equal(s5["WR#2"], "wr4");
  assert.equal(changedSlotCount(a, s5), 1);
  // original not mutated
  assert.equal(a["WR#2"], "wr3");
});

test("lineupIssues flags injured, bye and empty slots with healthy fixes", () => {
  const players = baseRoster();
  players.get("wr1")!.injuryStatus = "Out";
  players.get("te1")!.onBye = true;
  players.get("wr4")!.projected = 12;
  const a = { ...baseAssign(), "K#0": null };
  const issues = lineupIssues(a, slots, players);
  const byKind = Object.fromEntries(issues.map((i) => [i.kind + ":" + i.slot, i]));
  assert.equal(byKind["injury:WR#0"].fix?.playerId, "wr4");
  assert.equal(byKind["bye:TE#0"].fix, null); // no other TE
  assert.equal(byKind["empty:K#0"].fix?.playerId, "k1"); // benched kicker goes back in
  const fixed = applyFix(a, "WR#0", "wr4");
  assert.equal(fixed["WR#0"], "wr4");
});

test("lineupIssues skips locked starters and doesn't suggest the same fix twice", () => {
  const players = baseRoster();
  players.get("wr1")!.injuryStatus = "IR";
  players.get("wr2")!.injuryStatus = "Out";
  players.get("wr3")!.injuryStatus = "Out";
  players.get("wr3")!.locked = true;
  const issues = lineupIssues(baseAssign(), slots, players);
  assert.equal(issues.filter((i) => i.slot === "WR#2").length, 0);
  const fixes = issues.map((i) => i.fix?.playerId).filter(Boolean);
  assert.equal(new Set(fixes).size, fixes.length);
});

test("deadMoneyPreview mirrors league dead-money rules", () => {
  const dm = deadMoneyPreview({ salary: 20, contractYears: 3, isRookieContract: false }, S, 2026, 5);
  assert.deepEqual(dm, [
    { season: 2026, amount: 10 },
    { season: 2027, amount: 5 },
    { season: 2028, amount: 5 },
  ]);
  assert.deepEqual(deadMoneyPreview({ salary: 1, contractYears: 3, isRookieContract: false }, S, 2026, 5), []);
  const exempt = structuredClone(S);
  exempt.salaryCap.deadMoney.rookieContractsExempt = true;
  assert.deepEqual(deadMoneyPreview({ salary: 8, contractYears: 3, isRookieContract: true }, exempt, 2026, 5), []);
  const early = structuredClone(S);
  early.salaryCap.deadMoney.waivedInSeasonBeforeWeek = 3;
  assert.deepEqual(deadMoneyPreview({ salary: 8, contractYears: 1, isRookieContract: false }, early, 2026, 2), []);
});

test("extensions compound the raise and respect max years / years-added limits", () => {
  const anyTime = structuredClone(S);
  anyTime.contracts.extensionWindow = "ANY_TIME";
  const spot = { salary: 10, contractYears: 2, isRookieContract: false, isFranchiseTagged: false };
  const ctx = { phase: "REGULAR", extendedThisSeason: false };
  assert.equal(extensionSalary(10, 1, S), 12);
  assert.equal(extensionSalary(10, 2, S), 14);
  assert.equal(extensionEligibility(spot, anyTime, ctx).ok, true);
  assert.equal(extensionEligibility({ ...spot, contractYears: 5 }, anyTime, ctx).ok, false);
  assert.equal(extensionEligibility(spot, anyTime, { ...ctx, extendedThisSeason: true }).ok, false);
  // maxYears 5, extensionMaxYearsAdded 3 → a 2-year deal can add 3
  assert.equal(maxExtensionYears(spot, anyTime, "REGULAR"), 3);
  assert.equal(maxExtensionYears({ contractYears: 4 }, anyTime, "REGULAR"), 1);
  // offseason: the finished season no longer counts toward maxYears
  assert.equal(maxExtensionYears({ contractYears: 5 }, anyTime, "OFFSEASON"), 1);
  const off = structuredClone(anyTime);
  off.contracts.extensionsAllowed = false;
  assert.equal(extensionEligibility(spot, off, ctx).ok, false);
  const limited = structuredClone(anyTime);
  limited.contracts.extensionsPerTeamPerSeason = 1;
  assert.equal(extensionEligibility(spot, limited, { ...ctx, extensionsUsed: 1 }).ok, false);
  assert.equal(extensionEligibility(spot, limited, { ...ctx, extensionsUsed: 0 }).ok, true);
});

test("extension window: final-year offseason (default), any offseason, any time", () => {
  assert.equal(S.contracts.extensionWindow, "FINAL_YEAR_OFFSEASON");
  // in season: closed
  assert.equal(extensionWindowCheck({ contractYears: 1 }, S, "REGULAR").ok, false);
  // offseason before rollover: contract with 2 years (entering its final season) is extendable, 3 years is not
  assert.equal(extensionWindowCheck({ contractYears: 2 }, S, "OFFSEASON").ok, true);
  assert.equal(extensionWindowCheck({ contractYears: 3 }, S, "KEEPER").ok, false);
  // expired contracts (1 year in the offseason) go through keepers / franchise tag
  assert.equal(extensionWindowCheck({ contractYears: 1 }, S, "OFFSEASON").ok, false);
  // preseason (after rollover): final-year contracts
  assert.equal(extensionWindowCheck({ contractYears: 1 }, S, "PRESEASON").ok, true);
  const anyOff = structuredClone(S);
  anyOff.contracts.extensionWindow = "ANY_OFFSEASON";
  assert.equal(extensionWindowCheck({ contractYears: 3 }, anyOff, "PRESEASON").ok, true);
  assert.equal(extensionWindowCheck({ contractYears: 3 }, anyOff, "PLAYOFFS").ok, false);
});

test("contract length limits", () => {
  const s = structuredClone(S);
  s.contracts.lengthLimits = [{ years: 4, maxCount: 2 }];
  assert.equal(lengthLimitProblem(4, 2, [4, 5, 1], s) !== null, true); // already 2 deals of 4+
  assert.equal(lengthLimitProblem(4, 2, [4, 1, 1], s), null);
  assert.equal(lengthLimitProblem(3, 2, [4, 5], s), null); // stays under the threshold
  assert.equal(lengthLimitProblem(5, 4, [4, 5], s), null); // already counted
});

test("franchise tag: offseason only, expiring contracts, topN cost, repeat multiplier", () => {
  assert.equal(franchiseTagSalary(5, [40, 30, 20, 10, 10, 5, 1], S), 22);
  assert.equal(franchiseTagSalary(50, [40, 30, 20, 10, 10], S), 50); // never a pay cut
  const top3 = structuredClone(S);
  top3.contracts.franchiseTag.topN = 3;
  assert.equal(franchiseTagSalary(5, [40, 30, 20, 10, 10], top3), 30);
  // a second straight tag costs consecutiveMultiplier (1.2) more
  assert.equal(franchiseTagSalary(5, [40, 30, 20, 10, 10, 5, 1], S, 1), 27);
  const raise = structuredClone(S);
  raise.contracts.franchiseTag.costMethod = "RAISE_PERCENT";
  raise.contracts.franchiseTag.raisePercent = 25;
  assert.equal(franchiseTagSalary(20, [], raise), 25);
  const spot = { salary: 5, contractYears: 1, isRookieContract: false, isFranchiseTagged: false };
  const off = { phase: "OFFSEASON", tagsUsedThisSeason: 0 };
  assert.equal(franchiseTagEligibility(spot, S, off).ok, true);
  assert.equal(franchiseTagEligibility(spot, S, { ...off, phase: "REGULAR" }).ok, false);
  assert.equal(franchiseTagEligibility(spot, S, { ...off, tagsUsedThisSeason: 1 }).ok, false);
  assert.equal(franchiseTagEligibility({ ...spot, contractYears: 2 }, S, off).ok, false);
  assert.equal(franchiseTagEligibility(spot, S, { ...off, consecutive: 2 }).ok, false); // maxConsecutive 2
  const any = structuredClone(S);
  any.contracts.franchiseTag.eligibility = "ANY_PLAYER";
  assert.equal(franchiseTagEligibility({ ...spot, contractYears: 3 }, any, off).ok, true);
  assert.equal(consecutiveTagCount([2024, 2025], 2026), 2);
  assert.equal(consecutiveTagCount([2023, 2025], 2026), 1);
  assert.equal(consecutiveTagCount([2024], 2026), 0);
  assert.equal(franchiseTagContractYears(S), 2); // the finished season + 1 tag year
});

test("rookie option: offseason after the rookie deal, eligible rounds", () => {
  const spot = { salary: 6, contractYears: 1, isRookieContract: true, isFranchiseTagged: false };
  const off = { phase: "OFFSEASON", optionUsed: false };
  assert.equal(rookieOptionEligibility(spot, S, off).ok, true);
  assert.equal(rookieOptionEligibility(spot, S, { ...off, phase: "REGULAR" }).ok, false);
  assert.equal(rookieOptionEligibility({ ...spot, contractYears: 2 }, S, off).ok, false);
  assert.equal(rookieOptionEligibility(spot, S, { ...off, optionUsed: true }).ok, false);
  assert.equal(rookieOptionEligibility({ ...spot, isRookieContract: false }, S, off).ok, false);
  assert.equal(rookieOptionEligibility(spot, S, { ...off, draftRound: 1 }).ok, true);
  assert.equal(rookieOptionEligibility(spot, S, { ...off, draftRound: 2 }).ok, false); // rookieOptionRounds [1]
  assert.equal(rookieOptionSalary(6, S), 9);
});

test("contract cap checks: current season in season, next season in the offseason, soft cap", () => {
  const roster = [
    { playerId: "a", salary: 100, contractYears: 2, status: "ACTIVE" },
    { playerId: "b", salary: 150, contractYears: 1, status: "ACTIVE" },
    { playerId: "c", salary: 40, contractYears: 3, status: "ACTIVE" },
  ];
  // in season: a 100 → 120 adds 20 to this season's 290 (+ 5 dead) = 315 > 300 cap → blocked
  const now = contractCapCheck({ settings: S, phase: "REGULAR", season: 2026, roster, playerId: "a", newSalary: 120, newYears: 3, dead: [5, 0] });
  assert.equal(now.season, 2026);
  assert.equal(now.committedAfter, 315);
  assert.equal(now.blocked, true);
  // offseason: b's deal has expired, next season = a + c = 140 → tag b at 150 for one more year = 290 → fits
  const next = contractCapCheck({ settings: S, phase: "OFFSEASON", season: 2026, roster, playerId: "b", newSalary: 150, newYears: 2, dead: [0, 0] });
  assert.equal(next.season, 2027);
  assert.equal(next.committedBefore, 140);
  assert.equal(next.committedAfter, 290);
  assert.equal(next.blocked, false);
  // soft cap with $20 overage allows 315
  const soft = structuredClone(S);
  soft.salaryCap.capType = "SOFT";
  soft.salaryCap.softCapMaxOverage = 20;
  const softMove = contractCapCheck({ settings: soft, phase: "REGULAR", season: 2026, roster, playerId: "a", newSalary: 120, newYears: 3, dead: [5, 0] });
  assert.equal(softMove.blocked, false);
  // the space shown is measured against the enforced ceiling ($320), so an allowed move never reads negative
  assert.equal(softMove.spaceAfter, 5);
  assert.equal(now.spaceAfter, -15, "hard cap: $15 over the $300 cap");
  const softOver = contractCapCheck({ settings: soft, phase: "REGULAR", season: 2026, roster, playerId: "a", newSalary: 130, newYears: 3, dead: [5, 0] });
  assert.deepEqual([softOver.blocked, softOver.spaceAfter], [true, -5]);
  // a cap that only warns (offseason WARN_ONLY) has no enforced ceiling: space against the league cap
  const softWarn = structuredClone(soft);
  softWarn.salaryCap.offseasonEnforcement = "WARN_ONLY";
  const warned = contractCapCheck({ settings: softWarn, phase: "PRESEASON", season: 2026, roster, playerId: "a", newSalary: 120, newYears: 3, dead: [5, 0] });
  assert.deepEqual([warned.blocked, warned.spaceAfter], [false, -15]);
  // warn-only offseason enforcement never blocks
  const warn = structuredClone(S);
  warn.salaryCap.offseasonEnforcement = "WARN_ONLY";
  assert.equal(capEnforced(warn, "OFFSEASON"), false);
  assert.equal(capEnforced(warn, "REGULAR"), S.salaryCap.enforceInSeason);
});

test("contractOffers bundles extension / tag / option with cap effects", () => {
  const s = structuredClone(S);
  s.contracts.extensionWindow = "ANY_TIME";
  // offseason cap is a warning until a (missing) compliance date — the default (BLOCK) is checked at the end
  s.salaryCap.offseasonEnforcement = "ALLOW_UNTIL_COMPLIANCE_DATE";
  const roster = [
    { playerId: "x", salary: 10, contractYears: 1, status: "ACTIVE", isRookieContract: true },
    { playerId: "y", salary: 280, contractYears: 3, status: "ACTIVE" },
  ];
  const base = {
    settings: s,
    phase: "REGULAR",
    season: 2026,
    spot: { ...roster[0], isFranchiseTagged: false, isRookieContract: true },
    roster,
    dead: [0, 0] as [number, number],
    positionSalaries: [40, 30, 20, 10, 10],
    extendedThisSeason: false,
    extensionsUsed: 0,
    tagsUsedThisSeason: 0,
    tagSeasons: [],
    optionUsed: false,
    draftRound: 1,
  };
  const inSeason = contractOffers(base);
  assert.equal(inSeason.capSeason, 2026);
  assert.equal(inSeason.extension?.options.length, 3);
  // 290 committed: +1 yr → $12 → 292 fits; +3 yrs → $18 → 298 fits
  assert.equal(inSeason.extension?.ok, true);
  assert.equal(inSeason.tag?.ok, false); // in season
  assert.equal(inSeason.option?.ok, false);
  const offseason = contractOffers({ ...base, phase: "OFFSEASON" });
  assert.equal(offseason.capSeason, 2027);
  assert.equal(offseason.tag?.ok, true);
  assert.equal(offseason.tag?.salary, 22);
  assert.equal(offseason.option?.ok, true);
  assert.equal(offseason.option?.contractYears, 2);
  assert.equal(offseason.option?.spaceAfter, 300 - 280 - 15);
  assert.equal(offseason.extension?.ok, false); // expired contract
  // default offseasonEnforcement (BLOCK_OVER_CAP_MOVES): the $22 tag no longer fits under next season's cap
  const strict = structuredClone(s);
  strict.salaryCap.offseasonEnforcement = "BLOCK_OVER_CAP_MOVES";
  assert.equal(contractOffers({ ...base, settings: strict, phase: "OFFSEASON" }).tag?.ok, false);
});

test("taxi window and promotion rules", () => {
  assert.equal(taxiWindowOpen(S, "PRESEASON", 1, false), true);
  assert.equal(taxiWindowOpen(S, "REGULAR", 1, false), true);
  assert.equal(taxiWindowOpen(S, "REGULAR", 1, true), false);
  assert.equal(taxiWindowOpen(S, "REGULAR", 5, false), false);
  const none = structuredClone(S);
  none.roster.taxiDeadlineWeek = null;
  assert.equal(taxiWindowOpen(none, "REGULAR", 9, true), true);
  assert.equal(taxiPromotionOpen(S, "REGULAR"), true);
  const noPromo = structuredClone(S);
  noPromo.roster.taxiPromotionAllowedInSeason = false;
  assert.equal(taxiPromotionOpen(noPromo, "REGULAR"), false);
  assert.equal(taxiPromotionOpen(noPromo, "OFFSEASON"), true);
});

test("contract tags and cap growth", () => {
  assert.deepEqual(contractTags({ contractYears: 1, isRookieContract: true, isFranchiseTagged: false }), ["ROOKIE", "EXPIRING"]);
  const grow = structuredClone(S);
  grow.salaryCap.annualCapIncrease = 10;
  assert.equal(capForSeason(grow, 2), grow.salaryCap.cap + 20);
});

test("projected pick order and tiers", () => {
  const order = projectedPickOrder(
    [
      { teamId: "a", rank: 1, pointsFor: 900 },
      { teamId: "b", rank: 2, pointsFor: 1000 },
      { teamId: "c", rank: 3, pointsFor: 800 },
    ],
    "REVERSE_STANDINGS",
  );
  assert.deepEqual(order, ["c", "b", "a"]);
  assert.deepEqual(projectedPickOrder([{ teamId: "a", rank: 1, pointsFor: 900 }, { teamId: "b", rank: 2, pointsFor: 1000 }], "REVERSE_MAX_PF"), ["a", "b"]);
  assert.equal(pickTier(1, 2, 12), "Early 1st");
  assert.equal(pickTier(1, 6, 12), "Mid 1st");
  assert.equal(pickTier(2, 12, 12), "Late 2nd");
  assert.equal(pickTier(1, null, 12), "1st round");
  assert.equal(rookieScaleSalary(S, 1, 1), 10);
  assert.equal(rookieScaleSalary(S, 2, 12), 1);
});

test("gameLine formats pre, live and final games from the team's side", () => {
  const g = { homeTeam: "KC", awayTeam: "BUF", startTime: new Date("2026-11-22T18:00:00Z"), state: "pre", homeScore: 0, awayScore: 0 };
  const pre = gameLine(g, "BUF", "America/New_York");
  assert.equal(pre.opp, "@ KC");
  assert.equal(pre.status, "Sun 1:00 PM");
  const live = gameLine({ ...g, state: "in", period: 3, clock: "7:04", homeScore: 14, awayScore: 10 }, "KC", "America/New_York");
  assert.equal(live.opp, "vs BUF");
  assert.equal(live.status, "Q3 7:04");
  assert.equal(live.score, "14–10"); // en dash (scoreline)
  const fin = gameLine({ ...g, state: "post", homeScore: 17, awayScore: 24 }, "KC", "America/New_York");
  assert.equal(fin.score, "L 17–24");
  assert.equal(gameLine(undefined, "KC", "America/New_York").opp, "BYE");
});

test("byeWeeksByTeam finds weeks without a game", () => {
  const byes = byeWeeksByTeam([
    { week: 1, homeTeam: "KC", awayTeam: "BUF" },
    { week: 2, homeTeam: "KC", awayTeam: "DEN" },
    { week: 3, homeTeam: "BUF", awayTeam: "DEN" },
  ]);
  assert.deepEqual(byes.get("KC"), [3]);
  assert.deepEqual(byes.get("BUF"), [2]);
  assert.deepEqual(byes.get("DEN"), [1]);
});

test("countdown", () => {
  const now = new Date("2026-11-22T12:00:00Z");
  assert.equal(countdown(new Date("2026-11-22T12:45:00Z"), now), "45m");
  assert.equal(countdown(new Date("2026-11-22T14:15:00Z"), now), "2h 15m");
  assert.equal(countdown(new Date("2026-11-21T14:15:00Z"), now), null);
  assert.equal(slotId("FLEX", 0), "FLEX#0");
});

test("keepCurrentWhereEmpty keeps an unreplaceable starter instead of an empty slot", async () => {
  const { keepCurrentWhereEmpty } = await import("@/lib/team/lineup-model");
  const cur = baseAssign();
  const opt = { ...cur, "DEF#0": null, "WR#2": "wr4" };
  const kept = keepCurrentWhereEmpty(opt, cur);
  assert.equal(kept["DEF#0"], "def1");
  assert.equal(kept["WR#2"], "wr4");
  // a current player already used elsewhere in the optimal lineup isn't duplicated
  const opt2 = { ...cur, "FLEX#0": "wr3", "WR#2": null };
  assert.equal(keepCurrentWhereEmpty(opt2, cur)["WR#2"], null);
});

test("alignToCurrent keeps the optimal starters but minimizes slot changes", async () => {
  const { alignToCurrent } = await import("@/lib/team/lineup-model");
  const players = baseRoster();
  const positions = new Map([...players.values()].map((p) => [p.id, p.pos]));
  const cur = baseAssign();
  // optimizer output: same idea (wr4 in for wr3) but it also shuffled RBs between RB and FLEX
  const shuffled = { ...cur, "RB#0": "rb3", "FLEX#0": "rb1", "WR#2": "wr4" };
  const aligned = alignToCurrent(shuffled, cur, slots, positions);
  assert.equal(changedSlotCount(aligned, cur), 1);
  assert.equal(aligned["WR#2"], "wr4");
  assert.equal(aligned["RB#0"], "rb1");
  // starters needing re-routing still land legally (rb4 replaces wr3: wr3's WR slot can't take an RB)
  const opt2 = { ...cur, "WR#2": null, "FLEX#0": "rb4", "RB#1": "rb3" } as typeof cur;
  const a2 = alignToCurrent({ ...opt2, "WR#2": "wr4" }, cur, slots, positions);
  assert.deepEqual(new Set(Object.values(a2)), new Set(Object.values({ ...opt2, "WR#2": "wr4" })));
});

test("roster move rules: taxi sources, return after promotion, IR minimum weeks, healthy IR players", async () => {
  const { rosterMoveCheck, effectiveRosterSettings, lineupWeekState, lockClock, canStartStatus, taxiSourceFor } = await import("@/lib/team/roster-rules");
  const s = structuredClone(S);
  s.roster.taxiDeadlineWeek = null;
  const pl = (name: string, extra: Record<string, unknown> = {}) => ({ position: "WR", injuryStatus: null, status: "Active", yearsExp: 0, fullName: name, ...extra });
  const rookie = { playerId: "r1", status: "ACTIVE", salary: 2, player: pl("Rookie One") };
  const hurt = { playerId: "h1", status: "IR", salary: 5, player: pl("Hurt Guy", { injuryStatus: "IR" }) };
  const healed = { playerId: "h2", status: "IR", salary: 5, player: pl("Healed Guy", { injuryStatus: null }) };
  const roster = [rookie, hurt];
  const m = { settings: s, phase: "REGULAR", week: 5, lockedStarter: false, gameLive: false, taxiDeadlineKickedOff: false, deadMoney: 0 };
  assert.equal(taxiSourceFor("WAIVER"), "WAIVERS");
  // default taxiAddSources = rookie draft + trade
  assert.equal(rosterMoveCheck("TAXI", rookie, roster, { ...m, acquiredVia: "ROOKIE_DRAFT" }).ok, true);
  assert.equal(rosterMoveCheck("TAXI", rookie, roster, { ...m, acquiredVia: "WAIVER" }).ok, false);
  assert.equal(rosterMoveCheck("TAXI", rookie, roster, { ...m, acquiredVia: "ROOKIE_DRAFT", promotedBefore: true }).ok, false);
  // IR minimum stay
  const minIr = structuredClone(s);
  minIr.roster.irMinWeeks = 2;
  assert.equal(rosterMoveCheck("ACTIVATE", hurt, roster, { ...m, settings: minIr, weeksOnIr: 1 }).ok, false);
  assert.equal(rosterMoveCheck("ACTIVATE", hurt, roster, { ...m, settings: minIr, weeksOnIr: 2 }).ok, true);
  // healthy player stuck on IR blocks other IR / taxi moves under BLOCK_MOVES
  const blocked = rosterMoveCheck("TAXI", rookie, [rookie, healed], { ...m, acquiredVia: "ROOKIE_DRAFT", healthyOnIr: ["Healed Guy"] });
  assert.equal(blocked.ok, false);
  assert.equal(rosterMoveCheck("ACTIVATE", healed, [rookie, healed], { ...m, healthyOnIr: ["Healed Guy"] }).ok, true);
  // offseason roster limit before the cutdown date
  const big = structuredClone(s);
  big.roster.offseasonMaxActiveRoster = 35;
  assert.equal(effectiveRosterSettings(big, "OFFSEASON").roster.maxActiveRoster, 35);
  assert.equal(effectiveRosterSettings(big, "REGULAR").roster.maxActiveRoster, s.roster.maxActiveRoster);
  big.roster.rosterCutdownDate = "2020-01-01T00:00:00Z";
  assert.equal(effectiveRosterSettings(big, "OFFSEASON").roster.maxActiveRoster, s.roster.maxActiveRoster);
  // eliminated teams (no game in the current playoff week)
  const po = structuredClone(s);
  po.lineup.eliminatedTeamsSetLineups = false;
  assert.equal(lineupWeekState(po, "PLAYOFFS", po.playoffs.startWeek, po.playoffs.startWeek, { hasMatchup: false }).editable, false);
  assert.equal(lineupWeekState(po, "PLAYOFFS", po.playoffs.startWeek, po.playoffs.startWeek, { hasMatchup: true }).editable, true);
  assert.equal(lineupWeekState(po, "REGULAR", 5, 5, { hasMatchup: false }).editable, true);
  // lock offset + taxi starters
  const lo = structuredClone(s);
  lo.lineup.lockOffsetMinutes = 10;
  const t0 = new Date("2026-11-22T17:00:00Z");
  // the offset is applied by the foundation isLocked(); lockClock is plain "now"
  assert.equal(lockClock(lo, t0).getTime(), t0.getTime());
  const { isLocked } = await import("@/lib/lineup");
  const g = { homeTeam: "KC", awayTeam: "BUF", startTime: new Date("2026-11-22T17:05:00Z"), state: "pre" } as unknown as import("@prisma/client").NflGame;
  const games = new Map([["KC", g], ["BUF", g]]);
  assert.equal(isLocked("KC", games, s, t0), false); // 5 min before kickoff, no offset
  assert.equal(isLocked("KC", games, lo, t0), true); // 10 min offset -> already locked
  assert.equal(canStartStatus("TAXI", s), false);
  const ts = structuredClone(s);
  ts.roster.taxiPlayersCanStart = true;
  assert.equal(canStartStatus("TAXI", ts), true);
  assert.equal(canStartStatus("IR", ts), false);
});

test("taxi starters and empty-slot rules in the lineup model", async () => {
  const { fillableEmptySlots, canStart } = await import("@/lib/team/lineup-model");
  const players = baseRoster();
  players.set("tx1", player("tx1", "WR", { rosterStatus: "TAXI", projected: 30 }));
  assert.equal(canStart(players.get("tx1")!), false);
  assert.equal(moveTargets(baseAssign(), slots, players, "tx1").slots.size, 0);
  players.set("tx1", player("tx1", "WR", { rosterStatus: "TAXI", startable: true, projected: 30 }));
  assert.equal(moveTargets(baseAssign(), slots, players, "tx1").slots.has("WR#0"), true);
  const a = { ...baseAssign(), "K#0": null };
  assert.deepEqual(fillableEmptySlots(a, slots, players).map((s) => s.key), ["K"]); // the benched kicker can fill it
  const noKicker = new Map(players);
  noKicker.delete("k1");
  assert.deepEqual(fillableEmptySlots(a, slots, noKicker).map((s) => s.key), []); // nobody eligible → empty is fine
  const b = { ...baseAssign(), "WR#2": null };
  assert.deepEqual(fillableEmptySlots(b, slots, players).map((s) => s.key), ["WR"]);
});

test("contracts and roster moves share the league cap rule: capEnforcement per phase, capLimit ceiling, WARN warns", async () => {
  const { capEnforcement } = await import("@/lib/roster-rules");
  const { rosterMoveCheck, effectiveRosterSettings } = await import("@/lib/team/roster-rules");
  const s = structuredClone(S);
  s.salaryCap.enabled = true;
  s.salaryCap.enforceInSeason = true;
  // capEnforced is the shared rule, for every phase and offseason mode
  for (const mode of ["BLOCK_OVER_CAP_MOVES", "WARN_ONLY", "ALLOW_UNTIL_COMPLIANCE_DATE"] as const) {
    s.salaryCap.offseasonEnforcement = mode;
    for (const phase of ["PRESEASON", "REGULAR", "PLAYOFFS", "OFFSEASON", "KEEPER"]) assert.equal(capEnforced(s, phase), capEnforcement(s, phase) === "BLOCK", `${mode} ${phase}`);
  }
  // WARN: the contract change is allowed and says why it's over
  s.salaryCap.offseasonEnforcement = "WARN_ONLY";
  const cap = s.salaryCap.cap;
  const roster = [{ playerId: "a", salary: cap, contractYears: 3, status: "ACTIVE" }];
  const warn = contractCapCheck({ settings: s, phase: "PRESEASON", season: 2026, roster, playerId: "a", newSalary: cap + 15, newYears: 4, dead: [0, 0] });
  assert.equal(warn.blocked, false);
  assert.equal(warn.reason, null);
  assert.equal(warn.warning, `That would put your 2026 payroll at $${cap + 15}, over the $${cap} cap. The cap is only a warning in the offseason.`);
  const blocked = contractCapCheck({ settings: s, phase: "REGULAR", season: 2026, roster, playerId: "a", newSalary: cap + 15, newYears: 4, dead: [0, 0] });
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.warning, null);
  // contract offers carry the warning instead of a block
  s.contracts.extensionsAllowed = true;
  s.contracts.extensionWindow = "ANY_TIME";
  s.contracts.extensionRaisePercent = 10;
  const offers = contractOffers({
    settings: s,
    phase: "PRESEASON",
    season: 2026,
    roster,
    spot: { playerId: "a", salary: cap, contractYears: 3, isRookieContract: false, isFranchiseTagged: false, status: "ACTIVE" },
    dead: [0, 0],
    positionSalaries: [],
    extendedThisSeason: false,
    extensionsUsed: 0,
    tagsUsedThisSeason: 0,
    tagSeasons: [],
    optionUsed: false,
    draftRound: null,
  });
  const ext = offers.extension?.options[0];
  assert.ok(ext, "an extension is offered");
  assert.equal(ext.blocked, null);
  assert.match(ext.warning ?? "", /over the \$\d+ cap\. The cap is only a warning in the offseason\./);
  // roster moves: promoting a taxi player whose salary doesn't count yet adds salary → blocked / warned by phase
  s.roster.taxiCountsAgainstCap = false;
  s.roster.taxiCapPercent = 0;
  s.roster.taxiPromotionAllowedInSeason = true;
  const pl = (name: string) => ({ position: "WR", injuryStatus: null, status: "Active", yearsExp: 1, fullName: name });
  const vet = { playerId: "v", status: "ACTIVE", salary: cap - 5, player: pl("Vet") };
  const kid = { playerId: "k", status: "TAXI", salary: 20, player: pl("Kid") };
  const m = { settings: s, week: 3, lockedStarter: false, gameLive: false, taxiDeadlineKickedOff: false, deadMoney: 0 };
  const inSeason = rosterMoveCheck("PROMOTE", kid, [vet, kid], { ...m, phase: "REGULAR" });
  assert.equal(inSeason.ok, false);
  assert.match(inSeason.ok ? "" : inSeason.reason, /over the \$\d+ cap/);
  const offseason = rosterMoveCheck("PROMOTE", kid, [vet, kid], { ...m, phase: "OFFSEASON" });
  assert.equal(offseason.ok, true);
  assert.match(offseason.ok ? offseason.warning ?? "" : "", /The cap is only a warning in the offseason/);
  // effectiveRosterSettings is the shared activeRosterLimit (date-only cutdowns end with the day in league time)
  const big = structuredClone(S);
  big.general.timezone = "America/New_York";
  big.roster.offseasonMaxActiveRoster = 35;
  big.roster.rosterCutdownDate = "2027-08-30";
  assert.equal(effectiveRosterSettings(big, "OFFSEASON", new Date("2027-08-31T03:00:00Z")).roster.maxActiveRoster, 35);
  assert.equal(effectiveRosterSettings(big, "OFFSEASON", new Date("2027-08-31T04:00:00Z")).roster.maxActiveRoster, S.roster.maxActiveRoster);
  big.roster.rosterCutdownDate = "2027-08-30T16:00:00.000Z";
  assert.equal(effectiveRosterSettings(big, "KEEPER", new Date("2027-08-30T15:00:00Z")).roster.maxActiveRoster, 35);
  assert.equal(effectiveRosterSettings(big, "KEEPER", new Date("2027-08-30T16:00:00Z")).roster.maxActiveRoster, S.roster.maxActiveRoster);
});

test("fmtMoney: whole dollars with the sign in front (negative cap space reads -$5, never $-5)", async () => {
  const { fmtMoney } = await import("@/lib/utils");
  assert.equal(fmtMoney(5), "$5");
  assert.equal(fmtMoney(-5), "-$5");
  assert.equal(fmtMoney(-22.4), "-$22");
  assert.equal(fmtMoney(1250), "$1,250");
  assert.equal(fmtMoney(-1250.6), "-$1,251");
  assert.equal(fmtMoney(-0.4), "$0", "rounds to zero: no minus sign");
  assert.equal(fmtMoney(0), "$0");
  assert.equal(fmtMoney(null), "—");
  assert.equal(fmtMoney(undefined), "—");
  assert.equal(fmtMoney(Number.NaN), "—");
});

// ───────────────────────────── Roster page v4 (S2-A): pure pieces ─────────────────────────────

test("benchAllowed: rule on, rule off with a bench player who can fill, rule off with nobody who can", async () => {
  const { benchAllowed, EMPTY_SLOT_REASON } = await import("@/lib/team/lineup-model");
  const players = baseRoster();
  const a = baseAssign();
  const on = { roster: { allowEmptyStarterSlots: true } };
  const off = { roster: { allowEmptyStarterSlots: false } };
  // 1. the league allows empty spots: benching is fine
  assert.deepEqual(benchAllowed(a, "QB#0", slots, players, on), { ok: true });
  // 2. rule off and a startable bench player (here the benched QB himself, mirroring saveLineupAction) could fill it
  assert.deepEqual(benchAllowed(a, "QB#0", slots, players, off), { ok: false, reason: EMPTY_SLOT_REASON });
  // 3. rule off but nobody could fill it: the kicker went on IR while still in the K spot and there's no other kicker
  const hurt = new Map(players);
  hurt.set("k1", { ...players.get("k1")!, rosterStatus: "IR" });
  assert.deepEqual(benchAllowed(a, "K#0", slots, hurt, off), { ok: true });
  assert.equal(benchAllowed({ ...a, "K#0": null }, "K#0", slots, hurt, off).ok, false); // nothing there to bench
});

test("moveOptions: Start Instead best-first with Best marked, true swaps only, Start At, the empty-slot rule per option", async () => {
  const { moveOptions } = await import("@/lib/team/lineup-model");
  const players = baseRoster();
  players.set("wr1", { ...players.get("wr1")!, injuryStatus: "Out" });
  const a = baseAssign();
  const on = { roster: { allowEmptyStarterSlots: true } };
  const m = moveOptions(a, slots, players, "wr1", on);
  assert.equal(m.zone, "starter");
  assert.equal(m.slot, "WR#0");
  assert.deepEqual(m.startInstead.map((o) => o.playerId), ["wr4"]); // the only bench WR
  assert.equal(m.startInstead[0]!.best, true); // wr1 can't play
  assert.equal(m.startInstead[0]!.next["WR#0"], "wr4");
  // swap spots: other WR spots (wr2/wr3 fit WR#0) and FLEX (rb3 fits? no — an RB can't take WR#0) → FLEX left out
  assert.deepEqual(m.spots.map((o) => o.slot).sort(), ["WR#1", "WR#2"]);
  assert.equal(m.bench?.leaves, "WR");
  // a bench player: Start At lists every spot he fits; the best is the one he out-projects the most
  const b = moveOptions(a, slots, players, "rb3", on);
  assert.equal(b.zone, "starter");
  const wr4 = moveOptions(a, slots, players, "wr4", on);
  assert.equal(wr4.zone, "bench");
  assert.deepEqual(wr4.spots.map((o) => o.slot), ["WR#0", "WR#1", "WR#2", "FLEX#0", "SFLEX#0"]);
  assert.equal(wr4.spots.find((o) => o.best)?.slot, "WR#0"); // wr1 is out
  // rule off: moving a starter into an empty spot leaves his own spot empty → refused with the reason
  const off = { roster: { allowEmptyStarterSlots: false } };
  const gap = { ...a, "FLEX#0": null };
  const mv = moveOptions(gap, slots, players, "wr2", off).spots.find((o) => o.slot === "FLEX#0");
  assert.equal(mv?.avail.ok, false);
  assert.equal(moveOptions(gap, slots, players, "wr2", on).spots.find((o) => o.slot === "FLEX#0")?.avail.ok, true);
  // locked or non-startable players get no options
  players.set("ir1", player("ir1", "RB", { rosterStatus: "IR" }));
  assert.equal(moveOptions(a, slots, players, "ir1", on).zone, "ir");
  assert.equal(moveOptions(a, slots, players, "ir1", on).spots.length, 0);
});

test("saveMode and the autosave/undo state machine: coalescing, stale Undo, failed save, lock refusal, server adoption", async () => {
  const { saveMode, autoSaveInit, autoMove, autoUndo, autoSaveDone, autoBusy, autoAdoptServer, batchInit, batchChanges, batchAdoptServer } = await import("@/lib/team/save-mode");
  assert.equal(saveMode({ own: true }), "auto");
  assert.equal(saveMode({ own: false }), "batch");
  const A0 = baseAssign();
  const A1 = { ...A0, "WR#2": "wr4" };
  const A2 = { ...A1, "QB#0": "qb2", "SFLEX#0": "qb1" };
  const A3 = { ...A2, "K#0": null };

  // rapid successive moves: one save in flight, the rest coalesce into one queued save of the latest lineup
  let s = autoSaveInit(A0);
  const m1 = autoMove(s, A1);
  assert.equal(m1.save?.lineup, A1);
  s = m1.state;
  const m2 = autoMove(s, A2);
  assert.equal(m2.save, null);
  s = m2.state;
  const m3 = autoMove(s, A3);
  s = m3.state;
  assert.equal(s.queued, A3);
  assert.equal(s.shown, A3);
  assert.equal(autoBusy(s), true);
  // an Undo from an older toast (after a further move) is stale
  assert.equal(autoUndo(s, m1.undoToken!).result, "stale");
  // the first save lands → the queued latest lineup goes next
  const d1 = autoSaveDone(s, m1.save!.token, true);
  assert.equal(d1.state.confirmed, A1);
  assert.equal(d1.save?.lineup, A3);
  s = d1.state;
  // Undo of the latest move while its save is in flight: shows A2 at once, queued behind the in-flight save
  const u = autoUndo(s, m3.undoToken!);
  assert.equal(u.result, "undone");
  assert.equal(u.state.shown, A2);
  assert.equal(u.state.queued, A2);
  s = u.state;
  assert.equal(autoUndo(s, m3.undoToken!).result, "stale"); // twice → no
  const d2 = autoSaveDone(s, d1.save!.token, true);
  assert.equal(d2.save?.lineup, A2);
  s = autoSaveDone(d2.state, d2.save!.token, true).state;
  assert.deepEqual([s.confirmed, s.shown, autoBusy(s)], [A2, A2, false]);

  // a failed save (lock time passed: the server refuses) restores the confirmed lineup and drops the queue and Undo
  const f1 = autoMove(s, A3);
  const f2 = autoMove(f1.state, A1);
  const fail = autoSaveDone(f2.state, f1.save!.token, false);
  assert.equal(fail.restored, true);
  assert.equal(fail.state.shown, A2);
  assert.equal(fail.state.queued, null);
  assert.equal(fail.state.undo, null);
  assert.equal(fail.save, null);
  assert.equal(autoUndo(fail.state, f2.undoToken!).result, "stale");
  // a late reply for a token that isn't in flight is ignored
  assert.equal(autoSaveDone(fail.state, 999, true).state, fail.state);

  // the server's lineup is adopted only while idle
  const busy = autoMove(fail.state, A1).state;
  assert.equal(autoAdoptServer(busy, A0), busy);
  const idle = autoAdoptServer(fail.state, A0);
  assert.equal(idle.shown, A0);
  assert.equal(idle.confirmed, A0);
  // a move back to the lineup already shown is a no-op (no save, no toast)
  assert.equal(autoMove(idle, A0).undoToken, null);

  // batch (commissioner): staged edits survive a refresh; with nothing staged the server's lineup becomes the base
  let b = batchInit(A0);
  b = { ...b, staged: A2 };
  assert.equal(batchChanges(b), 3);
  assert.equal(batchAdoptServer(b, A1).staged, A2);
  assert.equal(batchAdoptServer(batchInit(A0), A1).staged, A1);
});

test("lineupAlert / lineupMustFix: empty, out, doubtful, bye, IR suggestion (never must-fix), locked and read-only weeks", async () => {
  const { lineupAlert, lineupMustFix } = await import("@/lib/team/lineup-alert");
  const base = () => ({ assign: baseAssign(), slots, players: baseRoster(), canIr: new Set<string>(), weekOpen: true, editable: true });
  assert.equal(lineupAlert(base()), null);
  assert.deepEqual(lineupMustFix(base()), { mustFix: false, reason: null });

  // an empty spot comes first: Fill with the best bench player
  const e = base();
  e.assign = { ...e.assign, "WR#1": null };
  e.players.set("wr1", { ...e.players.get("wr1")!, injuryStatus: "Out" });
  const ea = lineupAlert(e)!;
  assert.equal(ea.kind, "empty");
  assert.equal(ea.title, "WR spot is empty");
  assert.equal(ea.replacementId, "wr2"); // wr2 was moved out of WR#1 and is the best healthy WR on the bench
  assert.equal(ea.actionLabel, "Fill");
  assert.equal(lineupMustFix(e).mustFix, true);

  // an Out starter: Swap with the best healthy bench player, gain shown
  const o = base();
  o.players.set("wr1", { ...o.players.get("wr1")!, name: "Avery Fakename Jr.", injuryStatus: "Out" });
  const oa = lineupAlert(o)!;
  assert.deepEqual([oa.kind, oa.title, oa.replacementId, oa.actionLabel], ["out", "Fakename Jr. is out", "wr4", "Swap"]);
  assert.equal(oa.sub, "Start wr4 instead · +8.0"); // an Out starter scores nothing
  // locked starters are skipped
  o.players.set("wr1", { ...o.players.get("wr1")!, locked: true });
  assert.equal(lineupAlert(o), null);

  // doubtful counts as can't play
  const d = base();
  d.players.set("te1", { ...d.players.get("te1")!, injuryStatus: "Doubtful" });
  assert.equal(lineupAlert(d)?.title, "te1 is doubtful");
  assert.equal(lineupAlert(d)?.action, "move"); // no other TE on the bench

  // bye only while the week is open
  const b = base();
  b.players.set("k1", { ...b.players.get("k1")!, onBye: true });
  assert.equal(lineupAlert(b)?.kind, "bye");
  assert.equal(lineupAlert({ ...b, weekOpen: false }), null);

  // a bench player who can go on IR: a suggestion, not must-fix
  const ir = base();
  ir.players.set("rb9", player("rb9", "RB", { injuryStatus: "IR" }));
  ir.canIr = new Set(["rb9"]);
  assert.deepEqual([lineupAlert(ir)?.kind, lineupAlert(ir)?.title], ["ir", "rb9 can move to IR"]);
  assert.equal(lineupMustFix(ir).mustFix, false);
  // read-only weeks have no alert
  assert.equal(lineupAlert({ ...e, editable: false }), null);
});

test("lineupAlerts: one ordered list (must-fix, then watch, then suggest), the top item carries +N More", async () => {
  const { lineupAlerts, lineupAlert, lineupMustFix } = await import("@/lib/team/lineup-alert");
  const base = () => ({ assign: baseAssign(), slots, players: baseRoster(), canIr: new Set<string>(), weekOpen: true, editable: true });
  assert.deepEqual(lineupAlerts(base()), []);

  // an empty spot, an Out starter, a questionable starter and an IR-eligible bench player, in that order
  const m = base();
  m.assign = { ...m.assign, [slotId("K", 0)]: null };
  m.players.set("wr1", { ...m.players.get("wr1")!, injuryStatus: "Out" });
  m.players.set("te1", { ...m.players.get("te1")!, injuryStatus: "Questionable" });
  m.players.set("rb9", player("rb9", "RB", { injuryStatus: "IR" }));
  m.canIr = new Set(["rb9"]);
  const list = lineupAlerts(m);
  assert.deepEqual(
    list.map((a) => [a.kind, a.level, a.more]),
    [
      ["empty", "must", 3],
      ["out", "must", 0],
      ["watch", "watch", 0],
      ["ir", "suggest", 0],
    ],
  );
  assert.deepEqual([list[0].title, list[0].replacementId, list[0].actionLabel], ["K spot is empty", "k1", "Fill"]); // k1 went to the bench
  assert.deepEqual([list[2].title, list[2].action, list[2].slot], ["te1 is questionable", "move", slotId("TE", 0)]);
  assert.deepEqual(lineupAlert(m), list[0]);
  assert.deepEqual(lineupMustFix(m), { mustFix: true, reason: "K spot is empty" });

  // a questionable starter alone is worth a look, never the red dot; a locked one is past fixing
  const q = base();
  q.players.set("te1", { ...q.players.get("te1")!, injuryStatus: "Q" });
  assert.deepEqual([lineupAlert(q)?.kind, lineupAlert(q)?.more], ["watch", 0]);
  assert.equal(lineupMustFix(q).mustFix, false);
  q.players.set("te1", { ...q.players.get("te1")!, locked: true });
  assert.equal(lineupAlert(q), null);
});

test("lineupAlerts: a bench player is suggested for one problem only (C4)", async () => {
  const { lineupAlerts } = await import("@/lib/team/lineup-alert");
  const base = () => ({ assign: baseAssign(), slots, players: baseRoster(), canIr: new Set<string>(), weekOpen: true, editable: true });
  // two empty RB spots (rb1 and rb2 sit on the bench): each gets its own player
  const a = base();
  a.assign = { ...a.assign, [slotId("RB", 0)]: null, [slotId("RB", 1)]: null };
  assert.deepEqual(
    lineupAlerts(a).filter((x) => x.kind === "empty").map((x) => [x.title, x.replacementId]),
    [
      ["RB spot is empty", "rb1"],
      ["RB spot is empty", "rb2"],
    ],
  );
  // shared with the Out / bye starters: an Out flex starter gets the next-best player (rb1 already fills the RB spot)
  const b = base();
  b.assign = { ...b.assign, [slotId("RB", 0)]: null };
  b.players.set("rb3", { ...b.players.get("rb3")!, injuryStatus: "Out" });
  assert.deepEqual(
    lineupAlerts(b)
      .filter((x) => x.kind === "empty" || x.kind === "out")
      .map((x) => [x.kind, x.replacementId]),
    [
      ["empty", "rb1"],
      ["out", "wr4"],
    ],
  );
  // nobody left for the later problem: no suggestion (Move), never a player already suggested
  const c = base();
  c.assign = { ...c.assign, [slotId("RB", 0)]: null };
  c.players.delete("wr4");
  c.players.set("rb3", { ...c.players.get("rb3")!, injuryStatus: "Out" });
  const out = lineupAlerts(c).find((x) => x.kind === "out")!;
  assert.deepEqual([out.replacementId, out.action], [null, "move"]);
});

test("alertInputFromRows: the Roster rows as the alert input (gone rows skipped, taxi starts per league, client lock clock, IR offers)", async () => {
  const { alertInputFromRows, lineupAlert } = await import("@/lib/team/lineup-alert");
  const row = (playerId: string, pos: string, extra: Record<string, unknown> = {}) => ({
    playerId,
    name: playerId,
    pos,
    rosterStatus: "ACTIVE",
    locked: false,
    onBye: false,
    injuryStatus: null as string | null,
    liveProjected: 10,
    actions: { ir: { ok: false } } as { ir: { ok: boolean } } | null,
    ...extra,
  });
  const rows = [
    row("wr1", "WR", { liveProjected: 12.5 }),
    row("rb9", "RB", { injuryStatus: "IR", liveProjected: 0, actions: { ir: { ok: true } } }),
    row("qb7", "QB", { rosterStatus: "TAXI", actions: null }),
    row("te5", "TE", { rosterStatus: "GONE" }),
  ];
  const assign = toAssignment([{ slot: "WR", slotIndex: 0, playerId: "wr1" }], slots);
  const inp = alertInputFromRows(rows, { assign, slots, taxiCanStart: false, weekOpen: true, editable: true, lockedNow: (id) => id === "wr1" });
  assert.deepEqual([...inp.players.keys()], ["wr1", "rb9", "qb7"]);
  assert.equal(inp.players.get("wr1")!.locked, true); // a kickoff that passed mid-session
  assert.equal(inp.players.get("wr1")!.projected, 12.5);
  assert.equal(inp.players.get("qb7")!.startable, false);
  assert.equal(alertInputFromRows(rows, { assign, slots, taxiCanStart: true, weekOpen: true, editable: true }).players.get("qb7")!.startable, true);
  assert.deepEqual([...inp.canIr], ["rb9"]);
  assert.deepEqual([inp.weekOpen, inp.editable], [true, true]);
  // the input feeds the same list: the first empty spot (QB) leads
  assert.equal(lineupAlert(inp)?.title, "QB spot is empty");
  assert.equal(lineupAlert({ ...inp, editable: false }), null);
});

test("Optimize words: swap lines, the Apply button and the win chance", async () => {
  const { swapWords, applyChangesLabel, winChance } = await import("@/lib/team/format");
  assert.deepEqual(swapWords({ name: "A. Fakename", pos: "WR", slotKey: "WR", shuffle: false, out: { name: "B. Sample", note: "Out" } }), {
    title: "Start A. Fakename",
    sub: "Over B. Sample (Out)",
  });
  assert.deepEqual(swapWords({ name: "A. Fakename", pos: "WR", slotKey: "FLEX", shuffle: false, out: { name: "B. Sample" } }), {
    title: "Start A. Fakename",
    sub: "Over B. Sample at Flex",
  });
  assert.deepEqual(swapWords({ name: "C. Example", pos: "RB", slotKey: "FLEX", shuffle: true, out: null }), {
    title: "Move C. Example to Flex",
    sub: "In the empty Flex spot",
  });
  assert.equal(swapWords({ name: "D. Demo", pos: "QB", slotKey: "SFLEX", shuffle: false, out: { name: "E. Test" } }).sub, "Over E. Test at Superflex");
  assert.equal(applyChangesLabel(1, 2.54), "Apply 1 Change · +2.5");
  assert.equal(applyChangesLabel(3, 13.4), "Apply 3 Changes · +13.4");
  assert.equal(applyChangesLabel(2, 0), "Apply 2 Changes"); // no gain, no figure
  assert.ok(Math.abs(winChance({ liveProjected: 100, variance: 50 }, { liveProjected: 100, variance: 50 }) - 0.5) < 1e-6);
  assert.ok(winChance({ liveProjected: 110, variance: 50 }, { liveProjected: 100, variance: 50 }) > 0.5);
  assert.ok(winChance({ liveProjected: 90, variance: 50 }, { liveProjected: 100, variance: 50 }) < 0.5);
  assert.equal(winChance({ liveProjected: 90.5, variance: 0 }, { liveProjected: 90, variance: 0 }), 1); // every game final
  assert.equal(winChance({ liveProjected: 80, variance: 0 }, { liveProjected: 90, variance: 0 }), 0);
});

test("newsHeadline: the Roster News sheet never prints a reporter or outlet credit (I-036)", async () => {
  const { newsHeadline } = await import("@/lib/team/format");
  assert.equal(newsHeadline("Player A (knee) did not practice Wednesday, Jane Doe of Example Daily reports.", "Player A"), "Player A (knee) did not practice Wednesday.");
  assert.equal(newsHeadline("Player A was limited in practice.", "Player A"), "Player A was limited in practice."); // no credit: unchanged
  assert.equal(newsHeadline("", "Player A"), "Update on Player A");
  assert.equal(newsHeadline(null, null), "Player update");
});

// a made-up week: Thursday afternoon, three Sunday kickoffs (the last one Monday in UTC), Monday night; SEA on bye
const WEEK_GAMES = [
  { home: "DET", away: "CHI", startTime: "2026-11-26T17:30:00Z", state: "pre" },
  { home: "KC", away: "BUF", startTime: "2026-11-29T18:00:00Z", state: "pre" },
  { home: "SF", away: "DAL", startTime: "2026-11-29T21:25:00Z", state: "pre" },
  { home: "NYG", away: "PHI", startTime: "2026-11-30T01:20:00Z", state: "pre" },
  { home: "GB", away: "MIN", startTime: "2026-12-01T01:15:00Z", state: "pre" },
];
const WEEK_STARTERS = [
  { playerId: "a", team: "DET", short: "A. One" },
  { playerId: "b", team: "KC", short: "B. Two" },
  { playerId: "c", team: "BUF", short: "C. Three" },
  { playerId: "d", team: "SF", short: "D. Four" },
  { playerId: "e", team: "NYG", short: "E. Five" },
  { playerId: "f", team: "GB", short: "F. Six" },
  { playerId: "g", team: "SEA", short: "G. Seven" },
];
const lockSettings = (lockType: string, lockOffsetMinutes = 0) => ({ lineup: { lockType, lockOffsetMinutes }, general: { timezone: "America/Los_Angeles" } });

test("lockAtFor agrees with the server's isLocked for every lock type, with and without an offset", async () => {
  const { lockAtFor } = await import("@/lib/team/week-sheet");
  const { isLocked } = await import("@/lib/lineup");
  const games = new Map<string, never>();
  for (const g of WEEK_GAMES) {
    const row = { homeTeam: g.home, awayTeam: g.away, startTime: new Date(g.startTime), state: "pre" } as never;
    games.set(g.home, row);
    games.set(g.away, row);
  }
  const probes = ["2026-11-26T16:59:00Z", "2026-11-26T17:05:00Z", "2026-11-26T17:30:00Z", "2026-11-29T17:31:00Z", "2026-11-29T18:00:00Z", "2026-11-30T01:00:00Z", "2026-12-01T01:15:00Z", "2026-12-02T00:00:00Z"];
  for (const type of ["PER_GAME", "FIRST_GAME_OF_WEEK", "SUNDAY_FIRST_GAME"]) {
    for (const off of [0, 30]) {
      const s = structuredClone(S);
      s.lineup.lockType = type as LeagueSettings["lineup"]["lockType"];
      s.lineup.lockOffsetMinutes = off;
      for (const st of WEEK_STARTERS) {
        const at = lockAtFor(st.team, WEEK_GAMES, s);
        for (const p of probes) {
          const t = new Date(p);
          assert.equal(!!at && at.getTime() <= t.getTime(), isLocked(st.team, games, s, t), `${type} +${off} ${st.team} @ ${p}`);
        }
      }
    }
  }
});

test("clientLocked (the Roster's lock on the client) agrees with the server's isLocked over lock type × game state × time", async () => {
  const { clientLocked, gamesByTeam } = await import("@/lib/team/week-sheet");
  const { isLocked } = await import("@/lib/lineup");
  // Sunday's 1 PM game (KC–BUF) in each state, around its kickoff: still "pre" after it, or live before it (a stored
  // start later than the real kickoff); the other games stay "pre"
  const probes = ["2026-11-29T17:00:00Z", "2026-11-29T17:45:00Z", "2026-11-29T17:59:30Z", "2026-11-29T18:00:00Z", "2026-11-29T18:00:20Z", "2026-11-29T19:00:00Z", "2026-11-26T17:00:00Z"];
  const teams = ["KC", "BUF", "DET", "NYG", "SEA", null]; // home, away, Thursday's game, Sunday night's game, a bye, no team
  let lockedByState = 0;
  for (const state of ["pre", "in", "post"]) {
    const weekGames = WEEK_GAMES.map((g) => (g.home === "KC" ? { ...g, state } : g));
    const clientGames = gamesByTeam(weekGames);
    const serverGames = new Map<string, never>();
    for (const g of weekGames) {
      const row = { homeTeam: g.home, awayTeam: g.away, startTime: new Date(g.startTime), state: g.state } as never;
      serverGames.set(g.home, row);
      serverGames.set(g.away, row);
    }
    for (const type of ["PER_GAME", "FIRST_GAME_OF_WEEK", "SUNDAY_FIRST_GAME"]) {
      for (const off of [0, 30]) {
        const s = structuredClone(S);
        s.lineup.lockType = type as LeagueSettings["lineup"]["lockType"];
        s.lineup.lockOffsetMinutes = off;
        for (const team of teams) {
          for (const p of probes) {
            const t = new Date(p);
            const server = isLocked(team, serverGames, s, t);
            const client = clientLocked({ locked: false, nflTeam: team }, clientGames, s, t.getTime());
            // never unlocked on the client while the server is locked, never locked while the server is not
            assert.equal(client, server, `${type} +${off} ${team} ${state} @ ${p}`);
            // before the client's clock starts (hydration), only the game-state rule: never more than the server
            if (clientLocked({ locked: false, nflTeam: team }, clientGames, s, null)) {
              assert.ok(server, `${type} ${team} ${state} @ ${p}: locked before the clock, so the server locks too`);
              lockedByState++;
            }
            // the server's own verdict from its render always holds
            assert.equal(clientLocked({ locked: true, nflTeam: team }, clientGames, s, t.getTime()), true);
          }
        }
      }
    }
  }
  assert.ok(lockedByState > 0, "a PER_GAME game that is no longer pre locks without the clock");
});

test("lockGroups: one group per kickoff / one group / Thu–Sat then Sunday, in a non-Eastern timezone, with an offset", async () => {
  const { lockGroups } = await import("@/lib/team/week-sheet");
  const now = new Date("2026-11-27T12:00:00Z"); // after Thursday's game
  const per = lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("PER_GAME"), now);
  assert.deepEqual(
    per.map((g) => [g.label, g.who, g.locked]),
    [
      ["Thu 9:30 AM", "A. One", true],
      ["Sun 10:00 AM", "2 starters", false],
      ["Sun 1:25 PM", "D. Four", false],
      ["Sun 5:20 PM", "E. Five", false],
      ["Mon 5:15 PM", "F. Six", false],
    ],
  ); // the bye starter never locks under PER_GAME
  const perOff = lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("PER_GAME", 30), now);
  assert.equal(perOff[0]!.label, "Thu 9:00 AM");
  assert.equal(perOff[1]!.at, "2026-11-29T17:30:00.000Z");

  const first = lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("FIRST_GAME_OF_WEEK"), new Date("2026-11-25T00:00:00Z"));
  assert.deepEqual(first.map((g) => [g.label, g.who, g.locked]), [["Thu 9:30 AM", "7 starters", false]]);
  assert.equal(lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("FIRST_GAME_OF_WEEK", 30), now)[0]!.label, "Thu 9:00 AM");

  const sun = lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("SUNDAY_FIRST_GAME"), now);
  assert.deepEqual(
    sun.map((g) => [g.label, g.who, g.playerIds.length]),
    [
      ["Thu 9:30 AM", "A. One", 1],
      ["Sun 10:00 AM", "6 starters", 6], // Sunday night, Monday and the bye all lock at Sunday's first kickoff
    ],
  );
  const sunOff = lockGroups(WEEK_STARTERS, WEEK_GAMES, lockSettings("SUNDAY_FIRST_GAME", 30), now);
  assert.deepEqual(sunOff.map((g) => g.label), ["Thu 9:00 AM", "Sun 9:30 AM"]);
});

test("byesAhead covers the next two weeks (starters first) and weekSpan reads in the league timezone", async () => {
  const { byesAhead, weekSpan } = await import("@/lib/team/week-sheet");
  const rows = [
    { playerId: "a", short: "A. One", pos: "WR", byeWeeks: [13] },
    { playerId: "b", short: "B. Two", pos: "RB", byeWeeks: [13, 18] },
    { playerId: "c", short: "C. Three", pos: "TE", byeWeeks: [14] },
    { playerId: "d", short: "D. Four", pos: "QB", byeWeeks: [9] },
    { playerId: "x", short: "X. Gone", pos: "QB", byeWeeks: [13], rosterStatus: "GONE" },
  ];
  const ahead = byesAhead(rows, new Set(["b"]), 12);
  assert.deepEqual(
    ahead.map((w) => [w.week, w.players.map((p) => `${p.short}${p.starter ? "*" : ""}`)]),
    [
      [13, ["B. Two*", "A. One"]],
      [14, ["C. Three"]],
    ],
  );
  assert.deepEqual(byesAhead(rows, new Set(), 17, 2, 17), []); // past the last fantasy week
  assert.equal(weekSpan(WEEK_GAMES, "America/Los_Angeles"), "Nov 26 – Nov 30"); // Monday night is Nov 30 on the west coast
  assert.equal(weekSpan(WEEK_GAMES, "America/New_York"), "Nov 26 – Nov 30");
  assert.equal(weekSpan(WEEK_GAMES, "UTC"), "Nov 26 – Dec 1");
  assert.equal(weekSpan([], "UTC"), null);
});

test("lockFootnote: the three lock types, with and without an offset, and how changes save", async () => {
  const { lockFootnote, lockedReason } = await import("@/lib/team/week-sheet");
  assert.equal(lockFootnote(lockSettings("PER_GAME"), "auto"), "Changes save as you make them. Players lock at their game's kickoff.");
  assert.equal(lockFootnote(lockSettings("PER_GAME", 30), "batch"), "Commissioner mode: changes save when you tap Save. Players lock 30 minutes before their game's kickoff.");
  assert.equal(lockFootnote(lockSettings("FIRST_GAME_OF_WEEK"), "view"), "Your whole lineup locks at the week's first kickoff.");
  assert.equal(
    lockFootnote(lockSettings("FIRST_GAME_OF_WEEK", 30), "auto", { firstLock: "2026-11-26T17:00:00Z" }),
    "Changes save as you make them. Your whole lineup locks 30 minutes before the week's first kickoff (Thu 9:00 AM).",
  );
  assert.equal(lockFootnote(lockSettings("SUNDAY_FIRST_GAME"), "view"), "Thursday to Saturday players lock at their own kickoff; everyone else locks at Sunday's first kickoff.");
  assert.equal(
    lockFootnote(lockSettings("SUNDAY_FIRST_GAME", 1), "view"),
    "Thursday to Saturday players lock 1 minute before their own kickoff; everyone else locks 1 minute before Sunday's first kickoff.",
  );
  assert.equal(
    lockedReason({ short: "A. One", gameState: "in", kickoffLabel: "Thu 9:30 AM", slotLabel: "QB" }, 12, lockSettings("PER_GAME")),
    "His game started Thu 9:30 AM, so A. One stays at QB for the rest of Week 12. Lineups open again for Week 13.",
  );
  assert.match(lockedReason({ short: "Bears", gameState: "pre", kickoffLabel: null, slotLabel: "DEF", they: true }, 12, lockSettings("SUNDAY_FIRST_GAME")), /^Lineups locked at Sunday's first kickoff, so Bears stay at DEF/);
});

test("view columns per width tier, totals and the week phase; names and game lines", async () => {
  const { viewColumns, availableViews, viewTotalLabel, barTotals, weekPhase, shortName, lastName, gameText } = await import("@/lib/team/format");
  const money = { showSalary: true, showContracts: true };
  // phones: the row's own game picks the first column (OPRK before its kickoff, PTS after); PROJ is always second
  assert.deepEqual(viewColumns("overview", "pre", money), ["oprk", "proj"]);
  assert.deepEqual(viewColumns("overview", "live", money), ["pts", "proj"]);
  assert.deepEqual(viewColumns("overview", "final", money), ["pts", "proj"]);
  assert.deepEqual(viewColumns("stats", "live", money), ["avg", "last3"]);
  assert.deepEqual(viewColumns("contracts", "pre", money), ["salary", "yrs"]);
  assert.deepEqual(viewColumns("contracts", "pre", { showSalary: true, showContracts: false }), ["salary"]);
  assert.deepEqual(viewColumns("contracts", "pre", { showSalary: false, showContracts: false }), ["oprk", "proj"]); // falls back
  // md (768–1023): the week's pair + AVG and SEASON; Stats and Contracts stay pickable
  assert.deepEqual(viewColumns("overview", "pre", { ...money, tier: "md" }), ["oprk", "proj", "avg", "total"]);
  assert.deepEqual(viewColumns("overview", "live", { ...money, tier: "md" }), ["pts", "proj", "avg", "total"]);
  assert.deepEqual(viewColumns("stats", "pre", { ...money, tier: "md" }), ["avg", "last3", "total", "bye"]);
  assert.deepEqual(viewColumns("contracts", "pre", { ...money, tier: "md" }), ["salary", "yrs"]);
  // lg (1024–1279): six columns, PTS and PROJ first
  assert.deepEqual(viewColumns("overview", "pre", { ...money, tier: "lg" }), ["pts", "proj", "oprk", "avg", "last3", "total"]);
  assert.deepEqual(viewColumns("stats", "live", { ...money, tier: "lg" }), ["avg", "last3", "total", "bye"]);
  // xl (or the old `wide`): every column whatever the view
  assert.deepEqual(viewColumns("stats", "pre", { ...money, wide: true }), ["pts", "proj", "oprk", "avg", "last3", "total", "bye", "salary", "yrs"]);
  assert.deepEqual(viewColumns("overview", "pre", { ...money, tier: "xl" }), ["pts", "proj", "oprk", "avg", "last3", "total", "bye", "salary", "yrs"]);
  assert.deepEqual(viewColumns("overview", "live", { showSalary: false, showContracts: false, wide: true }), ["pts", "proj", "oprk", "avg", "last3", "total", "bye"]);
  assert.deepEqual(availableViews({ showSalary: false, showContracts: false }), ["overview", "stats"]);
  assert.equal(viewTotalLabel("overview", "pre", money), "PROJ");
  assert.equal(viewTotalLabel("overview", "live", money), "PTS");
  assert.equal(viewTotalLabel("stats", "pre", money), "AVG");
  assert.equal(viewTotalLabel("contracts", "pre", money), "SALARY");
  // the Starters bar: PROJ before kickoff, PTS · PROJ while live, PTS once final (I-013)
  const tot = { pts: 15.3, proj: 134, avg: 101.2, salary: 212 };
  assert.deepEqual(barTotals("overview", "pre", money, tot), [{ label: "Proj", value: "134.0" }]);
  assert.deepEqual(barTotals("overview", "live", money, tot), [{ label: "Pts", value: "15.30" }, { label: "Proj", value: "134.0" }]);
  assert.deepEqual(barTotals("overview", "final", money, tot), [{ label: "Pts", value: "15.30" }]);
  assert.deepEqual(barTotals("stats", "live", money, tot), [{ label: "Avg", value: "101.2" }]);
  assert.deepEqual(barTotals("contracts", "pre", money, tot), [{ label: "Salary", value: "$212" }]);
  assert.deepEqual(barTotals("contracts", "pre", { showSalary: false }, tot), [{ label: "Proj", value: "134.0" }]);
  assert.equal(weekPhase(["pre", "bye", "pre"]), "pre");
  assert.equal(weekPhase(["post", "in", "pre"]), "live");
  assert.equal(weekPhase(["post", "bye", "post"]), "final");
  assert.equal(shortName("Avery Fakename Jr."), "A. Fakename Jr.");
  assert.equal(lastName("Avery Fakename Jr."), "Fakename Jr.");
  assert.equal(lastName("Avery Fakename"), "Fakename");
  assert.equal(shortName("Chicago Bears", "DEF"), "Chicago Bears");
  assert.equal(gameText({ opp: "vs DAL", oppTeam: "DAL", status: "Sun 1:00 PM", score: null, result: null, state: "pre" }).text, "vs DAL Sun 1:00 PM");
  assert.deepEqual(gameText({ opp: "vs NO", oppTeam: "NO", status: "Q3 8:17", score: "21–17", result: null, state: "in" }), { text: "● Q3 8:17 · 21–17 vs NO", live: true });
  assert.equal(gameText({ opp: "@DEN", oppTeam: "DEN", status: "Final", score: "W 27–24", result: "W", state: "post" }).text, "W 27–24 @DEN · Final");
});

test("gameLine: a kickoff whose time isn't set yet reads 'Sun TBD', never a made-up 12:00 AM", async () => {
  const { gameLine } = await import("@/lib/team/format");
  const game = (startTime: string, statusDetail: string | null) => ({ homeTeam: "AAA", awayTeam: "BBB", startTime, state: "pre", statusDetail, homeScore: 0, awayScore: 0 });
  // the feed parks an unscheduled game at midnight US Eastern; its day is the feed's own, whatever the league's zone
  assert.equal(gameLine(game("2026-12-27T05:00:00.000Z", "TBD"), "AAA", "America/Los_Angeles").status, "Sun TBD");
  assert.equal(gameLine(game("2026-12-27T05:00:00.000Z", null), "BBB", "America/New_York").status, "Sun TBD");
  assert.equal(gameLine(game("2026-12-27T05:00:00.000Z", null), "BBB", "America/New_York").opp, "@ AAA");
  // a set time is shown in the league timezone
  assert.equal(gameLine(game("2026-12-27T18:00:00.000Z", "12/27 - 1:00 PM EST"), "AAA", "America/Chicago").status, "Sun 12:00 PM");
  assert.equal(gameLine(game("2026-12-27T18:00:00.000Z", null), "AAA", "America/New_York").status, "Sun 1:00 PM");
});

test("team sub-page helpers: /teams view and sort, transaction words, season spans, pick slots", async () => {
  const { teamsView, teamsViewOptions, sortTeams, txLabel, seasonSpan, pickSlotLabel } = await import("@/lib/team/subpages");
  const on = { capOn: true, budgetOn: true };
  assert.equal(teamsView("cap", on), "cap");
  assert.equal(teamsView("fab", on), "budget"); // old links
  assert.equal(teamsView("budget", { capOn: true, budgetOn: false }), "standings");
  assert.equal(teamsView("cap", { capOn: false, budgetOn: true }), "standings");
  assert.equal(teamsView(undefined, on), "standings");
  assert.deepEqual(teamsViewOptions(on).map((o) => o.label), ["Standings", "Cap Room", "Waiver Budget"]);
  assert.deepEqual(teamsViewOptions({ capOn: false, budgetOn: false }).map((o) => o.key), ["standings"]);
  const t = (name: string, rank: number | null, capSpace: number | null, faab: number | null, faabUnknown = false) => ({ team: { name }, rank, capSpace, faab, faabUnknown });
  const teams = [t("Team A", 3, 10, 50), t("Team B", 1, 40, null, true), t("Team C", 2, 10, 80), t("Team D", null, 5, 80)];
  assert.deepEqual(sortTeams(teams, "standings").map((x) => x.team.name), ["Team B", "Team C", "Team A", "Team D"]);
  assert.deepEqual(sortTeams(teams, "cap").map((x) => x.team.name), ["Team B", "Team C", "Team A", "Team D"]);
  assert.deepEqual(sortTeams(teams, "budget").map((x) => x.team.name), ["Team C", "Team D", "Team A", "Team B"]);
  assert.deepEqual(txLabel("WAIVER"), { label: "Claim", tone: "green" });
  assert.deepEqual(txLabel("DROP"), { label: "Drop", tone: "red" });
  assert.equal(txLabel("ROOKIE_DRAFT").label, "Draft");
  assert.deepEqual(txLabel("SOME_NEW_TYPE"), { label: "Some new type", tone: "neutral" });
  assert.equal(seasonSpan([]), "");
  assert.equal(seasonSpan([2026]), "2026");
  assert.equal(seasonSpan([2026, 2027, 2028]), "2026–2028");
  assert.equal(pickSlotLabel(1, 4), "1.04");
  assert.equal(pickSlotLabel(2, 12), "2.12");
  assert.equal(pickSlotLabel(3, null), "Rd 3");
});

// ───────────────────────────── Stage-2 fix round: rules the server and the client must agree on ─────────────────────────────

test("empty-slot rule mirrors saveLineupAction: an open hole refuses unrelated moves, filling it is allowed", async () => {
  const { emptyRuleCheck, moveOptions, fillableEmptySlots, applyFix } = await import("@/lib/team/lineup-model");
  const id = (s: { key: string; index: number }) => `${s.key}#${s.index}`;
  const players = baseRoster();
  const off = { roster: { allowEmptyStarterSlots: false } };
  // a WR spot already open (a drop / an IR move): wr2 sits on the bench and could fill it
  const a = { ...baseAssign(), "WR#1": null };
  assert.deepEqual(fillableEmptySlots(a, slots, players).map(id), ["WR#1"]);
  // an unrelated swap leaves the hole → refused (the action would refuse the save), naming the spot
  const swap = { ...a, "QB#0": "qb2", "SFLEX#0": "qb1" };
  const r = emptyRuleCheck(a, swap, slots, players, off);
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.reason, /^Fill your WR spot first/);
  // filling the hole is allowed
  assert.deepEqual(emptyRuleCheck(a, applyFix(a, "WR#1", "wr4"), slots, players, off), { ok: true });
  // every option the Move sheet offers as allowed is a lineup the action accepts (no fillable empty slot)
  for (const pid of ["qb1", "qb2", "rb1", "rb3", "wr1", "wr2", "wr4", "te1", "k1"]) {
    const m = moveOptions(a, slots, players, pid, off);
    for (const o of [...m.startInstead, ...m.spots, ...(m.bench ? [m.bench] : [])])
      if (o.avail.ok) assert.equal(fillableEmptySlots(o.next, slots, players).length, 0, `an allowed option for ${pid} leaves a hole`);
  }
  // two holes: filling one still leaves the other → refused, with the spot still open
  const two = { ...a, "TE#0": null };
  const r2 = emptyRuleCheck(two, applyFix(two, "WR#1", "wr4"), slots, players, off);
  assert.equal(r2.ok, false);
  assert.match(r2.ok ? "" : r2.reason, /TE spot would still be empty/);
  // the league allows empty spots: anything goes
  assert.deepEqual(emptyRuleCheck(a, swap, slots, players, { roster: { allowEmptyStarterSlots: true } }), { ok: true });
});

test("commissioner batch save: moves staged while the save was in flight stay staged", async () => {
  const { batchInit, batchSaveDone, batchChanges } = await import("@/lib/team/save-mode");
  const A0 = baseAssign();
  const A1 = { ...A0, "WR#2": "wr4" };
  const A2 = { ...A1, "QB#0": "qb2", "SFLEX#0": "qb1" };
  // Save sent A1; while it was in flight the commissioner staged one more move (A2)
  const inFlight = { ...batchInit(A0), staged: A2, saving: true };
  const done = batchSaveDone(inFlight, A1);
  assert.equal(done.saving, false);
  assert.equal(done.saved, A1);
  assert.equal(done.staged, A2);
  assert.equal(batchChanges(done), 2); // only the later move is left to save
  assert.equal(batchChanges(batchSaveDone({ ...inFlight, staged: A1 }, A1)), 0);
});

test("SUNDAY_FIRST_GAME: a Saturday-night game (Sunday in UTC) locks on its own; Sunday's lock is the Sunday kickoff", async () => {
  const { lockAtFor, isNflSunday } = await import("@/lib/team/week-sheet");
  const { isLocked } = await import("@/lib/lineup");
  // Saturday 8:15 PM US Eastern = 01:15 UTC on Sunday; Sunday 1:00 PM US Eastern = 18:00 UTC
  const sat = { home: "AAA", away: "BBB", startTime: "2026-12-20T01:15:00.000Z", state: "pre" };
  const sun = { home: "CCC", away: "DDD", startTime: "2026-12-20T18:00:00.000Z", state: "pre" };
  assert.equal(isNflSunday(sat.startTime), false);
  assert.equal(isNflSunday(sun.startTime), true);
  const rule = { lineup: { lockType: "SUNDAY_FIRST_GAME", lockOffsetMinutes: 0 } };
  assert.equal(lockAtFor("AAA", [sat, sun], rule)?.toISOString(), sat.startTime); // his own kickoff
  assert.equal(lockAtFor("CCC", [sat, sun], rule)?.toISOString(), sun.startTime);
  assert.equal(lockAtFor("ZZZ", [sat, sun], rule)?.toISOString(), sun.startTime); // a bye locks with Sunday, not Saturday night
  const st = structuredClone(S);
  st.lineup.lockType = "SUNDAY_FIRST_GAME";
  st.lineup.lockOffsetMinutes = 0;
  const g = (x: typeof sat) => ({ homeTeam: x.home, awayTeam: x.away, startTime: new Date(x.startTime), state: "pre" }) as unknown as import("@prisma/client").NflGame;
  const games = new Map([["AAA", g(sat)], ["BBB", g(sat)], ["CCC", g(sun)], ["DDD", g(sun)]]);
  const t = new Date("2026-12-20T02:00:00Z"); // the Saturday game is on
  assert.equal(isLocked("AAA", games, st, t), true);
  assert.equal(isLocked("CCC", games, st, t), false);
  assert.equal(isLocked(null, games, st, t), false);
  assert.equal(isLocked("CCC", games, st, new Date("2026-12-20T18:00:00Z")), true);
});
