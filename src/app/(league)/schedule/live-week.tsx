"use client";
// Schedule › All Games: the current week's games, kept live (C1). The score ticker hides on this view (TICKER_HIDDEN:
// the page already lists the week's games), so this list is what moves during the games: score.update patches a game's
// scores and state in place, scores.refresh refetches the page once (shared with every other live strip,
// refreshOnScoresEvent), and fresh server props replace the local copy. The rows are the same CompactGame the server
// draws for every other week.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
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
}: {
  leagueId: string;
  week: number;
  games: ScheduleGame[];
  myId: string | null;
  decimals: number;
  names: GameNames;
}) {
  const [games, setGames] = useState(initial);
  // re-sync with fresh server props after router.refresh()
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setGames(initial);
  }
  const router = useRouter();
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update") {
      const u = e.data as ScoreUpdateEvent;
      if (u.week !== week) return;
      setGames((gs) =>
        gs.map((g) =>
          g.id === u.matchupId
            ? {
                ...g,
                status: u.status,
                homeWinProb: u.homeWinProb,
                home: g.home ? { ...g.home, score: u.homeScore, projected: u.homeProjected } : null,
                away: g.away ? { ...g.away, score: u.awayScore, projected: u.awayProjected } : null,
              }
            : g,
        ),
      );
    } else if (e.type === "scores.refresh") refreshOnScoresEvent(e, router);
  });
  return (
    <>
      {games.map((g) => (
        <CompactGame key={g.id} g={g} myId={myId} decimals={decimals} names={names} />
      ))}
    </>
  );
}
