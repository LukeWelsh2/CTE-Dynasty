// NFL depth charts (/players/depth-charts) from the Sleeper player feed (Player.depthChartPosition /
// depthChartOrder, refreshed by the daily sync-players job), with each player's fantasy owner in this league.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { NFL_TEAMS } from "@/lib/nfl/teams";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { byeWeeksByTeam, effectiveInjury } from "@/lib/players/logic";
import { depthColumns, onDepthChart, WR_SPOTS, type DepthPosition } from "@/lib/players/research";

const SPOTS: Record<DepthPosition, string[]> = { QB: ["QB"], RB: ["RB"], WR: [...WR_SPOTS], TE: ["TE"], K: ["K", "PK"] };

export interface DepthName {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
  depthChartPosition: string | null;
  depthChartOrder: number | null;
  searchRank: number | null;
  injury: string | null;
  /** fantasy owner in this league (null = free agent) */
  owner: { teamId: string; name: string; abbrev: string; isMine: boolean } | null;
  /** IR / TAXI on the fantasy roster */
  rosterStatus: string | null;
}

export interface DepthTeamRow {
  abbr: string;
  name: string;
  bye: number | null;
  columns: DepthName[][];
  rest: DepthName[];
}

export interface DepthChartData {
  pos: DepthPosition;
  teams: DepthTeamRow[];
  /** when the Sleeper player sync last ran */
  updatedAt: Date | null;
  counts: { mine: number; rostered: number; free: number };
}

export async function loadDepthCharts(ctx: LeagueContext, pos: DepthPosition): Promise<DepthChartData> {
  const [players, spots, schedule, sync] = await Promise.all([
    db.player.findMany({
      where: { active: true, team: { not: null }, depthChartPosition: { in: SPOTS[pos] }, depthChartOrder: { not: null } },
      select: { id: true, fullName: true, position: true, team: true, depthChartPosition: true, depthChartOrder: true, searchRank: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true },
    }),
    db.rosterSpot.findMany({ where: { leagueId: ctx.league.id }, select: { playerId: true, teamId: true, status: true, team: { select: { name: true, abbrev: true } } } }),
    db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG" }, select: { week: true, homeTeam: true, awayTeam: true } }),
    db.keyValue.findUnique({ where: { key: "sync_players" } }),
  ]);
  const listed = players.filter((p) => onDepthChart(pos, p));
  const latest = await latestInjuryReports(listed.map((p) => p.id));
  const spotBy = new Map(spots.map((s) => [s.playerId, s]));
  const byes = byeWeeksByTeam(schedule);
  const now = new Date();
  const byTeam = new Map<string, DepthName[]>();
  for (const p of listed) {
    const s = spotBy.get(p.id);
    const entry: DepthName = {
      id: p.id,
      fullName: p.fullName,
      position: p.position,
      team: p.team,
      depthChartPosition: p.depthChartPosition,
      depthChartOrder: p.depthChartOrder,
      searchRank: p.searchRank,
      injury: effectiveInjury(p, latest.get(p.id), now).status,
      owner: s ? { teamId: s.teamId, name: s.team.name, abbrev: s.team.abbrev, isMine: s.teamId === ctx.myTeam?.id } : null,
      rosterStatus: s && s.status !== "ACTIVE" ? s.status : null,
    };
    const arr = byTeam.get(p.team!) ?? [];
    arr.push(entry);
    byTeam.set(p.team!, arr);
  }
  const teams: DepthTeamRow[] = NFL_TEAMS.map((t) => {
    const { columns, rest } = depthColumns(pos, byTeam.get(t.abbr) ?? []);
    return { abbr: t.abbr, name: `${t.city} ${t.name}`, bye: byes.get(t.abbr)?.[0] ?? null, columns, rest };
  });
  const shown = teams.flatMap((t) => [...t.columns.flat(), ...t.rest]);
  const at = (sync?.value as { at?: string } | null)?.at;
  return {
    pos,
    teams,
    updatedAt: at ? new Date(at) : null,
    counts: { mine: shown.filter((n) => n.owner?.isMine).length, rostered: shown.filter((n) => n.owner && !n.owner.isMine).length, free: shown.filter((n) => !n.owner).length },
  };
}
