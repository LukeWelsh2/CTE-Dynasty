// /league — the League hub (the League tab; desktop "Home"). REF/50, 50b, 51; proto renderLeague; lt-spec §4.1–4.8.
// "What's going on in the league, and where do I find it?" — and everything League Home used to answer.
//
// Phones, one column in this order:
//   1 header (trophy disc, league name, where the season stands, my place) · To Do chips · quick tiles
//   2 This Week (week banner → all games, the live score strip with my game first, the lineup line)
//   3 League Notes (#notes: the commissioner's message, announcements)
//   4 the button cards (Schedule … League Journalist, each with its live value)
//   5 slot B: the Playoff Race (+ title odds) before the playoffs, the bracket preview once they start
//   6 Latest Recap · 7 Recent Trades · 8 Coming Up · 9 My Players' News · 10 More (+ League Info)
//   11 League Champions · 12 Draft Results
// Desktop (lg): two columns in the same order — the main column (header … slot B, recap, trades, news, draft results)
// and a right column (button cards, Coming Up, More, League Info, Champions). The column wrappers are
// `display: contents` below lg so `order-*` can interleave the two on phones.
//
// Every module loads in parallel (shared lookups start once in createHubShared) and settles on its own: a failure
// shows that module's "Couldn't Load · Try Again" card and nothing else (the To Do chips and the lineup line, which sit
// inside other modules, show a one-line "Couldn't load … · Try Again" instead).
import type { Metadata } from "next";
import { getLeagueContext } from "@/lib/league";
import { Alert } from "@/components/ui/core";
import { actionItems, loadLineupAlert, loadNews, settle } from "@/components/home/data";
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
import { HubIdentity, HubTiles, TodoChips } from "@/components/league/hub-header";
import { HubWeek } from "@/components/league/hub-week";
import { HubNotesSection } from "@/components/league/hub-notes";
import { HubMoreStack, HubNavStack } from "@/components/league/hub-cards";
import { HubLiveRefresh } from "@/components/league/live-card";
import { HubChampions, HubComingUp, HubDraftResults, HubLeagueInfo, HubLineupLine, HubMyNews, HubRecap, HubTrades } from "@/components/league/hub-sections";
import { InlineModuleError, ModuleError } from "@/components/league/module-error";
import { BracketPreview } from "@/components/standings/bracket-preview";
import { PlayoffRace } from "@/components/standings/playoff-picture";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "League Hub" };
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
  12: "max-lg:order-[12]",
  13: "max-lg:order-[13]",
};
const at = (n: number) => cn("min-w-0", ORDER[n]);

export default async function LeagueHubPage() {
  const ctx = await getLeagueContext();
  const sh = createHubShared(ctx);
  const [header, todo, week, lineup, notes, nav, slotB, recap, trades, coming, news, more, champions, draft, info] = await Promise.all([
    settle("hub header", () => loadHubHeader(sh)),
    settle("hub to-do", () => actionItems(sh)),
    settle("hub week", () => loadHubWeek(sh)),
    settle("hub lineup", () => loadLineupAlert(sh)),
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
  const tz = ctx.settings.general.timezone || "America/New_York";
  const myTeamId = ctx.myTeam?.id ?? null;
  const showPower = ctx.settings.standings.showPowerRankings !== false;
  const recapHref = recap.ok && recap.data ? recap.data.href : "/recaps";
  // slot B: the race until the bracket is seeded, then the bracket's title odds (or, once decided, its results)
  const raceShown = slotB.ok && slotB.data.kind === "race" && !!slotB.data.view;
  const tilesShown = slotB.ok && slotB.data.kind !== "none" && !!slotB.data.preview && (!!slotB.data.preview.results?.length || slotB.data.preview.odds.length > 0);

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-8">
      {/* ── main column ── */}
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        <HubLiveRefresh userId={ctx.user.id} generalId={nav.ok ? nav.data.chat.generalId : null} />
        <header className={cn(at(1), "space-y-3")}>
          <HubIdentity name={ctx.league.name} lines={header.ok ? header.data.lines : null} />
          {todo.ok ? <TodoChips items={todo.data} /> : <InlineModuleError text="Couldn't load your to-dos." />}
          {!ctx.myTeam && <Alert tone="info">You don&apos;t manage a team yet — the commissioner can assign you one.</Alert>}
          <HubTiles recapHref={recapHref} />
        </header>

        {week.ok ? (
          <HubWeek
            className={at(2)}
            leagueId={ctx.league.id}
            week={week.data.week}
            label={week.data.label}
            state={week.data.state}
            live={week.data.status.state === "live"}
            matchups={week.data.matchups}
            myTeamId={week.data.myTeamId}
          >
            {!lineup.ok ? <InlineModuleError text="Couldn't check your lineup." className="mt-1" /> : lineup.data ? <HubLineupLine data={lineup.data} className="mt-1" /> : null}
          </HubWeek>
        ) : (
          <ModuleError title="This Week" className={at(2)} />
        )}

        {notes.ok ? (
          <HubNotesSection data={notes.data} isCommish={ctx.isCommish} meId={ctx.user.id} timezone={tz} className={at(3)} />
        ) : (
          <ModuleError title="League Notes" className={at(3)} />
        )}

        {slotB.ok ? (
          (raceShown || tilesShown) && (
            <div className={cn(at(5), "space-y-6")}>
              {raceShown && slotB.data.view && <PlayoffRace view={slotB.data.view} myTeamId={myTeamId} />}
              {tilesShown && slotB.data.preview && <BracketPreview data={slotB.data.preview} show={["odds"]} />}
            </div>
          )
        ) : (
          <ModuleError title="Playoff Race" className={at(5)} />
        )}

        {recap.ok ? <HubRecap teaser={recap.data} className={at(6)} /> : <ModuleError title="Latest Recap" className={at(6)} />}
        {trades.ok ? <HubTrades rows={trades.data.rows} myTeamId={myTeamId} className={at(7)} /> : <ModuleError title="Recent Trades" className={at(7)} />}
        {news.ok ? <HubMyNews data={news.data} className={at(9)} /> : <ModuleError title="My Players' News" className={at(9)} />}
        {draft.ok ? (
          draft.data && <HubDraftResults data={draft.data} myTeamId={myTeamId} timezone={tz} className={at(13)} />
        ) : (
          <ModuleError title="Draft Results" className={at(13)} />
        )}
      </div>

      {/* ── right column ── */}
      <aside aria-label="League pages and more" className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        {nav.ok ? <HubNavStack data={nav.data} userId={ctx.user.id} className={cn(at(4), "max-lg:-mt-2")} /> : <ModuleError title="League Pages" className={at(4)} />}
        {coming.ok ? <HubComingUp data={coming.data} now={sh.now} className={at(8)} /> : <ModuleError title="Coming Up" className={at(8)} />}
        {more.ok ? <HubMoreStack data={more.data} showPower={showPower} className={at(10)} /> : <ModuleError title="More" className={at(10)} />}
        {info.ok ? (
          <HubLeagueInfo data={info.data} settings={ctx.settings} season={ctx.season} week={ctx.week} phase={ctx.league.phase} myTeamId={myTeamId} className={cn(at(11), "max-lg:-mt-3")} />
        ) : (
          <ModuleError title="League Info" className={at(11)} />
        )}
        {champions.ok ? (
          <HubChampions data={champions.data} season={ctx.season} myTeamAbbrev={ctx.myTeam?.abbrev ?? null} className={at(12)} />
        ) : (
          <ModuleError title="League Champions" className={at(12)} />
        )}
      </aside>
    </div>
  );
}
