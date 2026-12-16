// After the commissioner adds or removes a score adjustment: recompute that week's matchup rows, then tell open pages to
// refetch the week (scores.refresh). The live pipeline can't see the change for them: it reads the recomputed row as
// its "before", finds no difference and publishes nothing, so without this event a matchup page open during the games
// would keep the old total until it reloads.
import { publish, topics } from "@/lib/realtime/bus";
import type { ScoresRefreshEvent } from "@/lib/realtime/events";
import { refreshWeekMatchups } from "@/lib/scoreboard";
import type { LeagueSettings } from "@/lib/settings/schema";

type Refresh = (leagueId: string, season: number, week: number, settings: LeagueSettings) => Promise<unknown>;

export async function rescoreAdjustedWeek(leagueId: string, season: number, week: number, settings: LeagueSettings, refresh: Refresh = refreshWeekMatchups): Promise<void> {
  await refresh(leagueId, season, week, settings);
  const event: ScoresRefreshEvent = { week };
  publish(topics.league(leagueId), "scores.refresh", event);
}
