// Data for the roster grid (/teams/grid): every team's roster bucketed by position (IR / taxi as their own rows),
// with season points in league scoring, contract, injury and whether the player starts this week.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { capSummary } from "@/lib/roster";
import { computeStandings } from "@/lib/standings";
import { record } from "@/lib/utils";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { effectiveInjury } from "@/lib/players/logic";
import { getLeagueIndexes } from "@/lib/players/stats-index";
import { gridSections, groupForGrid, type GridSection } from "@/lib/team/grid";

export interface GridPlayer {
  id: string;
  fullName: string;
  position: string;
  nflTeam: string | null;
  status: string;
  injury: string | null;
  salary: number;
  years: number;
  seasonPts: number;
  starter: boolean;
}

export interface GridTeam {
  team: { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string };
  owner: string | null;
  mine: boolean;
  record: string;
  size: number;
  capRoom: number | null;
  sections: Map<string, GridPlayer[]>;
}

export interface RosterGridData {
  sections: (GridSection & { max: number })[];
  teams: GridTeam[];
}

export async function loadRosterGrid(ctx: LeagueContext): Promise<RosterGridData> {
  const leagueId = ctx.league.id;
  const [teams, spots, lineup, idx] = await Promise.all([
    db.team.findMany({ where: { leagueId }, orderBy: { name: "asc" }, include: { owner: { select: { name: true } } } }),
    db.rosterSpot.findMany({ where: { leagueId }, include: { player: { select: { id: true, fullName: true, position: true, team: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true } } } }),
    db.lineupSlot.findMany({ where: { leagueId, season: ctx.season, week: ctx.week, playerId: { not: null } }, select: { playerId: true } }),
    getLeagueIndexes(leagueId, ctx.season, ctx.settings, ctx.week),
  ]);
  const [latest, standings, caps] = await Promise.all([
    latestInjuryReports(spots.map((s) => s.playerId)),
    computeStandings(leagueId, ctx.season, ctx.settings),
    ctx.settings.salaryCap.enabled ? Promise.all(teams.map((t) => capSummary(leagueId, t.id, ctx.season, ctx.settings))) : Promise.resolve(null),
  ]);
  const starters = new Set(lineup.map((l) => l.playerId!));
  const now = new Date();
  const sections = gridSections(ctx.settings);
  const recordOf = new Map(standings.map((r) => [r.team.id, record(r.wins, r.losses, r.ties)]));
  const seasonPts = (id: string) => {
    let t = 0;
    for (const [w, v] of idx.points.actual.get(id)?.byWeek ?? []) if (w <= ctx.week) t += v;
    return Math.round(t * 100) / 100;
  };
  const byTeam = new Map<string, GridPlayer[]>();
  for (const s of spots) {
    const p = s.player;
    const arr = byTeam.get(s.teamId) ?? [];
    arr.push({
      id: p.id,
      fullName: p.fullName,
      position: p.position,
      nflTeam: p.team,
      status: s.status,
      injury: effectiveInjury(p, latest.get(p.id), now).status,
      salary: s.salary,
      years: s.contractYears,
      seasonPts: seasonPts(p.id),
      starter: starters.has(p.id),
    });
    byTeam.set(s.teamId, arr);
  }
  const ordered = [...teams].sort((a, b) => Number(b.id === ctx.myTeam?.id) - Number(a.id === ctx.myTeam?.id));
  const gridTeams: GridTeam[] = ordered.map((t) => {
    const players = (byTeam.get(t.id) ?? []).sort((a, b) => Number(b.starter) - Number(a.starter) || b.seasonPts - a.seasonPts || b.salary - a.salary);
    const cap = caps ? caps[teams.findIndex((x) => x.id === t.id)] : null;
    return {
      team: { id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor },
      owner: t.owner?.name ?? null,
      mine: t.id === ctx.myTeam?.id,
      record: recordOf.get(t.id) ?? record(0, 0),
      size: players.length,
      capRoom: cap ? cap.space : null,
      sections: groupForGrid(players, sections),
    };
  });
  // "Other" only appears when some roster has a player outside the league's positions
  const all = [...sections, ...(gridTeams.some((t) => (t.sections.get("OTHER") ?? []).length) ? [{ key: "OTHER", label: "Other" }] : [])];
  return { sections: all.map((s) => ({ ...s, max: Math.max(0, ...gridTeams.map((t) => (t.sections.get(s.key) ?? []).length)) })), teams: gridTeams };
}
