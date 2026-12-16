// The live-scoring tick's decisions, apart from its I/O: lib/live/poller.ts passes in the real feeds, database reads
// and pipeline (LiveTickDeps), tests pass stand-ins. It decides when a full tick runs, which fetch budgets it gets,
// what it remembers for the next tick, whether the pipeline runs and which stored stat lines count as "previous".
import type { NflGame } from "@prisma/client";
import type { StatMap } from "@/lib/scoring/engine";
import type { ConditionalResponse } from "@/lib/sync/http";
import type { LiveStatsMark, LiveStatsOptions, LiveWeekStats } from "@/lib/sync/sleeper";
import type { PipelineInput, PipelineLeague, PipelineResult } from "@/lib/live/pipeline";
import { AFTER_GAMES_TICK_MS, afterGamesTickDue, heartbeatGapMs, liveFetchBudgets, livePollSeconds, pipelineDue, SLOW_PROVIDER_MS } from "@/lib/live/cadence";

/** What the poller keeps between ticks (on globalThis, so a dev hot reload keeps it). */
export interface LiveMemory {
  lastSimCheck: number;
  /** the games as the last completed tick saw them (liveGamesKey) */
  gamesKey: string;
  /** what the last completed tick left for the week-stats feed it read (ETag, fingerprint, last full compare), by feed URL */
  stats: Map<string, LiveStatsMark>;
  /** when the last full tick (both feeds) started: the after-games cadence */
  lastFullTickMs: number;
  /** when the last tick whose pipeline ran to the end started; null = none yet in this process */
  lastPipelineMs: number | null;
  /** the previous tick failed: the next one runs the pipeline whatever changed */
  failed: boolean;
  /** until when (ms) the feeds get the longer budgets (liveFetchBudgets): a failed tick sets it; 0 = not set */
  slowUntilMs: number;
  /**
   * The stored stat lines from before the write of a tick that then failed (the oldest such snapshot, for its feed
   * URL), cleared when a tick completes. The next tick diffs against it instead of the database, which already holds
   * the failed tick's lines, so their scoring events and touchdown alerts are not lost (events are de-duplicated).
   */
  carry: { url: string; previous: Map<string, StatMap> } | null;
}

/** The poller's memory with every field set: `held` is completed in place (an older shape gets the missing fields). */
export function liveMemory(held: Partial<LiveMemory> = {}): LiveMemory {
  held.lastSimCheck ??= 0;
  held.gamesKey ??= "";
  held.stats ??= new Map();
  held.lastFullTickMs ??= 0;
  held.lastPipelineMs ??= null;
  held.failed ??= false;
  held.slowUntilMs ??= 0;
  held.carry ??= null;
  return held as LiveMemory;
}

/** The I/O of a live tick (lib/live/poller.ts: ESPN scoreboard, Sleeper week stats, leagues, the pipeline). */
export interface LiveTickDeps {
  /** the week's games from the ESPN scoreboard, changed rows written; within this tick's budget */
  syncGames(season: number, week: number, budget: { timeoutMs: number; retries: number }): Promise<NflGame[]>;
  /** the week-stats feed's URL (the key of LiveMemory.stats) */
  statsUrl(season: number, week: number): string;
  /** requestLiveWeekStats */
  requestStats(season: number, week: number, mark: LiveStatsMark | null, opts: LiveStatsOptions): Promise<ConditionalResponse>;
  /** liveWeekStats */
  applyStats(season: number, week: number, response: ConditionalResponse, mark: LiveStatsMark | null, opts: LiveStatsOptions): Promise<LiveWeekStats>;
  /** the leagues playing this NFL week */
  leagues(season: number, week: number): Promise<PipelineLeague[]>;
  /** processWeekUpdate */
  pipeline(input: PipelineInput): Promise<PipelineResult>;
  /** the poll interval in seconds (default livePollSeconds()) */
  pollSeconds?: number;
  /** the clock of the slow-provider window (default Date.now) */
  clock?: () => number;
}

/** A game as liveGamesKey reads it. */
export type LiveGameKeyFields = Pick<NflGame, "id" | "state" | "period" | "clock" | "statusDetail" | "startTime" | "homeScore" | "awayScore" | "possession" | "redZone">;

/**
 * What the live screens show of the week's games, as one string: state, quarter, clock, status text ("Halftime",
 * "End of 3rd", a delay), kickoff time, score, ball and red zone. The tick publishes nfl.games (and runs the pipeline)
 * when it differs from the last completed tick's.
 */
export function liveGamesKey(games: readonly LiveGameKeyFields[]): string {
  return JSON.stringify(
    games.map((x) => [x.id, x.state, x.period, x.clock, x.statusDetail, new Date(x.startTime).getTime(), x.homeScore, x.awayScore, x.possession, x.redZone]),
  );
}

export interface FullTickInput {
  season: number;
  week: number;
  /** the games keeping the poller awake (in progress, about to kick off, or recently final); at least one */
  awake: readonly { state: string }[];
  now: Date;
}

/**
 * A tick once the poller is awake for a real week. After the games (only final games keep it awake, for late stat
 * changes) a full tick runs every AFTER_GAMES_TICK_MS and the ticks between return at once. A failed tick makes the
 * next one run the pipeline whatever changed, and gives the feeds the longer budgets for SLOW_PROVIDER_MS from the
 * failure, so a provider that turned slow stretches the ticks instead of failing each one.
 */
export async function fullLiveTick(deps: LiveTickDeps, mem: LiveMemory, t: FullTickInput): Promise<string> {
  if (t.awake.every((x) => x.state === "post") && !afterGamesTickDue(mem.lastFullTickMs, t.now.getTime())) {
    return `live week ${t.week}: games final, checking every ${AFTER_GAMES_TICK_MS / 1000}s`;
  }
  mem.lastFullTickMs = t.now.getTime();
  try {
    const message = await liveTick(deps, mem, t.season, t.week, t.now);
    mem.failed = false;
    return message;
  } catch (e) {
    mem.failed = true;
    mem.slowUntilMs = (deps.clock ?? Date.now)() + SLOW_PROVIDER_MS;
    throw e;
  }
}

/** One full tick: both feeds, the changed rows, then the pipeline unless the tick is quiet. */
export async function liveTick(deps: LiveTickDeps, mem: LiveMemory, season: number, week: number, now: Date): Promise<string> {
  const nowMs = now.getTime();
  const budget = liveFetchBudgets(mem.slowUntilMs, nowMs);
  // (a) game clocks / scores / possession (the changed rows are written as soon as ESPN answers) and (b) the week's
  // stat feed, requested at the same time; a failure of either fails the tick once both have settled
  const url = deps.statsUrl(season, week);
  const held = mem.stats.get(url) ?? null;
  // with a carried snapshot (a tick failed after its write) the feed is compared in full, never skipped, so this
  // tick's pipeline diffs that snapshot against the lines as they are now
  const mark = held && mem.carry?.url === url ? { ...held, comparedAt: Number.NEGATIVE_INFINITY } : held;
  const statsOpts: LiveStatsOptions = { nowMs, timeoutMs: budget.statsTimeoutMs };
  const [gamesRes, feedRes] = await Promise.allSettled([
    deps.syncGames(season, week, { timeoutMs: budget.espnTimeoutMs, retries: budget.espnRetries }),
    deps.requestStats(season, week, mark, statsOpts),
  ]);
  if (gamesRes.status === "rejected") throw gamesRes.reason;
  if (feedRes.status === "rejected") throw feedRes.reason;
  const games = gamesRes.value;
  const gamesKey = liveGamesKey(games);
  const gamesChanged = gamesKey !== mem.gamesKey;

  // (c) stat lines (previous = what the DB had, next = provider now), after the game rows: exact missed field goal
  // distances look at the games' states
  const stats = await deps.applyStats(season, week, feedRes.value, mark, statsOpts);
  // the lines are written: until a tick completes, keep the oldest unhandled snapshot (see LiveMemory.carry)
  if (!stats.skipped && mem.carry?.url !== url) mem.carry = { url, previous: stats.previous };
  const inProgress = games.filter((x) => x.state === "in").length;
  // only what this tick has fully handled is remembered (see liveWeekStats)
  const remember = () => {
    mem.gamesKey = gamesKey;
    mem.stats.clear();
    mem.stats.set(url, stats.mark);
    mem.carry = null;
  };

  const due = { statsChanged: stats.changed, gamesChanged, previousFailed: mem.failed, lastRunMs: mem.lastPipelineMs, nowMs };
  if (!pipelineDue(due, heartbeatGapMs(deps.pollSeconds ?? livePollSeconds()))) {
    remember();
    return `live week ${week}: ${inProgress} in progress, no changes${stats.skipped ? " (stats feed unchanged)" : ""}`;
  }

  // (d-f) leagues currently playing this NFL week
  const leagues = await deps.leagues(season, week);

  // First sync of the week arriving mid-game (poller was down at kickoff): record the plays, but don't fire a burst of
  // stale touchdown alerts.
  const previous = !stats.skipped && mem.carry ? mem.carry.previous : stats.previous;
  const { next } = stats;
  const catchUp = previous.size === 0 && [...next.values()].some((st) => (st.pass_td ?? 0) + (st.rush_td ?? 0) + (st.rec_td ?? 0) > 0);
  const res = await deps.pipeline({ season, week, previous, next, leagues, games, gamesChanged, sendAlerts: !catchUp });
  remember();
  mem.lastPipelineMs = nowMs;
  return `live week ${week}: ${inProgress} in progress, ${res.changedPlayers} players changed, ${res.events} plays, ${res.matchupsChanged} matchups, ${res.alerts} alerts${catchUp ? " (catch-up sync, alerts suppressed)" : ""}`;
}
