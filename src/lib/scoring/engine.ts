// Fantasy scoring engine. Pure functions: (stats, position, scoring settings) -> points + breakdown.
// Used for live scoring, projections, player tables, recaps, simulations and trade values.

import type { LeagueSettings } from "@/lib/settings/schema";
import { IDP_POSITIONS, STAT_BY_KEY, normalizePosition } from "@/lib/settings/stat-catalog";

export type StatMap = Record<string, number>;

export interface PointsLine {
  key: string;
  label: string;
  value: number;
  points: number;
}

export interface PointsResult {
  points: number;
  breakdown: PointsLine[];
}

const FG_BUCKETS: { key: string; distance: number }[] = [
  { key: "fgm_0_19", distance: 15 },
  { key: "fgm_20_29", distance: 25 },
  { key: "fgm_30_39", distance: 35 },
  { key: "fgm_40_49", distance: 45 },
  { key: "fgm_50_59", distance: 55 },
  { key: "fgm_60p", distance: 62 },
];

/** Keys that are computed by special handling and must not also be scored via `rules` */
const SPECIAL_KEYS = new Set(["pts_allow", "yds_allow"]);

/** Exact missed field goal distance on a stat line: fgmiss_at_<yards> = misses from exactly that many yards. */
const MISS_AT_RE = /^fgmiss_at_(\d{1,3})$/;
/** Per-stat missed-FG bucket rules (fgmiss, fgmiss_0_19, fgmiss_40_49, fgmiss_50p, fgmiss_60p, …). */
const MISS_BUCKET_RE = /^fgmiss(?:_\d+_\d+|_\d+p)?$/;

/**
 * Exact missed field goals on a stat line, shortest first: [{ yards, count }] from its fgmiss_at_<yards> keys (only
 * keys with a count above 0). Written by the stats sync when the play-by-play accounts for every miss of the line.
 */
export function exactMissedFieldGoals(stats: StatMap): { yards: number; count: number }[] {
  const out: { yards: number; count: number }[] = [];
  for (const [key, v] of Object.entries(stats)) {
    const m = MISS_AT_RE.exec(key);
    if (!m) continue;
    const count = num(v);
    if (count > 0) out.push({ yards: Number(m[1]), count });
  }
  return out.sort((a, b) => a.yards - b.yards);
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Read a stat, supporting derived combo keys */
export function statValue(stats: StatMap, key: string): number {
  if (key in stats) return num(stats[key]);
  switch (key) {
    case "rush_rec_yd":
      return num(stats.rush_yd) + num(stats.rec_yd);
    case "pass_rush_yd":
      return num(stats.pass_yd) + num(stats.rush_yd);
    case "all_purpose_yd":
      return num(stats.rush_yd) + num(stats.rec_yd) + num(stats.kr_yd) + num(stats.pr_yd);
    case "total_td":
      return num(stats.pass_td) + num(stats.rush_td) + num(stats.rec_td);
    case "scrimmage_td":
      return num(stats.rush_td) + num(stats.rec_td);
    default:
      return 0;
  }
}

/**
 * Yards past the per-kick cap of the field goal yardage bonus: a kick of d yards earns perYard × (d − 30), capped at
 * `max` points, so every yard past 30 + max / perYard is unpaid. The feed gives the made-FG yards past 30 summed
 * (fgm_yds_over_30), the longest make (fgm_lng), the total made yards (fgm_yds) and counts by distance, so:
 *   - no make past the threshold → 0 (exact);
 *   - one make past it (the longest) → fgm_lng − threshold (exact);
 *   - every make past it (fgm = count) → fgm_yds − count × threshold (exact);
 *   - two or more past it alongside shorter makes → the longest is exact, each other one is estimated at
 *     min(longest, threshold + 3) yards (at most a few tenths of a point off; rare).
 * Counts past the threshold come from fgm_50p (or fgm_50_59 + fgm_60p) when the threshold is 50, else from fgm_lng.
 */
export function fieldGoalExcessYards(s: StatMap, threshold: number): number {
  const lng = num(s.fgm_lng);
  const made = num(s.fgm);
  if (!made || lng <= threshold) return 0;
  let count = 1;
  if (threshold === 50) {
    const c = "fgm_50p" in s ? num(s.fgm_50p) : num(s.fgm_50_59) + num(s.fgm_60p);
    if (c > 0) count = c;
  }
  if (made === 1 || count === 1) return lng - threshold;
  if (count >= made && num(s.fgm_yds) > 0) return Math.max(lng - threshold, num(s.fgm_yds) - count * threshold);
  return lng - threshold + (count - 1) * Math.max(0, Math.min(lng, threshold + 3) - threshold);
}

function round(n: number, decimals: number) {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function tierPoints(value: number, tiers: { max: number; points: number }[]): number {
  const sorted = [...tiers].sort((a, b) => a.max - b.max);
  for (const t of sorted) if (value <= t.max) return t.points;
  return sorted.length ? sorted[sorted.length - 1].points : 0;
}

const IDP_POSITION_SET: ReadonlySet<string> = new Set(IDP_POSITIONS);

/**
 * The per-stat rules that apply to a position: the league rules with the position's overrides on top. Individual
 * defensive (idp_*) rules apply to IDP positions (DL / LB / DB) only: the stat feed also credits offensive players
 * and kickers with tackles and forced fumbles after a turnover, which no league scores for them.
 */
export function effectiveRules(scoring: LeagueSettings["scoring"], position: string): Record<string, number> {
  const pos = normalizePosition(position);
  const rules = { ...scoring.rules, ...(scoring.positionOverrides?.[pos] ?? {}) };
  if (!IDP_POSITION_SET.has(pos)) for (const key of Object.keys(rules)) if (key.startsWith("idp_")) delete rules[key];
  return rules;
}

/** Did the player record any game activity? (Used to decide whether DEF tiers apply.) */
function playedGame(stats: StatMap): boolean {
  return num(stats.gp) > 0 || num(stats.gms_active) > 0 || "pts_allow" in stats || "yds_allow" in stats;
}

export function calcPoints(
  stats: StatMap | null | undefined,
  position: string,
  scoring: LeagueSettings["scoring"],
): PointsResult {
  const s: StatMap = stats ?? {};
  const pos = normalizePosition(position);
  const rules = effectiveRules(scoring, pos);
  const breakdown: PointsLine[] = [];
  const add = (key: string, label: string, value: number, points: number) => {
    if (!points) return;
    breakdown.push({ key, label, value, points });
  };

  // Kicking by distance replaces the flat fgm rule
  const useDistance = scoring.useFieldGoalDistance && pos === "K";
  if (useDistance) {
    let bucketed = 0;
    const has5059 = "fgm_50_59" in s || "fgm_60p" in s;
    const buckets = has5059 ? FG_BUCKETS : [...FG_BUCKETS.slice(0, 4), { key: "fgm_50p", distance: 55 }];
    for (const b of buckets) {
      const made = num(s[b.key]);
      if (!made) continue;
      bucketed += made;
      const rule = scoring.fieldGoalsByDistance.find((r) => b.distance >= r.min && b.distance <= r.max);
      const per = rule ? rule.points : num(rules.fgm);
      add(b.key, STAT_BY_KEY[b.key]?.label ?? b.key, made, made * per);
    }
    const unbucketed = Math.max(0, num(s.fgm) - bucketed);
    if (unbucketed) {
      const rule = scoring.fieldGoalsByDistance.find((r) => 35 >= r.min && 35 <= r.max);
      add("fgm", "Field Goals Made", unbucketed, unbucketed * (rule ? rule.points : num(rules.fgm)));
    }
  }

  // Missed field goals by exact distance (fgmiss_at_<yards> on the line) replace every missed-FG bucket rule
  const missRanges = scoring.missedFieldGoalsByDistance ?? [];
  const exactMisses = missRanges.length ? exactMissedFieldGoals(s) : [];
  const useExactMisses = exactMisses.length > 0;
  for (const m of exactMisses) {
    const rule = missRanges.find((r) => m.yards >= r.min && m.yards <= r.max);
    add(`fgmiss_at_${m.yards}`, `Missed FG (${m.yards} yds)`, m.count, m.count * (rule ? rule.points : 0));
  }

  const fgCap = scoring.fieldGoalYardBonusMax;
  const fromZero = scoring.countFromZero ?? [];
  for (const [key, per] of Object.entries(rules)) {
    if (!per) continue;
    if (SPECIAL_KEYS.has(key)) continue;
    if (useDistance && key === "fgm") continue;
    if (key.startsWith("fgmiss_at_")) continue;
    if (useExactMisses && MISS_BUCKET_RE.test(key)) continue;
    let value = statValue(s, key);
    // CBS "0+" yardage: a negative game total scores 0 for a stat that counts from zero
    if (value < 0 && fromZero.length && fromZero.includes(key)) value = 0;
    if (!value) continue;
    if (key === "fgm_yds_over_30" && fgCap !== null && fgCap !== undefined && per > 0) {
      // per-kick cap on the yardage bonus (CBS: +0.1 per yard from 31 to 49, +2 at 50+)
      const paid = Math.max(0, value - fieldGoalExcessYards(s, 30 + fgCap / per));
      add(key, STAT_BY_KEY[key]?.label ?? key, paid, paid * per);
      continue;
    }
    add(key, STAT_BY_KEY[key]?.label ?? key, value, value * per);
  }

  // Team defense tiers
  if (pos === "DEF" && playedGame(s)) {
    if ("pts_allow" in s && scoring.pointsAllowedTiers.length) {
      const pa = num(s.pts_allow);
      add("pts_allow", `Points Allowed (${pa})`, pa, tierPoints(pa, scoring.pointsAllowedTiers));
    }
    if ("yds_allow" in s && scoring.yardsAllowedTiers.length) {
      const ya = num(s.yds_allow);
      add("yds_allow", `Yards Allowed (${ya})`, ya, tierPoints(ya, scoring.yardsAllowedTiers));
    }
  }

  // Milestone bonuses
  for (const b of scoring.bonuses ?? []) {
    if (b.positions && b.positions.length && !b.positions.includes(pos)) continue;
    const value = statValue(s, b.stat);
    if (value < b.threshold) continue;
    let times = 1;
    if (b.repeatEvery && b.repeatEvery > 0) times += Math.floor((value - b.threshold) / b.repeatEvery);
    add(`bonus:${b.id}`, b.label, value, b.points * times);
  }

  // Long touchdown bonuses (data provides 40+ and 50+ buckets)
  for (const lt of scoring.longTdBonuses ?? []) {
    const bucket = lt.minYards >= 50 ? "50p" : lt.minYards >= 40 ? "40p" : null;
    if (!bucket) continue;
    const count = num(s[`rush_td_${bucket}`]) + num(s[`rec_td_${bucket}`]) + num(s[`pass_td_${bucket}`]);
    if (count) add(`longtd:${lt.minYards}`, `${lt.minYards}+ yard TD bonus`, count, count * lt.points);
  }

  let total = breakdown.reduce((a, l) => a + l.points, 0);
  if (scoring.negativePointsFloor !== null && scoring.negativePointsFloor !== undefined) {
    total = Math.max(scoring.negativePointsFloor, total);
  }
  const decimals = scoring.decimals ?? 2;
  total = scoring.roundToDecimals ? round(total, decimals) : total;
  for (const l of breakdown) l.points = round(l.points, 2);
  breakdown.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { points: total, breakdown };
}

/** Convenience: just the number */
export function points(stats: StatMap | null | undefined, position: string, scoring: LeagueSettings["scoring"]): number {
  return calcPoints(stats, position, scoring).points;
}

/** Stat keys that represent touchdowns (used for live TD alerts) */
export const TOUCHDOWN_KEYS = ["pass_td", "rush_td", "rec_td", "def_td", "def_st_td", "st_td", "fum_rec_td", "idp_def_td"];
