// Scores (/scoring): the league's live scoreboard for any week, in the Press Box language. The kicker carries the
// page's own fact (the matchups live / final; a playoff week's round), the page name, the week chips (the one week
// navigator, I-009), then the Matchups head — its value the week's high score (I-138) — over the status-only week banner
// (the week's state from its NFL games) and one game block per matchup (mine first; a tap opens the matchup). Then the
// NFL Games section (the next five games, "See All ›" → /scoring/nfl), Big Plays and, for commissioners, the live
// Simulation controls. Desktop: the game blocks with a right rail.
import Link from "next/link";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { loadBigPlays, loadScoreboard } from "@/lib/live/queries";
import { maintainSimulation, simAvailability, simStatusEvent, SIM_SPEEDS } from "@/lib/live/simulate";
import { matchupsStatus, playoffWeekInfo } from "@/lib/live/format";
import { db } from "@/lib/db";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { Alert, BarTotal, EmptyState, PageHeader, SectionBar, SeeAll } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { LiveScoreboard, WeekStatusBanner, type LiveCard } from "@/components/scoring/live-scoreboard";
import { NflGamesRail } from "@/components/scoring/nfl-games-rail";
import { BigPlaysFeed } from "@/components/scoring/big-plays-feed";
import { SimControls } from "@/components/scoring/sim-controls";
import { WeekPills } from "@/components/scoring/bits";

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
  // the page's clock, taken before its reads: the week state's "now" (the same in the server and browser render), and
  // the live store's asOf (live values published after it stay over these props; @/lib/realtime/live-store)
  const asOf = Date.now();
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
  // the kicker: the page's own fact (I-046), never the week (the chips say it) or the season line
  const kicker = [playoff?.label, cards.length ? matchupsLine(cards) : null].filter(Boolean).join(" · ") || null;
  const high = cards.length ? weekHigh(cards, decimals, managerNames) : null;
  const nflHref = week === ctx.week ? "/scoring/nfl" : `/scoring/nfl?week=${week}`;

  return (
    <div>
      <PageHeader title="Scores" subtitle={kicker} />
      <WeekPills weeks={Array.from({ length: maxWeek - firstWeek + 1 }, (_, i) => firstWeek + i)} active={week} current={ctx.week} hrefFor={hrefFor} markers={markers} />

      {sim && sim.week === week && (
        <Alert tone="warn" className="mb-4">
          <strong>Simulated Week</strong> · scores, clocks and plays come from the commissioner&apos;s simulation
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <SectionBar
            id="matchups"
            title="Matchups"
            sticky={false}
            value={
              high ? (
                <span title={high.title}>
                  <BarTotal
                    label={high.label}
                    value={
                      <>
                        {high.value} <span className="t-label text-muted">{high.abbrev}</span>
                      </>
                    }
                  />
                </span>
              ) : undefined
            }
          />
          {cards.length ? (
            <div className="mt-2">
              <LiveScoreboard
                leagueId={ctx.league.id}
                season={ctx.season}
                week={week}
                cards={cards}
                decimals={decimals}
                games={games}
                tz={tz}
                asOf={asOf}
                myTeamId={ctx.myTeam?.id ?? null}
              />
            </div>
          ) : (
            <section aria-label={`Week ${week} matchups`} className="mt-2">
              <WeekStatusBanner games={games} asOf={asOf} tz={tz} fallback={matchupsStatus([])} />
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
            <NflGamesRail leagueId={ctx.league.id} season={ctx.season} week={week} tz={tz} games={games} asOf={asOf} />
          </SectionBar>
          <SectionBar id="big-plays" title="Big Plays" info={<p>Touchdowns, long gains, 50+ yard field goals and takeaways by rostered players, newest first.</p>}>
            <div className="-mx-4 sm:mx-0 [&>p]:pt-3 [&>ul]:border-t-0">
              <BigPlaysFeed leagueId={ctx.league.id} plays={plays} asOf={asOf} teams={teamMap} live={week === (sim?.week ?? ctx.week) || week === ctx.week} tz={tz} emptyText="None yet" />
            </div>
          </SectionBar>
        </aside>
      </div>
    </div>
  );
}

/**
 * Where the week's matchups stand, for the kicker (sentence case; the caps are CSS): "6 live · 0 final", "6 matchups"
 * before kickoff, "3 final · 3 to go" between, "All 6 final".
 */
function matchupsLine(cards: LiveCard[]): string {
  const live = cards.filter((c) => c.status === "LIVE").length;
  const final = cards.filter((c) => c.status === "FINAL").length;
  if (live) return `${live} live · ${final} final`;
  if (final === cards.length) return `All ${cards.length} final`;
  if (!final) return `${cards.length} ${cards.length === 1 ? "matchup" : "matchups"}`;
  return `${final} final · ${cards.length - final} to go`;
}

/** The Matchups bar's value: the week's high score once play starts (else the top projection), with its team. */
function weekHigh(cards: LiveCard[], decimals: number, managerNames: Record<string, string>): { label: string; value: string; abbrev: string; title: string } | null {
  const started = cards.some((c) => c.status === "LIVE" || c.status === "FINAL");
  const sides = cards.flatMap((c) => [c.home, c.away]).filter((s): s is NonNullable<typeof s> => !!s);
  if (!sides.length) return null;
  const top = [...sides].sort((a, b) => (started ? b.score - a.score : b.projected - a.projected))[0]!;
  const title = teamLabel(top.team.name, managerNames[top.team.id]);
  return started
    ? { label: "High", value: top.score.toFixed(decimals), abbrev: top.team.abbrev, title: `High score: ${title}` }
    : { label: "Top Proj", value: top.projected.toFixed(1), abbrev: top.team.abbrev, title: `Top projection: ${title}` };
}
