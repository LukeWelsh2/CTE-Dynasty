// Rookie draft order from the previous season's results (reverse standings / PF / potential points / lottery),
// with playoff teams ordered by finish. Also the saved draft lottery.
import type { Team } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueSettings } from "@/lib/settings/schema";
import { computeStandings, type StandingRow } from "@/lib/standings";
import { optimalLineup } from "@/lib/lineup";
import { calcPoints, type StatMap } from "@/lib/scoring/engine";
import { leagueSeeds } from "@/lib/playoffs/seeding";
import {
  advancersFor,
  bracketGames,
  buildBracketSeeds,
  loadStoredBracket,
  placementEntries,
  placementShapeFor,
  resolveTies,
  sideFinishOrder,
  sideTitle,
  type BracketGame,
  type StoredBracket,
} from "@/lib/playoffs/bracket";
import { championshipStatusFrom, type ChampionshipStatus } from "@/lib/playoffs/elimination";
import { bracketPlan, placementOrder } from "@/lib/playoffs/structure";
import { bracketFinish } from "@/lib/draft/bracket-finish";
import { composeBracketRookieOrder, composeRookieOrder, type OrderSlot, type OrderTeamInput, type RookieBracketPool } from "@/lib/draft/logic";

export interface LotteryRecord {
  season: number;
  drawnAt: string;
  drawnById: string | null;
  /** lottery teams, worst first (pre-lottery seeds) */
  pool: string[];
  /** normalized odds (fractions) per pool team */
  odds: number[];
  /** drawn order, pick 1 first */
  result: string[];
  seed: number;
  official: boolean;
  /** lottery rules used for the draw (settings.draft.rookie.lottery) */
  picksDrawn?: number | null;
  maxDropSpots?: number | null;
}

export const lotteryKey = (leagueId: string, season: number) => `draft-lottery:${leagueId}:${season}`;

export async function getLottery(leagueId: string, season: number): Promise<LotteryRecord | null> {
  const row = await db.keyValue.findUnique({ where: { key: lotteryKey(leagueId, season) } });
  return row ? (row.value as unknown as LotteryRecord) : null;
}

export interface RookieOrderRow extends OrderSlot {
  team: Team;
  wins: number;
  losses: number;
  ties: number;
  rank: number;
  pointsFor: number;
  potentialPoints: number;
  madePlayoffs: boolean;
  playoffFinish: number | null;
}

export interface RookieOrderResult {
  draftSeason: number;
  basisSeason: number;
  method: LeagueSettings["draft"]["rookie"]["orderMethod"];
  style: LeagueSettings["draft"]["rookie"]["style"];
  /** FINAL: basis season complete · PROJECTED: in progress · NO_RESULTS: nothing to base an order on */
  status: "FINAL" | "PROJECTED" | "NO_RESULTS";
  regularSeasonComplete: boolean;
  rows: RookieOrderRow[];
  lottery: LotteryRecord | null;
  /** current lottery pool (worst first) when the method is LOTTERY */
  lotteryPool: string[];
}

/** Potential points: each FINAL regular-season week's optimal lineup from the players the team had that week. */
export async function potentialPointsBySeason(leagueId: string, season: number, settings: LeagueSettings, weeks: number[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!weeks.length) return out;
  const [slots, spots, games] = await Promise.all([
    db.lineupSlot.findMany({ where: { leagueId, season, week: { in: weeks }, playerId: { not: null } }, select: { teamId: true, week: true, playerId: true } }),
    db.rosterSpot.findMany({ where: { leagueId }, select: { teamId: true, playerId: true, acquiredAt: true } }),
    db.nflGame.findMany({ where: { season, week: { in: weeks }, seasonType: "REG" }, select: { week: true, startTime: true } }),
  ]);
  const weekEnd = new Map<number, number>();
  for (const gm of games) weekEnd.set(gm.week, Math.max(weekEnd.get(gm.week) ?? 0, gm.startTime.getTime() + 6 * 3600_000));
  const playerIds = [...new Set([...slots.map((s) => s.playerId!), ...spots.map((s) => s.playerId)])];
  const [players, stats] = await Promise.all([
    db.player.findMany({ where: { id: { in: playerIds } }, select: { id: true, position: true } }),
    db.playerWeekStat.findMany({ where: { season, seasonType: "REG", week: { in: weeks }, playerId: { in: playerIds } }, select: { playerId: true, week: true, stats: true } }),
  ]);
  const posOf = new Map(players.map((p) => [p.id, p.position]));
  const pts = new Map<string, number>();
  for (const s of stats) pts.set(`${s.playerId}|${s.week}`, calcPoints(s.stats as StatMap, posOf.get(s.playerId) ?? "WR", settings.scoring).points);
  const teamIds = [...new Set([...slots.map((s) => s.teamId), ...spots.map((s) => s.teamId)])];
  for (const teamId of teamIds) {
    let total = 0;
    for (const w of weeks) {
      const end = weekEnd.get(w) ?? Infinity;
      const ids = new Set<string>();
      for (const s of slots) if (s.teamId === teamId && s.week === w) ids.add(s.playerId!);
      for (const s of spots) if (s.teamId === teamId && s.acquiredAt.getTime() <= end) ids.add(s.playerId);
      const roster = [...ids].map((id) => ({ id, position: posOf.get(id) ?? "WR" }));
      const value = new Map(roster.map((p) => [p.id, pts.get(`${p.id}|${w}`) ?? 0]));
      for (const a of optimalLineup(roster, value, settings)) if (a.playerId) total += value.get(a.playerId) ?? 0;
    }
    out.set(teamId, Math.round(total * 100) / 100);
  }
  return out;
}

interface PlayoffInfo {
  madePlayoffs: Set<string>;
  /** 1 = champion; for an unfinished bracket, the projected finish (alive teams by seed, then by elimination round) */
  finish: Map<string, number>;
  final: boolean;
  /** playoff games have been played or scheduled */
  started: boolean;
  /** winner of the consolation bracket, once decided */
  consolationWinner: string | null;
  /** championship status per team while the bracket is under way (@/lib/playoffs/elimination) */
  status: Map<string, ChampionshipStatus>;
}

/**
 * Playoff field and finish for a season. Reads the stored bracket (the full seed list, incl. teams with a
 * first-round bye that have no round-1 Matchup row) and aggregates multi-week games via bracketGames(), so a
 * team only drops out once every week of its round is FINAL. Placement games (5th / 7th place) order the teams
 * knocked out before the semifinals once they are decided. Before the bracket exists the field is projected with
 * leagueSeeds() (honors divisionWinnersQualify).
 */
async function playoffInfo(leagueId: string, season: number, standings: StandingRow[], settings: LeagueSettings): Promise<PlayoffInfo> {
  const stored = await loadStoredBracket(leagueId, season);
  if (!stored || !stored.winners.length) {
    const seeds = leagueSeeds(standings, settings);
    return { madePlayoffs: new Set(seeds.map((s) => s.team.id)), finish: new Map(seeds.map((s, i) => [s.team.id, i + 1])), final: false, started: false, consolationWinner: null, status: new Map() };
  }
  const rows = await db.matchup.findMany({ where: { leagueId, season, isPlayoff: true } });
  const plan = bracketPlan(stored.winners.length);
  const raw = bracketGames(rows, stored, plan.rounds);
  const ties = await resolveTies(raw, leagueId, season, settings);
  const games = bracketGames(rows, stored, plan.rounds, ties);
  const f = bracketFinish({ winners: stored.winners, consolation: stored.sides.find((sd) => sd.kind === "CONSOLATION")?.entries ?? null, reseed: stored.reseed, games });
  const order = withPlacementResults(f.order, stored, games);
  return {
    madePlayoffs: new Set(order),
    finish: new Map(order.map((id, i) => [id, i + 1])),
    final: !!f.champion && plan.rounds > 0,
    started: rows.some((m) => !m.isConsolation),
    consolationWinner: f.consolationWinner,
    status: championshipStatusFrom(stored, games, standings.map((r) => r.team.id)),
  };
}

/**
 * Rookie-pick brackets of a season (settings.playoffs.rookiePickBrackets): each side bracket's teams by finish, the
 * bracket for the first picks first. Before the bracket exists they are projected from the standings (seed order).
 */
export async function rookieBracketPools(leagueId: string, season: number, standings: StandingRow[], settings: LeagueSettings): Promise<{ pools: RookieBracketPool[]; placementDecided: boolean; playoffTeams: number }> {
  const stored = await loadStoredBracket(leagueId, season);
  if (!stored || !stored.winners.length) {
    const projected = buildBracketSeeds(standings, settings, season);
    const pools = projected.sides
      .filter((sd) => sd.picks)
      .sort((a, b) => a.picks![0] - b.picks![0])
      .map((sd) => ({ teamIds: sd.entries.map((e) => e.teamId), title: sideTitle(sd), decided: false }));
    return { pools, placementDecided: false, playoffTeams: projected.winners.length };
  }
  const rows = await db.matchup.findMany({ where: { leagueId, season, isPlayoff: true } });
  const plan = bracketPlan(stored.winners.length);
  const raw = bracketGames(rows, stored, plan.rounds);
  const ties = await resolveTies(raw, leagueId, season, settings);
  const games = bracketGames(rows, stored, plan.rounds, ties);
  const pools = stored.sides
    .filter((sd) => sd.picks)
    .sort((a, b) => a.picks![0] - b.picks![0])
    .map((sd) => {
      const f = sideFinishOrder(sd, games, stored.reseed);
      return { teamIds: f.order, title: sideTitle(sd), decided: f.decided };
    });
  const shape = placementShapeFor(stored);
  const entries = placementEntries(stored, shape, games.filter((g) => g.kind === "WINNERS"));
  const placementDecided = !shape || (!!entries && placementOrder(shape, advancersFor(games.filter((g) => g.kind === "PLACEMENT"), entries, false)) !== null);
  return { pools, placementDecided, playoffTeams: stored.winners.length };
}

/** Reorder the placement-game pool (teams knocked out before the semifinals) by its decided placement results. */
export function withPlacementResults(order: string[], stored: StoredBracket, games: BracketGame[]): string[] {
  const shape = placementShapeFor(stored);
  const entries = placementEntries(stored, shape, games.filter((g) => g.kind === "WINNERS"));
  if (!shape || !entries) return order;
  const placed = placementOrder(shape, advancersFor(games.filter((g) => g.kind === "PLACEMENT"), entries, false));
  if (!placed) return order;
  const pool = placed.map((seed) => entries[seed - 1]!.teamId);
  const inPool = new Set(pool);
  const slots = order.map((id, i) => (inPool.has(id) ? i : -1)).filter((i) => i >= 0);
  if (slots.length !== pool.length) return order;
  const out = [...order];
  slots.forEach((pos, j) => (out[pos] = pool[j]!));
  return out;
}

/** The computed rookie draft order for `draftSeason` (based on the season before it). */
export async function computeRookieOrder(leagueId: string, draftSeason: number, settings: LeagueSettings): Promise<RookieOrderResult> {
  const basisSeason = draftSeason - 1;
  const r = settings.draft.rookie;
  const [teams, teamSeasons, finalWeeks, lottery] = await Promise.all([
    db.team.findMany({ where: { leagueId }, orderBy: { createdAt: "asc" } }),
    db.teamSeason.findMany({ where: { leagueId, season: basisSeason } }),
    db.matchup.findMany({ where: { leagueId, season: basisSeason, isPlayoff: false, status: "FINAL" }, select: { week: true }, distinct: ["week"] }),
    getLottery(leagueId, draftSeason),
  ]);
  const weeks = finalWeeks.map((w) => w.week).sort((a, b) => a - b);
  const archived = teamSeasons.length > 0 && teams.every((t) => teamSeasons.some((ts) => ts.teamId === t.id));
  const regularSeasonComplete = archived || weeks.length >= settings.general.regularSeasonWeeks;

  if (!archived && !weeks.length) {
    const rows: RookieOrderRow[] = teams.map((t, i) => ({
      teamId: t.id, slot: i + 1, group: "ALL", basis: `No ${basisSeason} results`, team: t, wins: 0, losses: 0, ties: 0, rank: i + 1,
      pointsFor: 0, potentialPoints: 0, madePlayoffs: false, playoffFinish: null,
    }));
    return { draftSeason, basisSeason, method: r.orderMethod, style: r.style, status: "NO_RESULTS", regularSeasonComplete: false, rows, lottery, lotteryPool: [] };
  }

  const [standings, potential] = await Promise.all([
    computeStandings(leagueId, basisSeason, settings),
    potentialPointsBySeason(leagueId, basisSeason, settings, weeks),
  ]);
  const bracket = await playoffInfo(leagueId, basisSeason, standings, settings);
  let info: PlayoffInfo;
  if (archived) {
    // TeamSeason rows are written once the season is final: they are the authority for playoff placement
    // (multi-week championships set isChampionship on every leg, so Matchup rows alone can't tell)
    const made = new Set(teamSeasons.filter((t) => t.madePlayoffs).map((t) => t.teamId));
    info = {
      madePlayoffs: made,
      finish: new Map(teamSeasons.filter((t) => t.finalRank).map((t) => [t.teamId, t.finalRank!])),
      final: true,
      started: true,
      consolationWinner: bracket.consolationWinner,
      status: new Map(),
    };
  } else {
    info = bracket;
  }
  const byTeam = new Map(standings.map((s) => [s.team.id, s]));
  const tsByTeam = new Map(teamSeasons.map((t) => [t.teamId, t]));
  const inputs: OrderTeamInput[] = teams.map((t) => {
    const s = byTeam.get(t.id);
    const ts = tsByTeam.get(t.id);
    const w = archived && ts ? ts.wins : s?.wins ?? 0;
    const l = archived && ts ? ts.losses : s?.losses ?? 0;
    const tie = archived && ts ? ts.ties : s?.ties ?? 0;
    const games = w + l + tie;
    return {
      teamId: t.id,
      rank: (archived ? ts?.regularSeasonRank : null) ?? s?.rank ?? teams.length,
      pct: games ? (w + tie / 2) / games : 0,
      pointsFor: archived && ts ? ts.pointsFor : s?.pointsFor ?? 0,
      pointsAgainst: archived && ts ? ts.pointsAgainst : s?.pointsAgainst ?? 0,
      potentialPoints: potential.get(t.id) ?? 0,
      madePlayoffs: info.madePlayoffs.has(t.id),
      playoffFinish: info.madePlayoffs.has(t.id) ? info.finish.get(t.id) ?? null : null,
    };
  });
  // consolation champion's reward (only once the consolation bracket is decided)
  const consWinner = r.consolationWinnerPick !== "NONE" && info.consolationWinner && !info.madePlayoffs.has(info.consolationWinner) ? info.consolationWinner : null;
  const bonus = consWinner ? { teamId: consWinner, slot: r.consolationWinnerPick as "FIRST_OVERALL" | "FIRST_NON_PLAYOFF", basis: "Consolation bracket champion" } : null;
  // last-place penalty: the season's last-place team (final standings) swaps picks with the slot after it
  let lastPlace: string | null = null;
  if (settings.niche.lastPlaceDraftPenalty === "PICK_SWAP" && archived) {
    const ranked = teamSeasons.filter((t) => t.finalRank).sort((a, b) => b.finalRank! - a.finalRank!);
    lastPlace = ranked[0]?.teamId ?? null;
  }
  const common = {
    teams: inputs,
    playoffTeamsByFinish: r.playoffTeamsByFinish,
    lotteryTeams: r.lottery.teams,
    tiebreakers: settings.standings.draftOrderTiebreakers ?? [],
    coinSeed: `${leagueId}:${draftSeason}`,
    bonus,
  };
  // consolation brackets decide the order (CBS rules): needs playoff teams ordered by finish; not with a lottery
  const bracketMode = settings.playoffs.rookiePickBrackets && r.playoffTeamsByFinish && r.orderMethod !== "LOTTERY";
  let slots: OrderSlot[];
  if (bracketMode) {
    const b = await rookieBracketPools(leagueId, basisSeason, standings, settings);
    slots = composeBracketRookieOrder({
      teams: inputs,
      pools: b.pools,
      placementDecided: b.placementDecided && info.final,
      winnerBestPick: settings.playoffs.rookieBracketWinnerBestPick,
      finalTeams: Math.min(4, b.playoffTeams),
      tiebreakers: common.tiebreakers,
      coinSeed: common.coinSeed,
    });
  } else slots = composeRookieOrder({ ...common, method: r.orderMethod, lotteryResult: lottery?.official ? lottery.result : null, lastPlaceSwap: lastPlace });
  const inputBy = new Map(inputs.map((i) => [i.teamId, i]));
  if (!info.final) {
    // the bracket isn't decided: describe playoff teams by seed / projected finish instead of "Champion"
    for (const s of slots) {
      if (s.group !== "PLAYOFF") continue;
      if (bracketMode && s.basis.startsWith("Knocked out")) continue;
      const f = inputBy.get(s.teamId)?.playoffFinish;
      const st = info.status.get(s.teamId);
      const where = st && !st.alive && st.reason ? st.reason.charAt(0).toLowerCase() + st.reason.slice(1) : "still alive";
      s.basis = info.started ? `Playoffs in progress · ${where} · projected ${f ? ordinalOf(f) : "—"}` : `Projected playoff seed #${f ?? "—"}`;
    }
  }
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const rows: RookieOrderRow[] = slots.map((slot) => {
    const i = inputBy.get(slot.teamId)!;
    const s = byTeam.get(slot.teamId);
    const ts = tsByTeam.get(slot.teamId);
    return {
      ...slot,
      team: teamById.get(slot.teamId)!,
      wins: archived && ts ? ts.wins : s?.wins ?? 0,
      losses: archived && ts ? ts.losses : s?.losses ?? 0,
      ties: archived && ts ? ts.ties : s?.ties ?? 0,
      rank: i.rank,
      pointsFor: i.pointsFor,
      potentialPoints: i.potentialPoints,
      madePlayoffs: i.madePlayoffs,
      playoffFinish: i.playoffFinish,
    };
  });
  // lottery pool = the worst N by reverse standings (non-playoff first when playoff teams go by finish)
  const poolOrder = composeRookieOrder({ ...common, method: "LOTTERY", lotteryResult: null });
  const lotteryPool = poolOrder.filter((s) => s.group === "LOTTERY").map((s) => s.teamId);
  const status = info.final && regularSeasonComplete ? "FINAL" : "PROJECTED";
  return { draftSeason, basisSeason, method: r.orderMethod, style: r.style, status, regularSeasonComplete, rows, lottery, lotteryPool };
}

function ordinalOf(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
