// Power Rankings (v4 sub-page): a composite score (record, points, all-play, recent form; weights from league settings),
// week-over-week movement, the rest-of-season projection and an auto-written blurb per team.
// Large title + "Through Week N · vs. Week M" → the Standings pages chip row → KPI trio (Power Rank · Score · Playoffs)
// → "Rankings" SectionBar (ⓘ: how the score works) over flat rows (./power-list). Hidden when the league turns power
// rankings off (settings.standings.showPowerRankings).
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, SummaryStrip, type SummaryItem } from "@/components/ui/core";
import { SectionBar } from "@/components/ui/fantasy";
import { fmtPts, ordinal } from "@/lib/utils";
import { getLeagueContext } from "@/lib/league";
import { loadPowerView } from "@/lib/playoffs/view";
import { fmtProb, MarkerLegend, StandingsTabs } from "@/components/standings/bits";
import { PowerList } from "@/components/standings/power-list";
import { LiveRefresh } from "@/components/standings/live-refresh";

export const metadata: Metadata = { title: "Power Rankings" };

export default async function PowerRankingsPage() {
  const ctx = await getLeagueContext();
  const { settings } = ctx;
  if (!settings.standings.showPowerRankings) {
    return (
      <div>
        <PageHeader title="Power Rankings" />
        <StandingsTabs active="power" showPower={false} className="mb-4" />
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
  const mine = view.rows.find((r) => r.row.team.id === myTeamId);
  const top = view.rows[0];
  const move = mine && mine.prevRank !== null ? mine.prevRank - mine.row.powerRank : null;
  const summary: SummaryItem[] = mine
    ? [
        {
          label: "Power Rank",
          value: ordinal(mine.row.powerRank),
          sub: move ? <span className={move > 0 ? "text-win" : "text-loss"}>{`${move > 0 ? "Up" : "Down"} ${Math.abs(move)}`}</span> : move === 0 ? "No change" : `of ${view.rows.length}`,
          title: move ? `${move > 0 ? "Up" : "Down"} ${Math.abs(move)} since last week` : undefined,
        },
        { label: "Score", value: mine.row.powerScore.toFixed(1), sub: top && top !== mine ? `Top ${top.row.powerScore.toFixed(1)}` : "Top score" },
        {
          label: "Playoffs",
          value: mine.playoffPct !== null ? fmtProb(mine.playoffPct, mine.playoffLock) : "–",
          tone: mine.playoffLock === "clinched" ? "good" : undefined,
          sub: mine.rosPerWeek !== null ? `ROS ${fmtPts(mine.rosPerWeek, 1)}/wk` : undefined,
          title: "Playoff odds",
        },
      ]
    : [];
  const subtitle = noGames ? "Rankings start after the first week of results" : `Through Week ${view.throughWeek}${view.comparedTo ? ` · vs. Week ${view.comparedTo}` : ""}`;

  return (
    <div>
      <LiveRefresh leagueId={ctx.league.id} />
      <PageHeader title="Power Rankings" shortTitle="Power" subtitle={subtitle} />
      <StandingsTabs active="power" className="mb-4" />
      {view.rows.length === 0 ? (
        <EmptyState title="No Teams Yet">Power rankings appear once the league has teams and results.</EmptyState>
      ) : noGames ? (
        <EmptyState title="No Results Yet">Power rankings blend record, scoring, all-play and recent form, so they start once Week {settings.general.firstWeek} is final.</EmptyState>
      ) : (
        <>
          {summary.length > 0 && <SummaryStrip items={summary} className="mb-4" />}
          <SectionBar
            id="rankings"
            title="Rankings"
            value={view.comparedTo ? `vs. Week ${view.comparedTo}` : `Through Week ${view.throughWeek}`}
            infoTitle="About Power Rankings"
            info={
              <>
                <p>
                  <b>Score</b> (0–100): {formula.join(" + ")}. Points are scaled to the league&apos;s top scorer. The number under the rank is the move since last week&apos;s ranking.
                </p>
                <p>
                  <b>All-play</b>: the record a team would have playing every opponent every week. It strips out schedule luck.
                </p>
                {rosLabel && (
                  <p>
                    <b>ROS/Wk</b>: the average optimal-lineup projection for {rosLabel} from current rosters, with injured players removed.
                  </p>
                )}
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
