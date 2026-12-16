// What a quiet job's failures write to the server log (src/lib/jobs/failure-log.ts, used by runJob for the live poller
// and the draft clock): the first failure with its stack, then at most one summary line a minute, one line on recovery.
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUIET_FAILURE_LOG_MS, quietFailureStep, type QuietFailures } from "@/lib/jobs/failure-log";

const T0 = Date.parse("2030-12-08T18:00:00Z");
const SEC = 1_000;

test("a quiet job that keeps failing logs its stack once, then a line a minute, then one line when it recovers", () => {
  assert.equal(QUIET_FAILURE_LOG_MS, 60 * SEC);
  const err = (m: string) => {
    const e = new Error(m);
    e.stack = `Error: ${m}\n    at fetchJson (http.ts:21)\n    at liveTick (tick.ts:121)`;
    return e;
  };
  let state = null as QuietFailures | null;
  const lines: (string | null)[] = [];
  const step = (at: number, run: Parameters<typeof quietFailureStep>[3]) => {
    const r = quietFailureStep("live-scoring", state, at, run);
    state = r.state;
    lines.push(r.line);
    return r.line;
  };
  // read through a function: the assertions narrow a plain read of `state`, which step() keeps changing
  const current = (): QuietFailures | null => state;

  // all well: nothing
  assert.equal(step(T0 - 5 * SEC, { ok: true }), null);
  assert.equal(current(), null);

  // the first failure: the whole stack
  assert.equal(step(T0, { ok: false, error: err("HTTP 503 for scoreboard") }), "[job live-scoring] Error: HTTP 503 for scoreboard\n    at fetchJson (http.ts:21)\n    at liveTick (tick.ts:121)");
  assert.deepEqual(current(), { count: 1, since: T0, loggedAt: T0 });

  // every 5 s for the next minute: silent, but counted
  for (let t = 5; t < 60; t += 5) assert.equal(step(T0 + t * SEC, { ok: false, error: err("HTTP 503 for scoreboard") }), null);
  assert.equal(current()?.count, 12);

  // a minute after the last line: one summary line with the count, the start and the last message
  assert.equal(
    step(T0 + 60 * SEC, { ok: false, error: err("The operation was aborted due to timeout") }),
    "[job live-scoring] still failing: 13 failures in 60 s (since 2030-12-08T18:00:00.000Z); last: The operation was aborted due to timeout",
  );
  assert.equal(step(T0 + 65 * SEC, { ok: false, error: "plain string" }), null);
  assert.equal(step(T0 + 119 * SEC, { ok: false, error: "plain string" }), null);
  assert.equal(step(T0 + 120 * SEC, { ok: false, error: "plain string" }), "[job live-scoring] still failing: 16 failures in 2 min (since 2030-12-08T18:00:00.000Z); last: plain string");

  // works again: one line, and the next failure starts over with its stack
  assert.equal(step(T0 + 125 * SEC, { ok: true }), "[job live-scoring] recovered after 16 failures in 2 min");
  assert.equal(current(), null);
  assert.equal(step(T0 + 130 * SEC, { ok: true }), null);
  assert.match(step(T0 + 135 * SEC, { ok: false, error: err("HTTP 502") }) ?? "", /^\[job live-scoring\] Error: HTTP 502\n {4}at fetchJson/);
  assert.equal(step(T0 + 140 * SEC, { ok: true }), "[job live-scoring] recovered after 1 failure in 5 s");

  // an hour of failures every 5 s: 1 stack + 59 summary lines + 1 recovery line instead of 720 stacks
  state = null;
  lines.length = 0;
  for (let t = 0; t < 3600; t += 5) step(T0 + t * SEC, { ok: false, error: err("HTTP 503") });
  step(T0 + 3600 * SEC, { ok: true });
  assert.equal(lines.filter(Boolean).length, 61);
});
