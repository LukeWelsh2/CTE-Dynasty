// Player rankings (Research › Rankings, /research/rankings): four boards scored with the league's own settings.
//   dynasty — the trade calculator's value engine (@/lib/value, "balanced" outlook, 100 = the most valuable rostered player)
//   talent  — the same value without the contract (valuePlayer(…, TALENT_ONLY_CONTRACT)), so free
//             agents and rostered players compare fairly
//   ros     — rest-of-season projected points (restOfSeasonProjection from restOfSeasonFrom through lastFantasyWeek, the
//             fantasy championship week, so fantasy playoff weeks are included)
//   week    — this week's projection (weekPoints) with the opponent's rank against the position (getDefenseVsPosition)
// Ranks are computed over every player at the chosen position (ties share the better rank); the Players filter only
// hides rows, so a free agent keeps his true rank. Paging is cumulative: page n shows the first 50 × n.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName } from "@/lib/manager-label";
import { lastFantasyWeek } from "@/lib/league-week";
import { weekPoints, restOfSeasonProjection } from "@/lib/points";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { getDefenseVsPosition } from "@/lib/insights/data";
import { difficultyFor, type Difficulty } from "@/lib/insights/engine";
import { getLeagueValues, valuePlayer } from "@/lib/value/context";
import { availabilityFor, loadFantasyContext, rowAction, type FantasyContext } from "@/lib/players/context";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { byeWeeksByTeam, effectiveInjury, fantasyPositionsFor, gameResult, opponentLabel, parsePositionFilter, rawPositionsFor, restOfSeasonFrom, type PositionFilter } from "@/lib/players/logic";
import { ADP_POSITIONS, TALENT_ONLY_CONTRACT, adpBoard, matchesRankAvailability, parseRankAvailability, positionRanks, type AdpEntry, type RankAvail } from "@/lib/players/research";
import type { OwnerTagTeam } from "@/components/players/tags";

export const RANK_PER_PAGE = 50;
export const RANK_VIEWS = ["dynasty", "talent", "ros", "week"] as const;
export type RankView = (typeof RANK_VIEWS)[number];

export interface RankFilters {
  view: RankView;
  pos: PositionFilter;
  avail: RankAvail;
  page: number;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseRankFilters(sp: Raw, settings: LeagueContext["settings"], hasTeam: boolean): RankFilters {
  const v = first(sp.view);
  const page = Math.max(1, Math.min(500, Number.parseInt(first(sp.page) ?? "1", 10) || 1));
  return {
    view: (RANK_VIEWS as readonly string[]).includes(v ?? "") ? (v as RankView) : "dynasty",
    pos: parsePositionFilter(first(sp.pos), settings),
    avail: parseRankAvailability(first(sp.avail), hasTeam),
    page,
  };
}

export function rankingsHref(f: RankFilters, patch: Partial<RankFilters> = {}): string {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (n.view !== "dynasty") p.set("view", n.view);
  if (n.pos !== "ALL") p.set("pos", n.pos);
  if (n.avail !== "all") p.set("avail", n.avail);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return `/research/rankings${s ? `?${s}` : ""}`;
}

export interface RankRow {
  rank: number;
  posRank: number;
  pos: string;
  player: { id: string; fullName: string; position: string; team: string | null; age: number | null; yearsExp: number | null };
  injury: string | null;
  owner: OwnerTagTeam | null;
  contract: { salary: number; years: number } | null;
  /** add / claim button for free agents (null for rostered players or without a team) */
  /** rowAction(): add / claim / blocked for a free agent, drop for your own player, trade for another team's */
  action: "add" | "claim" | "blocked" | "drop" | "trade" | null;
  blockedReason: string | null;
  pendingClaim: { id: string; bid: number } | null;
  bye: number | null;
  /** dynasty: value on the calculator's 0–100 scale, points per game behind it */
  value: number | null;
  ppg: number | null;
  /** ros: projected points and NFL games left in the window */
  ros: number | null;
  rosGames: number | null;
  /** week: projection, live / final points once the game kicks off, opponent and its rank vs the position */
  proj: number | null;
  pts: number | null;
  game: { label: string; opp: string; state: string; startTime: string; result: string | null; statusDetail: string | null } | null;
  oprk: { rank: number; of: number; perGame: number; tone: Difficulty } | null;
}

export interface RankingsResult {
  rows: RankRow[];
  total: number;
  page: number;
  pages: number;
  /** ros window */
  rosFrom: number;
  rosTo: number;
  /** last week counted in the opponent ranks */
  dvpThrough: number;
  /** players in the ranking before the availability filter */
  ranked: number;
}

interface Scored {
  id: string;
  position: string;
  team: string | null;
  searchRank: number | null;
  score: number;
  value?: number;
  ppg?: number;
  ros?: number;
  proj?: number;
  pts?: number;
}

export async function loadRankings(ctx: LeagueContext, f: RankFilters): Promise<RankingsResult> {
  const leagueId = ctx.league.id;
  const settings = ctx.settings;
  const positions = new Set(fantasyPositionsFor(f.pos, settings));
  const fc = await loadFantasyContext(ctx);
  const lastWeek = lastFantasyWeek(settings);
  const anyRemaining = [...fc.games.values()].some((g) => g.state === "pre");
  const rosFrom = restOfSeasonFrom(ctx.week, anyRemaining, lastWeek);
  const dvpThrough = Math.max(0, ctx.week - 1);

  let scored: Scored[] = [];
  if (f.view === "dynasty" || f.view === "talent") {
    const data = await getLeagueValues(leagueId);
    const ranks = await db.player.findMany({ where: { id: { in: [...data.players.keys()] } }, select: { id: true, searchRank: true, active: true, position: true } });
    const info = new Map(ranks.map((r) => [r.id, r]));
    // The cached map also collects players the trade calculator valued on demand (valuePlayers), including inactive
    // ones outside the valuation pool. Rank only players that pass the pool's own filters (loadLeagueValues): rostered
    // here, or active with a Sleeper rank (kickers and defenses: active) — so the list doesn't shift after someone
    // uses the calculator.
    const inPool = (id: string) => {
      if (fc.spots.has(id) || data.players.get(id)?.teamId) return true;
      const p = info.get(id);
      return !!p && p.active && (p.searchRank !== null || p.position === "K" || p.position === "DEF");
    };
    for (const vp of data.players.values()) {
      if (!positions.has(normalizePosition(vp.player.position))) continue;
      if (!inPool(vp.player.id)) continue;
      const v = f.view === "talent" ? valuePlayer(data, vp, "balanced", TALENT_ONLY_CONTRACT) : valuePlayer(data, vp, "balanced");
      scored.push({ id: vp.player.id, position: vp.player.position, team: vp.player.team, searchRank: info.get(vp.player.id)?.searchRank ?? null, score: v.value, value: v.value, ppg: v.ppg });
    }
  } else {
    const pool = await db.player.findMany({
      where: {
        position: { in: rawPositionsFor(f.pos, settings) },
        OR: [{ team: { not: null }, active: true }, { rosterSpots: { some: { leagueId } } }],
      },
      select: { id: true, position: true, team: true, searchRank: true },
    });
    if (f.view === "ros") {
      const ros = rosFrom <= lastWeek ? await restOfSeasonProjection(pool, ctx.season, rosFrom, lastWeek, settings) : new Map<string, number>();
      for (const p of pool) {
        const v = Math.round((ros.get(p.id) ?? 0) * 100) / 100;
        if (v <= 0 && !fc.spots.has(p.id)) continue;
        scored.push({ ...p, score: v, ros: v });
      }
    } else {
      const wp = await weekPoints(pool, ctx.season, ctx.week, settings);
      for (const p of pool) {
        const w = wp.get(p.id);
        const proj = w?.projected ?? 0;
        const pts = w?.points ?? 0;
        if (proj <= 0 && pts === 0 && !fc.spots.has(p.id)) continue;
        scored.push({ ...p, score: proj, proj, pts });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || (a.searchRank ?? 1e9) - (b.searchRank ?? 1e9) || a.id.localeCompare(b.id));
  const posRanks = positionRanks(scored, (s) => normalizePosition(s.position));
  // ties share the better rank (1, 2, 2, 4)
  const rankOf = new Map<string, number>();
  scored.forEach((s, i) => rankOf.set(s.id, i > 0 && s.score === scored[i - 1].score ? rankOf.get(scored[i - 1].id)! : i + 1));
  const ranked = scored.length;
  const exp =
    f.avail === "rookie"
      ? new Map((await db.player.findMany({ where: { id: { in: scored.map((s) => s.id) } }, select: { id: true, yearsExp: true } })).map((p) => [p.id, p.yearsExp]))
      : null;
  const filtered = scored.filter((s) => matchesRankAvailability(f.avail, fc.spots.get(s.id)?.teamId, ctx.myTeam?.id, exp?.get(s.id)));
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / RANK_PER_PAGE));
  const page = Math.min(f.page, pages);
  const slice = filtered.slice(0, page * RANK_PER_PAGE);
  const ids = slice.map((s) => s.id);

  const [players, latest, schedule, dvp] = await Promise.all([
    db.player.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true, position: true, team: true, age: true, yearsExp: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true },
    }),
    latestInjuryReports(ids),
    db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG" }, select: { week: true, homeTeam: true, awayTeam: true } }),
    f.view === "week" ? getDefenseVsPosition(ctx.season, dvpThrough, settings) : Promise.resolve(null),
  ]);
  const byId = new Map(players.map((p) => [p.id, p]));
  const byes = byeWeeksByTeam(schedule);
  // NFL games left per team inside the rest-of-season window
  const gamesLeft = new Map<string, number>();
  if (f.view === "ros")
    for (const g of schedule)
      if (g.week >= rosFrom && g.week <= lastWeek) for (const t of [g.homeTeam, g.awayTeam]) gamesLeft.set(t, (gamesLeft.get(t) ?? 0) + 1);

  const rows: RankRow[] = [];
  for (const s of slice) {
    const p = byId.get(s.id);
    if (!p) continue;
    const a = availabilityFor(ctx, fc, p);
    const spot = a.spot;
    const act = rowAction(ctx, fc, a);
    const pos = normalizePosition(p.position);
    const game = p.team ? fc.games.get(p.team) : undefined;
    const opp = game && p.team ? opponentLabel(p.team, game) : null;
    const e = dvp && opp ? dvp.get(pos, opp.opp) : undefined;
    const claim = fc.myClaims.get(p.id);
    rows.push({
      rank: rankOf.get(s.id)!,
      posRank: posRanks.get(s) ?? 0,
      pos,
      player: { id: p.id, fullName: p.fullName, position: p.position, team: p.team, age: p.age, yearsExp: p.yearsExp },
      injury: effectiveInjury(p, latest.get(p.id), fc.now).status,
      owner: spot
        ? { teamId: spot.teamId, name: spot.team.name, abbrev: spot.team.abbrev, logoUrl: spot.team.logoUrl, primaryColor: spot.team.primaryColor, secondaryColor: spot.team.secondaryColor, isMine: a.isMine, manager: managerFirstName(spot.team) }
        : null,
      contract: spot ? { salary: spot.salary, years: spot.contractYears } : null,
      action: act,
      blockedReason: a.mode?.kind === "blocked" ? a.mode.reason : null,
      pendingClaim: claim ? { id: claim.id, bid: claim.bidAmount } : null,
      bye: p.team ? (byes.get(p.team)?.[0] ?? null) : null,
      value: s.value ?? null,
      ppg: s.ppg ?? null,
      ros: s.ros ?? null,
      rosGames: f.view === "ros" ? (p.team ? (gamesLeft.get(p.team) ?? 0) : 0) : null,
      proj: s.proj ?? null,
      pts: f.view === "week" && game && game.state !== "pre" ? (s.pts ?? 0) : null,
      game:
        game && opp
          ? { label: opp.label, opp: opp.opp, state: game.state, startTime: game.startTime.toISOString(), result: p.team ? gameResult(p.team, game) : null, statusDetail: game.statusDetail }
          : null,
      oprk: e && dvp ? { rank: e.rank, of: dvp.teamCount[pos] ?? 0, perGame: e.perGame, tone: difficultyFor(e.rank, dvp.teamCount[pos] ?? 0) } : null,
    });
  }
  return { rows, total, page, pages, rosFrom, rosTo: lastWeek, dvpThrough, ranked };
}

// ───────────────────────────── ADP (Research › ADP) ─────────────────────────────

export interface AdpFilters {
  pos: PositionFilter;
  avail: RankAvail;
  page: number;
}

export function parseAdpFilters(sp: Raw, settings: LeagueContext["settings"], hasTeam: boolean): AdpFilters {
  const pos = parsePositionFilter(first(sp.pos), settings);
  return {
    pos: (ADP_POSITIONS as readonly string[]).includes(pos) ? pos : "ALL",
    avail: parseRankAvailability(first(sp.avail), hasTeam),
    page: Math.max(1, Math.min(100, Number.parseInt(first(sp.page) ?? "1", 10) || 1)),
  };
}

export function adpHref(f: AdpFilters, patch: Partial<AdpFilters> = {}): string {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (n.pos !== "ALL") p.set("pos", n.pos);
  if (n.avail !== "all") p.set("avail", n.avail);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return `/research/adp${s ? `?${s}` : ""}`;
}

export interface AdpRow {
  id: string;
  adpRank: number;
  valueRank: number | null;
  adp: number;
  lo: number;
  hi: number;
  age: number | null;
}

/**
 * Dynasty ADP (getAdpRanges: Sleeper's adp_dd_ppr median over the season's projection weeks) at QB–TE, with ADP RK
 * (ties share) and VAL RK (the same players ranked by talent-only dynasty value). The Players filter hides rows only;
 * 50 × page rows.
 */
export async function loadAdpBoard(ctx: LeagueContext, f: AdpFilters, fc?: FantasyContext): Promise<{ rows: AdpRow[]; total: number; board: number; page: number }> {
  const { getAdpRanges } = await import("@/lib/draft/data");
  const [ranges, data, ctxFc] = await Promise.all([getAdpRanges(ctx.season), getLeagueValues(ctx.league.id), fc ? Promise.resolve(fc) : loadFantasyContext(ctx)]);
  const players = await db.player.findMany({
    where: { id: { in: [...ranges.keys()] }, position: { in: [...ADP_POSITIONS] } },
    select: { id: true, fullName: true, position: true, age: true, yearsExp: true },
  });
  const entries: (AdpEntry & { age: number | null; yearsExp: number | null })[] = players.map((p) => {
    const vp = data.players.get(p.id);
    return {
      id: p.id,
      name: p.fullName,
      position: normalizePosition(p.position),
      adp: ranges.get(p.id)!.adp,
      value: vp ? valuePlayer(data, vp, "balanced", TALENT_ONLY_CONTRACT).value : null,
      age: p.age,
      yearsExp: p.yearsExp,
    };
  });
  const board = adpBoard(entries, f.pos);
  const filtered = board.filter((b) => matchesRankAvailability(f.avail, ctxFc.spots.get(b.entry.id)?.teamId, ctx.myTeam?.id, b.entry.yearsExp));
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / RANK_PER_PAGE));
  const page = Math.min(f.page, pages);
  return {
    rows: filtered.slice(0, page * RANK_PER_PAGE).map((b) => {
      const r = ranges.get(b.entry.id)!;
      return { id: b.entry.id, adpRank: b.adpRank, valueRank: b.valueRank, adp: r.adp, lo: r.lo, hi: r.hi, age: b.entry.age };
    }),
    total,
    board: board.length,
    page,
  };
}
