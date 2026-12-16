// The shared words and number formats (src/lib/utils.ts and src/lib/ui/words.ts): records and score lines with en
// dashes, stored hyphen records dashed at display time, slot words, waiver budget amounts, the season line and
// relative times in the league's time zone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dashRecords, record, scoreline, timeAgo } from "@/lib/utils";
import { fmtBudget, seasonLine, slotName, slotWord, type SeasonLineInput } from "@/lib/ui/words";

const EN = "–";

// ───────── Records and score lines ─────────

test("record: win–loss with an en dash, the tie only when there is one", () => {
  assert.equal(record(9, 2), `9${EN}2`);
  assert.equal(record(5, 5, 1), `5${EN}5${EN}1`);
  assert.equal(record(0, 0), `0${EN}0`);
  assert.equal(record(7, 4, 0), `7${EN}4`);
  assert.ok(!record(9, 2).includes("-"), "never a hyphen");
});

test("scoreline: an en dash between the two scores, fixed decimals on request", () => {
  assert.equal(scoreline(27, 24), `27${EN}24`);
  assert.equal(scoreline(101.5, 99.24, 2), `101.50${EN}99.24`);
  assert.equal(scoreline("143.86", "120.10"), `143.86${EN}120.10`);
  assert.equal(scoreline(3, 0), `3${EN}0`);
});

test("dashRecords: stored hyphen records and scores read with en dashes; dates, codes and team names stay", () => {
  assert.equal(dashRecords("went 9-2 in the regular season"), `went 9${EN}2 in the regular season`);
  assert.equal(dashRecords("finished 5-5-1"), `finished 5${EN}5${EN}1`);
  assert.equal(dashRecords("(3-0 vs 1-2)"), `(3${EN}0 vs 1${EN}2)`);
  assert.equal(dashRecords("won 127-98."), `won 127${EN}98.`);
  // TeamName's spaced separator is not a record
  assert.equal(dashRecords("Marcus - Helmet to Helmet"), "Marcus - Helmet to Helmet");
  // ISO dates, long numbers and codes are left alone
  assert.equal(dashRecords("on 2026-12-12"), "on 2026-12-12");
  assert.equal(dashRecords("2026-12-12T18:00:00Z"), "2026-12-12T18:00:00Z");
  assert.equal(dashRecords("IR-1 and W-2"), "IR-1 and W-2");
  assert.equal(dashRecords("1234-5"), "1234-5");
  assert.equal(dashRecords("5-5-1-2"), "5-5-1-2");
  // already dashed, empty and missing text pass through
  assert.equal(dashRecords(`9${EN}2`), `9${EN}2`);
  assert.equal(dashRecords(""), "");
  assert.equal(dashRecords(null), null);
  assert.equal(dashRecords(undefined), undefined);
});

// ───────── Slot words ─────────

test("slotName: a known key, else a known stored label, else the league's own label (never a raw key)", () => {
  assert.equal(slotName({ key: "FLEX", label: "W/R/T" }), "Flex");
  assert.equal(slotName({ key: "SFLEX", label: "Superflex" }), "Superflex");
  assert.equal(slotName({ key: "DEF", label: "DST" }), "DEF");
  assert.equal(slotName({ key: "QB", label: "QB" }), "QB");
  assert.equal(slotName({ key: "CUSTOM_1", label: "W/R/T" }), "Flex");
  assert.equal(slotName({ key: "IDP_FLEX", label: "IDP Flex" }), "IDP Flex");
  assert.equal(slotName({ key: "CUSTOM_1", label: "Lucky Spot" }), "Lucky Spot");
  assert.equal(slotName({ key: "CUSTOM_1", label: "" }), "CUSTOM_1");
  assert.equal(slotName({ key: "CUSTOM_1" }), "CUSTOM_1");
});

test("slotWord: keys and stored labels become words; positions and unknown slots stay as written", () => {
  for (const k of ["FLEX", "W/R/T", "w/r/t"]) assert.equal(slotWord(k), "Flex", k);
  for (const k of ["WRRB", "W/R"]) assert.equal(slotWord(k), "RB/WR Flex", k);
  for (const k of ["REC", "W/T"]) assert.equal(slotWord(k), "WR/TE Flex", k);
  for (const k of ["SFLEX", "SUPERFLEX", "Superflex"]) assert.equal(slotWord(k), "Superflex", k);
  // OP also takes a kicker: not a superflex
  assert.equal(slotWord("OP"), "Offensive Player");
  for (const k of ["DST", "D/ST", "DEF"]) assert.equal(slotWord(k), "DEF", k);
  assert.equal(slotWord("IR"), "Injured Reserve");
  assert.equal(slotWord("TAXI"), "Taxi Squad");
  assert.equal(slotWord("BN"), "Bench");
  assert.equal(slotWord("QB"), "QB");
  assert.equal(slotWord("K"), "K");
  assert.equal(slotWord("Bonus Slot"), "Bonus Slot");
  assert.equal(slotWord(""), "");
  assert.equal(slotWord(null), "");
});

// ───────── Waiver budget ─────────

test("fmtBudget: an amount as '$N Waiver Budget', never FAB", () => {
  assert.equal(fmtBudget(10), "$10 Waiver Budget");
  assert.equal(fmtBudget(1250), "$1,250 Waiver Budget");
  assert.equal(fmtBudget(0), "$0 Waiver Budget");
  assert.ok(!/FAB/.test(fmtBudget(5)));
});

// ───────── The season line ─────────

const base: SeasonLineInput = { season: 2026, phase: "REGULAR", week: 12, firstWeek: 1, lastRegularWeek: 14, playoffStartWeek: 15, playoffTeams: 6, lastWeek: 17 };

test("seasonLine standings form: through the week, the playoff start, rounds and the finished season", () => {
  assert.equal(seasonLine(base, "standings"), "Through Week 12 · Playoffs start Week 15");
  assert.equal(seasonLine(base, "standings", "short"), "Through Week 12 · Playoffs Week 15");
  // the last week whose games count, when the caller knows it
  assert.equal(seasonLine({ ...base, throughWeek: 11 }, "standings"), "Through Week 11 · Playoffs start Week 15");
  // before the season
  assert.equal(seasonLine({ ...base, week: 0 }, "standings"), "Season starts Week 1 · Playoffs start Week 15");
  // in the playoffs: the round and the week
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 16, roundName: "Semifinals" }, "standings"), "Semifinals · Week 16");
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 16 }, "standings"), "Playoffs · Week 16");
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 18 }, "standings"), "Season complete");
  // an earlier season
  assert.equal(seasonLine({ ...base, season: 2025, past: true }, "standings"), "2025 Season · Final standings");
  // sentence case throughout: "Playoffs start", never "Playoffs Start"
  assert.ok(!/Start Week/.test(seasonLine(base, "standings")));
});

test("seasonLine hub form: no week, the last regular-season week, the playoffs, no playoffs and the offseason", () => {
  assert.equal(seasonLine(base, "hub"), "Playoffs start Week 15");
  assert.equal(seasonLine({ ...base, week: 14 }, "hub"), "Last regular-season week · Playoffs start Week 15");
  assert.equal(seasonLine({ ...base, week: 14 }, "hub", "short"), "Last regular week · Playoffs Week 15");
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 16, roundName: "Semifinals" }, "hub"), "Playoffs · Semifinals");
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 16, roundName: "Semifinals" }, "hub", "short"), "Semifinals");
  assert.equal(seasonLine({ ...base, phase: "PLAYOFFS", week: 15 }, "hub"), "Playoffs");
  // a regular-season week at or past the playoff start counts as the playoffs
  assert.equal(seasonLine({ ...base, week: 15, roundName: "Quarterfinals" }, "hub"), "Playoffs · Quarterfinals");
  assert.equal(seasonLine({ ...base, playoffStartWeek: 0, playoffTeams: 0 }, "hub"), "2026 Season");
  assert.equal(seasonLine({ ...base, phase: "OFFSEASON" }, "hub"), "Offseason · 2026");
  assert.equal(seasonLine({ ...base, phase: "PRESEASON", week: 0 }, "hub"), "Preseason · 2026");
  // the short form is never longer than the full one
  for (const w of [3, 12, 14]) assert.ok(seasonLine({ ...base, week: w }, "hub", "short").length <= seasonLine({ ...base, week: w }, "hub").length);
});

// ───────── Relative times ─────────

test("timeAgo: relative steps, then the date in the league's time zone", () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);
  assert.equal(timeAgo(now - 10_000, "America/New_York", now), "just now");
  assert.equal(timeAgo(now - 5 * 60_000, "America/New_York", now), "5m ago");
  assert.equal(timeAgo(now - 3 * 3_600_000, "America/New_York", now), "3h ago");
  assert.equal(timeAgo(now - 2 * 86_400_000, "America/New_York", now), "2d ago");
  // 03:30 UTC on Dec 3 is still Dec 2 in New York and already Dec 3 in Tokyo
  const old = new Date(Date.UTC(2026, 11, 3, 3, 30));
  assert.equal(timeAgo(old, "America/New_York", now), "Dec 2");
  assert.equal(timeAgo(old, "Asia/Tokyo", now), "Dec 3");
  assert.equal(timeAgo(old.toISOString(), "UTC", now), "Dec 3");
});
