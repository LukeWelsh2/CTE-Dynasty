// CBS scoring rules the engine applies for the CTE preset: yards that count from zero ("0+ PaYds"), special-teams
// fumble recoveries for the team defense, and missed field goals by exact distance (fgmiss_at_<yards> from the NFL
// play-by-play) with the fgmiss_* bucket rules as the fallback. Synthetic stat lines only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcPoints, exactMissedFieldGoals, type StatMap } from "@/lib/scoring/engine";
import { DEFAULT_SETTINGS, deepMerge, resolveSettings, type LeagueSettings } from "@/lib/settings/schema";
import { STAT_BY_KEY } from "@/lib/settings/stat-catalog";
import { CTE_CBS_SETTINGS, ctePresetSettings } from "@/lib/settings/presets/cte-cbs";
import { parseScoring, scoringIssues } from "@/lib/commissioner/settings-validate";
import { applySection, describeChange, formatChangeValue } from "@/lib/commissioner/settings-logic";
import { labelForPath } from "@/lib/commissioner/settings-meta";
import { scoringProse } from "@/lib/commissioner/rulebook";
import { statLine } from "@/lib/recap/compute";

type Scoring = LeagueSettings["scoring"];
const CTE = CTE_CBS_SETTINGS.scoring;
const DEF = DEFAULT_SETTINGS.scoring;
const pts = (stats: StatMap, pos: string, sc: Scoring) => calcPoints(stats, pos, sc).points;
const keys = (stats: StatMap, pos: string, sc: Scoring) => calcPoints(stats, pos, sc).breakdown.map((l) => l.key);
const withScoring = (sc: Scoring, patch: Partial<Scoring>): Scoring => ({ ...sc, ...patch });

// ───────── count from zero ─────────

test("countFromZero: a negative passing / rushing / receiving game total scores 0; positive totals are unchanged", () => {
  assert.deepEqual(CTE.countFromZero, ["pass_yd", "rush_yd", "rec_yd"]);
  const off = withScoring(CTE, { countFromZero: [] });
  // -4 rushing yards: 0 (not -0.4); 15 receiving yards still 1.5
  assert.equal(pts({ rush_yd: -4, rec: 2, rec_yd: 15 }, "RB", CTE), 1.5);
  assert.equal(pts({ rush_yd: -4, rec: 2, rec_yd: 15 }, "RB", off), 1.1);
  assert.ok(!keys({ rush_yd: -4, rec_yd: 15 }, "RB", CTE).includes("rush_yd"), "a zeroed stat has no breakdown line");
  // a QB's -3 passing yards and -2 rushing yards both count as 0
  assert.equal(pts({ pass_yd: -3, pass_td: 1, rush_yd: -2 }, "QB", CTE), 4);
  assert.equal(pts({ pass_yd: -3, pass_td: 1, rush_yd: -2 }, "QB", off), 3.65);
  // negative receiving yards
  assert.equal(pts({ rec: 1, rec_yd: -6 }, "WR", CTE), 0);
  assert.equal(pts({ rec: 1, rec_yd: -6 }, "WR", off), -0.6);
  // positive and zero values: no change either way
  const lines: StatMap[] = [{ rush_yd: 50, rush_td: 1 }, { pass_yd: 312, pass_td: 2, pass_int: 1 }, { rec: 4, rec_yd: 0 }, { rush_yd: 0, rec_yd: 7 }];
  for (const line of lines) {
    for (const pos of ["QB", "RB", "WR", "TE"]) assert.equal(pts(line, pos, CTE), pts(line, pos, off), JSON.stringify(line));
  }
  // the default (and every existing league) counts nothing from zero
  assert.deepEqual(DEF.countFromZero, []);
  assert.equal(pts({ rush_yd: -4 }, "RB", DEF), -0.4);
});

test("countFromZero: other stats keep negative values; position overrides count from zero too", () => {
  // kick return yards aren't listed: -3 return yards still cost points
  const sc = withScoring(CTE, { rules: { ...CTE.rules, kr_yd: 0.1 } });
  assert.equal(pts({ kr_yd: -3, rush_yd: -5 }, "WR", sc), -0.3);
  // a position override of a listed stat reads the same zeroed value
  const ov = withScoring(CTE, { positionOverrides: { RB: { rush_yd: 0.2 } } });
  assert.equal(pts({ rush_yd: -5 }, "RB", ov), 0);
  assert.equal(pts({ rush_yd: 10 }, "RB", ov), 2);
  assert.equal(pts({ rush_yd: -5 }, "RB", withScoring(ov, { countFromZero: [] })), -1);
});

test("countFromZero: a derived stat (rush_rec_yd) reads the raw yards and counts from zero only when listed itself", () => {
  const base = withScoring(DEF, { rules: { rush_rec_yd: 0.1 }, positionOverrides: {}, bonuses: [], longTdBonuses: [] });
  const line = { rush_yd: -10, rec_yd: 4 };
  assert.equal(pts(line, "RB", withScoring(base, { countFromZero: ["rush_yd", "rec_yd"] })), -0.6);
  assert.equal(pts(line, "RB", withScoring(base, { countFromZero: ["rush_rec_yd"] })), 0);
  assert.equal(pts({ rush_yd: 30, rec_yd: 4 }, "RB", withScoring(base, { countFromZero: ["rush_rec_yd"] })), 3.4);
});

// ───────── special-teams fumble recoveries ─────────

test("def_st_fum_rec: the team defense scores special-teams recoveries on top of defensive ones (CTE preset only)", () => {
  const stat = STAT_BY_KEY.def_st_fum_rec;
  assert.ok(stat, "in the stat catalog");
  assert.deepEqual(stat.positions, ["DEF"]);
  assert.equal(stat.label, "Special Teams Fumble Recovery (team)");
  assert.equal(CTE.rules.def_st_fum_rec, 2);
  // fum_rec 1 + def_st_fum_rec 1 = 4, plus 14 points allowed (+2)
  assert.equal(pts({ fum_rec: 1, def_st_fum_rec: 1, pts_allow: 14 }, "DEF", CTE), 2 + 2 + 2);
  assert.equal(pts({ def_st_fum_rec: 2, pts_allow: 14 }, "DEF", CTE), 4 + 2);
  const line = calcPoints({ def_st_fum_rec: 1, pts_allow: 14 }, "DEF", CTE).breakdown.find((l) => l.key === "def_st_fum_rec");
  assert.equal(line?.label, "Special Teams Fumble Recovery (team)");
  // the default rules don't score it (the demo league scores exactly as before)
  assert.equal(DEF.rules.def_st_fum_rec, undefined);
  assert.equal(pts({ fum_rec: 1, def_st_fum_rec: 1, pts_allow: 14 }, "DEF", DEF), 2 + 1);
  // the recap's DST line counts both kinds of recoveries
  assert.match(statLine({ sack: 2, fum_rec: 1, def_st_fum_rec: 1, pts_allow: 14 }, "DEF"), /2 FR/);
});

// ───────── missed field goals by exact distance ─────────

const K = (stats: StatMap, sc: Scoring = CTE) => pts(stats, "K", sc);

test("missed FGs: exact distances score the CBS table (46+ = 0) instead of the 40-49 bucket", () => {
  assert.deepEqual(CTE.missedFieldGoalsByDistance, [
    { min: 0, max: 19, points: -3 },
    { min: 20, max: 29, points: -2 },
    { min: 30, max: 45, points: -1 },
  ]);
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1 }), 0);
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_43: 1 }), -1);
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_20_29: 1, fgmiss_at_25: 1 }), -2);
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_0_19: 1, fgmiss_at_19: 1 }), -3);
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_50p: 1, fgmiss_at_52: 1 }), 0);
  // two misses at different distances: 25 (-2) + 48 (0); the buckets would say -3
  assert.equal(K({ fga: 2, fgmiss: 2, fgmiss_20_29: 1, fgmiss_40_49: 1, fgmiss_at_25: 1, fgmiss_at_48: 1 }), -2);
  // two misses from the same distance
  assert.equal(K({ fga: 2, fgmiss: 2, fgmiss_30_39: 2, fgmiss_at_33: 2 }), -2);
  // a full kicker line: makes from 31 and 49 (3.1 + 4.9), a 46-yard miss (0), 3 extra points
  assert.equal(K({ fgm: 2, fga: 3, fgm_yds: 80, fgm_yds_over_30: 20, fgm_lng: 49, fgm_30_39: 1, fgm_40_49: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1, xpm: 3 }), 11);
  // the breakdown names each scoring miss by its distance (a 0-point miss has no line, like any 0-point stat)
  const bd = calcPoints({ fgmiss: 2, fgmiss_20_29: 1, fgmiss_40_49: 1, fgmiss_at_25: 1, fgmiss_at_46: 1 }, "K", CTE).breakdown;
  assert.deepEqual(bd.map((l) => [l.key, l.label, l.value, l.points]), [["fgmiss_at_25", "Missed FG (25 yds)", 1, -2]]);
});

test("missed FGs: without exact distances the bucket rules apply exactly as before (projections, unmatched games)", () => {
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_40_49: 1 }), -1);
  assert.equal(K({ fgmiss: 4, fgmiss_20_29: 1, fgmiss_30_39: 1, fgmiss_40_49: 1, fgmiss_50p: 1 }), -2 - 1 - 1);
  // a projection-like fractional line
  assert.equal(K({ fga: 1.9, fgm: 1.6, fgmiss: 0.3, fgmiss_40_49: 0.2, fgmiss_20_29: 0.1, xpm: 2.1 }), Math.round((1.6 * 3 + -0.2 + -0.2 + 2.1) * 100) / 100);
  // an exact key with no misses carries no information: the buckets still apply
  assert.equal(K({ fga: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 0 }), -1);
  assert.deepEqual(exactMissedFieldGoals({ fgmiss: 1, fgmiss_40_49: 1 }), []);
  assert.deepEqual(exactMissedFieldGoals({ fgmiss_at_48: 1, fgmiss_at_25: 2, fgmiss_at_31: 0, fgmiss_at_x: 1, fgmiss_40_49: 1 }), [
    { yards: 25, count: 2 },
    { yards: 48, count: 1 },
  ]);
});

test("missed FGs: exact distances skip every fgmiss bucket rule, including the flat one and custom buckets", () => {
  const sc = withScoring(CTE, { rules: { ...CTE.rules, fgmiss: -1, fgmiss_50_59: -1, fgmiss_60p: -1, fgmiss_45_49: -1, fgmiss_46p: -1, fg_blkd: -1 } });
  // without exact keys every bucket stacks: fgmiss -1, fgmiss_0_19 -3
  assert.equal(K({ fgmiss: 1, fgmiss_0_19: 1 }, sc), -4);
  // with them only the range applies
  assert.equal(K({ fgmiss: 1, fgmiss_0_19: 1, fgmiss_at_18: 1 }, sc), -3);
  assert.equal(K({ fgmiss: 1, fgmiss_50_59: 1, fgmiss_50p: 1, fgmiss_60p: 0, fgmiss_45_49: 1, fgmiss_46p: 1, fgmiss_at_55: 1 }, sc), 0);
  // a blocked kick is its own stat, not a miss bucket
  assert.equal(K({ fgmiss: 1, fgmiss_30_39: 1, fg_blkd: 1, fgmiss_at_37: 1 }, sc), -1 - 1);
  // position overrides of a bucket rule are skipped the same way
  const ov = withScoring(sc, { positionOverrides: { K: { fgmiss_40_49: -5 } } });
  assert.equal(K({ fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_47: 1 }, ov), 0);
  assert.equal(K({ fgmiss: 1, fgmiss_40_49: 1 }, ov), -6);
});

test("missed FGs: an empty table ignores fgmiss_at_* keys, which are never scored through per-stat rules", () => {
  assert.deepEqual(DEF.missedFieldGoalsByDistance, []);
  // the default league: fgmiss -1, the exact key changes nothing
  assert.equal(K({ fgmiss: 1, fgmiss_at_46: 1 }, DEF), -1);
  assert.ok(!keys({ fgmiss: 1, fgmiss_at_46: 1 }, "K", DEF).some((k) => k.startsWith("fgmiss_at_")));
  const off = withScoring(CTE, { missedFieldGoalsByDistance: [] });
  assert.equal(K({ fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1 }, off), -1);
  // a per-stat rule keyed like an exact miss scores nothing
  const odd = withScoring(DEF, { rules: { ...DEF.rules, fgmiss_at_46: -5 } });
  assert.equal(K({ fgmiss: 1, fgmiss_at_46: 1 }, odd), -1);
  // a range table that doesn't cover the distance: 0
  const shortTable = withScoring(CTE, { missedFieldGoalsByDistance: [{ min: 0, max: 29, points: -2 }] });
  assert.equal(K({ fgmiss: 1, fgmiss_30_39: 1, fgmiss_at_31: 1 }, shortTable), 0);
});

// ───────── the default league is unchanged ─────────

test("DEFAULT_SETTINGS score synthetic lines exactly as before (values from the engine before these rules)", () => {
  // QB: -0.2 pass yd, 4 pass TD, -0.3 rush yd
  assert.equal(pts({ pass_yd: -5, pass_td: 1, rush_yd: -3 }, "QB", DEF), 3.5);
  // RB: -0.4 rush yd, 3 rec (PPR), 2.2 rec yd, -2 fumble
  assert.equal(pts({ rush_yd: -4, rec: 3, rec_yd: 22, fum_lost: 1 }, "RB", DEF), 2.8);
  // K (distance scoring on): 30-39 make 3, 50-59 make 5, fgmiss -1 (the exact key is ignored), 2 XP
  assert.equal(pts({ fgm: 2, fgm_30_39: 1, fgm_50_59: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1, xpm: 2 }, "K", DEF), 9);
  // DST: fum_rec 2, 2 sacks, def_st_fum_rec unscored, PA 10 → 4, YA 250 → 2
  assert.equal(pts({ def_st_fum_rec: 1, fum_rec: 1, sack: 2, pts_allow: 10, yds_allow: 250 }, "DEF", DEF), 10);
  // WR 348 yd day with a long TD: 1 TD (6) + 34.8 + 8 rec + 100 & 200 yd bonuses (4) + 40+ TD (1)
  assert.equal(pts({ rec: 8, rec_yd: 348, rec_td: 1, rec_td_40p: 1 }, "WR", DEF), 53.8);
});

// ───────── settings: resolve, preset, import ─────────

test("settings: stored leagues without the new fields resolve to the defaults; the preset sets them", () => {
  const old = resolveSettings({ scoring: { rules: { pass_td: 6 } } });
  assert.deepEqual(old.scoring.countFromZero, []);
  assert.deepEqual(old.scoring.missedFieldGoalsByDistance, []);
  assert.deepEqual(resolveSettings({}).scoring.countFromZero, []);
  // the preset over a stored league that had none of them
  const applied = ctePresetSettings({ scoring: { rules: { pass_td: 6 } } });
  assert.deepEqual(applied.scoring.countFromZero, ["pass_yd", "rush_yd", "rec_yd"]);
  assert.equal(applied.scoring.missedFieldGoalsByDistance.length, 3);
  assert.equal(applied.scoring.rules.def_st_fum_rec, 2);
  // the bucket fallback stays in the preset
  assert.equal(applied.scoring.rules.fgmiss_40_49, -1);
  // a saved scoring section keeps them through applySection (withTombstones + resolve)
  const saved = applySection(DEFAULT_SETTINGS, "scoring", CTE);
  assert.deepEqual(saved.scoring.countFromZero, CTE.countFromZero);
  assert.deepEqual(saved.scoring.missedFieldGoalsByDistance, CTE.missedFieldGoalsByDistance);
  // arrays replace on merge: clearing the table in a stored league sticks
  assert.deepEqual(deepMerge(CTE_CBS_SETTINGS, { scoring: { missedFieldGoalsByDistance: [] } }).scoring.missedFieldGoalsByDistance, []);
});

// ───────── commissioner: validation, history labels, rulebook ─────────

test("validation: the preset passes; bad ranges and unknown stats are refused", () => {
  const ok = parseScoring(CTE);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(scoringIssues(ok.data).errors, []);
    assert.deepEqual(ok.data.countFromZero, CTE.countFromZero);
    assert.deepEqual(ok.data.missedFieldGoalsByDistance, CTE.missedFieldGoalsByDistance);
  }
  // scoring saved before the fields existed parses with both off
  const legacy: Partial<Scoring> = { ...DEF };
  delete legacy.countFromZero;
  delete legacy.missedFieldGoalsByDistance;
  const lp = parseScoring(legacy);
  assert.equal(lp.ok, true);
  if (lp.ok) {
    assert.deepEqual(lp.data.countFromZero, []);
    assert.deepEqual(lp.data.missedFieldGoalsByDistance, []);
  }
  // a combined stat can count from zero
  assert.equal(parseScoring({ ...CTE, countFromZero: ["rush_rec_yd"] }).ok, true);

  const refused = (patch: Partial<Record<keyof Scoring, unknown>>) => {
    const r = parseScoring({ ...CTE, ...patch });
    if (!r.ok) return true;
    return scoringIssues(r.data).errors.length > 0;
  };
  assert.ok(refused({ countFromZero: ["bogus_yd"] }), "unknown stat");
  assert.ok(refused({ countFromZero: ["pts_allow"] }), "tier-scored stat");
  assert.ok(refused({ countFromZero: ["rush_yd", "rush_yd"] }), "duplicate");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: 0, max: 29, points: -2 }, { min: 20, max: 39, points: -1 }] }), "overlap");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: 30, max: 20, points: -1 }] }), "backwards");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: 0, max: 81, points: -1 }] }), "past 80 yards");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: -1, max: 19, points: -1 }] }), "negative distance");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: 0, max: 19.5, points: -1 }] }), "fractional yards");
  assert.ok(refused({ missedFieldGoalsByDistance: [{ min: 0, max: 19, points: -101 }] }), "points out of range");
  assert.ok(refused({ missedFieldGoalsByDistance: Array.from({ length: 13 }, (_, i) => ({ min: i * 5, max: i * 5 + 4, points: -1 })) }), "too many ranges");
  // touching ranges and a single-yard range are fine
  assert.ok(!refused({ missedFieldGoalsByDistance: [{ min: 0, max: 19, points: -3 }, { min: 20, max: 20, points: -2 }, { min: 21, max: 80, points: -1 }] }));
});

test("settings history and rulebook describe both rules in plain words", () => {
  assert.equal(labelForPath("scoring.countFromZero"), "Scoring: Stats that count from zero");
  assert.equal(labelForPath("scoring.missedFieldGoalsByDistance"), "Scoring: Missed field goal distance tiers");
  assert.equal(formatChangeValue("scoring.countFromZero", CTE.countFromZero), "Passing Yards, Rushing Yards, Receiving Yards");
  assert.equal(formatChangeValue("scoring.countFromZero", []), "none");
  assert.equal(
    describeChange({ path: "scoring.missedFieldGoalsByDistance", from: [], to: CTE.missedFieldGoalsByDistance }),
    "Scoring: Missed field goal distance tiers: none → 0-19: -3, 20-29: -2, 30-45: -1",
  );

  const prose = scoringProse(CTE_CBS_SETTINGS).join(" ");
  assert.match(prose, /Negative passing, rushing or receiving yards in a game count as 0\./);
  assert.match(prose, /Missed field goals are scored by the exact kick distance: 0-19 yards -3, 20-29 yards -2 and 30-45 yards -1; any other distance scores 0\./);
  const plain = scoringProse(DEFAULT_SETTINGS).join(" ");
  assert.doesNotMatch(plain, /count as 0|exact kick distance/);
  // only some yards, or another stat
  const partial = { ...CTE_CBS_SETTINGS, scoring: { ...CTE, countFromZero: ["rush_yd", "kr_yd"] } };
  assert.match(scoringProse(partial).join(" "), /Negative rushing yards in a game count as 0\. A negative game total of kick return yards counts as 0\./);
});
