// /league — the League hub (the League tab; desktop "Home"). REF/50, 50b, 51; proto renderLeague; lt-spec §4.1–4.8.
// "What's going on in the league, and where do I find it?" — and everything League Home used to answer.
//
// Phones, one column in this order (I-053):
//   1 header (league mark, the season kicker, the league name) · To Do chips
//   2 This Week (status banner → scores, the score strip with my game first, the lineup pointer)
//   3 slot B: the Playoff Race (+ title odds) before the playoffs, the bracket preview once they start
//   4 Latest Recap (once there is one) · 5 League Notes (#notes: one row per note, opening in place)
//   6 League Pages: the one deduped directory (I-052), two columns from md (I-170)
//   7 Coming Up · 8 My Players' News · 9 Recent Trades · 10 League Champions · 11 Draft Results
// Desktop (lg): two columns — the main column (header, This Week, slot B, recap, notes, news, trades, draft results)
// and a rail that starts with Coming Up, then the directory, then the champions. The column wrappers are
// `display: contents` below lg so `order-*` can interleave the two on phones.
//
// One entry per destination (I-052, R21): chat = the top-bar circle on phones and the Message Board card from md;
// notifications = the bell; recaps = Latest Recap (a Weekly Recaps card only for weeks without one); scores = the
// Matchup tab and This Week; odds = the race's Title column (a Playoff Odds card only while nothing shows odds); rules
// = one Rules card with League Info behind its ⓘ; transactions and the draft = Recent Trades' and Draft Results' See All.
//
// Every module loads in parallel (shared lookups start once in createHubShared) and settles on its own: a failure
// shows that module's "Couldn't Load · Try Again" card and nothing else (the To Do chips and the lineup pointer, which
// sit inside other modules, show a one-line "Couldn't load … · Try Again" instead).
import type { Metadata } from "next";
import { getLeagueContext } from "@/lib/league";
import { Alert } from "@/components/ui/core";
import { actionItems, loadNews, settle } from "@/components/home/data";
import {
  createHubShared,
  loadHubChampions,
  loadHubComingUp,
  loadHubDraft,
  loadHubHeader,
  loadHubInfo,
  loadHubMore,
  loadHubNav,
  loadHubNotes,
  loadHubRecap,
  loadHubSlotB,
  loadHubTrades,
  loadHubWeek,
} from "@/lib/hub/load";
import { standingsLeagueValue } from "@/lib/hub/values";
import { loadLineupAlerts } from "@/lib/team/data";
import { lineupWeekState } from "@/lib/team/roster-rules";
import { pickLineupWeek } from "@/components/home/logic";
import { lastFantasyWeek } from "@/lib/league-week";
import { weekGamesByTeam } from "@/lib/lineup";
import { HubIdentity, TodoChips } from "@/components/league/hub-header";
import { HubWeek } from "@/components/league/hub-week";
import { HubNotesSection } from "@/components/league/hub-notes";
import { HubDirectory } from "@/components/league/hub-cards";
import { HubLiveRefresh } from "@/components/league/live-card";
import { HubChampions, HubComingUp, HubDraftResults, HubLineupLine, HubMyNews, HubRecap, HubTrades, LeagueInfoBody } from "@/components/league/hub-sections";
import { InlineModuleError, ModuleError } from "@/components/league/module-error";
import { BracketPreview } from "@/components/standings/bracket-preview";
import { PlayoffRace } from "@/components/standings/playoff-picture";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "League" };
export const dynamic = "force-dynamic";

/** Phone order (below lg); desktop keeps each column's own order. Literal classes, so Tailwind sees them. */
const ORDER: Record<number, string> = {
  1: "max-lg:order-[1]",
  2: "max-lg:order-[2]",
  3: "max-lg:order-[3]",
  4: "max-lg:order-[4]",
  5: "max-lg:order-[5]",
  6: "max-lg:order-[6]",
  7: "max-lg:order-[7]",
  8: "max-lg:order-[8]",
  9: "max-lg:order-[9]",
  10: "max-lg:order-[10]",
  11: "max-lg:order-[11]",
};
const at = (n: number) => cn("min-w-0", ORDER[n]);

export default async function LeagueHubPage() {
  const ctx = await getLeagueContext();
  const sh = createHubShared(ctx);
  const { settings, league } = ctx;
  // the lineup pointer reads the Roster's one problem list (I-039): only while a lineup can be set
  const lineupOn = !!ctx.myTeam && !settings.lineup.bestBall && (league.phase === "REGULAR" || league.phase === "PLAYOFFS" || league.phase === "PRESEASON");
  const myTeamId = ctx.myTeam?.id ?? null;
  // the week whose lineup to check (C2): next week once every NFL game of this one is final and the league lets
  // managers set future weeks (pickLineupWeek, as the old hub did), else this week
  const lineupWeekP: Promise<number> =
    lineupOn && settings.lineup.allowFutureWeekLineups
      ? weekGamesByTeam(ctx.season, ctx.week)
          .then((g) => pickLineupWeek(ctx.week, [...new Set(g.values())].map((x) => x.state), lastFantasyWeek(settings)))
          .catch(() => ctx.week)
      : Promise.resolve(ctx.week);
  const [header, todo, week, lineup, notes, nav, slotB, recap, trades, coming, news, more, champions, draft, info] = await Promise.all([
    settle("hub header", () => loadHubHeader(sh)),
    settle("hub to-do", () => actionItems(sh)),
    settle("hub week", () => loadHubWeek(sh)),
    settle("hub lineup", async () => (lineupOn && myTeamId ? loadLineupAlerts(ctx, myTeamId, await lineupWeekP) : null)),
    settle("hub notes", () => loadHubNotes(ctx)),
    settle("hub cards", () => loadHubNav(sh)),
    settle("hub playoffs", () => loadHubSlotB(sh)),
    settle("hub recap", () => loadHubRecap(ctx)),
    settle("hub trades", () => loadHubTrades(ctx)),
    settle("hub coming up", () => loadHubComingUp(sh)),
    settle("hub news", () => loadNews(sh)),
    settle("hub more", () => loadHubMore(sh)),
    settle("hub champions", () => loadHubChampions(sh)),
    settle("hub draft", () => loadHubDraft(sh)),
    settle("hub info", () => loadHubInfo(sh)),
  ]);
  const tz = settings.general.timezone || "America/New_York";
  const showPower = settings.standings.showPowerRankings !== false;
  // slot B: the race until the bracket is seeded, then the bracket's title odds (or, once decided, its results)
  const view = slotB.ok ? slotB.data.view : null;
  const raceShown = slotB.ok && slotB.data.kind === "race" && !!view;
  const tilesShown = slotB.ok && slotB.data.kind !== "none" && !!slotB.data.preview && (!!slotB.data.preview.results?.length || slotB.data.preview.odds.length > 0);
  const raceOdds = raceShown && !!view && view.odds.odds.size > 0;
  // the Standings card's league-level value (I-095): clinched spots or the leader, before the playoffs
  const leader = view?.standings.find((r) => r.rank === 1) ?? null;
  const standingsValue =
    view && !view.playoffsStarted && league.phase !== "OFFSEASON"
      ? standingsLeagueValue({
          clinched: [...view.clinch.values()].filter((c) => c.playoffs === "clinched").length,
          playoffTeams: settings.playoffs.teams,
          leader: leader ? { abbrev: leader.team.abbrev, wins: leader.wins, losses: leader.losses, ties: leader.ties } : null,
        })
      : null;
  // the lineup pointer: the list's top item, or the week's lineup state (null: no lineup to set this week)
  const plays = week.ok ? week.data.matchups.some((m) => m.home?.id === myTeamId || m.away?.id === myTeamId) : undefined;
  const lineupWeek = await lineupWeekP;
  const ahead = lineupWeek > ctx.week;
  // next week (ahead): its lineup is open until its first kickoff; its matchup may not be scheduled yet
  const settable = lineupOn && (ahead ? lineupWeekState(settings, league.phase, ctx.week, lineupWeek).editable : lineupWeekState(settings, league.phase, ctx.week, ctx.week, { hasMatchup: plays }).editable);
  const weekOpen = ahead ? true : week.ok ? week.data.status.total === 0 || !!week.data.status.nextKickoff : true;
  const hasRecap = recap.ok && !!recap.data;

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-8">
      {/* ── main column ── */}
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        <HubLiveRefresh userId={ctx.user.id} generalId={nav.ok ? nav.data.chat.generalId : null} />
        <header className={cn(at(1), "space-y-3")}>
          <HubIdentity name={league.name} lines={header.ok ? header.data.lines : null} />
          {todo.ok ? <TodoChips items={todo.data} /> : <InlineModuleError text="Couldn't load your to-dos." />}
          {!ctx.myTeam && <Alert tone="info">You don&apos;t manage a team yet — the commissioner can assign you one.</Alert>}
        </header>

        {week.ok ? (
          <HubWeek
            className={at(2)}
            leagueId={league.id}
            week={week.data.week}
            label={week.data.label}
            state={week.data.state}
            live={week.data.status.state === "live" && week.data.matchups.length > 0}
            matchups={week.data.matchups}
            asOf={week.data.asOf}
            myTeamId={week.data.myTeamId}
          >
            {!lineup.ok ? (
              <InlineModuleError text="Couldn't check your lineup." className="mt-1" />
            ) : settable ? (
              <HubLineupLine alerts={lineup.data} week={ahead ? lineupWeek : week.data.week} href={ahead ? `/team?week=${lineupWeek}` : "/team"} open={weekOpen} className="mt-1" />
            ) : null}
          </HubWeek>
        ) : (
          <ModuleError title="This Week" className={at(2)} />
        )}

        {slotB.ok ? (
          (raceShown || tilesShown) && (
            <div className={cn(at(3), "space-y-6")}>
              {raceShown && view && <PlayoffRace view={view} myTeamId={myTeamId} />}
              {tilesShown && slotB.data.preview && <BracketPreview data={slotB.data.preview} show={["odds"]} />}
            </div>
          )
        ) : (
          <ModuleError title="Playoff Race" className={at(3)} />
        )}

        {/* Latest Recap only once there is one; before that the directory's Weekly Recaps card is the way in (I-052) */}
        {!recap.ok ? <ModuleError title="Latest Recap" className={at(4)} /> : hasRecap && <HubRecap teaser={recap.data} className={at(4)} />}

        {notes.ok ? (
          <HubNotesSection data={notes.data} isCommish={ctx.isCommish} meId={ctx.user.id} timezone={tz} className={at(5)} />
        ) : (
          <ModuleError title="League Notes" className={at(5)} />
        )}

        {news.ok ? <HubMyNews data={news.data} timezone={tz} className={at(8)} /> : <ModuleError title="My Players' News" className={at(8)} />}
        {trades.ok ? <HubTrades rows={trades.data.rows} myTeamId={myTeamId} className={at(9)} /> : <ModuleError title="Recent Trades" className={at(9)} />}
        {draft.ok ? (
          draft.data && <HubDraftResults data={draft.data} myTeamId={myTeamId} timezone={tz} className={at(11)} />
        ) : (
          <ModuleError title="Draft Results" className={at(11)} />
        )}
      </div>

      {/* ── rail: Coming Up, then the directory, then the champions ── */}
      <aside aria-label="Coming up and league pages" className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        {coming.ok ? <HubComingUp data={coming.data} now={sh.now} className={at(7)} /> : <ModuleError title="Coming Up" className={at(7)} />}
        <HubDirectory
          className={at(6)}
          nav={nav.ok ? nav.data : null}
          more={more.ok ? more.data : null}
          showPower={showPower}
          userId={ctx.user.id}
          show={{
            standings: standingsValue,
            // the odds' own entry only while neither the race's Title column nor the bracket preview shows them (R12)
            odds: !raceOdds && !tilesShown,
            recaps: recap.ok && !hasRecap,
            transactions: !trades.ok,
            draft: !(draft.ok && draft.data),
          }}
          leagueInfo={
            info.ok ? (
              <LeagueInfoBody data={info.data} settings={settings} season={ctx.season} week={ctx.week} phase={league.phase} myTeamId={myTeamId} />
            ) : (
              "League Info couldn't load. Reload the page to try again."
            )
          }
        />
        {champions.ok ? (
          <HubChampions data={champions.data} season={ctx.season} myTeamAbbrev={ctx.myTeam?.abbrev ?? null} className={at(10)} />
        ) : (
          <ModuleError title="League Champions" className={at(10)} />
        )}
      </aside>
    </div>
  );
}
