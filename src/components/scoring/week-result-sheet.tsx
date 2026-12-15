"use client";
// The Matchup page's week sheet (I-009, COV-14; prototype weekResultSheet, REF/36): the banner's week label opens it,
// in any state. "Week N" over the round and the week's state, the week chips (each week goes to the same pairing that
// week, else my game, else that week's scoreboard — loadWeekNeighbors), one bordered card with this game — from my
// team's side when it is mine ("vs Team B · Week 9 · FINAL · L 98.20–121.45"), else the winner and loser; before
// kickoff the projections — the "won by" line once final, then the week's other games, each a link to its matchup, and
// All Scores / OK. Esc closes it and focus goes back to the label (Modal).
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Modal } from "@/components/ui/client";
import { TeamLogo, TeamName, buttonClass, chipClass, type TeamLike } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { fmtScore } from "@/lib/live/format";
import { cn, scoreline } from "@/lib/utils";

export interface WeekResultSide {
  team: TeamLike & { id: string; name: string; abbrev: string };
  score: number;
  /** the projection (shown before kickoff) */
  projected?: number;
}

export interface WeekResultOther {
  id: string;
  status: string;
  home: { id: string; abbrev: string; score: number; projected?: number } | null;
  away: { id: string; abbrev: string; score: number; projected?: number } | null;
}

/** One chip of the sheet's week row. */
export interface WeekSheetWeek {
  week: number;
  href: string;
  /** a playoff week's round: a trophy on the chip, the round in its title */
  round?: string | null;
}

export function MatchupWeekSheet({
  open,
  onClose,
  week,
  label,
  status,
  stateText,
  left,
  right,
  winnerId,
  myTeamId,
  others,
  currentId,
  decimals = 2,
  allScoresHref,
  weeks = [],
  currentWeek = null,
}: {
  open: boolean;
  onClose: () => void;
  week: number;
  /** the round ("Semifinals") */
  label?: string | null;
  /** the matchup's status (UPCOMING · LIVE · FINAL) */
  status: string;
  /** the week's state from the NFL games (weekState: "Starts Thu 8:15 PM" · "Live" · "Next Sun 1:00 PM" · "Final") */
  stateText: string;
  /** both sides (null: a bye week shows the chips and the other games only) */
  left: WeekResultSide | null;
  right: WeekResultSide | null;
  /** the decided winner (a tie → null) */
  winnerId: string | null;
  myTeamId: string | null;
  others: WeekResultOther[];
  currentId: string;
  decimals?: number;
  allScoresHref: string;
  weeks?: WeekSheetWeek[];
  /** the league's current week: a dot on its chip */
  currentWeek?: number | null;
}) {
  const chosen = useRef<HTMLAnchorElement | null>(null);
  const chipRow = useRef<HTMLElement | null>(null);
  // centre the chosen week in the chip row (clamped), on the row itself: scrollIntoView would also scroll the sheet
  useEffect(() => {
    if (!open) return;
    const center = () => {
      const el = chipRow.current;
      const a = chosen.current;
      if (!el || !a) return;
      const target = a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2;
      el.scrollLeft = Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth));
    };
    const raf = requestAnimationFrame(center);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const final = status === "FINAL";
  const upcoming = status !== "FINAL" && status !== "LIVE";
  const f = (n: number) => fmtScore(n, decimals);
  const both = !!left && !!right;
  const mine = both ? (myTeamId === left.team.id ? left : myTeamId === right.team.id ? right : null) : null;
  const opp = mine ? (mine === left ? right : left) : null;
  const winner = both ? (winnerId === left.team.id ? left : winnerId === right.team.id ? right : null) : null;
  const loser = winner ? (winner === left ? right : left) : null;
  // the card's lead side: my opponent (as in "vs Team B"), else the winner
  const shown = opp ?? winner ?? left;
  const other = shown === left ? right : left;
  const result = mine && winnerId ? (winnerId === mine.team.id ? "W" : "L") : mine && final ? "T" : null;
  const val = (s: WeekResultSide) => (upcoming ? (s.projected ?? 0).toFixed(1) : f(s.score));
  const [hi, lo] = !both ? [null, null] : mine ? [mine, opp!] : winner ? [winner, loser!] : [left, right];
  const rest = others.filter((o) => o.id !== currentId);
  const otherVal = (s: { score: number; projected?: number }) => (upcoming ? (s.projected ?? 0).toFixed(1) : f(s.score));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Week ${week}`}
      subtitle={[label, stateText].filter(Boolean).join(" · ")}
      footer={
        <>
          <Link href={allScoresHref} className={buttonClass("secondary")} onClick={onClose}>
            All Scores
          </Link>
          <button type="button" onClick={onClose} className={buttonClass("primary")}>
            OK
          </button>
        </>
      }
    >
      {weeks.length > 1 && (
        <nav ref={chipRow} aria-label="Choose a week" className="relative -mx-4 mb-4 scroll-px-4 overflow-x-auto px-4 py-1.5 [scrollbar-width:none]">
          <ul className="flex w-max gap-2">
            {weeks.map((w) => {
              const on = w.week === week;
              return (
                <li key={w.week}>
                  <Link
                    ref={on ? chosen : undefined}
                    href={w.href}
                    onClick={onClose}
                    aria-current={on ? "page" : undefined}
                    title={w.round ?? undefined}
                    className={chipClass(on, "md", "min-w-11 tabular-nums")}
                  >
                    <span className="sr-only">Week </span>
                    {w.week}
                    {w.round && (
                      <>
                        <Icon name="trophy" size={12} className={on ? "text-white" : "text-muted"} />
                        <span className="sr-only">, {w.round}</span>
                      </>
                    )}
                    {w.week === currentWeek && (
                      <>
                        {!on && <span aria-hidden className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand-600 dark:bg-brand-400" />}
                        <span className="sr-only"> (current week)</span>
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {both && shown && other && hi && lo && (
        <div className="rounded-card p-4 ring-1 ring-inset ring-line">
          <div className="flex items-center gap-3">
            <TeamLogo team={shown.team} size={40} round />
            <div className="min-w-0 flex-1">
              {/* one line each: the words stay whole, the team names ("Avery - Gridiron G…") give way */}
              <div className="flex min-w-0 items-baseline text-headline text-ink">
                {mine ? (
                  <>
                    <span className="shrink-0 whitespace-pre">vs </span>
                    <TeamName team={shown.team} />
                  </>
                ) : winner ? (
                  <>
                    <TeamName team={shown.team} />
                    <span className="shrink-0 whitespace-pre"> won</span>
                  </>
                ) : (
                  <>
                    <TeamName team={left.team} />
                    <span className="shrink-0 whitespace-pre"> vs </span>
                    <TeamName team={right.team} />
                  </>
                )}
              </div>
              {mine || !winner ? (
                <div className="truncate text-footnote text-muted">Week {week}</div>
              ) : (
                <div className="flex min-w-0 items-baseline text-footnote text-muted">
                  <span className="shrink-0 whitespace-pre">over </span>
                  <TeamName team={other.team} className="font-medium" />
                </div>
              )}
            </div>
            <div className="shrink-0 text-right">
              <div className="t-label text-muted">{final ? "Final" : upcoming ? "Proj" : "So Far"}</div>
              {/* the result in the score face (REF/36), the W / L letter tinted */}
              <div className="whitespace-nowrap font-score text-score-row text-ink">
                {result && <span className={cn("mr-1", result === "W" ? "text-win" : result === "L" ? "text-loss" : "text-muted")}>{result}</span>}
                {scoreline(val(hi), val(lo))}
              </div>
            </div>
          </div>
        </div>
      )}
      {both && final && (
        <p className="mt-3 text-callout text-muted">
          {winner ? (
            <>
              <TeamName team={winner.team} wrap className="font-bold text-ink" /> won by {f(Math.abs(left.score - right.score))}.
            </>
          ) : (
            <>Tied at {f(left.score)}.</>
          )}
        </p>
      )}
      {rest.length > 0 && (
        <div className="mt-4">
          <h3 className="t-label text-muted">Other Games</h3>
          <ul className="mt-1 divide-y divide-line">
            {rest.map((o) => {
              const hw = o.status === "FINAL" && o.home && o.away && o.home.score > o.away.score;
              const aw = o.status === "FINAL" && o.home && o.away && o.away.score > o.home.score;
              const me = (id?: string) => !!myTeamId && id === myTeamId;
              return (
                <li key={o.id}>
                  <Link href={`/scoring/${o.id}`} onClick={onClose} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-callout transition-colors duration-press active:bg-pressed">
                    <span className={cn("min-w-0 truncate", aw ? "font-bold text-ink" : "text-muted")}>
                      {o.away?.abbrev ?? "Bye"}
                      {me(o.away?.id) && <YouTag />}
                    </span>
                    <span className={cn("whitespace-nowrap font-score text-score-row", upcoming ? "text-muted" : "text-ink")}>
                      {upcoming && <span className="sr-only">Projected </span>}
                      {/* a score pair takes the en dash closed up, like the card above; a missing side spaces it */}
                      {o.away && o.home ? scoreline(otherVal(o.away), otherVal(o.home)) : `${o.away ? otherVal(o.away) : "—"} – ${o.home ? otherVal(o.home) : "—"}`}
                    </span>
                    <span className={cn("min-w-0 truncate text-right", hw ? "font-bold text-ink" : "text-muted")}>
                      {me(o.home?.id) && <YouTag className="ml-0 mr-1.5" />}
                      {o.home?.abbrev ?? "Bye"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Modal>
  );
}
