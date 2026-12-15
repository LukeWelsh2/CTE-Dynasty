// Pure playoff bracket structure: seeded single-elimination plans, byes, (re)seeding, labels, weeks,
// side brackets (3rd place, consolation, toilet bowl) and final placement. Shared by the real bracket
// (bracket.ts) and the Monte Carlo simulation (sim/core.ts). No database access.
import type { LeagueSettings } from "@/lib/settings/schema";
import { segmentedFits } from "@/lib/ui/segmented";

export type BracketKind = "WINNERS" | "THIRD" | "PLACEMENT" | "CONSOLATION" | "TOILET";

/** Matchup.bracketSlot = base + slot (slots are 1-based within a round). */
export const SLOT_BASE: Record<BracketKind, number> = { WINNERS: 0, THIRD: 100, CONSOLATION: 200, TOILET: 300, PLACEMENT: 400 };

export const BRACKET_TITLES: Record<BracketKind, string> = {
  WINNERS: "Championship bracket",
  THIRD: "3rd place game",
  PLACEMENT: "Placement games",
  CONSOLATION: "Consolation bracket",
  TOILET: "Toilet Bowl",
};

export function bracketKindOf(m: { isPlayoff: boolean; isConsolation: boolean; bracketSlot: number | null }): BracketKind | null {
  if (!m.isPlayoff) return null;
  const s = m.bracketSlot ?? 0;
  if (!m.isConsolation) return "WINNERS";
  if (s >= SLOT_BASE.PLACEMENT) return "PLACEMENT";
  if (s >= SLOT_BASE.TOILET) return "TOILET";
  if (s >= SLOT_BASE.CONSOLATION) return "CONSOLATION";
  return "THIRD";
}

export function localSlot(kind: BracketKind, bracketSlot: number | null): number {
  return (bracketSlot ?? 1) - SLOT_BASE[kind];
}

export interface BracketPlan {
  /** number of teams in the bracket */
  teams: number;
  /** bracket size (next power of two) */
  size: number;
  rounds: number;
  /** first-round byes (go to the top seeds) */
  byes: number;
  /** seed at each bracket position (1-based seeds; values > teams are empty = bye) */
  positions: number[];
}

/** Standard seeded positions for a power-of-two bracket: 8 → [1,8,4,5,2,7,3,6]. */
export function seedPositions(size: number): number[] {
  let pos = [1];
  while (pos.length < size) {
    const n = pos.length * 2;
    pos = pos.flatMap((s) => [s, n + 1 - s]);
  }
  return pos;
}

const isPow2 = (n: number) => n >= 1 && (n & (n - 1)) === 0;

/**
 * Global seed order for a conference playoff field (each field = one conference's teams by conference seed, the
 * conference with the better #1 seed first). Two equal power-of-two fields are placed so each conference fills one
 * half of the standard bracket and the conference winners meet in the final: 2×4 → [A1, B1, B2, A2, A3, B3, B4, A4]
 * (quarterfinals A1–A4, A2–A3, B1–B4, B2–B3). Any other shape is ordered by tier (A1, B1, A2, B2, …).
 */
export function interleaveConferenceSeeds<T>(fields: readonly (readonly T[])[]): T[] {
  const live = fields.filter((f) => f.length > 0);
  if (live.length === 2 && live[0]!.length === live[1]!.length && isPow2(live[0]!.length)) {
    const p = live[0]!.length;
    const positions = seedPositions(2 * p);
    const top = positions.slice(0, p).sort((a, b) => a - b);
    const bottom = positions.slice(p).sort((a, b) => a - b);
    const out = new Array<T>(2 * p);
    top.forEach((seed, k) => (out[seed - 1] = live[0]![k]!));
    bottom.forEach((seed, k) => (out[seed - 1] = live[1]![k]!));
    return out;
  }
  const out: T[] = [];
  const depth = Math.max(0, ...live.map((f) => f.length));
  for (let k = 0; k < depth; k++) for (const f of live) if (k < f.length) out.push(f[k]!);
  return out;
}

/** True when `interleaveConferenceSeeds` keeps the conferences on separate bracket halves for these field sizes. */
export function conferenceHalves(sizes: readonly number[]): boolean {
  const live = sizes.filter((n) => n > 0);
  return live.length === 2 && live[0] === live[1] && isPow2(live[0]!);
}

export function bracketPlan(teams: number): BracketPlan {
  const n = Math.max(0, Math.floor(teams));
  if (n < 2) return { teams: n, size: n, rounds: 0, byes: 0, positions: n === 1 ? [1] : [] };
  let size = 1;
  while (size < n) size *= 2;
  return { teams: n, size, rounds: Math.round(Math.log2(size)), byes: size - n, positions: seedPositions(size) };
}

export interface Pairing {
  slot: number;
  /** local seeds; null = empty (bye) */
  home: number | null;
  away: number | null;
}

const key = (round: number, slot: number) => `${round}:${slot}`;
export const advKey = key;

/**
 * Pairings for a round. `advancers` maps "round:slot" → the local seed that advanced from that game
 * (winner, or loser for a losers-advance bracket). Returns null when an earlier game is undecided.
 * Round 1 includes bye pairings (one side null). With reseed, later rounds pair best remaining seed vs worst.
 */
export function roundPairings(plan: BracketPlan, round: number, reseed: boolean, advancers: ReadonlyMap<string, number>): Pairing[] | null {
  if (round < 1 || round > plan.rounds) return null;
  if (round === 1) {
    const out: Pairing[] = [];
    for (let s = 1; s <= plan.size / 2; s++) {
      const a = plan.positions[2 * s - 2]!;
      const b = plan.positions[2 * s - 1]!;
      const sa = a <= plan.teams ? a : null;
      const sb = b <= plan.teams ? b : null;
      const [home, away] = sa !== null && sb !== null ? (sa < sb ? [sa, sb] : [sb, sa]) : [sa ?? sb, null];
      out.push({ slot: s, home, away });
    }
    return out;
  }
  const prev = roundPairings(plan, round - 1, reseed, advancers);
  if (!prev) return null;
  const adv: (number | null)[] = [];
  for (const p of prev) {
    if (p.home !== null && p.away !== null) {
      const w = advancers.get(key(round - 1, p.slot));
      if (w === undefined) return null;
      adv.push(w);
    } else adv.push(p.home ?? p.away);
  }
  const out: Pairing[] = [];
  if (reseed) {
    const alive = adv.filter((x): x is number => x !== null).sort((a, b) => a - b);
    const games = plan.size / 2 ** round;
    for (let s = 1; s <= games; s++) {
      const hi = alive[s - 1] ?? null;
      const lo = alive[alive.length - s] ?? null;
      out.push(hi !== null && lo !== null && hi !== lo ? { slot: s, home: hi, away: lo } : { slot: s, home: hi ?? lo, away: null });
    }
    return out;
  }
  for (let s = 1; s <= adv.length / 2; s++) {
    const a = adv[2 * s - 2] ?? null;
    const b = adv[2 * s - 1] ?? null;
    if (a !== null && b !== null) out.push(a < b ? { slot: s, home: a, away: b } : { slot: s, home: b, away: a });
    else out.push({ slot: s, home: a ?? b, away: null });
  }
  return out;
}

/** The seed left standing after the final (null until decided). */
export function bracketWinner(plan: BracketPlan, reseed: boolean, advancers: ReadonlyMap<string, number>): number | null {
  if (plan.rounds === 0) return plan.teams === 1 ? 1 : null;
  const last = roundPairings(plan, plan.rounds, reseed, advancers);
  if (!last || !last[0]) return null;
  const g = last[0];
  if (g.home !== null && g.away !== null) return advancers.get(key(plan.rounds, g.slot)) ?? null;
  return g.home ?? g.away;
}

// ───────── Labels & weeks ─────────

export function roundLabel(kind: BracketKind, round: number, rounds: number): string {
  const fromEnd = rounds - round;
  const generic = fromEnd === 0 ? "Final" : fromEnd === 1 ? "Semifinal" : fromEnd === 2 ? "Quarterfinal" : `Round of ${2 ** (fromEnd + 1)}`;
  switch (kind) {
    case "WINNERS":
      return fromEnd === 0 ? "Championship" : generic;
    case "THIRD":
      return "3rd Place";
    case "PLACEMENT":
      return fromEnd === 0 ? "5th Place" : "Placement Semifinal";
    case "CONSOLATION":
      return `Consolation ${generic}`;
    case "TOILET":
      return fromEnd === 0 ? "Toilet Bowl" : fromEnd === 1 ? "Toilet Bowl Semifinal" : `Toilet Bowl Round ${round}`;
  }
}

/** Short column heading for a round of the championship bracket ("Quarterfinals", "Semifinals", "Championship"). */
export function roundHeading(round: number, rounds: number): string {
  const fromEnd = rounds - round;
  if (fromEnd === 0) return "Championship";
  if (fromEnd === 1) return "Semifinals";
  if (fromEnd === 2) return "Quarterfinals";
  return `Round of ${2 ** (fromEnd + 1)}`;
}

export interface PlayoffSchedule {
  plan: BracketPlan;
  /** NFL weeks for each round of the championship bracket (index 0 = round 1). Multi-week rounds sum scores. */
  roundWeeks: number[][];
  firstWeek: number;
  lastWeek: number;
}

/**
 * Weeks per round follow settings.playoffs.startWeek / weeksPerRound; the championship spans
 * weeksPerRound + championshipWeeks − 1 weeks (consistent with lastFantasyWeek()).
 */
export function playoffSchedule(settings: LeagueSettings, teamCount?: number): PlayoffSchedule {
  const p = settings.playoffs;
  const n = Math.max(0, Math.min(p.teams, teamCount ?? p.teams));
  const plan = bracketPlan(n);
  const wpr = Math.max(1, p.weeksPerRound);
  const cw = Math.max(1, p.championshipWeeks);
  const roundWeeks: number[][] = [];
  for (let r = 1; r <= plan.rounds; r++) {
    const start = p.startWeek + (r - 1) * wpr;
    const len = r === plan.rounds ? wpr + cw - 1 : wpr;
    roundWeeks.push(Array.from({ length: len }, (_, i) => start + i));
  }
  const all = roundWeeks.flat();
  return { plan, roundWeeks, firstWeek: all[0] ?? p.startWeek, lastWeek: all[all.length - 1] ?? p.startWeek };
}

export function weekRangeLabel(weeks: number[]): string {
  if (!weeks.length) return "";
  return weeks.length === 1 ? `Week ${weeks[0]}` : `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}`;
}

// ───────── Side brackets ─────────

export interface SideBracketPlan {
  kind: "CONSOLATION" | "TOILET";
  /** team ids in local seed order (local seed = index + 1). Consolation: best first. Toilet bowl: worst first. */
  teamIds: string[];
  plan: BracketPlan;
  /** championship-bracket round in which this bracket's round 1 is played, minus 1 */
  offset: number;
}

/**
 * Split the teams that missed the playoffs into consolation / toilet-bowl pools. `nonPlayoff` is ordered
 * best → worst (regular-season rank). When both are enabled the better half plays the consolation bracket
 * and the worse half the toilet bowl. Pools are capped so every side bracket finishes with the championship.
 */
export function sideBrackets(nonPlayoff: string[], mainRounds: number, opts: { consolation: boolean; toilet: boolean }): SideBracketPlan[] {
  if (mainRounds < 1 || nonPlayoff.length < 2) return [];
  const cap = 2 ** mainRounds;
  const out: SideBracketPlan[] = [];
  let consPool: string[] = [];
  let toiletPool: string[] = [];
  if (opts.consolation && opts.toilet) {
    const half = Math.ceil(nonPlayoff.length / 2);
    consPool = nonPlayoff.slice(0, half);
    toiletPool = nonPlayoff.slice(half);
  } else if (opts.consolation) consPool = nonPlayoff;
  else if (opts.toilet) toiletPool = nonPlayoff;
  consPool = consPool.slice(0, cap);
  toiletPool = toiletPool.slice(Math.max(0, toiletPool.length - cap));
  if (consPool.length >= 2) {
    const plan = bracketPlan(consPool.length);
    out.push({ kind: "CONSOLATION", teamIds: consPool, plan, offset: mainRounds - plan.rounds });
  }
  if (toiletPool.length >= 2) {
    const plan = bracketPlan(toiletPool.length);
    out.push({ kind: "TOILET", teamIds: [...toiletPool].reverse(), plan, offset: mainRounds - plan.rounds });
  }
  return out;
}

// ───────── Placement games (5th / 7th place) ─────────

export type PlacementGame = "FIFTH" | "SEVENTH";

export interface PlacementShape {
  /** teams in the pool: the playoff teams knocked out in the round before the semifinals (places 5..4+size) */
  size: number;
  /** placement rounds (1 or 2) */
  rounds: number;
  /** championship-bracket rounds played before placement round 1 (placement round r = global round offset + r) */
  offset: number;
  fifth: boolean;
  seventh: boolean;
}

/** Real (non-bye) games in a championship-bracket round — structural, independent of results. */
export function realGamesInRound(plan: BracketPlan, round: number): number {
  if (round < 1 || round > plan.rounds) return 0;
  return round === 1 ? plan.size / 2 - plan.byes : plan.size / 2 ** round;
}

/**
 * Placement games (settings.playoffs.placementGames) among teams eliminated in the round before the semifinals.
 * 2 teams: one 5th place game (championship week). 3 teams: a semifinal (top team has a bye) then the 5th place game.
 * 4 teams: placement semifinals, then the 5th place game (winners) and/or the 7th place game (losers).
 * The 7th place game needs a 4-team pool (8+ playoff teams). Null when there is nothing to play.
 */
export function placementShape(plan: BracketPlan, games: readonly PlacementGame[] | undefined): PlacementShape | null {
  if (!games?.length || plan.rounds < 3) return null;
  const size = realGamesInRound(plan, plan.rounds - 2);
  const fifth = games.includes("FIFTH");
  const seventh = games.includes("SEVENTH") && size >= 4;
  if (size < 2 || (!fifth && !seventh)) return null;
  if (size === 2) return fifth ? { size, rounds: 1, offset: plan.rounds - 1, fifth, seventh: false } : null;
  if (size === 3) return fifth ? { size, rounds: 2, offset: plan.rounds - 2, fifth, seventh: false } : null;
  return { size: 4, rounds: 2, offset: plan.rounds - 2, fifth, seventh };
}

/**
 * Placement pairings for a round (local seeds: 1 = best playoff seed in the pool). `advancers` maps
 * "round:slot" → winning local seed. Null while an earlier placement game is undecided.
 */
export function placementPairings(shape: PlacementShape, round: number, advancers: ReadonlyMap<string, number>): Pairing[] | null {
  if (round < 1 || round > shape.rounds) return null;
  if (round === 1) {
    if (shape.size === 2) return [{ slot: 1, home: 1, away: 2 }];
    if (shape.size === 3) return [{ slot: 1, home: 2, away: 3 }];
    return [
      { slot: 1, home: 1, away: 4 },
      { slot: 2, home: 2, away: 3 },
    ];
  }
  if (shape.size === 3) {
    const w = advancers.get(key(1, 1));
    return w === undefined ? null : [{ slot: 1, home: 1, away: w }];
  }
  const r1 = placementPairings(shape, 1, advancers)!;
  const res = r1.map((p) => {
    const w = advancers.get(key(1, p.slot));
    return w === undefined ? null : { w, l: w === p.home ? p.away! : p.home! };
  });
  if (res.some((x) => x === null)) return null;
  const [a, b] = res as { w: number; l: number }[];
  const out: Pairing[] = [];
  if (shape.fifth) out.push({ slot: 1, home: Math.min(a!.w, b!.w), away: Math.max(a!.w, b!.w) });
  if (shape.seventh) out.push({ slot: 2, home: Math.min(a!.l, b!.l), away: Math.max(a!.l, b!.l) });
  return out;
}

export function placementLabel(shape: PlacementShape, round: number, slot: number): string {
  if (round === shape.rounds) return slot === 2 ? "7th Place" : "5th Place";
  return shape.size === 3 ? "5th Place Semifinal" : "Placement Semifinal";
}

/** Pool order (local seeds, best finish first) once every placement game is decided; null before. */
export function placementOrder(shape: PlacementShape, advancers: ReadonlyMap<string, number>): number[] | null {
  const pairs = (r: number) => placementPairings(shape, r, advancers);
  const result = (r: number, p: Pairing) => {
    const w = advancers.get(key(r, p.slot));
    return w === undefined ? null : { w, l: w === p.home ? p.away! : p.home! };
  };
  if (shape.size === 2) {
    const r = result(1, pairs(1)![0]!);
    return r ? [r.w, r.l] : null;
  }
  if (shape.size === 3) {
    const semi = result(1, pairs(1)![0]!);
    const fin = pairs(2);
    if (!semi || !fin) return null;
    const f = result(2, fin[0]!);
    return f ? [f.w, f.l, semi.l] : null;
  }
  const r1 = pairs(1)!.map((p) => result(1, p));
  const r2 = pairs(2);
  if (r1.some((x) => !x) || !r2) return null;
  const winners = r1.map((x) => x!.w).sort((a, b) => a - b);
  const losers = r1.map((x) => x!.l).sort((a, b) => a - b);
  let top = winners;
  let bottom = losers;
  for (const p of r2) {
    const r = result(2, p);
    if (!r) return null;
    if (p.slot === 1) top = [r.w, r.l];
    else bottom = [r.w, r.l];
  }
  return [...top, ...bottom];
}

// ───────── Final placement ─────────

export interface PlacementInput {
  /** playoff teams in seed order */
  playoffTeams: string[];
  champion: string;
  /** championship-bracket round each non-champion playoff team was eliminated in */
  eliminatedRound: ReadonlyMap<string, number>;
  thirdPlace?: { winner: string; loser: string } | null;
  /** placement games: finishing order of the teams knocked out before the semifinals (5th, 6th, ...) */
  placement?: string[] | null;
  consolation?: { teamIds: string[]; winner: string; eliminatedRound: ReadonlyMap<string, number> } | null;
  /** toilet bowl: `last` lost the final; escapedRound = round in which each other team won its way out */
  toilet?: { teamIds: string[]; last: string; escapedRound: ReadonlyMap<string, number> } | null;
  /** regular-season rank for every team (tiebreak within a finishing group) */
  rankOf: ReadonlyMap<string, number>;
  /** every team, any order */
  allTeams: string[];
}

/** Final standings 1st..last from playoff results. */
export function finalPlacement(i: PlacementInput): string[] {
  const rank = (id: string) => i.rankOf.get(id) ?? 999;
  const seedOf = new Map(i.playoffTeams.map((id, k) => [id, k + 1]));
  const out: string[] = [i.champion];
  const done = new Set(out);
  const third = i.thirdPlace;
  const rest = i.playoffTeams.filter((id) => !done.has(id));
  // runner-up (lost in the final) first, then 3rd place game, then by elimination round, seed
  rest.sort((a, b) => (i.eliminatedRound.get(b) ?? 0) - (i.eliminatedRound.get(a) ?? 0) || (seedOf.get(a) ?? 99) - (seedOf.get(b) ?? 99));
  if (i.placement?.length) {
    const inPool = new Set(i.placement.filter((id) => rest.includes(id)));
    const slots = rest.map((id, k) => (inPool.has(id) ? k : -1)).filter((k) => k >= 0);
    const ordered = i.placement.filter((id) => inPool.has(id));
    slots.forEach((pos, j) => (rest[pos] = ordered[j]!));
  }
  const maxRound = Math.max(0, ...[...i.eliminatedRound.values()]);
  for (const id of rest.filter((x) => (i.eliminatedRound.get(x) ?? 0) === maxRound)) if (!done.has(id)) (out.push(id), done.add(id));
  if (third) for (const id of [third.winner, third.loser]) if (!done.has(id)) (out.push(id), done.add(id));
  for (const id of rest) if (!done.has(id)) (out.push(id), done.add(id));

  const cons = i.consolation;
  const toilet = i.toilet;
  const toiletSet = new Set(toilet?.teamIds ?? []);
  if (cons) {
    const group = [...cons.teamIds].sort((a, b) => {
      if (a === cons.winner) return -1;
      if (b === cons.winner) return 1;
      return (cons.eliminatedRound.get(b) ?? 0) - (cons.eliminatedRound.get(a) ?? 0) || rank(a) - rank(b);
    });
    for (const id of group) if (!done.has(id)) (out.push(id), done.add(id));
  }
  const others = i.allTeams.filter((id) => !done.has(id) && !toiletSet.has(id)).sort((a, b) => rank(a) - rank(b));
  for (const id of others) (out.push(id), done.add(id));
  if (toilet) {
    const group = toilet.teamIds.filter((id) => id !== toilet.last).sort((a, b) => (toilet.escapedRound.get(a) ?? 99) - (toilet.escapedRound.get(b) ?? 99) || rank(a) - rank(b));
    for (const id of [...group, toilet.last]) if (!done.has(id)) (out.push(id), done.add(id));
  }
  for (const id of i.allTeams) if (!done.has(id)) (out.push(id), done.add(id));
  return out;
}

// ───────── Tied playoff games ─────────

export type PlayoffTiebreaker = "BENCH_POINTS" | "HIGHER_SEED" | "HIGHEST_STARTER" | "COIN_FLIP";

export interface TiedGame {
  /** stable key for the deterministic coin flip */
  key: string;
  homeTeamId: string;
  awayTeamId: string;
  homeSeed: number | null;
  awaySeed: number | null;
  /** [home, away] summed over the game's weeks, when known */
  bench?: [number, number] | null;
  highestStarter?: [number, number] | null;
}

/** Winner of a tied playoff game using settings.standings.playoffMatchupTiebreakers (in order). */
export function resolvePlayoffTie(chain: readonly PlayoffTiebreaker[], g: TiedGame, coin: (key: string) => number): string {
  for (const tb of chain) {
    if (tb === "BENCH_POINTS" && g.bench && g.bench[0] !== g.bench[1]) return g.bench[0] > g.bench[1] ? g.homeTeamId : g.awayTeamId;
    if (tb === "HIGHEST_STARTER" && g.highestStarter && g.highestStarter[0] !== g.highestStarter[1])
      return g.highestStarter[0] > g.highestStarter[1] ? g.homeTeamId : g.awayTeamId;
    if (tb === "HIGHER_SEED" && g.homeSeed !== null && g.awaySeed !== null && g.homeSeed !== g.awaySeed) return g.homeSeed < g.awaySeed ? g.homeTeamId : g.awayTeamId;
    if (tb === "COIN_FLIP") return coin(g.key) % 2 === 0 ? g.homeTeamId : g.awayTeamId;
  }
  return (g.homeSeed ?? 99) <= (g.awaySeed ?? 99) ? g.homeTeamId : g.awayTeamId;
}

/** Last place by settings.niche.lastPlaceDeterminedBy (default: toilet-bowl loser = order from finalPlacement). */
export function applyLastPlaceRule(
  order: string[],
  rule: "TOILET_BOWL_LOSER" | "REGULAR_SEASON_RECORD" | "POINTS_FOR" | undefined,
  info: { rankOf: ReadonlyMap<string, number>; pointsFor: ReadonlyMap<string, number>; playoffTeams: readonly string[] },
): string[] {
  if (!rule || rule === "TOILET_BOWL_LOSER" || order.length < 2) return order;
  const pool = order.filter((id) => !info.playoffTeams.includes(id));
  if (!pool.length) return order;
  const last =
    rule === "REGULAR_SEASON_RECORD"
      ? [...pool].sort((a, b) => (info.rankOf.get(b) ?? 0) - (info.rankOf.get(a) ?? 0))[0]!
      : [...pool].sort((a, b) => (info.pointsFor.get(a) ?? 0) - (info.pointsFor.get(b) ?? 0))[0]!;
  return [...order.filter((id) => id !== last), last];
}

// ───────── Playoff Bracket page: segments, fit-tree layout, hub value, state line (pure, display only) ─────────
// Inputs are structural (a subset of PlayoffsView / BracketView from ./view) so these stay free of server imports.

/** What `bracketSegments` reads from a bracket view. */
export interface SegmentBracketLike {
  kind: BracketKind;
  title: string;
  picks: [number, number] | null;
}

export interface SegmentViewLike {
  brackets: readonly SegmentBracketLike[];
  placement: { teamCount: number } | null;
  /** teams in the league and in the championship bracket (placement pick range under rookie-pick brackets) */
  teamCount: number;
  playoffTeams: number;
}

export interface BracketSegment {
  /** the `?bracket=` value */
  key: string;
  kind: BracketKind;
  /** full label (chips, the board's accessible name): "Championship", "Rookie Picks 1–3", "Placement · Picks 7–8" */
  label: string;
  /** short label for a segmented control: "Championship", "Picks 1–3", "Placement" */
  short: string;
  /** rookie draft picks the bracket decides (rookie-pick brackets and their placement games) */
  picks: [number, number] | null;
}

export const SEGMENT_KEYS: Record<BracketKind, string> = { WINNERS: "championship", CONSOLATION: "consolation", TOILET: "toilet", PLACEMENT: "placement", THIRD: "third" };

const range = (p: [number, number]) => (p[0] === p[1] ? `${p[0]}` : `${p[0]}–${p[1]}`);

/**
 * The Playoff Bracket page's segments: Championship, then each side bracket in the view's order with the title the
 * bracket model gives it (Consolation / Toilet Bowl, or under settings.playoffs.rookiePickBrackets the two rookie-pick
 * brackets labelled with their pick ranges), then Placement Games when the view has them (labelled with their
 * rookie-pick range under rookie-pick brackets). Never a fixed list: a league with one bracket gets one segment (the
 * page then shows no control).
 */
export function bracketSegments(settings: Pick<LeagueSettings, "playoffs">, view: SegmentViewLike): BracketSegment[] {
  const out: BracketSegment[] = [];
  const rookie = !!settings.playoffs.rookiePickBrackets;
  for (const b of view.brackets) {
    if (b.kind === "WINNERS") {
      out.push({ key: SEGMENT_KEYS.WINNERS, kind: "WINNERS", label: "Championship", short: "Championship", picks: null });
      continue;
    }
    if (b.picks) {
      out.push({ key: SEGMENT_KEYS[b.kind], kind: b.kind, label: `Rookie Picks ${range(b.picks)}`, short: `Picks ${range(b.picks)}`, picks: b.picks });
      continue;
    }
    const label = b.kind === "CONSOLATION" ? "Consolation" : b.kind === "TOILET" ? "Toilet Bowl" : b.title;
    out.push({ key: SEGMENT_KEYS[b.kind], kind: b.kind, label, short: label, picks: null });
  }
  if (view.placement && view.placement.teamCount >= 2) {
    const first = view.teamCount - view.playoffTeams + 1;
    const picks: [number, number] | null = rookie ? [first, first + view.placement.teamCount - 1] : null;
    out.push({ key: SEGMENT_KEYS.PLACEMENT, kind: "PLACEMENT", label: picks ? `Placement · Picks ${range(picks)}` : "Placement Games", short: "Placement", picks });
  }
  // a championship segment always leads (a view always has its championship bracket first)
  out.sort((a, b) => (a.kind === "WINNERS" ? -1 : b.kind === "WINNERS" ? 1 : 0));
  return out;
}

/** The selected segment for a `?bracket=` value (unknown values fall back to the first segment). */
export function pickSegment(segments: readonly BracketSegment[], param: string | null | undefined): BracketSegment | null {
  if (!segments.length) return null;
  const v = (param ?? "").toLowerCase();
  return segments.find((s) => s.key === v) ?? segments[0]!;
}

/**
 * Whether the bracket picker's short labels fit its switch (the capsule under the Standings tab strip) on a 360px
 * phone: the kit's own rule (`segmentedFits`, @/lib/ui/segmented), so the page and the kit never disagree.
 * "Championship · Consolation · Toilet Bowl" fits; four pick ranges fall back to the kit's scrolling chip row with
 * the long labels.
 */
export function segmentsFit(labels: readonly string[]): boolean {
  return segmentedFits(labels, "switch");
}

// ── Fit-to-width tree geometry (bracket-spec §3.2). Vertical positions in px; columns are indices (CSS does x). ──

export const TREE = {
  /** column head: caps round name + week line */
  head: 34,
  /** head → first card */
  headGap: 8,
  /** game card (27 + 1 + 27 + 1) */
  card: 56,
  /** bye card (one row), centred in its 56 slot */
  bye: 28,
  /** first-round card ↔ card */
  gap: 12,
  /** champion / winner node */
  node: 62,
  /** node ↔ final card */
  nodeGap: 18,
  /** final card ↔ "3RD PLACE" caption */
  thirdCap: 22,
  /** caption ↔ 3rd place card */
  thirdCard: 18,
} as const;

/** Column gutter (the connector arms live in it): 16, or 12 under 375px. */
export const treeGutter = (width: number) => (width < 375 ? 12 : 16);

export interface TreeRoundInput {
  /** slots of the round's tree games (a side bracket's 3rd place game is passed as `extra`, not here) */
  slots: readonly number[];
  /** slots drawn as one-row bye cards (round 1 only) */
  byes?: readonly number[];
}

export interface TreeCard {
  round: number;
  slot: number;
  col: number;
  /** top of the card's slot (a bye card is centred in it: +14) */
  y: number;
  bye: boolean;
}

export interface TreeArm {
  /** t: ┐ from the upper feeder; b: ┘ from the lower feeder; s: ─ stub into the target */
  kind: "t" | "b" | "s";
  /** column whose right edge the arm starts from */
  col: number;
  y: number;
  h: number;
  /** feeder (round, slot) for t / b; both feeders for s */
  from: [number, number][];
  to: [number, number];
}

export interface TreeLayout {
  rounds: number;
  cols: number;
  /** the winner gets a column of its own (fewer than 3 rounds); otherwise the node sits above the final */
  champCol: boolean;
  height: number;
  cards: TreeCard[];
  arms: TreeArm[];
  /** champion / winner node and the 1px line that joins it to the final */
  node: { col: number; y: number; h: number; line: { kind: "v" | "s"; col: number; y: number; h: number } } | null;
  /** extra card under the final (3rd place game, a 7th place game): caption and card tops */
  extra: { col: number; capY: number; y: number } | null;
}

/**
 * Bracket tree geometry (bracket-spec §3.2): first-round slots stacked 56 + 12 apart, every later card centred on its
 * two feeders (slots 2s−1 and 2s of the round before), the champion node 18 above the final (or in its own column
 * when the bracket has fewer than 3 rounds), and an optional extra card ("3RD PLACE") 22 + 18 under the final. All y
 * values include the column head; `height` is the board height. 6-team championship: QF 0 / 68 / 136 / 204, SF 34 /
 * 170, final 102, height 304; 3-team side bracket: 168.
 */
export function treeLayout(rounds: readonly TreeRoundInput[], opts: { extra?: boolean; node?: boolean } = {}): TreeLayout {
  const R = rounds.length;
  const empty: TreeLayout = { rounds: 0, cols: 0, champCol: false, height: 0, cards: [], arms: [], node: null, extra: null };
  if (!R || !rounds[0]!.slots.length) return empty;
  const node = opts.node !== false;
  const champCol = node && R < 3;
  const cols = R + (champCol ? 1 : 0);
  const pitch = TREE.card + TREE.gap;
  // y (relative to the first card) by round → slot
  const ys: Map<number, number>[] = [];
  const first = [...rounds[0]!.slots].sort((a, b) => a - b);
  const minSlot = first[0]!;
  ys.push(new Map(first.map((s) => [s, (s - minSlot) * pitch])));
  for (let r = 1; r < R; r++) {
    const prev = ys[r - 1]!;
    const m = new Map<number, number>();
    for (const s of rounds[r]!.slots) {
      const a = prev.get(2 * s - 1);
      const b = prev.get(2 * s);
      const y = a !== undefined && b !== undefined ? (a + b) / 2 : (a ?? b ?? (prev.size ? Math.min(...prev.values()) : 0));
      m.set(s, y);
    }
    ys.push(m);
  }
  const lastSlots = [...rounds[R - 1]!.slots].sort((a, b) => a - b);
  const fy = ys[R - 1]!.get(lastSlots[0]!) ?? 0;
  const n1Span = Math.max(...ys[0]!.values()) + TREE.card;
  let top = 0;
  if (node && !champCol) top = Math.max(0, TREE.node + TREE.nodeGap - fy);
  let h = n1Span;
  // every card's bottom (later rounds never reach below round 1, but a lone feeder can)
  for (const m of ys) for (const y of m.values()) h = Math.max(h, y + TREE.card);
  if (opts.extra) h = Math.max(h, fy + TREE.card + TREE.thirdCap + TREE.thirdCard + TREE.card);
  if (champCol) h = Math.max(h, fy + TREE.card / 2 + TREE.node / 2);
  const T = (y: number) => TREE.head + TREE.headGap + top + y;
  const cards: TreeCard[] = [];
  rounds.forEach((rd, r) => {
    const byes = new Set(rd.byes ?? []);
    for (const s of rd.slots) cards.push({ round: r + 1, slot: s, col: r, y: T(ys[r]!.get(s)!), bye: byes.has(s) });
  });
  const arms: TreeArm[] = [];
  for (let r = 1; r < R; r++) {
    const prev = ys[r - 1]!;
    for (const s of rounds[r]!.slots) {
      const ct = ys[r]!.get(s)! + TREE.card / 2;
      const fa = prev.has(2 * s - 1) ? 2 * s - 1 : null;
      const fb = prev.has(2 * s) ? 2 * s : null;
      const from: [number, number][] = [];
      if (fa !== null) {
        const ca = prev.get(fa)! + TREE.card / 2;
        arms.push({ kind: "t", col: r - 1, y: T(Math.min(ca, ct)), h: Math.abs(ct - ca), from: [[r, fa]], to: [r + 1, s] });
        from.push([r, fa]);
      }
      if (fb !== null) {
        const cb = prev.get(fb)! + TREE.card / 2;
        arms.push({ kind: "b", col: r - 1, y: T(Math.min(ct, cb)), h: Math.abs(cb - ct), from: [[r, fb]], to: [r + 1, s] });
        from.push([r, fb]);
      }
      if (from.length) arms.push({ kind: "s", col: r - 1, y: T(ct), h: 0, from, to: [r + 1, s] });
    }
  }
  let nodeOut: TreeLayout["node"] = null;
  if (node) {
    nodeOut = champCol
      ? { col: R, y: T(fy + TREE.card / 2 - TREE.node / 2), h: TREE.node, line: { kind: "s", col: R - 1, y: T(fy + TREE.card / 2), h: 0 } }
      : { col: R - 1, y: T(fy - TREE.nodeGap - TREE.node), h: TREE.node, line: { kind: "v", col: R - 1, y: T(fy - TREE.nodeGap), h: TREE.nodeGap } };
  }
  const extra = opts.extra ? { col: R - 1, capY: T(fy + TREE.card + TREE.thirdCap), y: T(fy + TREE.card + TREE.thirdCap + TREE.thirdCard) } : null;
  return { rounds: R, cols, champCol, height: TREE.head + TREE.headGap + top + h + 2, cards, arms, node: nodeOut, extra };
}

/** Fit (columns fill the width) unless the bracket is deeper than 3 rounds; the page also switches below 375px. */
export function treeMode(rounds: number): "fit" | "scroll" {
  return rounds > 3 ? "scroll" : "fit";
}

// ── The hub's "Playoff Bracket" card value (bracket-spec §1.1) ──

export interface HubRoundLike {
  heading: string;
  weeks: readonly number[];
  games: readonly { status: "PROJECTED" | "UPCOMING" | "LIVE" | "FINAL"; bye: boolean }[];
}

export interface HubViewLike {
  mode: "LIVE" | "PROJECTED";
  champion: { abbrev: string; name: string } | null;
  schedule: { firstWeek: number };
  /** the championship bracket's rounds */
  rounds: readonly HubRoundLike[];
  /** the 3rd place game (live alongside the final) */
  third?: { status: "PROJECTED" | "UPCOMING" | "LIVE" | "FINAL" } | null;
}

export interface BracketHubValue {
  /** week: "Week 15" (the next playoff week) · live: a round is being played · champion: the title is decided */
  kind: "week" | "live" | "champion";
  /** "Week 15" · "Quarterfinals · Live" · the champion's abbreviation */
  text: string;
  /** a narrow form: "Wk 15" · "Live" · the abbreviation */
  short: string;
  /** spoken: "Next playoff week: Week 15" · "Quarterfinals, live" · "Champion: Team A" */
  label: string;
}

const weeksText = (weeks: readonly number[]) => (weeks.length > 1 ? `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}` : weeks.length ? `Week ${weeks[0]}` : "");

/** The round being played or next to be played (null when every round is final). */
export function currentRound<T extends HubRoundLike>(rounds: readonly T[]): T | null {
  for (const r of rounds) {
    const real = r.games.filter((g) => !g.bye);
    if (!real.length) continue;
    if (!real.every((g) => g.status === "FINAL")) return r;
  }
  return null;
}

/**
 * The hub card's trailing value: the champion once decided, "‹Round› · Live" while a playoff week is on, else the next
 * playoff week ("Week 15"; after the quarterfinals "Week 16").
 */
export function bracketHubValue(view: HubViewLike): BracketHubValue {
  if (view.champion) return { kind: "champion", text: view.champion.abbrev, short: view.champion.abbrev, label: `Champion: ${view.champion.name}` };
  if (view.mode === "LIVE") {
    const live = view.rounds.find((r) => r.games.some((g) => !g.bye && g.status === "LIVE")) ?? (view.third?.status === "LIVE" ? view.rounds[view.rounds.length - 1] : undefined);
    if (live) return { kind: "live", text: `${live.heading} · Live`, short: "Live", label: `${live.heading}, live` };
    const next = currentRound(view.rounds);
    if (next && next.weeks.length) return { kind: "week", text: `Week ${next.weeks[0]}`, short: `Wk ${next.weeks[0]}`, label: `Next playoff week: Week ${next.weeks[0]}` };
  }
  const w = view.rounds[0]?.weeks[0] ?? view.schedule.firstWeek;
  return { kind: "week", text: `Week ${w}`, short: `Wk ${w}`, label: `Playoffs start Week ${w}` };
}

// ── The page's state line under the title (bracket-spec §2.2) ──

export interface StateLine {
  kind: "projected" | "upcoming" | "live" | "final" | "champion";
  /** the text after the live dot / trophy */
  text: string;
  /** the champion's name (kind "champion": bold in the line) */
  strong?: string;
}

/**
 * "If the season ended today · after Week 11" · "Quarterfinals · Week 15" · "● Quarterfinals · Live · Week 15" ·
 * "Quarterfinals · Final" · "🏆 Champion · Team A". `afterWeek` = the last regular-season week with every game final.
 */
export function bracketStateLine(view: HubViewLike & { championName?: string | null }, afterWeek: number): StateLine {
  if (view.champion) return { kind: "champion", text: "Champion · ", strong: view.champion.name };
  if (view.mode === "PROJECTED") return { kind: "projected", text: afterWeek > 0 ? `If the season ended today · after Week ${afterWeek}` : "If the season ended today" };
  const live = view.rounds.find((r) => r.games.some((g) => !g.bye && g.status === "LIVE"));
  if (live) return { kind: "live", text: `${live.heading} · Live · ${weeksText(live.weeks)}` };
  const next = currentRound(view.rounds);
  if (next) {
    const real = next.games.filter((g) => !g.bye);
    // a round under way between the weeks of a multi-week game reads live above; none started: the round and its week
    return { kind: real.some((g) => g.status === "FINAL") ? "live" : "upcoming", text: `${next.heading} · ${weeksText(next.weeks)}` };
  }
  const last = view.rounds[view.rounds.length - 1];
  return { kind: "final", text: last ? `${last.heading} · Final` : "Final" };
}

/**
 * The format note under the board: how the bracket pairs up after round 1 without reseeding ("no reseeding: #1 plays
 * the 4/5 winner; #2 plays the 3/6 winner"), or that it reseeds. Null when nothing needs saying.
 */
export function reseedNote(plan: BracketPlan, reseed: boolean): string | null {
  if (plan.rounds < 2) return null;
  if (reseed) return "reseeded each round: the best seed left plays the worst";
  if (!plan.byes) return null;
  const r1 = roundPairings(plan, 1, false, new Map());
  if (!r1) return null;
  const parts: string[] = [];
  for (let s = 1; s <= plan.size / 4; s++) {
    const a = r1[2 * s - 2];
    const b = r1[2 * s - 1];
    if (!a || !b) continue;
    const bye = a.away === null ? a : b.away === null ? b : null;
    const game = bye === a ? b : a;
    if (!bye || bye.home === null || game.away === null || game.home === null) continue;
    parts.push(`#${bye.home} plays the ${game.home}/${game.away} winner`);
  }
  return parts.length ? `no reseeding: ${parts.join("; ")}` : null;
}
