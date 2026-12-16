"use client";
// Schedule › My Games: the right column of a current-week game (This Week, and its row in the season list), kept
// live. A score.update for the game redraws it from the live store at once, so the score moves with the play instead
// of waiting for the next page refresh. Fresh server props replace it after a refresh; a value the store got from an
// event published at or after the render's asOf is newer than those props and stays on top (the asOf rule,
// @/lib/realtime/live-store). Before hydration ends the server's props alone are drawn, as on the server.
import { useState } from "react";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { liveStore } from "@/lib/realtime/live-store";
import { applyScoreAndOdds } from "@/lib/realtime/live-merge";
import type { ScheduleGame } from "@/lib/live/schedule";
import { patchGameWeek } from "@/components/scoring/playoff-game";
import { gameRight } from "./game-right";

/** A score.update applied to a schedule game: both sides, the state, the odds and a multi-week game's combined score. */
function applyScheduleScore(g: ScheduleGame, u: ScoreUpdateEvent): ScheduleGame {
  return { ...applyScoreAndOdds(g, u), game: g.game ? patchGameWeek(g.game, g.id, u.homeScore, u.awayScore, u.status) : g.game };
}

export function LiveGameRight({ leagueId, asOf, g, teamId, decimals }: { leagueId: string; asOf: number; g: ScheduleGame; teamId: string; decimals: number }) {
  const hydrated = useHydrated();
  const [, setTick] = useState(0);
  // the store already holds the event when this runs (the realtime client records it first)
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update" && (e.data as ScoreUpdateEvent).matchupId === g.id) setTick((n) => n + 1);
  });
  const hit = hydrated ? liveStore.score(leagueId, g.id, asOf) : null;
  return gameRight(hit ? applyScheduleScore(g, hit.value) : g, teamId, decimals).right;
}
