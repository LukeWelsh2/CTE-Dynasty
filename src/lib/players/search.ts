// Players search: filters every NFL player, scores them with league settings and sorts server-side.
// Also the search sheet's query (searchPlayerSheet, GET /api/players/search) and the shared row builder
// (playerRowsFor → PlayerRowData for components/players/player-row).
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName } from "@/lib/manager-label";
import { lastFantasyWeek } from "@/lib/league-week";
import { searchName } from "@/lib/utils";
import { getDefenseVsPosition } from "@/lib/insights/data";
import { difficultyFor, type DvpTable } from "@/lib/insights/engine";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { gameLine, shortName } from "@/lib/team/format";
import { availabilityFor, loadFantasyContext, ownerWordFor, rowAction, rowClaimFor, type FantasyContext } from "@/lib/players/context";
import type { PlayerFilters } from "@/lib/players/filters";
import { fmtDateTime, fmtWeekday } from "@/lib/players/format";
import { latestInjuryReports } from "@/lib/players/injury-data";
import {
  byeWeeksByTeam,
  compareValues,
  effectiveInjury,
  gameResult,
  opponentLabel,
  rawPositionsFor,
  restOfSeasonFrom,
  searchRank,
  statColumnsFor,
  type EffectiveInjury,
  type PlayerRowData,
  type PlayerSearchMode,
  type PositionFilter,
} from "@/lib/players/logic";
import { getLeagueIndexes, seasonAverage, timeframePoints, timeframeStats, type PlayerIndexes, type TimeframeWindow } from "@/lib/players/stats-index";

export const PER_PAGE = 50;

export interface RowGame {
  label: string;
  opp: string;
  home: boolean;
  startTime: string;
  state: string;
  statusDetail: string | null;
  result: string | null;
}

export interface PlayerRow {
  rank: number;
  player: { id: string; fullName: string; position: string; team: string | null; number: number | null; age: number | null; yearsExp: number | null };
  injury: EffectiveInjury;
  news: { headline: string; publishedAt: string } | null;
  /** the owning team (`manager`: its manager's first name, shown before the team name; docs/DESIGN.md §4.4) */
  owner: { teamId: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string; isMine: boolean; manager: string | null } | null;
  contract: { salary: number; years: number; status: string } | null;
  waiver: { processAt: string | null; processAtLabel: string | null; weekday: string | null; reason: string } | null;
  action: "add" | "claim" | "blocked" | "drop" | "trade" | null;
  blockedReason: string | null;
  pendingClaim: { id: string; bid: number } | null;
  watched: boolean;
  bye: number | null;
  game: RowGame | null;
  pts: number | null;
  avg: number | null;
  proj: number | null;
  stats: Record<string, number | null>;
}

export interface PlayerSearchResult {
  rows: PlayerRow[];
  total: number;
  page: number;
  pages: number;
  columns: string[];
  window: TimeframeWindow;
  teams: { id: string; name: string; abbrev: string }[];
  maxWeek: number;
  /** the last week with stats in: the current week once none of its games is still to kick off, else the one before */
  statsThrough: number;
}

/** Every-request timeframe window for the league */
export function timeframeWindow(ctx: LeagueContext, f: Pick<PlayerFilters, "tf" | "wk">, games: FantasyContext["games"]): TimeframeWindow {
  const lastWeek = lastFantasyWeek(ctx.settings);
  const anyRemaining = [...games.values()].some((g) => g.state === "pre");
  const specific = Math.min(ctx.week, Math.max(1, f.wk ?? ctx.week));
  return { tf: f.tf, week: ctx.week, specificWeek: specific, rosFrom: restOfSeasonFrom(ctx.week, anyRemaining, lastWeek), rosTo: lastWeek };
}

export async function searchPlayers(ctx: LeagueContext, f: PlayerFilters): Promise<PlayerSearchResult> {
  const leagueId = ctx.league.id;
  const fc = await loadFantasyContext(ctx);
  const w = timeframeWindow(ctx, f, fc.games);

  // ── candidate set (DB filters)
  const and: Prisma.PlayerWhereInput[] = [
    { position: { in: rawPositionsFor(f.pos, ctx.settings) } },
    { OR: [{ active: true }, { rosterSpots: { some: { leagueId } } }] },
  ];
  if (f.nfl === "FA") and.push({ team: null });
  else if (f.nfl) and.push({ team: f.nfl });
  // Sleeper keeps many retired players "active" without a team: unless searched by name or explicitly filtered,
  // only show teamless players who played this season or are rostered in the league.
  if (!f.q && f.nfl !== "FA" && f.status !== "watch")
    and.push({ OR: [{ team: { not: null } }, { rosterSpots: { some: { leagueId } } }, { weekStats: { some: { season: ctx.season, seasonType: "REG" } } }] });
  if (f.q) {
    const sn = searchName(f.q);
    if (sn) and.push({ OR: [{ searchName: { contains: sn } }, { fullName: { contains: f.q, mode: "insensitive" } }] });
  }
  if (f.rookies) and.push({ OR: [{ rookieYear: ctx.season }, { yearsExp: 0 }] });
  switch (f.status) {
    case "available":
    case "fa":
    case "waivers":
      and.push({ rosterSpots: { none: { leagueId } } });
      break;
    case "rostered":
      and.push({ rosterSpots: { some: { leagueId } } });
      break;
    case "mine":
      and.push({ rosterSpots: { some: { leagueId, teamId: ctx.myTeam?.id ?? "__none__" } } });
      break;
    case "team":
      and.push({ rosterSpots: { some: { leagueId, teamId: f.owner ?? "__none__" } } });
      break;
    case "watch":
      and.push({ id: { in: [...fc.watch] } });
      break;
  }

  const [candidates, latest, idx, schedule] = await Promise.all([
    db.player.findMany({
      where: { AND: and },
      select: {
        id: true,
        fullName: true,
        lastName: true,
        position: true,
        team: true,
        number: true,
        age: true,
        yearsExp: true,
        searchRank: true,
        injuryStatus: true,
        injuryBodyPart: true,
        injuryNotes: true,
      },
    }),
    latestInjuryReports(),
    getLeagueIndexes(leagueId, ctx.season, ctx.settings, ctx.week),
    db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG" }, select: { week: true, homeTeam: true, awayTeam: true } }),
  ]);
  const byes = byeWeeksByTeam(schedule);

  // ── derived values + in-memory filters
  type Cand = (typeof candidates)[number] & { injury: EffectiveInjury; avail: ReturnType<typeof availabilityFor> };
  let list: Cand[] = candidates.map((c) => ({ ...c, injury: effectiveInjury(c, latest.get(c.id), fc.now), avail: availabilityFor(ctx, fc, c) }));
  if (f.status === "fa") list = list.filter((c) => !c.avail.onWaivers);
  if (f.status === "waivers") list = list.filter((c) => c.avail.onWaivers);
  if (f.health === "healthy") list = list.filter((c) => !c.injury.status);
  if (f.health === "injured") list = list.filter((c) => !!c.injury.status);

  // ── sort
  const sortVal = sortValueFn(f.sort, idx, w, ctx.week, byes, fc.games);
  list.sort((a, b) => {
    const c = compareValues(sortVal(a), sortVal(b), f.dir);
    if (c) return c;
    return compareValues(a.searchRank ?? 99999, b.searchRank ?? 99999, "asc") || a.fullName.localeCompare(b.fullName);
  });

  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(f.page, pages);
  const slice = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const columns = statColumnsFor(f.pos);
  const tz = ctx.settings.general.timezone;

  // ── per-row details for the visible page only
  const since = new Date(fc.now.getTime() - 48 * 3600_000);
  const news = await db.newsPlayer.findMany({
    where: { playerId: { in: slice.map((s) => s.id) }, news: { publishedAt: { gte: since } } },
    select: { playerId: true, news: { select: { headline: true, publishedAt: true } } },
  });
  const newsBy = new Map<string, { headline: string; publishedAt: Date }>();
  for (const n of news) {
    const cur = newsBy.get(n.playerId);
    if (!cur || cur.publishedAt < n.news.publishedAt) newsBy.set(n.playerId, n.news);
  }

  const rows: PlayerRow[] = slice.map((c, i) => {
    const a = c.avail;
    const spot = a.spot;
    const game = c.team ? fc.games.get(c.team) : undefined;
    const stats = timeframeStats(idx, c.id, w);
    const bye = c.team ? (byes.get(c.team)?.[0] ?? null) : null;
    const action = rowAction(ctx, fc, a);
    const claim = fc.myClaims.get(c.id);
    return {
      rank: (page - 1) * PER_PAGE + i + 1,
      player: { id: c.id, fullName: c.fullName, position: c.position, team: c.team, number: c.number, age: c.age, yearsExp: c.yearsExp },
      injury: c.injury,
      news: newsBy.has(c.id) ? { headline: newsBy.get(c.id)!.headline, publishedAt: newsBy.get(c.id)!.publishedAt.toISOString() } : null,
      owner: spot
        ? {
            teamId: spot.teamId,
            name: spot.team.name,
            abbrev: spot.team.abbrev,
            logoUrl: spot.team.logoUrl,
            primaryColor: spot.team.primaryColor,
            secondaryColor: spot.team.secondaryColor,
            isMine: a.isMine,
            manager: managerFirstName(spot.team),
          }
        : null,
      contract: spot ? { salary: spot.salary, years: spot.contractYears, status: spot.status } : null,
      waiver:
        !spot && a.onWaivers
          ? {
              processAt: a.processAt?.toISOString() ?? null,
              processAtLabel: a.processAt ? fmtDateTime(a.processAt, tz) : null,
              weekday: a.processAt ? fmtWeekday(a.processAt, tz) : null,
              reason: a.mode?.kind === "claim" || a.mode?.kind === "blocked" ? a.mode.reason : "",
            }
          : null,
      action,
      blockedReason: a.mode?.kind === "blocked" ? a.mode.reason : null,
      pendingClaim: claim ? { id: claim.id, bid: claim.bidAmount } : null,
      watched: fc.watch.has(c.id),
      bye,
      game: game && c.team ? rowGame(c.team, game) : null,
      pts: timeframePoints(idx, c.id, w),
      avg: seasonAverage(idx, c.id, ctx.week),
      proj: idx.points.proj.get(c.id)?.get(ctx.week) ?? null,
      stats: Object.fromEntries(columns.map((k) => [k, stats ? (stats[k] ?? 0) : null])),
    };
  });

  return {
    rows,
    total,
    page,
    pages,
    columns,
    window: w,
    teams: fc.teams.map((t) => ({ id: t.id, name: t.name, abbrev: t.abbrev })),
    maxWeek: ctx.week,
    statsThrough: Math.max(0, [...fc.games.values()].some((g) => g.state === "pre") ? ctx.week - 1 : ctx.week),
  };
}

export function rowGame(team: string, game: { homeTeam: string; awayTeam: string; startTime: Date; state: string; statusDetail: string | null; homeScore: number; awayScore: number }): RowGame {
  const o = opponentLabel(team, game);
  return { label: o.label, opp: o.opp, home: o.home, startTime: game.startTime.toISOString(), state: game.state, statusDetail: game.statusDetail, result: gameResult(team, game) };
}

function sortValueFn(
  sort: string,
  idx: PlayerIndexes,
  w: TimeframeWindow,
  week: number,
  byes: Map<string, number[]>,
  games: FantasyContext["games"],
): (c: { id: string; fullName: string; lastName: string; team: string | null; age: number | null; searchRank: number | null; position: string; avail: { spot: { salary: number; team: { abbrev: string } } | null } }) => number | string | null {
  switch (sort) {
    case "rank":
      return (c) => c.searchRank;
    case "name":
      return (c) => `${c.lastName} ${c.fullName}`.toLowerCase();
    case "owner":
      return (c) => c.avail.spot?.team.abbrev ?? null;
    case "salary":
      return (c) => c.avail.spot?.salary ?? null;
    case "age":
      return (c) => c.age;
    case "bye":
      return (c) => (c.team ? (byes.get(c.team)?.[0] ?? null) : null);
    case "opp":
      return (c) => (c.team ? (games.get(c.team)?.startTime.getTime() ?? null) : null);
    case "avg":
      return (c) => seasonAverage(idx, c.id, week);
    case "proj":
      return (c) => idx.points.proj.get(c.id)?.get(week) ?? null;
    case "pts":
      return (c) => timeframePoints(idx, c.id, w);
    default: {
      const key = sort.startsWith("stat:") ? sort.slice(5) : null;
      if (!key) return () => null;
      return (c) => {
        const s = timeframeStats(idx, c.id, w);
        return s ? (s[key] ?? 0) : null;
      };
    }
  }
}

// ───────────────────────────── Row data (PlayerRow) ─────────────────────────────

/** What a row needs besides the player: the league state (fc), scored points / projections and the opponent ranks. */
export interface RowDeps {
  fc: FantasyContext;
  idx: PlayerIndexes;
  /** defense vs position through last week (OPRK); null in week 1 */
  dvp: DvpTable | null;
}

export async function loadRowDeps(ctx: LeagueContext, fc?: FantasyContext): Promise<RowDeps> {
  const [f, idx, dvp] = await Promise.all([
    fc ? Promise.resolve(fc) : loadFantasyContext(ctx),
    getLeagueIndexes(ctx.league.id, ctx.season, ctx.settings, ctx.week),
    getDefenseVsPosition(ctx.season, Math.max(0, ctx.week - 1), ctx.settings),
  ]);
  return { fc: f, idx, dvp };
}

type RowPlayer = {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
  espnId: string | null;
  injuryStatus: string | null;
  injuryBodyPart?: string | null;
  injuryNotes?: string | null;
};

const ROW_PLAYER_SELECT = { id: true, fullName: true, position: true, team: true, espnId: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true } as const;

/** Players with a story in the last 48 hours (the row's news mark). */
async function recentNewsIds(playerIds: string[], now: Date): Promise<Set<string>> {
  if (!playerIds.length) return new Set();
  const rows = await db.newsPlayer.findMany({
    where: { playerId: { in: playerIds }, news: { publishedAt: { gte: new Date(now.getTime() - 48 * 3600_000) } } },
    select: { playerId: true },
    distinct: ["playerId"],
  });
  return new Set(rows.map((r) => r.playerId));
}

function buildRow(ctx: LeagueContext, deps: RowDeps, p: RowPlayer, injury: EffectiveInjury, news: boolean): PlayerRowData {
  const { fc, idx, dvp } = deps;
  const a = availabilityFor(ctx, fc, p);
  const pos = normalizePosition(p.position);
  const tz = ctx.settings.general.timezone;
  const game = p.team ? fc.games.get(p.team) : undefined;
  const gl = gameLine(game, p.team, tz);
  const opp = game && p.team ? opponentLabel(p.team, game) : null;
  const e = dvp && opp ? dvp.get(pos, opp.opp) : undefined;
  const of = e && dvp ? (dvp.teamCount[pos] ?? 0) : 0;
  const tone = e ? difficultyFor(e.rank, of) : null;
  const claim = fc.myClaims.get(p.id);
  const started = gl.state === "in" || gl.state === "post";
  return {
    id: p.id,
    name: p.fullName,
    short: shortName(p.fullName, pos),
    position: pos,
    nflTeam: p.team,
    injury: injury.status,
    espnId: p.espnId,
    news,
    owner: ownerWordFor(ctx, a, fc.now),
    game: { opp: gl.opp, status: gl.status, score: gl.score, state: gl.state },
    oprk: e ? { rank: e.rank, of, tone: tone === "easy" ? "easy" : tone === "tough" ? "hard" : null } : null,
    proj: idx.points.proj.get(p.id)?.get(ctx.week) ?? null,
    pts: started ? (idx.points.actual.get(p.id)?.byWeek.get(ctx.week) ?? 0) : null,
    action: rowAction(ctx, fc, a),
    blockedReason: a.mode?.kind === "blocked" ? a.mode.reason : null,
    pendingClaim: claim ? { id: claim.id, bid: claim.bidAmount } : null,
    claim: rowClaimFor(ctx, a, fc.now),
    watched: fc.watch.has(p.id),
  };
}

/**
 * PlayerRowData for these players, in the order given (unknown ids are skipped). Pass `deps` when rendering several
 * lists on one page, so the league state loads once.
 */
export async function playerRowsFor(ctx: LeagueContext, playerIds: string[], deps?: RowDeps): Promise<PlayerRowData[]> {
  const ids = [...new Set(playerIds)];
  if (!ids.length) return [];
  const d = deps ?? (await loadRowDeps(ctx));
  const [players, latest, news] = await Promise.all([
    db.player.findMany({ where: { id: { in: ids } }, select: ROW_PLAYER_SELECT }),
    latestInjuryReports(ids),
    recentNewsIds(ids, d.fc.now),
  ]);
  const byId = new Map(players.map((p) => [p.id, p]));
  return ids.flatMap((id) => {
    const p = byId.get(id);
    return p ? [buildRow(ctx, d, p, effectiveInjury(p, latest.get(id), d.fc.now), news.has(id))] : [];
  });
}

// ───────────────────────────── Search sheet (GET /api/players/search) ─────────────────────────────

export interface SheetSearchInput {
  q: string;
  pos: PositionFilter;
  mode: PlayerSearchMode;
  limit: number;
  offset: number;
}

export interface SheetSearchResult {
  rows: PlayerRowData[];
  /** every match (the bar's "25 of n") */
  total: number;
  offset: number;
  limit: number;
  mode: PlayerSearchMode;
  pos: PositionFilter;
  week: number;
}

/**
 * The search sheet's results: every player at the position (mode "all"), or every player on no league roster (mode
 * "fa": free agents and the waiver wire), matched by name or NFL team code, in searchRank order (better name match;
 * in free-agent mode this week's projection; then Player.searchRank). The same candidate rules as the Players table
 * (positions the league rosters; teamless players only when searched by name, rostered or with games this season).
 */
export async function searchPlayerSheet(ctx: LeagueContext, input: SheetSearchInput): Promise<SheetSearchResult> {
  const leagueId = ctx.league.id;
  const q = input.q.trim().slice(0, 60);
  const and: Prisma.PlayerWhereInput[] = [
    { position: { in: rawPositionsFor(input.pos, ctx.settings) } },
    { OR: [{ active: true }, { rosterSpots: { some: { leagueId } } }] },
  ];
  if (!q) and.push({ OR: [{ team: { not: null } }, { rosterSpots: { some: { leagueId } } }, { weekStats: { some: { season: ctx.season, seasonType: "REG" } } }] });
  else {
    const sn = searchName(q);
    const code = q.toUpperCase();
    and.push({
      OR: [
        ...(sn ? [{ searchName: { contains: sn } }] : []),
        { fullName: { contains: q, mode: "insensitive" } },
        ...(/^[A-Z]{2,3}$/.test(code) ? [{ team: code }] : []),
      ],
    });
  }
  if (input.mode === "fa") and.push({ rosterSpots: { none: { leagueId } } });
  // limit 0: the count only (the empty sheet's "Search 603 players by name")
  if (input.limit <= 0) {
    const total = await db.player.count({ where: { AND: and } });
    return { rows: [], total, offset: 0, limit: 0, mode: input.mode, pos: input.pos, week: ctx.week };
  }

  const deps = await loadRowDeps(ctx);
  const { fc, idx } = deps;
  const candidates = await db.player.findMany({ where: { AND: and }, select: { ...ROW_PLAYER_SELECT, searchRank: true } });
  const proj = (id: string) => idx.points.proj.get(id)?.get(ctx.week) ?? null;
  const ranked = candidates.map((c) => ({ ...c, proj: proj(c.id) }));
  ranked.sort((a, b) => searchRank(a, b, { q, mode: input.mode }));

  const total = ranked.length;
  const offset = Math.max(0, Math.min(input.offset, total));
  const slice = ranked.slice(offset, offset + input.limit);
  const ids = slice.map((s) => s.id);
  const [latest, news] = await Promise.all([latestInjuryReports(ids), recentNewsIds(ids, fc.now)]);
  const rows = slice.map((p) => buildRow(ctx, deps, p, effectiveInjury(p, latest.get(p.id), fc.now), news.has(p.id)));
  return { rows, total, offset, limit: input.limit, mode: input.mode, pos: input.pos, week: ctx.week };
}
