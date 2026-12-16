// Research › News (the default sub-tab): pills Team · Position · Players · Type, the "Updated" line (its live dot only
// while the last sync is under 30 minutes old), then "Your Roster" (stories about a player on my roster now) and
// "Around the League" (every other story), newest first, in a 768px reading column from md up.
// A story's head opens the player card; the story opens its sheet. New stories from the sync wait under
// "↑ n New Stories" (the news.new live event) so the list never moves while you read.
import type { Metadata } from "next";
import { FilterPills } from "@/components/research/filter-pills";
import { MetaLine, ResearchBody } from "@/components/research/bits";
import { LoadFailed } from "@/components/research/load-failed";
import { NewsFeed, type NewsFeedList, type NewsTeamHead } from "@/components/research/news-feed";
import { choicePill, positionPill, teamPill, whoPill } from "@/components/research/pill-defs";
import { getLeagueContext } from "@/lib/league";
import { teamFullName } from "@/lib/nfl/teams";
import { fmtWeekdayTime } from "@/lib/players/format";
import { LEAGUE_NEWS_STEP, ROSTER_NEWS_MAX, ROSTER_NEWS_STEP, lastNewsSync, loadResearchNews, newsHref, parseNewsFilters, type NewsFilters } from "@/lib/players/news";
import { availabilityOptions } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import type { PlayerRowData } from "@/lib/players/logic";
import { gameLine } from "@/lib/team/format";
import { timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Research" };

const EMPTY = {
  roster: { title: "No Roster News", sub: "Nothing about your players matches these filters." },
  rosterNone: { title: "No Roster News Yet", sub: "Stories about your players show here first." },
  league: { title: "No Stories Match", sub: "Try another team, position or player group." },
};

export default async function ResearchNewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseNewsFilters(await searchParams, ctx);
  if (f.scope === "mine" && !ctx.myTeam) f.scope = "all";
  const tz = ctx.settings.general.timezone;
  const href = (patch: Partial<NewsFilters>) => newsHref(f, patch);
  const filtered = f.scope !== "all" || f.pos !== "ALL" || !!f.nfl || !!f.category;

  const pills = [
    teamPill(f.nfl, (abbr) => href({ nfl: abbr })),
    positionPill(ctx.settings, f.pos, (p) => href({ pos: p })),
    whoPill(availabilityOptions({ hasTeam: !!ctx.myTeam, team: ctx.myTeam && { id: ctx.myTeam.id, name: ctx.myTeam.name }, myTeams: true }), f.scope, (v) => href({ scope: v as NewsFilters["scope"] })),
    choicePill("type", "Story Type", f.category ?? "ALL", [
      { value: "ALL", label: "All Stories", sub: "News and injuries", href: href({ category: null }) },
      { value: "NEWS", label: "News", sub: "Everything but injury reports", href: href({ category: "NEWS" }) },
      { value: "INJURY", label: "Injuries", sub: "Injury reports and updates", href: href({ category: "INJURY" }) },
    ]),
  ];
  pills[3].short = "Stories";

  const synced = await lastNewsSync().catch(() => null);
  // the live dot only while the feed is fresh (I-163): a sync in the last half hour
  const fresh = !!synced && Date.now() - synced.getTime() < 30 * 60 * 1000;
  const meta = (
    <MetaLine
      live={fresh}
      info={
        <>
          <p>
            <b className="text-ink">Live feed.</b> Player news and injury reports sync every 10 minutes; new stories wait under a <b className="text-ink">New Stories</b> button at the top,
            so the list never jumps while you read. Stories about your players come first.
          </p>
          <p className="mt-2">
            Back-to-back stories about one player share his row; when two feeds report the same thing within a few minutes, the second copy sits under{" "}
            <b className="text-ink">More Source</b>. A dot marks a story that arrived since your last visit. Times are in the league&apos;s time zone.
          </p>
        </>
      }
      infoTitle="News"
    >
      {synced ? `Updated ${timeAgo(synced, tz)} · ${fmtWeekdayTime(synced, tz)}` : "Not synced yet"}
    </MetaLine>
  );

  let body: React.ReactNode;
  try {
    const { lists } = await loadResearchNews(ctx, f);
    const deps = await loadRowDeps(ctx);
    const headIds = lists.flatMap((l) => l.stories.map((s) => s.playerId)).filter((id): id is string => !!id);
    const rowList = await playerRowsFor(ctx, headIds, deps);
    const rows: Record<string, PlayerRowData> = Object.fromEntries(rowList.map((r) => [r.id, r]));
    const teams: Record<string, NewsTeamHead> = {};
    for (const s of lists.flatMap((l) => l.stories)) {
      if (s.playerId || !s.team || teams[s.team]) continue;
      const g = deps.fc.games.get(s.team);
      const line = g ? gameLine(g, s.team, tz) : null;
      teams[s.team] = { name: teamFullName(s.team), game: line ? { opp: line.opp, status: line.status, score: line.score, state: line.state } : null };
    }
    const feedLists: NewsFeedList[] = lists.map((l) => {
      const main = l.key === "league" || f.scope === "mine";
      const loaded = l.stories.length;
      return {
        ...l,
        step: main ? 0 : ROSTER_NEWS_STEP,
        moreHref: main ? (loaded < l.total ? href({ page: f.page + 1 }) : null) : l.total > ROSTER_NEWS_MAX ? newsHref(f, { scope: "mine", page: Math.ceil((ROSTER_NEWS_MAX + ROSTER_NEWS_STEP) / LEAGUE_NEWS_STEP) }) : null,
        moreCount: main ? Math.min(LEAGUE_NEWS_STEP, l.total - loaded) : Math.min(ROSTER_NEWS_STEP, l.total - ROSTER_NEWS_MAX),
        empty: l.key === "roster" ? (filtered ? EMPTY.roster : EMPTY.rosterNone) : EMPTY.league,
      };
    });
    const newestId = lists.flatMap((l) => l.stories).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0]?.id ?? null;
    body = <NewsFeed leagueId={ctx.league.id} tz={tz} lists={feedLists} rows={rows} teams={teams} clearHref="/research" newestId={newestId} />;
  } catch (e) {
    console.error("[research/news]", e);
    body = <LoadFailed what="The news feed" />;
  }

  return (
    // a reading measure for the feed from md up (I-169), centred under the full-width tabs (V3): the filters, the meta
    // line and the feed share one column; the tables keep the full width
    <div className="md:mx-auto md:max-w-[768px]">
      <FilterPills pills={pills} subTab="News" fit={3} />
      {meta}
      <ResearchBody wide sub="news">
        {body}
      </ResearchBody>
    </div>
  );
}
