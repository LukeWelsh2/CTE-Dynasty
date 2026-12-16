// How often the live-scoring poller works and what a tick writes (src/lib/live/cadence.ts, gameRowWriteNeeded in
// src/lib/live/game-freshness.ts): the poll interval setting, the after-games cadence, the quiet-tick decision and
// the live tick's game-row write decision. Pure functions: no database, no network; made-up teams and games.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AFTER_GAMES_TICK_MS,
  afterGamesTickDue,
  heartbeatGapMs,
  LIVE_POLL_DEFAULT_SECONDS,
  LIVE_POLL_MAX_SECONDS,
  LIVE_POLL_MIN_SECONDS,
  livePollSeconds,
  PIPELINE_HEARTBEAT_MS,
  pipelineDue,
  type PipelineDueInput,
} from "@/lib/live/cadence";
import { gameRowWriteNeeded, IN_STALE_MS, isStaleGameRow, LIVE_GAME_REWRITE_MS, MATCHUP_REFRESH_GAP_MS, PRE_RECHECK_MS } from "@/lib/live/game-freshness";

const SEC = 1_000;
const MIN = 60 * SEC;

test("the poll interval is LIVE_POLL_SECONDS kept within 5-60 seconds, 5 when unset or not a number", () => {
  assert.equal(LIVE_POLL_DEFAULT_SECONDS, 5);
  const cases: [string | undefined, number][] = [
    [undefined, 5],
    ["", 5],
    ["   ", 5],
    ["abc", 5],
    ["Infinity", 5],
    ["NaN", 5],
    ["3", 5],
    ["0", 5],
    ["-10", 5],
    ["5", 5],
    ["7", 7],
    [" 15 ", 15],
    ["7.6", 8],
    ["20", 20],
    ["60", 60],
    ["61", 60],
    ["600", 60],
  ];
  for (const [raw, want] of cases) assert.equal(livePollSeconds(raw), want, `LIVE_POLL_SECONDS=${JSON.stringify(raw)}`);
});

test("the poll interval reads the environment by default", () => {
  const saved = process.env.LIVE_POLL_SECONDS;
  try {
    process.env.LIVE_POLL_SECONDS = "12";
    assert.equal(livePollSeconds(), 12);
    delete process.env.LIVE_POLL_SECONDS;
    assert.equal(livePollSeconds(), 5);
  } finally {
    if (saved === undefined) delete process.env.LIVE_POLL_SECONDS;
    else process.env.LIVE_POLL_SECONDS = saved;
  }
});

test("after the games a full tick runs every 30 seconds (with a second of slack for the scheduler), not on every tick", () => {
  assert.equal(AFTER_GAMES_TICK_MS, 30 * SEC);
  const last = Date.parse("2030-12-08T21:30:00.004Z");
  assert.equal(afterGamesTickDue(0, last), true, "the first tick of the process always runs");
  // 5-second ticks start a few milliseconds after their second
  assert.equal(afterGamesTickDue(last, last + 5 * SEC + 2), false);
  assert.equal(afterGamesTickDue(last, last + 25 * SEC + 1), false);
  assert.equal(afterGamesTickDue(last, last + 30 * SEC - 3), true, "the sixth tick, a few ms early");
  assert.equal(afterGamesTickDue(last, last + 29 * SEC - 1), false);
  assert.equal(afterGamesTickDue(last, last + 35 * SEC), true);
});

test("a quiet tick skips the pipeline; a stat change, a game change, a failed tick, the first tick or the heartbeat run it", () => {
  assert.equal(PIPELINE_HEARTBEAT_MS, 60 * SEC);
  const now = Date.parse("2030-12-08T19:42:10.003Z");
  const quiet: PipelineDueInput = { statsChanged: false, gamesChanged: false, previousFailed: false, lastRunMs: now - 5 * SEC, nowMs: now };
  assert.equal(pipelineDue(quiet), false);
  assert.equal(pipelineDue({ ...quiet, statsChanged: true }), true);
  assert.equal(pipelineDue({ ...quiet, gamesChanged: true }), true);
  assert.equal(pipelineDue({ ...quiet, previousFailed: true }), true);
  assert.equal(pipelineDue({ ...quiet, lastRunMs: null }), true, "first tick of the process");
  // heartbeat at the default gap, PIPELINE_HEARTBEAT_MS (a tick a few ms early still counts)
  assert.equal(pipelineDue({ ...quiet, lastRunMs: now - 55 * SEC }), false);
  assert.equal(pipelineDue({ ...quiet, lastRunMs: now - 60 * SEC + 4 }), true);
  assert.equal(pipelineDue({ ...quiet, lastRunMs: now - 10 * MIN }), true);
  // the heartbeat rewrites the matchup rows before a page load would find them old enough to recompute the week itself
  assert.ok(PIPELINE_HEARTBEAT_MS + 5 * SEC < MATCHUP_REFRESH_GAP_MS);
});

test("at any poll interval the heartbeat lands on the last tick before the matchup rows turn a minute old", () => {
  assert.equal(heartbeatGapMs(5), 55 * SEC);
  assert.equal(heartbeatGapMs(20), 40 * SEC);
  assert.equal(heartbeatGapMs(60), 0);
  for (let p = LIVE_POLL_MIN_SECONDS; p <= LIVE_POLL_MAX_SECONDS; p++) {
    // the pipeline last ran on a tick that started 3 ms after its second; the quiet ticks after it start 1 ms after theirs
    const lastRunMs = 3;
    let k = 1;
    while (!pipelineDue({ statsChanged: false, gamesChanged: false, previousFailed: false, lastRunMs, nowMs: k * p * SEC + 1 }, heartbeatGapMs(p))) k++;
    const age = k * p * SEC + 1 - lastRunMs; // how old the rows are when the heartbeat rewrites them
    assert.ok(age <= PIPELINE_HEARTBEAT_MS, `every ${p}s: the rows reach ${age} ms`);
    assert.ok(age > PIPELINE_HEARTBEAT_MS - p * SEC - 2 * SEC, `every ${p}s: the heartbeat runs no more than a tick early (${age} ms)`);
  }
});

// a made-up Sunday game as ESPN reports it (every column the sync writes) and as stored
const kickoff = new Date("2030-12-08T18:00:00Z");
const espn = {
  season: 2030,
  week: 14,
  seasonType: "REG",
  homeTeam: "AAA",
  awayTeam: "BBB",
  startTime: new Date(kickoff.getTime()),
  state: "in",
  statusDetail: "7:12 - 2nd",
  homeScore: 10,
  awayScore: 7,
  period: 2,
  clock: "7:12",
  possession: "1",
  redZone: false,
  spread: -3.5,
  overUnder: 44.5,
  oddsDetails: "AAA -3.5",
  homeMoneyline: -180,
  awayMoneyline: 150,
  venue: "Made-Up Field",
  broadcast: "NET",
};
const now = new Date(kickoff.getTime() + 50 * MIN);
const storedAt = (agoMs: number, over: Record<string, unknown> = {}) => ({ id: "g1", ...espn, ...over, startTime: new Date(kickoff.getTime()), updatedAt: new Date(now.getTime() - agoMs) });

test("the live tick leaves a game row alone when ESPN has nothing new for it", () => {
  assert.equal(gameRowWriteNeeded(storedAt(10 * SEC), espn, now), false);
  // dates compare by their time, not by object
  assert.equal(gameRowWriteNeeded(storedAt(10 * SEC), { ...espn, startTime: new Date(kickoff.toISOString()) }, now), false);
});

test("any changed column is written at once", () => {
  for (const [key, value] of [
    ["clock", "6:58"],
    ["homeScore", 17],
    ["possession", "2"],
    ["redZone", true],
    ["state", "post"],
    ["statusDetail", "Halftime"],
    ["period", 3],
    ["spread", -4],
    ["oddsDetails", null],
    ["broadcast", "NET2"],
  ] as const)
    assert.equal(gameRowWriteNeeded(storedAt(10 * SEC), { ...espn, [key]: value }, now), true, key);
  assert.equal(gameRowWriteNeeded(storedAt(10 * SEC), { ...espn, startTime: new Date(kickoff.getTime() + 15 * MIN) }, now), true, "kickoff moved");
  assert.equal(gameRowWriteNeeded(storedAt(10 * SEC, { period: null }), espn, now), true, "null → value");
});

test("an unchanged 'in' or 'pre' row is still written once it is over a minute old, so it never looks stale", () => {
  assert.equal(LIVE_GAME_REWRITE_MS, MIN);
  assert.equal(gameRowWriteNeeded(storedAt(59 * SEC), espn, now), false);
  assert.equal(gameRowWriteNeeded(storedAt(61 * SEC), espn, now), true);
  const pre = { ...espn, state: "pre", homeScore: 0, awayScore: 0, period: null, clock: null };
  assert.equal(gameRowWriteNeeded(storedAt(30 * SEC, pre), pre, now), false);
  assert.equal(gameRowWriteNeeded(storedAt(61 * SEC, pre), pre, now), true);
  // rewritten at least every minute plus a poll interval: far inside the stale-row windows
  assert.ok(LIVE_GAME_REWRITE_MS + 60 * SEC < IN_STALE_MS && LIVE_GAME_REWRITE_MS + 60 * SEC < PRE_RECHECK_MS);
  const watched = { state: "in", startTime: kickoff, updatedAt: new Date(now.getTime() - LIVE_GAME_REWRITE_MS - 5 * SEC) };
  assert.equal(isStaleGameRow(watched, now), false);
});

test("an unchanged final row is never rewritten by the live tick", () => {
  const post = { ...espn, state: "post", statusDetail: "Final", clock: "0:00", period: 4 };
  assert.equal(gameRowWriteNeeded(storedAt(10 * MIN, post), post, now), false);
  assert.equal(gameRowWriteNeeded(storedAt(3 * 60 * MIN, post), post, now), false);
  assert.equal(gameRowWriteNeeded(storedAt(10 * MIN, post), { ...post, homeScore: 13 }, now), true, "a late score correction");
});
