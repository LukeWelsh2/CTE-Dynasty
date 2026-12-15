// Standings (Press Box; DESIGN.md §9.3) — "Where every team stands: seed, record, games back and the playoff line".
// The page name under the season line ("Through Week 11 · Playoffs start Week 15"), the Season menu (past seasons),
// the Standings tabs → the KPI trio with facts the rows don't show (Playoff Odds · Playoff Line · PF Rank) → the
// Overall / Divisions / All-Play switch → "Full Standings" (ⓘ how the standings and tiebreakers work, "All Odds"):
// ONE list of every team with its seed and clinch tag and the bye / playoff lines (phones: StandingsList with a column
// switcher; md+: the table) → a pointer to the bracket (the one "if the season ended today" view) → Prize Race →
// About These Standings → the commissioner's Recompute Odds.
// The playoff odds live on /playoffs?view=odds (the old ?view=odds here redirects there). URL: ?view=division |
// allplay (overall is the default) · ?season=YYYY.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { buttonClass, ButtonCard, Collapsible, EmptyState, menuItemClass, MoreLink, Note, PageHeader, SegmentedLinks, SummaryStrip, type SummaryItem } from "@/components/ui/core";
import { SectionBar } from "@/components/ui/fantasy";
import { ActionButton, Dropdown } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { getLeagueContext } from "@/lib/league";
import { db } from "@/lib/db";
import { IMPORT_SOURCE } from "@/lib/import/bundle";
import { divisionTiebreakChain } from "@/lib/standings";
import { loadStandingsView, settingsSummary } from "@/lib/playoffs/view";
import { tiebreakChainWords } from "@/lib/playoffs/tiebreak-notes";
import { roundHeading } from "@/lib/playoffs/structure";
import { pctText } from "@/lib/playoffs/odds-format";
import { recomputePlayoffOddsAction } from "@/lib/playoffs/actions";
import { regularSeasonLastWeek } from "@/lib/live/format";
import { seasonLine } from "@/lib/ui/words";
import { prizePot } from "@/lib/payouts";
import { fmtPts, ordinal } from "@/lib/utils";
import { fmtWhen, MarkerLegend, StandingsTabs } from "@/components/standings/bits";
import { AllPlayTable, DivisionTables, FullStandingsTable, gbText, phoneAllPlayRows, phoneDivisionGroups, phoneStandingsRows, standingsCuts } from "@/components/standings/standings-tables";
import { AllPlayList, DivisionStandingsLists, StandingsColumns, StandingsList } from "@/components/standings/standings-list";
import { playoffPathText } from "@/components/standings/playoff-picture";
import { PayoutRace } from "@/components/standings/payout-race";
import { LiveRefresh } from "@/components/standings/live-refresh";

const PAGE = PAGE_TITLES["/standings"];

export const metadata: Metadata = { title: PAGE.title };

type TableView = "overall" | "division" | "allplay";

const decided = (s: "clinched" | "eliminated" | null | undefined) => (s === "clinched" ? ("won" as const) : s === "eliminated" ? ("out" as const) : null);

export default async function StandingsPage({ searchParams }: { searchParams: Promise<{ view?: string; season?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const { settings } = ctx;
  const seasonParam = sp.season ? Number(sp.season) : undefined;
  // the playoff odds have one home: the bracket page's odds view (a past season's odds too)
  if (sp.view === "odds") redirect(`/playoffs?view=odds${seasonParam && seasonParam !== ctx.season ? `&season=${seasonParam}` : ""}`);
  const tz = settings.general.timezone;
  const showAllPlay = settings.standings.showAllPlayRecord !== false;
  const hasDivisions = settings.general.divisions.length > 0;
  const tableView: TableView = sp.view === "division" && hasDivisions ? "division" : sp.view === "allplay" && showAllPlay ? "allplay" : "overall";
  const view = await loadStandingsView(ctx, seasonParam);
  const past = view.season !== ctx.season;
  const leagueId = ctx.league.id;
  const hasOdds = view.odds.odds.size > 0;
  // weeks whose scores came over from the old site (one decimal per game): PF / PA can sit a few tenths off its totals
  const imported = await db.matchup.aggregate({ where: { leagueId, season: view.season, source: IMPORT_SOURCE }, _max: { week: true } });
  const importedThrough = imported._max.week;
  const myTeamId = ctx.myTeam?.id ?? null;
  const N = view.schedule.plan.teams;
  const B = view.schedule.plan.byes;
  const latest = view.odds.latest;
  const qs = (v: TableView, season = view.season) => {
    const p = new URLSearchParams();
    if (v !== "overall") p.set("view", v);
    if (season !== ctx.season) p.set("season", String(season));
    const s = p.toString();
    return `/standings${s ? `?${s}` : ""}`;
  };
  const oddsHref = `/playoffs?view=odds${past ? `&season=${view.season}` : ""}`;
  const noGames = view.standings.every((r) => r.wins + r.losses + r.ties === 0);

  // ── the season line (I-046): "Through Week 11 · Playoffs start Week 15", the playoff round, or the past season ──
  const roundIdx = view.schedule.roundWeeks.findIndex((ws) => ws.includes(ctx.week));
  const kicker =
    !past && noGames && ctx.week >= settings.general.firstWeek && !view.playoffsStarted
      ? `No games played yet${N > 0 ? ` · Playoffs start Week ${view.schedule.firstWeek}` : ""}`
      : seasonLine(
          {
            season: view.season,
            phase: ctx.league.phase,
            week: ctx.week,
            firstWeek: settings.general.firstWeek,
            lastRegularWeek: regularSeasonLastWeek(settings),
            playoffStartWeek: view.schedule.firstWeek,
            playoffTeams: N,
            roundName: roundIdx >= 0 ? roundHeading(roundIdx + 1, view.schedule.plan.rounds) : null,
            lastWeek: view.schedule.lastWeek,
            throughWeek: view.lastFinalWeek || undefined,
            past,
          },
          "standings",
        );

  // ── the Season menu (I-068): past seasons' final standings, under the page name ──
  const seasonMenu =
    view.seasons.length > 1 ? (
      <Dropdown
        align="right"
        menuLabel="Season"
        trigger={
          <button type="button" className={buttonClass("secondary", "sm")}>
            {view.season} Season
            <Icon name="chevronDown" size={12} />
          </button>
        }
      >
        {view.seasons.map((s) => (
          <Link key={s} href={qs(tableView, s)} role="menuitem" aria-current={s === view.season ? "page" : undefined} className={menuItemClass}>
            <span className="flex-1">{s} Season</span>
            {s === view.season && <Icon name="check" size={15} className="text-accent" />}
          </Link>
        ))}
      </Dropdown>
    ) : null;

  const header = (
    <>
      <LiveRefresh leagueId={leagueId} scoreTicks throttleMs={60_000} />
      <PageHeader title={PAGE.title} kicker={kicker} actions={seasonMenu} nav={<StandingsTabs active="standings" showPower={settings.standings.showPowerRankings} />} />
    </>
  );

  if (view.standings.length === 0)
    return (
      <div>
        {header}
        <EmptyState title="No Teams Yet">Standings appear once the commissioner adds teams and the schedule is set.</EmptyState>
      </div>
    );

  const recompute =
    ctx.isCommish && !past ? (
      <ActionButton action={recomputePlayoffOddsAction} variant="secondary" size="sm" title="Advance the bracket if a round is final, then re-run the simulations">
        <RefreshCw size={15} aria-hidden /> Recompute Odds
      </ActionButton>
    ) : null;

  // ── the KPI trio (I-067): facts the rows don't show — my playoff odds (before the first run: the weeks left), where I
  //    sit against the playoff line (or my clinch status) and my points-for rank. My seed, record and games back are
  //    in my bold row. ──
  const mine = myTeamId ? view.standings.find((r) => r.team.id === myTeamId) : undefined;
  const summary: SummaryItem[] = [];
  if (mine && !past && !noGames) {
    const myOdds = view.odds.odds.get(mine.team.id);
    const myClinch = view.clinch.get(mine.team.id);
    const prev = view.odds.previous.get(mine.team.id);
    const move = myOdds && prev && view.odds.previousThrough ? Math.round((myOdds.playoffPct - prev.playoffPct) * 100) : 0;
    if (myOdds)
      summary.push({
        label: "Playoff Odds",
        value: pctText(myOdds.playoffPct, decided(myClinch?.playoffs)),
        tone: myClinch?.playoffs === "clinched" ? "good" : undefined,
        // the trio's sub-lines stay within ~17 characters (one line in a 360px phone's third)
        sub: move
          ? `${move > 0 ? "Up" : "Down"} ${Math.abs(move)} ${view.odds.previousThrough === (view.odds.latestThrough ?? 0) - 1 ? "this week" : `since Wk ${view.odds.previousThrough}`}`
          : `After Week ${view.odds.latestThrough ?? view.lastFinalWeek}`,
        href: oddsHref,
        title: "Chance to make the playoffs (every team's odds: All Odds)",
      });
    else if (!view.playoffsStarted) summary.push({ label: "Weeks Left", value: String(view.remainingWeeks), sub: "Regular season", title: "Regular-season weeks still to play" });
    // the playoff line: my clinch status once it's decided; otherwise, when seeds follow the standings order, the games
    // I'm above the first team out (seeded) or behind the last seed (not seeded). Division, points and conference
    // places make the line differ by team: then where I sit today.
    const seed = view.seedOf.get(mine.team.id) ?? null;
    const seeded = seed !== null && seed <= N;
    const plainSeeding = settings.playoffs.seeding === "RECORD" && !settings.playoffs.divisionWinnersQualify && !(settings.playoffs.wildcardsByPoints > 0);
    const lineTeam = seeded ? view.standings.find((r) => !view.seedOf.has(r.team.id)) : view.standings.find((r) => r.team.id === view.seeds[N - 1]);
    if (myClinch?.playoffs === "clinched") summary.push({ label: "Playoff Line", value: "Clinched", tone: "good", sub: myClinch.bye === "clinched" ? "A first-round bye" : "A playoff spot" });
    else if (myClinch?.playoffs === "eliminated") summary.push({ label: "Playoff Line", value: "Out", sub: "Eliminated" });
    else if (N > 0 && plainSeeding && lineTeam) {
      const games = seeded ? (mine.wins - lineTeam.wins + (lineTeam.losses - mine.losses)) / 2 : (lineTeam.wins - mine.wins + (mine.losses - lineTeam.losses)) / 2;
      summary.push({
        label: "Playoff Line",
        value: games <= 0 ? "Tied" : `${seeded ? "+" : "−"}${gbText(games)}`,
        sub: games <= 0 ? (seeded ? "In on tiebreaks" : "Out on tiebreaks") : `${games === 1 ? "Game" : "Games"} ${seeded ? "ahead" : "behind"}`,
        title: seeded ? `Games ahead of ${lineTeam.team.name}, the first team out` : `Games behind ${lineTeam.team.name}, the last seed`,
      });
    } else if (N > 0) summary.push({ label: "Playoff Line", value: seeded ? "In" : "Out", sub: seeded ? "Seeded today" : "Not seeded today" });
    const pfRank = 1 + view.standings.filter((r) => r.pointsFor > mine.pointsFor).length;
    summary.push({ label: "PF Rank", value: ordinal(pfRank), sub: `Of ${view.standings.length} teams`, title: `Points for: ${fmtPts(mine.pointsFor)}` });
  }

  // ── the Full Standings ⓘ (I-049: the tiebreakers moved here from Playoff Spots) ──
  const tiebreakers = settings.standings.tiebreakers;
  const chain = tiebreakChainWords(tiebreakers);
  const divisionChain = divisionTiebreakChain(settings);
  const divisionWords = hasDivisions && divisionChain.join() !== tiebreakers.join() ? tiebreakChainWords(divisionChain).steps : null;
  const usesH2H = tiebreakers.includes("H2H") || (hasDivisions && divisionChain.includes("H2H"));
  const sims = latest?.simulations ?? 0;
  const through = view.odds.latestThrough ?? view.lastFinalWeek;
  const info = (
    <>
      <p>
        {N > 0 ? (
          <>
            The top {N} make the playoffs
            {B > 0 ? (
              <>
                ; seeds 1–{B} get a first-round bye (they skip the {roundHeading(1, view.schedule.plan.rounds)})
              </>
            ) : null}
            . The <b>seed</b> and the bye and playoff lines show where each team would land if the season ended today.{" "}
          </>
        ) : null}
        <b>Clinched</b>: a playoff spot (or a bye) is locked; <b>Eliminated</b>: out of contention. <b>GB</b> is games behind the leader.
      </p>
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
        {hasOdds ? ` Playoff % comes from ${sims.toLocaleString()} simulations of the rest of the season, through Week ${through}; every team's odds are on All Odds.` : ""}
      </p>
      {tableView === "allplay" && (
        <p>
          <b>Luck</b> compares actual head-to-head wins with the wins the all-play rate predicts.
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
        Once a step separates teams, any still tied start the list again. A dotted rank marks a tie: hover it (or open the row on a phone) to see why.
      </p>
      {hasDivisions && (
        <p>
          <b>Within a division</b>: {divisionWords ? `win percentage, then ${divisionWords.map((s) => s.toLowerCase()).join(", then ")}` : "the same steps"}, among the division&apos;s teams only; if
          still tied, the overall order decides.
        </p>
      )}
    </>
  );

  // ── Full Standings: the one list ──
  const tableViews = [
    { key: "overall", label: "Overall", href: qs("overall") },
    ...(hasDivisions ? [{ key: "division", label: "Divisions", href: qs("division") }] : []),
    ...(showAllPlay ? [{ key: "allplay", label: "All-Play", href: qs("allplay") }] : []),
  ];
  const cuts = standingsCuts(view);
  const fullStandings = (
    <SectionBar
      id="full"
      title={tableView === "division" ? "Division Standings" : tableView === "allplay" ? "All-Play Standings" : "Full Standings"}
      info={info}
      infoTitle="How the Standings Work"
      value={N > 0 && (!past || hasOdds) ? <MoreLink href={oddsHref}>All Odds</MoreLink> : undefined}
      className="scroll-mt-3"
    >
      <div className="pt-2">
        {tableView === "overall" && (
          <>
            <div className="md:hidden">
              <StandingsList rows={phoneStandingsRows(view, settings, myTeamId)} playoffAfter={cuts.playoffAfter} byeAfter={cuts.byeAfter} hasOdds={hasOdds} />
            </div>
            <div className="hidden md:block">
              <StandingsColumns>
                <FullStandingsTable view={view} settings={settings} myTeamId={myTeamId} />
              </StandingsColumns>
            </div>
          </>
        )}
        {tableView === "division" && (
          <>
            <div className="md:hidden">
              <DivisionStandingsLists groups={phoneDivisionGroups(view, settings, myTeamId)} hasOdds={hasOdds} />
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
      </div>
    </SectionBar>
  );

  // ── the pointer to the bracket (I-049 / I-070): the one "if the season ended today" view ──
  const reseed = !!settings.playoffs.reseed;
  const path = !past && !view.playoffsStarted ? playoffPathText(view, myTeamId, reseed) : null;
  const pointer =
    !past && N >= 2 ? (
      <ButtonCard
        href="/playoffs"
        icon={<Icon name="trophy" size={20} />}
        title={view.playoffsStarted ? "Playoff Bracket" : "If the Season Ended Today"}
        subtitle={view.playoffsStarted ? "Every round, the scores and the title odds" : path ? `Your path: ${path}` : "Seeds, byes and the first-round games"}
      />
    ) : null;

  const about = (
    <SectionBar title="About These Standings" id="about" sticky={false}>
      <div className="divide-y divide-line">
        {latest && (
          <Collapsible summary="Playoff Odds" meta={fmtWhen(latest.computedAt, tz)}>
            <p className="text-footnote text-muted">
              From {latest.simulations.toLocaleString()} simulated seasons using projected optimal lineups · updated {fmtWhen(latest.computedAt, tz)}. They refresh every morning while the season is
              under way.
            </p>
          </Collapsible>
        )}
        <Collapsible summary="Legend">
          <MarkerLegend />
        </Collapsible>
        {importedThrough ? (
          <Collapsible summary="Imported Points" meta={`Wk 1–${importedThrough}`}>
            <p className="text-footnote text-muted">
              Weeks 1–{importedThrough} were imported from the old site, which shows each score to one decimal. Points for and against can differ from the old site&apos;s totals by a few tenths;
              records and the standings order are exact.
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

  const commissioner = recompute ? (
    <SectionBar title="Commissioner" id="commissioner" sticky={false}>
      <div className="flex flex-wrap items-center gap-3 py-3">
        {recompute}
        <span className="text-footnote text-muted">{latest ? `Last run ${fmtWhen(latest.computedAt, tz)}` : "The odds are calculated each morning; the first run hasn't happened yet."}</span>
      </div>
    </SectionBar>
  ) : null;

  const pot = prizePot(settings.general, view.standings.length) || undefined;
  const showPrizes = view.payouts.some((p) => p.award && p.award !== "CUSTOM");

  return (
    <div>
      {header}
      {summary.length > 0 && <SummaryStrip items={summary} className="mb-4" />}
      {noGames && <Note className="mb-4 px-0">No games are final yet: records, points and the playoff race fill in after Week {settings.general.firstWeek}.</Note>}
      {tableViews.length > 1 && <SegmentedLinks variant="switch" full ariaLabel="Standings view" active={tableView} scroll={false} options={tableViews} className="mb-4 md:max-w-sm" />}
      {fullStandings}
      <div className="mt-6 space-y-6 xl:grid xl:grid-cols-3 xl:items-start xl:gap-8 xl:space-y-0">
        {(pointer || showPrizes) && (
          <div className="min-w-0 space-y-6">
            {pointer}
            {showPrizes && <PayoutRace payouts={view.payouts} teams={new Map(view.standings.map((r) => [r.team.id, r.team]))} myTeamId={myTeamId} pot={pot} />}
          </div>
        )}
        {about}
        {commissioner}
      </div>
    </div>
  );
}
