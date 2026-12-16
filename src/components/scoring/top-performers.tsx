"use client";
// The Matchup page's Top Performers toggle (prototype topPerformers): the five best players across both starting
// lineups — by points once games start, by projection before kickoff ("Top Projections"). Each 64px row: the cut-out
// photo, the name, position badge + NFL team · fantasy team (+ YOU; the team code on small phones and in the xl rail),
// then label-over-value columns (Pts and Proj; Proj only before kickoff). A row opens the player's card.
import { TeamName } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill, RosterStat, YouTag, fmtPoints } from "@/components/ui/fantasy";
import { topPlayers } from "@/lib/live/format";
import type { PlayerCell } from "@/lib/live/types";
import { cn } from "@/lib/utils";

export interface TopPerformerCell extends PlayerCell {
  /** the fantasy team he starts for */
  team: { id: string; name: string; abbrev: string };
}

export function TopPerformers({
  cells,
  byProjection,
  myTeamId,
  points,
  onOpen,
  className,
}: {
  cells: TopPerformerCell[];
  /** before kickoff: rank by projection and show only Proj */
  byProjection: boolean;
  myTeamId: string | null;
  /** live points by player id (between server refreshes) */
  points?: Record<string, number>;
  onOpen: (playerId: string) => void;
  className?: string;
}) {
  const withLive = cells.map((c) => (c.player && points?.[c.player.id] != null ? { ...c, points: points[c.player.id]! } : c));
  const top = topPlayers(withLive, byProjection);
  if (!top.length) return <p className={cn("py-3 text-callout text-muted", className)}>No starters set yet.</p>;
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {top.map((c) => {
        const p = c.player!;
        const mine = !!myTeamId && c.team.id === myTeamId;
        return (
          <li key={`${c.team.id}-${p.id}`}>
            <button
              type="button"
              onClick={() => onOpen(p.id)}
              aria-label={`${p.name}, ${c.team.name}${byProjection ? "" : `, ${fmtPoints(c.points)} points`}, projected ${c.projected.toFixed(1)}. Open player card`}
              className="flex min-h-16 w-full items-center gap-3 py-2 text-left transition-colors duration-press active:bg-pressed active:duration-0"
            >
              <HeadshotBadge player={{ id: p.id, fullName: p.name, position: p.position, espnId: p.espnId ?? null }} nflTeam={p.nflTeam} variant="cutout" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-headline text-ink">{p.name}</span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1 text-footnote text-muted">
                  <PosPill pos={p.position} />
                  {p.position !== "DEF" && <span className="shrink-0">{p.nflTeam ?? "FA"}</span>}
                  <InjuryLetter status={p.injuryStatus} />
                  <span className="shrink-0">·</span>
                  {/* the full label from 390px; the team code on small phones and in the Matchup page's 360px rail
                      (xl), where "Marcus - Helmet to Helmet" was cut beside the two columns (FF-05) */}
                  <TeamName team={c.team} className="max-[389px]:hidden xl:hidden" />
                  <span className="shrink-0 min-[390px]:max-xl:hidden">{c.team.abbrev}</span>
                  {mine && <YouTag className="ml-0.5" />}
                </span>
              </span>
              {!byProjection && <RosterStat label="Pts" value={fmtPoints(c.points)} />}
              <RosterStat label="Proj" value={c.projected.toFixed(1)} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
