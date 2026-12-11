// Exact missed field goal distances from ESPN play-by-play (src/lib/sync/espn-kicks.ts): the summary parser, the
// kicker matching / count-equality rule, team code aliases and the cached enrichment step. Synthetic fixtures only
// (made-up kickers), no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketsAgree,
  carryOverMissDistances,
  enrichMissedFieldGoals,
  kickerNameMatches,
  matchGameMisses,
  matchTeamMisses,
  missDistanceKeys,
  newMissCache,
  parseMissedFieldGoals,
  readMissDistances,
  totalMissedFieldGoals,
  type GameRef,
  type KickerMissLine,
  type MissedFieldGoal,
} from "@/lib/sync/espn-kicks";
import { describePlay, detectPlays, diffStatMaps, playPoints } from "@/lib/live/diff";
import { statLine } from "@/lib/live/format";
import { buildSimPlan, simulateAt, type SimPlayerInput } from "@/lib/live/sim-plan";
import { calcPoints } from "@/lib/scoring/engine";
import { CTE_CBS_SETTINGS } from "@/lib/settings/presets/cte-cbs";

// ───────────────────────────── fixture ─────────────────────────────
// Washington (ESPN "WSH", id 28) at Jacksonville ("JAX", id 30). Kickers: Q.Kickerton (WSH), Z.Bootman (JAX).

const play = (id: string, type: string | null, text: string, offenseId: string | null, statYardage?: number, extra: Record<string, unknown> = {}) => ({
  id,
  type: type === null ? undefined : { text: type },
  text,
  statYardage,
  teamParticipants: offenseId
    ? [
        { id: offenseId === "28" ? "30" : "28", type: "defense" },
        { id: offenseId, type: "offense" },
      ]
    : undefined,
  ...extra,
});

const SUMMARY = {
  header: {
    competitions: [
      {
        competitors: [
          { homeAway: "home", team: { id: "30", abbreviation: "JAX" } },
          { homeAway: "away", team: { id: "28", abbreviation: "WSH" } },
        ],
      },
    ],
  },
  drives: {
    previous: [
      {
        id: "d1",
        team: { id: "28", abbreviation: "WSH" },
        plays: [
          play("p1", "Field Goal Missed", "Q.Kickerton 46 yard field goal is No Good, Wide Right, Center-X.Snapper, Holder-Y.Holder.", "28", 46),
          play("p2", "Field Goal Good", "Q.Kickerton 30 yard field goal is GOOD, Center-X.Snapper, Holder-Y.Holder.", "28", 30),
          play("p2b", "Rush", "R.Runner up the middle to JAX 30 for 4 yards.", "28", 4),
        ],
      },
      {
        id: "d2",
        team: { id: "30", abbreviation: "JAX" },
        plays: [
          // blocked: ESPN gives statYardage 0, the distance is only in the text
          play("p3", "Blocked Field Goal", "Z.Bootman 38 yard field goal is BLOCKED (A.Blocker), Center-C.Long, Holder-D.Hold, recovered by WSH-E.Scoop at JAX 40.", "30", 0),
          // nullified by penalty: not an attempt
          play(
            "p4",
            "Penalty",
            "Z.Bootman 52 yard field goal is No Good, Wide Left, Center-C.Long, Holder-D.Hold. PENALTY on WSH-B.Rusher, Roughing the Kicker, 15 yards, enforced at WSH 34 - No Play.",
            "30",
            15,
            { isPenalty: true },
          ),
          // a miss type but the text says the play didn't count
          play("p5", "Field Goal Missed", "Z.Bootman 49 yard field goal is No Good, Wide Left. PENALTY on JAX-F.Line, False Start, 5 yards - No Play.", "30", 49),
          // the formation-penalty shape ESPN uses (no kick at all)
          play("p5b", "Penalty", "(Field Goal formation) PENALTY on JAX, Delay of Game, 5 yards, enforced at WSH 20 - No Play.", "30", -5),
          // fair catch free kick: no statYardage, distance from the text
          play("p6", "Field Goal Missed", "Z.Bootman 61 yard fair catch free kick field goal is No Good, Short, Holder-D.Hold.", null, undefined, { start: { team: { id: "30" } } }),
        ],
      },
    ],
    // live game: the current drive repeats a play already listed (deduped) and adds a returned miss
    current: {
      id: "d3",
      team: { id: "28", abbreviation: "WSH" },
      plays: [
        play("p1", "Field Goal Missed", "Q.Kickerton 46 yard field goal is No Good, Wide Right, Center-X.Snapper, Holder-Y.Holder.", "28", 46),
        // returned miss: statYardage is the return, the kick distance comes from the text
        play("p7", "Missed Field Goal Return", "(0:02 - 2nd) Q.Kickerton 57 yard field goal is No Good, Short, Center-X.Snapper, Holder-Y.Holder, returned by G.Fast to JAX 45 for 40 yards.", "28", 40),
        null,
        "garbage",
        { id: "p8" },
      ],
    },
  },
};

test("parseMissedFieldGoals: misses and blocks counted, made kicks and penalty-nullified kicks not, deduped by play id", () => {
  const misses = parseMissedFieldGoals(SUMMARY);
  assert.deepEqual(misses, [
    { playId: "p1", team: "WAS", kicker: "Q.Kickerton", yards: 46, blocked: false },
    { playId: "p3", team: "JAX", kicker: "Z.Bootman", yards: 38, blocked: true },
    { playId: "p6", team: "JAX", kicker: "Z.Bootman", yards: 61, blocked: false },
    { playId: "p7", team: "WAS", kicker: "Q.Kickerton", yards: 57, blocked: false },
  ]);
});

test("parseMissedFieldGoals: defensive about missing or malformed input", () => {
  assert.deepEqual(parseMissedFieldGoals(null), []);
  assert.deepEqual(parseMissedFieldGoals("nope"), []);
  assert.deepEqual(parseMissedFieldGoals({}), []);
  assert.deepEqual(parseMissedFieldGoals({ drives: { previous: "x", current: 3 } }), []);
  // a miss with no team info and no distance anywhere still counts (with nulls), so a line can never be filled wrongly
  const bare = parseMissedFieldGoals({ drives: { previous: [{ plays: [{ id: "x1", type: { text: "Field Goal Missed" }, text: "kick is no good" }] }] } });
  assert.deepEqual(bare, [{ playId: "x1", team: null, kicker: "", yards: null, blocked: false }]);
  // team from the drive when the play has no participants; ESPN numeric id table as a last resort
  const fromDrive = parseMissedFieldGoals({
    drives: { previous: [{ team: { abbreviation: "LA" }, plays: [{ id: "x2", type: { text: "Field Goal Missed" }, text: "M.Toe 47 yard field goal is No Good", statYardage: 47 }] }] },
  });
  assert.equal(fromDrive[0]!.team, "LAR");
  const fromId = parseMissedFieldGoals({
    drives: { previous: [{ plays: [{ id: "x3", type: { text: "Field Goal Missed" }, text: "M.Toe 47 yard field goal is No Good", statYardage: 47, start: { team: { id: "28" } } }] }] },
  });
  assert.equal(fromId[0]!.team, "WAS");
});

// ───────────────────────────── stat-line helpers ─────────────────────────────

test("totalMissedFieldGoals: fgmiss wins; without it the buckets, never double counting 50+ / 60+", () => {
  assert.equal(totalMissedFieldGoals({ fgmiss: 2, fgmiss_40_49: 1 }), 2);
  assert.equal(totalMissedFieldGoals({ fgmiss_40_49: 1, fgmiss_50p: 2, fgmiss_50_59: 1, fgmiss_60p: 1 }), 3);
  assert.equal(totalMissedFieldGoals({ fgmiss_0_19: 1, fgmiss_50_59: 1 }), 2);
  assert.equal(totalMissedFieldGoals({ fga: 2, fgm: 2 }), 0);
  assert.equal(totalMissedFieldGoals(null), 0);
});

test("bucketsAgree / missDistanceKeys / readMissDistances / carryOverMissDistances", () => {
  assert.equal(bucketsAgree({ fgmiss: 2, fgmiss_40_49: 1, fgmiss_50p: 1, fgmiss_60p: 1 }, [46, 63]), true);
  assert.equal(bucketsAgree({ fgmiss: 1, fgmiss_40_49: 1 }, [39]), false);
  assert.equal(bucketsAgree({ fgmiss: 1 }, [39]), true);
  assert.deepEqual(missDistanceKeys([46, 46, 30]), { fgmiss_at_46: 2, fgmiss_at_30: 1 });
  assert.deepEqual(readMissDistances({ fgmiss: 3, fgmiss_at_46: 2, fgmiss_at_30: 1, fgmiss_40_49: 2 }), [30, 46, 46]);
  // keys from last sync are kept while the line still has the same misses …
  assert.deepEqual(carryOverMissDistances({ fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1 }, { fgmiss: 1, fgmiss_40_49: 1 }), { fgmiss_at_46: 1 });
  // … and dropped once a new miss arrives or the buckets move
  assert.equal(carryOverMissDistances({ fgmiss: 1, fgmiss_at_46: 1 }, { fgmiss: 2, fgmiss_40_49: 2 }), null);
  assert.equal(carryOverMissDistances({ fgmiss: 1, fgmiss_at_46: 1 }, { fgmiss: 1, fgmiss_30_39: 1 }), null);
  assert.equal(carryOverMissDistances({ fgmiss: 1 }, { fgmiss: 1 }), null);
});

test("kickerNameMatches", () => {
  assert.equal(kickerNameMatches("Q.Kickerton", "Kickerton"), true);
  assert.equal(kickerNameMatches("Qu.Kickerton", "Kickerton"), true);
  assert.equal(kickerNameMatches("Q. Van Boot", "Van Boot"), true);
  assert.equal(kickerNameMatches("Quinn Kickerton", "Kickerton"), true);
  assert.equal(kickerNameMatches("Q.O'Toe", "O'Toe"), true);
  assert.equal(kickerNameMatches("Q.Kickerton", "Bootman"), false);
  assert.equal(kickerNameMatches("", "Kickerton"), false);
  assert.equal(kickerNameMatches("Q.Kickerton", null), false);
});

// ───────────────────────────── matching ─────────────────────────────

const miss = (team: string | null, kicker: string, yards: number | null, blocked = false): MissedFieldGoal => ({ playId: `${kicker}-${yards}`, team, kicker, yards, blocked });
const line = (playerId: string, team: string, stats: Record<string, number>, lastName?: string): KickerMissLine => ({ playerId, team, stats, lastName });

test("matchTeamMisses: a team's only kicker with misses takes all of them", () => {
  const out = matchTeamMisses([line("k1", "MIN", { fgmiss: 2, fgmiss_40_49: 1, fgmiss_50p: 1, fgmiss_50_59: 1 })], [miss("MIN", "Q.Kickerton", 46), miss("MIN", "Q.Kickerton", 52)]);
  assert.deepEqual(out.get("k1"), { fgmiss_at_46: 1, fgmiss_at_52: 1 });
});

test("matchTeamMisses: blocked kicks count toward the total (Sleeper counts them in fgmiss)", () => {
  const out = matchTeamMisses([line("k1", "GB", { fgmiss: 2, fg_blkd: 1, fgmiss_20_29: 1, fgmiss_30_39: 1 })], [miss("GB", "Q.Kickerton", 26), miss("GB", "Q.Kickerton", 35, true)]);
  assert.deepEqual(out.get("k1"), { fgmiss_at_26: 1, fgmiss_at_35: 1 });
});

test("matchTeamMisses: count mismatch writes nothing", () => {
  // ESPN behind Sleeper
  assert.equal(matchTeamMisses([line("k1", "KC", { fgmiss: 2 })], [miss("KC", "Q.Kickerton", 46)]).size, 0);
  // ESPN ahead of Sleeper
  assert.equal(matchTeamMisses([line("k1", "KC", { fgmiss: 1 })], [miss("KC", "Q.Kickerton", 46), miss("KC", "Q.Kickerton", 33)]).size, 0);
  // a distance ESPN didn't give
  assert.equal(matchTeamMisses([line("k1", "KC", { fgmiss: 1 })], [miss("KC", "Q.Kickerton", null)]).size, 0);
  // distances that don't fit the line's buckets
  assert.equal(matchTeamMisses([line("k1", "KC", { fgmiss: 1, fgmiss_40_49: 1 })], [miss("KC", "Q.Kickerton", 38)]).size, 0);
});

test("matchTeamMisses: one kicker, an extra miss by somebody else on the team -> his own misses by name", () => {
  const out = matchTeamMisses([line("k1", "CHI", { fgmiss: 1, fgmiss_40_49: 1 }, "Kickerton")], [miss("CHI", "Q.Kickerton", 48), miss("CHI", "P.Puntley", 31)]);
  assert.deepEqual(out.get("k1"), { fgmiss_at_48: 1 });
});

test("matchTeamMisses: one kicker never takes a miss the play text credits to somebody else", () => {
  const k = line("k1", "MIN", { fgmiss: 1, fgmiss_40_49: 1 }, "Kickerton");
  // ESPN's only miss is a punter's: nothing (the line scores by bucket)
  assert.equal(matchTeamMisses([k], [miss("MIN", "P.Puntley", 46)]).size, 0);
  // a miss whose text names nobody (or only initials) can still be his
  assert.deepEqual(matchTeamMisses([k], [miss("MIN", "", 46)]).get("k1"), { fgmiss_at_46: 1 });
  assert.deepEqual(matchTeamMisses([k], [miss("MIN", "Q.", 44)]).get("k1"), { fgmiss_at_44: 1 });
  // no last name to go by: he takes every miss of the team
  assert.deepEqual(matchTeamMisses([line("k1", "MIN", { fgmiss: 1, fgmiss_40_49: 1 })], [miss("MIN", "P.Puntley", 46)]).get("k1"), { fgmiss_at_46: 1 });
});

test("matchTeamMisses: two kickers on one team are told apart by last name", () => {
  const lines = [line("k1", "DAL", { fgmiss: 1, fgmiss_40_49: 1 }, "Kickerton"), line("k2", "DAL", { fgmiss: 2, fgmiss_50p: 1, fgmiss_50_59: 1, fgmiss_30_39: 1 }, "Bootman")];
  const out = matchTeamMisses(lines, [miss("DAL", "Q.Kickerton", 47), miss("DAL", "Z.Bootman", 55), miss("DAL", "Z.Bootman", 33, true)]);
  assert.deepEqual(out.get("k1"), { fgmiss_at_47: 1 });
  assert.deepEqual(out.get("k2"), { fgmiss_at_55: 1, fgmiss_at_33: 1 });
  // one of them doesn't add up: only the other gets keys
  const partial = matchTeamMisses(lines, [miss("DAL", "Q.Kickerton", 47), miss("DAL", "Z.Bootman", 55)]);
  assert.deepEqual([...partial.keys()], ["k1"]);
  // no names to go by: nothing
  assert.equal(matchTeamMisses([line("k1", "DAL", { fgmiss: 1 }), line("k2", "DAL", { fgmiss: 1 })], [miss("DAL", "Q.Kickerton", 47), miss("DAL", "Z.Bootman", 55)]).size, 0);
  // the same last name twice: ambiguous, nothing
  assert.equal(matchTeamMisses([line("k1", "DAL", { fgmiss: 1 }, "Kickerton"), line("k2", "DAL", { fgmiss: 1 }, "Kickerton")], [miss("DAL", "Q.Kickerton", 47), miss("DAL", "R.Kickerton", 55)]).size, 0);
});

test("matchGameMisses: split by team with code aliases (JAC/JAX, WSH/WAS)", () => {
  const misses = parseMissedFieldGoals(SUMMARY);
  const out = matchGameMisses(
    [
      line("wk", "WSH", { fgmiss: 2, fgmiss_40_49: 1, fgmiss_50_59: 1, fgmiss_50p: 1 }, "Kickerton"),
      line("jk", "JAC", { fgmiss: 2, fg_blkd: 1, fgmiss_30_39: 1, fgmiss_60p: 1, fgmiss_50p: 1 }, "Bootman"),
    ],
    misses,
  );
  assert.deepEqual(out.get("wk"), { fgmiss_at_46: 1, fgmiss_at_57: 1 });
  assert.deepEqual(out.get("jk"), { fgmiss_at_38: 1, fgmiss_at_61: 1 });
});

// ───────────────────────────── enrichment step ─────────────────────────────

const GAMES: GameRef[] = [
  { id: "401000001", homeTeam: "JAX", awayTeam: "WAS" },
  { id: "401000002", homeTeam: "LAR", awayTeam: "KC" },
];

function fakeFetcher(byGame: Record<string, MissedFieldGoal[] | null>) {
  const calls: string[] = [];
  return { calls, fetch: async (id: string) => (calls.push(id), byGame[id] ?? null) };
}

test("enrichMissedFieldGoals: fetches a game once per change in its total misses", async () => {
  const cache = newMissCache();
  const f = fakeFetcher({ "401000002": [miss("LAR", "Q.Kickerton", 46)] });
  const lines = [line("k1", "LA", { fgmiss: 1, fgmiss_40_49: 1 })];
  const t0 = 1_000_000;
  const a = await enrichMissedFieldGoals({ lines, games: GAMES, cache, fetchMisses: f.fetch, now: t0 });
  assert.deepEqual(a.keys.get("k1"), { fgmiss_at_46: 1 });
  assert.equal(a.fetched, 1);
  // next tick, nothing new: cached, no fetch
  const b = await enrichMissedFieldGoals({ lines, games: GAMES, cache, fetchMisses: f.fetch, now: t0 + 20_000 });
  assert.deepEqual(b.keys.get("k1"), { fgmiss_at_46: 1 });
  assert.equal(f.calls.length, 1);
  // a new miss on the other team of the same game: refetch
  const f2 = fakeFetcher({ "401000002": [miss("LAR", "Q.Kickerton", 46), miss("KC", "Z.Bootman", 30)] });
  const c = await enrichMissedFieldGoals({ lines: [...lines, line("k2", "KC", { fgmiss: 1, fgmiss_30_39: 1 })], games: GAMES, cache, fetchMisses: f2.fetch, now: t0 + 40_000 });
  assert.equal(f2.calls.length, 1);
  assert.deepEqual(c.keys.get("k2"), { fgmiss_at_30: 1 });
});

test("enrichMissedFieldGoals: keys from the previous sync that still fit are kept without fetching", async () => {
  const f = fakeFetcher({});
  const res = await enrichMissedFieldGoals({
    lines: [line("k1", "KC", { fgmiss: 1, fgmiss_40_49: 1 })],
    games: GAMES,
    previous: new Map([["k1", { fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_49: 1 }]]),
    cache: newMissCache(),
    fetchMisses: f.fetch,
  });
  assert.deepEqual(res.keys.get("k1"), { fgmiss_at_49: 1 });
  assert.equal(f.calls.length, 0);
  assert.equal(res.carried, 1);
});

test("enrichMissedFieldGoals: ESPN down never throws, logs once, backs off, keeps fitting previous keys", async () => {
  const cache = newMissCache();
  const logs: string[] = [];
  let failCalls = 0;
  const failing = async (): Promise<MissedFieldGoal[] | null> => {
    failCalls++;
    return null;
  };
  const lines = [line("k1", "KC", { fgmiss: 2, fgmiss_40_49: 2 }), line("k2", "WAS", { fgmiss: 1 }), line("k3", "JAX", { fgmiss: 1 })];
  // k2's previous keys still fit; k1 got a new miss since; k3 (same game as k2) never had keys
  const previous = new Map<string, Record<string, number>>([
    ["k1", { fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1 }],
    ["k2", { fgmiss: 1, fgmiss_at_51: 1 }],
  ]);
  const a = await enrichMissedFieldGoals({ lines, games: GAMES, previous, cache, fetchMisses: failing, now: 0, log: (m) => logs.push(m) });
  assert.equal(a.keys.has("k1"), false);
  assert.deepEqual(a.keys.get("k2"), { fgmiss_at_51: 1 });
  assert.equal(failCalls, 2);
  assert.deepEqual(a.missing.sort(), ["k1", "k3"]);
  // a throwing fetcher is handled too, and inside the outage window nothing is fetched
  const throwing = async (): Promise<MissedFieldGoal[] | null> => {
    throw new Error("boom");
  };
  const b = await enrichMissedFieldGoals({ lines, games: GAMES, previous, cache, fetchMisses: throwing, now: 2 * 60_000, log: (m) => logs.push(m) });
  assert.equal(b.fetched + b.failed, 0);
  const c = await enrichMissedFieldGoals({ lines, games: GAMES, previous, cache, fetchMisses: throwing, now: 10 * 60_000, log: (m) => logs.push(m) });
  assert.equal(c.failed, 2);
  assert.equal(logs.length, 1);
});

test("enrichMissedFieldGoals: one game's failed summary backs off that game only, no outage for the others", async () => {
  const cache = newMissCache();
  const logs: string[] = [];
  const kc = [line("k1", "KC", { fgmiss: 1, fgmiss_40_49: 1 })];
  const bad = fakeFetcher({});
  const a = await enrichMissedFieldGoals({ lines: kc, games: GAMES, cache, fetchMisses: bad.fetch, now: 0, log: (m) => logs.push(m) });
  assert.equal(a.failed, 1);
  assert.equal(cache.downUntil, 0);
  assert.equal(logs.length, 0);
  // 20 s later another game gets a miss: it is fetched (ESPN is fine), the failed game waits for its backoff
  const ok = fakeFetcher({ "401000001": [miss("WAS", "Q.Kickerton", 47)], "401000002": [miss("KC", "Z.Bootman", 46)] });
  const b = await enrichMissedFieldGoals({ lines: [...kc, line("k2", "WAS", { fgmiss: 1, fgmiss_40_49: 1 })], games: GAMES, cache, fetchMisses: ok.fetch, now: 20_000 });
  assert.deepEqual(ok.calls, ["401000001"]);
  assert.deepEqual(b.keys.get("k2"), { fgmiss_at_47: 1 });
  // after the backoff the failed game is tried again
  const c = await enrichMissedFieldGoals({ lines: kc, games: GAMES, cache, fetchMisses: ok.fetch, now: 61_000 });
  assert.deepEqual(c.keys.get("k1"), { fgmiss_at_46: 1 });
});

test("enrichMissedFieldGoals: a batch pass (backfill, corrections) has no outage window between weeks and retries a failed game once", async () => {
  const shared = newMissCache();
  // a live tick saw ESPN down
  await enrichMissedFieldGoals({ lines: [line("k1", "KC", { fgmiss: 1 }), line("k2", "WAS", { fgmiss: 1 })], games: GAMES, cache: shared, fetchMisses: fakeFetcher({}).fetch, now: 0, log: () => {} });
  assert.ok(shared.downUntil > 0);
  // week 1 of a backfill: every fetch fails (twice each), nothing is carried into week 2
  const down = fakeFetcher({});
  const w1 = await enrichMissedFieldGoals({ lines: [line("k1", "KC", { fgmiss: 1 })], games: GAMES, fetchMisses: down.fetch, batch: true, now: 1_000, log: () => {} });
  assert.equal(down.calls.length, 2);
  assert.deepEqual(w1.missing, ["k1"]);
  assert.deepEqual(w1.missingGames, ["401000002"]);
  // week 2, seconds later: ESPN answers on the second try
  let n = 0;
  const flaky = async () => (n++ === 0 ? null : [miss("KC", "Z.Bootman", 47)]);
  const w2 = await enrichMissedFieldGoals({ lines: [line("k1", "KC", { fgmiss: 1, fgmiss_40_49: 1 })], games: GAMES, fetchMisses: flaky, batch: true, now: 6_000 });
  assert.equal(n, 2);
  assert.deepEqual(w2.keys.get("k1"), { fgmiss_at_47: 1 });
  assert.equal(w2.missing.length, 0);
});

test("enrichMissedFieldGoals: a game that has ended is checked once more, picking up a corrected spot", async () => {
  const cache = newMissCache();
  const stats = { fgmiss: 1, fgmiss_40_49: 1 };
  const previous = new Map([["k1", { ...stats, fgmiss_at_45: 1 }]]);
  const live: GameRef[] = [{ id: "401000002", homeTeam: "LAR", awayTeam: "KC", state: "in" }];
  const ended: GameRef[] = [{ ...live[0]!, state: "post" }];
  const f = fakeFetcher({ "401000002": [miss("KC", "Z.Bootman", 46)] });
  // in progress: the stored keys still fit, no fetch
  const a = await enrichMissedFieldGoals({ lines: [line("k1", "KC", stats)], games: live, previous, cache, fetchMisses: f.fetch, now: 0 });
  assert.deepEqual(a.keys.get("k1"), { fgmiss_at_45: 1 });
  assert.equal(f.calls.length, 0);
  // final: one more fetch, ESPN now says 46
  const b = await enrichMissedFieldGoals({ lines: [line("k1", "KC", stats)], games: ended, previous, cache, fetchMisses: f.fetch, now: 60_000 });
  assert.deepEqual(b.keys.get("k1"), { fgmiss_at_46: 1 });
  assert.equal(f.calls.length, 1);
  // later ticks keep it without fetching again
  const c = await enrichMissedFieldGoals({ lines: [line("k1", "KC", stats)], games: ended, previous: new Map([["k1", { ...stats, fgmiss_at_46: 1 }]]), cache, fetchMisses: f.fetch, now: 120_000 });
  assert.deepEqual(c.keys.get("k1"), { fgmiss_at_46: 1 });
  assert.equal(f.calls.length, 1);
  // the final check failing keeps the stored keys
  const down = fakeFetcher({});
  const d = await enrichMissedFieldGoals({ lines: [line("k1", "KC", stats)], games: ended, previous, cache: newMissCache(), fetchMisses: down.fetch, now: 0, log: () => {} });
  assert.equal(down.calls.length, 1);
  assert.deepEqual(d.keys.get("k1"), { fgmiss_at_45: 1 });
  // the next day's correction pass (batch) asks ESPN again even though this process already checked the game
  const fix = fakeFetcher({ "401000002": [miss("KC", "Z.Bootman", 44)] });
  const e = await enrichMissedFieldGoals({ lines: [line("k1", "KC", stats)], games: ended, previous: new Map([["k1", { ...stats, fgmiss_at_46: 1 }]]), fetchMisses: fix.fetch, batch: true });
  assert.equal(fix.calls.length, 1);
  assert.deepEqual(e.keys.get("k1"), { fgmiss_at_44: 1 });
});

test("enrichMissedFieldGoals: a cached complete match that no longer fits the line (corrected bucket) is fetched again", async () => {
  const cache = newMissCache();
  const first = fakeFetcher({ "401000002": [miss("KC", "Z.Bootman", 49)] });
  const a = await enrichMissedFieldGoals({ lines: [line("k1", "KC", { fgmiss: 1, fgmiss_40_49: 1 })], games: GAMES, cache, fetchMisses: first.fetch, now: 0 });
  assert.deepEqual(a.keys.get("k1"), { fgmiss_at_49: 1 });
  // Sleeper moves the miss to 50+ (same total); ESPN now says 51
  const moved = { fgmiss: 1, fgmiss_50p: 1 };
  const second = fakeFetcher({ "401000002": [miss("KC", "Z.Bootman", 51)] });
  const b = await enrichMissedFieldGoals({ lines: [line("k1", "KC", moved)], games: GAMES, cache, fetchMisses: second.fetch, now: 5 * 60_000 });
  assert.equal(second.calls.length, 1);
  assert.deepEqual(b.keys.get("k1"), { fgmiss_at_51: 1 });
});

test("enrichMissedFieldGoals: an incomplete match (ESPN behind) is retried with backoff", async () => {
  const cache = newMissCache();
  const behind = fakeFetcher({ "401000002": [] });
  const lines = [line("k1", "KC", { fgmiss: 1 })];
  await enrichMissedFieldGoals({ lines, games: GAMES, cache, fetchMisses: behind.fetch, now: 0 });
  await enrichMissedFieldGoals({ lines, games: GAMES, cache, fetchMisses: behind.fetch, now: 30_000 });
  assert.equal(behind.calls.length, 1);
  const caught = fakeFetcher({ "401000002": [miss("KC", "Z.Bootman", 47)] });
  const r = await enrichMissedFieldGoals({ lines, games: GAMES, cache, fetchMisses: caught.fetch, now: 61_000 });
  assert.equal(caught.calls.length, 1);
  assert.deepEqual(r.keys.get("k1"), { fgmiss_at_47: 1 });
});

test("enrichMissedFieldGoals: caps fetches per call and never fetches non-ESPN (simulated) game ids", async () => {
  const f = fakeFetcher({});
  const res = await enrichMissedFieldGoals({
    lines: [line("k1", "KC", { fgmiss: 1 }), line("k2", "WAS", { fgmiss: 1 }), line("k3", "NYJ", { fgmiss: 1 })],
    games: [...GAMES, { id: "sim-3", homeTeam: "NYJ", awayTeam: "NE" }],
    cache: newMissCache(),
    fetchMisses: f.fetch,
    maxFetches: 1,
    log: () => {},
  });
  assert.equal(f.calls.length, 1);
  assert.equal(res.keys.size, 0);
  // lines without misses or without a game this week are ignored
  const none = await enrichMissedFieldGoals({ lines: [line("k1", "KC", { fga: 2, fgm: 2 }), line("k9", "BUF", { fgmiss: 1 })], games: GAMES, cache: newMissCache(), fetchMisses: f.fetch });
  assert.equal(none.keys.size, 0);
  assert.equal(f.calls.length, 1);
});

test("enrichMissedFieldGoals: a whole week is fetched in small batches; when the first batch all fails the rest is skipped", async () => {
  const teams = ["BUF", "MIA", "NE", "NYJ", "BAL", "CIN", "CLE", "PIT"];
  const games: GameRef[] = [0, 2, 4, 6].map((i) => ({ id: `40100010${i}`, homeTeam: teams[i]!, awayTeam: teams[i + 1]! }));
  const lines = teams.map((t, i) => line(`k${i}`, t, { fgmiss: 1 }));
  const down = fakeFetcher({});
  const many = [...games, { id: "401000110", homeTeam: "HOU", awayTeam: "IND" }, { id: "401000112", homeTeam: "TEN", awayTeam: "JAX" }];
  const manyLines = [...lines, line("k8", "HOU", { fgmiss: 1 }), line("k9", "TEN", { fgmiss: 1 })];
  const r = await enrichMissedFieldGoals({ lines: manyLines, games: many, cache: newMissCache(), fetchMisses: down.fetch, log: () => {} });
  assert.equal(down.calls.length, 4);
  assert.equal(r.failed, 4);
  // ESPN up: all six games fetched in one call
  const up = fakeFetcher(Object.fromEntries(many.map((g) => [g.id, [miss(g.homeTeam, "Q.Kickerton", 47), miss(g.awayTeam, "Z.Bootman", 52)]])));
  const ok = await enrichMissedFieldGoals({ lines: manyLines, games: many, cache: newMissCache(), fetchMisses: up.fetch });
  assert.equal(up.calls.length, 6);
  assert.equal(ok.keys.size, 10);
});

// ───────────────────────────── live scoring ─────────────────────────────

test("live: exact miss keys create no play events; they stay in the diff so per-player points follow the score", () => {
  const prev = { fga: 1, fgm: 1, fgm_30_39: 1 };
  const next = { fga: 2, fgm: 1, fgm_30_39: 1, fgmiss: 1, fgmiss_40_49: 1, fgmiss_at_46: 1 };
  assert.deepEqual(detectPlays("k1", prev, next), []);
  // exact keys arriving a tick after the miss (ESPN a little behind): still no play, but the line counts as changed
  const late = { ...next };
  const early: Record<string, number> = { ...next };
  delete early.fgmiss_at_46;
  assert.deepEqual(detectPlays("k1", early, late), []);
  assert.deepEqual(diffStatMaps(new Map([["k1", early]]), new Map([["k1", late]])).get("k1"), { fgmiss_at_46: 1 });
});

test("live: a team defense's special-teams fumble recovery is a big play and counts in the FR of its stat line", () => {
  const prev = { sack: 1, fum_rec: 1, pts_allow: 7 };
  const next = { sack: 1, fum_rec: 1, def_st_fum_rec: 1, pts_allow: 7 };
  const plays = detectPlays("DEF1", prev, next);
  assert.deepEqual(
    plays.map((p) => p.statKey),
    ["def_st_fum_rec"],
  );
  assert.equal(describePlay(plays[0]!, new Map([["DEF1", { name: "Testville" }]])), "Testville special teams fumble recovery");
  assert.deepEqual(playPoints(prev, next, plays, "DEF", CTE_CBS_SETTINGS.scoring), [2]);
  assert.match(statLine(next, "DEF"), /\b2 FR\b/);
  // returned for a touchdown: the TD describes it, no separate recovery play
  assert.deepEqual(detectPlays("DEF1", prev, { ...next, def_st_td: 1 }).map((p) => p.statKey), ["def_st_td"]);
});

test("simulation: a simulated miss carries its exact distance, so it scores like a synced one", () => {
  const games = [{ id: "g1", homeTeam: "KC", awayTeam: "BUF", spread: -3, overUnder: 52, startTime: "2026-11-29T18:00:00Z" }];
  const players: SimPlayerInput[] = [{ id: "kBUF", position: "K", team: "BUF", proj: { fgm: 4, xpm: 2 } }];
  let checked = 0;
  for (let seed = 1; seed <= 60 && checked < 3; seed++) {
    const plan = buildSimPlan(games, players, seed);
    const k = simulateAt(plan, plan.totalSeconds).stats.get("kBUF");
    if (!k || !(k.fgmiss > 0)) continue;
    checked++;
    assert.equal(readMissDistances(k).length, k.fgmiss, `seed ${seed}`);
    // the CTE ranges apply: each miss is scored by its distance, no bucket rule is
    const lines = calcPoints(k, "K", CTE_CBS_SETTINGS.scoring).breakdown;
    const ranges = CTE_CBS_SETTINGS.scoring.missedFieldGoalsByDistance;
    const expected = readMissDistances(k).reduce((a, y) => a + (ranges.find((r) => y >= r.min && y <= r.max)?.points ?? 0), 0);
    assert.equal(lines.filter((b) => b.key.startsWith("fgmiss_at_")).reduce((a, b) => a + b.points, 0), expected, `seed ${seed}`);
    assert.equal(lines.some((b) => /^fgmiss(_\d+_\d+|_\d+p)?$/.test(b.key)), false, `seed ${seed}`);
  }
  assert.ok(checked > 0, "some seed simulates a miss");
});
