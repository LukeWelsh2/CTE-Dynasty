// What a quiet job's failures write to the server log (src/lib/jobs/failure-log.ts, used by runJob for the live poller
// and the draft clock): per stretch of failures, the first with its stack, then at most one line a minute, and a line
// when the job works again; failures less than a minute of successful runs apart belong to one stretch.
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
  assert.deepEqual(current(), { count: 1, since: T0, loggedAt: T0, lastFailAt: T0, unlogged: 0, okSince: null, saidRecovered: false });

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

  // works again: one line at once (the last line was about failures)
  assert.equal(step(T0 + 125 * SEC, { ok: true }), "[job live-scoring] recovered after 16 failures in 2 min");
  assert.equal(step(T0 + 130 * SEC, { ok: true }), null);
  // a failure within a minute of the last one continues the stretch: no stack, counted, said at the next minute
  assert.equal(step(T0 + 135 * SEC, { ok: false, error: err("HTTP 502") }), null);
  assert.equal(current()?.count, 17);
  assert.equal(step(T0 + 140 * SEC, { ok: true }), null);
  assert.equal(step(T0 + 180 * SEC, { ok: true }), null);
  assert.equal(step(T0 + 185 * SEC, { ok: true }), "[job live-scoring] recovered after 17 failures in 2 min");
  assert.notEqual(current(), null, "the stretch lasts until a minute has passed without a failure");
  assert.equal(step(T0 + 195 * SEC, { ok: true }), null);
  assert.equal(current(), null, "a minute without a failure, everything said: the stretch is over");
  // the next failure starts a new stretch, with its stack
  assert.match(step(T0 + 200 * SEC, { ok: false, error: err("HTTP 502") }) ?? "", /^\[job live-scoring\] Error: HTTP 502\n {4}at fetchJson/);
  assert.equal(step(T0 + 205 * SEC, { ok: true }), "[job live-scoring] recovered after 1 failure in 5 s");
  assert.equal(step(T0 + 260 * SEC, { ok: true }), null);
  assert.equal(current(), null);

  // an hour of failures every 5 s: 1 stack + 59 summary lines + 1 recovery line instead of 720 stacks
  state = null;
  lines.length = 0;
  for (let t = 0; t < 3600; t += 5) step(T0 + t * SEC, { ok: false, error: err("HTTP 503") });
  step(T0 + 3600 * SEC, { ok: true });
  assert.equal(lines.filter(Boolean).length, 61);
});

test("a provider that fails every other run logs one stack and about a line a minute, not a stack and a line per failure", () => {
  const err = (m: string) => {
    const e = new Error(m);
    e.stack = `Error: ${m}\n    at fetchJson (http.ts:21)`;
    return e;
  };
  let state = null as QuietFailures | null;
  const lines: { at: number; line: string }[] = [];
  const step = (at: number, run: Parameters<typeof quietFailureStep>[3]) => {
    const r = quietFailureStep("live-scoring", state, at, run);
    state = r.state;
    if (r.line) lines.push({ at, line: r.line });
  };
  // ten minutes of fail / ok / fail / ok every 5 s, then two minutes of ok
  for (let t = 0; t < 600; t += 5) step(T0 + t * SEC, t % 10 === 0 ? { ok: false, error: err("HTTP 503") } : { ok: true });
  for (let t = 600; t < 720; t += 5) step(T0 + t * SEC, { ok: true });
  assert.equal(lines.filter((l) => l.line.includes("\n    at ")).length, 1, "one stack");
  assert.equal(lines.length, 12, lines.map((l) => `${(l.at - T0) / SEC}: ${l.line.split("\n")[0]}`).join("\n"));
  assert.deepEqual(
    lines.map((l) => (l.at - T0) / SEC),
    [0, 5, 65, 125, 185, 245, 305, 365, 425, 485, 545, 605],
  );
  assert.equal(lines.at(-1)!.line, "[job live-scoring] recovered after 60 failures in 10 min", "every failure counted");
  assert.equal(state, null, "over once a minute has passed without a failure");
});
