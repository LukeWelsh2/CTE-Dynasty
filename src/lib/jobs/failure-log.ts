// What a quiet job's failures write to the server log (pure: no database, no clock of its own). Quiet jobs (the live
// poller every few seconds, the draft clock every 2 s) record no JobRun rows, so their failures go to the log; a
// provider outage would otherwise print a stack trace on every run, about 720 an hour at a 5-second cadence. Instead,
// per stretch of failures (failures less than QUIET_FAILURE_LOG_MS of successful runs apart): the first failure with
// its stack, then at most one line a minute (how many failures since when, and the last message), and a line when the
// job works again, at once after a line about failures and otherwise at the next minute. A provider that fails every
// other run therefore logs one stack and about a line a minute, not a stack and a "recovered" line per failure.

/** A quiet job's current stretch of failures. */
export interface QuietFailures {
  /** failed runs in this stretch */
  count: number;
  /** when the first of them happened (ms) */
  since: number;
  /** when a line about the stretch was last logged (ms) */
  loggedAt: number;
  /** when the latest of them happened (ms) */
  lastFailAt: number;
  /** failures since the last line (not yet counted in a logged line) */
  unlogged: number;
  /** the first successful run since the latest failure (ms); null while the job is failing */
  okSince: number | null;
  /** the last line said the job works again */
  saidRecovered: boolean;
}

/** At most one line a minute about a stretch (after its first), and a stretch ends after a minute without failures. */
export const QUIET_FAILURE_LOG_MS = 60_000;

/** The outcome of one run of a quiet job. */
export type QuietRun = { ok: true } | { ok: false; error: unknown };

export interface QuietFailureStep {
  /** the job's stretch of failures after this run (null once it has ended, or when there is none) */
  state: QuietFailures | null;
  /** the line to log, or null for nothing */
  line: string | null;
}

function lastMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failedFor(ms: number): string {
  return ms < 90_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`;
}

const failures = (n: number) => `${n} failure${n === 1 ? "" : "s"}`;

/** `ms` or more have passed since `at` (an unreadable `at` counts as long ago). */
const passed = (nowMs: number, at: number, ms: number) => !(nowMs - at < ms);

/** After one run of quiet job `name` at `nowMs`: its new failure state and the line to log, if any. */
export function quietFailureStep(name: string, state: QuietFailures | null, nowMs: number, run: QuietRun): QuietFailureStep {
  if (!run.ok) {
    if (!state) {
      const detail = run.error instanceof Error ? run.error.stack ?? run.error.message : String(run.error);
      const first: QuietFailures = { count: 1, since: nowMs, loggedAt: nowMs, lastFailAt: nowMs, unlogged: 0, okSince: null, saidRecovered: false };
      return { state: first, line: `[job ${name}] ${detail}` };
    }
    const next: QuietFailures = { ...state, count: state.count + 1, lastFailAt: nowMs, unlogged: state.unlogged + 1, okSince: null };
    if (!passed(nowMs, state.loggedAt, QUIET_FAILURE_LOG_MS)) return { state: next, line: null };
    return {
      state: { ...next, loggedAt: nowMs, unlogged: 0, saidRecovered: false },
      line: `[job ${name}] still failing: ${failures(next.count)} in ${failedFor(nowMs - state.since)} (since ${new Date(state.since).toISOString()}); last: ${lastMessage(run.error)}`,
    };
  }
  if (!state) return { state: null, line: null };
  let next: QuietFailures = { ...state, okSince: state.okSince ?? nowMs };
  let line: string | null = null;
  // something not yet said: the last line was about failures (say it works again at once), or failures came after the
  // last "works again" line (say it again, at most a minute after the last line)
  if (!state.saidRecovered || (state.unlogged > 0 && passed(nowMs, state.loggedAt, QUIET_FAILURE_LOG_MS))) {
    line = `[job ${name}] recovered after ${failures(state.count)} in ${failedFor(next.okSince! - state.since)}`;
    next = { ...next, loggedAt: nowMs, unlogged: 0, saidRecovered: true };
  }
  // the stretch ends once everything is said and a minute has passed without a failure
  const ended = next.saidRecovered && next.unlogged === 0 && passed(nowMs, next.lastFailAt, QUIET_FAILURE_LOG_MS);
  return { state: ended ? null : next, line };
}
