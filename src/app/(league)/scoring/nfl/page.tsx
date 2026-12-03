// NFL games — "What's on this week, and where are my players?" One week of NFL games from the schedule sync (ESPN):
// kickoff in the league timezone, live clock / possession / red zone, final scores, the line before kickoff, TV, and
// the fantasy side (my players in each game, starters first; league-rostered count). Week picker; byes at the end.
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, InfoButton, LiveDot, NflLogo, PageHeader, SummaryStrip } from "@/components/ui/core";
import { WeekPills, GameStatusText } from "@/components/scoring/bits";
import { NflWeekRefresh } from "@/components/scoring/nfl-week-refresh";
import { shortName } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { dateLabel } from "@/lib/live/format";
import { loadNflWeek, type NflWeekGame } from "@/lib/live/nfl-week";
import { NFL_TEAM_BY_ABBR } from "@/lib/nfl/teams";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "NFL Games" };

export default async function NflGamesPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const data = await loadNflWeek(ctx, sp.week ? Number.parseInt(sp.week, 10) || null : null);
  const tz = ctx.settings.general.timezone;
  const games = data.games;
  const live = games.filter((g) => g.game.state === "in").length;
  const final = games.filter((g) => g.game.state === "post").length;
  const mine = games.reduce((n, g) => n + g.mine.length, 0);
  const myStarters = games.reduce((n, g) => n + g.mine.filter((p) => p.starter).length, 0);
  const days: { day: string; games: NflWeekGame[] }[] = [];
  for (const g of games) {
    const day = dateLabel(g.game.startTime, tz);
    const last = days[days.length - 1];
    if (last && last.day === day) last.games.push(g);
    else days.push({ day, games: [g] });
  }

  return (
    <div>
      {/* listen while any game of the current week is unfinished, so a page opened before kickoff picks up the start */}
      {(live > 0 || (data.week === ctx.week && final < games.length)) && <NflWeekRefresh leagueId={ctx.league.id} season={ctx.season} week={data.week} />}
      <PageHeader
        kicker={`${ctx.season} · NFL`}
        title={
          <span className="inline-flex items-center gap-1.5">
            NFL games
            <InfoButton title="NFL games" size={18}>
              <p>Kickoff times are in the league&apos;s timezone ({tz.replace(/_/g, " ")}).</p>
              <p>
                Scores, clocks and lines come from ESPN&apos;s scoreboard: refreshed hourly, and every {Math.max(10, Number(process.env.LIVE_POLL_SECONDS || 20))} seconds while games
                are live. The line (spread and over / under) is shown before kickoff.
              </p>
              <p>
                &quot;Yours&quot; lists the players on your roster now who play in each game; those in your lineup for that week are in bold. &quot;Rostered&quot;
                counts every player on a team in this league today.
              </p>
            </InfoButton>
          </span>
        }
        subtitle={`Week ${data.week}${data.week === ctx.week ? " · this week" : ""}`}
        actions={
          <Link href="/scoring" className="text-footnote leading-5 font-semibold text-brand-600 hover:underline dark:text-brand-400">
            Fantasy scoreboard ›
          </Link>
        }
      />
      <WeekPills weeks={data.weeks} active={data.week} current={ctx.week} hrefFor={(w) => (w === ctx.week ? "/scoring/nfl" : `/scoring/nfl?week=${w}`)} />

      {games.length === 0 ? (
        <EmptyState title="No games scheduled">The NFL schedule for this week hasn&apos;t been synced yet.</EmptyState>
      ) : (
        <div className="space-y-4">
          <SummaryStrip
            items={[
              { label: "Games", value: games.length, sub: data.byes.length ? `${data.byes.length} teams on bye` : "no byes" },
              { label: "Live", value: live, sub: live ? "in progress" : "none now", tone: live ? ("live" as const) : undefined },
              { label: "Final", value: final, sub: `of ${games.length}` },
              ...(ctx.myTeam ? [{ label: "Yours", value: mine, sub: data.hasLineup ? `${myStarters} starting` : "players", title: "My players with a game this week" }] : []),
            ]}
          />
          {days.map((d) => (
            <section key={d.day}>
              <h2 className="eyebrow mb-2 px-1">{d.day}</h2>
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {d.games.map((g) => (
                  <GameCard key={g.game.id} g={g} tz={tz} />
                ))}
              </ul>
            </section>
          ))}
          {data.byes.length > 0 && (
            <section className="card px-4 py-3">
              <h2 className="eyebrow mb-2">On bye</h2>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {data.byes.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5 text-callout font-semibold text-ink" title={NFL_TEAM_BY_ABBR[t] ? `${NFL_TEAM_BY_ABBR[t]!.city} ${NFL_TEAM_BY_ABBR[t]!.name}` : t}>
                    <NflLogo abbr={t} size={20} /> {t}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function TeamLine({ abbr, score, other, state, possession, redZone }: { abbr: string; score: number; other: number; state: string; possession: boolean; redZone: boolean }) {
  const started = state !== "pre";
  const final = state === "post";
  const lead = started && score > other;
  const t = NFL_TEAM_BY_ABBR[abbr];
  return (
    <div className="flex h-9 items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5">
        <NflLogo abbr={abbr} size={28} />
        <span className="min-w-0">
          <span className={cn("block truncate text-headline leading-5", final && !lead ? "text-muted" : "text-ink")}>
            {t ? `${t.city} ${t.name}` : abbr}
          </span>
        </span>
        {possession && state === "in" && (
          <span className="shrink-0 text-footnote text-ink" title="Has the ball" aria-label="Has the ball">
            ●
          </span>
        )}
        {possession && redZone && state === "in" && <span className="shrink-0 rounded bg-live/15 px-1 text-badge font-bold uppercase text-live">RZ</span>}
      </span>
      {started && <span className={cn("numeral shrink-0 text-[22px] leading-none", lead ? "font-bold text-ink" : "font-semibold text-muted")}>{score}</span>}
    </div>
  );
}

function GameCard({ g, tz }: { g: NflWeekGame; tz: string }) {
  const x = g.game;
  const live = x.state === "in";
  const started = x.state !== "pre";
  const line = [x.oddsDetails === "EVEN" ? "Pick'em" : x.oddsDetails, x.overUnder ? `O/U ${x.overUnder}` : null].filter(Boolean).join(" · ");
  return (
    <li className={cn("card flex flex-col px-4 py-3", live && "ring-1 ring-live/40")}>
      <div className="mb-1 flex items-center justify-between gap-2 text-footnote">
        <span className="inline-flex items-center gap-1.5">
          {live && <LiveDot />}
          <GameStatusText game={x} tz={tz} className="font-semibold" />
        </span>
        <span className="truncate text-muted">{[x.broadcast, !started ? line : null].filter(Boolean).join(" · ")}</span>
      </div>
      <TeamLine abbr={x.awayTeam} score={x.awayScore} other={x.homeScore} state={x.state} possession={x.possession === x.awayTeam} redZone={x.redZone} />
      <TeamLine abbr={x.homeTeam} score={x.homeScore} other={x.awayScore} state={x.state} possession={x.possession === x.homeTeam} redZone={x.redZone} />
      {g.venue && <p className="mt-1 truncate text-footnote text-muted">{g.venue}</p>}
      <div className="mt-2 border-t border-line/70 pt-2 text-footnote leading-5">
        {g.mine.length ? (
          <p className="text-ink">
            <span className="eyebrow mr-1">Yours</span>
            {g.mine.map((p, i) => (
              <span key={p.id}>
                {i > 0 && ", "}
                <Link href={`/players/${p.id}`} className={cn("hover:underline", p.starter ? "font-semibold text-ink" : "text-muted")} title={`${p.fullName} · ${p.position} ${p.team}${p.starter ? " · starting" : " · bench"}`}>
                  {shortName(p.fullName, p.position)}
                </Link>
              </span>
            ))}
          </p>
        ) : (
          <p className="text-muted">None of your players</p>
        )}
        <p className="text-footnote text-muted">{g.rostered} rostered in the league</p>
      </div>
    </li>
  );
}

