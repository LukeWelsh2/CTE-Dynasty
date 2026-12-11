// The league-wide manager first names (server only): teamId → first name, one small query per request (React cache).
// The app shell loads it once and hands it to <ManagerNamesProvider> (@/components/ui/manager-names), so every
// <TeamName team={{ id, name }} /> under (league) finds its prefix without each loader carrying owner names.
// Server pages that need the plain string (an <option>, a title attribute) call it too: the same request reuses it.
import { cache } from "react";
import { db } from "@/lib/db";
import { managerFirstNameMap, teamLabel, TEAM_MANAGER_SELECT } from "@/lib/manager-label";

export const loadManagerFirstNames = cache(async (leagueId: string): Promise<Record<string, string>> => {
  const teams = await db.team.findMany({ where: { leagueId }, select: { id: true, ...TEAM_MANAGER_SELECT } });
  return managerFirstNameMap(teams);
});

/**
 * A server-built message's plain team name with its manager's first name — "Avery - Gridiron Gang" — for an action's
 * toast or inline error (the request's cached map: no extra query once the page has loaded it).
 */
export async function teamLabelOf(leagueId: string, team: { id: string; name: string }): Promise<string> {
  return teamLabel(team.name, (await loadManagerFirstNames(leagueId))[team.id]);
}
