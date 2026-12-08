"use client";
// League scoreboard (docs/DESIGN.md v4; the prototype's All Games game blocks): the week banner (‹ Week N · state ›),
// then one game block per matchup, mine first. A block is two team lines (logo disc · name + YOU · one grey sub-line ·
// the score in the scoreboard numerals with the projection under it), the split win bar and one state line
// ("Projected · AAA 62% to win", "● AAA 62% to win · 8 to play", "Final · AAA won by 12.40"). The whole block opens the
// matchup. score.update patches blocks in place with a flash; scores.refresh / structural changes trigger a
// throttled router.refresh().
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent, ScoresRefreshEvent } from "@/lib/realtime/events";
import type { CardSide, ScoreboardCard } from "@/lib/live/types";
import { fmtScore, wpLabel } from "@/lib/live/format";
import { LiveDot, TeamLogo, WinProbBar, YouTag } from "@/components/ui/core";
import { fmtPoints, WeekBanner } from "@/components/ui/fantasy";
import { gameLeg } from "@/components/league/score-strip";
import { cn, ordinal } from "@/lib/utils";
import { gameStateShort, patchGameWeek, type PlayoffGameContext } from "./playoff-game";

/** A scoreboard card; `game` = a week of a multi-week playoff game (then homeWinProb is for the whole game). */
export type LiveCard = ScoreboardCard & { game?: PlayoffGameContext | null };

/** router.refresh() at most once per `ms` (coalesces bursts of live events) */
export function useThrottledRefresh(ms = 15_000) {
  const router = useRouter();
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (immediate = false) => {
    const now = Date.now();
    const wait = immediate ? 0 : Math.max(0, last.current + ms - now);
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      last.current = Date.now();
      router.refresh();
    }, wait);
  };
}

/** What the week banner says after the week number: live, final, or when it starts. */
export function bannerStateForWeek(statuses: readonly string[], kickoff: string | null): "live" | "final" | { starts: string | null } {
  if (statuses.some((s) => s === "LIVE")) return "live";
  if (statuses.length > 0 && statuses.every((s) => s === "FINAL")) return "final";
  return { starts: kickoff };
}

export function LiveScoreboard({
  leagueId,
  week,
  cards: initial,
  decimals = 2,
  kickoff = null,
  prevHref,
  nextHref,
  myTeamId = null,
}: {
  leagueId: string;
  week: number;
  cards: LiveCard[];
  /** the league's settings.scoring.decimals for game scores */
  decimals?: number;
  /** the week's first kickoff, already formatted in the league time zone ("Thu 8:15 PM") */
  kickoff?: string | null;
  /** the banner's week arrows (null = no week that way) */
  prevHref?: string | null;
  nextHref?: string | null;
  myTeamId?: string | null;
}) {
  const [cards, setCards] = useState(initial);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setCards(initial);
  }
  const refresh = useThrottledRefresh(20_000);

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update") {
      const u = e.data as ScoreUpdateEvent;
      if (u.week !== week) return;
      setCards((cs) =>
        cs.map((c) =>
          c.id === u.matchupId
            ? {
                ...c,
                status: u.status,
                // stored odds (and so the event's) are whole-game odds for a week of a multi-week playoff game
                homeWinProb: u.homeWinProb,
                game: c.game ? patchGameWeek(c.game, c.id, u.homeScore, u.awayScore, u.status) : c.game,
                home: c.home ? { ...c.home, score: u.homeScore, projected: u.homeProjected } : null,
                away: c.away ? { ...c.away, score: u.awayScore, projected: u.awayProjected } : null,
              }
            : c,
        ),
      );
      setFlash((f) => ({ ...f, [u.matchupId]: Date.now() }));
      refresh(); // counts + top performers catch up shortly after
    } else if (e.type === "scores.refresh") {
      if ((e.data as ScoresRefreshEvent).week === week) refresh(true);
    }
  });

  const state = bannerStateForWeek(
    cards.map((c) => c.status),
    kickoff,
  );
  return (
    <section aria-label={`Week ${week} matchups`}>
      <WeekBanner prevHref={prevHref} nextHref={nextHref} prevLabel={`Previous Week (Week ${week - 1})`} nextLabel={`Next Week (Week ${week + 1})`}>
        <span className="inline-flex min-w-0 items-center truncate">
          <span className="truncate">
            Week {week}
            <span className="text-footnote font-medium">
              {" · "}
              {state === "live" ? (
                <>
                  <LiveDot className="mr-1 bg-white align-[1px]" />
                  Live
                </>
              ) : state === "final" ? (
                "Final"
              ) : state.starts ? (
                `Starts ${state.starts}`
              ) : (
                "Upcoming"
              )}
            </span>
          </span>
        </span>
      </WeekBanner>
      {/* one column of blocks on phones; two from md (a hairline between rows, none above the first row) */}
      <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2 [&>li+li]:border-t [&>li+li]:border-line md:[&>li:nth-child(2)]:border-t-0">
        {cards.map((c, i) => (
          <GameBlock key={c.id} card={c} flashKey={flash[c.id] ?? 0} decimals={decimals} index={i} myTeamId={myTeamId} />
        ))}
      </ul>
    </section>
  );
}

/** Who won a final card: the decided playoff game, else the stored odds (1 / 0 once final), else the scores. */
function finalWinnerId(c: LiveCard): string | null {
  if (!c.home || !c.away) return null;
  if (c.game) return c.game.status === "FINAL" ? c.game.winnerTeamId ?? null : null;
  if (c.homeWinProb >= 0.999) return c.home.team.id;
  if (c.homeWinProb <= 0.001) return c.away.team.id;
  return c.home.score === c.away.score ? null : c.home.score > c.away.score ? c.home.team.id : c.away.team.id;
}

/** "D. Example" for a sub-line; a team defense by its code ("LAR DEF") */
function short(name: string, position?: string, nflTeam?: string | null) {
  if (position === "DEF") return nflTeam ? `${nflTeam} DEF` : name;
  const parts = name.split(/\s+/);
  return parts.length < 2 ? name : `${parts[0]![0]}. ${parts.slice(1).join(" ")}`;
}

function GameBlock({ card: c, flashKey, decimals, index, myTeamId }: { card: LiveCard; flashKey: number; decimals: number; index: number; myTeamId: string | null }) {
  const live = c.status === "LIVE";
  const upcoming = c.status !== "LIVE" && c.status !== "FINAL";
  // a week of a multi-week playoff game names a result only once the whole game is decided
  const decided = c.game ? c.game.status === "FINAL" : c.status === "FINAL";
  const away = c.away;
  const home = c.home;
  const both = !!(away && home);
  const winnerId = decided ? finalWinnerId(c) : null;
  const leaderId = !both || upcoming ? null : decided ? winnerId : away!.score === home!.score ? null : away!.score > home!.score ? away!.team.id : home!.team.id;
  // the bar's left half is the first (away) line: its chance, or 1 / 0 once decided
  const awayShare = !both ? null : decided ? (winnerId === away!.team.id ? 1 : winnerId === home!.team.id ? 0 : 0.5) : 1 - c.homeWinProb;
  const fav = both && !decided ? (c.homeWinProb >= 0.5 ? home! : away!) : null;
  // the same words as the ticker's chip on this screen: "<1%" / ">99%" while it can still flip
  const favPct = fav ? wpLabel(fav === home ? c.homeWinProb : 1 - c.homeWinProb) : null;
  const round = gameLeg(c.label)?.round ?? c.label;
  const note = c.game && both ? gameStateShort(c.game, { homeId: home!.team.id, home: home!.team.abbrev, away: away!.team.abbrev }, 1) : null;
  const toPlay = both ? away!.yetToPlay + home!.yetToPlay : 0;

  const odds = fav && favPct !== null && (
    <>
      {fav.team.abbrev} <b className="font-bold text-win">{favPct}</b> to win
    </>
  );
  let stateLine: React.ReactNode;
  if (note) {
    stateLine = (
      <>
        {live && <LiveDot className="mr-1.5 align-[1px]" />}
        {note}
        {odds && <> · {odds}</>}
      </>
    );
  } else if (decided) {
    const w = winnerId ? (winnerId === home?.team.id ? home : away) : null;
    stateLine = both ? (w ? `Final · ${w.team.abbrev} won by ${fmtScore(Math.abs(home!.score - away!.score), decimals)}` : "Final · Tie") : "Final";
  } else if (live) {
    stateLine = (
      <>
        <LiveDot className="mr-1.5 align-[1px]" />
        {odds ? odds : <span className="font-bold text-live">Live</span>}
        {both && ` · ${toPlay} to play`}
      </>
    );
  } else {
    stateLine = odds ? <>Projected · {odds}</> : "Upcoming";
  }

  const mine = c.isMine;
  // the link's name carries the scores and the state line (the visible content is a layout of separate pieces)
  const oddsText = fav && favPct !== null ? `${fav.team.abbrev} ${favPct} to win` : null;
  const stateText = note
    ? [live ? "Live" : null, note, oddsText].filter(Boolean).join(" · ")
    : decided
      ? typeof stateLine === "string"
        ? stateLine
        : "Final"
      : live
        ? [oddsText ?? "Live", both ? `${toPlay} to play` : null].filter(Boolean).join(" · ")
        : oddsText
          ? `Projected · ${oddsText}`
          : "Upcoming";
  const sideText = (s: CardSide | null) => (s ? `${s.team.name} ${upcoming ? `projected ${s.projected.toFixed(1)}` : s.score.toFixed(decimals)}` : "Bye");
  const aria = `${mine ? "Your game. " : ""}${round ? `${round}. ` : ""}${sideText(away)}, ${sideText(home)}. ${stateText}. Open matchup`;
  return (
    <li key={flashKey} className={cn(flashKey > 0 && "animate-flash")}>
      <Link
        href={`/scoring/${c.id}`}
        aria-label={aria}
        className={cn(
          "flex flex-col gap-0.5 pb-3 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken/60",
          // the first logo sits 8 under the week banner (both first blocks from md)
          index === 0 ? "pt-1.5" : index === 1 ? "pt-3 md:pt-1.5" : "pt-3",
        )}
      >
        {away ? <TeamLine side={away} upcoming={upcoming} decided={decided} leaderId={leaderId} decimals={decimals} mine={!!myTeamId && away.team.id === myTeamId} /> : <ByeLine />}
        {home ? <TeamLine side={home} upcoming={upcoming} decided={decided} leaderId={leaderId} decimals={decimals} mine={!!myTeamId && home.team.id === myTeamId} /> : <ByeLine />}
        {awayShare !== null && (
          <WinProbBar
            left={awayShare}
            className="mb-1 mt-2 w-auto pl-[52px]"
            label={`${away!.team.name} ${wpLabel(awayShare, decided)}, ${home!.team.name} ${wpLabel(1 - awayShare, decided)}`}
          />
        )}
        <span className="block truncate pl-[52px] text-footnote text-muted">
          {round && <>{round} · </>}
          {stateLine}
        </span>
      </Link>
    </li>
  );
}

function ByeLine() {
  return (
    <span className="flex h-10 items-center gap-3 text-headline text-muted">
      <span aria-hidden className="w-10 shrink-0" />
      Bye
    </span>
  );
}

function TeamLine({
  side,
  upcoming,
  decided,
  leaderId,
  decimals,
  mine,
}: {
  side: CardSide;
  upcoming: boolean;
  decided: boolean;
  leaderId: string | null;
  decimals: number;
  mine: boolean;
}) {
  const live = !upcoming && !decided;
  const trailing = leaderId !== null && leaderId !== side.team.id;
  // the loser's name goes grey once the game is decided; while live only the trailer's score does
  const nameGrey = decided && trailing;
  const scoreGrey = upcoming || trailing;
  // one grey sub-line: seed / record (+ rank) before kickoff, players to play and the top performer once started
  const facts: React.ReactNode[] = [];
  if (upcoming || decided) {
    if (side.seed) facts.push(`Seed ${side.seed}`);
    facts.push(side.team.record);
    if (upcoming && !side.seed && side.team.rank) facts.push(ordinal(side.team.rank));
  }
  if (live) {
    facts.push(`${side.yetToPlay} to play`);
    if (side.inProgress) facts.push(<span className="font-bold text-live">{side.inProgress} playing</span>);
  }
  if (!upcoming && side.top) facts.push(<span title={`Top performer: ${side.top.name}`}>★ {short(side.top.name, side.top.position, side.top.nflTeam)} {fmtPoints(side.top.points)}</span>);
  return (
    <span className="flex min-h-10 items-center gap-3">
      <span className="grid w-10 shrink-0 place-items-center">
        <TeamLogo team={side.team} size={32} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline">
          <span title={side.team.name} className={cn("truncate text-headline", nameGrey ? "text-muted" : "text-ink")}>
            {side.team.name}
          </span>
          {mine && <YouTag />}
        </span>
        <span className="block truncate text-footnote text-muted">
          {facts.map((f, i) => (
            <span key={i}>
              {i > 0 && " · "}
              {f}
            </span>
          ))}
        </span>
      </span>
      <span className="shrink-0 text-right">
        {upcoming ? (
          <span className="numeral block font-score text-score-row text-muted" title="Projected">
            {side.projected.toFixed(1)}
          </span>
        ) : (
          <>
            <span className={cn("numeral block font-score text-score-row", scoreGrey ? "text-muted" : "text-ink")}>{side.score.toFixed(decimals)}</span>
            {/* past weeks without stored projections come back as 0: say nothing rather than "0.0" */}
            {!(decided && !side.projected) && (
              <span className="numeral block text-footnote text-muted" title={decided ? "Projected before kickoff" : "Live projection"}>
                <span className="sr-only">Projected </span>
                {side.projected.toFixed(1)}
              </span>
            )}
          </>
        )}
      </span>
    </span>
  );
}
