"use client";
// "Big plays" feed: touchdowns, long gains, 50+ yd field goals, takeaways — from ScoringEvent rows plus
// live scoring.play events. Optionally restricted to a set of fantasy teams (matchup page). Fresh props (a refresh)
// keep the plays that arrived live after their render read the database (`asOf`, mergeArrivedPlays), so a refresh
// never takes a play off the list.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Zap } from "lucide-react";
import { useLiveEvents } from "@/lib/realtime/client";
import { mergeArrivedPlays, type ArrivedPlay } from "@/lib/realtime/live-merge";
import type { ScoringPlayEvent } from "@/lib/realtime/events";
import type { BigPlay } from "@/lib/live/types";
import { TOUCHDOWN_KEYS } from "@/lib/scoring/engine";
import { Badge, PlayerHeadshot } from "@/components/ui/core";
import { cn, timeAgo } from "@/lib/utils";
import { PointsDelta } from "./bits";

export function BigPlaysFeed({
  leagueId,
  plays: initial,
  asOf,
  teams,
  teamIds,
  limit = 25,
  show = 5,
  live = true,
  emptyText = "Touchdowns and big plays by rostered players show up here as they happen.",
  tz,
}: {
  leagueId: string;
  plays: BigPlay[];
  /** when the page read the plays (ms, before its reads): plays that arrive live after it stay through a refresh */
  asOf: number | undefined;
  teams: Record<string, { abbrev: string; primaryColor: string }>;
  teamIds?: string[];
  limit?: number;
  /** rows shown before "Show N More" */
  show?: number;
  /** subscribe to live plays (only for the week currently being played / simulated) */
  live?: boolean;
  emptyText?: string;
  /** the league timezone, for the date of a play older than a week */
  tz?: string;
}) {
  // plays that arrived live (newest first), each with its event's server time; the list is the props plus those of
  // them the props can't hold yet (mergeArrivedPlays), so fresh props never drop a play the page already showed
  const [arrived, setArrived] = useState<ArrivedPlay[]>([]);
  const plays = useMemo(() => mergeArrivedPlays(initial, arrived, asOf, limit), [initial, arrived, asOf, limit]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [, setNow] = useState(0);
  const [all, setAll] = useState(false);
  // keep "x minutes ago" labels current
  useEffect(() => {
    const t = setInterval(() => setNow((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  useLiveEvents([live ? `league:${leagueId}` : null], (e) => {
    if (e.type === "scoring.play") {
      const p = e.data as ScoringPlayEvent;
      if (teamIds && (!p.fantasyTeamId || !teamIds.includes(p.fantasyTeamId))) return;
      const team = p.fantasyTeamId ? teams[p.fantasyTeamId] : undefined;
      const play: BigPlay = {
        id: p.id,
        playerId: p.playerId,
        playerName: p.playerName,
        position: p.position,
        nflTeam: p.nflTeam,
        statKey: p.statKey,
        points: p.points,
        description: p.description,
        fantasyTeam: p.fantasyTeamId && team ? { id: p.fantasyTeamId, ...team } : null,
        at: p.at,
      };
      const at = Date.parse(e.at) || Date.now();
      setArrived((cur) => (cur.some((x) => x.play.id === play.id) ? cur : [{ play, at }, ...cur].slice(0, limit)));
      setFresh((f) => new Set(f).add(play.id));
    }
  });

  if (!plays.length)
    return (
      <p className="flex items-center gap-2 px-4 pb-4 text-footnote text-muted">
        <Zap size={15} className="shrink-0" aria-hidden />
        {emptyText}
      </p>
    );

  const list = plays.slice(0, limit);
  const hidden = Math.max(0, list.length - show);
  return (
    <>
      <ul className="divide-y divide-line border-t border-line" aria-live="polite">
        {(all ? list : list.slice(0, show)).map((p) => {
          const td = TOUCHDOWN_KEYS.includes(p.statKey);
          return (
            <li key={p.id} className={cn(fresh.has(p.id) && "animate-flash")}>
              <Link
                href={`/players/${p.playerId}`}
                // no prefetch: the rows change all game, and every refresh re-prefetched each visible row's page
                prefetch={false}
                className="flex min-h-[52px] items-start gap-3 px-4 py-2.5 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
              >
                <PlayerHeadshot player={{ id: p.playerId, fullName: p.playerName, position: p.position }} size={32} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-start gap-1.5">
                    {td && (
                      <Badge tone="brand" className="mt-px shrink-0">
                        TD
                      </Badge>
                    )}
                    <span className="line-clamp-2 text-footnote font-semibold leading-snug text-ink" title={p.description}>
                      {p.description}
                    </span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-footnote text-muted">
                    {p.fantasyTeam && (
                      <span className="inline-flex items-center gap-1 font-semibold text-ink">
                        <span className="h-3 w-1 rounded-sm ring-1 ring-inset ring-line" style={{ background: p.fantasyTeam.primaryColor }} aria-hidden />
                        {p.fantasyTeam.abbrev}
                      </span>
                    )}
                    <span>
                      {p.position}
                      {p.nflTeam ? ` · ${p.nflTeam}` : ""}
                    </span>
                    <span aria-hidden>·</span>
                    <time dateTime={p.at} suppressHydrationWarning>
                      {timeAgo(p.at, tz)}
                    </time>
                  </span>
                </span>
                <PointsDelta points={p.points} className="mt-0.5 shrink-0 text-callout" />
              </Link>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="flex min-h-12 w-full items-center justify-center gap-1 border-t border-line text-callout font-semibold text-accent transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
        >
          {all ? "Show Less" : `Show ${hidden} More`}
          <ChevronDown size={15} className={cn("transition-transform duration-200", all && "rotate-180")} aria-hidden />
        </button>
      )}
    </>
  );
}
