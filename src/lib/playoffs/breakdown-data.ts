// Data for /standings/breakdown: division (and, when configured, conference) tables from the league standings, and
// the head-to-head schedule grid from every regular-season matchup (finals, live and upcoming).
import "server-only";
import type { Team } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { computeStandings, type StandingRow } from "@/lib/standings";
import { conferenceTables, divisionTables, readConferences, scheduleGrid, type BreakdownGroup, type BreakdownInput, type GridCell } from "@/lib/playoffs/breakdown";

export type BreakdownTeamRow = BreakdownInput & { team: Team };

export interface BreakdownData {
  rows: BreakdownTeamRow[];
  divisions: BreakdownGroup<BreakdownTeamRow>[];
  conferences: (BreakdownGroup<BreakdownTeamRow> & { divisions: BreakdownGroup<BreakdownTeamRow>[] })[];
  grid: Map<string, Map<string, GridCell>>;
  /** grid order: overall standings */
  teams: Team[];
  lastFinalWeek: number;
  hasDivisions: boolean;
}

function toInput(r: StandingRow): BreakdownTeamRow {
  return {
    team: r.team,
    teamId: r.team.id,
    division: r.team.division,
    rank: r.rank,
    divisionRank: r.divisionRank,
    conferenceRank: r.conferenceRank ?? 0,
    wins: r.wins,
    losses: r.losses,
    ties: r.ties,
    pct: r.pct,
    pointsFor: r.pointsFor,
    pointsAgainst: r.pointsAgainst,
    divWins: r.divWins,
    divLosses: r.divLosses,
    divTies: r.divTies,
    streak: r.streak,
  };
}

export async function loadBreakdown(ctx: LeagueContext): Promise<BreakdownData> {
  const leagueId = ctx.league.id;
  const [standings, matchups] = await Promise.all([
    computeStandings(leagueId, ctx.season, ctx.settings),
    db.matchup.findMany({
      where: { leagueId, season: ctx.season, isPlayoff: false },
      select: { week: true, homeTeamId: true, awayTeamId: true, homeScore: true, awayScore: true, status: true, winnerTeamId: true },
      orderBy: { week: "asc" },
    }),
  ]);
  const rows = standings.map(toInput);
  const divisions = ctx.settings.general.divisions;
  const conferences = readConferences(ctx.settings.general, divisions.map((d) => d.id));
  const teams = standings.map((r) => r.team);
  return {
    rows,
    divisions: divisionTables(rows, divisions),
    conferences: conferences.length ? conferenceTables(rows, conferences, divisions) : [],
    grid: scheduleGrid(
      teams.map((t) => t.id),
      matchups,
    ),
    teams,
    lastFinalWeek: matchups.filter((m) => m.status === "FINAL").reduce((w, m) => Math.max(w, m.week), 0),
    hasDivisions: divisions.length > 0,
  };
}
