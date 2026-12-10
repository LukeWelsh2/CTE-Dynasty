"use client";
// The league's score ticker: every matchup this week as v4 score tiles (148×88, mine first and ringed), live through
// score.update. A tile opens /scoring/<id>; the Week tile opens the scoreboard and the last tile the schedule.
// On every desktop page (md+); phones see the same games in the League hub's This Week strip (Stage 3). The tiles live
// in @/components/league/score-strip and the live state in useLiveMatchups, both shared with the hub.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { ScoreStrip, ScoreTile, favouritePct, gameLeg } from "@/components/league/score-strip";

export interface TickerTeam {
  id: string;
  abbrev: string;
  name: string;
  primaryColor: string;
  score: number;
  projected: number;
  record?: string;
}

export interface TickerMatchup {
  id: string;
  week: number;
  status: string;
  /**
   * the stored row's (and live events') win probability — for a week of an undecided multi-week playoff game the
   * chance to win the whole game (refreshWeekMatchups stores the game odds on every week's row)
   */
  homeWinProb: number;
  /** round label; a week of a multi-week playoff game ends "(Wk 2 of 3)" */
  label?: string | null;
  home: TickerTeam | null;
  away: TickerTeam | null;
}

/** Which week of a multi-week playoff game a row is, from its round label ("Championship (Wk 2 of 3)"). */
export function tickerGameLeg(label: string | null | undefined): { round: string; leg: number; legs: number } | null {
  return gameLeg(label);
}

/**
 * A ticker card's header: its state ("● Live" / "Final" / the round / "Upcoming", plus "Wk 2/3" for a week of a
 * multi-week playoff game) and the favorite's odds. A week of an undecided multi-week game carries the whole game's
 * odds (refreshWeekMatchups), so they stay up after that week goes final; a decided game (1 / 0) or a single final
 * week shows none.
 */
export function tickerHeader(m: Pick<TickerMatchup, "status" | "homeWinProb" | "label" | "home" | "away">): {
  state: string;
  leg: string | null;
  odds: { pct: string; abbrev: string; title: string } | null;
} {
  const live = m.status === "LIVE";
  const final = m.status === "FINAL";
  const leg = tickerGameLeg(m.label);
  const gameOpen = !!leg && m.homeWinProb > 0 && m.homeWinProb < 1;
  const state = live ? "● Live" : final ? "Final" : leg ? leg.round : m.label ?? "Upcoming";
  // the favorite's chance, worded like the home / scoring views (an undecided game never reads 100%)
  const odds =
    m.home && m.away && (!final || gameOpen)
      ? {
          pct: favouritePct(m.homeWinProb),
          abbrev: m.homeWinProb >= 0.5 ? m.home.abbrev : m.away.abbrev,
          title: leg ? `Chance to win the ${leg.legs}-week game` : "Win probability",
        }
      : null;
  return { state, leg: leg ? `Wk ${leg.leg}/${leg.legs}` : null, odds };
}

/**
 * scores.refresh events that already refetched the page. The ticker (mounted on every page, hidden on phones) and the
 * League hub's This Week strip both listen, and the realtime client hands every listener the same event object, so the
 * first owner refreshes and the second skips: one router.refresh() per event.
 */
const refreshedEvents = new WeakSet<object>();

/**
 * This week's matchups kept live: score.update patches a game (and marks it to replay the score flash), scores.refresh
 * refetches the page (once per event, however many strips listen), and fresh server props (router.refresh) replace the
 * local copy. Shared by the ticker and the League hub's This Week strip.
 */
export function useLiveMatchups(leagueId: string, week: number, initial: TickerMatchup[]) {
  const [matchups, setMatchups] = useState(initial);
  // re-sync with fresh server props after router.refresh() (scores and records)
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setMatchups(initial);
  }
  const [flash, setFlash] = useState<Record<string, number>>({});
  const router = useRouter();

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update") {
      const u = e.data as ScoreUpdateEvent;
      if (u.week !== week) return;
      setMatchups((ms) =>
        ms.map((m) =>
          m.id === u.matchupId
            ? {
                ...m,
                status: u.status,
                homeWinProb: u.homeWinProb,
                home: m.home ? { ...m.home, score: u.homeScore, projected: u.homeProjected } : null,
                away: m.away ? { ...m.away, score: u.awayScore, projected: u.awayProjected } : null,
              }
            : m,
        ),
      );
      setFlash((f) => ({ ...f, [u.matchupId]: Date.now() }));
    } else if (e.type === "scores.refresh") {
      if (refreshedEvents.has(e)) return;
      refreshedEvents.add(e);
      router.refresh();
    }
  });
  return { matchups, flash };
}

/** Mine first (the viewer's game leads the strip), the rest in their stored order. */
export function mineFirst(matchups: TickerMatchup[], myTeamId: string | null | undefined): TickerMatchup[] {
  const mine = (m: TickerMatchup) => (myTeamId && (m.home?.id === myTeamId || m.away?.id === myTeamId) ? 0 : 1);
  return [...matchups].sort((a, b) => mine(a) - mine(b));
}

/** A ticker game as score-tile props. */
export function tileSide(t: TickerTeam | null, myTeamId: string | null | undefined) {
  return t ? { team: { id: t.id, name: t.name, abbrev: t.abbrev, primaryColor: t.primaryColor, record: t.record }, score: t.score, projected: t.projected, mine: !!myTeamId && t.id === myTeamId } : null;
}

export function ScoreTicker({ leagueId, week, matchups: initial, myTeamId }: { leagueId: string; week: number; matchups: TickerMatchup[]; myTeamId?: string | null }) {
  const { matchups, flash } = useLiveMatchups(leagueId, week, initial);
  const sorted = mineFirst(matchups, myTeamId);
  const side = (t: TickerTeam | null) => tileSide(t, myTeamId);

  return (
    <section aria-label={`Week ${week} scores`} className="bg-surface md:border-b md:border-line md:bg-chrome">
      <div className="mx-auto max-w-[1400px] py-2 md:py-2.5 lg:px-2">
        <ScoreStrip label={`Week ${week} matchups`}>
          <Link
            href="/scoring"
            aria-label={`Week ${week} scoreboard`}
            className="flex h-[88px] w-14 flex-none snap-start flex-col items-center justify-center rounded-bcard bg-sunken text-center transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
          >
            <span className="font-label text-label uppercase text-muted">Week</span>
            <span className="font-score text-score text-ink">{week}</span>
          </Link>
          {sorted.length === 0 && <div className="flex h-[88px] flex-none items-center px-1 text-footnote text-muted">No matchups scheduled this week.</div>}
          {sorted.map((m) => (
            <ScoreTile
              // remount on a score change to replay the flash
              key={`${m.id}-${flash[m.id] ?? 0}`}
              href={`/scoring/${m.id}`}
              status={m.status}
              homeWinProb={m.homeWinProb}
              label={m.label}
              home={side(m.home)}
              away={side(m.away)}
              flash={!!flash[m.id]}
            />
          ))}
          <Link
            href="/schedule"
            className="flex h-[88px] w-[88px] flex-none snap-start flex-col items-center justify-center gap-1.5 rounded-bcard bg-sunken text-tile text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
          >
            <CalendarDays size={22} strokeWidth={2} aria-hidden />
            Schedule
          </Link>
        </ScoreStrip>
      </div>
    </section>
  );
}
