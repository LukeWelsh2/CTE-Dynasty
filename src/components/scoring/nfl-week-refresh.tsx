"use client";
// Re-renders /scoring/nfl (router.refresh) when the live poller publishes new clocks / scores for the week shown.
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useLiveEvents } from "@/lib/realtime/client";
import { requestRefresh } from "@/lib/realtime/refresh";
import type { NflGamesEvent } from "@/lib/live/types";

export function NflWeekRefresh({ leagueId, season, week, throttleMs = 10_000 }: { leagueId: string; season: number; week: number; throttleMs?: number }) {
  const router = useRouter();
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "nfl.games") {
      const d = e.data as NflGamesEvent;
      if (d.season !== season || d.week !== week) return;
    } else if (e.type !== "scores.refresh") return;
    if (timer.current) return;
    timer.current = setTimeout(
      () => {
        timer.current = null;
        last.current = Date.now();
        requestRefresh(router);
      },
      Math.max(250, throttleMs - (Date.now() - last.current)),
    );
  });
  return null;
}
