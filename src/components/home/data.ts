// Data loaders the League hub (/league) took over from League Home: the shared lookups (standings, this week's games
// and matchups, my week's score and the lineup I should be setting) start once as promises in createShared, and each
// module awaits only what it needs, so every query runs in parallel. settle() wraps a module so one failure renders
// that module's Try Again card instead of a 500. The hub adds its own loaders in src/lib/hub/load.ts.
import "server-only";
import type { Matchup, NflGame, Player, Team } from "@prisma/client";
import { db } from "@/lib/db";
import { applyResolvedInjuries } from "@/lib/players/injury-data";
import { bettingStoryIds } from "@/lib/players/news";
import type { LeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { getLineup, isLocked, weekGamesByTeam } from "@/lib/lineup";
import { ensureCurrentWeekFresh } from "@/lib/live/queries";
import { teamWeekScore, type StarterLine, type TeamWeekScore } from "@/lib/scoreboard";
import { computeStandings, type StandingRow } from "@/lib/standings";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import { todoChips } from "@/lib/hub/values";
import { buildKeyDates, checkLineup, injuryRank, isInSeason, lineupSummary, nextOpponents, pickLineupWeek, type LineupSlotInput } from "./logic";
import type { HeroActionItem, LineupAlertData, Loaded, NewsModule, PlayerLite, TeamLite, UpcomingData } from "./types";

type MatchupWithTeams = Matchup & { homeTeam: Team | null; awayTeam: Team | null };

interface MyLineup {
  week: number;
  games: Map<string, NflGame>;
  slots: LineupSlotInput[];
  weekLocked: boolean;
}

export interface HomeShared {
  ctx: LeagueContext;
  now: Date;
  standings: Promise<StandingRow[]>;
  games: Promise<Map<string, NflGame>>;
  weekMatchups: Promise<MatchupWithTeams[]>;
  /** my team's score / lineup for the league week (null without a team) */
  myWeekScore: Promise<TeamWeekScore | null>;
  /** my lineup for the week I should be setting (current week, or next once this one is final) */
  myLineup: Promise<MyLineup | null>;
}

const PLAYER_SELECT = { id: true, fullName: true, position: true, team: true, injuryStatus: true } as const;

export const teamLite = (t: Pick<Team, "id" | "name" | "abbrev" | "logoUrl" | "primaryColor" | "secondaryColor">): TeamLite => ({
  id: t.id,
  name: t.name,
  abbrev: t.abbrev,
  logoUrl: t.logoUrl,
  primaryColor: t.primaryColor,
  secondaryColor: t.secondaryColor,
});

const playerLite = (p: Pick<Player, "id" | "fullName" | "position" | "team" | "injuryStatus">): PlayerLite => ({
  id: p.id,
  fullName: p.fullName,
  position: p.position,
  team: p.team,
  injuryStatus: p.injuryStatus,
});

/** Run a module loader, logging and swallowing failures so the rest of the dashboard still renders. */
export async function settle<T>(name: string, fn: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    console.error(`[home] ${name} failed:`, e);
    return { ok: false };
  }
}

/** Keep a shared promise from tripping unhandled-rejection warnings before a module awaits it. */
function shared<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}

function uniqueGames(games: Map<string, NflGame>): NflGame[] {
  return [...new Set(games.values())];
}

function lineupSlotsFrom(starters: StarterLine[], games: Map<string, NflGame>, ctx: LeagueContext, now: Date): LineupSlotInput[] {
  return starters.map((s) => ({
    slotLabel: s.label,
    player: s.player ? playerLite(s.player) : null,
    onBye: !!s.player?.team && !games.has(s.player.team),
    locked: s.player ? isLocked(s.player.team, games, ctx.settings, now) : false,
  }));
}

function weekIsLocked(games: Map<string, NflGame>, ctx: LeagueContext, now: Date): boolean {
  const all = uniqueGames(games);
  return all.length > 0 && all.every((g) => isLocked(g.homeTeam, games, ctx.settings, now));
}

export function createShared(ctx: LeagueContext): HomeShared {
  const now = new Date();
  const { league, settings, season, week, myTeam } = ctx;
  // first the current week's self-heal (stale game rows re-synced within a short timeout; stored matchup rows recomputed
  // only when they are behind the games or predate a re-sync; never throws), so the banner and the score cards read
  // fresh rows
  const fresh = shared(ensureCurrentWeekFresh(ctx));
  const games = shared(fresh.then(() => weekGamesByTeam(season, week)));
  const myWeekScore = shared(
    myTeam
      ? games
          .then((g) => teamWeekScore(myTeam.id, league.id, season, week, settings, { games: g }))
          // one injury status everywhere (effectiveInjury), as on /team and /players/inactives
          .then(async (sc) => (await applyResolvedInjuries([...sc.starters, ...sc.bench].map((l) => l.player)), sc))
      : Promise.resolve(null),
  );

  const myLineup = shared(
    (async (): Promise<MyLineup | null> => {
      if (!myTeam) return null;
      const curGames = await games;
      const lineupWeek = pickLineupWeek(week, uniqueGames(curGames).map((g) => g.state), lastFantasyWeek(settings));
      if (lineupWeek === week) {
        const score = await myWeekScore;
        if (!score) return null;
        return { week, games: curGames, slots: lineupSlotsFrom(score.starters, curGames, ctx, now), weekLocked: weekIsLocked(curGames, ctx, now) };
      }
      const [nextGames, lineup] = await Promise.all([weekGamesByTeam(season, lineupWeek), getLineup(myTeam.id, league.id, season, lineupWeek, settings)]);
      const ids = lineup.map((l) => l.playerId).filter((x): x is string => !!x);
      const players = ids.length ? await db.player.findMany({ where: { id: { in: ids } }, select: PLAYER_SELECT }) : [];
      await applyResolvedInjuries(players);
      const byId = new Map(players.map((p) => [p.id, p]));
      const slots: LineupSlotInput[] = lineup.map((l) => {
        const p = l.playerId ? byId.get(l.playerId) ?? null : null;
        return {
          slotLabel: l.label,
          player: p ? playerLite(p) : null,
          onBye: !!p?.team && !nextGames.has(p.team),
          locked: p ? isLocked(p.team, nextGames, settings, now) : false,
        };
      });
      return { week: lineupWeek, games: nextGames, slots, weekLocked: weekIsLocked(nextGames, ctx, now) };
    })(),
  );

  return {
    ctx,
    now,
    standings: shared(computeStandings(league.id, season, settings)),
    games,
    weekMatchups: shared(
      fresh.then(() =>
        db.matchup.findMany({ where: { leagueId: league.id, season, week }, include: { homeTeam: true, awayTeam: true }, orderBy: [{ isPlayoff: "desc" }, { bracketSlot: "asc" }, { id: "asc" }] }),
      ),
    ),
    myWeekScore,
    myLineup,
  };
}

// ───────────────────────────── To Do ─────────────────────────────

/** The viewer's To Do chips (draft live, offers, trade votes, approvals, pending claims, rule votes). */
export async function actionItems(sh: HomeShared): Promise<HeroActionItem[]> {
  const { ctx, now } = sh;
  const { league, settings, myTeam, user } = ctx;
  const [offers, votes, claims, rules, drafts, commishQueue] = await Promise.all([
    myTeam
      ? db.trade.count({
          where: {
            leagueId: league.id,
            status: "PROPOSED",
            proposerTeamId: { not: myTeam.id },
            teams: { some: { teamId: myTeam.id, accepted: false } },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        })
      : 0,
    // league-vote reviews carry a reviewEndsAt (any route: reviewType, or commissionerTradesReviewedBy)
    myTeam
      ? db.trade.count({
          where: {
            leagueId: league.id,
            status: "ACCEPTED",
            reviewEndsAt: { gt: now },
            votes: { none: { teamId: myTeam.id } },
            ...(settings.trades.voteEligibility === "ALL_TEAMS" ? {} : { teams: { none: { teamId: myTeam.id } } }),
          },
        })
      : 0,
    myTeam ? db.waiverClaim.count({ where: { teamId: myTeam.id, status: "PENDING" } }) : 0,
    db.ruleProposal.count({
      where: { leagueId: league.id, status: "VOTING", OR: [{ votingEndsAt: null }, { votingEndsAt: { gt: now } }], votes: { none: { userId: user.id } } },
    }),
    db.draft.findMany({ where: { leagueId: league.id, status: { in: ["LIVE", "PAUSED"] } }, select: { type: true, status: true, name: true } }),
    // accepted trades without a league-vote window wait on the commissioner (/commissioner/trades)
    ctx.isCommish ? db.trade.count({ where: { leagueId: league.id, status: "ACCEPTED", reviewEndsAt: null } }) : 0,
  ]);
  // the League hub's To Do chips (one pure rule: @/lib/hub/values todoChips)
  return todoChips({ drafts, offers, tradeVotes: votes, approvals: commishQueue, isCommish: ctx.isCommish, claims, ruleVotes: rules });
}

// ───────────────────────────── Lineup alert ─────────────────────────────

export async function loadLineupAlert(sh: HomeShared): Promise<LineupAlertData | null> {
  const { ctx } = sh;
  const { settings, league, myTeam, season, week } = ctx;
  if (!myTeam || !(isInSeason(league.phase) || league.phase === "PRESEASON")) return null;
  const lineup = await sh.myLineup;
  if (!lineup) return null;
  if (league.phase === "PLAYOFFS") {
    // eliminated / idle / bye teams have nothing to set
    const playing = await db.matchup.count({
      where: {
        leagueId: league.id,
        season,
        week: lineup.week,
        homeTeamId: { not: null },
        awayTeamId: { not: null },
        OR: [{ homeTeamId: myTeam.id }, { awayTeamId: myTeam.id }],
      },
    });
    if (!playing) return null;
  }
  const check = checkLineup(lineup.slots.map((s) => (s.player ? s : { ...s, locked: lineup.weekLocked })));
  const isNextWeek = lineup.week !== week;
  return {
    week: lineup.week,
    isNextWeek,
    href: isNextWeek ? `/team?week=${lineup.week}` : "/team",
    issues: check.issues,
    actionable: check.actionable,
    watch: check.watch,
    summary: lineupSummary(check.counts),
    emptySlotPenalty: settings.lineup.emptySlotPenalty ?? 0,
    bestBall: settings.lineup.bestBall,
    weekLocked: lineup.weekLocked,
  };
}

// ───────────────────────────── Upcoming schedule & key dates ─────────────────────────────

export async function loadUpcoming(sh: HomeShared): Promise<UpcomingData> {
  const { ctx, now } = sh;
  const { league, settings, season, week, myTeam } = ctx;
  const [standings, myMatchups, windows, drafts] = await Promise.all([
    sh.standings,
    myTeam
      ? db.matchup.findMany({
          where: { leagueId: league.id, season, week: { gt: week }, OR: [{ homeTeamId: myTeam.id }, { awayTeamId: myTeam.id }] },
          orderBy: { week: "asc" },
          take: 6,
          select: { id: true, week: true, homeTeamId: true, awayTeamId: true, label: true, isPlayoff: true },
        })
      : Promise.resolve([]),
    db.nflGame.groupBy({ by: ["week"], where: { season, seasonType: "REG" }, _min: { startTime: true }, _max: { startTime: true } }),
    db.draft.findMany({ where: { leagueId: league.id, status: { in: ["SCHEDULED", "LIVE", "PAUSED"] } }, select: { type: true, status: true, startTime: true, name: true } }),
  ]);
  const teamsById = new Map(standings.map((r) => [r.team.id, r.team]));
  const weekWindows = new Map<number, { first: Date; last: Date }>();
  for (const w of windows) if (w._min.startTime && w._max.startTime) weekWindows.set(w.week, { first: w._min.startTime, last: w._max.startTime });
  const opponents = myTeam
    ? nextOpponents(
        myMatchups,
        myTeam.id,
        week,
        standings.map((r) => ({ teamId: r.team.id, wins: r.wins, losses: r.losses, ties: r.ties, pointsFor: r.pointsFor, rank: r.rank })),
        3,
      ).map((o) => {
        const t = o.opponentId ? teamsById.get(o.opponentId) : undefined;
        return { ...o, team: t ? teamLite(t) : null };
      })
    : [];
  return {
    opponents,
    keyDates: buildKeyDates({ now, phase: league.phase, week, settings, weekWindows, nextWaiver: nextWaiverRun(settings, now), drafts, lastWeek: lastFantasyWeek(settings) }),
    timezone: settings.general.timezone || "America/New_York",
    hasTeam: !!myTeam,
  };
}

// ───────────────────────────── My players' news & injuries ─────────────────────────────

export async function loadNews(sh: HomeShared): Promise<NewsModule> {
  const { ctx } = sh;
  const { myTeam } = ctx;
  if (!myTeam) return { hasTeam: false, news: [], injuries: [] };
  const roster = await db.rosterSpot.findMany({
    where: { teamId: myTeam.id },
    include: { player: { select: { ...PLAYER_SELECT, injuryBodyPart: true, injuryNotes: true, practiceParticipation: true } } },
  });
  await applyResolvedInjuries(roster.map((r) => r.player));
  const ids = roster.map((r) => r.playerId);
  // sportsbook and betting stories never show (D6)
  const betting = ids.length ? await bettingStoryIds() : [];
  const [news, lineup] = await Promise.all([
    ids.length
      ? db.newsItem.findMany({
          where: { players: { some: { playerId: { in: ids } } }, ...(betting.length ? { id: { notIn: betting } } : {}) },
          orderBy: { publishedAt: "desc" },
          take: 6,
          include: { players: { where: { playerId: { in: ids } }, include: { player: { select: PLAYER_SELECT } } } },
        })
      : Promise.resolve([]),
    sh.myLineup.catch(() => null),
  ]);
  const starting = new Set((lineup?.slots ?? []).map((s) => s.player?.id).filter((x): x is string => !!x));
  const injuries = roster
    .filter((r) => !!r.player.injuryStatus && injuryRank(r.player.injuryStatus) < 3)
    .map((r) => ({
      player: playerLite(r.player),
      bodyPart: r.player.injuryBodyPart,
      practice: r.player.practiceParticipation,
      notes: r.player.injuryNotes,
      starting: starting.has(r.playerId),
      rosterStatus: r.status,
    }))
    .sort((a, b) => Number(b.starting) - Number(a.starting) || injuryRank(a.player.injuryStatus) - injuryRank(b.player.injuryStatus) || a.player.fullName.localeCompare(b.player.fullName));
  return {
    hasTeam: true,
    news: news.map((n) => ({
      id: n.id,
      headline: n.headline,
      summary: n.summary,
      url: n.url,
      source: n.source,
      category: n.category,
      publishedAt: n.publishedAt.toISOString(),
      players: n.players.map((p) => playerLite(p.player)),
    })),
    injuries,
  };
}
