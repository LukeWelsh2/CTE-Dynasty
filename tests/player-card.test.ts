// Player card (S4-F) pure helpers: tab params, YTD rank population, "Started n of m", compact title, matchup lines,
// band colours. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardTabFromParam,
  cardTabParam,
  ytdRank,
  ytdRankText,
  startedCount,
  startedLabel,
  compactTitle,
  spreadText,
  moneylineText,
  impliedPoints,
  halfText,
  rankTone,
  rankWords,
  allowedWords,
  isBettingStory,
  scoringNote,
  splitDead,
  dropWords,
  heightText,
  ord,
  minus,
  type RankEntry,
} from "../src/components/players/card/logic";
import { bandFill, bandFor, contrastRatio, NEUTRAL_BAND } from "../src/lib/nfl/team-colors";

test("cardTabFromParam: current values, old values and junk", () => {
  assert.equal(cardTabFromParam(undefined), "overview");
  assert.equal(cardTabFromParam(""), "overview");
  assert.equal(cardTabFromParam("overview"), "overview");
  assert.equal(cardTabFromParam("log"), "log");
  assert.equal(cardTabFromParam("news"), "news");
  assert.equal(cardTabFromParam("stats"), "stats");
  assert.equal(cardTabFromParam("contract"), "contract");
  assert.equal(cardTabFromParam("gamelog"), "log");
  assert.equal(cardTabFromParam("projections"), "stats");
  assert.equal(cardTabFromParam("transactions"), "contract");
  assert.equal(cardTabFromParam("NEWS"), "news");
  assert.equal(cardTabFromParam(["contract", "news"]), "contract");
  assert.equal(cardTabFromParam("<script>"), "overview");
  assert.equal(cardTabParam("overview"), null);
  assert.equal(cardTabParam("log"), "log");
});

const field: RankEntry[] = [
  { id: "qa", pos: "QB", games: 10, points: 300 },
  { id: "qb", pos: "QB", games: 9, points: 250 },
  { id: "qc", pos: "QB", games: 10, points: 250 },
  { id: "qd", pos: "QB", games: 8, points: 120 },
  { id: "qe", pos: "QB", games: 0, points: 0 }, // hasn't played: not in the population
  { id: "qf", pos: "QB", games: 1, points: 0 }, // played once, scored nothing: in it, last
  { id: "ra", pos: "RB", games: 10, points: 400 }, // another position: not in it
  { id: "da", pos: "DEF", games: 10, points: 90 },
];

test("ytdRank: population is the position's players with a game; ties share the better rank", () => {
  assert.deepEqual(ytdRank(field, "qa"), { rank: 1, of: 5 });
  assert.deepEqual(ytdRank(field, "qb"), { rank: 2, of: 5 });
  assert.deepEqual(ytdRank(field, "qc"), { rank: 2, of: 5 });
  assert.deepEqual(ytdRank(field, "qd"), { rank: 4, of: 5 });
  assert.deepEqual(ytdRank(field, "qf"), { rank: 5, of: 5 });
  assert.equal(ytdRank(field, "qe"), null);
  assert.equal(ytdRank(field, "nobody"), null);
  assert.deepEqual(ytdRank(field, "ra"), { rank: 1, of: 1 });
  assert.deepEqual(ytdRank(field, "da"), { rank: 1, of: 1 });
});

test("ytdRankText: ordinal and plural", () => {
  assert.equal(ytdRankText({ rank: 12, of: 38 }, "QB"), "12th of 38 QBs");
  assert.equal(ytdRankText({ rank: 1, of: 32 }, "DEF"), "1st of 32 defenses");
  assert.equal(ytdRankText({ rank: 3, of: 30 }, "K"), "3rd of 30 kickers");
  assert.equal(ytdRankText(null, "QB"), "–");
  assert.equal(ord(11), "11th");
  assert.equal(ord(22), "22nd");
  assert.equal(ord(113), "113th");
});

test("startedCount: weeks he played since joining; byes and benches handled", () => {
  // played weeks 1-9 except the week-6 bye; joined in week 3; started 3, 4, 7, 9 (and a week-2 start for his old team)
  const r = startedCount({ playedWeeks: [1, 2, 3, 4, 5, 7, 8, 9], startedWeeks: [2, 3, 4, 7, 9], fromWeek: 3, throughWeek: 9 });
  assert.deepEqual(r, { n: 4, m: 6 });
  // a future week isn't counted
  assert.deepEqual(startedCount({ playedWeeks: [1, 2, 3], startedWeeks: [1, 2, 3], fromWeek: 1, throughWeek: 2 }), { n: 2, m: 2 });
  // no games yet
  assert.deepEqual(startedCount({ playedWeeks: [], startedWeeks: [], fromWeek: 1, throughWeek: 5 }), { n: 0, m: 0 });
  // a start in a week he didn't play (inactive) doesn't count
  assert.deepEqual(startedCount({ playedWeeks: [1, 3], startedWeeks: [1, 2, 3], fromWeek: 1, throughWeek: 3 }), { n: 2, m: 2 });
  assert.equal(startedLabel({ isMine: true, abbrev: "ZZZ" }), "Started for You");
  assert.equal(startedLabel({ isMine: false, abbrev: "ZZZ" }), "Started by ZZZ");
  assert.equal(startedLabel(null), "Weeks Started");
});

test("compactTitle: pregame, live, final, bye, reserve, out", () => {
  const base = { pos: "QB", nflTeam: "XYZ", proj: 18.24, pts: null } as const;
  assert.deepEqual(compactTitle({ ...base, state: "pre" }), { live: false, forms: ["QB XYZ · Proj 18.2", "Proj 18.2"] });
  assert.deepEqual(compactTitle({ ...base, state: "in", pts: 12.4, clock: "Q3 8:17" }), {
    live: true,
    forms: ["QB XYZ · 12.4 Pts · Q3 8:17", "12.4 Pts · Q3 8:17", "12.4 · Q3 8:17"],
  });
  assert.deepEqual(compactTitle({ ...base, state: "post", pts: 21.5 }), {
    live: false,
    forms: ["QB XYZ · Final · 21.5 Pts", "Final · 21.5 Pts", "Final · 21.5"],
  });
  assert.deepEqual(compactTitle({ ...base, state: "post", pts: -1.2 }).forms[1], "Final · −1.2 Pts");
  assert.deepEqual(compactTitle({ ...base, state: "bye" }).forms, ["QB XYZ · Bye Week", "Bye Week"]);
  assert.deepEqual(compactTitle({ ...base, state: "pre", reserve: "IR" }).forms[1], "Injured reserve");
  assert.deepEqual(compactTitle({ ...base, state: "pre", out: true, injuryWord: "Out" }).forms[1], "Out · Proj 18.2");
  assert.deepEqual(compactTitle({ ...base, state: "post", out: true, injuryWord: "Out", pts: 0 }).forms[1], "Out · 0.0 Pts");
  // a team defense has no NFL team after its code
  assert.deepEqual(compactTitle({ pos: "DEF", nflTeam: "XYZ", proj: 7, pts: null, state: "pre" }).forms[0], "DEF · Proj 7.0");
  // no projection yet
  assert.deepEqual(compactTitle({ ...base, proj: null, state: "pre" }).forms[1], "Proj –");
});

test("matchup lines: spread, total, moneyline in both odds styles, implied points", () => {
  assert.equal(spreadText(-10), "−10");
  assert.equal(spreadText(3.5), "+3.5");
  assert.equal(spreadText(0), "Pick");
  assert.equal(spreadText(null), "–");
  assert.equal(halfText(50.5), "50.5");
  assert.equal(halfText(41), "41");
  assert.equal(moneylineText(-588, "american"), "−588");
  assert.equal(moneylineText(438, "american"), "+438");
  assert.equal(moneylineText(null, "american"), "–");
  assert.equal(moneylineText(-300, "percent"), "75%");
  assert.equal(moneylineText(300, "percent"), "25%");
  assert.equal(impliedPoints(-10, 50.5), 30.25);
  assert.equal(impliedPoints(10, 50.5), 20.25);
  assert.equal(impliedPoints(null, 50.5), null);
});

test("opponent rank words and tones", () => {
  assert.equal(rankTone(1, 32), "tough");
  assert.equal(rankTone(11, 32), "tough");
  assert.equal(rankTone(16, 32), "avg");
  assert.equal(rankTone(30, 32), "easy");
  assert.equal(rankWords(3, 32), "3rd toughest");
  assert.equal(rankWords(30, 32), "3rd easiest");
  assert.equal(allowedWords(12, 32), "12th fewest");
  assert.equal(allowedWords(25, 32), "8th most");
});

test("betting stories are filtered; plain stories stay", () => {
  assert.equal(isBettingStory({ headline: "Best player props for the late window" }), true);
  assert.equal(isBettingStory({ headline: "Quarterback limited at practice", url: "https://example.test/nfl/betting/story" }), true);
  assert.equal(isBettingStory({ headline: "Quarterback limited at practice", url: "https://example.test/nfl/story/1" }), false);
  assert.equal(isBettingStory({ headline: "Coach says the receiver will be a better fit outside" }), false);
});

test("scoringNote reads the league's settings", () => {
  const scoring = { preset: "PPR" as const, rules: { pass_td: 4, rec: 1, fgm: 3 }, positionOverrides: { TE: { rec: 1.5 } } };
  assert.equal(scoringNote(scoring, "QB"), "PPR · 4 pts a passing TD");
  assert.equal(scoringNote(scoring, "TE"), "PPR · TEs 1.5 a catch");
  assert.equal(scoringNote(scoring, "WR"), "PPR");
  assert.equal(scoringNote({ ...scoring, preset: "HALF_PPR", rules: { pass_td: 6 } }, "QB"), "Half PPR · 6 pts a passing TD");
  assert.equal(scoringNote({ ...scoring, useFieldGoalDistance: true }, "K"), "PPR · field goals by distance");
});

test("dead money split and the drop sentence", () => {
  const dead = splitDead(
    [
      { season: 2030, amount: 30 },
      { season: 2031, amount: 15 },
      { season: 2032, amount: 0 },
    ],
    2030,
  );
  assert.deepEqual(dead, { now: 30, later: [{ season: 2031, amount: 15 }], total: 45 });
  assert.equal(
    dropWords({ dead, mine: true, ownerAbbrev: null, salary: 60, capRoom: 4 }),
    "Dropping him costs $45 in dead money ($30 this season, $15 in 2031); cap room this season goes from $4 to $34.",
  );
  // the drop confirm's own after-number (cap hit by roster status) wins over the bare-salary sum
  assert.equal(
    dropWords({ dead, mine: true, ownerAbbrev: null, salary: 60, capRoom: 4, capAfter: 10 }),
    "Dropping him costs $45 in dead money ($30 this season, $15 in 2031); cap room this season goes from $4 to $10.",
  );
  assert.equal(dropWords({ dead, mine: true, ownerAbbrev: null, salary: 60, capRoom: null, capAfter: 10 }), "Dropping him costs $45 in dead money ($30 this season, $15 in 2031).");
  assert.equal(dropWords({ dead, mine: false, ownerAbbrev: "ZZZ", salary: 60 }), "If ZZZ dropped him: $45 in dead money ($30 this season, $15 in 2031).");
  assert.equal(dropWords({ dead: splitDead([], 2030), mine: true, ownerAbbrev: null, salary: 2 }), "No dead money: dropping him frees all $2.");
});

test("small formatters", () => {
  assert.equal(heightText(76), "6′ 4″");
  assert.equal(heightText("6'1\""), "6′ 1″");
  assert.equal(heightText(null), "–");
  assert.equal(minus("-3.5"), "−3.5");
  assert.equal(minus("Week 3 (-2)"), "Week 3 (−2)");
  assert.equal(minus("20-22"), "20-22");
});

test("band colours keep white text legible", () => {
  for (const hex of ["#FFB612", "#69BE28", "#0B162A", "#FB4F14", "#A5ACAF", "#FFFFFF"]) {
    const b = bandFill(hex)!;
    assert.ok(contrastRatio(b.fill, "#FFFFFF") >= 4.5, `${hex} → ${b.fill}`);
  }
  assert.equal(bandFill("#0B162A")?.darkened, 0);
  assert.equal(bandFor(null), null);
  assert.equal(bandFor("NOPE"), null);
  assert.match(NEUTRAL_BAND, /^#[0-9A-F]{6}$/i);
});
