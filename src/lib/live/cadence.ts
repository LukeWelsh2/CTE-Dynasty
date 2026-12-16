// How often the live-scoring poller works (pure: no database, no fetch; safe anywhere).
//
// The job ticks every LIVE_POLL_SECONDS (5 by default) and a tick is cheap enough for that: while a game is in progress
// or about to kick off every tick checks both feeds. After the games, when only a recently final game keeps the poller
// awake (late stat corrections), a full check runs every AFTER_GAMES_TICK_MS and the ticks between return at once. A
// tick that finds no stat and no game change skips the pipeline (matchup recompute, events, alerts), except for a
// heartbeat (heartbeatGapMs) that keeps the matchup rows at most PIPELINE_HEARTBEAT_MS old, so lineup and projection
// changes still reach them. An unchanged stats feed is trusted for at most LIVE_FULL_COMPARE_MS before it is compared
// in full again (fullCompareDue), and after a failed tick the feeds get longer time budgets for SLOW_PROVIDER_MS
// (liveFetchBudgets).

export const LIVE_POLL_DEFAULT_SECONDS = 5;
export const LIVE_POLL_MIN_SECONDS = 5;
export const LIVE_POLL_MAX_SECONDS = 60;

/**
 * The live-scoring poll interval in seconds: LIVE_POLL_SECONDS rounded to a whole number and kept within 5-60; 5 when
 * it is unset, blank or not a number. The job's schedule, the scheduler's start-up log and the NFL Games page all
 * read it here.
 */
export function livePollSeconds(raw: string | undefined = process.env.LIVE_POLL_SECONDS): number {
  const n = raw !== undefined && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return LIVE_POLL_DEFAULT_SECONDS;
  return Math.min(LIVE_POLL_MAX_SECONDS, Math.max(LIVE_POLL_MIN_SECONDS, Math.round(n)));
}

/** After the games (only a recently final game keeps the poller awake), a full tick at most this often. */
export const AFTER_GAMES_TICK_MS = 30_000;
/**
 * The pipeline runs at least this often while the poller is awake, even when nothing changed: it rewrites the week's
 * matchup rows, so they stay younger than MATCHUP_REFRESH_GAP_MS (game-freshness.ts) and a page load never has to
 * recompute the week itself.
 */
export const PIPELINE_HEARTBEAT_MS = 60_000;

/**
 * How long after its last run a quiet tick runs the pipeline anyway, at a poll interval of `pollSeconds`: one interval
 * short of PIPELINE_HEARTBEAT_MS, so the run lands on the last tick before the matchup rows would be older than that
 * (every 55 s at the default 5 s interval, every 40 s at 20 s, every tick from 30 s up).
 */
export function heartbeatGapMs(pollSeconds: number): number {
  return Math.max(0, PIPELINE_HEARTBEAT_MS - pollSeconds * 1000);
}

/**
 * A scheduled tick starts a few milliseconds after its second, so the gaps above are measured with this much slack:
 * at a 5 s cadence the after-games check then runs every 30 s, not every 35 s, and the heartbeat every 55 s, not 60 s.
 */
const TICK_SLACK_MS = 1_000;

/** After the games: is a full tick due (the last one started at `lastFullTickMs`, 0 = none yet in this process)? */
export function afterGamesTickDue(lastFullTickMs: number, nowMs: number, gapMs = AFTER_GAMES_TICK_MS): boolean {
  return nowMs - lastFullTickMs >= gapMs - TICK_SLACK_MS;
}

export interface PipelineDueInput {
  /** the stored stat lines differ from the last completed tick's (this tick wrote or removed rows, or another writer did) */
  statsChanged: boolean;
  /** the games differ from the last completed tick's (the poller's gamesKey: state, clock, score, ball) */
  gamesChanged: boolean;
  /** the previous tick failed: it may have written game rows or stat lines that never reached the pipeline */
  previousFailed: boolean;
  /** start of the last tick whose pipeline ran to the end (ms); null = none yet in this process */
  lastRunMs: number | null;
  nowMs: number;
}

/**
 * Does this tick run the pipeline? Yes when the stats or the games changed, on the first tick of the process, after a
 * failed tick, and as a heartbeat once `heartbeatMs` has passed since the last run (the poller passes heartbeatGapMs
 * for its interval). A quiet tick (none of these) skips it: nothing it would recompute or publish has changed.
 */
export function pipelineDue(p: PipelineDueInput, heartbeatMs = PIPELINE_HEARTBEAT_MS): boolean {
  if (p.statsChanged || p.gamesChanged || p.previousFailed || p.lastRunMs === null) return true;
  return p.nowMs - p.lastRunMs >= heartbeatMs - TICK_SLACK_MS;
}

/**
 * The live stats request trusts an unchanged feed (a 304, or the same ETag) only while the feed was last compared in
 * full less than this long ago; then it asks for the whole feed and compares it with the stored lines once more. That
 * reruns what an unchanged feed never reaches (the exact missed field goal distances with their ESPN retries and the
 * after-game check), and repairs within a minute a write the week's fingerprint cannot see (a writer whose clock is
 * behind, two syncs of one week committing out of order).
 */
export const LIVE_FULL_COMPARE_MS = 60_000;

/**
 * Is the live stats feed due a full compare (the last one was made by the tick that started at `comparedAtMs`)? A
 * missing or unreadable time (NaN, e.g. a mark kept across a dev hot reload from code that had none) counts as due.
 */
export function fullCompareDue(comparedAtMs: number, nowMs: number, gapMs = LIVE_FULL_COMPARE_MS): boolean {
  return !(nowMs - comparedAtMs < gapMs - TICK_SLACK_MS);
}

/** How long one live tick may wait for each feed. */
export interface LiveFetchBudgets {
  /** the ESPN scoreboard: the timeout of each try (ms) */
  espnTimeoutMs: number;
  /** the ESPN scoreboard: tries after the first one */
  espnRetries: number;
  /** the Sleeper week stats: one try, this long at most (ms) */
  statsTimeoutMs: number;
}

/** A healthy tick: one short try per feed, since the next tick is seconds away. */
export const LIVE_FETCH_BUDGETS: Readonly<LiveFetchBudgets> = { espnTimeoutMs: 8_000, espnRetries: 0, statsTimeoutMs: 12_000 };
/** After a failed tick: what the 20-second poller allowed (ESPN 20 s with 2 retries, Sleeper 45 s). */
export const SLOW_FETCH_BUDGETS: Readonly<LiveFetchBudgets> = { espnTimeoutMs: 20_000, espnRetries: 2, statsTimeoutMs: 45_000 };
/** A failed tick gives the feeds the longer budgets for this long (each failure starts it again). */
export const SLOW_PROVIDER_MS = 5 * 60_000;

/**
 * The fetch budgets of a tick starting at `nowMs`: the longer ones until `slowUntilMs` (set by a failed tick to its
 * failure time + SLOW_PROVIDER_MS; 0 = none), so a provider that turns slow stretches the ticks instead of failing
 * every one, then the short ones again.
 */
export function liveFetchBudgets(slowUntilMs: number, nowMs: number): Readonly<LiveFetchBudgets> {
  return nowMs < slowUntilMs ? SLOW_FETCH_BUDGETS : LIVE_FETCH_BUDGETS;
}
