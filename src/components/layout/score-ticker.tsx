"use client";
// The league's score ticker (docs/DESIGN.md §3.3): this week's games as compact tiles in a 64px strip under the desktop
// nav (md+; the shell passes `hidden md:block`), live through score.update, mine first and ringed. A tile opens
// /scoring/<id>; the Week tile opens the scoreboard and the last tile the schedule.
// Where the page already shows this week's games the ticker hides (TICKER_HIDDEN in nav-config: the Scores page, the
// schedule's All Games view and the League hub, whose This Week module shows them at every width). On a matchup page
// it stays as the game switcher and marks the open game (the selected fill, aria-current).
// The hub's 148×88 tiles live in @/components/league/score-strip; the live state (useLiveMatchups) is shared with it.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { ScoreStrip, favouritePct, gameLeg, scoreTileState, type ScoreTileSide, type ScoreTileState } from "@/components/league/score-strip";
import { LiveDot } from "@/components/ui/core";
import { teamMonogramFill } from "@/lib/ui/team-color";
import { cn } from "@/lib/utils";
import { normalizePath, tickerHidden } from "./nav-config";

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

type TickerProps = {
  leagueId: string;
  week: number;
  matchups: TickerMatchup[];
  myTeamId?: string | null;
  /** the shell's `hidden md:block`: the ticker's own section carries it (no wrapper element in the shell row) */
  className?: string;
};

/** useSearchParams needs a Suspense boundary on a statically rendered route: until it resolves, the ticker reads the path only. */
export function ScoreTicker(props: TickerProps) {
  return (
    <Suspense fallback={<Ticker {...props} search="" />}>
      <TickerWithQuery {...props} />
    </Suspense>
  );
}

function TickerWithQuery(props: TickerProps) {
  const search = useSearchParams()?.toString() ?? "";
  return <Ticker {...props} search={search} />;
}

/** The open matchup page's game (/scoring/<id>), if any. */
function openGameId(path: string): string | null {
  const m = /^\/scoring\/([^/]+)$/.exec(normalizePath(path));
  return m && m[1] !== "my" && m[1] !== "nfl" ? m[1]! : null;
}

function Ticker({ leagueId, week, matchups: initial, myTeamId, className, search }: TickerProps & { search: string }) {
  const path = usePathname() ?? "/";
  const { matchups, flash } = useLiveMatchups(leagueId, week, initial);
  const current = openGameId(path);
  const currentRef = useRef<HTMLAnchorElement>(null);

  // a matchup page opened from elsewhere: scroll its tile into the strip's view (sideways only, never the page)
  useEffect(() => {
    const tile = currentRef.current;
    const strip = tile?.parentElement;
    if (!tile || !strip) return;
    const s = strip.getBoundingClientRect();
    const t = tile.getBoundingClientRect();
    if (t.left < s.left || t.right > s.right) strip.scrollLeft += t.left - s.left - 16;
  }, [current]);

  if (tickerHidden(path, search)) return null;
  const sorted = mineFirst(matchups, myTeamId);

  return (
    <section aria-label={`Week ${week} scores`} className={cn("h-16 border-b border-line bg-chrome", className)}>
      <div className="mx-auto h-full max-w-[1400px] lg:px-2">
        {/* the strip's own height (not padding) leaves room above and below the tiles for their 1px outer ring */}
        <ScoreStrip label={`Week ${week} matchups`} className="h-full items-center">
          <Link
            href="/scoring"
            aria-label={`Week ${week} scoreboard`}
            className="flex h-12 w-14 flex-none snap-start flex-col items-center justify-center rounded-bcard bg-sunken text-center transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
          >
            <span className="t-label text-muted">Week</span>
            <span className="font-score text-score text-ink">{week}</span>
          </Link>
          {sorted.length === 0 && <div className="flex h-12 flex-none items-center px-1 text-footnote text-muted">No matchups scheduled this week.</div>}
          {sorted.map((m) => (
            <TickerTile
              // remount on a score change to replay the flash
              key={`${m.id}-${flash[m.id] ?? 0}`}
              ref={m.id === current ? currentRef : undefined}
              m={m}
              myTeamId={myTeamId}
              current={m.id === current}
              flash={!!flash[m.id]}
            />
          ))}
          <Link
            href="/schedule"
            className="flex h-12 flex-none snap-start items-center gap-1.5 rounded-bcard bg-sunken px-3 t-tile text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
          >
            <CalendarDays size={18} strokeWidth={2} aria-hidden className="flex-none" />
            Schedule
          </Link>
        </ScoreStrip>
      </div>
    </section>
  );
}

const abbr = (s: ScoreTileSide) => (s.team.abbrev || s.team.name.slice(0, 4)).toUpperCase();
const pts = (n: number | undefined, upcoming: boolean) => (upcoming ? (n ?? 0).toFixed(1) : (n ?? 0).toFixed(2));

/**
 * One game in 48px: the two teams stacked (a team-colour tick, the code, the score in Saira 20/22; the trailer greys
 * once the game starts, both projections are grey before it), then the state in two short lines (Live / Final / the
 * round, and the favourite's chance or the margin). Records and full names are in its name and hover title.
 */
function TickerTile({
  m,
  myTeamId,
  current,
  flash,
  ref,
}: {
  m: TickerMatchup;
  myTeamId?: string | null;
  current: boolean;
  flash: boolean;
  ref?: React.Ref<HTMLAnchorElement>;
}) {
  const home = tileSide(m.home, myTeamId);
  const away = tileSide(m.away, myTeamId);
  const st = scoreTileState({ status: m.status, homeWinProb: m.homeWinProb, label: m.label, home, away });
  const upcoming = st.kind === "upcoming";
  const mine = !!(home?.mine || away?.mine);
  const hs = home?.score ?? 0;
  const as = away?.score ?? 0;
  const trailing = (side: "home" | "away") => !upcoming && !!home && !!away && Math.abs(hs - as) >= 0.005 && (side === "home" ? hs < as : as < hs);
  const value = (s: ScoreTileSide) => pts(upcoming ? s.projected : s.score, upcoming);
  const round = gameLeg(m.label)?.round ?? m.label ?? null;

  const sideSay = (s: ScoreTileSide | null) => (s ? `${s.team.name}${s.team.record ? ` (${s.team.record})` : ""} ${upcoming ? "projected " : ""}${value(s)}` : "Bye");
  const aria = `${mine ? "Your game: " : ""}${sideSay(away)}, ${sideSay(home)}, ${stateSay(st, round)}`;
  // the hover title adds what the compact tile leaves out: full names, records and the state in full
  const sideTitle = (s: ScoreTileSide | null) => (s ? `${s.team.name}${s.team.record ? ` ${s.team.record}` : ""}` : "Bye");
  const title = `${sideTitle(away)} · ${sideTitle(home)} · ${stateTitle(st, round)}`;

  return (
    <Link
      ref={ref}
      href={`/scoring/${m.id}`}
      aria-label={aria}
      aria-current={current ? "page" : undefined}
      title={title}
      className={cn(
        "flex h-12 flex-none snap-start items-center gap-2 rounded-bcard px-2 text-left transition-colors duration-press active:bg-pressed active:duration-0",
        current ? "bg-track" : "bg-panel [@media(hover:hover)]:hover:bg-sunken",
        mine ? "shadow-you" : "shadow-card",
        flash && "animate-flash",
      )}
    >
      <span className="flex w-24 flex-none flex-col">
        {[away, home].map((s, i) =>
          s ? (
            <span key={i} className="flex h-[22px] items-center gap-1.5">
              <i aria-hidden className="h-3.5 w-1 flex-none rounded-2xs" style={{ background: teamMonogramFill(s.team.primaryColor) }} />
              <span className={cn("min-w-0 truncate font-voice text-abbr", trailing(i === 0 ? "away" : "home") ? "text-muted" : "text-ink")}>{abbr(s)}</span>
              <b className={cn("numeral ml-auto flex-none font-score text-score-tile", upcoming || trailing(i === 0 ? "away" : "home") ? "text-muted" : "text-ink")}>{value(s)}</b>
            </span>
          ) : (
            <span key={i} className="flex h-[22px] items-center gap-1.5 font-voice text-abbr text-muted">
              <i aria-hidden className="h-3.5 w-1 flex-none rounded-2xs bg-meter" />
              Bye
            </span>
          ),
        )}
      </span>
      <span className="flex w-[4.25rem] flex-none flex-col justify-center gap-1 overflow-hidden whitespace-nowrap">
        <StateHead st={st} round={round} />
        <StateLine st={st} />
      </span>
    </Link>
  );
}

/** Line 1: Live (red, with the dot) / Final / the round or Upcoming; a week of a multi-week game names its leg. */
function StateHead({ st, round }: { st: ScoreTileState; round: string | null }) {
  if (st.kind === "live")
    return (
      <span className="flex items-center gap-1 t-label text-live">
        <LiveDot className="flex-none" />
        <span className="truncate">{st.leg ?? "Live"}</span>
      </span>
    );
  if (st.kind === "final") return <span className="truncate t-label text-ink">{st.leg ? `${st.leg} Final` : "Final"}</span>;
  return <span className="truncate t-label text-muted">{round ?? "Upcoming"}</span>;
}

/** Line 2: the favourite's chance (green) while the game is open, else the winner's margin, a tie or the leg. */
function StateLine({ st }: { st: ScoreTileState }) {
  const cls = "truncate text-footnote text-muted";
  if (st.odds)
    return (
      <span className={cls}>
        <b className="font-bold text-win">{st.odds.pct}</b> {st.odds.abbrev}
      </span>
    );
  if (st.result) return <span className={cls}>{`${st.result.abbrev} by ${st.result.margin.toFixed(2)}`}</span>;
  if (st.tie) return <span className={cls}>Tie</span>;
  if (st.kind === "upcoming" && st.leg) return <span className={cls}>{st.leg}</span>;
  return null;
}

/** The state for the tile's accessible name. */
function stateSay(st: ScoreTileState, round: string | null): string {
  if (st.kind === "final")
    return st.result
      ? `Final, ${st.result.name} won by ${st.result.margin.toFixed(2)}`
      : st.tie
        ? "Final, a tie"
        : `Final${st.leg ? `, ${st.leg}` : ""}${st.odds ? `, ${st.odds.name} ${st.odds.pct} to win the game` : ""}`;
  // "Live" / the round / "upcoming", the leg, then the favourite's chance (a game against a bye has none)
  const odds = st.odds ? `${st.odds.name} ${st.odds.pct} to win` : null;
  return [st.kind === "live" ? "Live" : (round ?? "upcoming"), st.leg, odds].filter(Boolean).join(", ");
}

/** The state as plain text (the hover title: the tile's two short lines in full). */
function stateTitle(st: ScoreTileState, round: string | null): string {
  const odds = st.odds ? `${st.odds.name} ${st.odds.pct} to win${st.leg ? " the game" : ""}` : null;
  const parts =
    st.kind === "live"
      ? ["Live", round, st.leg, odds]
      : st.kind === "final"
        ? ["Final", round, st.leg, st.result ? `${st.result.name} by ${st.result.margin.toFixed(2)}` : st.tie ? "Tie" : null, odds]
        : [round ?? "Upcoming", st.leg, odds];
  return parts.filter(Boolean).join(" · ");
}
