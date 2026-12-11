// The page-load self-heal of stale NFL game rows (src/lib/live/game-heal.ts healStaleWeekGames): one ESPN re-sync of
// a week at a time per process, even when several page loads arrive together, throttled after it, and never throwing.
// Runs against stand-ins for the database and for ESPN (no database, no network); made-up teams and games.
import { test } from "node:test";
import assert from "node:assert/strict";

const MIN = 60_000;
const HOUR = 60 * MIN;
// a made-up Thursday night kickoff and "now" the next afternoon
const kickoff = new Date("2030-12-06T01:15:00Z");
const nextDay = new Date(kickoff.getTime() + 18 * HOUR);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const calls = { findMany: 0, fetch: 0 };
let rows: () => Promise<unknown[]> = async () => [];

// the database stand-in: @/lib/db reuses globalThis.__prisma, so it must be set before game-heal is imported
(globalThis as unknown as { __prisma?: unknown }).__prisma = {
  nflGame: {
    findMany: async () => {
      calls.findMany++;
      await sleep(5);
      return rows();
    },
  },
  keyValue: { findUnique: async () => null }, // no commissioner simulation running
};
// ESPN stand-in: a slow scoreboard with nothing new (the re-sync changes no row)
globalThis.fetch = (async () => {
  calls.fetch++;
  await sleep(20);
  return new Response(JSON.stringify({ events: [] }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

/** A game row left at "pre" since before kickoff (the server missed the game). */
const staleRow = { id: "g1", state: "pre", startTime: kickoff, updatedAt: new Date(kickoff.getTime() - HOUR), homeScore: 0, awayScore: 0, period: null, clock: null };

test("concurrent page loads of a stale week start one re-sync; the throttle holds after it, then lets the next one run", async () => {
  const { healStaleWeekGames } = await import("@/lib/live/game-heal");
  rows = async () => [staleRow];
  calls.fetch = 0;
  const results = await Promise.all([1, 2, 3].map(() => healStaleWeekGames(2030, 14, { now: nextDay })));
  assert.deepEqual(results, [false, false, false], "ESPN had nothing new");
  assert.equal(calls.fetch, 1, "one ESPN re-sync, not one per page load");
  // right after: throttled
  assert.equal(await healStaleWeekGames(2030, 14, { now: nextDay }), false);
  assert.equal(calls.fetch, 1);
  // two minutes later the week may be re-synced again (the finished re-sync released its claim)
  await healStaleWeekGames(2030, 14, { now: new Date(nextDay.getTime() + 2 * MIN) });
  assert.equal(calls.fetch, 2);
});

test("a week without stale rows is not re-synced and not throttled; a failing check never throws and releases the week", async () => {
  const { healStaleWeekGames } = await import("@/lib/live/game-heal");
  rows = async () => [{ ...staleRow, state: "post", updatedAt: nextDay }];
  calls.fetch = 0;
  calls.findMany = 0;
  assert.deepEqual(await Promise.all([healStaleWeekGames(2030, 15, { now: nextDay }), healStaleWeekGames(2030, 15, { now: nextDay })]), [false, false]);
  assert.equal(calls.findMany, 1, "the second load arrived while the first was checking: it skipped");
  assert.equal(calls.fetch, 0);
  // nothing was stale, so no attempt was recorded: the next load checks again
  await healStaleWeekGames(2030, 15, { now: nextDay });
  assert.equal(calls.findMany, 2);

  const error = console.error;
  console.error = () => {};
  try {
    rows = async () => {
      throw new Error("database unavailable");
    };
    assert.equal(await healStaleWeekGames(2030, 16, { now: nextDay }), false);
  } finally {
    console.error = error;
  }
  rows = async () => [staleRow];
  await healStaleWeekGames(2030, 16, { now: nextDay });
  assert.equal(calls.fetch, 1, "the failed check released the week and recorded no attempt");
});
