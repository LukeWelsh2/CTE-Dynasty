// Research › Injuries (/research/injuries): one view over this week's injury designations (I-050; it was two segments,
// the Injury Report and Out & Questionable). Every fantasy-relevant player with a designation, with his fantasy owner,
// practice participation, the latest note and, for a starter, the lineup slot a fantasy team starts him in this week
// (inactives.ts). Grouped by designation (default), by NFL game (live, then upcoming by kickoff, then the played games)
// or by NFL team. The Players picker counts each scope under the current Position and Designations filters.
import "server-only";
import type { NflGame } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName, TEAM_MANAGER_INCLUDE } from "@/lib/manager-label";
import { weekGamesByTeam } from "@/lib/lineup";
import { NFL_TEAM_BY_ABBR } from "@/lib/nfl/teams";
import { loadWeekStarters, type WeekStarter } from "@/lib/players/inactives";
import { latestInjuryReports } from "@/lib/players/injury-data";
import {
  INJURY_GROUPS,
  effectiveInjury,
  injuryGroup,
  injurySeverity,
  practiceFromText,
  rawPositionsFor,
  sortGameSections,
  type EffectiveInjury,
  type InjuryGroup,
  type PositionFilter,
} from "@/lib/players/logic";
import { stripOutletCredit } from "@/lib/players/news-text";
import { lineupRisk, type LineupRisk } from "@/lib/players/research";
import { getLeagueIndexes } from "@/lib/players/stats-index";

/** Team defenses have no injury report */
const RAW_DEF = ["DEF"];

/** The positions with an injury report: the fantasy positions without Flex and team defenses. */
export const INJURY_POSITIONS: readonly string[] = ["QB", "RB", "WR", "TE", "K", "DL", "LB", "DB"];

/** Players: my roster · the week's starters (any team) · rostered · all fantasy-relevant players */
export type InjuryScope = "mine" | "starters" | "rostered" | "all";
/** Group By: designation (Out, IR / PUP, Doubtful, Questionable, Other) · NFL game · NFL team */
export type InjuryGroupBy = "status" | "game" | "team";
/** Designations: all · Out & Doubtful (and worse) */
export type InjuryLevel = "all" | "out";

export interface InjuryFilters {
  scope: InjuryScope;
  pos: PositionFilter;
  by: InjuryGroupBy;
  level: InjuryLevel;
}

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseInjuryFilters(sp: Raw, hasTeam: boolean): InjuryFilters {
  const s = first(sp.scope);
  const p = (first(sp.pos) ?? "").toUpperCase();
  const by = first(sp.by);
  const scope: InjuryScope = s === "mine" || s === "starters" || s === "rostered" || s === "all" ? s : hasTeam ? "rostered" : "all";
  return {
    scope: scope === "mine" && !hasTeam ? "rostered" : scope,
    pos: (INJURY_POSITIONS.includes(p) ? p : "ALL") as PositionFilter,
    by: by === "game" || by === "team" ? by : "status",
    level: first(sp.level) === "out" ? "out" : "all",
  };
}

/** /research/injuries with these filters (scope always written: its default depends on having a team). */
export function injuriesHref(f: InjuryFilters, patch: Partial<InjuryFilters> = {}): string {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  p.set("scope", n.scope);
  if (n.pos !== "ALL") p.set("pos", n.pos);
  if (n.by !== "status") p.set("by", n.by);
  if (n.level !== "all") p.set("level", n.level);
  return `/research/injuries?${p.toString()}`;
}

function practiceFor(official: string | null, injury: EffectiveInjury): InjuryRow["practice"] {
  if (official) return { value: official, derived: false };
  const fresh = injury.updatedAt && Date.now() - new Date(injury.updatedAt).getTime() < 7 * 86_400_000;
  const derived = fresh ? (practiceFromText(injury.note) ?? practiceFromText(injury.detail)) : null;
  return { value: derived, derived: !!derived };
}

export type InjuryGame = Pick<NflGame, "id" | "homeTeam" | "awayTeam" | "startTime" | "state" | "statusDetail" | "homeScore" | "awayScore">;

export interface InjuryRow {
  player: { id: string; fullName: string; position: string; team: string | null };
  injury: EffectiveInjury;
  group: InjuryGroup;
  /** 1 questionable · 2 doubtful · 3 out / suspended · 4 IR / PUP (injurySeverity) */
  severity: number;
  /** `manager`: the manager's first name shown before the team name ("Avery - Gridiron Gang"), null for none */
  owner: { teamId: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string; isMine: boolean; manager: string | null } | null;
  /** the roster spot's status when it is not ACTIVE ("IR", "TAXI") */
  rosterStatus: string | null;
  /** official participation, or read from the latest report note (derived) */
  practice: { value: string | null; derived: boolean };
  /** the fantasy team starting him this week and the slot (with a carried-over lineup flag) */
  starter: WeekStarter | null;
  /** a starter's lineup risk: out / doubtful / questionable */
  risk: LineupRisk | null;
  /** his NFL team's game this week */
  game: InjuryGame | null;
  seasonPts: number;
}

/** One group of the list: a designation, an NFL game or an NFL team. */
export interface InjurySection {
  key: string;
  /** "Out", "MIN @ NE", "Minnesota Vikings", "No Game This Week" */
  title: string;
  /** the NFL game of a game group, the team's game of a team group */
  game: InjuryGame | null;
  /** the designation of a designation group */
  group?: InjuryGroup;
  /** a game group whose game is over: listed last, folded under "Played" */
  played?: boolean;
  /** the group holds several designations (IR / PUP, Other, every game or team group): rows name theirs */
  mixed: boolean;
  rows: InjuryRow[];
}

export interface InjuryData {
  sections: InjurySection[];
  /** how many rows the filters left */
  total: number;
  /** how many rows each Players scope would list under the current Position and Designations filters */
  counts: Record<InjuryScope, number>;
  /** my starters with a designation, whatever the filters (most severe first) */
  mine: InjuryRow[];
  /** the latest injury report entry */
  reportAt: Date | null;
  /** teams whose lineup for this week isn't saved yet (their previous lineup is used) */
  carried: number;
}

const GROUP_TITLE: Record<InjuryGroup, string> = {
  OUT: "Out",
  IR: "Injured Reserve / PUP",
  DOUBTFUL: "Doubtful",
  QUESTIONABLE: "Questionable",
  OTHER: "Other Designations",
};

/** Whether a row belongs to a Players scope. */
function inScope(r: InjuryRow, scope: InjuryScope): boolean {
  return scope === "all" ? true : scope === "starters" ? !!r.starter : scope === "rostered" ? !!r.owner : !!r.owner?.isMine;
}

export async function loadInjuries(ctx: LeagueContext, f: InjuryFilters): Promise<InjuryData> {
  // Every fantasy position and every listed free agent is loaded, whatever the filters, so the Players picker can count
  // each scope and my starters are found under any filter; the filters only narrow the rows that are displayed.
  const allPositions = rawPositionsFor("ALL", ctx.settings).filter((p) => !RAW_DEF.includes(p));
  const shownPositions = new Set(f.pos === "ALL" ? allPositions : rawPositionsFor(f.pos, ctx.settings));
  const latest = await latestInjuryReports();
  const reportIds = [...latest.values()].filter((r) => r.status !== "Active").map((r) => r.playerId);
  const [spots, games, idx] = await Promise.all([
    db.rosterSpot.findMany({ where: { leagueId: ctx.league.id }, include: { team: { include: TEAM_MANAGER_INCLUDE } } }),
    weekGamesByTeam(ctx.season, ctx.week),
    getLeagueIndexes(ctx.league.id, ctx.season, ctx.settings, ctx.week),
  ]);
  const spotBy = new Map(spots.map((s) => [s.playerId, s]));
  const { starters, carried } = await loadWeekStarters(ctx, spotBy);
  const players = await db.player.findMany({
    where: {
      position: { in: allPositions },
      OR: [{ id: { in: spots.map((s) => s.playerId) } }, { injuryStatus: { not: null } }, { id: { in: reportIds } }],
    },
    select: {
      id: true,
      fullName: true,
      position: true,
      team: true,
      searchRank: true,
      injuryStatus: true,
      injuryBodyPart: true,
      injuryNotes: true,
      practiceParticipation: true,
    },
  });
  const seasonPts = (id: string) => {
    let t = 0;
    for (const [w, v] of idx.points.actual.get(id)?.byWeek ?? []) if (w <= ctx.week) t += v;
    return Math.round(t * 10) / 10;
  };

  const now = new Date();
  const all: InjuryRow[] = [];
  for (const p of players) {
    const injury = effectiveInjury(p, latest.get(p.id), now);
    if (!injury.status) continue;
    const spot = spotBy.get(p.id);
    const pts = seasonPts(p.id);
    // unrostered players count as fantasy-relevant when they are on an NFL roster and either ranked or productive
    if (!spot && (!p.team || ((p.searchRank ?? 99999) > 600 && pts <= 0))) continue;
    const starter = starters.get(p.id) ?? null;
    const g = p.team ? games.get(p.team) : undefined;
    all.push({
      player: { id: p.id, fullName: p.fullName, position: p.position, team: p.team },
      // the report's note and detail are shown without their outlet credits (practice is read from the raw text below)
      injury: { ...injury, note: stripOutletCredit(injury.note) || null, detail: stripOutletCredit(injury.detail) || null },
      group: injuryGroup(injury.status),
      severity: injurySeverity(injury.status),
      owner: spot
        ? {
            teamId: spot.teamId,
            name: spot.team.name,
            abbrev: spot.team.abbrev,
            logoUrl: spot.team.logoUrl,
            primaryColor: spot.team.primaryColor,
            secondaryColor: spot.team.secondaryColor,
            isMine: spot.teamId === ctx.myTeam?.id,
            manager: managerFirstName(spot.team),
          }
        : null,
      rosterStatus: spot && spot.status !== "ACTIVE" ? spot.status : null,
      practice: practiceFor(p.practiceParticipation, injury),
      starter,
      risk: starter ? lineupRisk(injury.status) : null,
      game: g
        ? { id: g.id, homeTeam: g.homeTeam, awayTeam: g.awayTeam, startTime: g.startTime, state: g.state, statusDetail: g.statusDetail, homeScore: g.homeScore, awayScore: g.awayScore }
        : null,
      seasonPts: pts,
    });
  }
  // my starters, my other players, other starters, then the most severe and most productive
  all.sort(
    (a, b) =>
      Number(!!b.starter?.isMine) - Number(!!a.starter?.isMine) ||
      Number(!!b.owner?.isMine) - Number(!!a.owner?.isMine) ||
      Number(!!b.starter) - Number(!!a.starter) ||
      b.severity - a.severity ||
      b.seasonPts - a.seasonPts,
  );

  const shown = all.filter((r) => shownPositions.has(r.player.position) && (f.level === "out" ? r.severity >= 2 : true));
  const counts: Record<InjuryScope, number> = { mine: 0, starters: 0, rostered: 0, all: shown.length };
  for (const r of shown) for (const scope of ["mine", "starters", "rostered"] as const) if (inScope(r, scope)) counts[scope]++;
  const rows = shown.filter((r) => inScope(r, f.scope));

  const sections: InjurySection[] = [];
  if (f.by === "status") {
    for (const g of INJURY_GROUPS) {
      const list = rows.filter((r) => r.group === g.key);
      if (list.length) sections.push({ key: g.key, title: GROUP_TITLE[g.key], game: null, group: g.key, mixed: g.key === "IR" || g.key === "OTHER", rows: list });
    }
  } else if (f.by === "game") {
    const byGame = new Map<string, InjurySection>();
    for (const r of rows) {
      const key = r.game ? r.game.id : "none";
      let s = byGame.get(key);
      if (!s) byGame.set(key, (s = { key, title: r.game ? `${r.game.awayTeam} @ ${r.game.homeTeam}` : "No Game This Week", game: r.game, mixed: true, rows: [] }));
      s.rows.push(r);
    }
    for (const { section, played } of sortGameSections([...byGame.values()])) sections.push({ ...section, played });
  } else {
    const byTeam = new Map<string, InjurySection>();
    for (const r of rows) {
      const abbr = r.player.team ?? "";
      let s = byTeam.get(abbr);
      const t = abbr ? NFL_TEAM_BY_ABBR[abbr] : undefined;
      if (!s) byTeam.set(abbr, (s = { key: abbr || "none", title: t ? `${t.city} ${t.name}` : abbr || "No NFL Team", game: r.game, mixed: true, rows: [] }));
      s.rows.push(r);
    }
    // A to Z by team code; players without an NFL team last
    sections.push(...[...byTeam.entries()].sort(([a], [b]) => (a ? (b ? a.localeCompare(b) : -1) : 1)).map(([, s]) => s));
  }

  const reportAt = [...latest.values()].reduce<Date | null>((m, r) => (!m || r.reportedAt > m ? r.reportedAt : m), null);
  return {
    sections,
    total: rows.length,
    counts,
    mine: all.filter((r) => r.starter?.isMine).sort((a, b) => b.severity - a.severity),
    reportAt,
    carried,
  };
}
