import Link from "next/link";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { computeStandings } from "@/lib/standings";
import { totalUnread } from "@/lib/chat/server";
import { record } from "@/lib/utils";
import { ShellProvider } from "@/components/ui/shell-context";
import { ManagerNamesProvider } from "@/components/ui/manager-names";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { TopBar } from "./top-bar";
import { MainNav } from "./main-nav";
import { ScoreTicker, type TickerMatchup } from "./score-ticker";
import { MobileTabBar } from "./mobile-tab-bar";
import { PushPrompt } from "./push-prompt";
import { RefreshNudge } from "./refresh-nudge";
import { UploadRestorer } from "./upload-restorer";
import { TestSiteBanner } from "./test-site-banner";
import { HydrationSlot, ShellMain } from "./hydration-slot";
import { PAGE_TITLES } from "./nav-config";
import { FeedbackDialog } from "@/components/feedback/feedback-dialog";
import { RosterTabDot } from "@/components/team/roster-tab-dot";
import { isTestSite } from "@/lib/site";

/**
 * Every signed-in page (design system v5 Press Box): the top bar (phones: glass circles, sticky and frosted once
 * scrolled; desktop: the wordmark bar), the desktop section menus, the 64px live score strip (md+, hidden where the
 * page shows the week's games; phones see them on the League hub), the test-site banner and push prompt, the page,
 * the desktop footer and the phone tab bar. Pages and menus share one route-to-title map (PAGE_TITLES in nav-config).
 * `ShellProvider` lets a page publish its title (or a title button) to the phone top bar.
 * `ManagerNamesProvider` holds the league's teamId → manager first name map, so every kit <TeamName> shows
 * "Avery - Gridiron Gang" (docs/DESIGN.md §4.4) without each page loading owner names.
 */
export async function AppShell({ ctx, children }: { ctx: LeagueContext; children: React.ReactNode }) {
  const { league, settings, season, week, user, myTeam } = ctx;
  // links the league switched off (the ⋯ sheet and the desktop menus drop them)
  const hiddenHrefs = [...(settings.standings.showPowerRankings === false ? ["/standings/power"] : []), ...(settings.keepers.enabled ? [] : ["/team/keepers"])];
  // the ticker's clock, taken before its reads: a live score published after it may be newer than these rows, so the
  // browser keeps it over them (the live store's asOf rule, @/lib/realtime/live-store)
  const asOf = Date.now();
  const [matchups, unread, standings, chatUnread, chatChannels, managerNames] = await Promise.all([
    db.matchup.findMany({ where: { leagueId: league.id, season, week }, include: { homeTeam: true, awayTeam: true }, orderBy: { id: "asc" } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    computeStandings(league.id, season, settings),
    totalUnread(league.id, user.id).catch(() => 0),
    // the league's public channels: their live posts refresh the Message Board count (DMs arrive on the user topic)
    db.chatChannel.findMany({ where: { leagueId: league.id, type: { not: "DM" } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 12 }).catch(() => []),
    loadManagerFirstNames(league.id),
  ]);
  const recordById = new Map(standings.map((s) => [s.team.id, record(s.wins, s.losses, s.ties)]));
  const ticker: TickerMatchup[] = matchups.map((m) => ({
    id: m.id,
    week: m.week,
    status: m.status,
    homeWinProb: m.homeWinProb,
    label: m.label,
    home: m.homeTeam
      ? { id: m.homeTeam.id, abbrev: m.homeTeam.abbrev, name: m.homeTeam.name, primaryColor: m.homeTeam.primaryColor, score: m.homeScore, projected: m.homeProjected, record: recordById.get(m.homeTeam.id) }
      : null,
    away: m.awayTeam
      ? { id: m.awayTeam.id, abbrev: m.awayTeam.abbrev, name: m.awayTeam.name, primaryColor: m.awayTeam.primaryColor, score: m.awayScore, projected: m.awayProjected, record: recordById.get(m.awayTeam.id) }
      : null,
  }));
  // /scoring/my lands on this week's matchup: that page is the Matchup tab's root (no back circle)
  const myMatchupId = myTeam ? (matchups.find((m) => m.homeTeamId === myTeam.id || m.awayTeamId === myTeam.id)?.id ?? null) : null;

  return (
    <ShellProvider>
      <ManagerNamesProvider names={managerNames}>
        <div className="flex min-h-screen flex-col bg-surface">
          {/* HydrationSlot / ShellMain: streamed server content never sits directly under a host element here, or a
              late-arriving piece makes React 19.2 fail hydration of the whole page (see hydration-slot.tsx) */}
          <HydrationSlot>
            <TopBar
              user={{ id: user.id, name: user.name, avatarUrl: user.avatarUrl }}
              league={{ id: league.id, name: league.name, season, logoUrl: league.logoUrl }}
              leagues={ctx.memberships.map((m) => ({ id: m.league.id, name: m.league.name }))}
              myTeam={myTeam ? { id: myTeam.id, name: myTeam.name, abbrev: myTeam.abbrev, logoUrl: myTeam.logoUrl, primaryColor: myTeam.primaryColor, secondaryColor: myTeam.secondaryColor, record: recordById.get(myTeam.id) } : null}
              unread={unread}
              isCommish={ctx.isCommish}
              hiddenHrefs={hiddenHrefs}
              timezone={settings.general.timezone}
              chatUnread={chatUnread}
              chatChannelIds={chatChannels.map((c) => c.id)}
              myMatchupId={myMatchupId}
            />
            <MainNav isCommish={ctx.isCommish} hiddenHrefs={hiddenHrefs} />
            {/* the 64px score strip on desktop pages (md+), except where the page shows the week's games itself
                (TICKER_HIDDEN); phones see them on the League hub (This Week). The ticker's own section carries
                `hidden md:block`, so no wrapper element sits in this row. */}
            <ScoreTicker className="hidden md:block" leagueId={league.id} week={week} matchups={ticker} asOf={asOf} myTeamId={myTeam?.id} />
            {isTestSite() && <TestSiteBanner />}
            <PushPrompt />
            {/* --topbar-h: the sticky phone top bar under the safe area (section bars stick below it); 0 from md */}
            <ShellMain className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-[calc(var(--tabbar-h)+16px)] pt-4 [--topbar-h:59px] md:pb-8 md:[--topbar-h:0px]">{children}</ShellMain>
            <footer className="hidden py-5 text-center text-footnote text-muted shadow-bar-bottom md:block">
              <span className="font-bold text-ink">{league.name}</span> · {season} Season ·{" "}
              <Link href="/rules" className="text-accent hover:underline">
                {PAGE_TITLES["/rules"].title}
              </Link>{" "}
              ·{" "}
              <Link href="/settings/notifications" className="text-accent hover:underline">
                {PAGE_TITLES["/settings/notifications"].title}
              </Link>
            </footer>
            {/* the Roster tab's red dot (my lineup must be fixed): a client island that asks /api/team/lineup-status on
                navigation, focus, lineup saves and the live events that can change the answer (not on every server render:
                a live refresh already brings one of those events) */}
            <MobileTabBar badges={myTeam ? { roster: <RosterTabDot leagueId={league.id} /> } : {}} />
            <FeedbackDialog />
            {/* draws nothing: releases a live refresh React has parked (refresh.ts, "Stalled refreshes"); a new asOf
                on every server render tells it the refreshed page reached the screen */}
            <RefreshNudge asOf={asOf} />
            {/* draws nothing: sends back uploaded images the server lost that this browser still has saved */}
            <UploadRestorer userId={user.id} leagueId={league.id} />
          </HydrationSlot>
        </div>
      </ManagerNamesProvider>
    </ShellProvider>
  );
}
