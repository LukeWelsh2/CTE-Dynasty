// The NFL season/week state (src/lib/nfl/state.ts), asked for by every page load and every live tick: cached for 30
// minutes; when a refresh fails while a state is stored, it costs one short try and the stale state is used for the
// next 2 minutes; a cold start keeps the retries. Runs against stand-ins for the database and Sleeper.
import { test } from "node:test";
import assert from "node:assert/strict";

const MIN = 60_000;
type Stored = { key: string; value: Record<string, unknown> } | null;
let stored: Stored = null;
let upserts = 0;

// the database stand-in: @/lib/db reuses globalThis.__prisma, so it must be set before state.ts is imported
(globalThis as unknown as { __prisma?: unknown }).__prisma = {
  keyValue: {
    findUnique: async () => stored,
    upsert: async (args: { create: { key: string; value: Record<string, unknown> } }) => {
      upserts++;
      stored = { key: args.create.key, value: args.create.value };
      return stored;
    },
  },
};

// Sleeper stand-in
let up = false;
let requests = 0;
globalThis.fetch = (async () => {
  requests++;
  if (!up) throw new TypeError("fetch failed");
  return new Response(JSON.stringify({ season: "2030", week: 14, display_week: 14, season_type: "regular", previous_season: "2029", season_start_date: "2030-09-10" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

// the clock: Date.now moves forward by `offset`
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

const g = globalThis as unknown as { __nflState?: unknown; __nflStateRetryAt?: number };
function reset(state: Stored) {
  delete g.__nflState;
  delete g.__nflStateRetryAt;
  stored = state;
  upserts = 0;
  requests = 0;
  offset = 0;
}
const stateAged = (ageMs: number, week = 13) => ({
  key: "nfl_state",
  value: { season: 2030, week, displayWeek: week, seasonType: "regular", previousSeason: 2029, seasonStartDate: "2030-09-10", fetchedAt: new Date(Date.now() - ageMs).toISOString() },
});
const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.warn = warn;
  }
};

test("a failed refresh with a stored state: one try, the stale state kept, the next try two minutes later", async () => {
  const { getNflState, NFL_STATE_RETRY_MS } = await import("@/lib/nfl/state");
  assert.equal(NFL_STATE_RETRY_MS, 2 * MIN);
  reset(stateAged(31 * MIN));
  up = false;

  const s1 = await quiet(() => getNflState());
  assert.equal(requests, 1, "one try, no retries");
  assert.equal(s1.week, 13, "the stale state");
  // every tick (5 s) and page load in the next two minutes: no request, no wait
  for (const at of [0, 5_000, 60_000, 119_000]) {
    offset = at;
    assert.equal((await getNflState()).week, 13);
  }
  assert.equal(requests, 1);

  // two minutes on: one more try (still failing), then quiet again
  offset = 2 * MIN;
  await quiet(() => getNflState());
  assert.equal(requests, 2);
  offset = 2 * MIN + 5_000;
  await getNflState();
  assert.equal(requests, 2);

  // Sleeper is back: the next try refreshes, stores the new state, and the cache holds it
  up = true;
  offset = 4 * MIN;
  const s2 = await getNflState();
  assert.equal(requests, 3);
  assert.equal(s2.week, 14);
  assert.equal(upserts, 1);
  assert.equal(stored?.value.week, 14);
  offset = 4 * MIN + 5_000;
  await getNflState();
  assert.equal(requests, 3);
});

test("a fresh stored state is used without a request", async () => {
  const { getNflState } = await import("@/lib/nfl/state");
  reset(stateAged(10 * MIN, 12));
  up = true;
  assert.equal((await getNflState()).week, 12);
  assert.equal(requests, 0);
});

test("a forced refresh asks Sleeper even when the state is fresh", async () => {
  const { getNflState } = await import("@/lib/nfl/state");
  reset(stateAged(1 * MIN, 12));
  up = true;
  assert.equal((await getNflState(true)).week, 14);
  assert.equal(requests, 1);
});

test("a cold start (nothing stored) keeps the retries and caches no guess", async () => {
  const { getNflState } = await import("@/lib/nfl/state");
  reset(null);
  up = false;
  const s = await getNflState();
  assert.equal(requests, 3, "the first try and two retries");
  assert.equal(s.week, 1);
  assert.equal(g.__nflState, undefined);
  assert.equal(g.__nflStateRetryAt, undefined);
});
