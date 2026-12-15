// Power Rankings (Press Box sub-page) — "The power ranking: order, movement since last week and the one-line blurbs".
// A composite score (record, points, all-play, recent form; weights from league settings), week-over-week movement, the
// rest-of-season projection and an auto-written blurb per team.
// The page name under "Through Week N · vs. Week M" → the Standings tabs → a trio of league facts the rows don't show
// (Biggest Riser · Biggest Drop · Best ROS) → "Rankings" SectionBar (ⓘ: how the score works) over one column-header row
// and flat rows (./power-list). Hidden when the league turns power rankings off (settings.standings.showPowerRankings).
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, SummaryStrip, type SummaryItem } from "@/components/ui/core";
import { SectionBar } from "@/components/ui/fantasy";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { fmtPts, ordinal } from "@/lib/utils";
import { getLeagueContext } from "@/lib/league";
import { loadPowerView, type PowerRow } from "@/lib/playoffs/view";
import { MarkerLegend, StandingsTabs } from "@/components/standings/bits";
import { PowerList } from "@/components/standings/power-list";
import { LiveRefresh } from "@/components/standings/live-refresh";

const PAGE = PAGE_TITLES["/standings/power"];

export const metadata: Metadata = { title: PAGE.title };

/** The team that moved most in one direction since last week's ranking (ties: the better rank now); null when nobody did. */
function biggestMove(rows: PowerRow[], dir: 1 | -1): { row: PowerRow; by: number } | null {
  let best: { row: PowerRow; by: number } | null = null;
  for (const p of rows) {
    if (p.prevRank === null) continue;
    const by = (p.prevRank - p.row.powerRank) * dir;
    if (by > 0 && (!best || by > best.by)) best = { row: p, by };
  }
  return best;
}

export default async function PowerRankingsPage() {
  const ctx = await getLeagueContext();
  const { settings } = ctx;
  if (!settings.standings.showPowerRankings) {
    return (
      <div>
        <PageHeader title={PAGE.title} shortTitle={PAGE.short} nav={<StandingsTabs active="power" showPower={false} />} />
        <EmptyState title="Power Rankings Are Turned Off">
          The commissioner has hidden power rankings for this league.{" "}
          {ctx.isCommish ? (
            <Link href="/commissioner/settings" className="link">
              Turn them on in league settings
            </Link>
          ) : (
            <Link href="/standings" className="link">
              See the standings
            </Link>
          )}
          .
        </EmptyState>
      </div>
    );
  }
  const view = await loadPowerView(ctx);
  const w = settings.standings.powerRanking;
  const total = w.recordWeight + w.pointsWeight + w.allPlayWeight + w.recentFormWeight || 1;
  const pc = (x: number) => `${Math.round((x / total) * 100)}%`;
  const formula = [
    w.recordWeight ? `${pc(w.recordWeight)} win percentage` : null,
    w.pointsWeight ? `${pc(w.pointsWeight)} points scored` : null,
    w.allPlayWeight ? `${pc(w.allPlayWeight)} all-play record` : null,
    w.recentFormWeight ? `${pc(w.recentFormWeight)} last five games` : null,
  ].filter(Boolean);
  const rosLabel = view.rosWeeks ? (view.rosWeeks[0] === view.rosWeeks[1] ? `Week ${view.rosWeeks[0]}` : `Weeks ${view.rosWeeks[0]}–${view.rosWeeks[1]}`) : null;
  const noGames = view.throughWeek === 0;
  const myTeamId = ctx.myTeam?.id ?? null;

  // the trio (I-067): league facts the rows don't spell out — who climbed and fell most since last week, and who
  // projects best for the rest of the season (my rank, score and odds are in my bold row)
  const summary: SummaryItem[] = [];
  const riser = biggestMove(view.rows, 1);
  const faller = biggestMove(view.rows, -1);
  const bestRos = view.rows.reduce<PowerRow | null>((b, p) => (p.rosPerWeek !== null && (!b || p.rosPerWeek > (b.rosPerWeek ?? -Infinity)) ? p : b), null);
  if (riser)
    summary.push({
      label: "Biggest Riser",
      value: riser.row.row.team.abbrev,
      sub: `Up ${riser.by} to ${ordinal(riser.row.row.powerRank)}`,
      tone: "good",
      href: riser.row.row.team.id === myTeamId ? "/team" : `/teams/${riser.row.row.team.id}`,
      title: riser.row.row.team.name,
    });
  if (faller)
    summary.push({
      label: "Biggest Drop",
      value: faller.row.row.team.abbrev,
      sub: `Down ${faller.by} to ${ordinal(faller.row.row.powerRank)}`,
      tone: "bad",
      href: faller.row.row.team.id === myTeamId ? "/team" : `/teams/${faller.row.row.team.id}`,
      title: faller.row.row.team.name,
    });
  if (bestRos && bestRos.rosPerWeek !== null)
    summary.push({
      label: "Best ROS",
      value: bestRos.row.team.abbrev,
      sub: `${fmtPts(bestRos.rosPerWeek, 1)} a week`,
      href: bestRos.row.team.id === myTeamId ? "/team" : `/teams/${bestRos.row.team.id}`,
      title: `${bestRos.row.team.name}: the best rest-of-season projection${rosLabel ? ` (${rosLabel})` : ""}`,
    });

  const kicker = noGames ? "No games played yet" : `Through Week ${view.throughWeek}${view.comparedTo ? ` · vs. Week ${view.comparedTo}` : ""}`;

  return (
    <div>
      <LiveRefresh leagueId={ctx.league.id} />
      <PageHeader title={PAGE.title} shortTitle={PAGE.short} kicker={kicker} subtitle={noGames ? "Rankings start after the first week of results" : undefined} nav={<StandingsTabs active="power" />} />
      {view.rows.length === 0 ? (
        <EmptyState title="No Teams Yet">Power rankings appear once the league has teams and results.</EmptyState>
      ) : noGames ? (
        <EmptyState title="No Results Yet">Power rankings blend record, scoring, all-play and recent form, so they start once Week {settings.general.firstWeek} is final.</EmptyState>
      ) : (
        <>
          {summary.length > 1 && <SummaryStrip items={summary} className="mb-4" />}
          <SectionBar
            id="rankings"
            title="Rankings"
            infoTitle="About Power Rankings"
            info={
              <>
                <p>
                  <b>Score</b> (0–100): {formula.join(" + ")}. Points are scaled to the league&apos;s top scorer. The number under the rank is the move since last week&apos;s ranking
                  {view.comparedTo ? ` (Week ${view.comparedTo})` : ""}.
                </p>
                <p>
                  <b>All-play</b>: the record a team would have playing every opponent every week. It strips out schedule luck.
                </p>
                {rosLabel && (
                  <p>
                    <b>ROS/Wk</b>: the average optimal-lineup projection for {rosLabel} from current rosters, with injured players removed.
                  </p>
                )}
                <p>
                  <b>Playoffs</b>: the chance to make the playoffs, from the daily odds run.
                </p>
                <MarkerLegend />
              </>
            }
          >
            <PowerList rows={view.rows} myTeamId={myTeamId} />
          </SectionBar>
        </>
      )}
    </div>
  );
}
