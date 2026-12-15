import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, deepMerge, type LeagueSettings } from "@/lib/settings/schema";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import {
  acquisitionLimitError,
  acquisitionMode,
  byeWeeksByTeam,
  compareValues,
  deadMoneyPreview,
  effectiveInjury,
  espnIdFromUrl,
  fantasyPositionsFor,
  gameResult,
  injuryGroup,
  injurySeverity,
  isGameLocked,
  isInjuryText,
  lastNAverage,
  minimumBid,
  nameKey,
  normalizeInjuryStatus,
  opponentLabel,
  parsePositionFilter,
  parseTimeframe,
  perGame,
  positionFilterOptions,
  rankOf,
  rawPositionsFor,
  restOfSeasonFrom,
  signingSalary,
  signingYears,
  statColumnsFor,
  sumStats,
  teamSpread,
  validateBid,
  bidStep,
  AUCTION_POOL_REASON,
  auctionPoolDetail,
  auctionPoolHold,
  freeAgentGameLocked,
  isRolloverRelease,
  isUndroppable,
  pendingClaimLimitError,
  readdCooldownUntil,
  sortGameSections,
} from "@/lib/players/logic";
import { NEAR_DUPLICATE_MS, groupStories, nearDuplicateStories, storyWords, wordOverlap, type GroupableStory } from "@/lib/players/news-text";

const S = DEFAULT_SETTINGS;
const withSettings = (patch: unknown): LeagueSettings => deepMerge(DEFAULT_SETTINGS, patch);

test("position filters respect IDP setting", () => {
  assert.deepEqual(positionFilterOptions(S), ["ALL", "QB", "RB", "WR", "TE", "FLEX", "K", "DEF"]);
  const idp = withSettings({ roster: { idpEnabled: true } });
  assert.ok(positionFilterOptions(idp).includes("LB"));
  assert.equal(parsePositionFilter("lb", S), "ALL");
  assert.equal(parsePositionFilter("lb", idp), "LB");
  assert.equal(parsePositionFilter("dst", S), "DEF");
  assert.deepEqual(fantasyPositionsFor("FLEX", S), ["RB", "WR", "TE"]);
  assert.ok(rawPositionsFor("DB", idp).includes("CB"));
  assert.ok(!rawPositionsFor("ALL", S).includes("CB"));
  assert.ok(rawPositionsFor("ALL", idp).includes("CB"));
  assert.equal(statColumnsFor("LB")[0], "idp_tkl_solo");
  assert.ok(statColumnsFor("QB").includes("pass_yd"));
});

test("timeframe parsing and ROS start week", () => {
  assert.equal(parseTimeframe("ros"), "ros");
  assert.equal(parseTimeframe("bogus"), "season");
  assert.equal(restOfSeasonFrom(11, true, 17), 11);
  assert.equal(restOfSeasonFrom(11, false, 17), 12);
  assert.equal(restOfSeasonFrom(17, false, 17), 17);
});

test("stat aggregation helpers", () => {
  const t = sumStats([{ rec: 5, rec_yd: 60 }, { rec: 3, rec_yd: 40, rec_td: 1 }, null]);
  assert.deepEqual(t, { rec: 8, rec_yd: 100, rec_td: 1 });
  assert.deepEqual(perGame(t, 2), { rec: 4, rec_yd: 50, rec_td: 0.5 });
  assert.deepEqual(perGame(t, 0), {});
  assert.equal(lastNAverage(new Map([[1, 10], [2, 20], [3, 30], [5, 0]]), [1, 2, 3, 5], 3), round2((20 + 30 + 0) / 3));
  assert.equal(lastNAverage({}, [], 3), 0);
  assert.equal(rankOf(20, [30, 20, 20, 10]), 2);
});

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

test("bye weeks only count weeks that have games", () => {
  const games = [
    { week: 1, homeTeam: "KC", awayTeam: "BUF" },
    { week: 1, homeTeam: "DAL", awayTeam: "NYG" },
    { week: 2, homeTeam: "KC", awayTeam: "DAL" },
    { week: 3, homeTeam: "BUF", awayTeam: "NYG" },
  ];
  const byes = byeWeeksByTeam(games);
  assert.deepEqual(byes.get("KC"), [3]);
  assert.deepEqual(byes.get("BUF"), [2]);
  assert.deepEqual(byes.get("NYG"), [2]);
  assert.deepEqual(byes.get("DAL"), [3]);
});

test("opponent, result and spread labels", () => {
  const g = { homeTeam: "KC", awayTeam: "ARI", homeScore: 34, awayScore: 7, state: "post", spread: -6.5 };
  assert.equal(opponentLabel("ARI", g).label, "@ KC");
  assert.equal(opponentLabel("KC", g).label, "vs ARI");
  // scores read with an en dash (P8.11), like every score and record on the site
  assert.equal(gameResult("KC", g), "W 34–7");
  assert.equal(gameResult("ARI", g), "L 7–34");
  assert.equal(gameResult("KC", { ...g, awayScore: 34 }), "T 34–34");
  assert.equal(gameResult("ARI", { ...g, state: "in" }), null);
  assert.equal(teamSpread("KC", g), "-6.5");
  assert.equal(teamSpread("ARI", g), "+6.5");
  assert.equal(teamSpread("ARI", { ...g, spread: 0 }), "PK");
  assert.equal(teamSpread("ARI", { ...g, spread: null }), null);
});

// Wednesday 3am New York processing (DEFAULT_SETTINGS)
const now = new Date("2026-11-24T15:00:00Z"); // Tue 10am ET
const runs = (from: Date) => nextWaiverRun(S, from);

test("free agents with continuous free agency are immediate adds", () => {
  const m = acquisitionMode({ settings: S, phase: "REGULAR", waiverClearsAt: null, gameStarted: false, now, nextRun: runs });
  assert.deepEqual(m, { kind: "add" });
});

test("game-locked free agents become claims processed at the next run", () => {
  const m = acquisitionMode({ settings: S, phase: "REGULAR", waiverClearsAt: null, gameStarted: true, now, nextRun: runs });
  assert.equal(m.kind, "claim");
  if (m.kind === "claim") assert.equal(m.processAt.toISOString(), "2026-11-25T08:00:00.000Z"); // Wed 3am ET
  const noLock = withSettings({ waivers: { lockPlayersAfterGameStart: false } });
  assert.equal(acquisitionMode({ settings: noLock, phase: "REGULAR", waiverClearsAt: null, gameStarted: true, now, nextRun: (f) => nextWaiverRun(noLock, f) }).kind, "add");
});

test("players on waivers are claimed for the first run after they clear", () => {
  const clears = new Date("2026-11-26T15:00:00Z"); // Thu
  const m = acquisitionMode({ settings: S, phase: "REGULAR", waiverClearsAt: clears, gameStarted: false, now, nextRun: runs });
  assert.equal(m.kind, "claim");
  if (m.kind === "claim") assert.equal(m.processAt.toISOString(), "2026-12-02T08:00:00.000Z"); // following Wed
  const atRun = new Date("2026-11-25T08:00:00Z");
  const m2 = acquisitionMode({ settings: S, phase: "REGULAR", waiverClearsAt: atRun, gameStarted: false, now, nextRun: runs });
  if (m2.kind === "claim") assert.equal(m2.processAt.toISOString(), "2026-11-25T08:00:00.000Z");
  else assert.fail("expected claim");
});

test("game lock lasts until the next waiver run after kickoff", () => {
  const thu = { startTime: new Date("2026-11-20T01:15:00Z"), state: "post" };
  const lastRunBefore = new Date("2026-11-18T08:00:00Z");
  const lastRunAfter = new Date("2026-11-25T08:00:00Z");
  const t = new Date("2026-11-24T15:00:00Z");
  assert.equal(isGameLocked(thu, S, t, lastRunBefore), true);
  assert.equal(isGameLocked(thu, S, new Date("2026-11-25T15:00:00Z"), lastRunAfter), false);
  assert.equal(isGameLocked({ startTime: new Date("2026-11-30T18:00:00Z"), state: "pre" }, S, t, lastRunBefore), false);
  assert.equal(isGameLocked(null, S, t, lastRunBefore), false);
  // no waiver runs: locked only while live
  assert.equal(isGameLocked({ ...thu, state: "in" }, S, t, null), true);
  assert.equal(isGameLocked(thu, S, t, null), false);
  assert.equal(isGameLocked(thu, withSettings({ waivers: { lockPlayersAfterGameStart: false } }), t, lastRunBefore), false);
});

test("leagues without continuous free agency require claims; FFA does not", () => {
  const noCfa = withSettings({ waivers: { continuousFreeAgency: false } });
  assert.equal(acquisitionMode({ settings: noCfa, phase: "REGULAR", waiverClearsAt: null, gameStarted: false, now, nextRun: (f) => nextWaiverRun(noCfa, f) }).kind, "claim");
  const ffa = withSettings({ waivers: { type: "FREE_FOR_ALL", continuousFreeAgency: false } });
  assert.equal(acquisitionMode({ settings: ffa, phase: "REGULAR", waiverClearsAt: null, gameStarted: false, now, nextRun: (f) => nextWaiverRun(ffa, f) }).kind, "add");
  const noDays = withSettings({ waivers: { processDays: [] } });
  const m = acquisitionMode({ settings: noDays, phase: "REGULAR", waiverClearsAt: null, gameStarted: true, now, nextRun: (f) => nextWaiverRun(noDays, f) });
  assert.equal(m.kind, "blocked");
});

test("playoff roster lock and offseason rules", () => {
  const locked = withSettings({ playoffs: { lockRostersInPlayoffs: true } });
  assert.equal(acquisitionMode({ settings: locked, phase: "PLAYOFFS", waiverClearsAt: null, gameStarted: false, now, nextRun: runs }).kind, "blocked");
  assert.equal(acquisitionMode({ settings: S, phase: "OFFSEASON", waiverClearsAt: new Date(now.getTime() + 3600_000), gameStarted: true, now, nextRun: runs }).kind, "add");
  const offW = withSettings({ waivers: { offseasonWaivers: true } });
  assert.equal(acquisitionMode({ settings: offW, phase: "OFFSEASON", waiverClearsAt: new Date(now.getTime() + 3600_000), gameStarted: false, now, nextRun: (f) => nextWaiverRun(offW, f) }).kind, "claim");
});

test("signing salary and contract years follow waiver settings", () => {
  assert.equal(signingSalary(S, 25), S.salaryCap.minSalary);
  const bidSal = withSettings({ waivers: { salaryEqualsBid: true, salaryMultiplier: 0.5 }, salaryCap: { minSalary: 2 } });
  assert.equal(signingSalary(bidSal, 25), 13); // round(12.5)
  assert.equal(signingSalary(bidSal, 1), 2); // floor at minSalary
  const capped = withSettings({ waivers: { salaryEqualsBid: true }, salaryCap: { maxSalary: 20 } });
  assert.equal(signingSalary(capped, 50), 20);
  assert.equal(signingYears(S), 1);
  assert.equal(signingYears(withSettings({ waivers: { signedContractYears: 3 } })), 3);
  assert.equal(signingYears(withSettings({ waivers: { signedContractYears: 9 } })), S.contracts.maxYears);
  assert.equal(signingYears(withSettings({ contracts: { enabled: false }, waivers: { signedContractYears: 3 } })), 1);
});

test("bid validation", () => {
  assert.equal(minimumBid(S), 0);
  assert.equal(validateBid(S, 0, 50), null);
  assert.match(validateBid(S, 51, 50)!, /only have \$50/);
  assert.match(validateBid(S, 1.5, 50)!, /whole number/);
  const noZero = withSettings({ waivers: { allowZeroBids: false, minBid: 0 } });
  assert.equal(minimumBid(noZero), 1);
  assert.match(validateBid(noZero, 0, 50)!, /minimum bid is \$1/);
});

test("dead money preview mirrors roster-ops", () => {
  // 50% current, 25% each future year
  assert.deepEqual(deadMoneyPreview({ salary: 40, contractYears: 3 }, S, 2026, 11), [
    { season: 2026, amount: 20 },
    { season: 2027, amount: 10 },
    { season: 2028, amount: 10 },
  ]);
  assert.deepEqual(deadMoneyPreview({ salary: 1, contractYears: 2 }, S, 2026, 11), []); // min salary
  const exempt = withSettings({ salaryCap: { deadMoney: { rookieContractsExempt: true } } });
  assert.deepEqual(deadMoneyPreview({ salary: 10, contractYears: 3, isRookieContract: true }, exempt, 2026, 11), []);
  const early = withSettings({ salaryCap: { deadMoney: { waivedInSeasonBeforeWeek: 3 } } });
  assert.deepEqual(deadMoneyPreview({ salary: 10, contractYears: 1 }, early, 2026, 2), []);
  assert.deepEqual(deadMoneyPreview({ salary: 10, contractYears: 1 }, withSettings({ salaryCap: { deadMoney: { enabled: false } } }), 2026, 5), []);
});

test("acquisition limits", () => {
  assert.equal(acquisitionLimitError(S, 99, 99), null);
  const lim = withSettings({ waivers: { maxAcquisitionsPerWeek: 2, maxAcquisitionsPerSeason: 10 } });
  assert.equal(acquisitionLimitError(lim, 1, 5), null);
  assert.match(acquisitionLimitError(lim, 2, 5)!, /Weekly/);
  assert.match(acquisitionLimitError(lim, 0, 10)!, /Season/);
});

test("injury status normalization, severity and groups", () => {
  assert.equal(normalizeInjuryStatus("Injured Reserve"), "IR");
  assert.equal(normalizeInjuryStatus("out"), "Out");
  assert.equal(normalizeInjuryStatus("Q"), "Questionable");
  assert.equal(normalizeInjuryStatus("Active"), "Active");
  assert.equal(normalizeInjuryStatus(null), "Active");
  assert.ok(injurySeverity("IR") > injurySeverity("Out"));
  assert.ok(injurySeverity("Out") > injurySeverity("Doubtful"));
  assert.ok(injurySeverity("Doubtful") > injurySeverity("Questionable"));
  assert.equal(injurySeverity("Active"), 0);
  assert.equal(injuryGroup("Injured Reserve"), "IR");
  assert.equal(injuryGroup("PUP"), "IR");
  assert.equal(injuryGroup("Sus"), "OTHER");
});

test("effective injury prefers a recent ESPN report", () => {
  const n = new Date("2026-11-24T12:00:00Z");
  const p = { injuryStatus: "Questionable", injuryBodyPart: "Knee", injuryNotes: null };
  const rep = { status: "Out", bodyPart: "Knee (sprain)", shortComment: "Ruled out", longComment: null, returnDate: null, reportedAt: new Date("2026-11-23T12:00:00Z") };
  assert.equal(effectiveInjury(p, rep, n).status, "Out");
  // the record's change is known and older than the report: the report wins, even when it clears the player
  assert.equal(effectiveInjury(p, { ...rep, status: "Active", sleeperAt: new Date("2026-11-20T12:00:00Z") }, n).status, null);
  assert.equal(effectiveInjury(p, { ...rep, reportedAt: new Date("2026-08-01T00:00:00Z") }, n).status, "Questionable");
  assert.equal(effectiveInjury(p, null, n).source, "SLEEPER");
  assert.equal(effectiveInjury({ injuryStatus: null }, null, n).status, null);
});

test("effective injury: the newer source wins, in both orders", () => {
  const n = new Date("2026-11-24T12:00:00Z");
  const out = { injuryStatus: "Out", injuryBodyPart: "Ankle", injuryNotes: null };
  const espnQ = { status: "Questionable", bodyPart: "Ankle", shortComment: "Limited Thursday", longComment: null, returnDate: null, reportedAt: new Date("2026-11-19T12:00:00Z"), source: "ESPN" };
  // the record turned Out today, after the 5-day-old report (its SLEEPER row is the newest row)
  const sleeperRow = { status: "Out", bodyPart: "Ankle", shortComment: null, longComment: null, returnDate: null, reportedAt: new Date("2026-11-24T08:00:00Z"), source: "SLEEPER", sleeperAt: new Date("2026-11-24T08:00:00Z") };
  assert.deepEqual([effectiveInjury(out, sleeperRow, n).status, effectiveInjury(out, sleeperRow, n).source], ["Out", "SLEEPER"]);
  // …and the other way round: the report came after the record's last change
  const q = { injuryStatus: "Questionable", injuryBodyPart: null, injuryNotes: null };
  const espnOut = { ...espnQ, status: "Out", reportedAt: new Date("2026-11-24T10:00:00Z"), sleeperAt: new Date("2026-11-20T08:00:00Z") };
  assert.deepEqual([effectiveInjury(q, espnOut, n).status, effectiveInjury(q, espnOut, n).source], ["Out", "ESPN"]);
  assert.equal(effectiveInjury(out, { ...espnQ, sleeperAt: new Date("2026-11-10T08:00:00Z") }, n).status, "Questionable", "an older record change loses");
});

test("effective injury: sources that conflict with an unknown record age never hide an out player", () => {
  const n = new Date("2026-11-24T12:00:00Z");
  const espn = (status: string) => ({ status, bodyPart: null, shortComment: null, longComment: null, returnDate: null, reportedAt: new Date("2026-11-19T12:00:00Z"), source: "ESPN", sleeperAt: null });
  // record Out, feed Questionable / Active: Out
  assert.equal(effectiveInjury({ injuryStatus: "Out" }, espn("Questionable"), n).status, "Out");
  assert.equal(effectiveInjury({ injuryStatus: "Out" }, espn("Active"), n).status, "Out");
  // feed Out, record healthy: Out
  assert.equal(effectiveInjury({ injuryStatus: null }, espn("Out"), n).status, "Out");
  // same status: the feed (it has the details)
  assert.equal(effectiveInjury({ injuryStatus: "Q" }, espn("Questionable"), n).source, "ESPN");
  // IR beats Out
  assert.equal(effectiveInjury({ injuryStatus: "IR" }, espn("Out"), n).status, "IR");
});

test("injury text heuristic", () => {
  assert.ok(isInjuryText("Rams TE Terrance Ferguson needs season-ending ankle surgery"));
  assert.ok(isInjuryText("Darnold (quadriceps/ribs) was suited up for Monday's practice"));
  assert.ok(isInjuryText("Love (back) did not practice Wednesday"));
  assert.ok(isInjuryText("Commanders RB activated from IR ahead of MNF"));
  assert.ok(!isInjuryText("Fantasy football trade deadline: 7 players to trade for, 5 to trade away"));
  assert.ok(!isInjuryText("Back-to-back wins have the Giants feeling good"));
  assert.ok(!isInjuryText("Cardinals fire DC Nick Rallis; Teryl Austin takes over"));
});

test("name keys and ESPN ids", () => {
  assert.equal(nameKey("Travis Etienne Jr."), "travisetienne");
  assert.equal(nameKey("Travis Etienne"), "travisetienne");
  assert.equal(nameKey("Ja'Marr Chase"), "jamarrchase");
  assert.equal(nameKey("D.J. Moore"), "djmoore");
  assert.equal(nameKey("Greg Newsome II"), "gregnewsome");
  assert.equal(nameKey("Jacory Croskey-Merritt"), "jacorycroskeymerritt");
  assert.equal(espnIdFromUrl("https://www.espn.com/nfl/player/_/id/4362628/jamarr-chase"), "4362628");
  assert.equal(espnIdFromUrl("https://www.espn.com/nfl/team/_/name/sea"), null);
});

test("compareValues keeps nulls last in both directions", () => {
  const vals = [3, null, 1, 2];
  assert.deepEqual([...vals].sort((a, b) => compareValues(a, b, "asc")), [1, 2, 3, null]);
  assert.deepEqual([...vals].sort((a, b) => compareValues(a, b, "desc")), [3, 2, 1, null]);
  assert.deepEqual(["b", null, "a"].sort((a, b) => compareValues(a, b, "asc")), ["a", "b", null]);
});

test("player filters parse from and serialize to the URL", async () => {
  const { parsePlayerFilters, filtersToQuery, sortHref, playersHref, DEFAULT_FILTERS } = await import("@/lib/players/filters");
  assert.deepEqual(parsePlayerFilters({}, S), DEFAULT_FILTERS);
  assert.equal(filtersToQuery(DEFAULT_FILTERS), "");
  const f = parsePlayerFilters({ pos: "wr", status: "team:abc123", nfl: "kc", health: "injured", rookies: "1", q: " chase ", tf: "week", wk: "3", sort: "stat:rec_yd", page: "2" }, S);
  assert.equal(f.pos, "WR");
  assert.equal(f.status, "team");
  assert.equal(f.owner, "abc123");
  assert.equal(f.nfl, "KC");
  assert.equal(f.q, "chase");
  assert.equal(f.wk, 3);
  assert.equal(f.dir, "desc");
  assert.equal(f.page, 2);
  const again = parsePlayerFilters(Object.fromEntries(new URLSearchParams(filtersToQuery(f).slice(1))), S);
  assert.deepEqual(again, f);
  // invalid values fall back to defaults
  const bad = parsePlayerFilters({ sort: "stat:nope", page: "-4", tf: "x", status: "bogus", nfl: "toolong" }, S);
  assert.equal(bad.sort, "pts");
  assert.equal(bad.page, 1);
  assert.equal(bad.tf, "season");
  assert.equal(bad.status, "all");
  assert.equal(bad.nfl, null);
  // sorting: same column flips, new column takes its default direction; page resets
  assert.equal(sortHref({ ...DEFAULT_FILTERS, page: 3 }, "pts"), "/research/stats?dir=asc");
  assert.equal(sortHref(DEFAULT_FILTERS, "name"), "/research/stats?sort=name");
  assert.equal(playersHref(DEFAULT_FILTERS, { status: "available" }), "/research/stats?status=available");
});

test("practice participation from report notes and stat labels", async () => {
  const { practiceFromText, statLabel } = await import("@/lib/players/logic");
  const { STAT_BY_KEY } = await import("@/lib/settings/stat-catalog");
  assert.equal(practiceFromText("Ferguson (knee/ankle) was listed as a non-participant on Monday's practice estimate."), "DNP");
  assert.equal(practiceFromText("Kincaid (thumb/ankle) was listed as a limited participant on Monday's practice estimate."), "LP");
  assert.equal(practiceFromText("He was a full participant Thursday."), "FP");
  assert.equal(practiceFromText("Coach said he is day-to-day."), null);
  assert.equal(statLabel("rec_yd", STAT_BY_KEY.rec_yd), "Rec Yds");
  assert.equal(statLabel("rush_td", STAT_BY_KEY.rush_td), "Rush TD");
  assert.equal(statLabel("rec", STAT_BY_KEY.rec), "Rec");
  assert.equal(statLabel("rec_tgt", STAT_BY_KEY.rec_tgt), "Tgt");
  assert.equal(statLabel("fgm", STAT_BY_KEY.fgm), "FGM");
});

test("kickoff labels in the league time zone", async () => {
  const { fmtKickoff, fmtWeekday } = await import("@/lib/players/format");
  assert.equal(fmtKickoff("2026-11-29T18:00:00Z", "America/New_York"), "Sun 1:00 PM");
  assert.equal(fmtKickoff("2026-12-20T05:00:00Z", "America/New_York"), "Sun · TBD");
  assert.equal(fmtWeekday("2026-11-25T08:00:00Z", "America/New_York"), "Wed");
});

test("commissioner add freeze, team blocks and FAB-only playoffs", () => {
  const frozen = withSettings({ waivers: { disableAdds: true } });
  const f = acquisitionMode({ settings: frozen, phase: "REGULAR", waiverClearsAt: null, gameStarted: false, now, nextRun: (x) => nextWaiverRun(frozen, x) });
  assert.equal(f.kind, "blocked");
  if (f.kind === "blocked") assert.match(f.reason, /frozen/);
  const b = acquisitionMode({ settings: S, phase: "REGULAR", blockedReason: "Teams eliminated from the playoffs can't add players.", waiverClearsAt: null, gameStarted: false, now, nextRun: runs });
  assert.deepEqual(b, { kind: "blocked", reason: "Teams eliminated from the playoffs can't add players." });
  const fabOnly = withSettings({ waivers: { playoffMode: "FAB_ONLY" } });
  const p = acquisitionMode({ settings: fabOnly, phase: "PLAYOFFS", waiverClearsAt: null, gameStarted: false, now, nextRun: (x) => nextWaiverRun(fabOnly, x) });
  assert.equal(p.kind, "claim");
  if (p.kind === "claim") assert.match(p.reason, /Playoff/);
  // regular season with the same setting: still continuous free agency
  assert.equal(acquisitionMode({ settings: fabOnly, phase: "REGULAR", waiverClearsAt: null, gameStarted: false, now, nextRun: runs }).kind, "add");
});

test("bid increments", () => {
  const five = withSettings({ waivers: { bidIncrement: 5 } });
  assert.equal(bidStep(five), 5);
  assert.equal(bidStep(withSettings({ waivers: { bidIncrement: 0 } })), 1);
  assert.equal(validateBid(five, 10, 50), null);
  assert.equal(validateBid(five, 0, 50), null);
  assert.match(validateBid(five, 7, 50)!, /\$5 increments/);
});

test("re-add cooldown only applies to the team that dropped the player", () => {
  const cd = withSettings({ waivers: { dropCooldownHours: 24 } });
  const dropped = { lastDroppedById: "teamA", lastDroppedAt: new Date(now.getTime() - 5 * 3600_000) };
  assert.equal(readdCooldownUntil(cd, dropped, "teamA", now)?.toISOString(), new Date(dropped.lastDroppedAt.getTime() + 24 * 3600_000).toISOString());
  assert.equal(readdCooldownUntil(cd, dropped, "teamB", now), null);
  assert.equal(readdCooldownUntil(cd, { ...dropped, lastDroppedAt: new Date(now.getTime() - 25 * 3600_000) }, "teamA", now), null);
  assert.equal(readdCooldownUntil(S, dropped, "teamA", now), null); // 0 hours = off
  assert.equal(readdCooldownUntil(cd, null, "teamA", now), null);
});

test("pending-claim limit and undroppable list", () => {
  assert.equal(pendingClaimLimitError(S, 50), null);
  const max2 = withSettings({ waivers: { maxPendingClaims: 2 } });
  assert.equal(pendingClaimLimitError(max2, 1), null);
  assert.match(pendingClaimLimitError(max2, 2)!, /league max 2/);
  const und = withSettings({ waivers: { undroppablePlayerIds: ["4046"] } });
  assert.equal(isUndroppable(und, "4046"), true);
  assert.equal(isUndroppable(und, "6770"), false);
  assert.equal(isUndroppable(S, "4046"), false);
});

test("auction pool: rollover releases are held until the season's auction is complete", () => {
  const release = { type: "KEEPER", details: { deadMoney: [], rolloverRelease: true, fromSeason: 2026, returnTo: "AUCTION_POOL" } };
  assert.equal(isRolloverRelease(release), true);
  assert.equal(isRolloverRelease({ type: "KEEPER", details: { deadMoney: [] } }), false); // a kept player / lock row
  assert.equal(isRolloverRelease({ type: "DROP", details: { rolloverRelease: true } }), false);
  assert.equal(isRolloverRelease({ type: "KEEPER", details: null }), false);

  const pool = withSettings({ keepers: { releasedPlayersReturnTo: "AUCTION_POOL" } });
  const fa = withSettings({ keepers: { releasedPlayersReturnTo: "FREE_AGENCY" } });
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false }), AUCTION_POOL_REASON);
  assert.equal(AUCTION_POOL_REASON, "Returns to the auction pool");
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: true }), null);
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: false }, { auctionComplete: false }), null);
  assert.equal(auctionPoolHold(fa, { releasedAtRollover: true }, { auctionComplete: false }), null);
  assert.match(auctionPoolDetail(2027), /^Returns to the auction pool: .*2027 auction/);
  // an auction is scheduled but not complete: held in every phase
  for (const phase of ["PRESEASON", "REGULAR", "PLAYOFFS"]) {
    assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: true, phase }), AUCTION_POOL_REASON, phase);
  }
  // no auction exists for the season at all: held through the preseason, released once the regular season starts
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: false, phase: "PRESEASON" }), AUCTION_POOL_REASON);
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: false, phase: "KEEPER" }), AUCTION_POOL_REASON);
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: false, phase: "REGULAR" }), null);
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: false, phase: "PLAYOFFS" }), null);
  assert.equal(auctionPoolHold(pool, { releasedAtRollover: true }, { auctionComplete: false, auctionScheduled: false }), AUCTION_POOL_REASON); // phase unknown: strict

  // the hold is a player block: the add becomes blocked with the reason, in every phase
  const base = { settings: withSettings({ waivers: { type: "FREE_FOR_ALL" } }), waiverClearsAt: null, gameStarted: false, now: new Date(), nextRun: () => null };
  for (const phase of ["PRESEASON", "REGULAR", "OFFSEASON"]) {
    assert.deepEqual(acquisitionMode({ ...base, phase, blockedReason: AUCTION_POOL_REASON }), { kind: "blocked", reason: AUCTION_POOL_REASON });
  }
});

test("free agents stay locked after the NFL week rolls over until the waiver run", () => {
  const lastRun = new Date("2026-11-18T08:00:00Z"); // Wed 3am ET before week 11
  const tue = new Date("2026-11-24T15:00:00Z");
  const prev = new Map([["KC", { startTime: new Date("2026-11-22T18:00:00Z"), state: "post" }]]);
  const cur = new Map([["KC", { startTime: new Date("2026-11-29T18:00:00Z"), state: "pre" }]]);
  assert.equal(freeAgentGameLocked("KC", S, cur, prev, tue, lastRun), true);
  // after Wednesday's run the previous week no longer locks him
  const wed = new Date("2026-11-25T15:00:00Z");
  assert.equal(freeAgentGameLocked("KC", S, cur, prev, wed, new Date("2026-11-25T08:00:00Z")), false);
  // without scheduled runs a finished game never locks
  assert.equal(freeAgentGameLocked("KC", S, cur, prev, tue, null), false);
  assert.equal(freeAgentGameLocked(null, S, cur, prev, tue, lastRun), false);
  assert.equal(freeAgentGameLocked("KC", withSettings({ waivers: { lockPlayersAfterGameStart: false } }), cur, prev, tue, lastRun), false);
});

test("free-agent adds use the league-wide ceiling, roster limit and cap mode (what acquirePlayerAction and the quote apply)", async () => {
  const { rosterChangeProblems, activeRosterLimit, bindingCapRoom } = await import("@/lib/roster");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.salaryCap.enabled = true;
  s.salaryCap.cap = 100;
  s.salaryCap.capType = "SOFT";
  s.salaryCap.softCapMaxOverage = 20;
  s.salaryCap.enforceInSeason = true;
  s.salaryCap.offseasonEnforcement = "WARN_ONLY";
  s.roster.maxActiveRoster = 3;
  s.roster.offseasonMaxActiveRoster = 4;
  s.roster.rosterCutdownDate = null;
  s.roster.positionLimits = {};
  const p = (name: string) => ({ position: "WR", injuryStatus: null, status: "Active", yearsExp: 3, fullName: name });
  const before = [
    { status: "ACTIVE", salary: 60, player: p("A") },
    { status: "ACTIVE", salary: 35, player: p("B") },
    { status: "ACTIVE", salary: 1, player: p("C") },
  ];
  const add = (salary: number) => [...before, { status: "ACTIVE", salary, player: p("New") }];
  // the quote's numbers: room under the $120 soft-cap limit, the phase's active limit
  assert.equal(bindingCapRoom(96, s, { phase: "REGULAR" }), 24);
  assert.equal(activeRosterLimit(s, { phase: "REGULAR" }), 3);
  assert.equal(activeRosterLimit(s, { phase: "PRESEASON" }), 4);
  // in season a 4th active player needs a drop …
  assert.match(rosterChangeProblems(before, add(10), s, { phase: "REGULAR" }).errors[0], /Active roster would have 4 players \(max 3\)/);
  // … in the preseason it fits the offseason limit, and $10 over the cap is within the soft-cap limit
  assert.deepEqual(rosterChangeProblems(before, add(10), s, { phase: "PRESEASON" }), { errors: [], warnings: [] });
  // add + drop in season: over the cap but under the soft-cap limit is fine, past it is blocked
  const swap = (salary: number) => [...before.slice(0, 2), { status: "ACTIVE", salary, player: p("New") }];
  assert.deepEqual(rosterChangeProblems(before, swap(25), s, { phase: "REGULAR" }).errors, [], "$120 = the limit");
  assert.deepEqual(rosterChangeProblems(before, swap(26), s, { phase: "REGULAR" }).errors, ["Salary would be $121, over the $120 soft-cap limit."]);
  // WARN (offseason, warn only): never blocks, the action reports the warning
  const warn = rosterChangeProblems(before, add(40), s, { phase: "OFFSEASON" });
  assert.deepEqual(warn.errors, []);
  assert.deepEqual(warn.warnings, ["Salary would be $136, over the $120 soft-cap limit. The cap is only a warning in the offseason."]);
  // a team already over the limit may still make a move that sheds salary
  const heavy = [{ status: "ACTIVE", salary: 125, player: p("Max") }, ...before.slice(1)];
  assert.deepEqual(rosterChangeProblems(heavy, [{ status: "ACTIVE", salary: 122, player: p("Max") }, ...before.slice(1)], s, { phase: "REGULAR" }).errors, []);
  // dead money left by the drop counts after the move
  assert.deepEqual(rosterChangeProblems(before, swap(20), s, { phase: "REGULAR", deadBefore: 0, deadAfter: 10 }).errors, ["Salary would be $125, over the $120 soft-cap limit."]);
});

test("add dialog cap verdict: the server's capCheck from the quote's figures (blocked, sheds salary, WARN, soft-cap limit)", async () => {
  // the pure verdict the add / claim dialog (components/players/player-actions) imports
  const { acquireCapVerdict } = await import("@/lib/players/logic");
  const { capCheck, capLimitLabel } = await import("@/lib/roster-rules");
  // the quote's cap block exactly as buildQuote builds it (players/acquire.ts)
  const quoteCap = (s: LeagueSettings, committed: number, phase: string, now: Date) => {
    const rule = capCheck(committed, s, { phase, now });
    const shown = rule.enforced && rule.limit !== null ? rule.limit : s.salaryCap.cap;
    return { enabled: s.salaryCap.enabled, enforced: s.salaryCap.enabled && rule.enforced, space: shown - committed, committed, limit: rule.limit, mode: rule.mode, label: capLimitLabel(s) };
  };
  const now = new Date("2026-11-24T12:00:00Z");
  const leagues: [string, LeagueSettings, string][] = [
    ["hard cap in season", S, "REGULAR"],
    ["soft cap in season", withSettings({ salaryCap: { capType: "SOFT", softCapMaxOverage: 20 } }), "REGULAR"],
    ["soft cap without a ceiling", withSettings({ salaryCap: { capType: "SOFT", softCapMaxOverage: null } }), "REGULAR"],
    ["offseason warning only", withSettings({ salaryCap: { offseasonEnforcement: "WARN_ONLY" } }), "OFFSEASON"],
    ["soft cap, offseason warning only", withSettings({ salaryCap: { capType: "SOFT", softCapMaxOverage: 20, offseasonEnforcement: "WARN_ONLY" } }), "OFFSEASON"],
    ["in-season enforcement off", withSettings({ salaryCap: { enforceInSeason: false } }), "REGULAR"],
  ];
  for (const [name, s, phase] of leagues) {
    for (const committed of [250, 294, 300, 305, 318, 330]) {
      for (const delta of [-12, -5, 0, 4, 6, 10, 25]) {
        const v = acquireCapVerdict(quoteCap(s, committed, phase, now), delta);
        const server = capCheck(committed + delta, s, { phase, now, before: committed });
        const at = `${name}: $${committed} ${delta >= 0 ? "+" : ""}${delta}`;
        assert.equal(v.blocked, server.blocked, `${at} blocked`);
        assert.equal(v.warnOver, server.warned ? server.over : 0, `${at} warning`);
      }
    }
  }
  // the numbers the dialog shows
  const hard = quoteCap(S, 294, "REGULAR", now);
  assert.deepEqual(acquireCapVerdict(hard, 10), { spaceAfter: -4, blocked: true, warnOver: 0 });
  assert.deepEqual(acquireCapVerdict(hard, 6), { spaceAfter: 0, blocked: false, warnOver: 0 });
  // a team already over the cap may make a move that sheds salary (and one that adds none)
  const over = quoteCap(S, 305, "REGULAR", now);
  assert.deepEqual(acquireCapVerdict(over, -3), { spaceAfter: -2, blocked: false, warnOver: 0 });
  assert.equal(acquireCapVerdict(over, 0).blocked, false);
  assert.equal(acquireCapVerdict(over, 1).blocked, true);
  // soft cap: space is measured against the $320 limit while it's enforced
  const soft = quoteCap(withSettings({ salaryCap: { capType: "SOFT", softCapMaxOverage: 20 } }), 305, "REGULAR", now);
  assert.equal(soft.label, "soft-cap limit");
  assert.deepEqual(acquireCapVerdict(soft, 10), { spaceAfter: 5, blocked: false, warnOver: 0 });
  assert.equal(acquireCapVerdict(soft, 16).blocked, true);
  // WARN: never blocked, the overage is reported instead (space stays against the league cap)
  const warn = quoteCap(withSettings({ salaryCap: { offseasonEnforcement: "WARN_ONLY" } }), 294, "OFFSEASON", now);
  assert.deepEqual(acquireCapVerdict(warn, 10), { spaceAfter: -4, blocked: false, warnOver: 4 });
  assert.equal(acquireCapVerdict(warn, -10).warnOver, 0);
});

// ───────── Research › Injuries by game (I-050) and Research › News groups (I-091) ─────────

test("injuries by game: live games first, then upcoming by kickoff, then no game, then the finals (folded as played)", () => {
  const sec = (title: string, state: string | null, startTime = "2026-12-13T18:00:00Z") => ({ title, game: state ? { state, startTime } : null });
  const input = [
    sec("BUF @ MIA", "post", "2026-12-13T18:00:00Z"),
    sec("KC @ LV", "pre", "2026-12-15T01:15:00Z"),
    sec("Bye Week", null),
    sec("DAL @ PHI", "in", "2026-12-13T21:25:00Z"),
    sec("NYJ @ NE", "pre", "2026-12-13T21:25:00Z"),
    sec("GB @ CHI", "post", "2026-12-13T18:00:00Z"),
    sec("SEA @ SF", "post", "2026-12-12T01:15:00Z"),
  ];
  const out = sortGameSections(input);
  assert.deepEqual(
    out.map((o) => o.section.title),
    ["DAL @ PHI", "NYJ @ NE", "KC @ LV", "Bye Week", "SEA @ SF", "BUF @ MIA", "GB @ CHI"],
  );
  assert.deepEqual(
    out.map((o) => o.played),
    [false, false, false, false, true, true, true],
  );
  // the caller's list keeps its order
  assert.equal(input[0]!.title, "BUF @ MIA");
  assert.deepEqual(sortGameSections([]), []);
});

test("story words and overlap: content words only, measured against the shorter text", () => {
  assert.deepEqual([...storyWords("The Bears' 3-4 defense was gashed")].sort(), ["bears", "defense", "gashed"]);
  assert.equal(storyWords(null).size, 0);
  assert.equal(wordOverlap(storyWords("Justin Jefferson limited"), storyWords("Jefferson limited at practice")), 2 / 3);
  assert.equal(wordOverlap(storyWords("Jefferson limited"), storyWords("Jefferson limited at Wednesday practice")), 1);
  assert.equal(wordOverlap(new Set(), storyWords("anything at all")), 0);
});

test("near-duplicate stories: same player, within 15 minutes, very similar headline or opening sentence", () => {
  const base = Date.parse("2026-12-13T18:00:00Z");
  const at = (min: number) => new Date(base - min * 60_000).toISOString();
  const st = (id: string, playerId: string | null, min: number, headline: string, body: string | null = null): GroupableStory => ({ id, playerId, team: null, headline, body, publishedAt: at(min) });
  const a = st("a", "jj", 0, "Justin Jefferson (hamstring) limited at practice Wednesday");
  // another feed's copy of the headline
  assert.equal(nearDuplicateStories(a, st("b", "jj", 9, "Vikings' Justin Jefferson limited in Wednesday practice")), true);
  // the same words about another player, or too far apart, or a different story
  assert.equal(nearDuplicateStories(a, st("c", "jl", 9, "Vikings' Justin Jefferson limited in Wednesday practice")), false);
  assert.equal(nearDuplicateStories(a, st("d", "jj", 16, "Vikings' Justin Jefferson limited in Wednesday practice")), false);
  assert.equal(NEAR_DUPLICATE_MS, 15 * 60_000);
  assert.equal(nearDuplicateStories(a, st("e", "jj", 5, "Justin Jefferson expected to play Sunday against the Bears")), false);
  assert.equal(nearDuplicateStories(a, a), false);
  // short headlines fall back to the opening sentence
  const b1 = st("f", "jj", 0, "Jefferson banged up", "Jefferson was limited at Wednesday's practice with a hamstring injury. He expects to play.");
  const b2 = st("g", "jj", 4, "Receiver on report", "Jefferson was limited during Wednesday's practice because of a hamstring injury. More Thursday.");
  assert.equal(nearDuplicateStories(b1, b2), true);
  assert.equal(nearDuplicateStories(b1, { ...b2, body: "The Vikings list him on the report again, which is routine for the receiver this season." }), false);
});

test("news groups: one head per run of a player's stories, copies fold in as more sources, nothing is dropped", () => {
  const base = Date.parse("2026-12-13T18:00:00Z");
  const at = (min: number) => new Date(base - min * 60_000).toISOString();
  const st = (id: string, playerId: string | null, min: number, headline: string, team: string | null = null): GroupableStory => ({ id, playerId, team, headline, body: null, publishedAt: at(min) });
  const list = [
    st("a", "jj", 0, "Justin Jefferson (hamstring) limited at practice Wednesday"),
    st("b", "jj", 5, "Justin Jefferson expected to play Sunday against the Bears"),
    st("c", "sb", 7, "Saquon Barkley questionable with an ankle injury"),
    // a copy of "a" with another player's story in between: folds into "a"
    st("d", "jj", 9, "Vikings' Justin Jefferson limited in Wednesday practice"),
    // the same words as "c" but 33 minutes older: its own story, under the run of Barkley stories
    st("e", "sb", 40, "Saquon Barkley questionable with an ankle injury"),
    st("f", null, 50, "Chiefs sign a kicker to the practice squad", "KC"),
    st("g", null, 55, "Chiefs place a lineman on injured reserve", "KC"),
    st("h", null, 60, "League announces the playoff schedule"),
  ];
  const groups = groupStories(list);
  assert.deepEqual(
    groups.map((g) => g.key),
    ["p:jj", "p:sb", "t:KC", "nfl"],
  );
  assert.deepEqual(
    groups.map((g) => g.items.map((it) => it.story.id)),
    [["a", "b"], ["c", "e"], ["f", "g"], ["h"]],
  );
  assert.deepEqual(
    groups[0]!.items[0]!.more.map((s) => s.id),
    ["d"],
  );
  assert.equal(groups[1]!.items.every((it) => it.more.length === 0), true);
  assert.deepEqual(
    groups.map((g) => [g.playerId, g.team]),
    [["jj", null], ["sb", null], [null, "KC"], [null, null]],
  );
  // every story is listed once: as a group item or as one of its more sources
  const seen = groups.flatMap((g) => g.items.flatMap((it) => [it.story.id, ...it.more.map((s) => s.id)])).sort();
  assert.deepEqual(seen, list.map((s) => s.id).sort());
  assert.deepEqual(groupStories([]), []);
});
