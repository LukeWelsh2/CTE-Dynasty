// NFL games for one week (/scoring/nfl) from the app's schedule sync (ESPN scoreboard: hourly + the live poller),
// with the fantasy side of each game: my players in it (starters marked) and how many league-rostered players play.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { NFL_TEAMS } from "@/lib/nfl/teams";
import { toGameLite } from "@/lib/live/pipeline";
import type { GameLite } from "@/lib/live/types";

export interface NflWeekPlayer {
  id: string;
  fullName: string;
  position: string;
  team: string;
  starter: boolean;
}

export interface NflWeekGame {
  game: GameLite;
  venue: string | null;
  mine: NflWeekPlayer[];
  rostered: number;
}

export interface NflWeekData {
  week: number;
  weeks: number[];
  games: NflWeekGame[];
  byes: string[];
  /** my lineup for the week is saved (starters can be marked) */
  hasLineup: boolean;
}

export async function loadNflWeek(ctx: LeagueContext, requested: number | null): Promise<NflWeekData> {
  const weekRows = await db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG" }, distinct: ["week"], select: { week: true }, orderBy: { week: "asc" } });
  const weeks = weekRows.map((w) => w.week);
  const fallback = weeks.includes(ctx.week) ? ctx.week : (weeks[weeks.length - 1] ?? ctx.week);
  const week = requested && weeks.includes(requested) ? requested : fallback;
  const [games, spots, lineup] = await Promise.all([
    db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG", week }, orderBy: [{ startTime: "asc" }, { id: "asc" }] }),
    db.rosterSpot.findMany({ where: { leagueId: ctx.league.id }, select: { teamId: true, player: { select: { id: true, fullName: true, position: true, team: true } } } }),
    ctx.myTeam ? db.lineupSlot.findMany({ where: { teamId: ctx.myTeam.id, season: ctx.season, week }, select: { playerId: true } }) : Promise.resolve([]),
  ]);
  const starters = new Set(lineup.map((l) => l.playerId).filter((x): x is string => !!x));
  const byTeam = new Map<string, { mine: NflWeekPlayer[]; rostered: number }>();
  for (const s of spots) {
    const t = s.player.team;
    if (!t) continue;
    const e = byTeam.get(t) ?? { mine: [], rostered: 0 };
    e.rostered++;
    if (s.teamId === ctx.myTeam?.id) e.mine.push({ id: s.player.id, fullName: s.player.fullName, position: s.player.position, team: t, starter: starters.has(s.player.id) });
    byTeam.set(t, e);
  }
  const playing = new Set(games.flatMap((g) => [g.homeTeam, g.awayTeam]));
  return {
    week,
    weeks,
    games: games.map((g) => {
      const a = byTeam.get(g.awayTeam);
      const h = byTeam.get(g.homeTeam);
      const mine = [...(a?.mine ?? []), ...(h?.mine ?? [])].sort((x, y) => Number(y.starter) - Number(x.starter) || x.fullName.localeCompare(y.fullName));
      return { game: toGameLite(g), venue: g.venue, mine, rostered: (a?.rostered ?? 0) + (h?.rostered ?? 0) };
    }),
    byes: games.length ? NFL_TEAMS.map((t) => t.abbr).filter((t) => !playing.has(t)) : [],
    hasLineup: starters.size > 0,
  };
}
