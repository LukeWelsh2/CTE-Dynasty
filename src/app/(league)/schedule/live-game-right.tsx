"use client";
// Schedule › My Games: the right column of a row with a game in the current week, kept live — the current week's
// game (This Week, and its row in the season list) and every week's row of a multi-week playoff game with a week
// being played now (each shows the game's combined score). A score.update for that week's matchup (`partId`)
// redraws it from the live store at once, so the score moves with the play instead of waiting for the next page
// refresh. Fresh server props replace it after a refresh; a value the store got from an event published at or after
// the render's asOf is newer than those props and stays on top (the asOf rule, @/lib/realtime/live-store). Before
// hydration ends the server's props alone are drawn, as on the server.
import { useState } from "react";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { liveStore } from "@/lib/realtime/live-store";
import { applyScoreAndOdds } from "@/lib/realtime/live-merge";
import type { ScheduleGame } from "@/lib/live/schedule";
import { patchGameWeek } from "@/components/scoring/playoff-game";
import { gameRight } from "./game-right";

/**
 * A score.update applied to a schedule row. The row's own matchup: both sides, the state, the odds and a multi-week
 * game's combined score. Another week of the row's multi-week playoff game (week 1's row while week 2 is played): that
 * week's score in the game's combined score and the whole game's odds (score.update carries them for a multi-week
 * game), turned around when that week's home team is this row's away team; the row's own week stays as it is. Any
 * other event leaves the row alone (the same object).
 */
export function applyScheduleScore(g: ScheduleGame, u: ScoreUpdateEvent): ScheduleGame {
  if (u.matchupId === g.id) return { ...applyScoreAndOdds(g, u), game: g.game ? patchGameWeek(g.game, g.id, u.homeScore, u.awayScore, u.status) : g.game };
  if (!g.game?.parts.some((p) => p.id === u.matchupId) || !g.home || !g.away) return g;
  const same = u.homeTeamId === g.home.team.id && u.awayTeamId === g.away.team.id;
  const flipped = u.homeTeamId === g.away.team.id && u.awayTeamId === g.home.team.id;
  if (!same && !flipped) return g;
  return {
    ...g,
    homeWinProb: same ? u.homeWinProb : 1 - u.homeWinProb,
    game: same ? patchGameWeek(g.game, u.matchupId, u.homeScore, u.awayScore, u.status) : patchGameWeek(g.game, u.matchupId, u.awayScore, u.homeScore, u.status),
  };
}

export function LiveGameRight({
  leagueId,
  asOf,
  g,
  partId = g.id,
  teamId,
  decimals,
}: {
  leagueId: string;
  asOf: number;
  g: ScheduleGame;
  /** the matchup played this week whose events move the row: the row's own, or its playoff game's week (livePartId) */
  partId?: string;
  teamId: string;
  decimals: number;
}) {
  const hydrated = useHydrated();
  const [, setTick] = useState(0);
  // the store already holds the event when this runs (the realtime client records it first)
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update" && (e.data as ScoreUpdateEvent).matchupId === partId) setTick((n) => n + 1);
  });
  const hit = hydrated ? liveStore.score(leagueId, partId, asOf) : null;
  return gameRight(hit ? applyScheduleScore(g, hit.value) : g, teamId, decimals).right;
}
