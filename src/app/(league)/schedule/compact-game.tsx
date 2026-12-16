// One game of the season schedule on one line (Schedule › All Games): away (disc + first name) · the score (Saira, the
// loser muted; "vs" before kickoff) · home. A playoff game's round sits above it; my team carries the YOU tag. A tap
// opens the box score. Shared by the server page (every week) and the live client list of the current week
// (`LiveWeekGames`), so it is neither a server nor a client module: names arrive as precomputed strings.
import Link from "next/link";
import { TeamLogo, YouTag } from "@/components/ui/core";
import { fmtScore } from "@/lib/live/format";
import type { ScheduleGame, ScheduleSide } from "@/lib/live/schedule";
import { cn } from "@/lib/utils";

/** A team's names by id: `short` = the manager's first name (or the abbreviation), `full` = "Avery - Gridiron Gang". */
export type GameNames = Record<string, { short: string; full: string }>;

export function CompactGame({ g, myId, decimals, names }: { g: ScheduleGame; myId: string | null; decimals: number; names: GameNames }) {
  const a = g.away;
  const h = g.home;
  const final = g.status === "FINAL";
  const started = final || g.status === "LIVE";
  const winner = final ? (g.winnerTeamId ?? (a && h ? (a.score > h.score ? a.team.id : h.score > a.score ? h.team.id : null) : null)) : null;
  const f = (n: number) => fmtScore(n, decimals);
  const lost = (s: ScheduleSide) => !!winner && winner !== s.team.id;
  const short = (s: ScheduleSide) => names[s.team.id]?.short ?? s.team.abbrev;
  const full = (s: ScheduleSide) => names[s.team.id]?.full ?? s.team.name;
  const state = final ? "final" : g.status === "LIVE" ? "live" : "upcoming";
  const aria = [`Week ${g.week}`, g.label, a ? `${full(a)}${started ? ` ${f(a.score)}` : ""}` : "bye", h ? `${full(h)}${started ? ` ${f(h.score)}` : ""}` : "bye", state]
    .filter(Boolean)
    .join(", ");
  const side = (s: ScheduleSide | null, end: boolean) => {
    if (!s) return <span className={cn("min-w-0 truncate text-callout text-muted", end && "text-right")}>Bye</span>;
    const name = <span className={cn("min-w-0 truncate text-callout", lost(s) ? "text-muted" : "text-ink", winner === s.team.id && "font-semibold")}>{short(s)}</span>;
    const you = s.team.id === myId ? <YouTag className="ml-0" /> : null;
    const logo = <TeamLogo team={s.team} size={24} />;
    return (
      <span className={cn("flex min-w-0 items-center gap-2", end && "justify-end")} title={full(s)}>
        {end ? (
          <>
            {name}
            {you}
            {logo}
          </>
        ) : (
          <>
            {logo}
            {name}
            {you}
          </>
        )}
      </span>
    );
  };
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={`/scoring/${g.id}`}
        aria-label={`${aria} — box score`}
        className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 py-1.5 transition-colors duration-press active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken/60"
      >
        {g.label && <span className="t-label col-span-3 truncate text-muted">{g.label}</span>}
        {side(a, false)}
        <span className="whitespace-nowrap text-center font-score text-score-tile">
          {started && a && h ? (
            <>
              <span className={lost(a) ? "text-muted" : "text-ink"}>{f(a.score)}</span>
              <span className="text-muted">–</span>
              <span className={lost(h) ? "text-muted" : "text-ink"}>{f(h.score)}</span>
            </>
          ) : (
            <span className="font-voice text-label uppercase text-muted">vs</span>
          )}
        </span>
        {side(h, true)}
      </Link>
    </li>
  );
}
