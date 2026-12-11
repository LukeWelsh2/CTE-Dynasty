// Standings (v4; REF 52 / 53 / 53b, proto renderLeaguePage 'standings', lt-spec §5.2) — "Where do I stand, and will I
// make the playoffs?"
// Large title + "Week N of M · Playoffs start Week P" → [Standings · Playoff Odds] (?view=odds) → KPI trio (Your Seed ·
// Playoffs · Title) → odds mode: the Playoff Bracket button card → "Playoff Spots" (TOP: n · BYES: m, ⓘ with the clinch
// words and the tiebreak chain) and "Outside the Playoffs" rows → Standings: "Full Standings" (Overall · Divisions ·
// All-Play chips; md+ the table, phones a list with a column switcher), If the Season Ended Today, Prize Race;
// Playoff Odds: "All Odds" (every width a table scrolling inside its box), Seed Chances, Odds Trend, Week N Swing →
// About, seasons, the other standings pages, and the commissioner's Recompute Odds.
// URL: ?view=odds | division | allplay (overall is the default) · ?season=YYYY.
import type { Metadata } from "next";
import { Grid3x3, RefreshCw, TrendingUp, Trophy } from "lucide-react";
import { ButtonCard, ButtonStack, Chip, Collapsible, EmptyState, MoreLink, Note, PageHeader, SectionHeader, SeeAll, SegmentedLinks, SummaryStrip, type SummaryItem } from "@/components/ui/core";
import { SectionBar } from "@/components/ui/fantasy";
import { ActionButton } from "@/components/ui/client";
import { ScrollRow } from "@/components/ui/scroll-row";
import { getLeagueContext } from "@/lib/league";
import { db } from "@/lib/db";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { IMPORT_SOURCE } from "@/lib/import/bundle";
import { divisionTiebreakChain } from "@/lib/standings";
import { loadOddsHistory, loadStandingsView, settingsSummary, type StandingsView } from "@/lib/playoffs/view";
import { tiebreakChainWords } from "@/lib/playoffs/tiebreak-notes";
import { roundHeading } from "@/lib/playoffs/structure";
import { formatOdds, ODDS_STYLE, pctText } from "@/lib/playoffs/odds-format";
import { recomputePlayoffOddsAction } from "@/lib/playoffs/actions";
import { regularSeasonLastWeek } from "@/lib/live/format";
import { prizePot } from "@/lib/payouts";
import { cn, ordinal } from "@/lib/utils";
import { fmtWhen, MarkerLegend, rec } from "@/components/standings/bits";
import { AllOddsTable, AllPlayTable, DivisionTables, FullStandingsTable, gbText, phoneAllPlayRows, phoneDivisionGroups, phoneStandingsRows, PlayoffSpots, standingsCuts, SwingList } from "@/components/standings/standings-tables";
import { AllPlayList, StandingsList } from "@/components/standings/standings-list";
import { PlayoffPicture } from "@/components/standings/playoff-picture";
import { PayoutRace } from "@/components/standings/payout-race";
import { SeedHeatmap, type OddsRow } from "@/components/standings/odds-table";
import { OddsTrendChart } from "@/components/standings/odds-trend-chart";
import { LiveRefresh } from "@/components/standings/live-refresh";

export const metadata: Metadata = { title: "Standings" };

type TableView = "overall" | "division" | "allplay";
type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;

const decided = (s: "clinched" | "eliminated" | null | undefined) => (s === "clinched" ? ("won" as const) : s === "eliminated" ? ("out" as const) : null);

function subtitleFor(ctx: Ctx, view: StandingsView): string {
  if (view.season !== ctx.season) return `${view.season} Season · Final Standings`;
  const lastRegular = regularSeasonLastWeek(ctx.settings);
  const P = view.schedule.firstWeek;
  if (view.playoffsStarted || ctx.week >= P) {
    const i = view.schedule.roundWeeks.findIndex((ws) => ws.includes(ctx.week));
    if (i >= 0) return `${roundHeading(i + 1, view.schedule.plan.rounds)} · Week ${ctx.week}`;
    return ctx.week > view.schedule.lastWeek ? "Season complete" : `Playoffs · Week ${ctx.week}`;
  }
  if (ctx.week < ctx.settings.general.firstWeek) return `Season starts Week ${ctx.settings.general.firstWeek} · Playoffs start Week ${P}`;
  return `Week ${Math.min(ctx.week, lastRegular)} of ${lastRegular} · Playoffs start Week ${P}`;
}

export default async function StandingsPage({ searchParams }: { searchParams: Promise<{ view?: string; season?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const { settings } = ctx;
  const tz = settings.general.timezone;
  const showAllPlay = settings.standings.showAllPlayRecord !== false;
  const hasDivisions = settings.general.divisions.length > 0;
  const oddsMode = sp.view === "odds";
  const tableView: TableView = sp.view === "division" && hasDivisions ? "division" : sp.view === "allplay" && showAllPlay ? "allplay" : "overall";
  const view = await loadStandingsView(ctx, sp.season ? Number(sp.season) : undefined);
  const leagueId = ctx.league.id;
  const hasOdds = view.odds.odds.size > 0;
  const [imported, history, managerNames] = await Promise.all([
    // weeks whose scores came over from the old site (one decimal per game): PF / PA can sit a few tenths off its totals
    db.matchup.aggregate({ where: { leagueId, season: view.season, source: IMPORT_SOURCE }, _max: { week: true } }),
    oddsMode && hasOdds ? loadOddsHistory(leagueId, view.season) : Promise.resolve([]),
    // teamId → manager first name for plain-string tooltips (the shell already loaded it: same request, no new query)
    loadManagerFirstNames(leagueId),
  ]);
  const importedThrough = imported._max.week;
  const myTeamId = ctx.myTeam?.id ?? null;
  const N = view.schedule.plan.teams;
  const B = view.schedule.plan.byes;
  const latest = view.odds.latest;
  const qs = (v: TableView | "odds", season = view.season) => {
    const p = new URLSearchParams();
    if (v !== "overall") p.set("view", v);
    if (season !== ctx.season) p.set("season", String(season));
    const s = p.toString();
    return `/standings${s ? `?${s}` : ""}`;
  };

  const recompute = ctx.isCommish ? (
    <ActionButton action={recomputePlayoffOddsAction} variant="secondary" size="sm" title="Advance the bracket if a round is final, then re-run the simulations">
      <RefreshCw size={15} aria-hidden /> Recompute Odds
    </ActionButton>
  ) : null;

  const header = (
    <>
      <LiveRefresh leagueId={leagueId} scoreTicks throttleMs={60_000} />
      <PageHeader title="Standings" subtitle={subtitleFor(ctx, view)} />
      <SegmentedLinks
        ariaLabel="Standings or playoff odds"
        options={[
          { key: "standings", label: "Standings", href: qs("overall") },
          { key: "odds", label: "Playoff Odds", href: qs("odds") },
        ]}
        active={oddsMode ? "odds" : "standings"}
        full
        className="mb-4 md:max-w-sm"
      />
    </>
  );

  if (view.standings.length === 0)
    return (
      <div>
        {header}
        <EmptyState title="No Teams Yet">Standings appear once the commissioner adds teams and the schedule is set.</EmptyState>
      </div>
    );

  // ── the KPI trio: Your Seed · Playoffs · Title (no odds yet: Your Seed · Record · GB) ──
  const mine = myTeamId ? view.standings.find((r) => r.team.id === myTeamId) : undefined;
  const myOdds = mine ? view.odds.odds.get(mine.team.id) : undefined;
  const myClinch = mine ? view.clinch.get(mine.team.id) : undefined;
  const mySeed = mine ? (view.seedOf.get(mine.team.id) ?? null) : null;
  const myOut = myClinch?.playoffs === "eliminated" ? ("out" as const) : null;
  const summary: SummaryItem[] = mine
    ? [
        { label: "Your Seed", value: mySeed ? (view.seedLabel.get(mine.team.id) ?? ordinal(mySeed)) : "Out", title: mySeed ? `Seed ${mySeed} if the season ended today` : "Outside the playoff spots today" },
        ...(myOdds
          ? [
              { label: "Playoffs", value: pctText(myOdds.playoffPct, decided(myClinch?.playoffs)), tone: myClinch?.playoffs === "clinched" ? ("good" as const) : undefined, title: "Chance to make the playoffs" },
              { label: "Title", value: pctText(myOdds.champPct, myOut), title: "Chance to win the championship" },
            ]
          : [
              { label: "Record", value: rec(mine.wins, mine.losses, mine.ties) },
              { label: "GB", value: gbText(mine.gamesBack), title: "Games behind the leader" },
            ]),
      ]
    : [];
  const noGames = view.standings.every((r) => r.wins + r.losses + r.ties === 0);

  // ── the Playoff Spots ⓘ: what the columns and tags mean, then the tiebreak chain ──
  const tiebreakers = settings.standings.tiebreakers;
  const chain = tiebreakChainWords(tiebreakers);
  const divisionChain = divisionTiebreakChain(settings);
  const divisionWords = hasDivisions && divisionChain.join() !== tiebreakers.join() ? tiebreakChainWords(divisionChain).steps : null;
  const usesH2H = tiebreakers.includes("H2H") || (hasDivisions && divisionChain.includes("H2H"));
  const sims = latest?.simulations ?? 0;
  const through = view.odds.latestThrough ?? view.lastFinalWeek;
  const spotsInfo = (
    <>
      {oddsMode && hasOdds ? (
        <p>
          Playoff odds come from {sims.toLocaleString()} simulations of the rest of the season, through Week {through}. <b>Final</b> is the chance to reach the championship game; <b>Title</b> to
          win it, the same numbers as the bracket&apos;s Championship Odds. Under 1% and over 99% show as &lt;1% and &gt;99% until it&apos;s decided.
        </p>
      ) : (
        <p>
          <b>GB</b> is games behind the leader.
          {hasOdds ? ` Playoff odds come from ${sims.toLocaleString()} simulations of the rest of the season, through Week ${through}.` : ""} <b>Clinched</b>: a playoff spot is locked.
          {B > 0 ? (
            <>
              {" "}
              <b>Bye seed</b>: seeds 1–{B} skip the {roundHeading(1, view.schedule.plan.rounds)} if the season ended today.
            </>
          ) : null}
        </p>
      )}
      <p>
        <b>Ties</b>: win percentage first, then {chain.steps.map((s) => s.toLowerCase()).join(", then ")}
        {chain.tail.length ? `; if still tied, ${chain.tail.join(", then ")}` : ""}.
      </p>
      <p>
        Ties among three or more teams are broken as a group.
        {usesH2H &&
          " Head-to-head uses each team's record in games among the tied teams when they have all played each other equally often; otherwise it only moves a team that beat, or lost to, every other tied team."}{" "}
        Once a step separates teams, any still tied start the list again. A dotted rank in Full Standings marks a tie: hover it (or open the row on a phone) to see why.
      </p>
      {hasDivisions && (
        <p>
          <b>Within a division</b>: {divisionWords ? `win percentage, then ${divisionWords.map((s) => s.toLowerCase()).join(", then ")}` : "the same steps"}, among the division&apos;s teams only; if
          still tied, the overall order decides.
        </p>
      )}
    </>
  );

  // ── odds mode pieces ──
  const leverageWeek = view.gamesLeft > 0 ? view.lastFinalWeek + 1 : null;
  const oddsRows: OddsRow[] = [];
  if (oddsMode && hasOdds)
    for (const r of view.standings) {
      const o = view.odds.odds.get(r.team.id);
      if (!o) continue;
      oddsRows.push({
        team: r.team,
        owner: view.owners.get(r.team.id) ?? null,
        odds: { ...o, marker: view.markers.get(r.team.id) ?? o.marker },
        prev: view.odds.previous.get(r.team.id) ?? null,
        clinch: view.clinch.get(r.team.id) ?? o.clinch ?? null,
      });
    }
  const initialTrend = [myTeamId, ...[...oddsRows].sort((a, b) => b.odds.champPct - a.odds.champPct).map((r) => r.team.id)].filter((x, i, a): x is string => !!x && a.indexOf(x) === i).slice(0, 3);

  // ── Full Standings ──
  const tableViews = [
    { key: "overall", label: "Overall", href: qs("overall") },
    ...(hasDivisions ? [{ key: "division", label: "Divisions", href: qs("division") }] : []),
    ...(showAllPlay ? [{ key: "allplay", label: "All-Play", href: qs("allplay") }] : []),
  ];
  const cuts = standingsCuts(view);
  const fullInfo = (
    <>
      <p>
        <b>PF</b> and <b>PA</b> are points for and against. <b>Div</b> is the place in the division.
        {showAllPlay ? (
          <>
            {" "}
            <b>All-play</b> is the record if every team had played every other team each week.
          </>
        ) : null}
        {settings.standings.showPowerRankings ? (
          <>
            {" "}
            <b>Pwr</b> is the power ranking.
          </>
        ) : null}
      </p>
      {tableView === "allplay" && (
        <p>
          <b>Luck</b> compares actual head-to-head wins with the wins the all-play rate predicts.
        </p>
      )}
      <p>A dotted rank marks a tie in win percentage: hover it (or open the row) to see why the team sits above the next one.</p>
    </>
  );

  const fullStandings = (
    <section id="full" className="scroll-mt-3">
      <SectionHeader title="Full Standings" info={fullInfo} infoTitle="About These Columns" />
      {tableViews.length > 1 && (
        <ScrollRow as="nav" aria-label="Standings view" className="-mx-4 -my-1.5 mb-2.5 gap-2 px-4 py-1.5 md:mx-0 md:px-0">
          {tableViews.map((v) => (
            <Chip key={v.key} href={v.href} active={v.key === tableView} scroll={false}>
              {v.label}
            </Chip>
          ))}
        </ScrollRow>
      )}
      {tableView === "overall" && (
        <>
          <div className="md:hidden">
            <StandingsList rows={phoneStandingsRows(view, settings, myTeamId)} playoffAfter={cuts.playoffAfter} byeAfter={cuts.byeAfter} hasOdds={hasOdds} />
          </div>
          <div className="hidden md:block">
            <FullStandingsTable view={view} settings={settings} myTeamId={myTeamId} />
          </div>
        </>
      )}
      {tableView === "division" && (
        <>
          <div className="space-y-4 md:hidden">
            {phoneDivisionGroups(view, settings, myTeamId).map((g) => (
              <div key={g.key}>
                {g.conferenceHeading && <h3 className="pb-2 font-label text-label uppercase text-muted">{g.conferenceHeading}</h3>}
                <SectionBar title={g.title} value={`${g.rows.length} teams`} sticky={false} as="h3">
                  <div className="pt-2">
                    <StandingsList label={g.title} rows={g.rows} playoffAfter={null} byeAfter={null} hasOdds={hasOdds} />
                  </div>
                </SectionBar>
              </div>
            ))}
          </div>
          <div className="hidden md:block">
            <DivisionTables view={view} settings={settings} myTeamId={myTeamId} />
          </div>
        </>
      )}
      {tableView === "allplay" && (
        <>
          <div className="md:hidden">
            <AllPlayList rows={phoneAllPlayRows(view, myTeamId)} />
          </div>
          <div className="hidden md:block">
            <AllPlayTable view={view} myTeamId={myTeamId} />
          </div>
        </>
      )}
    </section>
  );

  const about = (
    <SectionBar title="About" id="about" sticky={false}>
      <div className="divide-y divide-line">
        {latest && (
          <Collapsible summary="Playoff Odds" meta={fmtWhen(latest.computedAt, tz)}>
            <p className="text-footnote text-muted">
              From {latest.simulations.toLocaleString()} simulated seasons using projected optimal lineups · updated {fmtWhen(latest.computedAt, tz)}. They refresh every morning while the season is under way.
            </p>
          </Collapsible>
        )}
        <Collapsible summary="Legend">
          <MarkerLegend />
        </Collapsible>
        {importedThrough ? (
          <Collapsible summary="Imported Points" meta={`Wk 1–${importedThrough}`}>
            <p className="text-footnote text-muted">
              Weeks 1–{importedThrough} were imported from the old site, which shows each score to one decimal. Points for and against can differ from the old site&apos;s totals by a few tenths; records and the
              standings order are exact.
            </p>
          </Collapsible>
        ) : null}
        <Collapsible summary="Playoff Format" meta={`Wk ${view.schedule.firstWeek}–${view.schedule.lastWeek}`}>
          <p className="text-footnote text-muted">
            {settingsSummary(settings, view.schedule)} · Weeks {view.schedule.firstWeek}–{view.schedule.lastWeek}
          </p>
        </Collapsible>
        {(view.medianGame || settings.niche.weeklyHighScoreBonusWin) && (
          <Collapsible summary="Bonus Results">
            <ul className="space-y-0.5 text-footnote text-muted">
              {view.medianGame && <li>Every team also plays the weekly league median: an extra win or loss each week.</li>}
              {settings.niche.weeklyHighScoreBonusWin && <li>The week&apos;s highest score earns an extra win.</li>}
            </ul>
          </Collapsible>
        )}
      </div>
    </SectionBar>
  );

  const more = (
    <section aria-label="More standings">
      <SectionHeader title="More Standings" />
      <ButtonStack label="More standings">
        <ButtonCard href="/standings/breakdown" icon={<Grid3x3 aria-hidden />} title="Standings Breakdown" subtitle="Division tables and the head-to-head grid" />
        {settings.standings.showPowerRankings && <ButtonCard href="/standings/power" icon={<TrendingUp aria-hidden />} title="Power Rankings" subtitle="Who's playing best right now" />}
        <ButtonCard href="/playoffs" icon={<Trophy aria-hidden />} title="Playoff Bracket" subtitle="Seeds, every round and the title odds" />
      </ButtonStack>
      {view.seasons.length > 1 && (
        <div className="mt-4">
          <h3 className="mb-2 font-label text-label uppercase text-muted">Season</h3>
          <ScrollRow as="nav" aria-label="Season" className="-mx-4 -my-1.5 scroll-px-4 gap-2 px-4 py-1.5 md:mx-0 md:scroll-px-0 md:px-0">
            {view.seasons.map((s) => (
              <Chip key={s} href={qs(oddsMode ? "odds" : tableView, s)} active={s === view.season} scroll={false}>
                {s}
              </Chip>
            ))}
          </ScrollRow>
        </div>
      )}
    </section>
  );

  const commissioner = recompute && !(oddsMode && !hasOdds) ? (
    <SectionBar title="Commissioner" id="commissioner" sticky={false}>
      <div className="flex flex-wrap items-center gap-3 py-3">
        {recompute}
        <span className="text-footnote text-muted">{latest ? `Last run ${fmtWhen(latest.computedAt, tz)}` : "Odds haven't been run this season"}</span>
      </div>
    </SectionBar>
  ) : null;

  const pot = prizePot(settings.general, view.standings.length) || undefined;
  const showPrizes = view.payouts.some((p) => p.award && p.award !== "CUSTOM");

  return (
    <div>
      {header}
      {summary.length > 0 && !noGames && <SummaryStrip items={summary} className="mb-4" />}
      {oddsMode && (
        <ButtonStack label="Bracket" className="mb-4">
          <ButtonCard href="/playoffs" title="Playoff Bracket" detail={myOdds ? `You: ${formatOdds(myOdds.champPct, ODDS_STYLE, { decided: myOut })}` : "Every round"} />
        </ButtonStack>
      )}
      {noGames && <Note className="mb-4 px-0">No games are final yet: records, points and the playoff race fill in after Week {settings.general.firstWeek}.</Note>}

      {/* standings: the race beside the bracket picture on wide screens; the full table then runs the whole width.
          odds: the race beside Seed Chances · Odds Trend · Swing on wide screens, All Odds under both (phones: race,
          All Odds, then the rest — the DOM order; the grid places them from xl) */}
      <div
        className={cn(
          !oddsMode && "xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-8",
          oddsMode && hasOdds && "xl:grid xl:grid-cols-2 xl:items-start xl:gap-8",
        )}
      >
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <PlayoffSpots view={view} myTeamId={myTeamId} odds={oddsMode && hasOdds} info={spotsInfo} infoTitle={oddsMode ? "About Playoff Odds" : "About the Standings"} />
        </div>
        {oddsMode && hasOdds && (
          <>
            <section id="all-odds" className="mt-6 min-w-0 scroll-mt-3 xl:col-span-2 xl:row-start-2 xl:mt-0">
              <SectionHeader title="All Odds" action={<MoreLink href="/playoffs">Bracket</MoreLink>} />
              <AllOddsTable view={view} myTeamId={myTeamId} leverageWeek={leverageWeek} />
              <SeeAll href="/playoffs?view=odds">{view.odds.previousThrough ? `Changes Since Week ${view.odds.previousThrough}` : "All Playoff Odds"}</SeeAll>
            </section>
            <div className="mt-6 min-w-0 space-y-6 xl:col-start-2 xl:row-start-1 xl:mt-0">
              <SectionBar
                id="seeds"
                title="Seed Chances"
                value={B ? `Byes: 1–${B}` : undefined}
                info={<p>The chance of finishing as each seed, from the same simulations. Blank = never in {sims.toLocaleString()} simulated seasons.</p>}
              >
                <div className="pt-3">
                  <SeedHeatmap rows={oddsRows} playoffTeams={N} byes={B} myTeamId={myTeamId} simulations={sims} managerNames={managerNames} />
                </div>
              </SectionBar>
              <SectionBar
                id="trend"
                title="Odds Trend"
                info={history.length > 1 ? <p>After each week&apos;s results. Weeks before daily tracking began are reconstructed from results and points-per-game at the time.</p> : undefined}
              >
                <div className="pt-3">
                  <OddsTrendChart teams={view.standings.map((r) => ({ id: r.team.id, name: r.team.name, abbrev: r.team.abbrev }))} history={history} initial={initialTrend} byes={B} />
                </div>
              </SectionBar>
              {leverageWeek !== null && (
                <SectionBar
                  id="swing"
                  title={`Week ${leverageWeek} Swing`}
                  value={<MoreLink href="/playoffs?view=odds">See All</MoreLink>}
                  info={<p>How much each team&apos;s playoff odds move on its Week {leverageWeek} result: the odds with a win minus the odds with a loss, in points.</p>}
                >
                  <SwingList view={view} myTeamId={myTeamId} week={leverageWeek} />
                </SectionBar>
              )}
            </div>
          </>
        )}
        {!oddsMode && (
          <aside className="mt-6 min-w-0 space-y-6 xl:mt-0">
            <section id="picture" className="scroll-mt-3">
              <PlayoffPicture view={view} myTeamId={myTeamId} />
            </section>
            {showPrizes && <PayoutRace payouts={view.payouts} teams={new Map(view.standings.map((r) => [r.team.id, r.team]))} myTeamId={myTeamId} pot={pot} />}
          </aside>
        )}
      </div>

      <div className="mt-6 space-y-6">
        {!oddsMode && fullStandings}

        {oddsMode && !hasOdds && (
          <EmptyState title="Odds Haven't Been Calculated Yet">
            They refresh every morning once the season is under way{ctx.isCommish ? ", or run them now." : "."}
            {recompute && <div className="mt-3 flex justify-center">{recompute}</div>}
          </EmptyState>
        )}

        <div className="space-y-6 xl:grid xl:grid-cols-3 xl:items-start xl:gap-8 xl:space-y-0">
          {about}
          {more}
          {commissioner}
        </div>
      </div>
    </div>
  );
}
