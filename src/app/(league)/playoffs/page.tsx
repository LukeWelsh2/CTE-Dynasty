// Playoff Bracket (bracket-spec §2; REF/56, 56b, 57): the large title, the state line and a seed note, one segment
// per bracket the league runs (bracketSegments: Championship, the side brackets, Placement Games), the bracket tree
// (a tap opens the game sheet), the bracket's rules note, Last Place Odds on the Toilet Bowl, and Championship Odds.
// ?view=odds keeps the Monte Carlo pieces (every team's playoff / bye / title odds with the leverage swing, the seed
// heat map and the odds trend). Commissioners get Advance Bracket, Recompute Odds and Set Seeds.
import type { Metadata } from "next";
import { RefreshCw, StepForward } from "lucide-react";
import { ButtonCard, Chip, EmptyState, Note, PageHeader, SegmentedLinks, TabLinks, TeamName } from "@/components/ui/core";
import { ActionButton } from "@/components/ui/client";
import { SectionBar } from "@/components/ui/fantasy";
import { SectionHeader, SummaryStrip, type SummaryItem } from "@/components/ui/viz";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { db } from "@/lib/db";
import { managerFirstNameMap, placeholderLabel, TEAM_MANAGER_SELECT } from "@/lib/manager-label";
import { loadOdds, loadOddsHistory, loadPlayoffsView, loadStandingsView, settingsSummary, type BracketView, type PlayoffsView } from "@/lib/playoffs/view";
import { advanceBracketAction, recomputePlayoffOddsAction } from "@/lib/playoffs/actions";
import { bracketPlan, bracketSegments, bracketStateLine, pickSegment, reseedNote, segmentsFit, type BracketSegment } from "@/lib/playoffs/structure";
import { ODDS_STYLE } from "@/lib/playoffs/odds-format";
import { beatsFromWeekly, bracketOutcomeOdds } from "@/lib/sim/bracket-outcome";
import { slotBasedSd } from "@/lib/sim/inputs";
import type { LeagueSettings } from "@/lib/settings/schema";
import { fmtProb, fmtWhen, MarkerLegend } from "@/components/standings/bits";
import { BracketBoard, type BoardNode, type BoardTeam } from "@/components/standings/bracket";
import { ChampionshipOdds, ChampionshipOddsInfo, championshipRows, LastPlaceOdds, titleExits, titleFinish, type ChampTeam, type LastPlaceRow } from "@/components/standings/championship-odds";
import { hubViewOf } from "@/components/standings/bracket-preview";
import { OddsTable, phoneOddsRows, SeedHeatmap, type OddsRow } from "@/components/standings/odds-table";
import { OddsList } from "@/components/standings/odds-list";
import { OddsTrendChart } from "@/components/standings/odds-trend-chart";
import { LiveRefresh } from "@/components/standings/live-refresh";
import { SeedEditor } from "@/components/standings/seed-editor";
import { ordinal, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Playoff Bracket" };

const rec = (w: number, l: number, t = 0) => (t ? `${w}–${l}–${t}` : `${w}–${l}`);

/** The rules note under a bracket (settings only; never a fixed count). */
function rulesNote(settings: LeagueSettings, view: PlayoffsView, b: BracketView, seg: BracketSegment): React.ReactNode {
  const p = settings.playoffs;
  const playoffTeams = view.schedule.plan.teams;
  if (seg.kind === "WINNERS") {
    const fixed = p.reseed ? null : reseedNote(bracketPlan(playoffTeams), false);
    return (
      <>
        {settingsSummary(settings, view.schedule)}
        {fixed ? ` · ${fixed}` : ""}.
        {view.settingsByesDiffer && ` A ${playoffTeams}-team bracket gives exactly ${view.schedule.plan.byes} first-round ${view.schedule.plan.byes === 1 ? "bye" : "byes"}.`}
        {view.medianGame && " The league-median game continues in the playoffs; it doesn't decide who advances (each team's result is in the game sheet)."}
      </>
    );
  }
  if (seg.kind === "PLACEMENT") {
    return (
      <>
        {view.placementNote ? `${view.placementNote.replace(/^./, (c) => c.toUpperCase())}.` : null}
        {seg.picks &&
          ` They play for rookie picks ${seg.picks[0]}–${seg.picks[1]}: 5th place gets the ${p.rookieBracketWinnerBestPick ? "first" : "last"} of them. The final four pick last, in reverse order of finish.`}
      </>
    );
  }
  if (b.picks) {
    return (
      <>
        {b.teamCount} teams play for rookie draft picks {b.picks[0]}–{b.picks[1]}. Seeds go to the worst regular-season record first, then the fewest points for. Winners advance
        {b.rounds.length >= 2 && b.teamCount >= 4 ? "; the semifinal losers play for 3rd place" : ""}. The final order sets the picks, best finish {p.rookieBracketWinnerBestPick ? "first" : "last"}: the
        winner gets pick {p.rookieBracketWinnerBestPick ? b.picks[0] : b.picks[1]}.
      </>
    );
  }
  if (b.kind === "CONSOLATION") return `${b.teamCount} teams · winners advance · the winner finishes ${ordinal(playoffTeams + 1)}.`;
  const lastName = settings.niche.lastPlaceTrophyName?.trim() || null;
  const rule = settings.niche.lastPlaceDeterminedBy;
  return (
    <>
      {b.teamCount} teams · the loser of each game advances;{" "}
      {rule === "TOILET_BOWL_LOSER"
        ? `the last one standing finishes last${lastName && settings.niche.tacoTrophy ? ` and takes ${lastName}` : ""}.`
        : `last place goes to the ${rule === "POINTS_FOR" ? "fewest regular-season points for" : "worst regular-season record"} (league rules).`}
    </>
  );
}

export default async function PlayoffsPage({ searchParams }: { searchParams: Promise<{ bracket?: string; view?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const { settings, season } = ctx;
  const leagueId = ctx.league.id;
  const odds = await loadOdds(leagueId, season);
  const oddsView = sp.view === "odds";
  const [view, standings, history, owners] = await Promise.all([
    loadPlayoffsView(ctx, odds),
    loadStandingsView(ctx),
    oddsView ? loadOddsHistory(leagueId, season) : Promise.resolve([]),
    db.team.findMany({ where: { leagueId }, select: { id: true, ...TEAM_MANAGER_SELECT } }),
  ]);
  const myTeamId = ctx.myTeam?.id ?? null;
  const tz = settings.general.timezone;
  // the manager line under a team (bracket sheet, odds rows): the owner, else the imported league's manager to invite
  const ownerOf = new Map(owners.map((o) => [o.id, o.owner?.name ?? placeholderLabel(o)]));
  // teamId → manager first name, for the plain-string tooltips (rendered names use <TeamName>, which reads the shell's map)
  const managerNames = managerFirstNameMap(owners);
  const recompute = ctx.isCommish ? (
    <ActionButton action={recomputePlayoffOddsAction} variant="secondary" size="sm" title="Advance the bracket if a round is final, then re-run the simulations">
      <RefreshCw size={15} aria-hidden /> Recompute Odds
    </ActionButton>
  ) : null;

  if (!view) {
    return (
      <div>
        <PageHeader title="Playoff Bracket" shortTitle="Bracket" />
        <EmptyState icon={<Icon name="trophy" size={22} />} title="No Bracket Yet">
          The playoff bracket appears once the league has at least two teams.
        </EmptyState>
      </div>
    );
  }

  // ── shared facts ──
  const recordOf = new Map(standings.standings.map((r) => [r.team.id, rec(r.wins, r.losses, r.ties)]));
  const rankOf = new Map(standings.standings.map((r) => [r.team.id, r.rank]));
  const bracketSeed = new Map(view.stored.winners.map((e) => [e.teamId, e.displaySeed]));
  const seedOf = new Map<string, number | null>([...view.teams.keys()].map((id) => [id, view.mode === "LIVE" ? (bracketSeed.get(id) ?? null) : (standings.seedOf.get(id) ?? null)]));
  const teams: Record<string, BoardTeam> = Object.fromEntries(
    [...view.teams.values()].map((t) => [
      t.id,
      { id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor, record: recordOf.get(t.id) ?? "", owner: ownerOf.get(t.id) ?? null },
    ]),
  );
  const champTeams: ChampTeam[] = [...view.teams.values()].map((t) => ({ id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor }));
  const hub = hubViewOf(view);
  const state = bracketStateLine(hub, standings.lastFinalWeek);
  const live = view.liveGames > 0;
  const latest = odds.latest;
  const regularEndWeek = settings.general.firstWeek + settings.general.regularSeasonWeeks - 1;
  // Under the state line: only what changes the bracket (a commissioner's seeds). How seeding works today goes in the
  // footnote at the end of the page (bracket-spec §2.8).
  const seedNote = view.mode === "LIVE" && view.stored.manual ? "Seeds were set by the commissioner." : null;
  const seedingFootnote =
    view.mode === "PROJECTED"
      ? standings.gamesLeft
        ? ` Seeds come from today's standings; the bracket locks when Week ${regularEndWeek} is final.`
        : " Seeds come from the final standings; the bracket is created as the playoffs begin."
      : "";

  const stateLine = (
    <span className="flex min-w-0 items-center gap-1.5">
      {state.kind === "live" && live && <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-live-dot" />}
      {state.kind === "champion" && <Icon name="trophy" size={16} filled className="shrink-0 text-gold" />}
      {state.kind === "champion" && view.champion ? (
        // "Champion · Avery - Gridiron Gang": the first name never truncates, the team name does
        <span className="flex min-w-0 items-baseline">
          <span className="shrink-0 whitespace-pre">{state.text}</span>
          <TeamName team={view.champion} className="font-bold text-ink" />
        </span>
      ) : (
        <span className="min-w-0 truncate">
          {state.text}
          {state.strong && <b className="font-bold text-ink">{state.strong}</b>}
        </span>
      )}
    </span>
  );
  const subtitle = (
    <>
      {stateLine}
      {seedNote && <span className="mt-1 block text-footnote text-muted">{seedNote}</span>}
    </>
  );

  // ── Monte Carlo odds rows (the odds sub-view and Championship Odds) ──
  const rows: OddsRow[] = [];
  for (const o of odds.odds.values()) {
    const team = view.teams.get(o.teamId);
    if (!team) continue;
    const clinch = standings.clinch.get(o.teamId) ?? o.clinch ?? null;
    rows.push({ team, owner: ownerOf.get(o.teamId) ?? null, odds: { ...o, marker: standings.markers.get(o.teamId) ?? o.marker }, prev: odds.previous.get(o.teamId) ?? null, clinch });
  }
  const playoffTeams = view.schedule.plan.teams;
  const hasRemaining = standings.gamesLeft > 0;
  const leverageWeek = hasRemaining ? standings.lastFinalWeek + 1 : null;

  const commissioner = ctx.isCommish ? (
    <SectionBar title="Commissioner" id="commissioner">
      <div className="flex flex-wrap items-center gap-2 py-3">
        <ActionButton action={advanceBracketAction} variant="secondary" size="sm" title="Create the bracket after the regular season, or seed the next round once a round is final">
          <StepForward size={15} aria-hidden /> Advance Bracket
        </ActionButton>
        {recompute}
        {view.seeding && <SeedEditor seeding={view.seeding} byes={view.schedule.plan.byes} compact />}
      </div>
      {view.seeding && !view.seeding.open && <Note className="pt-0">{view.seeding.reason}</Note>}
      {view.seeding?.open && <Note className="pt-0">{view.seeding.manual ? "Seeds were set by you." : "Seeds follow the standings."} You can change them until the first playoff kickoff.</Note>}
    </SectionBar>
  ) : null;

  // ───────────────────────── ?view=odds: the Monte Carlo pieces ─────────────────────────
  if (oddsView) {
    const myRow = myTeamId ? rows.find((r) => r.team.id === myTeamId) : undefined;
    const mySeed = myTeamId ? (standings.seedOf.get(myTeamId) ?? null) : null;
    const summary: SummaryItem[] = myRow
      ? [
          { label: "Playoffs", value: fmtProb(myRow.odds.playoffPct, myRow.clinch?.playoffs), tone: myRow.clinch?.playoffs === "clinched" ? "good" : undefined },
          view.schedule.plan.byes > 0
            ? { label: "Bye", value: fmtProb(myRow.odds.byePct, myRow.clinch?.bye) }
            : { label: "Final", value: fmtProb(myRow.odds.finalsPct, myRow.clinch?.playoffs === "eliminated" ? "eliminated" : null) },
          { label: "Title", value: fmtProb(myRow.odds.champPct, myRow.clinch?.playoffs === "eliminated" ? "eliminated" : null) },
          { label: "Seed", value: mySeed ? (standings.seedLabel.get(myTeamId!) ?? `#${mySeed}`) : "—", sub: view.mode === "LIVE" ? "locked" : "today" },
        ]
      : [];
    const showDivision = settings.general.divisions.length > 0 && rows.some((r) => r.team.division);
    const initialTrend = [myTeamId, ...[...rows].sort((a, b) => b.odds.champPct - a.odds.champPct).map((r) => r.team.id)].filter((x, i, a): x is string => !!x && a.indexOf(x) === i).slice(0, 3);
    return (
      <div className="space-y-6">
        <LiveRefresh leagueId={leagueId} scoreTicks={live} />
        <div>
          <PageHeader title="Playoff Bracket" shortTitle="Bracket" subtitle={subtitle} className="mb-3" />
          <Chip href="/playoffs" size="sm" icon={<Icon name="chevronLeft" size={13} />}>
            Bracket
          </Chip>
        </div>
        {summary.length > 0 && <SummaryStrip items={summary} />}
        <SectionBar
          id="all-odds"
          title="All Playoff Odds"
          value={latest ? `${latest.simulations.toLocaleString()} sims · ${timeAgo(latest.computedAt)}` : undefined}
          info={
            <>
              <p>
                Each simulation plays out the rest of the regular season and the bracket. Weekly team scores come from each roster&apos;s optimal projected lineup (current injuries removed),
                with week-to-week noise, league-wide high/low weeks and uncertainty in each team&apos;s true strength. Ties use this league&apos;s tiebreakers and seeding rules.
              </p>
              {latest && (
                <p>
                  Last run {fmtWhen(latest.computedAt, tz)}
                  {odds.previousThrough ? ` · ▲▼ compare with the odds after Week ${odds.previousThrough}` : ""}.
                </p>
              )}
              {hasRemaining && leverageWeek !== null && <p>Week {leverageWeek} swing = playoff odds with a win minus odds with a loss.</p>}
              <MarkerLegend />
            </>
          }
          infoTitle="All Playoff Odds"
        >
          {rows.length ? (
            <>
              <div className="pt-2 md:hidden">
                <OddsList rows={phoneOddsRows(rows, myTeamId, showDivision, hasRemaining, leverageWeek)} swingLabel={hasRemaining && leverageWeek !== null ? `Wk ${leverageWeek} Swing` : null} hasRemaining={hasRemaining} />
              </div>
              <div className="hidden md:block">
                <OddsTable rows={rows} myTeamId={myTeamId} showDivision={showDivision} hasRemaining={hasRemaining} leverageWeek={leverageWeek} />
              </div>
            </>
          ) : (
            <EmptyState title="Odds Haven't Been Calculated Yet">
              They refresh every morning once the season is under way{ctx.isCommish ? " — or run them now." : "."}
              {recompute && <div className="mt-3 flex justify-center">{recompute}</div>}
            </EmptyState>
          )}
        </SectionBar>
        {rows.length > 0 && (
          <SectionBar
            id="seeds"
            title="Seed Chances"
            value={view.schedule.plan.byes ? `Byes: 1–${view.schedule.plan.byes}` : undefined}
            info={<p>The chance of finishing as each seed, from the same simulations. Blank = never in {(latest?.simulations ?? 0).toLocaleString()} simulated seasons.</p>}
          >
            <div className="pt-3">
              <SeedHeatmap rows={rows} playoffTeams={playoffTeams} byes={view.schedule.plan.byes} myTeamId={myTeamId} simulations={latest?.simulations ?? 0} managerNames={managerNames} />
            </div>
          </SectionBar>
        )}
        {rows.length > 0 && (
          <SectionBar id="trend" title="Odds Trend" info={history.length > 1 ? <p>After each week&apos;s results. Weeks before daily tracking began are reconstructed from results and points-per-game at the time.</p> : undefined}>
            <div className="pt-3">
              <OddsTrendChart teams={[...view.teams.values()].map((t) => ({ id: t.id, name: t.name, abbrev: t.abbrev }))} history={history} initial={initialTrend} byes={view.schedule.plan.byes} />
            </div>
          </SectionBar>
        )}
        {commissioner}
      </div>
    );
  }

  // ───────────────────────── the bracket ─────────────────────────
  const segments = bracketSegments(settings, { brackets: view.brackets, placement: view.placement, teamCount: view.teams.size, playoffTeams });
  const seg = pickSegment(segments, sp.bracket)!;
  const bracket = seg.kind === "PLACEMENT" ? view.placement! : view.brackets.find((b) => b.kind === seg.kind)!;
  const href = (s: BracketSegment) => (s.kind === "WINNERS" ? "/playoffs" : `/playoffs?bracket=${s.key}`);
  const segControl =
    segments.length < 2 ? null : segmentsFit(segments.map((s) => s.short)) ? (
      <SegmentedLinks
        full
        ariaLabel="Brackets"
        active={seg.key}
        scroll={false}
        className="[&_.segmented-item]:px-1.5"
        options={segments.map((s) => ({ key: s.key, label: s.short, href: href(s), title: s.label !== s.short ? s.label : undefined }))}
      />
    ) : (
      <TabLinks className="mb-0" active={seg.key} tabs={segments.map((s) => ({ key: s.key, label: s.label, href: href(s) }))} />
    );
  const lastName = settings.niche.lastPlaceTrophyName?.trim() || null;
  const node: BoardNode | null =
    bracket.kind === "WINNERS"
      ? { label: "Champion", gold: true, trophy: true }
      : bracket.kind === "PLACEMENT"
        ? // the placement games' shape (settings.playoffs.placementGames): only a 7th place game → its winner node says so
          { label: bracket.rounds.at(-1)?.heading === "7th Place" ? "7th Place" : "5th Place", gold: false, trophy: false }
        : bracket.kind === "TOILET" && !bracket.picks
          ? { label: "Last Place", gold: false, trophy: true, trophyName: settings.niche.tacoTrophy ? lastName : null }
          : { label: "Winner", gold: false, trophy: true };

  // Championship Odds
  const eliminated = new Set([...standings.clinch.entries()].filter(([, c]) => c.playoffs === "eliminated").map(([id]) => id));
  const exits = titleExits(view, eliminated, [...view.teams.keys()]);
  const finish = titleFinish(view, seedOf);
  const champ = championshipRows({
    teams: champTeams,
    odds: new Map([...odds.odds.values()].map((o) => [o.teamId, o.champPct])),
    prev: new Map([...odds.previous.values()].map((o) => [o.teamId, o.champPct])),
    myTeamId,
    seedOf,
    rankOf,
    recordOf,
    markerOf: new Map([...view.teams.keys()].map((id) => [id, standings.markers.get(id) ?? null])),
    exitOf: exits,
    finish,
    championId: view.champion?.id ?? null,
    finalName: "Championship",
  });
  const asOf = live ? (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-live-dot" />
      Live
    </span>
  ) : odds.latestThrough ? (
    `After Week ${odds.latestThrough}`
  ) : null;

  // Last Place Odds (the Toilet Bowl: the loser of each game advances, the last one standing finishes last)
  let lastPlace: { rows: LastPlaceRow[]; info: React.ReactNode } | null = null;
  if (bracket.kind === "TOILET" && !bracket.picks && bracket.loserAdvances) {
    const rule = settings.niche.lastPlaceDeterminedBy;
    const punish = settings.niche.lastPlacePunishment?.trim();
    const entries = new Set(view.stored.sides.find((s) => s.kind === "TOILET")?.entries.map((e) => e.teamId) ?? []);
    let chance = new Map<string, number>();
    if (rule === "TOILET_BOWL_LOSER") {
      const means = new Map([...odds.odds.values()].map((o) => [o.teamId, o.weeklyMean]));
      chance = bracketOutcomeOdds(
        bracket.rounds.map((rd) => ({
          weeks: rd.weeks.length || 1,
          games: rd.games
            .filter((g) => !(rd === bracket.rounds[bracket.rounds.length - 1] && g.slot > 1))
            .map((g) => ({
              slot: g.slot,
              bye: g.bye,
              status: g.status,
              home: { teamId: g.home.team?.id ?? null, winProb: g.status === "LIVE" || g.status === "UPCOMING" ? g.home.winProb : null, won: g.home.won, lost: g.home.lost },
              away: { teamId: g.away.team?.id ?? null, winProb: g.status === "LIVE" || g.status === "UPCOMING" ? g.away.winProb : null, won: g.away.won, lost: g.away.lost },
            })),
        })),
        beatsFromWeekly(means, slotBasedSd(settings)),
        { loserAdvances: true },
      );
    } else if (rule === "REGULAR_SEASON_RECORD" && view.mode === "PROJECTED") {
      for (const o of odds.odds.values()) if (entries.has(o.teamId)) chance.set(o.teamId, o.lastPct);
    }
    const decidedId = bracket.winner?.id ?? null;
    if (chance.size || decidedId) {
      const lr: LastPlaceRow[] = [...entries]
        .map((id) => view.teams.get(id))
        .filter((t): t is NonNullable<typeof t> => !!t)
        .map((t) => ({
          team: { id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor },
          p: chance.get(t.id) ?? 0,
          mine: t.id === myTeamId,
          record: recordOf.get(t.id) ?? "",
          last: rule === "TOILET_BOWL_LOSER" && decidedId === t.id,
          decided: rule === "TOILET_BOWL_LOSER" && !!decidedId,
        }))
        .sort((a, b) => Number(b.last) - Number(a.last) || b.p - a.p);
      lastPlace = {
        rows: lr,
        info: (
          <>
            <p>
              {rule === "TOILET_BOWL_LOSER"
                ? `The team that loses the Toilet Bowl finishes last${lastName && settings.niche.tacoTrophy ? ` and takes ${lastName}` : ""}.`
                : "Last place goes to the worst regular-season record."}
              {punish ? ` ${punish}` : ""}
            </p>
            <p>
              {rule === "TOILET_BOWL_LOSER"
                ? `Each game's chance comes from the teams' weekly scoring (a game being played uses its live chance)${view.mode === "PROJECTED" ? "; the pairings are the ones if the season ended today" : ""}. Just for fun.`
                : "From the same simulations as the playoff odds. Just for fun."}
            </p>
          </>
        ),
      };
    }
  }

  const oddsInfo = <ChampionshipOddsInfo style={ODDS_STYLE} simulations={latest?.simulations ?? null} previousThrough={odds.previousThrough} bracketMode={view.mode === "LIVE"} />;

  return (
    // desktop: one centred reading column (the board fits 720; the lists and the segmented control don't stretch to 1400)
    <div className="lg:mx-auto lg:max-w-3xl">
      <LiveRefresh leagueId={leagueId} scoreTicks={live} />
      <PageHeader title="Playoff Bracket" shortTitle="Bracket" subtitle={subtitle} className="mb-4 sm:mb-4" />
      {segControl && <div className="mb-4">{segControl}</div>}
      <BracketBoard
        key={seg.key}
        bracket={bracket}
        third={seg.kind === "WINNERS" ? view.third : null}
        name={seg.label}
        node={node}
        teams={teams}
        myTeamId={myTeamId}
        decimals={settings.scoring.decimals ?? 2}
        tz={tz}
        reseed={view.stored.reseed}
      />
      <div className="mt-8 space-y-8">
        {lastPlace && <LastPlaceOdds rows={lastPlace.rows} trophyName={settings.niche.tacoTrophy ? lastName : null} info={lastPlace.info} />}
        {(odds.odds.size > 0 || view.champion) && champ.main.length + champ.out.length > 0 ? (
          <ChampionshipOdds main={champ.main} out={champ.out} asOf={asOf} info={oddsInfo} compareWhen={odds.previousThrough ? `after Week ${odds.previousThrough}` : null} />
        ) : (
          <section aria-labelledby="odds">
            <SectionHeader id="odds" title="Championship Odds" info={oddsInfo} infoTitle="About the odds" className="mb-0" />
            <EmptyState title="Odds Haven't Been Calculated Yet">
              They refresh every morning once the season is under way{ctx.isCommish ? " — or run them now." : "."}
              {recompute && <div className="mt-3 flex justify-center">{recompute}</div>}
            </EmptyState>
          </section>
        )}
      </div>
      <Note as="p" className="mt-4">
        {rulesNote(settings, view, bracket, seg)}
        {seedingFootnote}
      </Note>
      <div className="mt-6 space-y-6">
        <ButtonCard href="/playoffs?view=odds" title="All Playoff Odds" subtitle={`Playoffs, ${view.schedule.plan.byes ? "byes, " : ""}finals and titles · seed chances · trend`} />
        {commissioner}
      </div>
    </div>
  );
}
