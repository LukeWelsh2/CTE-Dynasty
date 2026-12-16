// NFL Games (/scoring/nfl): "What's on this week, and where are my players?" One week of NFL games from the schedule
// sync, as v4 rows grouped by kickoff day: the two teams (the ball and red zone while live, the score once started),
// the state (kickoff in the league time zone, the live clock, Final), the line before kickoff, my players in the game
// (starters bold) and how many league-rostered players it has. A tap opens the game's details in place: the TV
// network (the one place a network shows, owner default D-words), the stadium, the full kickoff time and my players
// as links. The week chips are the page's one week navigator, so the banner above the games carries only the week's
// state (weekState: 'Live · 2 NFL Games', 'Next Mon 8:15 PM', 'Final') and the kicker the game counts. The 'My
// Players Only' chip (?mine=1) narrows the list to the games with my players and says how many play and start. Byes
// at the end. Live via nfl.games / scores.refresh (NflWeekRefresh).
import type { Metadata } from "next";
import Link from "next/link";
import { BarTotal, Chip, EmptyState, LiveDot, PageHeader, SectionBar } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { WeekPills, GameStatusText, gameDayLabel, gameLineText, kickoffTbd, NflLogoDisc } from "@/components/scoring/bits";
import { WeekStatusBanner } from "@/components/scoring/live-scoreboard";
import { NflWeekRefresh } from "@/components/scoring/nfl-week-refresh";
import { shortName } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { livePollSeconds } from "@/lib/live/cadence";
import { timeLabel } from "@/lib/live/format";
import { loadNflWeek, type NflWeekGame } from "@/lib/live/nfl-week";
import { NFL_TEAM_BY_ABBR } from "@/lib/nfl/teams";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "NFL Games" };

/** The kicker: the week's game counts (the state is on the banner, the week on the chips). */
function nflWeekLine(total: number, final: number, byes: number): string {
  if (total === 0) return "";
  const parts = [total === 1 ? "1 game" : `${total} games`];
  if (final === total) parts[0] = total === 1 ? "1 game, final" : `All ${total} final`;
  else if (final > 0) parts.push(`${final} final`);
  if (byes > 0) parts.push(byes === 1 ? "1 team on bye" : `${byes} teams on bye`);
  return parts.join(" · ");
}

export default async function NflGamesPage({ searchParams }: { searchParams: Promise<{ week?: string; mine?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const data = await loadNflWeek(ctx, sp.week ? Number.parseInt(sp.week, 10) || null : null);
  const tz = ctx.settings.general.timezone;
  const all = data.games;
  const live = all.filter((g) => g.game.state === "in").length;
  const final = all.filter((g) => g.game.state === "post").length;
  const mine = all.reduce((n, g) => n + g.mine.length, 0);
  const myStarters = all.reduce((n, g) => n + g.mine.filter((p) => p.starter).length, 0);
  // the filter only exists for a manager with players in this week's games
  const canFilter = !!ctx.myTeam && mine > 0;
  const onlyMine = canFilter && sp.mine === "1";
  const games = onlyMine ? all.filter((g) => g.mine.length > 0) : all;
  const days: { day: string; games: NflWeekGame[] }[] = [];
  for (const g of games) {
    const day = gameDayLabel(g.game, tz);
    const last = days[days.length - 1];
    if (last && last.day === day) last.games.push(g);
    else days.push({ day, games: [g] });
  }
  const thisWeek = data.week === ctx.week;
  const weekHref = (w: number, mineOn = onlyMine) => {
    const q = new URLSearchParams();
    if (w !== ctx.week) q.set("week", String(w));
    if (mineOn) q.set("mine", "1");
    const s = q.toString();
    return s ? `/scoring/nfl?${s}` : "/scoring/nfl";
  };
  const asOf = Date.now();

  return (
    <div>
      {/* listen while any game of the current week is unfinished, so a page opened before kickoff picks up the start */}
      {(live > 0 || (thisWeek && final < all.length)) && <NflWeekRefresh leagueId={ctx.league.id} season={ctx.season} week={data.week} />}
      <PageHeader
        title="NFL Games"
        shortTitle="NFL Games"
        subtitle={nflWeekLine(all.length, final, data.byes.length) || undefined}
        infoTitle="NFL Games"
        info={
          <>
            <p>Kickoff times are in the league&apos;s time zone ({tz.replace(/_/g, " ")}).</p>
            <p>
              Scores, clocks and lines come from the NFL schedule feed: refreshed hourly, and every {livePollSeconds()} seconds while games are live.
              The line (spread and over / under) shows before kickoff.
            </p>
            <p>
              &quot;Yours&quot; lists the players on your roster now who play in each game; those in your lineup for that week are in bold. &quot;Rostered&quot; counts every
              player on a team in this league today. &quot;My Players Only&quot; keeps just the games with your players. Tap a game for its TV network, stadium and kickoff.
            </p>
          </>
        }
        actions={
          <Link href={thisWeek ? "/scoring" : `/scoring?week=${data.week}`} className="relative text-callout text-brand-600 after:absolute after:inset-x-0 after:-inset-y-3 dark:text-brand-400">
            Fantasy Scores ›
          </Link>
        }
      />
      <WeekPills weeks={data.weeks} active={data.week} current={ctx.week} hrefFor={(w) => weekHref(w)} />

      {all.length === 0 ? (
        <EmptyState title="No Games Scheduled" icon={<Icon name="clock" size={32} />}>
          The NFL schedule for this week hasn&apos;t been synced yet.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {canFilter && (
            <div className="flex">
              <Chip
                href={weekHref(data.week, !onlyMine)}
                active={onlyMine}
                scroll={false}
                className="max-w-full"
                title={onlyMine ? "Show every game of the week" : "Show only the games with your players"}
              >
                <span className="truncate">
                  My Players Only · {mine} rostered{data.hasLineup ? `, ${myStarters} starting` : ""}
                </span>
              </Chip>
            </div>
          )}
          <section aria-label="Games">
            <WeekStatusBanner games={all.map((g) => g.game)} asOf={asOf} tz={tz} />
            <div className="space-y-6">
              {days.map((d) => {
                const dayLive = d.games.filter((g) => g.game.state === "in").length;
                return (
                  <SectionBar key={d.day} title={d.day} value={dayLive ? <BarTotal label="Live" value={dayLive} /> : <BarTotal label="Games" value={d.games.length} />}>
                    <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2 [&>li+li]:border-t [&>li+li]:border-line md:[&>li:nth-child(2)]:border-t-0">
                      {d.games.map((g) => (
                        <GameRow key={g.game.id} g={g} tz={tz} />
                      ))}
                    </ul>
                  </SectionBar>
                );
              })}
            </div>
          </section>
          {data.byes.length > 0 && (
            <SectionBar title="On Bye" value={<BarTotal label="Teams" value={data.byes.length} />}>
              <ul className="flex flex-wrap gap-x-5 gap-y-3 py-3">
                {data.byes.map((t) => (
                  <li key={t} className="inline-flex items-center gap-2 text-headline text-ink" title={NFL_TEAM_BY_ABBR[t] ? `${NFL_TEAM_BY_ABBR[t]!.city} ${NFL_TEAM_BY_ABBR[t]!.name}` : t}>
                    <NflLogoDisc abbr={t} size={20} /> {t}
                  </li>
                ))}
              </ul>
            </SectionBar>
          )}
        </div>
      )}
    </div>
  );
}

function TeamLine({ abbr, score, other, state, possession, redZone }: { abbr: string; score: number; other: number; state: string; possession: boolean; redZone: boolean }) {
  const started = state !== "pre";
  const final = state === "post";
  const live = state === "in";
  const t = NFL_TEAM_BY_ABBR[abbr];
  const trailing = started && score < other;
  return (
    <span className="flex h-8 min-w-0 items-center gap-2.5">
      <NflLogoDisc abbr={abbr} size={24} />
      {/* the full name from 390px; below it the nickname ("Packers"), so a long name is never cut */}
      <span className={cn("min-w-0 truncate text-headline", final && trailing ? "text-muted" : "text-ink")} title={t ? `${t.city} ${t.name}` : undefined}>
        {t ? (
          <>
            <span className="min-[390px]:hidden">{t.name}</span>
            <span className="hidden min-[390px]:inline">{`${t.city} ${t.name}`}</span>
          </>
        ) : (
          abbr
        )}
      </span>
      {possession && live && (
        <span className="shrink-0 text-footnote text-ink" title="Has the ball">
          ●<span className="sr-only"> has the ball</span>
        </span>
      )}
      {possession && redZone && live && (
        <span className="shrink-0 rounded-chip bg-sunken px-1 font-voice text-label uppercase text-live" title="In the red zone">
          RZ
        </span>
      )}
      {started && <span className={cn("numeral ml-auto shrink-0 pl-2 font-score text-score-row", trailing ? "text-muted" : "text-ink")}>{score}</span>}
    </span>
  );
}

function GameRow({ g, tz }: { g: NflWeekGame; tz: string }) {
  const x = g.game;
  const live = x.state === "in";
  const started = x.state !== "pre";
  const line = gameLineText(x);
  const starters = g.mine.filter((p) => p.starter).length;
  return (
    <li>
      <details className="group">
        <summary
          className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5 transition-colors duration-press active:bg-pressed active:duration-0 [&::-webkit-details-marker]:hidden"
        >
          <span className="min-w-0">
            <TeamLine abbr={x.awayTeam} score={x.awayScore} other={x.homeScore} state={x.state} possession={x.possession === x.awayTeam} redZone={x.redZone} />
            <TeamLine abbr={x.homeTeam} score={x.homeScore} other={x.awayScore} state={x.state} possession={x.possession === x.homeTeam} redZone={x.redZone} />
          </span>
          <span className={cn("text-right text-footnote", started ? "min-w-16 whitespace-nowrap" : "w-32")}>
            <span className="inline-flex items-center justify-end gap-1.5">
              {live && <LiveDot />}
              <GameStatusText game={x} tz={tz} className={cn("font-bold", !live && "text-ink")} />
            </span>
            {!started && line && <span className="block truncate text-muted">{line}</span>}
          </span>
          <span className="col-span-2 mt-1 flex min-w-0 items-center gap-2 pl-[34px] text-footnote text-muted">
            <span className="min-w-0 flex-1 truncate">
              {g.mine.length ? (
                <>
                  <span className="font-voice text-label uppercase">Yours</span>{" "}
                  {g.mine.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && ", "}
                      <span className={p.starter ? "font-bold text-ink" : undefined}>{shortName(p.fullName, p.position)}</span>
                    </span>
                  ))}
                </>
              ) : (
                "None of your players"
              )}
              {` · ${g.rostered} rostered`}
            </span>
            <Icon name="chevronDown" size={12} className="shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" />
          </span>
        </summary>
        <div className="mb-3 space-y-2 rounded-md bg-sunken px-4 py-3 text-footnote">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
            <dt className="t-label text-muted">Kickoff</dt>
            <dd className="text-ink">
              {gameDayLabel(x, tz)} · {kickoffTbd(x) ? "time TBD" : timeLabel(x.startTime, tz)}
            </dd>
            {x.broadcast && (
              <>
                <dt className="t-label text-muted">TV</dt>
                <dd className="text-ink">{x.broadcast}</dd>
              </>
            )}
            {g.venue && (
              <>
                <dt className="t-label text-muted">Stadium</dt>
                <dd className="text-ink">{g.venue}</dd>
              </>
            )}
            {line && (
              <>
                <dt className="t-label text-muted">Line</dt>
                <dd className="text-ink">
                  {line}
                  {started && <span className="text-muted"> (before kickoff)</span>}
                </dd>
              </>
            )}
            <dt className="t-label text-muted">Rostered</dt>
            <dd className="text-ink">{g.rostered} in the league</dd>
          </dl>
          {g.mine.length > 0 && (
            <div>
              <p className="t-label text-muted">
                Your Players · {starters} Starting
              </p>
              <ul className="mt-1">
                {g.mine.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/players/${p.id}`}
                      className={cn("relative flex min-h-9 items-center gap-1 after:absolute after:inset-x-0 after:-inset-y-1 hover:underline", p.starter ? "font-bold text-ink" : "text-muted")}
                      title={`${p.fullName} · ${p.position} ${p.team}${p.starter ? " · starting" : " · bench"}`}
                    >
                      {p.fullName}
                      <span className="font-normal text-muted">
                        {" "}
                        {p.position} {p.team}
                        {p.starter ? "" : " · bench"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}
