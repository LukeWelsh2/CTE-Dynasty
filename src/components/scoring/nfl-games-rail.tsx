"use client";
// NFL games this week as flat v4 rows (the scoreboard's "NFL Games" section): two team lines (logo, code, the ball and
// red zone while live, the score once started) and a state column (kickoff in the league time zone, the live clock in
// red, Final; before kickoff the spread and total as plain numbers). No TV network or sportsbook names here: the
// network lives in the game's expanded details on /scoring/nfl. Grouped by kickoff day; the first few games (and
// every live one) show, the rest behind "Show All N Games". Live via nfl.games.
import { useState } from "react";
import { useLiveEvents } from "@/lib/realtime/client";
import type { GameLite, NflGamesEvent } from "@/lib/live/types";
import { LiveDot } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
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
  /** games shown before "Show All" (live games always show) */
  initialCount?: number;
}) {
  const [games, setGames] = useState(initial);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState(initial);
  const [all, setAll] = useState(false);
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
    setGames((cur) => cur.map((g) => byId.get(g.id) ?? g));
    if (Object.keys(changed).length) setFlash((f) => ({ ...f, ...changed }));
  });

  if (!games.length) return <p className="py-3 text-footnote text-muted">No NFL games scheduled this week.</p>;

  // group by kickoff day in the league timezone
  const groups: { day: string; games: GameLite[] }[] = [];
  for (const g of games) {
    const day = gameDayLabel(g, tz);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.games.push(g);
    else groups.push({ day, games: [g] });
  }
  // the first `initialCount` games (and every live game) show; the rest behind "Show All N Games"
  const keep = new Set(games.filter((g, i) => i < initialCount || g.state === "in").map((g) => g.id));
  const hidden = games.length - keep.size;
  const list = all ? groups : groups.map((grp) => ({ ...grp, games: grp.games.filter((g) => keep.has(g.id)) })).filter((grp) => grp.games.length);

  return (
    <div>
      {list.map((grp) => (
        <div key={grp.day}>
          <h3 className="eyebrow pb-1 pt-3">{grp.day}</h3>
          <ul className="divide-y divide-line">
            {grp.games.map((g) => (
              <GameRow key={`${g.id}-${flash[g.id] ?? 0}`} game={g} tz={tz} flash={!!flash[g.id]} />
            ))}
          </ul>
        </div>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-callout text-brand-600 transition-colors duration-press active:bg-pressed active:duration-0 dark:text-brand-400 [@media(hover:hover)]:hover:bg-sunken"
        >
          {all ? "Show Less" : `Show All ${games.length} Games`}
          <Icon name="chevronDown" size={12} className={cn("transition-transform duration-quick", all && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

function GameRow({ game: g, tz, flash }: { game: GameLite; tz: string; flash: boolean }) {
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
          <span className="rounded-chip bg-sunken px-1 font-label text-label uppercase text-live" title="In the red zone">
            RZ
          </span>
        )}
        {started && <span className={cn("numeral ml-auto font-score text-score-row", trailing ? "text-muted" : "text-ink")}>{score}</span>}
      </span>
    );
  };
  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-1.5", flash && "animate-flash")}>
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
