// What a quiet job's failures write to the server log (pure: no database, no clock of its own). Quiet jobs (the live
// poller every few seconds, the draft clock every 2 s) record no JobRun rows, so their failures go to the log; a
// provider outage would otherwise print a stack trace on every run, about 720 an hour at a 5-second cadence. Instead:
// the first failure with its stack, then at most one summary line a minute (how many failures since when, and the
// last message), and one line when the job works again.

/** A quiet job's failures since its last successful run. */
export interface QuietFailures {
  /** failed runs since the last success */
  count: number;
  /** when the first of them happened (ms) */
  since: number;
  /** when a line about them was last logged (ms) */
  loggedAt: number;
}

/** At most one "still failing" line this often (ms). */
export const QUIET_FAILURE_LOG_MS = 60_000;

/** The outcome of one run of a quiet job. */
export type QuietRun = { ok: true } | { ok: false; error: unknown };

export interface QuietFailureStep {
  /** the job's failures after this run (null once it has succeeded) */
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

/** After one run of quiet job `name` at `nowMs`: its new failure state and the line to log, if any. */
export function quietFailureStep(name: string, state: QuietFailures | null, nowMs: number, run: QuietRun): QuietFailureStep {
  if (run.ok) {
    if (!state) return { state: null, line: null };
    return { state: null, line: `[job ${name}] recovered after ${failures(state.count)} in ${failedFor(nowMs - state.since)}` };
  }
  if (!state) {
    const detail = run.error instanceof Error ? run.error.stack ?? run.error.message : String(run.error);
    return { state: { count: 1, since: nowMs, loggedAt: nowMs }, line: `[job ${name}] ${detail}` };
  }
  const next = { ...state, count: state.count + 1 };
  if (nowMs - state.loggedAt < QUIET_FAILURE_LOG_MS) return { state: next, line: null };
  next.loggedAt = nowMs;
  return {
    state: next,
    line: `[job ${name}] still failing: ${failures(next.count)} in ${failedFor(nowMs - state.since)} (since ${new Date(state.since).toISOString()}); last: ${lastMessage(run.error)}`,
  };
}
