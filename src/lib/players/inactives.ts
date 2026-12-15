// This week's starters for Research › Injuries (src/lib/players/injuries.ts, one view since I-050): which fantasy team
// starts each player this week and in which lineup slot (the SLOT column, the lineup risk). A team's lineup for the week,
// or, while it has not saved one, the lineup the app carries over (getLineup's PREVIOUS_WEEK mode: its latest earlier
// lineup, keeping only players still on the team and startable). "Out & Questionable" in the menus is the Injuries view
// grouped by game (/research/injuries?by=game). Official game-day inactive lists are not in any feed the app syncs; the
// page's ⓘ says so.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName, TEAM_MANAGER_SELECT } from "@/lib/manager-label";
import { canStart } from "@/lib/lineup";
import { expandSlots } from "@/lib/settings/schema";

/** The fantasy team starting a player this week. `manager`: its manager's first name ("Avery - Gridiron Gang"). */
export interface WeekStarter {
  teamId: string;
  abbrev: string;
  name: string;
  manager: string | null;
  isMine: boolean;
  /** the lineup slot's label ("RB", "FLEX") */
  slot: string;
  /** the team has not saved this week's lineup: its last lineup is carried over */
  carried: boolean;
}

/**
 * Every starter of the week by player id, and how many teams have not saved a lineup for it yet (their last one is
 * used). `spotBy`: the league's roster spots by player id (a carried lineup keeps only players still on that team and
 * startable).
 */
export async function loadWeekStarters(
  ctx: LeagueContext,
  spotBy: Map<string, { teamId: string; status: string }>,
): Promise<{ starters: Map<string, WeekStarter>; carried: number }> {
  const leagueId = ctx.league.id;
  const settings = ctx.settings;
  const [lineupRows, teams] = await Promise.all([
    db.lineupSlot.findMany({ where: { leagueId, season: ctx.season, week: { lte: ctx.week } }, select: { teamId: true, week: true, slot: true, slotIndex: true, playerId: true } }),
    db.team.findMany({ where: { leagueId }, select: { id: true, name: true, abbrev: true, ...TEAM_MANAGER_SELECT } }),
  ]);
  const teamBy = new Map(teams.map((t) => [t.id, t]));
  const labels = new Map(expandSlots(settings).map((s) => [`${s.key}:${s.index}`, s.label]));

  const carryOver = (settings.lineup.defaultCarryOver ?? "PREVIOUS_WEEK") === "PREVIOUS_WEEK";
  const latestWeek = new Map<string, number>();
  for (const r of lineupRows) if (r.week === ctx.week || carryOver) latestWeek.set(r.teamId, Math.max(latestWeek.get(r.teamId) ?? 0, r.week));
  let carried = 0;
  for (const wk of latestWeek.values()) if (wk !== ctx.week) carried++;

  const starters = new Map<string, WeekStarter>();
  for (const r of lineupRows) {
    if (r.week !== latestWeek.get(r.teamId)) continue;
    const t = teamBy.get(r.teamId);
    if (!t || !r.playerId) continue;
    const isCarried = r.week !== ctx.week;
    if (isCarried) {
      const spot = spotBy.get(r.playerId);
      if (!spot || spot.teamId !== r.teamId || !canStart(spot.status, settings)) continue;
    }
    starters.set(r.playerId, {
      teamId: t.id,
      abbrev: t.abbrev,
      name: t.name,
      manager: managerFirstName(t),
      isMine: t.id === ctx.myTeam?.id,
      slot: labels.get(`${r.slot}:${r.slotIndex}`) ?? r.slot,
      carried: isCarried,
    });
  }
  return { starters, carried };
}
