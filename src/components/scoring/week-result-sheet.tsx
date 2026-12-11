"use client";
// The Week Result sheet (prototype weekResultSheet, REF/36): opened from a past week's banner on the Matchup page.
// "Week N" over "Final" (or the round), one bordered card with this game's result — from my team's side when it is mine
// ("vs Team B · Week 9 · FINAL · L 98.20–121.45"), else the winner and loser — the "won by" line, then the week's
// other results, each a link to its matchup, and All Scores / OK.
import Link from "next/link";
import { Modal } from "@/components/ui/client";
import { TeamLogo, TeamName, buttonClass, type TeamLike } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { fmtScore } from "@/lib/live/format";
import { cn } from "@/lib/utils";

export interface WeekResultSide {
  team: TeamLike & { id: string; name: string; abbrev: string };
  score: number;
}

export interface WeekResultOther {
  id: string;
  status: string;
  home: { id: string; abbrev: string; score: number } | null;
  away: { id: string; abbrev: string; score: number } | null;
}

export function WeekResultSheet({
  open,
  onClose,
  week,
  label,
  status,
  left,
  right,
  winnerId,
  myTeamId,
  others,
  currentId,
  decimals = 2,
  allScoresHref,
}: {
  open: boolean;
  onClose: () => void;
  week: number;
  /** the round ("Semifinals") */
  label?: string | null;
  status: string;
  left: WeekResultSide;
  right: WeekResultSide;
  /** the decided winner (a tie → null) */
  winnerId: string | null;
  myTeamId: string | null;
  others: WeekResultOther[];
  currentId: string;
  decimals?: number;
  allScoresHref: string;
}) {
  const final = status === "FINAL";
  const f = (n: number) => fmtScore(n, decimals);
  const mine = myTeamId === left.team.id ? left : myTeamId === right.team.id ? right : null;
  const opp = mine ? (mine === left ? right : left) : null;
  const winner = winnerId === left.team.id ? left : winnerId === right.team.id ? right : null;
  const loser = winner ? (winner === left ? right : left) : null;
  // the card's lead side: my opponent (as in "vs Team B"), else the winner
  const shown = opp ?? winner ?? left;
  const other = shown === left ? right : left;
  const result = mine && winnerId ? (winnerId === mine.team.id ? "W" : "L") : mine && final ? "T" : null;
  const [hi, lo] = mine ? [mine.score, opp!.score] : winner ? [winner.score, loser!.score] : [left.score, right.score];
  const rest = others.filter((o) => o.id !== currentId);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Week ${week}`}
      subtitle={[label, final ? "Final" : status === "LIVE" ? "Live" : "Upcoming"].filter(Boolean).join(" · ")}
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
            <div className="font-label text-label uppercase text-muted">{final ? "Final" : "So Far"}</div>
            {/* the result in the score face (REF/36), the W / L letter tinted */}
            <div className="whitespace-nowrap font-score text-score-row text-ink">
              {result && <span className={cn("mr-1", result === "W" ? "text-win" : result === "L" ? "text-loss" : "text-muted")}>{result}</span>}
              {f(hi)}–{f(lo)}
            </div>
          </div>
        </div>
      </div>
      {final && (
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
          <h3 className="font-label text-label uppercase text-muted">Other Games</h3>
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
                    <span className="whitespace-nowrap font-score text-score-row text-ink">
                      {o.away ? f(o.away.score) : "—"} – {o.home ? f(o.home.score) : "—"}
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
