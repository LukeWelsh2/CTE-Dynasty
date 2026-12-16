// The live-scoring tick's decisions (src/lib/live/tick.ts): what a completed tick remembers, when the pipeline runs,
// the fetch budgets after a failed tick, the snapshot a failed tick hands to the next one, the after-games cadence and
// the games key. Runs against stand-ins for the feeds, the leagues and the pipeline (no database, no network); made-up
// teams and games.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NflGame } from "@prisma/client";
import type { PipelineInput } from "@/lib/live/pipeline";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { LiveStatsMark, LiveStatsOptions, LiveWeekStats } from "@/lib/sync/sleeper";
import { fullLiveTick, liveGamesKey, liveMemory, type LiveMemory, type LiveTickDeps } from "@/lib/live/tick";
import { LIVE_FETCH_BUDGETS, SLOW_FETCH_BUDGETS, SLOW_PROVIDER_MS } from "@/lib/live/cadence";

const T0 = Date.parse("2030-12-08T18:00:00Z");
const SEC = 1_000;
const URL_14 = "stats:2030:14";

const game = (over: Partial<NflGame> = {}): NflGame =>
  ({
    id: "401",
    season: 2030,
    week: 14,
    seasonType: "REG",
    homeTeam: "AAA",
    awayTeam: "BBB",
    startTime: new Date("2030-12-08T18:00:00Z"),
    state: "in",
    period: 2,
    clock: "7:00",
    statusDetail: "7:00 - 2nd",
    homeScore: 7,
    awayScore: 3,
    possession: "AAA",
    redZone: false,
    ...over,
  }) as unknown as NflGame;

const mark = (etag: string, comparedAt = T0): LiveStatsMark => ({ etag, fingerprint: `fp-${etag}`, comparedAt });
const stats = (over: Partial<LiveWeekStats> = {}): LiveWeekStats => ({
  changed: false,
  skipped: false,
  previous: new Map(),
  next: new Map(),
  written: 0,
  removed: 0,
  kept: 0,
  mark: mark("E1"),
  ...over,
});

/** The tick's I/O as stand-ins, with what each was called with. */
function harness() {
  const h = {
    clock: T0,
    games: [game()],
    gamesError: null as Error | null,
    statsError: null as Error | null,
    /** applyStats answers, in order */
    results: [] as LiveWeekStats[],
    /** the next pipeline run throws this (once) */
    pipelineError: null as Error | null,
    syncCalls: [] as { timeoutMs: number; retries: number }[],
    requestCalls: [] as { mark: LiveStatsMark | null; opts: LiveStatsOptions }[],
    applyCalls: [] as { mark: LiveStatsMark | null; opts: LiveStatsOptions }[],
    pipelineCalls: [] as PipelineInput[],
  };
  const deps: LiveTickDeps = {
    syncGames: async (_season, _week, budget) => {
      h.syncCalls.push(budget);
      if (h.gamesError) throw h.gamesError;
      return h.games;
    },
    statsUrl: (season, week) => `stats:${season}:${week}`,
    requestStats: async (_season, _week, m, opts) => {
      h.requestCalls.push({ mark: m, opts });
      if (h.statsError) throw h.statsError;
      return { notModified: false, etag: "E", text: "[]" };
    },
    applyStats: async (_season, _week, _res, m, opts) => {
      h.applyCalls.push({ mark: m, opts });
      const r = h.results.shift();
      if (!r) throw new Error("no stats answer queued");
      return r;
    },
    leagues: async () => [{ id: "league-a", settings: {} as LeagueSettings }],
    pipeline: async (input) => {
      h.pipelineCalls.push(input);
      const e = h.pipelineError;
      h.pipelineError = null;
      if (e) throw e;
      return { changedPlayers: input.next.size, plays: 0, events: 0, matchupsChanged: 1, alerts: 0 };
    },
    pollSeconds: 5,
    clock: () => h.clock,
  };
  return { h, deps };
}

const run = (deps: LiveTickDeps, mem: LiveMemory, nowMs: number, awake: { state: string }[] = [{ state: "in" }]) => fullLiveTick(deps, mem, { season: 2030, week: 14, awake, now: new Date(nowMs) });

test("a completed tick remembers the games and the stats mark; a quiet tick then skips the pipeline", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.results.push(stats({ changed: true, written: 1, next: new Map([["p1", { rec: 1 }]]), mark: mark("E1") }));
  const m1 = await run(deps, mem, T0);
  assert.match(m1, /^live week 14: 1 in progress, 1 players changed/);
  assert.equal(h.pipelineCalls.length, 1);
  assert.deepEqual(mem.stats.get(URL_14), mark("E1"));
  assert.equal(mem.gamesKey, liveGamesKey(h.games));
  assert.equal(mem.lastPipelineMs, T0);
  assert.equal(mem.failed, false);
  assert.equal(mem.carry, null);

  // nothing new: the mark goes out with the request, the stats are skipped, the pipeline doesn't run
  h.results.push(stats({ skipped: true, mark: mark("E1") }));
  const m2 = await run(deps, mem, T0 + 5 * SEC);
  assert.equal(m2, "live week 14: 1 in progress, no changes (stats feed unchanged)");
  assert.deepEqual(h.requestCalls[1].mark, mark("E1"));
  assert.deepEqual(h.applyCalls[1].mark, mark("E1"));
  assert.equal(h.pipelineCalls.length, 1);
  assert.equal(mem.lastPipelineMs, T0);

  // a game change alone runs it (the clock moved)
  h.games = [game({ clock: "6:31" })];
  h.results.push(stats({ skipped: true, mark: mark("E1") }));
  await run(deps, mem, T0 + 10 * SEC);
  assert.equal(h.pipelineCalls.length, 2);
  assert.equal(h.pipelineCalls[1].gamesChanged, true);
});

test("the tick's time and the stats budget reach both stats calls; normal budgets are single short tries", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.results.push(stats());
  await run(deps, mem, T0 + 42);
  assert.deepEqual(h.syncCalls, [{ timeoutMs: LIVE_FETCH_BUDGETS.espnTimeoutMs, retries: LIVE_FETCH_BUDGETS.espnRetries }]);
  assert.deepEqual(h.requestCalls[0].opts, { nowMs: T0 + 42, timeoutMs: LIVE_FETCH_BUDGETS.statsTimeoutMs });
  assert.deepEqual(h.applyCalls[0].opts, { nowMs: T0 + 42, timeoutMs: LIVE_FETCH_BUDGETS.statsTimeoutMs });
  assert.deepEqual({ ...LIVE_FETCH_BUDGETS }, { espnTimeoutMs: 8_000, espnRetries: 0, statsTimeoutMs: 12_000 });
});

test("an ESPN failure fails the tick once both requests have settled; the next ticks run the pipeline with longer budgets for five minutes", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.gamesError = new Error("HTTP 503 for scoreboard");
  h.clock = T0 + 300;
  await assert.rejects(run(deps, mem, T0), /HTTP 503/);
  assert.equal(h.requestCalls.length, 1, "the stats request went out at the same time");
  assert.equal(h.applyCalls.length, 0, "its answer is not applied");
  assert.equal(h.pipelineCalls.length, 0);
  assert.equal(mem.failed, true);
  assert.equal(mem.slowUntilMs, T0 + 300 + SLOW_PROVIDER_MS, "five minutes from the failure");
  assert.equal(mem.stats.size, 0, "nothing remembered");
  assert.equal(mem.gamesKey, "");

  // the provider is slow, not down: the next tick gets the longer budgets and runs the pipeline though nothing changed
  h.gamesError = null;
  h.results.push(stats({ mark: mark("E1", T0 + 5 * SEC) }));
  await run(deps, mem, T0 + 5 * SEC);
  assert.deepEqual(h.syncCalls[1], { timeoutMs: SLOW_FETCH_BUDGETS.espnTimeoutMs, retries: SLOW_FETCH_BUDGETS.espnRetries });
  assert.equal(h.requestCalls[1].opts.timeoutMs, SLOW_FETCH_BUDGETS.statsTimeoutMs);
  assert.deepEqual({ ...SLOW_FETCH_BUDGETS }, { espnTimeoutMs: 20_000, espnRetries: 2, statsTimeoutMs: 45_000 });
  assert.equal(h.pipelineCalls.length, 1, "the tick after a failed one always runs the pipeline");
  assert.equal(mem.failed, false);

  // still within the five minutes: long budgets; after them: the short single tries again
  h.results.push(stats({ skipped: true, mark: mark("E1", T0 + 5 * SEC) }));
  await run(deps, mem, T0 + 300 + SLOW_PROVIDER_MS - 1);
  assert.equal(h.syncCalls[2].timeoutMs, SLOW_FETCH_BUDGETS.espnTimeoutMs);
  h.results.push(stats({ skipped: true, mark: mark("E1", T0 + 5 * SEC) }));
  await run(deps, mem, T0 + 300 + SLOW_PROVIDER_MS);
  assert.deepEqual(h.syncCalls[3], { timeoutMs: LIVE_FETCH_BUDGETS.espnTimeoutMs, retries: LIVE_FETCH_BUDGETS.espnRetries });
  assert.equal(h.requestCalls[3].opts.timeoutMs, LIVE_FETCH_BUDGETS.statsTimeoutMs);
});

test("a Sleeper failure fails the tick too, without applying anything", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.statsError = new Error("The operation was aborted due to timeout");
  await assert.rejects(run(deps, mem, T0), /timeout/);
  assert.equal(h.syncCalls.length, 1);
  assert.equal(h.applyCalls.length, 0);
  assert.equal(mem.failed, true);
  assert.ok(mem.slowUntilMs > T0);
});

test("a tick that fails after its stats write hands its snapshot to the next tick, which compares the feed in full", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.results.push(stats({ changed: true, written: 1, next: new Map([["p1", { rec: 1 }]]), mark: mark("E0") }));
  await run(deps, mem, T0);

  // tick 2 writes a touchdown, then the pipeline fails (a database timeout)
  const before = new Map([["p1", { rec: 1 }]]);
  const withTd = new Map([["p1", { rec: 1, rec_td: 1 }]]);
  h.results.push(stats({ changed: true, written: 1, previous: before, next: withTd, mark: mark("E2", T0 + 5 * SEC) }));
  h.pipelineError = new Error("timeout");
  await assert.rejects(run(deps, mem, T0 + 5 * SEC), /timeout/);
  assert.deepEqual(mem.carry, { url: URL_14, previous: before });
  assert.deepEqual(mem.stats.get(URL_14), mark("E0"), "the failed tick's mark is not remembered");

  // tick 3: the stored lines already hold the touchdown, but the pipeline diffs against the carried snapshot
  h.results.push(stats({ previous: withTd, next: withTd, mark: mark("E2", T0 + 10 * SEC) }));
  h.pipelineError = new Error("timeout again");
  await assert.rejects(run(deps, mem, T0 + 10 * SEC), /again/);
  const sent = h.requestCalls[2].mark!;
  assert.equal(sent.etag, "E0");
  assert.equal(sent.comparedAt, Number.NEGATIVE_INFINITY, "compared in full: never skipped while a snapshot is carried");
  assert.equal(h.pipelineCalls[2].previous, before);
  assert.equal(h.pipelineCalls[2].next, withTd);
  assert.equal(mem.carry?.previous, before, "a second failure keeps the oldest snapshot");

  // tick 4 completes: the touchdown still shows as new to the pipeline, then the snapshot is dropped
  h.results.push(stats({ previous: withTd, next: withTd, mark: mark("E2", T0 + 15 * SEC) }));
  await run(deps, mem, T0 + 15 * SEC);
  assert.equal(h.pipelineCalls[3].previous, before);
  assert.equal(h.pipelineCalls[3].sendAlerts, true);
  assert.equal(mem.carry, null);
  assert.deepEqual(mem.stats.get(URL_14), mark("E2", T0 + 15 * SEC));

  // and the tick after it diffs against the database again
  h.results.push(stats({ changed: true, written: 1, previous: withTd, next: new Map([["p1", { rec: 2, rec_td: 1 }]]), mark: mark("E3", T0 + 20 * SEC) }));
  await run(deps, mem, T0 + 20 * SEC);
  assert.equal(h.requestCalls[4].mark!.comparedAt, T0 + 15 * SEC);
  assert.equal(h.pipelineCalls[4].previous, withTd);
});

test("a tick that fails before writing hands nothing on", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.gamesError = new Error("HTTP 502");
  await assert.rejects(run(deps, mem, T0));
  assert.equal(mem.carry, null);
});

test("the first sync of a week arriving mid-game records the plays without alerts", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.results.push(stats({ changed: true, written: 2, next: new Map<string, Record<string, number>>([["p1", { rec: 3, rec_td: 1 }], ["p2", { pass_yd: 80 }]]) }));
  const m = await run(deps, mem, T0);
  assert.equal(h.pipelineCalls[0].sendAlerts, false);
  assert.match(m, /catch-up sync, alerts suppressed/);
  h.results.push(stats({ changed: true, written: 1, previous: new Map([["p1", { rec: 3, rec_td: 1 }]]), next: new Map([["p1", { rec: 4, rec_td: 2 }]]) }));
  await run(deps, mem, T0 + 5 * SEC);
  assert.equal(h.pipelineCalls[1].sendAlerts, true);
});

test("after the games (only final games keep the poller awake) a full tick runs every 30 seconds", async () => {
  const { h, deps } = harness();
  const mem = liveMemory();
  h.games = [game({ state: "post", statusDetail: "Final", clock: "0:00", period: 4 })];
  const post = [{ state: "post" }];
  h.results.push(stats({ mark: mark("E1") }));
  await run(deps, mem, T0, post);
  assert.equal(mem.lastFullTickMs, T0);
  assert.equal(await run(deps, mem, T0 + 5 * SEC, post), "live week 14: games final, checking every 30s");
  assert.equal(await run(deps, mem, T0 + 25 * SEC, post), "live week 14: games final, checking every 30s");
  assert.equal(h.syncCalls.length, 1, "nothing fetched in between");
  h.results.push(stats({ skipped: true, mark: mark("E1") }));
  await run(deps, mem, T0 + 30 * SEC, post);
  assert.equal(h.syncCalls.length, 2);
  // a game still in progress: every tick is a full one
  h.results.push(stats({ skipped: true, mark: mark("E1") }));
  await run(deps, mem, T0 + 35 * SEC, [{ state: "post" }, { state: "in" }]);
  assert.equal(h.syncCalls.length, 3);
});

test("the games key changes with anything the live screens show: quarter, clock, status text, kickoff, score, ball", () => {
  const base = [game(), game({ id: "402", homeTeam: "CCC", awayTeam: "DDD", state: "pre", period: 0, clock: "0:00", statusDetail: "1:00 PM", homeScore: 0, awayScore: 0, possession: null, startTime: new Date("2030-12-08T21:25:00Z") })];
  const key = liveGamesKey(base);
  assert.equal(liveGamesKey(base.map((x) => ({ ...x }))), key, "the same rows give the same key");
  assert.equal(liveGamesKey([game(), { ...base[1], startTime: new Date("2030-12-08T21:25:00Z") }]), key, "a kickoff time compares by its instant");
  const changes: Partial<NflGame>[] = [
    { period: 3 },
    { clock: "6:59" },
    { statusDetail: "Halftime" },
    { statusDetail: "Delayed" },
    { startTime: new Date("2030-12-08T18:05:00Z") },
    { homeScore: 10 },
    { awayScore: 9 },
    { possession: "BBB" },
    { redZone: true },
    { state: "post" },
  ];
  for (const c of changes) assert.notEqual(liveGamesKey([game(c), base[1]]), key, JSON.stringify(c));
});

test("the poller's memory from older code gets the missing fields, in place", () => {
  const held: Partial<LiveMemory> = { lastSimCheck: 5, gamesKey: "x", stats: new Map(), lastFullTickMs: 1, lastPipelineMs: null, failed: true };
  const mem = liveMemory(held);
  assert.equal(mem, held);
  assert.equal(mem.lastSimCheck, 5);
  assert.equal(mem.failed, true);
  assert.equal(mem.slowUntilMs, 0);
  assert.equal(mem.carry, null);
});
