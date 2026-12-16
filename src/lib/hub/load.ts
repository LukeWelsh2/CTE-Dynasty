// The League hub's loaders (server-only). The hub reuses Home's shared lookups (createShared in
// src/components/home/data.ts) and adds two of its own: the standings view (S3-B: standings, odds, clinch marks,
// seeds, prize race) and the bracket preview (S3-C). Every module is its own async function so the page can settle
// each one on its own (settle(): a failure shows that module's Try Again card and nothing else).
import "server-only";
import { db } from "@/lib/db";
import { createShared, loadUpcoming, type HomeShared } from "@/components/home/data";
import type { UpcomingData } from "@/components/home/types";
import type { KeyDate } from "@/components/home/logic";
import { gamesByTeam, lockGroups, type WeekGame } from "@/lib/team/week-sheet";
import { shortName } from "@/lib/team/format";
import type { PayoutStatus } from "@/lib/payouts";
import type { WeekStatus } from "@/components/home/logic";
import { loadStandingsView, type StandingsView } from "@/lib/playoffs/view";
import { loadBracketPreview, type BracketPreviewData } from "@/components/standings/bracket-preview";
import type { BracketHubValue } from "@/lib/playoffs/structure";
import { standingsHubValue } from "@/components/standings/playoff-picture";
import { waiverOrderRelevant } from "@/lib/waivers/data";
import { totalUnread } from "@/lib/chat/server";
import { notificationsUnreadCount } from "@/app/(league)/notifications/data";
import { loadRecapTeaser, type RecapTeaserData } from "@/lib/recap/queries";
import { LEAGUE_TRADE_STATUSES, loadRecentTradeRows } from "@/lib/waivers/transactions";
import type { TradeRowData } from "@/components/trades/trade-row";
import { draftResultsTeaser, latestDraftResults, type DraftResults, type DraftTeaser } from "@/lib/draft/results";
import { currentPlayoffTeams, identityFor, loadLeagueHistory, loadStandings as loadHistoryStandings, seasonFinishes } from "@/lib/stats/load";
import { seasonSummaries } from "@/lib/stats/history";
import { playoffSchedule } from "@/lib/playoffs/structure";
import { weekState } from "@/lib/live/format";
import { record } from "@/lib/utils";
import type { LeagueContext } from "@/lib/league";
import type { TickerMatchup } from "@/components/layout/score-ticker";
import {
  bracketCardShown,
  hubHeaderLines,
  playoffRoundName,
  rulesValue,
  scheduleValue,
  slotBChoice,
  waiverCard,
  type HubHeaderLines,
  type SlotB,
  type WaiverCard,
} from "./values";

export interface HubShared extends HomeShared {
  view: Promise<StandingsView>;
  preview: Promise<BracketPreviewData | null>;
  /** the latest draft's results, read once for More (its Draft value) and Draft Results */
  draftResults: Promise<DraftResults | null>;
}

function quiet<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}

export function createHubShared(ctx: LeagueContext): HubShared {
  return {
    ...createShared(ctx),
    view: quiet(loadStandingsView(ctx)),
    preview: quiet(loadBracketPreview(ctx)),
    draftResults: quiet(latestDraftResults(ctx.league.id, ctx.season)),
  };
}

// ───────── 1. Header ─────────

export interface HubHeader {
  leagueName: string;
  lines: HubHeaderLines;
}

export async function loadHubHeader(sh: HubShared): Promise<HubHeader> {
  const { ctx } = sh;
  const s = ctx.settings;
  const view = await sh.view;
  const myId = ctx.myTeam?.id ?? null;
  const me = myId ? view.standings.find((r) => r.team.id === myId) : undefined;
  const o = myId ? view.odds.odds.get(myId) : undefined;
  const played = me ? me.wins + me.losses + me.ties > 0 : false;
  return {
    leagueName: ctx.league.name,
    lines: hubHeaderLines({
      season: ctx.season,
      phase: ctx.league.phase,
      week: ctx.week,
      lastRegularWeek: s.general.firstWeek + s.general.regularSeasonWeeks - 1,
      playoffStartWeek: s.playoffs.startWeek,
      playoffTeams: s.playoffs.teams,
      // playoffRoundName is null outside the bracket's round weeks, so no phase guard: a league still marked REGULAR in a playoff week reads its round too
      roundName: playoffRoundName(view.schedule.roundWeeks, ctx.week),
      team: ctx.myTeam
        ? { name: ctx.myTeam.name, abbrev: ctx.myTeam.abbrev, rank: played && me ? me.rank : null, wins: me?.wins ?? 0, losses: me?.losses ?? 0, ties: me?.ties ?? 0 }
        : null,
      odds: myId ? { marker: view.markers.get(myId) ?? o?.marker ?? null, playoffPct: o?.playoffPct ?? null, champPct: o?.champPct ?? null } : null,
      teamCount: view.standings.length,
    }),
  };
}

// ───────── 4. This Week ─────────

export interface HubWeek {
  week: number;
  /** the banner's lead: "Week 12" (a playoff round is the page kicker's, right above it) */
  label: string;
  status: WeekStatus;
  /** "Starts Wed 8:00 PM" · "Live" · "Next Sun 1:00 PM" · "Final" (league time zone); "Bracket Not Set" in a playoff
   *  week without games, nothing in another week without games */
  state: string;
  matchups: TickerMatchup[];
  myTeamId: string | null;
  /** the hub's clock, taken before its reads (createShared's now): live scores published after it stay over these rows
   *  (the live store's asOf rule, @/lib/realtime/live-store) */
  asOf: number;
}

export async function loadHubWeek(sh: HubShared): Promise<HubWeek> {
  const { ctx } = sh;
  const tz = ctx.settings.general.timezone || "America/New_York";
  const [matchups, standings, games, view] = await Promise.all([sh.weekMatchups, sh.standings, sh.games, sh.view.catch(() => null)]);
  const rec = new Map(standings.map((r) => [r.team.id, record(r.wins, r.losses, r.ties)]));
  // the one week-state helper every week banner reads (I-042); no NFL games: no state after the label
  const ws = weekState([...new Set(games.values())], sh.now, tz);
  const st: WeekStatus = { state: ws.kind, total: ws.total, live: ws.live, final: ws.final, nextKickoff: ws.nextKickoff };
  // the banner reads "Week 15": the round is the page kicker's, right above it (V6). A playoff week (a league still marked
  // REGULAR in one too) without games yet says so instead of a kickoff time over an empty strip
  const inSeason = ctx.league.phase === "REGULAR" || ctx.league.phase === "PLAYOFFS";
  const round = inSeason && view ? playoffRoundName(view.schedule.roundWeeks, ctx.week) : null;
  const noGames = matchups.length === 0;
  const side = (t: (typeof matchups)[number]["homeTeam"], score: number, projected: number) =>
    t ? { id: t.id, abbrev: t.abbrev, name: t.name, primaryColor: t.primaryColor, score, projected, record: rec.get(t.id) } : null;
  return {
    week: ctx.week,
    label: `Week ${ctx.week}`,
    status: st,
    state: noGames ? (round ? "Bracket Not Set" : "") : ws.kind === "none" ? "" : ws.text,
    matchups: matchups.map((m) => ({
      id: m.id,
      week: m.week,
      status: m.status,
      homeWinProb: m.homeWinProb,
      label: m.label,
      home: side(m.homeTeam, m.homeScore, m.homeProjected),
      away: side(m.awayTeam, m.awayScore, m.awayProjected),
    })),
    myTeamId: ctx.myTeam?.id ?? null,
    asOf: sh.now.getTime(),
  };
}

// ───────── 5. League Notes ─────────

export interface HubAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  author: { id: string; name: string; avatarUrl: string | null } | null;
  createdAt: Date;
}

export interface HubNotes {
  message: string;
  announcements: HubAnnouncement[];
}

export async function loadHubNotes(ctx: LeagueContext): Promise<HubNotes> {
  const rows = await db.leagueAnnouncement.findMany({
    where: { leagueId: ctx.league.id },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 8,
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
  });
  return {
    message: ctx.settings.general.commissionerMessage?.trim() ?? "",
    announcements: rows.map((a) => ({ id: a.id, title: a.title, body: a.body, pinned: a.pinned, author: a.author, createdAt: a.createdAt })),
  };
}

// ───────── 6. The button cards' values ─────────

export interface HubNav {
  schedule: { text: string; short: string };
  standings: string | null;
  /** the Playoff Bracket card: shown once a bracket exists; its value (bracketHubValue) and my seed */
  bracket: { shown: boolean; hub: BracketHubValue | null; seed: number | null };
  waiver: WaiverCard;
  /** generalId + names keep the card's last-post line live (chat.message on the main board) */
  /** asOf: the hub's clock before its reads — a post that arrives live after it stays over `last` (MessageBoardCard) */
  chat: { unread: number; channelIds: string[]; generalId: string | null; names: Record<string, string>; last: { author: string; body: string; at: Date } | null; asOf: number };
  notifications: number;
  journalist: { week: number | null; count: number };
}

export async function loadHubNav(sh: HubShared): Promise<HubNav> {
  const { ctx } = sh;
  const { league, settings, myTeam, user } = ctx;
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch((e) => (console.error("[hub] nav value failed:", e), fallback));
  const [matchups, view, preview, team, chatUnread, channels, lastMsg, notes, recaps, members] = await Promise.all([
    safe(sh.weekMatchups, []),
    safe(sh.view, null),
    safe(sh.preview, null),
    myTeam ? safe(db.team.findUnique({ where: { id: myTeam.id }, select: { waiverPriority: true, faabBalance: true, faabUnknown: true } }), null) : Promise.resolve(null),
    safe(totalUnread(league.id, user.id), 0),
    safe(db.chatChannel.findMany({ where: { leagueId: league.id, type: { not: "DM" } }, select: { id: true, slug: true }, orderBy: { createdAt: "asc" }, take: 12 }), []),
    safe(
      db.chatMessage.findFirst({
        where: { channel: { leagueId: league.id, slug: "general" }, deletedAt: null, kind: { not: "SYSTEM" } },
        orderBy: { createdAt: "desc" },
        select: { body: true, createdAt: true, user: { select: { name: true, profile: { select: { displayName: true } } } } },
      }),
      null,
    ),
    safe(notificationsUnreadCount(user.id), 0),
    safe(db.weeklyRecap.findMany({ where: { leagueId: league.id, season: ctx.season }, orderBy: { week: "desc" }, select: { week: true } }), []),
    safe(db.leagueMember.findMany({ where: { leagueId: league.id }, select: { userId: true, user: { select: { name: true, profile: { select: { displayName: true } } } } } }), []),
  ]);
  const mine = myTeam ? matchups.find((m) => m.homeTeamId === myTeam.id || m.awayTeamId === myTeam.id) : undefined;
  const opp = mine ? (mine.homeTeamId === myTeam!.id ? mine.awayTeam : mine.homeTeam) : null;
  const fab = settings.waivers.type === "FAB";
  return {
    schedule: scheduleValue({
      week: ctx.week,
      phase: league.phase,
      opponent: mine && opp ? { abbrev: opp.abbrev, home: mine.homeTeamId === myTeam!.id } : null,
      bye: !!myTeam && !mine && league.phase === "REGULAR",
    }),
    standings: view ? standingsHubValue(view.standings, myTeam?.id ?? null) : null,
    bracket: {
      shown: bracketCardShown({ playoffTeams: settings.playoffs.teams, hasPreview: !!preview }),
      hub: preview?.hub ?? null,
      seed: myTeam && view ? (view.seedOf.get(myTeam.id) ?? null) : null,
    },
    waiver: waiverCard({ orderRelevant: waiverOrderRelevant(settings), priority: team?.waiverPriority || null, budget: fab && team && !team.faabUnknown ? team.faabBalance : null }),
    chat: {
      unread: chatUnread,
      channelIds: channels.map((c) => c.id),
      generalId: channels.find((c) => c.slug === "general")?.id ?? null,
      names: Object.fromEntries(members.map((m) => [m.userId, m.user.profile?.displayName?.trim() || m.user.name])),
      last: lastMsg ? { author: lastMsg.user?.profile?.displayName?.trim() || lastMsg.user?.name || "League", body: lastMsg.body, at: lastMsg.createdAt } : null,
      asOf: sh.now.getTime(),
    },
    notifications: notes,
    journalist: { week: recaps[0]?.week ?? null, count: recaps.length },
  };
}

// ───────── 7. Slot B ─────────

export interface HubSlotB {
  kind: SlotB;
  view: StandingsView | null;
  preview: BracketPreviewData | null;
}

export async function loadHubSlotB(sh: HubShared): Promise<HubSlotB> {
  const [view, preview] = await Promise.all([sh.view, sh.preview]);
  const kind = slotBChoice({ playoffTeams: sh.ctx.settings.playoffs.teams, teamCount: view.standings.length, playoffsStarted: view.playoffsStarted });
  return { kind, view, preview };
}

// ───────── 8–9. Latest Recap, Recent Trades ─────────

export function loadHubRecap(ctx: LeagueContext): Promise<RecapTeaserData | null> {
  return loadRecapTeaser(ctx.league.id, ctx.season);
}

export function loadHubTrades(ctx: LeagueContext): Promise<{ rows: TradeRowData[]; total: number }> {
  // only the four newest rows are built (the Transactions page builds every row for its KPI four)
  return loadRecentTradeRows(ctx.league.id, ctx.settings.general.timezone || "America/New_York", 4);
}

// ───────── 11. More ─────────

export interface HubMore {
  rules: string;
  /** voting = proposals with an open vote · open = proposals still in talks (not yet put to a vote) */
  votes: { voting: number; open: number; first: string | null };
  trades: number;
  importedTrades: number;
  teams: number;
  openTeams: number;
  members: { userId: string; name: string; avatarUrl: string | null }[];
  power: { id: string; abbrev: string; name: string }[] | null;
  /** settings.general.firstWeek (Power Rankings start after it) */
  firstWeek: number;
  draft: { name: string; total: number; live: boolean } | null;
  seasons: number;
  commish: { approvals: number; openTeams: number } | null;
  invite: { code: string; imported: boolean } | null;
}

export async function loadHubMore(sh: HubShared): Promise<HubMore> {
  const { ctx } = sh;
  const { league, settings, season } = ctx;
  const now = sh.now;
  const [voting, open, firstVote, trades, imported, teams, members, standings, drafts, seasons, approvals, importRun] = await Promise.all([
    db.ruleProposal.count({ where: { leagueId: league.id, status: "VOTING", OR: [{ votingEndsAt: null }, { votingEndsAt: { gt: now } }] } }),
    db.ruleProposal.count({ where: { leagueId: league.id, status: "OPEN" } }),
    db.ruleProposal.findFirst({
      where: { leagueId: league.id, status: "VOTING", OR: [{ votingEndsAt: null }, { votingEndsAt: { gt: now } }] },
      orderBy: [{ votingEndsAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      select: { title: true },
    }),
    // the same trades the Transactions page lists for the season (completed, reversed, in review)
    db.trade.count({ where: { leagueId: league.id, season, status: { in: [...LEAGUE_TRADE_STATUSES] } } }),
    // an imported league's earlier trades are read-only history rows
    db.transaction.count({ where: { leagueId: league.id, season, type: "TRADE_HISTORY" } }),
    db.team.findMany({ where: { leagueId: league.id }, select: { id: true, ownerId: true } }),
    db.leagueMember.findMany({
      where: { leagueId: league.id },
      orderBy: { joinedAt: "asc" },
      select: { userId: true, user: { select: { name: true, avatarUrl: true, profile: { select: { displayName: true } } } } },
    }),
    settings.standings.showPowerRankings === false ? Promise.resolve(null) : sh.standings,
    db.draft.findMany({ where: { leagueId: league.id }, orderBy: [{ season: "desc" }, { createdAt: "desc" }], take: 4, select: { name: true, status: true } }),
    db.matchup.findMany({ where: { leagueId: league.id }, distinct: ["season"], select: { season: true } }),
    ctx.isCommish ? db.trade.count({ where: { leagueId: league.id, status: "ACCEPTED", reviewEndsAt: null } }) : Promise.resolve(0),
    ctx.isCommish ? db.importRun.findFirst({ where: { leagueId: league.id, status: "IMPORTED" }, select: { id: true } }) : Promise.resolve(null),
  ]);
  const live = drafts.find((d) => d.status === "LIVE" || d.status === "PAUSED");
  const results = await sh.draftResults.catch(() => null);
  const openTeams = teams.filter((t) => !t.ownerId).length;
  const anyGames = standings?.some((r) => r.wins + r.losses + r.ties > 0) ?? false;
  return {
    rules: rulesValue({ preset: settings.scoring.preset, capEnabled: settings.salaryCap.enabled, cap: settings.salaryCap.cap }),
    votes: { voting, open, first: firstVote?.title ?? null },
    trades,
    importedTrades: imported,
    teams: teams.length,
    openTeams,
    members: members.map((m) => ({ userId: m.userId, name: m.user.profile?.displayName?.trim() || m.user.name, avatarUrl: m.user.avatarUrl })),
    power:
      standings && anyGames
        ? [...standings]
            .sort((a, b) => a.powerRank - b.powerRank)
            .slice(0, 3)
            .map((r) => ({ id: r.team.id, abbrev: r.team.abbrev, name: r.team.name }))
        : null,
    firstWeek: settings.general.firstWeek,
    draft: live ? { name: live.name, total: 0, live: true } : results ? { name: results.draft.name, total: results.rows.length, live: false } : null,
    seasons: new Set([season, ...seasons.map((s) => s.season)]).size,
    commish: ctx.isCommish ? { approvals, openTeams } : null,
    invite: ctx.isCommish ? { code: league.inviteCode, imported: !!importRun } : null,
  };
}

// ───────── 12. League Champions ─────────

export interface HubChampions {
  payouts: { place: string; amount: number }[];
  /** each title's team and manager; `first` is the manager-to-invite's first name for a team that had no manager
   *  (an owned team's row names its manager on the line below, so its team name carries no first name, §4.4) */
  champions: { season: number; teamName: string; owner: string | null; first: string | null }[];
  trophy: string;
  leader: { id: string; name: string; abbrev: string; pointsFor: number } | null;
  /** the last week of the championship (for the ⓘ) */
  finalWeek: number;
  /** "Most points" prize in the payouts */
  pointsPrize: boolean;
  /** a payout has an award rule, so /standings shows the Prize Race (#prizes) */
  prizeRace: boolean;
}

export async function loadHubChampions(sh: HubShared): Promise<HubChampions> {
  const { ctx } = sh;
  const s = ctx.settings;
  const [history, histStandings, view] = await Promise.all([loadLeagueHistory(ctx.league.id, ctx.season), loadHistoryStandings(ctx.league.id, ctx.season, s), sh.view]);
  const finishes = seasonFinishes(history, histStandings, ctx.season, currentPlayoffTeams(history, ctx.season));
  const sched = playoffSchedule(s);
  const finalRoundWeeks = sched.roundWeeks.at(-1)?.length ?? s.playoffs.championshipWeeks;
  const summaries = seasonSummaries(finishes, history.games, history.seasons, finalRoundWeeks);
  const lead = [...view.standings].filter((r) => r.wins + r.losses + r.ties > 0).sort((a, b) => b.pointsFor - a.pointsFor)[0];
  return {
    payouts: s.general.payouts.map((p) => ({ place: p.place, amount: p.amount })),
    champions: summaries
      .filter((x) => x.champion)
      .map((x) => {
        const who = identityFor(history, x.champion!.key);
        return { season: x.season, teamName: x.champion!.teamName, owner: who.name ?? null, first: who.userId ? null : who.firstName };
      }),
    trophy: s.general.championTrophyName?.trim() ?? "",
    leader: lead ? { id: lead.team.id, name: lead.team.name, abbrev: lead.team.abbrev, pointsFor: lead.pointsFor } : null,
    finalWeek: sched.lastWeek,
    pointsPrize: s.general.payouts.some((p) => /points/i.test(p.place) || p.award === "MOST_POINTS"),
    prizeRace: s.general.payouts.some((p) => p.award && p.award !== "CUSTOM"),
  };
}

// ───────── 13. Draft Results ─────────

export interface HubDraft {
  teaser: DraftTeaser;
  name: string;
  completedAt: Date | null;
}

export async function loadHubDraft(sh: HubShared): Promise<HubDraft | null> {
  const results = await sh.draftResults;
  if (!results || !results.rows.length) return null;
  return { teaser: draftResultsTeaser(results, 5), name: results.draft.name, completedAt: results.draft.completedAt ?? null };
}

// ───────── League Info (old /league's League info + Dues & payouts) ─────────

export interface HubInfo {
  commissioners: { userId: string; name: string; co: boolean }[];
  teamCount: number;
  recaps: number;
  /** adds, drops and claims this season */
  moves: number;
  paidCount: number;
  /** prize leaders (payouts with an award), for the Prize Race list; empty when no payout has an award */
  payouts: PayoutStatus[];
  teams: TeamLite[];
}

type TeamLite = { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string | null; secondaryColor: string | null };

export async function loadHubInfo(sh: HubShared): Promise<HubInfo> {
  const { ctx } = sh;
  const [members, teams, recaps, moves, view] = await Promise.all([
    db.leagueMember.findMany({
      where: { leagueId: ctx.league.id, role: { not: "MANAGER" } },
      orderBy: { joinedAt: "asc" },
      select: { userId: true, role: true, user: { select: { name: true, profile: { select: { displayName: true } } } } },
    }),
    db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true } }),
    db.weeklyRecap.count({ where: { leagueId: ctx.league.id } }),
    // adds, drops and claims only (not contracts, imported history or lineup moves)
    db.transaction.count({ where: { leagueId: ctx.league.id, season: ctx.season, type: { in: ["ADD", "DROP", "WAIVER"] } } }),
    sh.view.catch(() => null),
  ]);
  const paid = new Set(ctx.settings.general.duesPaidTeamIds);
  const hasAwards = ctx.settings.general.payouts.some((p) => p.award && p.award !== "CUSTOM");
  return {
    commissioners: members.map((m) => ({ userId: m.userId, name: m.user.profile?.displayName?.trim() || m.user.name, co: m.role === "CO_COMMISSIONER" })),
    teamCount: teams.length,
    recaps,
    moves,
    paidCount: teams.filter((t) => paid.has(t.id)).length,
    payouts: hasAwards && view ? view.payouts : [],
    teams,
  };
}

// ───────── 10. Coming Up ─────────

/** Home's Coming Up (my next three opponents, then key dates) with the next lineup lock of my starters first. */
export async function loadHubComingUp(sh: HubShared): Promise<UpcomingData> {
  const { ctx, now } = sh;
  const [up, lineup] = await Promise.all([loadUpcoming(sh), sh.myLineup.catch(() => null)]);
  if (!lineup || ctx.settings.lineup.bestBall || !(ctx.league.phase === "REGULAR" || ctx.league.phase === "PLAYOFFS" || ctx.league.phase === "PRESEASON")) return up;
  const starters = lineup.slots.flatMap((s) => (s.player ? [{ playerId: s.player.id, team: s.player.team, short: shortName(s.player.fullName, s.player.position) }] : []));
  const games: WeekGame[] = [...new Set(lineup.games.values())].map((g) => ({ home: g.homeTeam, away: g.awayTeam, startTime: g.startTime, state: g.state }));
  const next = lockGroups(starters, gamesByTeam(games), ctx.settings, now, ctx.settings.general.timezone || "America/New_York").find((g) => !g.locked);
  if (!next) return up;
  const lock: KeyDate = {
    key: "lineup-lock",
    label: "Lineup Lock",
    detail: `Week ${lineup.week} · ${next.who}`,
    at: next.at,
    week: lineup.week,
    status: "upcoming",
    href: lineup.week === ctx.week ? "/team" : `/team?week=${lineup.week}`,
  };
  return { ...up, keyDates: [lock, ...up.keyDates] };
}
