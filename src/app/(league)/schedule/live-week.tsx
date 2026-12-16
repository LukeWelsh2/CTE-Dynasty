"use client";
// Schedule › All Games: the current week's games, kept live (C1). The score ticker hides on this view (TICKER_HIDDEN:
// the page already lists the week's games), so this list is what moves during the games: score.update patches a game's
// scores and state in place, scores.refresh refetches the page once (shared with every other live strip,
// refreshOnScoresEvent), and fresh server props replace the local copy. The live values the browser got from events
// published at or after the props' read (asOf, @/lib/realtime/live-store) stay on top, so a refresh never steps a score
// back. The rows are the same CompactGame the server draws for every other week.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { applyScoreAndOdds, overlayScores } from "@/lib/realtime/live-merge";
import type { ScheduleGame } from "@/lib/live/schedule";
import { refreshOnScoresEvent } from "@/components/layout/score-ticker";
import { CompactGame, type GameNames } from "./compact-game";

export function LiveWeekGames({
  leagueId,
  week,
  games: initial,
  myId,
  decimals,
  names,
  asOf,
}: {
  leagueId: string;
  week: number;
  games: ScheduleGame[];
  myId: string | null;
  decimals: number;
  names: GameNames;
  /** epoch ms the server read these games (before its reads): live values from later events win over them */
  asOf?: number;
}) {
  const [games, setGames] = useState(initial);
  // re-sync with fresh server props after router.refresh()
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setGames(initial);
  }
  const router = useRouter();
  const hydrated = useHydrated();
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update") {
      const u = e.data as ScoreUpdateEvent;
      if (u.week !== week) return;
      setGames((gs) => gs.map((g) => (g.id === u.matchupId ? applyScoreAndOdds(g, u) : g)));
    } else if (e.type === "scores.refresh") refreshOnScoresEvent(e, router);
  });
  const shown = useMemo(() => (hydrated ? overlayScores(games, leagueId, asOf, applyScoreAndOdds) : games), [hydrated, games, leagueId, asOf]);
  return (
    <>
      {shown.map((g) => (
        <CompactGame key={g.id} g={g} myId={myId} decimals={decimals} names={names} />
      ))}
    </>
  );
}
