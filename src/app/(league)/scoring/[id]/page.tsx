// /scoring/[id] — one fantasy matchup (design system §6.1, REF/30–36): the week banner with ‹ › week arrows and the
// week sheet behind its label, the scoreboard (projections labelled PROJ before kickoff; the margin once final), the
// [first name · Matchup · first name] tabs and the Matchup body (MatchupView). The two team segments are S2-A's
// Roster rows (LineupEditor chrome="rows"), loaded here in parallel and streamed in behind the Matchup segment: my own
// team is editable (every move saves at once, with Undo), any other team read-only.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext, getLeagueContextOrNull, type LeagueContext } from "@/lib/league";
import { loadMatchupDetail, loadWeekNeighbors } from "@/lib/live/queries";
import { getSimState } from "@/lib/live/simulate";
import { loadTeamPage } from "@/lib/team/data";
import { isLiveMatchupWeek } from "@/lib/league-week";
import { LineupEditor } from "@/components/team/lineup-editor";
import { MatchupView, RosterRowsSkeleton } from "@/components/scoring/matchup-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getLeagueContextOrNull();
  // scoped to the viewer's league: never reveal another league's team names in the tab title
  const m = ctx
    ? await db.matchup.findFirst({ where: { id, leagueId: ctx.league.id }, select: { week: true, homeTeam: { select: { name: true } }, awayTeam: { select: { name: true } } } })
    : null;
  return { title: m ? `${m.awayTeam?.name ?? "Bye"} vs ${m.homeTeam?.name ?? "Bye"} · Week ${m.week}` : "Matchup" };
}

/** One team's Roster rows for the week (the segmented control's team views). */
async function SideRoster({ ctx, teamId, week }: { ctx: LeagueContext; teamId: string; week: number }) {
  const manage = teamId === ctx.myTeam?.id;
  try {
    // read-only lineup preview (materialize: false): opening a matchup must never create lineup rows for its week
    const data = await loadTeamPage(ctx, teamId, week, { manage, commishEdit: false, materialize: false });
    return <LineupEditor key={`${teamId}-${week}`} data={data.editor} deadCap={data.deadCap} chrome="rows" />;
  } catch (e) {
    console.error("[matchup] roster rows failed", teamId, e);
    return <p className="py-6 text-center text-callout text-muted">This lineup couldn&apos;t be loaded. Pull to refresh or try again in a moment.</p>;
  }
}

export default async function MatchupPage({ params }: { params: Promise<{ id: string }> }) {
  // taken before any read: live values from events published from now on may be newer than what this render reads, so
  // the browser keeps them over these props (the asOf rule, @/lib/realtime/live-store)
  const asOf = Date.now();
  const { id } = await params;
  const ctx = await getLeagueContext();
  const [detail, sim] = await Promise.all([loadMatchupDetail(ctx, id), getSimState()]);
  if (!detail) notFound();
  const { matchup, home, away } = detail;
  const myId = ctx.myTeam?.id ?? null;
  // my team on the left when I'm in this matchup; otherwise away | home like a box score
  const leftIsHome = !!myId && home?.team.id === myId;
  const left = leftIsHome ? home : away;
  const right = leftIsHome ? away : home;
  const tz = ctx.settings.general.timezone;
  // this season's current week or the simulated one (a past season's week with the same number is not live)
  const liveWeek = isLiveMatchupWeek(matchup, { season: ctx.season, week: ctx.week }, sim);
  // an imported (locked) result: final score only — no lineups, so no player rows, odds history or big plays
  const imported = matchup.locked;
  const nav = await loadWeekNeighbors(ctx, { season: matchup.season, week: matchup.week }, { leftId: left?.team.id ?? null, rightId: right?.team.id ?? null });
  // the team segments: the live Roster rows for this season's weeks; a past season's matchup falls back to read-only
  // rows built from the matchup itself (inside MatchupView)
  const rosters = !imported && left && right && matchup.season === ctx.season;
  const roster = (teamId: string) => (
    <Suspense fallback={<RosterRowsSkeleton />}>
      <SideRoster ctx={ctx} teamId={teamId} week={matchup.week} />
    </Suspense>
  );

  return (
    <MatchupView
      leagueId={ctx.league.id}
      tz={tz}
      decimals={ctx.settings.scoring.decimals}
      // game: a week of a multi-week playoff game — its combined score and the whole game's odds
      matchup={{ id: matchup.id, week: matchup.week, status: matchup.status, homeWinProb: matchup.homeWinProb, label: matchup.label, game: matchup.game }}
      left={left}
      right={right}
      leftIsHome={leftIsHome}
      games={detail.games}
      myTeamId={myId}
      imported={imported}
      wpHistory={detail.wpHistory}
      plays={detail.plays}
      liveWeek={liveWeek}
      simulated={!!sim && sim.week === matchup.week && matchup.season === ctx.season}
      nav={nav}
      // the read time, also the week state's clock: the same in the server and the browser render (weekState's next kickoff)
      asOf={asOf}
      // a past season's week: that season in League History (the scoreboard only covers this season)
      allScoresHref={matchup.season === ctx.season ? `/scoring?week=${matchup.week}` : `/history?season=${matchup.season}`}
      others={detail.others}
      leftRoster={rosters ? roster(left.team.id) : undefined}
      rightRoster={rosters ? roster(right.team.id) : undefined}
    />
  );
}
