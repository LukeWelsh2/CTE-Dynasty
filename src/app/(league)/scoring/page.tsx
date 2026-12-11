// Scores (/scoring): the league's live scoreboard for any week, in the v4 language. Large title + one line (the week and
// where the season is), the week chips, the week's key numbers, then the week banner and one game block per matchup
// (mine first; a tap opens the matchup). Then the NFL Games section (rows, "See All" → /scoring/nfl), Big Plays and,
// for commissioners, the live Simulation controls. Desktop: the game blocks with a right rail.
import Link from "next/link";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { loadBigPlays, loadScoreboard } from "@/lib/live/queries";
import { maintainSimulation, simAvailability, simStatusEvent, SIM_SPEEDS } from "@/lib/live/simulate";
import { playoffWeekInfo, regularSeasonLastWeek, wpLabel, wpPercent } from "@/lib/live/format";
import { db } from "@/lib/db";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { Alert, EmptyState, PageHeader, SectionBar, SeeAll, SummaryStrip, type SummaryItem } from "@/components/ui/core";
import { WeekBanner } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { LiveScoreboard, type LiveCard } from "@/components/scoring/live-scoreboard";
import { NflGamesRail } from "@/components/scoring/nfl-games-rail";
import { BigPlaysFeed } from "@/components/scoring/big-plays-feed";
import { SimControls } from "@/components/scoring/sim-controls";
import { kickoffText, WeekPills } from "@/components/scoring/bits";

export const metadata = { title: "Scores" };

export default async function ScoringPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const maxWeek = Math.max(lastFantasyWeek(ctx.settings), ctx.week);
  const firstWeek = Math.min(ctx.settings.general.firstWeek, ctx.week);
  const requested = Number.parseInt(sp.week ?? "", 10);
  const week = Number.isFinite(requested) ? Math.min(maxWeek, Math.max(firstWeek, requested)) : ctx.week;
  const tz = ctx.settings.general.timezone;
  const decimals = ctx.settings.scoring.decimals;
  const hrefFor = (w: number) => (w === ctx.week ? "/scoring" : `/scoring?week=${w}`);

  const sim = await maintainSimulation();
  const [{ cards, games }, plays, teams, managerNames] = await Promise.all([
    loadScoreboard(ctx, week),
    loadBigPlays(ctx.league.id, ctx.season, week),
    db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, abbrev: true, primaryColor: true } }),
    // the shell's teamId → manager first name map (same request, cached): the plain "Avery - Gridiron Gang" titles
    loadManagerFirstNames(ctx.league.id),
  ]);

  let simPanel: React.ReactNode = null;
  if (ctx.isCommish) {
    let avail = await simAvailability(ctx.season, week);
    // nothing to score without fantasy matchups (e.g. playoff weeks before seeding)
    if (avail.ok && cards.length === 0) avail = { ...avail, ok: false, reason: `Week ${week} has no fantasy matchups yet, so there is nothing to simulate.` };
    let suggestWeek: number | null = null;
    if (!avail.ok && !sim) {
      const from = week > ctx.week ? ctx.week : week + 1;
      for (let w = from; w <= Math.min(maxWeek, from + 2); w++) {
        if (w === week) continue;
        const hasMatchups = (await db.matchup.count({ where: { leagueId: ctx.league.id, season: ctx.season, week: w } })) > 0;
        if (hasMatchups && (await simAvailability(ctx.season, w)).ok) {
          suggestWeek = w;
          break;
        }
      }
    }
    simPanel = (
      <SimControls
        leagueId={ctx.league.id}
        tz={tz}
        viewWeek={week}
        status={simStatusEvent(sim)}
        available={avail.ok}
        reason={avail.reason ?? null}
        suggestWeek={suggestWeek}
        speeds={Object.entries(SIM_SPEEDS).map(([key, v]) => ({ key, label: v.label }))}
      />
    );
  }

  const playoff = playoffWeekInfo(week, ctx.settings);
  const markers: Record<number, string> = {};
  for (let w = ctx.settings.playoffs.startWeek; w <= maxWeek; w++) {
    const info = playoffWeekInfo(w, ctx.settings);
    if (info) markers[w] = info.label;
  }
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, { abbrev: t.abbrev, primaryColor: t.primaryColor }]));
  const lastRegular = regularSeasonLastWeek(ctx.settings);
  const subtitle = playoff
    ? `Week ${week} · ${playoff.label}`
    : week <= lastRegular
      ? `Week ${week} of ${lastRegular} · Playoffs start Week ${ctx.settings.playoffs.startWeek}`
      : `Week ${week}`;
  const firstKickoff = games.filter((g) => g.state === "pre").sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  const kickoff = firstKickoff ? kickoffText(firstKickoff, tz) : null;
  const prevHref = week > firstWeek ? hrefFor(week - 1) : null;
  const nextHref = week < maxWeek ? hrefFor(week + 1) : null;
  const summary = cards.length ? scoreboardSummary(cards, ctx.myTeam?.id ?? null, decimals, managerNames) : [];
  const nflHref = week === ctx.week ? "/scoring/nfl" : `/scoring/nfl?week=${week}`;

  return (
    <div>
      <PageHeader title="Scores" subtitle={subtitle} />
      <WeekPills weeks={Array.from({ length: maxWeek - firstWeek + 1 }, (_, i) => firstWeek + i)} active={week} current={ctx.week} hrefFor={hrefFor} markers={markers} />

      {sim && sim.week === week && (
        <Alert tone="warn" className="mb-4">
          <strong>Simulated Week</strong> · scores, clocks and plays come from the commissioner&apos;s simulation
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {summary.length > 0 && <SummaryStrip items={summary} className="mb-6" />}
          {cards.length ? (
            <LiveScoreboard leagueId={ctx.league.id} week={week} cards={cards} decimals={decimals} kickoff={kickoff} prevHref={prevHref} nextHref={nextHref} myTeamId={ctx.myTeam?.id ?? null} />
          ) : (
            <section aria-label={`Week ${week} matchups`}>
              <WeekBanner prevHref={prevHref} nextHref={nextHref} prevLabel={`Previous Week (Week ${week - 1})`} nextLabel={`Next Week (Week ${week + 1})`}>
                <span className="truncate">Week {week}</span>
              </WeekBanner>
              <EmptyState title={playoff ? "Matchups Aren’t Set Yet" : `No Matchups in Week ${week}`} icon={<Icon name="trophy" size={32} />}>
                {playoff ? (
                  <>
                    {playoff.label} matchups are set when the round before ends.{" "}
                    <Link href="/playoffs" className="text-brand-600 dark:text-brand-400">
                      Open the bracket
                    </Link>
                    .
                  </>
                ) : (
                  "There are no fantasy games scheduled this week."
                )}
              </EmptyState>
            </section>
          )}
          <SeeAll href="/schedule">Full Schedule</SeeAll>
        </div>

        {/* phones: NFL games and big plays under the matchups, the commissioner's simulation last */}
        <aside className="flex min-w-0 flex-col gap-6 pt-6 lg:pt-0">
          {simPanel && <div className="order-last lg:order-none">{simPanel}</div>}
          <SectionBar
            id="nfl"
            title="NFL Games"
            info={<p>Kickoff times are in the league&apos;s time zone ({tz.replace(/_/g, " ")}). Before kickoff the line shows the spread and the over / under.</p>}
            value={
              <Link href={nflHref} className="relative text-callout text-brand-600 after:absolute after:inset-x-0 after:-inset-y-3.5 dark:text-brand-400">
                See All ›
              </Link>
            }
          >
            <NflGamesRail leagueId={ctx.league.id} season={ctx.season} week={week} tz={tz} games={games} />
          </SectionBar>
          <SectionBar id="big-plays" title="Big Plays" info={<p>Touchdowns, long gains, 50+ yard field goals and takeaways by rostered players, newest first.</p>}>
            <div className="-mx-4 sm:mx-0 [&>p]:pt-3 [&>ul]:border-t-0">
              <BigPlaysFeed leagueId={ctx.league.id} plays={plays} teams={teamMap} live={week === (sim?.week ?? ctx.week) || week === ctx.week} emptyText="None yet" />
            </div>
          </SectionBar>
        </aside>
      </div>
    </div>
  );
}

/**
 * The week's key numbers: where the week stands (matchups / live / final), my odds (or my result), and the week's top
 * score (or top projection before kickoff).
 */
function scoreboardSummary(cards: LiveCard[], myTeamId: string | null, decimals: number, managerNames: Record<string, string>): SummaryItem[] {
  const live = cards.filter((c) => c.status === "LIVE").length;
  const final = cards.filter((c) => c.status === "FINAL").length;
  const started = live + final > 0;
  const items: SummaryItem[] = [];
  if (live) items.push({ label: "Live", value: String(live), tone: "live", sub: `${final} final · ${cards.length - live - final} to go` });
  else if (final === cards.length) items.push({ label: "Status", value: "Final", sub: `${cards.length} matchups` });
  else if (!started) items.push({ label: "Matchups", value: String(cards.length), sub: "none started" });
  else items.push({ label: "Final", value: `${final}/${cards.length}`, sub: "matchups" });

  const mine = cards.find((c) => c.isMine);
  const homeIsMe = !!mine?.home && mine.home.team.id === myTeamId;
  const me = mine ? (homeIsMe ? mine.home : mine.away) : null;
  const opp = mine ? (homeIsMe ? mine.away : mine.home) : null;
  if (mine && me && opp) {
    const decided = mine.game ? mine.game.status === "FINAL" : mine.status === "FINAL";
    const p = homeIsMe ? mine.homeWinProb : 1 - mine.homeWinProb;
    if (decided) {
      // a decided playoff game names its winner; otherwise the stored odds settle to 1 / 0 (tiebreaks included)
      const won = mine.game ? mine.game.winnerTeamId === me.team.id : p > 0.5 || (p === 0.5 && me.score > opp.score);
      const tied = !mine.game && p === 0.5 && me.score === opp.score;
      items.push({
        label: "My Result",
        value: `${tied ? "T" : won ? "W" : "L"} ${me.score.toFixed(decimals)}`,
        tone: tied ? undefined : won ? "good" : "bad",
        sub: `vs ${opp.team.abbrev} ${opp.score.toFixed(decimals)}`,
        href: `/scoring/${mine.id}`,
      });
    } else {
      const pct = wpPercent(p);
      items.push({ label: "My Odds", value: wpLabel(p), tone: pct > 50 ? "good" : pct < 50 ? "bad" : undefined, sub: `vs ${opp.team.abbrev}`, href: `/scoring/${mine.id}`, title: "My chance to win this week" });
    }
  }

  const sides = cards.flatMap((c) => [c.home, c.away]).filter((s): s is NonNullable<typeof s> => !!s);
  if (sides.length) {
    const top = [...sides].sort((a, b) => (started ? b.score - a.score : b.projected - a.projected))[0]!;
    items.push(
      started
        ? { label: "High Score", value: top.score.toFixed(decimals), sub: top.team.abbrev, title: teamLabel(top.team.name, managerNames[top.team.id]) }
        : { label: "Top Proj", value: top.projected.toFixed(1), sub: top.team.abbrev, title: teamLabel(top.team.name, managerNames[top.team.id]) },
    );
  }
  return items;
}
