"use client";
// The League hub's This Week (REF/50; proto thisWeek): the blue week banner (the kit's status-only WeekBanner: "Week 12
// · Starts Wed 8:00 PM", a live dot + "Live" during games) whose › opens the week's scores (/scoring, I-052), over the
// score strip — every matchup as a v4 score tile, mine first and ringed, live through score.update (useLiveMatchups,
// shared with the shell's ticker). `children` sits under the strip (the lineup pointer). The shell hides its ticker on
// /league (TICKER_HIDDEN), so this module shows the week at every width (I-027, I-095).
import Link from "next/link";
import { LiveDot } from "@/components/ui/core";
import { WeekBanner } from "@/components/ui/fantasy";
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
  asOf,
  myTeamId,
  children,
  className,
}: {
  leagueId: string;
  week: number;
  /** "Week 12" (the playoff round is the page kicker's) */
  label: string;
  /** "Starts Wed 8:00 PM" · "Live" · "Next Sun 1:00 PM" · "Final"; "Bracket Not Set" (a playoff week without games) */
  state: string;
  live: boolean;
  matchups: TickerMatchup[];
  /** when the hub read the matchups (ms, before its reads): live scores published since stay (useLiveMatchups) */
  asOf?: number;
  myTeamId: string | null;
  children?: React.ReactNode;
  className?: string;
}) {
  const { matchups, flash } = useLiveMatchups(leagueId, week, initial, asOf);
  const games = mineFirst(matchups, myTeamId);
  // "Starts Thu 8:15 PM" / "Next Sun 1:00 PM": the kickoff is the point, so it never ellipsizes (FF-02: at 360 the
  // banner cut "Quarterfinals · Starts Thu 8:15 PM" to "… 8:15 …"); under 375px the lead word gives way instead
  const lead = /^(Starts|Next)\s+(.+)$/.exec(state);
  return (
    <section aria-label={`${label} scores`} className={className}>
      <WeekBanner className="relative">
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="shrink-0">{label}</span>
          {state && (
            <>
              <span aria-hidden>·</span>
              {live && <LiveDot className="shrink-0 bg-white" />}
              {lead ? (
                <>
                  <span className="min-w-0 truncate max-[374px]:hidden">{lead[1]}</span>
                  <span className="shrink-0 whitespace-nowrap">{lead[2]}</span>
                </>
              ) : (
                <span className="truncate">{state}</span>
              )}
            </>
          )}
        </span>
        <Link
          href="/scoring"
          aria-label={`Scores, Week ${week}`}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-white after:absolute after:inset-x-0 after:-inset-y-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          <Icon name="chevronRight" size={14} strokeWidth={2.25} />
        </Link>
      </WeekBanner>
      {games.length ? (
        <ScoreStrip label={`Week ${week} scores`} className="-mx-4 pb-1 pt-2 md:mx-0 md:scroll-px-0 md:px-0">
          {games.map((m) => (
            <ScoreTile
              // one key per game: a score change replays the flash on the same tile (no remount)
              key={m.id}
              href={`/scoring/${m.id}`}
              status={m.status}
              homeWinProb={m.homeWinProb}
              label={m.label}
              home={tileSide(m.home, myTeamId)}
              away={tileSide(m.away, myTeamId)}
              flashAt={flash[m.id]}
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
