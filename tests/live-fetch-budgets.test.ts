// The live tick's ESPN scoreboard request takes the tick's budget (src/lib/sync/espn-schedule.ts syncWeekGames with
// `live`): one short try normally (LIVE_FETCH_BUDGETS), the longer tries with retries in the slow window after a failed
// tick (SLOW_FETCH_BUDGETS). Runs against a stand-in ESPN that answers 503 (no network, no database: the request fails
// before anything is read or written).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIVE_FETCH_BUDGETS, SLOW_FETCH_BUDGETS } from "@/lib/live/cadence";

test("the live scoreboard request: one 8 s try by default, three 20 s tries in the slow window", async () => {
  const { syncWeekGames } = await import("@/lib/sync/espn-schedule");
  const realFetch = globalThis.fetch;
  const realSetTimeout = globalThis.setTimeout;
  /** the abort timer of each try, in order */
  const tries: number[] = [];
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return new Response("busy", { status: 503 });
  }) as typeof fetch;
  // abort timers (5 s and up) are recorded and kept; the retry backoffs (under 5 s) run at once, so the test doesn't wait
  globalThis.setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) => {
    const delay = ms ?? 0;
    if (delay >= 5_000) tries.push(delay);
    return realSetTimeout(fn, delay >= 5_000 ? delay : 0, ...rest);
  }) as typeof setTimeout;
  try {
    await assert.rejects(syncWeekGames(2030, 14, "REG", { live: true }), /HTTP 503/);
    assert.deepEqual(tries, [LIVE_FETCH_BUDGETS.espnTimeoutMs], "one try of 8 s");
    assert.equal(requests, 1);

    tries.length = 0;
    requests = 0;
    await assert.rejects(syncWeekGames(2030, 14, "REG", { live: true, timeoutMs: SLOW_FETCH_BUDGETS.espnTimeoutMs, retries: SLOW_FETCH_BUDGETS.espnRetries }), /HTTP 503/);
    assert.deepEqual(tries, [20_000, 20_000, 20_000], "three tries of 20 s");
    assert.equal(requests, 3);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realSetTimeout;
  }
});
