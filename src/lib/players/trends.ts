// Roster trends (Research › Trends, /research/trends): Sleeper-wide most added / dropped players (captured hourly by the sync-trending
// job) and a hot / cold list in this league's scoring (recent games vs the season average).
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName } from "@/lib/manager-label";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { weekGamesByTeam } from "@/lib/lineup";
import { availabilityFor, loadFantasyContext, rowAction, type FantasyContext } from "@/lib/players/context";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { effectiveInjury, fantasyPositionsFor, parsePositionFilter, rawPositionsFor, type PositionFilter } from "@/lib/players/logic";
import { getLeagueIndexes } from "@/lib/players/stats-index";
import { hotColdFor, lastCompletedWeek, matchesAvailability, parseAvailability, rankHotCold, weeklyPointsLine, type Avail, type HotCold } from "@/lib/players/research";
import { loadTrendingSnapshot } from "@/lib/players/trending-sync";
import type { OwnerTagTeam } from "@/components/players/tags";

export const TREND_VIEWS = ["added", "dropped", "hot", "cold"] as const;
export type TrendView = (typeof TREND_VIEWS)[number];
export const HOT_COLD_LIMIT = 30;

export interface TrendFilters {
  view: TrendView;
  pos: PositionFilter;
  avail: Avail;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseTrendFilters(sp: Raw, settings: LeagueContext["settings"], hasTeam: boolean): TrendFilters {
  const v = first(sp.view);
  return {
    view: (TREND_VIEWS as readonly string[]).includes(v ?? "") ? (v as TrendView) : "added",
    pos: parsePositionFilter(first(sp.pos), settings),
    avail: parseAvailability(first(sp.avail), hasTeam),
  };
}

export function trendsHref(f: TrendFilters, patch: Partial<TrendFilters> = {}): string {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  if (n.view !== "added") p.set("view", n.view);
  if (n.pos !== "ALL") p.set("pos", n.pos);
  if (n.avail !== "all") p.set("avail", n.avail);
  const s = p.toString();
  return `/research/trends${s ? `?${s}` : ""}`;
}

export interface TrendRow {
  /** place in Sleeper's list (adds / drops) or in the hot / cold list */
  rank: number;
  player: { id: string; fullName: string; position: string; team: string | null; yearsExp: number | null };
  injury: string | null;
  owner: OwnerTagTeam | null;
  /** rowAction(): add / claim / blocked for a free agent, drop for your own player, trade for another team's */
  action: "add" | "claim" | "blocked" | "drop" | "trade" | null;
  blockedReason: string | null;
  pendingClaim: { id: string; bid: number } | null;
  count: number | null;
  hc: HotCold | null;
}

export interface TrendsResult {
  rows: TrendRow[];
  capturedAt: Date | null;
  lookbackHours: number;
  /** players in Sleeper's list before the position / availability filters */
  listSize: number;
  /** last completed week used by hot / cold */
  throughWeek: number;
}

type P = { id: string; fullName: string; position: string; team: string | null; yearsExp: number | null; injuryStatus: string | null; injuryBodyPart: string | null; injuryNotes: string | null };
const SELECT = { id: true, fullName: true, position: true, team: true, yearsExp: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true } as const;

function toRow(ctx: LeagueContext, fc: FantasyContext, p: P, rank: number, latest: Awaited<ReturnType<typeof latestInjuryReports>>, extra: { count?: number; hc?: HotCold }): TrendRow {
  const a = availabilityFor(ctx, fc, p);
  const spot = a.spot;
  const act = rowAction(ctx, fc, a);
  const claim = fc.myClaims.get(p.id);
  return {
    rank,
    player: { id: p.id, fullName: p.fullName, position: p.position, team: p.team, yearsExp: p.yearsExp },
    injury: effectiveInjury(p, latest.get(p.id), fc.now).status,
    owner: spot
      ? { teamId: spot.teamId, name: spot.team.name, abbrev: spot.team.abbrev, logoUrl: spot.team.logoUrl, primaryColor: spot.team.primaryColor, secondaryColor: spot.team.secondaryColor, isMine: a.isMine, manager: managerFirstName(spot.team) }
      : null,
    action: act,
    blockedReason: a.mode?.kind === "blocked" ? a.mode.reason : null,
    pendingClaim: claim ? { id: claim.id, bid: claim.bidAmount } : null,
    count: extra.count ?? null,
    hc: extra.hc ?? null,
  };
}

export async function loadTrends(ctx: LeagueContext, f: TrendFilters): Promise<TrendsResult> {
  const positions = new Set(fantasyPositionsFor(f.pos, ctx.settings));
  const [fc, snapshot, weekGames] = await Promise.all([loadFantasyContext(ctx), loadTrendingSnapshot(), weekGamesByTeam(ctx.season, ctx.week)]);
  const throughWeek = lastCompletedWeek(ctx.week, [...new Set(weekGames.values())].map((g) => g.state));
  const keep = (p: Pick<P, "id" | "position">) => positions.has(normalizePosition(p.position)) && matchesAvailability(f.avail, fc.spots.get(p.id)?.teamId, ctx.myTeam?.id);

  if (f.view === "added" || f.view === "dropped") {
    const list = snapshot ? (f.view === "added" ? snapshot.add : snapshot.drop) : [];
    const players = await db.player.findMany({ where: { id: { in: list.map((e) => e.playerId) } }, select: SELECT });
    const byId = new Map(players.map((p) => [p.id, p]));
    const shown = list.map((e, i) => ({ e, i, p: byId.get(e.playerId) })).filter((x): x is { e: (typeof list)[number]; i: number; p: P } => !!x.p && keep(x.p));
    const latest = await latestInjuryReports(shown.map((x) => x.p.id));
    return {
      rows: shown.map((x) => toRow(ctx, fc, x.p, x.i + 1, latest, { count: x.e.count })),
      capturedAt: snapshot ? new Date(snapshot.capturedAt) : null,
      lookbackHours: snapshot?.lookbackHours ?? 24,
      listSize: list.length,
      throughWeek,
    };
  }

  // hot / cold in league scoring
  const leagueId = ctx.league.id;
  const [idx, pool] = await Promise.all([
    getLeagueIndexes(leagueId, ctx.season, ctx.settings, ctx.week),
    db.player.findMany({ where: { position: { in: rawPositionsFor(f.pos, ctx.settings) }, OR: [{ team: { not: null } }, { rosterSpots: { some: { leagueId } } }] }, select: SELECT }),
  ]);
  const scored = pool.filter(keep).flatMap((p) => {
    // played weeks from the raw stat lines (tookTheField), not the index's gms_active-based count
    const hc = hotColdFor(weeklyPointsLine(idx.actual.byPlayer.get(p.id), idx.points.actual.get(p.id)?.byWeek), throughWeek);
    return hc ? [{ p, hc }] : [];
  });
  const ranked = rankHotCold(scored, f.view === "hot" ? "hot" : "cold", HOT_COLD_LIMIT);
  const latest = await latestInjuryReports(ranked.map((x) => x.p.id));
  return {
    rows: ranked.map((x, i) => toRow(ctx, fc, x.p, i + 1, latest, { hc: x.hc })),
    capturedAt: snapshot ? new Date(snapshot.capturedAt) : null,
    lookbackHours: snapshot?.lookbackHours ?? 24,
    listSize: 0,
    throughWeek,
  };
}
