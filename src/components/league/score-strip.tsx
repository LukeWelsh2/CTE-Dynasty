// Score strip (design system v4 §7 "Score strip"): a horizontal scroller of 148×88 score tiles, one per fantasy game.
// Each tile has two team lines (a team-colour tick, the abbreviation in the voice caps 16/20, the score in Saira at the
// tile size 20/22, so the 22px lines keep the 88px box), then a state line: the
// favourite's chance to win (green) before and during the game, "Final · ABC by 9.70" after it. Your game is ringed
// in the accent and goes first. A tap opens the matchup.
//
// Server-safe (no hooks), so the app shell's ticker (a client island with live score.update) and the League hub
// (a server page, Stage 3) render the same tiles. A score change replays the flash on the same tile (`flashAt`, the
// client <Flash>), so the tile keeps one key: no remount, its link prefetched once.
import type { ReactNode } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { LiveDot, type TeamLike } from "@/components/ui/core";
import { Flash } from "@/components/ui/flash";
import { teamMonogramFill } from "@/lib/ui/team-color";

export type ScoreTileStatus = "UPCOMING" | "LIVE" | "FINAL";

export interface ScoreTileTeam extends TeamLike {
  id?: string;
  /** "8-3"; shown from sm (a phone tile has no room), always in the tile's accessible name */
  record?: string | null;
}

export interface ScoreTileSide {
  team: ScoreTileTeam;
  score?: number;
  projected?: number;
  /** the viewer's team: the tile gets the accent ring */
  mine?: boolean;
}

export interface ScoreTileProps {
  href: string;
  /** the stored matchup status (anything but LIVE / FINAL reads as upcoming) */
  status: ScoreTileStatus | (string & {});
  /** a pre-formatted kickoff / lock line for an upcoming game with no odds yet ("Sun 1:00 PM"), league time zone */
  kickoff?: string;
  home: ScoreTileSide | null;
  away: ScoreTileSide | null;
  /** the home side's chance to win, 0–1 (for a week of a multi-week playoff game: the chance to win the whole game) */
  homeWinProb?: number;
  /** the round label; a week of a multi-week playoff game ends "(Wk 2 of 3)" */
  label?: string | null;
  /** replaces the computed state line */
  footer?: ReactNode;
  /** the last score change (Date.now()): the tile replays its flash when this changes */
  flashAt?: number;
  className?: string;
}

/** Which week of a multi-week playoff game a row is, from its round label ("Championship (Wk 2 of 3)"). */
export function gameLeg(label: string | null | undefined): { round: string; leg: number; legs: number } | null {
  const m = label?.match(/^(.*) \(Wk (\d+) of (\d+)\)$/);
  return m ? { round: m[1]!, leg: Number(m[2]), legs: Number(m[3]) } : null;
}

/** A favourite's chance as text: an undecided game never reads 100%. */
export function favouritePct(p: number): string {
  const fav = Math.max(p, 1 - p);
  return fav >= 1 ? "100%" : fav > 0.995 ? ">99%" : `${Math.round(fav * 100)}%`;
}

export type ScoreTileState = {
  kind: "live" | "final" | "upcoming";
  /** "Wk 2/3" for a week of a multi-week playoff game */
  leg: string | null;
  /** the favourite (while the game is open) */
  odds: { pct: string; abbrev: string; name: string } | null;
  /** the winner and margin of a finished single-week game; null for a tie */
  result: { abbrev: string; name: string; margin: number } | null;
  tie: boolean;
};

/** What a tile's state line says (pure; tests pin it through tickerHeader). */
export function scoreTileState(t: Pick<ScoreTileProps, "status" | "homeWinProb" | "label" | "home" | "away">): ScoreTileState {
  const live = t.status === "LIVE";
  const final = t.status === "FINAL";
  const legInfo = gameLeg(t.label);
  const p = t.homeWinProb ?? 0.5;
  // a week of an undecided multi-week game keeps the whole game's odds after that week goes final
  const gameOpen = !!legInfo && p > 0 && p < 1;
  const both = t.home && t.away;
  const fav = p >= 0.5 ? t.home : t.away;
  const odds = both && fav && (!final || gameOpen) && t.homeWinProb != null ? { pct: favouritePct(p), abbrev: abbr(fav.team), name: fav.team.name } : null;
  let result: ScoreTileState["result"] = null;
  let tie = false;
  if (final && !legInfo && both) {
    const hs = t.home!.score ?? 0;
    const as = t.away!.score ?? 0;
    if (Math.abs(hs - as) < 0.005) tie = true;
    else {
      const w = hs > as ? t.home! : t.away!;
      result = { abbrev: abbr(w.team), name: w.team.name, margin: Math.abs(hs - as) };
    }
  }
  return { kind: live ? "live" : final ? "final" : "upcoming", leg: legInfo ? `Wk ${legInfo.leg}/${legInfo.legs}` : null, odds, result, tie };
}

function abbr(team: TeamLike): string {
  return (team.abbrev || team.name.slice(0, 4)).toUpperCase();
}

const pts = (n: number | undefined, upcoming: boolean) => (upcoming ? (n ?? 0).toFixed(1) : (n ?? 0).toFixed(2));

/** One game: 148×88 on phones (168 wide from sm, with records), ringed when it's yours. */
export function ScoreTile(props: ScoreTileProps) {
  const { href, home, away, kickoff, label, footer, flashAt, className } = props;
  const st = scoreTileState(props);
  const upcoming = st.kind === "upcoming";
  const mine = !!(home?.mine || away?.mine);
  const hs = home?.score ?? 0;
  const as = away?.score ?? 0;
  // the trailer's abbreviation and score go grey once the game has started (before it, both projections are grey)
  const trailing = (side: "home" | "away") => !upcoming && home && away && Math.abs(hs - as) >= 0.005 && (side === "home" ? hs < as : as < hs);

  const value = (s: ScoreTileSide) => pts(upcoming ? s.projected : s.score, upcoming);
  const say =
    st.kind === "final"
      ? st.result
        ? `Final, ${st.result.name} won by ${st.result.margin.toFixed(2)}`
        : st.tie
          ? "Final, a tie"
          : `Final${st.leg ? `, ${st.leg}` : ""}${st.odds ? `, ${st.odds.name} ${st.odds.pct} to win the game` : ""}`
      : `${st.kind === "live" ? "Live, " : ""}${st.leg ? `${st.leg}, ` : ""}${st.odds ? `${st.odds.name} ${st.odds.pct} to win` : (kickoff ?? label ?? "upcoming")}`;
  const sideSay = (s: ScoreTileSide | null) => (s ? `${s.team.name}${s.team.record ? ` (${s.team.record})` : ""} ${upcoming ? "projected " : ""}${value(s)}` : "Bye");
  const aria = `${mine ? "Your game: " : ""}${sideSay(away)}, ${sideSay(home)}, ${say}`;

  return (
    <Link
      href={href}
      aria-label={aria}
      title={footer ? undefined : stateText(st, kickoff, label)}
      className={clsx(
        "relative isolate block h-[88px] w-[148px] flex-none snap-start rounded-bcard bg-panel px-3 pb-2 pt-2.5 text-left transition-colors duration-press active:bg-pressed-fill active:duration-0 sm:w-[168px] [@media(hover:hover)]:hover:bg-sunken",
        mine ? "shadow-you" : "shadow-card",
        className,
      )}
    >
      <Flash at={flashAt} />
      {[away, home].map((s, i) =>
        s ? (
          <span key={i} className={clsx("flex h-[22px] items-center gap-1.5", i === 1 && "mt-1")}>
            <i aria-hidden className="h-4 w-1 flex-none rounded-2xs" style={{ background: teamMonogramFill(s.team.primaryColor) }} />
            <span className={clsx("flex-none truncate font-voice uppercase text-abbr", trailing(i === 0 ? "away" : "home") ? "text-muted" : "text-ink")}>{abbr(s.team)}</span>
            <span className="hidden min-w-0 flex-1 truncate text-footnote text-muted sm:inline">{s.team.record}</span>
            <b className={clsx("ml-auto flex-none whitespace-nowrap font-score text-score-tile", upcoming || trailing(i === 0 ? "away" : "home") ? "text-muted" : "text-ink")}>{value(s)}</b>
          </span>
        ) : (
          <span key={i} className={clsx("flex h-[22px] items-center gap-1.5 font-voice uppercase text-abbr text-muted", i === 1 && "mt-1")}>
            <i aria-hidden className="h-4 w-1 flex-none rounded-2xs bg-meter" />
            Bye
          </span>
        ),
      )}
      <span className="mt-1.5 flex h-4 items-center gap-1 overflow-hidden whitespace-nowrap text-footnote text-muted">{footer ?? <TileState st={st} kickoff={kickoff} label={label} />}</span>
    </Link>
  );
}

function TileState({ st, kickoff, label }: { st: ScoreTileState; kickoff?: string; label?: string | null }) {
  const pct = st.odds ? <b className="font-bold text-win">{st.odds.pct}</b> : null;
  const round = gameLeg(label)?.round ?? label ?? null;
  if (st.kind === "live")
    return (
      <>
        <LiveDot className="flex-none" />
        <span className="truncate">
          {st.leg ? st.leg : <span className="font-voice uppercase text-label font-demi tracking-label text-live">Live</span>}
          {st.odds && (
            <>
              {" · "}
              {pct} {st.odds.abbrev}
            </>
          )}
        </span>
      </>
    );
  if (st.kind === "final")
    return (
      <span className="truncate">
        {st.leg ? `${st.leg} Final` : "Final"}
        {st.result ? ` · ${st.result.abbrev} by ${st.result.margin.toFixed(2)}` : st.tie ? " · Tie" : null}
        {st.odds && (
          <>
            {" · "}
            {pct} {st.odds.abbrev}
          </>
        )}
      </span>
    );
  // upcoming: the favourite first (it never truncates), then the playoff round
  if (st.odds)
    return (
      <span className="truncate">
        {st.odds.abbrev} {pct}
        {round ? ` · ${round}${st.leg ? ` ${st.leg}` : ""}` : " to win"}
      </span>
    );
  return <span className="truncate">{[kickoff ?? round ?? "Upcoming", st.leg].filter(Boolean).join(" · ")}</span>;
}

/** The state line as plain text (the tile's hover title). */
function stateText(st: ScoreTileState, kickoff?: string, label?: string | null): string {
  const round = gameLeg(label)?.round ?? label ?? null;
  const odds = st.odds ? `${st.odds.pct} ${st.odds.abbrev}` : null;
  const parts =
    st.kind === "live"
      ? ["Live", round, st.leg, odds]
      : st.kind === "final"
        ? ["Final", round, st.leg, st.result ? `${st.result.abbrev} by ${st.result.margin.toFixed(2)}` : st.tie ? "Tie" : null, odds && `${odds} to win the game`]
        : [round, st.leg, odds ? `${odds} to win` : (kickoff ?? (round ? null : "Upcoming"))];
  return parts.filter(Boolean).join(" · ");
}

/**
 * The scroller: tiles 8 apart, a 16px gutter that the first tile snaps to, no scrollbar on touch screens (a thin one
 * with a mouse). Pass tiles as children (plus any lead / trail tiles), or `games`.
 */
export function ScoreStrip({
  label,
  games,
  children,
  className,
}: {
  /** the group's accessible name ("Week 12 scores") */
  label: string;
  games?: (ScoreTileProps & { id: string })[];
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx("scroll-thin scroll-fade flex snap-x snap-proximity scroll-px-4 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4", className)}
    >
      {games?.map(({ id, ...g }) => <ScoreTile key={id} {...g} />)}
      {children}
    </div>
  );
}
