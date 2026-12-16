"use client";
// NFL games this week as flat v4 rows (the scoreboard's "NFL Games" section): two team lines (logo, code, the ball and
// red zone while live, the score once started) and a state column (kickoff in the league time zone, the live clock in
// red, Final; before kickoff the spread and total as plain numbers). No TV network or sportsbook names here: the
// network lives in the game's expanded details on /scoring/nfl. Grouped by kickoff day. It shows the next five games
// (every live one, then the next kickoffs, then the latest finals), in kickoff order; the whole week is one tap away
// on /scoring/nfl (the section's "See All ›"), so there is no expander here (I-140). Live via nfl.games.
import { useState } from "react";
import { useLiveEvents } from "@/lib/realtime/client";
import type { GameLite, NflGamesEvent } from "@/lib/live/types";
import { LiveDot } from "@/components/ui/core";
import { Flash } from "@/components/ui/flash";
import { cn } from "@/lib/utils";
import { gameDayLabel, GameStatusText, gameLineText, NflLogoDisc } from "./bits";

export function NflGamesRail({
  leagueId,
  season,
  week,
  tz,
  games: initial,
  initialCount = 5,
}: {
  leagueId: string;
  season: number;
  week: number;
  tz: string;
  games: GameLite[];
  /** how many games show (every live game always shows) */
  initialCount?: number;
}) {
  const [games, setGames] = useState(initial);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setGames(initial);
  }

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type !== "nfl.games") return;
    const d = e.data as NflGamesEvent;
    if (d.week !== week || d.season !== season) return;
    const byId = new Map(d.games.map((g) => [g.id, g]));
    const changed: Record<string, number> = {};
    for (const g of games) {
      const n = byId.get(g.id);
      if (n && (n.homeScore !== g.homeScore || n.awayScore !== g.awayScore)) changed[g.id] = Date.now();
    }
    // the same array when none of these games changed (no re-render)
    setGames((cur) => {
      let moved = false;
      const next = cur.map((g) => {
        const n = byId.get(g.id);
        if (!n || sameGame(g, n)) return g;
        moved = true;
        return n;
      });
      return moved ? next : cur;
    });
    if (Object.keys(changed).length) setFlash((f) => ({ ...f, ...changed }));
  });

  if (!games.length) return <p className="py-3 text-footnote text-muted">No NFL games scheduled this week.</p>;

  const shown = nextGames(games, initialCount);
  // group by kickoff day in the league timezone
  const groups: { day: string; games: GameLite[] }[] = [];
  for (const g of shown) {
    const day = gameDayLabel(g, tz);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.games.push(g);
    else groups.push({ day, games: [g] });
  }

  return (
    <div>
      {groups.map((grp) => (
        <div key={grp.day}>
          <h3 className="eyebrow pb-1 pt-3">{grp.day}</h3>
          <ul className="divide-y divide-line">
            {grp.games.map((g) => (
              // one key per game: a score change replays the flash on the same row (no remount)
              <GameRow key={g.id} game={g} tz={tz} flashAt={flash[g.id]} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * The rail's games: every live game, then the next kickoffs, then the latest finals — `n` in all (more only when more
 * games are live) — back in kickoff order.
 */
export function nextGames<T extends { id: string; state: string; startTime: string }>(games: readonly T[], n = 5): T[] {
  const t = (g: T) => new Date(g.startTime).getTime();
  const live = games.filter((g) => g.state === "in");
  const pre = games.filter((g) => g.state !== "in" && g.state !== "post").sort((a, b) => t(a) - t(b));
  const post = games.filter((g) => g.state === "post").sort((a, b) => t(b) - t(a));
  const pick = new Set([...live, ...pre, ...post].slice(0, Math.max(n, live.length)).map((g) => g.id));
  return games.filter((g) => pick.has(g.id)).sort((a, b) => t(a) - t(b) || a.id.localeCompare(b.id));
}

/** Two snapshots of one NFL game are the same (GameLite is flat). */
function sameGame(a: GameLite, b: GameLite): boolean {
  return (Object.keys(b) as (keyof GameLite)[]).every((k) => a[k] === b[k]);
}

function GameRow({ game: g, tz, flashAt }: { game: GameLite; tz: string; flashAt?: number }) {
  const live = g.state === "in";
  const final = g.state === "post";
  const started = live || final;
  const line = !started ? gameLineText(g) : "";
  const team = (abbr: string, score: number, other: number) => {
    const has = g.possession === abbr && live;
    const winner = final && score > other;
    const trailing = started && score < other;
    return (
      <span className="flex h-7 items-center gap-2">
        <NflLogoDisc abbr={abbr} size={20} />
        <span className={cn("text-headline", final && !winner ? "text-muted" : "text-ink")}>{abbr}</span>
        {has && (
          <span className="text-footnote text-ink" title="Has the ball">
            ●<span className="sr-only"> has the ball</span>
          </span>
        )}
        {has && g.redZone && (
          <span className="rounded-chip bg-sunken px-1 font-voice text-label uppercase text-live" title="In the red zone">
            RZ
          </span>
        )}
        {started && <span className={cn("numeral ml-auto font-score text-score-tile", trailing ? "text-muted" : "text-ink")}>{score}</span>}
      </span>
    );
  };
  return (
    <li className="relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-1.5">
      <Flash at={flashAt} />
      <span className="min-w-0">
        {team(g.awayTeam, g.awayScore, g.homeScore)}
        {team(g.homeTeam, g.homeScore, g.awayScore)}
      </span>
      <span className={cn("text-right text-footnote", started ? "min-w-16 whitespace-nowrap" : "w-32")}>
        <span className="inline-flex items-center justify-end gap-1.5">
          {live && <LiveDot />}
          <GameStatusText game={g} tz={tz} className={cn("font-bold", !live && "text-ink")} />
        </span>
        {line && <span className="block truncate text-muted">{line}</span>}
      </span>
    </li>
  );
}
