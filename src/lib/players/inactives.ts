// "Out & Questionable" (Research › Injuries, /research/injuries?view=inactives): this week's injury designations
// (Out, IR / PUP, Doubtful, Suspended, Questionable…) grouped by NFL game or team, with each player's fantasy owner and
// whether he sits in a starting lineup this week. Built from the app's injury data — the ESPN injury report (sync-news, every 10 minutes)
// and Sleeper's player feed. Official game-day inactive lists are not in any feed the app syncs.
import "server-only";
import type { NflGame } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName, TEAM_MANAGER_INCLUDE, TEAM_MANAGER_SELECT } from "@/lib/manager-label";
import { canStart, weekGamesByTeam } from "@/lib/lineup";
import { expandSlots } from "@/lib/settings/schema";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { effectiveInjury, injuryGroup, injurySeverity, parsePositionFilter, rawPositionsFor, type EffectiveInjury, type InjuryGroup, type PositionFilter } from "@/lib/players/logic";
import { stripOutletCredit } from "@/lib/players/news-text";
import { getLeagueIndexes } from "@/lib/players/stats-index";
import { lineupRisk, type LineupRisk } from "@/lib/players/research";
import { NFL_TEAM_BY_ABBR } from "@/lib/nfl/teams";
import type { OwnerTagTeam } from "@/components/players/tags";

export type InactiveScope = "rostered" | "starters" | "all";
export type InactiveGroupBy = "game" | "team";
export type InactiveLevel = "all" | "out";

export interface InactiveFilters {
  scope: InactiveScope;
  by: InactiveGroupBy;
  level: InactiveLevel;
  pos: PositionFilter;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseInactiveFilters(sp: Raw, settings: LeagueContext["settings"]): InactiveFilters {
  const scope = first(sp.scope);
  return {
    scope: scope === "all" || scope === "starters" ? scope : "rostered",
    by: first(sp.by) === "team" ? "team" : "game",
    level: first(sp.level) === "out" ? "out" : "all",
    pos: parsePositionFilter(first(sp.pos), settings),
  };
}

export function inactivesHref(f: InactiveFilters, patch: Partial<InactiveFilters> = {}): string {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  if (n.scope !== "rostered") p.set("scope", n.scope);
  if (n.by !== "game") p.set("by", n.by);
  if (n.level !== "all") p.set("level", n.level);
  if (n.pos !== "ALL" && n.pos !== "DEF") p.set("pos", n.pos);
  const s = p.toString();
  return `/research/injuries?view=inactives${s ? `&${s}` : ""}`;
}

export interface InactiveRow {
  player: { id: string; fullName: string; position: string; team: string };
  injury: EffectiveInjury;
  group: InjuryGroup;
  severity: number;
  owner: OwnerTagTeam | null;
  rosterStatus: string | null;
  /** fantasy team starting him this week (lineup slot label) */
  /** `manager`: the starting team's manager first name ("Avery - Gridiron Gang"), null for none */
  starter: { teamId: string; abbrev: string; name: string; manager: string | null; isMine: boolean; slot: string; carried: boolean } | null;
  risk: LineupRisk | null;
}

export interface InactiveSection {
  key: string;
  /** "BUF @ KC" or the team's name */
  title: string;
  /** kickoff / status line */
  game: Pick<NflGame, "homeTeam" | "awayTeam" | "startTime" | "state" | "statusDetail" | "homeScore" | "awayScore"> | null;
  rows: InactiveRow[];
}

export interface InactivesData {
  sections: InactiveSection[];
  summary: { listed: number; startersOut: number; startersQuestionable: number; myAtRisk: number; myOut: number };
  /** latest ESPN injury report time */
  reportAt: Date | null;
  /** teams whose lineup for this week isn't saved yet (their previous lineup is used) */
  carried: number;
  /** my starters with a designation (whatever the filters) */
  mine: InactiveRow[];
}

export async function loadInactives(ctx: LeagueContext, f: InactiveFilters): Promise<InactivesData> {
  const leagueId = ctx.league.id;
  const settings = ctx.settings;
  const positions = rawPositionsFor(f.pos === "DEF" ? "ALL" : f.pos, settings).filter((p) => p !== "DEF");
  const latest = await latestInjuryReports();
  const reportIds = [...latest.values()].filter((r) => r.status !== "Active").map((r) => r.playerId);
  const [spots, games, lineupRows, idx, teams] = await Promise.all([
    db.rosterSpot.findMany({ where: { leagueId }, include: { team: { include: TEAM_MANAGER_INCLUDE } } }),
    weekGamesByTeam(ctx.season, ctx.week),
    db.lineupSlot.findMany({ where: { leagueId, season: ctx.season, week: { lte: ctx.week } }, select: { teamId: true, week: true, slot: true, slotIndex: true, playerId: true } }),
    getLeagueIndexes(leagueId, ctx.season, settings, ctx.week),
    db.team.findMany({ where: { leagueId }, select: { id: true, name: true, abbrev: true, ...TEAM_MANAGER_SELECT } }),
  ]);
  const spotBy = new Map(spots.map((s) => [s.playerId, s]));
  const teamBy = new Map(teams.map((t) => [t.id, t]));
  const labels = new Map(expandSlots(settings).map((s) => [`${s.key}:${s.index}`, s.label]));

  // starters: each team's lineup for this week, or (not saved yet) its latest earlier lineup — the one the app carries
  // over (getLineup, PREVIOUS_WEEK mode), which keeps only players still on that team and startable
  const carryOver = (settings.lineup.defaultCarryOver ?? "PREVIOUS_WEEK") === "PREVIOUS_WEEK";
  const latestWeek = new Map<string, number>();
  for (const r of lineupRows) if (r.week === ctx.week || carryOver) latestWeek.set(r.teamId, Math.max(latestWeek.get(r.teamId) ?? 0, r.week));
  const starters = new Map<string, NonNullable<InactiveRow["starter"]>>();
  let carried = 0;
  for (const wk of latestWeek.values()) if (wk !== ctx.week) carried++;
  for (const r of lineupRows) {
    if (r.week !== latestWeek.get(r.teamId)) continue;
    const t = teamBy.get(r.teamId);
    if (!t || !r.playerId) continue;
    const isCarried = r.week !== ctx.week;
    if (isCarried) {
      const spot = spotBy.get(r.playerId);
      if (!spot || spot.teamId !== r.teamId || !canStart(spot.status, settings)) continue;
    }
    starters.set(r.playerId, { teamId: t.id, abbrev: t.abbrev, name: t.name, manager: managerFirstName(t), isMine: t.id === ctx.myTeam?.id, slot: labels.get(`${r.slot}:${r.slotIndex}`) ?? r.slot, carried: isCarried });
  }

  const players = await db.player.findMany({
    where: {
      position: { in: positions },
      team: { not: null },
      OR: [{ id: { in: spots.map((s) => s.playerId) } }, ...(f.scope === "all" ? [{ injuryStatus: { not: null } }, { id: { in: reportIds } }] : [])],
    },
    select: { id: true, fullName: true, position: true, team: true, searchRank: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true },
  });
  const now = new Date();
  const seasonPts = (id: string) => {
    let t = 0;
    for (const [w, v] of idx.points.actual.get(id)?.byWeek ?? []) if (w <= ctx.week) t += v;
    return t;
  };

  const all: (InactiveRow & { pts: number })[] = [];
  for (const p of players) {
    const injury = effectiveInjury(p, latest.get(p.id), now);
    if (!injury.status) continue;
    const spot = spotBy.get(p.id);
    const pts = seasonPts(p.id);
    // unrostered players count when they are ranked or have scored this season (same rule as the injury report)
    if (!spot && (p.searchRank ?? 99999) > 600 && pts <= 0) continue;
    const starter = starters.get(p.id) ?? null;
    all.push({
      player: { id: p.id, fullName: p.fullName, position: p.position, team: p.team! },
      // the report's note and detail are shown without their outlet credits
      injury: { ...injury, note: stripOutletCredit(injury.note) || null, detail: stripOutletCredit(injury.detail) || null },
      group: injuryGroup(injury.status),
      severity: injurySeverity(injury.status),
      owner: spot
        ? { teamId: spot.teamId, name: spot.team.name, abbrev: spot.team.abbrev, logoUrl: spot.team.logoUrl, primaryColor: spot.team.primaryColor, secondaryColor: spot.team.secondaryColor, isMine: spot.teamId === ctx.myTeam?.id, manager: managerFirstName(spot.team) }
        : null,
      rosterStatus: spot && spot.status !== "ACTIVE" ? spot.status : null,
      starter,
      risk: starter ? lineupRisk(injury.status) : null,
      pts,
    });
  }

  const starterRows = all.filter((r) => r.starter);
  const summary = {
    listed: all.filter((r) => r.owner).length,
    startersOut: starterRows.filter((r) => r.risk === "out").length,
    startersQuestionable: starterRows.filter((r) => r.risk === "questionable" || r.risk === "doubtful").length,
    myAtRisk: starterRows.filter((r) => r.starter!.isMine).length,
    myOut: starterRows.filter((r) => r.starter!.isMine && r.risk === "out").length,
  };

  const shown = all
    .filter((r) => (f.scope === "starters" ? !!r.starter : f.scope === "rostered" ? !!r.owner : true))
    .filter((r) => (f.level === "out" ? r.severity >= 2 : true))
    // my starters, then starters, then by designation (out first) and production
    .sort((a, b) => Number(!!b.starter?.isMine) - Number(!!a.starter?.isMine) || Number(!!b.starter) - Number(!!a.starter) || b.severity - a.severity || b.pts - a.pts);

  const sections: InactiveSection[] = [];
  if (f.by === "game") {
    const byGame = new Map<string, InactiveSection>();
    for (const r of shown) {
      const g = games.get(r.player.team);
      const key = g ? g.id : "bye";
      let s = byGame.get(key);
      if (!s) byGame.set(key, (s = { key, title: g ? `${g.awayTeam} @ ${g.homeTeam}` : "On bye", game: g ?? null, rows: [] }));
      s.rows.push(r);
    }
    sections.push(...[...byGame.values()].sort((a, b) => (a.game ? a.game.startTime.getTime() : Infinity) - (b.game ? b.game.startTime.getTime() : Infinity) || a.title.localeCompare(b.title)));
  } else {
    const byTeam = new Map<string, InactiveSection>();
    for (const r of shown) {
      const abbr = r.player.team;
      let s = byTeam.get(abbr);
      const t = NFL_TEAM_BY_ABBR[abbr];
      if (!s) byTeam.set(abbr, (s = { key: abbr, title: t ? `${t.city} ${t.name}` : abbr, game: games.get(abbr) ?? null, rows: [] }));
      s.rows.push(r);
    }
    sections.push(...[...byTeam.values()].sort((a, b) => a.key.localeCompare(b.key)));
  }
  const reportAt = [...latest.values()].reduce<Date | null>((m, r) => (!m || r.reportedAt > m ? r.reportedAt : m), null);
  return { sections, summary, reportAt, carried, mine: starterRows.filter((r) => r.starter!.isMine).sort((a, b) => b.severity - a.severity) };
}
