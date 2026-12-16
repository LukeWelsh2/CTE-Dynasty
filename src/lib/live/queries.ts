// Page data for /scoring, /scoring/[id], /schedule and the live matchup API (server only).
import "server-only";
import type { Matchup, NflGame, Team, User } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { optimalLineup } from "@/lib/lineup";
import { refreshWeekMatchups, winProbability, type StarterLine, type TeamWeekScore } from "@/lib/scoreboard";
import { computeStandings, type StandingRow } from "@/lib/standings";
import type { LeagueSettings } from "@/lib/settings/schema";
import { record } from "@/lib/utils";
import { playoffGameOdds, playoffGamesFor, topPerformer, weekBoard } from "@/lib/live/board";
import { getDefenseVsPosition } from "@/lib/insights/data";
import { difficultyFor, type DvpTable } from "@/lib/insights/engine";
import { lastFantasyWeek } from "@/lib/league-week";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import type { PlayoffGameContext } from "@/lib/playoffs/bracket";
import { matchupRoundLabel, opponentLabel, playoffWeekInfo, statLine, weekNeighborTarget } from "@/lib/live/format";
import { anyPlayedStats, displayMatchupStatus, hubMatchupRefreshDue, matchupRefreshDue, playStateCounts, weekMatchupStatus } from "@/lib/live/game-freshness";
import { healStaleWeekGames, weekGamesHealedAt } from "@/lib/live/game-heal";
import { toGameLite } from "@/lib/live/pipeline";
import type { BigPlay, CardSide, GameLite, MatchupSide, PlayerCell, ScoreboardCard, TeamRef, WpPoint } from "@/lib/live/types";

type TeamWithOwner = Team & { owner: Pick<User, "id" | "name"> | null; member: { user: Pick<User, "id" | "name"> } | null };

const teamInclude = { owner: { select: { id: true, name: true } }, member: { select: { user: { select: { id: true, name: true } } } } } as const;

export function teamRef(t: TeamWithOwner, standings: Map<string, StandingRow>): TeamRef {
  const s = standings.get(t.id);
  const managers = new Map<string, string>();
  if (t.owner) managers.set(t.owner.id, t.owner.name);
  if (t.member) managers.set(t.member.user.id, t.member.user.name);
  return {
    id: t.id,
    name: t.name,
    abbrev: t.abbrev,
    logoUrl: t.logoUrl,
    primaryColor: t.primaryColor,
    secondaryColor: t.secondaryColor,
    record: s ? record(s.wins, s.losses, s.ties) : "0–0",
    rank: s?.rank ?? null,
    managers: [...managers.entries()].map(([id, name]) => ({ id, name })),
  };
}

export async function standingsMap(ctx: Pick<LeagueContext, "league" | "season" | "settings">) {
  const rows = await computeStandings(ctx.league.id, ctx.season, ctx.settings);
  return new Map(rows.map((r) => [r.team.id, r]));
}

const lastRefresh = (globalThis as unknown as { __cteBoardRefresh?: Map<string, number> }).__cteBoardRefresh ?? new Map<string, number>();
(globalThis as unknown as { __cteBoardRefresh?: Map<string, number> }).__cteBoardRefresh = lastRefresh;

/**
 * Stored matchup rows drive the ticker and live events. When nothing has refreshed them recently
 * (e.g. background jobs are off), recompute the current week before rendering (throttled). First, when a game row of
 * the week is stale (still "pre" after kickoff, or "in" with a frozen clock: the server wasn't running its scheduler
 * through the game), re-sync the week's games from ESPN (game-heal: throttled, short timeout, never throws); rows
 * computed before such a re-sync are recomputed at once, even right after an import wrote them. `routine: false` (the
 * League hub): no routine recompute, only when the rows are behind the week's games or predate a re-sync
 * (hubMatchupRefreshDue).
 */
async function ensureFreshMatchups(
  ctx: LeagueContext,
  season: number,
  week: number,
  rows: Pick<Matchup, "updatedAt" | "status">[],
  opts: { routine?: boolean } = {},
): Promise<boolean> {
  if (season !== ctx.season || week !== ctx.week || !rows.length || rows.every((m) => m.status === "FINAL")) return false;
  await healStaleWeekGames(season, week);
  const games = opts.routine === false ? await db.nflGame.findMany({ where: { season, week, seasonType: "REG" }, select: { state: true } }) : null;
  const oldest = Math.min(...rows.map((m) => m.updatedAt.getTime()));
  const key = `${ctx.league.id}:${season}:${week}`;
  const now = Date.now();
  const timing = { nowMs: now, oldestRowMs: oldest, lastRefreshMs: lastRefresh.get(key) ?? 0, gamesHealedMs: weekGamesHealedAt(season, week) };
  if (!(games ? hubMatchupRefreshDue({ ...timing, statuses: rows.map((m) => m.status), games }) : matchupRefreshDue(timing))) return false;
  lastRefresh.set(key, now);
  await refreshWeekMatchups(ctx.league.id, season, week, ctx.settings);
  return true;
}

/**
 * The League hub's pre-load: the same self-heal as the scoreboard and matchup pages (stale game rows re-synced from
 * ESPN) for the current week, and the stored matchup rows recomputed when they are behind the week's games or predate
 * a re-sync (not routinely: that would put a whole week's recompute in front of most hub loads), so the hub's banner
 * and score cards never show a finished game as upcoming. Never throws: on any failure the hub renders what is stored.
 */
export async function ensureCurrentWeekFresh(ctx: LeagueContext): Promise<void> {
  try {
    const rows = await db.matchup.findMany({ where: { leagueId: ctx.league.id, season: ctx.season, week: ctx.week }, select: { updatedAt: true, status: true } });
    await ensureFreshMatchups(ctx, ctx.season, ctx.week, rows, { routine: false });
  } catch (e) {
    console.error(`[live] current week refresh for the hub failed: ${(e as Error)?.message ?? e}`);
  }
}

/**
 * The home side's live win probability from the board the page already computed (flipped in a regular-season reverse
 * scoring week, as refreshWeekMatchups stores it): for a stored row still UPCOMING while play has started, which shows
 * the board's live numbers until its refresh lands (never 0.00 beside starters with points).
 */
function boardWinProb(hs: TeamWeekScore, as: TeamWeekScore, flip: boolean): number {
  const p = winProbability(hs, as);
  return flip ? 1 - p : p;
}

function sideCounts(score: TeamWeekScore | undefined) {
  if (!score) return { yetToPlay: 0, inProgress: 0, done: 0 };
  // a starter with stats has played even while his game's row still says "pre"
  return playStateCounts(score.starters);
}

function topRef(line: StarterLine | null) {
  if (!line?.player || line.points <= 0) return null;
  return { id: line.player.id, name: line.player.fullName, position: line.player.position, nflTeam: line.player.team, points: line.points };
}

/**
 * A scoreboard card; `game` is set for a week of a multi-week playoff game (its combined score and week-of-game), and
 * then `homeWinProb` is the home team's chance to win the whole game.
 */
export type ScoreboardCardView = ScoreboardCard & { game: PlayoffGameContext | null };

export async function loadScoreboard(ctx: LeagueContext, week: number): Promise<{ cards: ScoreboardCardView[]; games: GameLite[] }> {
  const where = { leagueId: ctx.league.id, season: ctx.season, week };
  let rows = await db.matchup.findMany({ where, include: { homeTeam: { include: teamInclude }, awayTeam: { include: teamInclude } }, orderBy: { id: "asc" } });
  if (await ensureFreshMatchups(ctx, ctx.season, week, rows)) {
    rows = await db.matchup.findMany({ where, include: { homeTeam: { include: teamInclude }, awayTeam: { include: teamInclude } }, orderBy: { id: "asc" } });
  }
  const teamIds = rows.flatMap((m) => [m.homeTeamId, m.awayTeamId]).filter((x): x is string => !!x);
  const [standings, board, contexts] = await Promise.all([standingsMap(ctx), weekBoard(ctx.league.id, ctx.season, week, ctx.settings, { teamIds }), playoffGamesFor(ctx.league.id, ctx.season, rows)]);
  const gameOdds = contexts.size ? await playoffGameOdds(ctx.league.id, ctx.season, ctx.settings, rows, contexts, new Map([[week, board.teams]])) : new Map<string, number>();
  const myId = ctx.myTeam?.id ?? null;
  // what the week's games and stats say: a row still UPCOMING once play has started reads LIVE until its refresh lands
  const derived = weekMatchupStatus([...new Set(board.games.values())], anyPlayedStats(board.teams.values()));

  const cards: ScoreboardCardView[] = rows.map((m) => {
    const status = displayMatchupStatus(m.status, derived);
    const upcoming = status === "UPCOMING";
    // stored row behind the games: the board's live numbers instead of the stored zeros
    const fromBoard = status !== m.status;
    const hs = m.homeTeamId ? board.teams.get(m.homeTeamId) : undefined;
    const as = m.awayTeamId ? board.teams.get(m.awayTeamId) : undefined;
    // Upcoming weeks use fresh pre-game projections; live / final use the stored (ticker) numbers
    const side = (team: TeamWithOwner | null, score: TeamWeekScore | undefined, isHome: boolean, seed: number | null): CardSide | null => {
      if (!team) return null;
      return {
        team: teamRef(team, standings),
        seed,
        score: upcoming ? 0 : fromBoard ? score?.points ?? 0 : isHome ? m.homeScore : m.awayScore,
        // final cards compare against the pre-game projection
        projected: upcoming || status === "FINAL" ? score?.projected ?? 0 : fromBoard ? score?.liveProjected ?? 0 : isHome ? m.homeProjected : m.awayProjected,
        ...sideCounts(score),
        top: upcoming ? null : topRef(topPerformer(score)),
      };
    };
    const game = contexts.get(m.id) ?? null;
    const flip = ctx.settings.niche.reverseScoringWeek === m.week && !m.isPlayoff;
    const homeWinProb =
      gameOdds.get(m.id) ??
      (upcoming && hs && as
        ? winProbability({ liveProjected: hs.projected, variance: hs.variance }, { liveProjected: as.projected, variance: as.variance })
        : fromBoard && hs && as
          ? boardWinProb(hs, as, flip)
          : m.homeWinProb);
    return {
      id: m.id,
      week: m.week,
      status,
      label: matchupRoundLabel(m, ctx.settings),
      homeWinProb,
      isMine: !!myId && (m.homeTeamId === myId || m.awayTeamId === myId),
      home: side(m.homeTeam, hs, true, m.homeSeed),
      away: side(m.awayTeam, as, false, m.awaySeed),
      game,
    };
  });
  const isFinal = (label: string | null) => !!label && /^Championship\b/.test(label);
  cards.sort((a, b) => Number(b.isMine) - Number(a.isMine) || Number(isFinal(b.label)) - Number(isFinal(a.label)));
  const games = [...new Set(board.games.values())].sort((a, b) => a.startTime.getTime() - b.startTime.getTime() || a.id.localeCompare(b.id));
  return { cards, games: games.map(toGameLite) };
}

export async function loadBigPlays(leagueId: string, season: number, week: number, opts: { teamIds?: string[]; take?: number } = {}): Promise<BigPlay[]> {
  const events = await db.scoringEvent.findMany({
    where: { leagueId, season, week },
    include: { player: { select: { fullName: true, position: true, team: true } } },
    orderBy: { createdAt: "desc" },
    take: opts.teamIds ? 200 : opts.take ?? 40,
  });
  const spots = await db.rosterSpot.findMany({
    where: { leagueId, playerId: { in: [...new Set(events.map((e) => e.playerId))] } },
    select: { playerId: true, team: { select: { id: true, abbrev: true, primaryColor: true } } },
  });
  const teamBy = new Map(spots.map((s) => [s.playerId, s.team]));
  let out: BigPlay[] = events.map((e) => ({
    id: e.id,
    playerId: e.playerId,
    playerName: e.player.fullName,
    position: e.player.position,
    nflTeam: e.player.team,
    statKey: e.statKey,
    points: e.points,
    description: e.description ?? e.player.fullName,
    fantasyTeam: teamBy.get(e.playerId) ?? null,
    at: e.createdAt.toISOString(),
  }));
  if (opts.teamIds) out = out.filter((p) => p.fantasyTeam && opts.teamIds!.includes(p.fantasyTeam.id)).slice(0, opts.take ?? 40);
  return out;
}

// ───────────────────────────── matchup detail ─────────────────────────────

/** injury designations that keep a player from playing: no easy / hard tint on his opponent */
const CANT_PLAY = new Set(["Out", "IR", "Doubtful", "PUP", "Sus"]);

/** The opponent's points allowed to his position, as the Roster's OPRK tint (green easy, red hard). */
function oppTone(l: StarterLine, dvp: DvpTable | null): "easy" | "hard" | null {
  const p = l.player;
  if (!p || !dvp || !l.game || !p.team || (p.injuryStatus && CANT_PLAY.has(p.injuryStatus))) return null;
  const opp = l.game.homeTeam === p.team ? l.game.awayTeam : l.game.homeTeam;
  const pos = normalizePosition(p.position);
  const e = dvp.get(pos, opp);
  if (!e) return null;
  const tone = difficultyFor(e.rank, dvp.teamCount[pos] ?? 0);
  return tone === "easy" ? "easy" : tone === "tough" ? "hard" : null;
}

function cell(l: StarterLine, slotLabel: string, dvp: DvpTable | null = null): PlayerCell {
  const p = l.player;
  return {
    slot: l.slot,
    slotLabel,
    player: p ? { id: p.id, name: p.fullName, position: p.position, nflTeam: p.team, injuryStatus: p.injuryStatus, espnId: p.espnId ?? null } : null,
    points: l.points,
    projected: l.projected,
    liveProjected: Math.round(l.liveProjected * 100) / 100,
    gameState: l.gameState,
    gameId: l.game?.id ?? null,
    opp: p ? opponentLabel(p.team, l.game) : "",
    statLine: p ? statLine(l.pts?.stats ?? null, p.position) : "",
    breakdown: (l.pts?.breakdown ?? []).map((b) => ({ label: b.label, value: b.value, points: b.points })),
    remaining: l.remainingFraction,
    autoSubFor: l.autoSubFor?.fullName ?? null,
    oppTone: l.game?.state === "pre" ? oppTone(l, dvp) : null,
  };
}

function matchupSide(team: TeamWithOwner, score: TeamWeekScore, seed: number | null, standings: Map<string, StandingRow>, settings: LeagueSettings, stored: { score: number; projected: number }, dvp: DvpTable | null = null): MatchupSide {
  const starters = score.starters.map((s) => cell(s, s.label, dvp));
  const bench = score.bench.filter((b) => b.slot === "BN").map((b) => cell(b, "BN", dvp));
  const reserve = score.bench.filter((b) => b.slot !== "BN").map((b) => cell(b, b.slot, dvp));
  // best possible lineup from actual points (starters + active bench)
  const pool = [...score.starters, ...score.bench.filter((b) => b.slot === "BN")].filter((l) => l.player);
  const value = new Map(pool.map((l) => [l.player!.id, l.points]));
  const best = optimalLineup(pool.map((l) => ({ id: l.player!.id, position: l.player!.position })), value, settings);
  const optimal = Math.round((best.reduce((a, s) => a + (s.playerId ? value.get(s.playerId) ?? 0 : 0), 0) + score.adjustments) * 100) / 100;
  return {
    team: teamRef(team, standings),
    seed,
    score: stored.score,
    projected: score.projected,
    liveProjected: stored.projected,
    ...sideCounts(score),
    starters,
    bench,
    reserve,
    benchPoints: score.benchPoints,
    optimalPoints: optimal,
    adjustments: score.adjustments,
  };
}

/** A week of a multi-week playoff game on the matchup page: the game context plus the home team's whole-game odds. */
export type MatchupGameView = PlayoffGameContext & { homeWinProb: number };

/**
 * One matchup for the matchup page. `matchup.homeWinProb` is the week's own (pre-game from projections, otherwise the
 * stored row's); for a week of a multi-week playoff game `matchup.game` adds the combined score and the whole-game odds.
 */
export async function loadMatchupDetail(ctx: LeagueContext, id: string) {
  const m = await db.matchup.findFirst({ where: { id, leagueId: ctx.league.id }, include: { homeTeam: { include: teamInclude }, awayTeam: { include: teamInclude } } });
  if (!m) return null;
  const weekRows = await db.matchup.findMany({ where: { leagueId: ctx.league.id, season: m.season, week: m.week }, select: { updatedAt: true, status: true, id: true } });
  let matchup = m;
  if (await ensureFreshMatchups(ctx, m.season, m.week, weekRows)) {
    matchup = (await db.matchup.findFirst({ where: { id }, include: { homeTeam: { include: teamInclude }, awayTeam: { include: teamInclude } } }))!;
  }
  const teamIds = [matchup.homeTeamId, matchup.awayTeamId].filter((x): x is string => !!x);
  const [standings, board, wp, others, contexts, dvp] = await Promise.all([
    standingsMap(ctx),
    weekBoard(ctx.league.id, matchup.season, matchup.week, ctx.settings, { teamIds }),
    db.winProbPoint.findMany({ where: { matchupId: id }, orderBy: { at: "asc" }, take: 2000 }),
    db.matchup.findMany({ where: { leagueId: ctx.league.id, season: matchup.season, week: matchup.week }, include: { homeTeam: true, awayTeam: true }, orderBy: { id: "asc" } }),
    playoffGamesFor(ctx.league.id, matchup.season, [matchup]),
    // the opponent tint on pregame game lines (the Roster's OPRK: points allowed through the week before)
    matchup.season === ctx.season && matchup.status !== "FINAL" ? getDefenseVsPosition(matchup.season, Math.min(ctx.week, matchup.week) - 1, ctx.settings).catch(() => null) : Promise.resolve(null),
  ]);
  // a week of a multi-week playoff game: its combined score and the odds of winning the whole game (the figure the
  // stored row and live events carry); the page also gets the week's own odds so a view without the game context
  // shows odds that match the week's scores
  const context = contexts.get(matchup.id) ?? null;
  const gameWinProb = context ? (await playoffGameOdds(ctx.league.id, matchup.season, ctx.settings, [matchup], contexts, new Map([[matchup.week, board.teams]]))).get(matchup.id) : undefined;
  const game: MatchupGameView | null = context ? { ...context, homeWinProb: gameWinProb ?? matchup.homeWinProb } : null;
  // what the week's games and stats say (these two teams' lines, the week's other rows): a row still UPCOMING once play
  // has started reads LIVE, with the board's live numbers, until its refresh lands
  const derived = weekMatchupStatus([...new Set(board.games.values())], anyPlayedStats(board.teams.values()) || others.some((o) => o.status !== "UPCOMING"));
  const status = displayMatchupStatus(matchup.status, derived);
  const upcoming = status === "UPCOMING";
  const fromBoard = status !== matchup.status;
  const hs = matchup.homeTeamId ? board.teams.get(matchup.homeTeamId) : undefined;
  const as = matchup.awayTeamId ? board.teams.get(matchup.awayTeamId) : undefined;
  const shown = (t: TeamWeekScore, score: number, projected: number) => (upcoming ? { score: 0, projected: t.projected } : fromBoard ? { score: t.points, projected: t.liveProjected } : { score, projected });
  const home = matchup.homeTeam && hs ? matchupSide(matchup.homeTeam, hs, matchup.homeSeed, standings, ctx.settings, shown(hs, matchup.homeScore, matchup.homeProjected), dvp) : null;
  const away = matchup.awayTeam && as ? matchupSide(matchup.awayTeam, as, matchup.awaySeed, standings, ctx.settings, shown(as, matchup.awayScore, matchup.awayProjected), dvp) : null;
  const flip = ctx.settings.niche.reverseScoringWeek === matchup.week && !matchup.isPlayoff;
  const homeWinProb =
    upcoming && hs && as
      ? winProbability({ liveProjected: hs.projected, variance: hs.variance }, { liveProjected: as.projected, variance: as.variance })
      : fromBoard && hs && as
        ? boardWinProb(hs, as, flip)
        : matchup.homeWinProb;
  const games: Record<string, GameLite> = {};
  for (const g of new Set(board.games.values())) games[g.id] = toGameLite(g as NflGame);
  const wpHistory: WpPoint[] = wp.map((p) => ({ at: p.at.toISOString(), homeWinProb: p.homeWinProb, homeScore: p.homeScore, awayScore: p.awayScore }));
  const plays = await loadBigPlays(ctx.league.id, matchup.season, matchup.week, { teamIds, take: 30 });
  return {
    // locked: an imported result (Matchup.locked) — its stored score is official, the lineups weren't imported
    matchup: { id: matchup.id, week: matchup.week, season: matchup.season, status, homeWinProb, label: matchupRoundLabel(matchup, ctx.settings), isPlayoff: matchup.isPlayoff, game, locked: matchup.locked, source: matchup.source },
    home,
    away,
    games,
    wpHistory,
    plays,
    others: others.map((o) => ({
      id: o.id,
      status: displayMatchupStatus(o.status, derived),
      home: o.homeTeam ? { id: o.homeTeam.id, abbrev: o.homeTeam.abbrev, primaryColor: o.homeTeam.primaryColor, score: o.homeScore, projected: o.homeProjected } : null,
      away: o.awayTeam ? { id: o.awayTeam.id, abbrev: o.awayTeam.abbrev, primaryColor: o.awayTeam.primaryColor, score: o.awayScore, projected: o.awayProjected } : null,
    })),
  };
}

export type MatchupDetail = NonNullable<Awaited<ReturnType<typeof loadMatchupDetail>>>;

export interface WeekNeighbor {
  week: number;
  href: string;
  /** a playoff week's round ("Semifinals"): the week sheet's trophy chip */
  round?: string | null;
}

export interface WeekNav {
  prev: WeekNeighbor | null;
  next: WeekNeighbor | null;
  /** every fantasy week of the season, for the week sheet's chips (weeks with nowhere to go are left out) */
  weeks: WeekNeighbor[];
  /** the league's current week (this season), for the chips' dot; null for a past season */
  currentWeek: number | null;
}

/**
 * The Matchup page's week navigation: the ‹ › arrows and the week sheet's chips. Each week goes to the same pairing
 * that week, else my team's game, else either team's game, else that week's scoreboard (weekNeighborTarget). The
 * arrows are null past the season's first or last fantasy week (settings). One query for the whole season.
 */
export async function loadWeekNeighbors(ctx: LeagueContext, m: { season: number; week: number }, teams: { leftId: string | null; rightId: string | null }): Promise<WeekNav> {
  const first = ctx.settings.general.firstWeek;
  const last = lastFantasyWeek(ctx.settings);
  const rows =
    last >= first
      ? await db.matchup.findMany({
          where: { leagueId: ctx.league.id, season: m.season, week: { gte: first, lte: last } },
          select: { id: true, week: true, homeTeamId: true, awayTeamId: true, isPlayoff: true, isConsolation: true, label: true },
          // the order /scoring/my prefers: a playoff game before a consolation one
          orderBy: [{ isPlayoff: "desc" }, { isConsolation: "asc" }, { id: "asc" }],
        })
      : [];
  const myId = ctx.myTeam?.id ?? null;
  // An earlier season's playoff weeks keep that season's own round names (C5): its stored playoff rows' labels, the
  // multi-week "(Wk n of m)" suffix stripped as gameLeg (@/components/league/score-strip) parses it; this season's
  // settings may have moved the playoff start or changed the format since.
  const storedRound = (w: number): string | null => {
    const r = rows.find((x) => x.week === w && x.isPlayoff && !x.isConsolation && x.label) ?? rows.find((x) => x.week === w && x.isPlayoff && x.label);
    return r?.label ? r.label.replace(/ \(Wk \d+ of \d+\)$/, "") : null;
  };
  const at = (w: number): WeekNeighbor | null => {
    if (w < first || w > last) return null;
    const round = m.season === ctx.season ? (playoffWeekInfo(w, ctx.settings)?.label ?? null) : storedRound(w);
    const id = weekNeighborTarget(rows.filter((r) => r.week === w), teams, myId);
    // no game for either team that week: that week's scoreboard (this season only; /scoring has no past seasons)
    if (!id) return m.season === ctx.season ? { week: w, href: `/scoring?week=${w}`, round } : null;
    return { week: w, href: `/scoring/${id}`, round };
  };
  const weeks = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => at(first + i)).filter((w): w is WeekNeighbor => !!w);
  return { prev: at(m.week - 1), next: at(m.week + 1), weeks, currentWeek: m.season === ctx.season ? ctx.week : null };
}
export type OtherMatchup = MatchupDetail["others"][number];
