"use client";
// The League hub's This Week (REF/50; proto thisWeek): the blue week banner ("Week 12 · Starts Wed 8:00 PM", a live
// dot + "Live" during games) whose › opens every game of the week (/schedule?view=all), over the score strip — every
// matchup as a v4 score tile, mine first and ringed, live through score.update (useLiveMatchups, shared with the
// desktop ticker). `children` sits under the strip (the lineup alert line). On phones this replaces the ticker; from md
// the shell's ticker already shows the same games, so the strip hides there and the banner stands alone.
import Link from "next/link";
import { LiveDot } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ScoreStrip, ScoreTile } from "@/components/league/score-strip";
import { mineFirst, tileSide, useLiveMatchups, type TickerMatchup } from "@/components/layout/score-ticker";
import { cn } from "@/lib/utils";

export function HubWeek({
  leagueId,
  week,
  label,
  state,
  live,
  matchups: initial,
  myTeamId,
  children,
  className,
}: {
  leagueId: string;
  week: number;
  /** "Week 12" or the playoff round */
  label: string;
  /** "Starts Wed 8:00 PM" · "Live" · "Next Sun 1:00 PM" · "Final" */
  state: string;
  live: boolean;
  matchups: TickerMatchup[];
  myTeamId: string | null;
  children?: React.ReactNode;
  className?: string;
}) {
  const { matchups, flash } = useLiveMatchups(leagueId, week, initial);
  const games = mineFirst(matchups, myTeamId);
  const allGames = `/schedule?view=all&week=${week}`;
  return (
    <section aria-label={`${label} scores`} className={className}>
      <div className={cn("relative flex h-6 items-center justify-center rounded-t-banner bg-brand-600 px-11 text-sbar text-white", games.length > 0 && "md:rounded-b-banner")}>
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="shrink-0">{label}</span>
          {state && (
            <>
              <span aria-hidden>·</span>
              {live && <LiveDot className="shrink-0 bg-white" />}
              <span className="truncate">{state}</span>
            </>
          )}
        </span>
        <Link
          href={allGames}
          aria-label={`All games, Week ${week}`}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-white after:absolute after:inset-x-0 after:-inset-y-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          <Icon name="chevronRight" size={14} strokeWidth={2.25} />
        </Link>
      </div>
      {games.length ? (
        <ScoreStrip label={`Week ${week} scores`} className="-mx-4 pb-1 pt-2 md:hidden">
          {games.map((m) => (
            <ScoreTile
              // remount on a score change to replay the flash
              key={`${m.id}-${flash[m.id] ?? 0}`}
              href={`/scoring/${m.id}`}
              status={m.status}
              homeWinProb={m.homeWinProb}
              label={m.label}
              home={tileSide(m.home, myTeamId)}
              away={tileSide(m.away, myTeamId)}
              flash={!!flash[m.id]}
            />
          ))}
        </ScoreStrip>
      ) : (
        <p className={cn("rounded-b-bcard bg-sunken px-4 py-3 text-footnote text-muted")}>No matchups scheduled this week.</p>
      )}
      {children}
    </section>
  );
}
