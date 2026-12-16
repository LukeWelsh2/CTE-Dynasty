// The week stat lines the syncs write (src/lib/sync/sleeper.ts) and the live tick's conditional stats request
// (src/lib/sync/http.ts fetchConditional): only new, changed and removed lines are written (planWeekStatWrite), a feed
// the last completed tick applied is neither parsed nor compared again while the stored week is untouched, but the
// whole feed is compared at least once a minute; writes of one week never overlap; and the live tick never wipes a
// week because the feed came back empty or cut off.
// Runs against stand-ins for the database, Sleeper and ESPN (no database, no network); made-up players and teams.
import { test } from "node:test";
import assert from "node:assert/strict";

type Row = { playerId: string; team: string | null; opponent: string | null; gameId: string | null; stats: unknown; updatedAt: Date };

/** the stored week as the database stand-in holds it */
let table: Row[] = [];
const calls: string[] = [];
const upserted: unknown[][] = [];
/** the ops each $transaction applied, in order */
const transactions: string[][] = [];
const KNOWN = [
  ...["p1", "p2", "p3", "p4", "p5", "k1"],
  ...Array.from({ length: 30 }, (_, i) => `r${i}`),
  ...Array.from({ length: 1001 }, (_, i) => `q${i}`),
];
/** the week's NFL games (for exact missed field goal distances) */
let games: { id: string; homeTeam: string; awayTeam: string; state: string }[] = [];
/** awaited (once) by the next $transaction before it applies: holds one writer's commit back */
let holdNextTransaction: Promise<void> | null = null;
/** the next aggregate (the week's fingerprint) fails this many times */
let aggregateFailures = 0;

/** A write as Prisma builds it: nothing happens until $transaction runs it (awaiting it on its own is a bug here). */
class LazyOp {
  constructor(
    readonly name: string,
    readonly apply: () => number,
  ) {}
  then(_resolve: unknown, reject: (e: Error) => void) {
    calls.push("op outside a transaction");
    reject(new Error(`${this.name} run outside a transaction`));
  }
}

// the database stand-in: @/lib/db reuses globalThis.__prisma, so it must be set before sleeper.ts is imported
(globalThis as unknown as { __prisma?: unknown }).__prisma = {
  player: {
    findMany: async () => {
      calls.push("player.findMany");
      return KNOWN.map((id) => ({ id }));
    },
  },
  nflGame: {
    findMany: async () => games,
  },
  playerWeekStat: {
    findMany: async () => {
      calls.push("stats.findMany");
      return table.map(({ playerId, team, opponent, gameId, stats }) => ({ playerId, team, opponent, gameId, stats }));
    },
    aggregate: async () => {
      calls.push("stats.aggregate");
      if (aggregateFailures > 0) {
        aggregateFailures--;
        throw new Error("connection reset");
      }
      const max = table.reduce<Date | null>((m, r) => (!m || r.updatedAt > m ? r.updatedAt : m), null);
      return { _count: { _all: table.length }, _max: { updatedAt: max } };
    },
    deleteMany: (args: { where: { playerId: { in: string[] } } }) =>
      new LazyOp("deleteMany", () => {
        table = table.filter((r) => !args.where.playerId.in.includes(r.playerId));
        return args.where.playerId.in.length;
      }),
  },
  // INSERT … ON CONFLICT DO UPDATE: the rows arrive as bound values, ten per row
  $executeRaw: (_strings: TemplateStringsArray, ...parts: { values?: unknown[] }[]) =>
    new LazyOp("upsert", () => {
      const values = parts.flatMap((p) => p.values ?? []);
      for (let i = 0; i < values.length; i += 10) {
        const [, playerId, , , , team, opponent, gameId, stats, updatedAt] = values.slice(i, i + 10) as [string, string, number, number, string, string | null, string | null, string | null, string, string];
        upserted.push(values.slice(i, i + 10));
        table = table.filter((r) => r.playerId !== playerId);
        table.push({ playerId, team, opponent, gameId, stats: JSON.parse(stats), updatedAt: new Date(updatedAt) });
      }
      return values.length / 10;
    }),
  $transaction: async (ops: LazyOp[]) => {
    calls.push("transaction");
    const hold = holdNextTransaction;
    holdNextTransaction = null;
    if (hold) await hold;
    transactions.push(ops.map((o) => o.name));
    return ops.map((o) => o.apply());
  },
};

// Sleeper stand-in: answers like the real feed (a weak ETag of the body; 304 to a matching If-None-Match). ESPN
// stand-in: one game summary with the kicker's missed field goal once `espnHasMiss` is set.
let feed: unknown[] = [];
let sendEtag = true;
let ignoreIfNoneMatch = false;
/** answers for the next Sleeper requests: the feed as it is when the request arrives, sent once `release` resolves */
const queued: { feed: unknown[]; release?: Promise<void> }[] = [];
const requests: { url: string; ifNoneMatch: string | null }[] = [];
const espnCalls: string[] = [];
let espnHasMiss = false;
const summary = () => ({
  header: { competitions: [{ competitors: [{ team: { id: "1", abbreviation: "AAA" } }, { team: { id: "2", abbreviation: "BBB" } }] }] },
  drives: {
    previous: [
      {
        team: { id: "1", abbreviation: "AAA" },
        plays: espnHasMiss
          ? [{ id: "9001", type: { text: "Field Goal Missed" }, text: "A.Kicker 47 yard field goal is No Good, Wide Right.", statYardage: 47, teamParticipants: [{ id: "1", type: "offense" }] }]
          : [],
      },
    ],
  },
});
const etagOf = (body: string) => `W/"${body.length}-${[...body].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16)}"`;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("https://site.api.espn.com/")) {
    espnCalls.push(url);
    return new Response(JSON.stringify(summary()), { status: 200, headers: { "content-type": "application/json" } });
  }
  const ifNoneMatch = new Headers(init?.headers).get("if-none-match");
  requests.push({ url, ifNoneMatch });
  if (url === "https://example.invalid/fails") return new Response("busy", { status: 503 });
  const q = queued.shift();
  const body = JSON.stringify(q ? q.feed : feed);
  if (q?.release) await q.release;
  const etag = etagOf(body);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sendEtag) headers.etag = etag;
  if (sendEtag && !ignoreIfNoneMatch && ifNoneMatch === etag) return new Response(null, { status: 304, headers: { etag } });
  return new Response(body, { status: 200, headers });
}) as typeof fetch;

const line = (playerId: string, stats: Record<string, number>, team = "AAA", opponent = "BBB", gameId = "g1") => ({ player_id: playerId, week: 14, season: "2030", team, opponent, game_id: gameId, stats });
const stored = (playerId: string, stats: Record<string, number>, over: Partial<Row> = {}): Row => ({ playerId, team: "AAA", opponent: "BBB", gameId: "g1", stats, updatedAt: new Date("2030-12-08T18:00:00Z"), ...over });
const statsOf = (playerId: string) => table.find((r) => r.playerId === playerId)?.stats;
const tableAsFeed = () =>
  Object.fromEntries(
    table
      .map((r) => [r.playerId, r.stats] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test("the write plan: new and changed lines are upserted (stats in any key order), missing players removed, the rest left alone", async () => {
  const { planWeekStatWrite } = await import("@/lib/sync/sleeper");
  const s = (playerId: string, stats: unknown, team: string | null = "AAA", opponent: string | null = "BBB", gameId: string | null = "g1") => ({ playerId, team, opponent, gameId, stats });
  const before = [s("same", { rec: 3, rec_yd: 41 }), s("reordered", { rush_yd: 12, rush_att: 4 }), s("more", { pass_yd: 120 }), s("gone", { rec: 1 }), s("moved", { rec: 2 })];
  const now = [
    s("same", { rec: 3, rec_yd: 41 }),
    s("reordered", { rush_att: 4, rush_yd: 12 }), // jsonb keeps its own key order: not a change
    s("more", { pass_yd: 135 }),
    s("moved", { rec: 2 }, "AAA", "CCC", "g2"), // a corrected opponent / game is a change
    s("new", { fum_lost: 1 }),
  ] as { playerId: string; team: string | null; opponent: string | null; gameId: string | null; stats: Record<string, number> }[];
  const plan = planWeekStatWrite(before, now);
  assert.deepEqual(
    plan.upsert.map((l) => l.playerId),
    ["more", "moved", "new"],
  );
  assert.deepEqual(plan.remove, ["gone"]);

  // empty previous week: every line is new, nothing to remove
  const first = planWeekStatWrite([], now);
  assert.equal(first.upsert.length, now.length);
  assert.deepEqual(first.remove, []);
  // nothing changed: nothing to write
  assert.deepEqual(planWeekStatWrite(now, now), { upsert: [], remove: [] });
  // a feed without lines removes every stored line
  assert.deepEqual(planWeekStatWrite(before, []).remove, ["same", "reordered", "more", "gone", "moved"]);
});

test("the write plan compares every column and the whole stat map", async () => {
  const { planWeekStatWrite } = await import("@/lib/sync/sleeper");
  const base = { playerId: "p", team: "AAA", opponent: "BBB", gameId: "g1", stats: { rec: 2, rec_yd: 20 } };
  const changed = (over: Partial<typeof base>, stats: unknown = base.stats) => planWeekStatWrite([{ ...base, stats }], [{ ...base, ...over }]).upsert.length;
  assert.equal(changed({}), 0);
  assert.equal(changed({ team: "CCC" }), 1);
  assert.equal(changed({ team: null as unknown as string }), 1, "team → none");
  assert.equal(changed({ opponent: null as unknown as string }), 1);
  assert.equal(changed({ gameId: "g9" }), 1);
  assert.equal(changed({ stats: { rec: 2 } as typeof base.stats }), 1, "a key dropped");
  assert.equal(changed({ stats: { rec: 2, rec_yd: 20, rec_td: 1 } as typeof base.stats }), 1, "a key added");
  assert.equal(changed({ stats: { rec: 2, rec_yd: 0 } as typeof base.stats }), 1, "a value changed");
  assert.equal(changed({}, { rec: 2, rec_yd: 20, extra: 1 }), 1, "stored has a key the feed lacks");
  assert.equal(changed({}, { rec: 2, rec_yd: "20" }), 1, "stored value of another type");
  assert.equal(changed({}, null), 1, "stored stats not a map");
  assert.equal(changed({}, [2, 20]), 1, "stored stats an array");
});

test("a player listed twice keeps his first line, as the old full rewrite did", async () => {
  const { planWeekStatWrite } = await import("@/lib/sync/sleeper");
  const a = { playerId: "dup", team: "AAA", opponent: "BBB", gameId: "g1", stats: { rec: 1 } };
  const b = { ...a, stats: { rec: 5 } };
  assert.deepEqual(planWeekStatWrite([], [a, b]).upsert, [a]);
  assert.deepEqual(planWeekStatWrite([a], [a, b]), { upsert: [], remove: [] });
});

test("live stats: the first tick reads the whole feed and writes it; the next tick's 304 is trusted while the week is untouched", async () => {
  const { liveWeekStats, requestLiveWeekStats, weekStatsUrl } = await import("@/lib/sync/sleeper");
  table = [];
  feed = [line("p1", { rec: 2, rec_yd: 25, pos_rank_ppr: 40 }), line("p2", { pass_yd: 88 }), line("unknown", { rec: 9 }), line("p3", {})];
  calls.length = 0;
  requests.length = 0;
  transactions.length = 0;

  const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, weekStatsUrl(2030, 14));
  assert.equal(requests[0].ifNoneMatch, null, "nothing to compare with yet");
  assert.equal(r1.skipped, false);
  assert.equal(r1.changed, true);
  assert.equal(r1.written, 2, "unknown players and empty lines are not stored; ranking keys stripped");
  assert.deepEqual([...r1.next.keys()], ["p1", "p2"]);
  assert.deepEqual(r1.next.get("p1"), { rec: 2, rec_yd: 25 });
  assert.equal(r1.previous.size, 0);
  assert.ok(r1.mark.etag);
  assert.deepEqual(transactions, [["upsert"]], "the write is one transaction");
  assert.deepEqual(
    table.map((r) => [r.playerId, r.stats]),
    [
      ["p1", { rec: 2, rec_yd: 25 }],
      ["p2", { pass_yd: 88 }],
    ],
  );
  const id = upserted[0][0];
  assert.match(String(id), /^c[0-9a-z]+[0-9a-f]{20}$/, "the row id is supplied (Postgres has no default for it)");
  assert.ok(Math.abs(Date.parse(String(upserted[0][9])) - Date.now()) < 60_000, "updatedAt set by the write (an ISO time, written as UTC)");

  // same feed: Sleeper answers 304, the week's fingerprint still matches, so nothing is read or written
  calls.length = 0;
  const res = await requestLiveWeekStats(2030, 14, r1.mark);
  assert.equal(requests.at(-1)!.ifNoneMatch, r1.mark.etag);
  assert.equal(res.notModified, true);
  const r2 = await liveWeekStats(2030, 14, res, r1.mark);
  assert.equal(r2.skipped, true);
  assert.equal(r2.changed, false);
  assert.equal(r2.previous.size + r2.next.size, 0);
  assert.deepEqual(calls, ["stats.aggregate"], "one aggregate, no stat read, no write");
  assert.deepEqual(r2.mark, r1.mark);

  // a provider that ignores If-None-Match but sends the same ETag: the same, without parsing the body
  ignoreIfNoneMatch = true;
  calls.length = 0;
  const same = await requestLiveWeekStats(2030, 14, r1.mark);
  assert.equal(same.notModified, false);
  const r3 = await liveWeekStats(2030, 14, same, r1.mark);
  ignoreIfNoneMatch = false;
  assert.equal(r3.skipped, true);
  assert.deepEqual(calls, ["stats.aggregate"]);
});

test("live stats: a changed feed writes only the changed lines; a 304 is not trusted after another writer touched the week", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  table = [stored("p1", { rec: 2, rec_yd: 25 }), stored("p2", { pass_yd: 88 }), stored("p4", { rush_yd: 3 })];
  feed = [line("p1", { rec_yd: 25, rec: 2 }), line("p2", { pass_yd: 101 }), line("p4", { rush_yd: 3 })];
  // the first tick of a process: the whole feed is compared with what is stored
  const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
  assert.equal(r1.written, 1);
  assert.equal(r1.removed, 0);
  assert.deepEqual(r1.previous.get("p2"), { pass_yd: 88 });
  assert.deepEqual(r1.next.get("p2"), { pass_yd: 101 });
  assert.equal(table.find((r) => r.playerId === "p1")!.updatedAt.toISOString(), "2030-12-08T18:00:00.000Z", "an unchanged row keeps its updatedAt");

  // a new play: p4 changes, p2 drops out of the feed
  feed = [line("p1", { rec: 2, rec_yd: 25 }), line("p4", { rush_yd: 9 })];
  calls.length = 0;
  transactions.length = 0;
  const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r1.mark), r1.mark);
  assert.equal(r2.changed, true);
  assert.equal(r2.written, 1);
  assert.equal(r2.removed, 1);
  assert.deepEqual(
    table.map((r) => r.playerId).sort(),
    ["p1", "p4"],
  );
  assert.equal(calls.filter((c) => c === "transaction").length, 1, "one transaction for the delete and the upsert");
  assert.deepEqual(transactions, [["deleteMany", "upsert"]], "applied inside it, in order");

  // another writer (a stat-correction sync elsewhere) changes the week behind the poller's back
  const later = new Date(Math.max(...table.map((r) => r.updatedAt.getTime())) + 1_000);
  table = table.map((r) => (r.playerId === "p1" ? { ...r, stats: { rec: 3, rec_yd: 30 }, updatedAt: later } : r));
  requests.length = 0;
  const res = await requestLiveWeekStats(2030, 14, r2.mark);
  assert.equal(res.notModified, true, "the feed itself is unchanged");
  const r3 = await liveWeekStats(2030, 14, res, r2.mark);
  assert.equal(r3.skipped, false);
  assert.equal(requests.length, 2, "the whole feed was asked for again");
  assert.equal(requests[1].ifNoneMatch, null);
  assert.equal(r3.written, 1, "the stored week is brought back to the feed");
  assert.equal(r3.changed, true);
  assert.deepEqual(table.find((r) => r.playerId === "p1")!.stats, { rec: 2, rec_yd: 25 });
  assert.ok(!calls.includes("op outside a transaction"));
});

test("live stats: a feed with no ETag is compared in full every tick, and nothing written means nothing changed", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  sendEtag = false;
  try {
    table = [];
    feed = [line("p5", { rec: 1 })];
    const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    assert.equal(r1.mark.etag, null);
    requests.length = 0;
    const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r1.mark), r1.mark);
    assert.equal(requests[0].ifNoneMatch, null);
    assert.equal(r2.skipped, false);
    assert.equal(r2.written + r2.removed, 0);
    assert.equal(r2.changed, false, "same fingerprint as the mark: nothing changed since the last tick");
  } finally {
    sendEtag = true;
  }
});

test("a batch sync writes in one transaction, 500 lines per statement (1,001 lines: three)", async () => {
  const { syncWeekStats } = await import("@/lib/sync/sleeper");
  table = [];
  const lines = Array.from({ length: 1001 }, (_, i) => line(`q${i}`, { rec: i % 7, rec_yd: i }));
  feed = [...lines, line("q0", { rec: 99 })];
  transactions.length = 0;
  upserted.length = 0;
  calls.length = 0;
  const r = await syncWeekStats(2030, 14, "REG", { batch: true });
  assert.equal(r.count, 1002);
  assert.equal(table.length, 1001);
  assert.deepEqual(transactions, [["upsert", "upsert", "upsert"]]);
  assert.deepEqual(statsOf("q0"), { rec: 0, rec_yd: 0 }, "a player listed twice keeps his first line");
  assert.deepEqual(statsOf("q1000"), { rec: 1000 % 7, rec_yd: 1000 });

  // one line changed on each side of the 500-row chunk boundary and one removed: one transaction, delete first
  feed = lines.filter((_, i) => i !== 3).map((l) => (l.player_id === "q499" || l.player_id === "q500" ? line(l.player_id, { rec: 1, rec_yd: 5000 }) : l));
  transactions.length = 0;
  await syncWeekStats(2030, 14, "REG", { batch: true });
  assert.deepEqual(transactions, [["deleteMany", "upsert"]]);
  assert.equal(table.length, 1000);
  assert.equal(statsOf("q3"), undefined);
  assert.ok(!calls.includes("op outside a transaction"));
});

test("live stats: the whole feed is compared at least once a minute, so a missed field goal ESPN didn't have yet gets its exact distance", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  const { calcPoints } = await import("@/lib/scoring/engine");
  const { CTE_CBS_SETTINGS } = await import("@/lib/settings/presets/cte-cbs");
  const kicker = { fga: 3, fgm: 2, fgm_30_39: 1, fgm_40_49: 1, fgmiss: 1, fgmiss_40_49: 1, xpm: 2 };
  table = [];
  games = [{ id: "401", homeTeam: "AAA", awayTeam: "BBB", state: "in" }];
  feed = [{ ...line("k1", kicker, "AAA", "BBB", "g401"), player: { last_name: "Kicker" } }, line("p1", { rush_yd: 54, rush_att: 12 }, "AAA", "BBB", "g401")];
  espnHasMiss = false;
  espnCalls.length = 0;
  const kickerPoints = () => calcPoints(statsOf("k1") as Record<string, number>, "K", CTE_CBS_SETTINGS.scoring).points;
  const t0 = Date.parse("2030-12-08T20:00:00Z");
  const tickAt = async (nowMs: number, mark: Awaited<ReturnType<typeof liveWeekStats>>["mark"] | null) => {
    const res = await requestLiveWeekStats(2030, 14, mark, { nowMs });
    const r = await liveWeekStats(2030, 14, res, mark, { nowMs });
    return { ...r, ifNoneMatch: requests.at(-1)!.ifNoneMatch };
  };

  // Sleeper has the miss, ESPN's play-by-play not yet: the line is stored with the distance bucket only
  const r1 = await tickAt(t0, null);
  assert.equal(espnCalls.length, 1);
  assert.equal(r1.skipped, false);
  assert.ok(!Object.keys(statsOf("k1") as object).some((k) => k.startsWith("fgmiss_at_")));
  const bucketPoints = kickerPoints();

  // ESPN catches up; Sleeper's feed doesn't change again: 304s are trusted for under a minute, ESPN isn't asked
  espnHasMiss = true;
  const r2 = await tickAt(t0 + 5_000, r1.mark);
  assert.equal(r2.ifNoneMatch, r1.mark.etag);
  assert.equal(r2.skipped, true);
  assert.deepEqual(r2.mark, r1.mark, "a skipped tick keeps the mark, and with it the time of the last full compare");
  const r3 = await tickAt(t0 + 55_000, r2.mark);
  assert.equal(r3.skipped, true);
  assert.equal(espnCalls.length, 1);

  // a minute after the last full compare: asked for without If-None-Match and compared in full, so the retry runs
  const r4 = await tickAt(t0 + 60_000, r3.mark);
  assert.equal(r4.ifNoneMatch, null);
  assert.equal(r4.skipped, false);
  assert.equal(espnCalls.length, 2);
  assert.equal((statsOf("k1") as Record<string, number>).fgmiss_at_47, 1);
  assert.equal(r4.written, 1);
  assert.equal(r4.changed, true);
  assert.equal(r4.mark.comparedAt, t0 + 60_000);
  assert.equal(kickerPoints() - bucketPoints, 1, "a 47-yard miss scores 0 in this preset, the 40-49 bucket -1");

  // trusted again for the next minute
  const r5 = await tickAt(t0 + 65_000, r4.mark);
  assert.equal(r5.skipped, true);
  assert.equal(espnCalls.length, 2);

  // the game ends: a full compare checks it against ESPN once more (a corrected spot) once the game's retry time has
  // come (two minutes after the last fetch), then no more
  games = [{ ...games[0], state: "post" }];
  const r6 = await tickAt(t0 + 120_000, r5.mark);
  assert.equal(r6.skipped, false);
  assert.equal(espnCalls.length, 2);
  assert.equal(r6.written, 0);
  assert.equal(r6.changed, false);
  const r7 = await tickAt(t0 + 180_000, r6.mark);
  assert.equal(r7.skipped, false);
  assert.equal(espnCalls.length, 3);
  const r8 = await tickAt(t0 + 240_000, r7.mark);
  assert.equal(r8.skipped, false);
  assert.equal(espnCalls.length, 3);
  assert.equal((statsOf("k1") as Record<string, number>).fgmiss_at_47, 1);
  games = [];
});

test("live stats: a write by another process stamped with an older clock (same count) is repaired within a minute", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  table = [];
  feed = [line("p1", { rec: 4, rec_yd: 50 }), line("p2", { pass_yd: 210 }), line("p3", { rush_yd: 31 })];
  const t0 = Date.parse("2030-12-08T21:00:00Z");
  const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null, { nowMs: t0 }), null, { nowMs: t0 });
  const want = tableAsFeed();

  // the other writer changes p2 and stamps it a minute behind: count and latest updatedAt stay the same
  table = table.map((r) => (r.playerId === "p2" ? { ...r, stats: { pass_yd: 199 }, updatedAt: new Date(r.updatedAt.getTime() - 60_000) } : r));
  const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r1.mark, { nowMs: t0 + 5_000 }), r1.mark, { nowMs: t0 + 5_000 });
  assert.equal(r2.skipped, true, "the fingerprint can't see it");

  const r3 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r2.mark, { nowMs: t0 + 60_000 }), r2.mark, { nowMs: t0 + 60_000 });
  assert.equal(r3.skipped, false);
  assert.equal(r3.written, 1);
  assert.equal(r3.changed, true);
  assert.deepEqual(r3.previous.get("p2"), { pass_yd: 199 });
  assert.deepEqual(tableAsFeed(), want);
});

test("one week's stat writes never overlap: a batch sync holding its commit makes the live tick wait, and the newer feed wins", async () => {
  const { liveWeekStats, requestLiveWeekStats, syncWeekStats } = await import("@/lib/sync/sleeper");
  table = [stored("p1", { rec: 1 }), stored("p2", { pass_yd: 100 }), stored("p3", { rush_yd: 10 })];
  const older = [line("p1", { rec: 2 }), line("p2", { pass_yd: 150 }), line("p3", { rush_yd: 10 })];
  const newer = [line("p1", { rec: 3 }), line("p2", { pass_yd: 150 }), line("p3", { rush_yd: 25 })];

  // the batch sync (stat corrections run by hand) fetched the older feed; its commit is held back
  const commit = gate();
  holdNextTransaction = commit.opened;
  queued.push({ feed: older });
  transactions.length = 0;
  calls.length = 0;
  const job = syncWeekStats(2030, 14, "REG");
  for (let i = 0; i < 1000 && !calls.includes("transaction"); i++) await tick();
  assert.ok(calls.includes("transaction") && !transactions.length, "the job's commit is held");

  // the live tick fetched the newer feed meanwhile; it must not read the week before the job has committed
  calls.length = 0;
  feed = newer;
  const res = await requestLiveWeekStats(2030, 14, null);
  const live = liveWeekStats(2030, 14, res, null);
  for (let i = 0; i < 20; i++) await tick();
  assert.ok(!calls.includes("stats.findMany"), "the live tick waits for the week's lock");
  commit.open();
  await job;
  const r = await live;
  assert.deepEqual(transactions, [["upsert"], ["upsert"]]);
  assert.deepEqual(r.previous.get("p1"), { rec: 2 }, "the live tick planned against the job's committed lines");
  assert.deepEqual(tableAsFeed(), { p1: { rec: 3 }, p2: { pass_yd: 150 }, p3: { rush_yd: 25 } });

  // and its mark was taken after its own write: the next 304 tick may skip, the week is right
  const next = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r.mark), r.mark);
  assert.equal(next.skipped, true);
});

test("an older feed written after the live tick moves the week's fingerprint, so the next 304 tick compares in full", async () => {
  const { liveWeekStats, requestLiveWeekStats, syncWeekStats } = await import("@/lib/sync/sleeper");
  table = [];
  const older = [line("p1", { rec: 2 }), line("p2", { pass_yd: 150 })];
  const newer = [line("p1", { rec: 3 }), line("p2", { pass_yd: 150 })];
  feed = newer;
  const answer = gate();
  queued.push({ feed: older, release: answer.opened });
  // the batch sync's request goes out first (older feed) but its answer arrives after the live tick has completed
  const job = syncWeekStats(2030, 14, "REG");
  const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
  assert.deepEqual(tableAsFeed(), { p1: { rec: 3 }, p2: { pass_yd: 150 } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  answer.open();
  await job;
  assert.deepEqual(statsOf("p1"), { rec: 2 }, "the job wrote its older line over the newer one");

  const res = await requestLiveWeekStats(2030, 14, r1.mark);
  assert.equal(res.notModified, true);
  const r2 = await liveWeekStats(2030, 14, res, r1.mark);
  assert.equal(r2.skipped, false, "the job's write is newer than the mark");
  assert.equal(r2.written, 1);
  assert.deepEqual(tableAsFeed(), { p1: { rec: 3 }, p2: { pass_yd: 150 } });
});

test("the live tick reads the week's fingerprint before it lets go of the lock, so a batch write queued behind it moves the fingerprint", async () => {
  const { liveWeekStats, requestLiveWeekStats, syncWeekStats } = await import("@/lib/sync/sleeper");
  games = [];
  table = [];
  const older = [line("p1", { rec: 2 }), line("p2", { rec: 5 })];
  const newer = [line("p1", { rec: 3 }), line("p2", { rec: 5 })];
  feed = older;
  const r0 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
  await new Promise((resolve) => setTimeout(resolve, 5));

  // the live tick has the newer feed; its commit is held while a batch sync with the older feed queues on the lock
  feed = newer;
  const commit = gate();
  holdNextTransaction = commit.opened;
  calls.length = 0;
  const live = liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r0.mark), r0.mark);
  for (let i = 0; i < 1000 && !calls.includes("transaction"); i++) await tick();
  assert.ok(calls.includes("transaction"), "the live tick's commit is held");
  queued.push({ feed: older });
  const job = syncWeekStats(2030, 14, "REG");
  for (let i = 0; i < 50; i++) await tick();
  await new Promise((resolve) => setTimeout(resolve, 5));
  commit.open();
  const r1 = await live;
  await job;
  assert.deepEqual(statsOf("p1"), { rec: 2 }, "the batch wrote its older line last");

  // the next tick: Sleeper's feed is unchanged (304), but the batch's write came after the live mark was taken
  const res = await requestLiveWeekStats(2030, 14, r1.mark);
  assert.equal(res.notModified, true);
  const r2 = await liveWeekStats(2030, 14, res, r1.mark);
  assert.equal(r2.skipped, false, "the batch's write moved the fingerprint past the live mark");
  assert.deepEqual(statsOf("p1"), { rec: 3 }, "the week ends on the newer feed");
});

test("the live stats request and its refetch abort at the tick's budget: 12 s by default, the longer one when given", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  const { LIVE_FETCH_BUDGETS, SLOW_FETCH_BUDGETS } = await import("@/lib/live/cadence");
  // record the delay of every timer the requests start (the abort timers), without changing what runs
  const realSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  const recording = ((fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) => {
    delays.push(ms ?? 0);
    return realSetTimeout(fn, ms, ...rest);
  }) as typeof setTimeout;
  games = [];
  table = [];
  feed = [line("p1", { rec: 1 })];
  try {
    globalThis.setTimeout = recording;
    const r0 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    const byDefault = [...delays];
    delays.length = 0;
    // a 304 the tick can't rely on (another writer touched the week) is fetched again, within the same budget
    table.push(stored("p9", { rec: 9 }, { updatedAt: new Date("2031-01-01T00:00:00Z") }));
    const slow = { timeoutMs: SLOW_FETCH_BUDGETS.statsTimeoutMs };
    const res = await requestLiveWeekStats(2030, 14, r0.mark, slow);
    assert.equal(res.notModified, true);
    await liveWeekStats(2030, 14, res, r0.mark, slow);
    const whenSlow = [...delays];
    assert.ok(byDefault.includes(LIVE_FETCH_BUDGETS.statsTimeoutMs), `default budget used: ${byDefault.join(", ")}`);
    assert.ok(!byDefault.includes(SLOW_FETCH_BUDGETS.statsTimeoutMs));
    assert.equal(whenSlow.filter((ms) => ms === SLOW_FETCH_BUDGETS.statsTimeoutMs).length, 2, `request and refetch both at 45 s: ${whenSlow.join(", ")}`);
    assert.ok(!whenSlow.includes(LIVE_FETCH_BUDGETS.statsTimeoutMs));
  } finally {
    globalThis.setTimeout = realSetTimeout;
    table = [];
  }
});

test("live stats: a feed that comes back empty or cut off keeps the stored lines; a few missing players are removed", async () => {
  const { liveWeekStats, requestLiveWeekStats, syncWeekStats } = await import("@/lib/sync/sleeper");
  const thirty = Array.from({ length: 30 }, (_, i) => stored(`r${i}`, { rec: i, rec_yd: 10 * i }));
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.join(" "));
  try {
    // an empty 200: nothing removed, the stored lines carry on as the tick's lines
    table = [...thirty];
    feed = [];
    const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    assert.equal(r1.removed, 0);
    assert.equal(r1.kept, 30);
    assert.equal(r1.written, 0);
    assert.equal(r1.changed, false);
    assert.equal(table.length, 30);
    assert.equal(r1.next.size, 30);
    assert.deepEqual(r1.next.get("r7"), { rec: 7, rec_yd: 70 });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /lacks 30 of the 30 stored lines/);
    // the same cut-off again (compared in full): logged once
    await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    assert.equal(warnings.length, 1);

    // a partial feed with changes: the changes are written, the lines it lacks are kept
    feed = [line("r0", { rec: 1, rec_yd: 12 }), ...Array.from({ length: 4 }, (_, i) => line(`r${i + 1}`, { rec: i + 1, rec_yd: 10 * (i + 1) }))];
    const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    assert.equal(r2.written, 1);
    assert.equal(r2.removed, 0);
    assert.equal(r2.kept, 25);
    assert.equal(r2.changed, true);
    assert.equal(table.length, 30);
    assert.deepEqual(statsOf("r0"), { rec: 1, rec_yd: 12 });
    assert.deepEqual(r2.next.get("r0"), { rec: 1, rec_yd: 12 });
    assert.deepEqual(r2.next.get("r29"), { rec: 29, rec_yd: 290 });
    assert.equal(r2.next.size, 30);

    // one player missing (a corrected line taken back): removed as usual
    table = [...thirty];
    feed = thirty.slice(1).map((r) => line(r.playerId, r.stats as Record<string, number>));
    const r3 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
    assert.equal(r3.removed, 1);
    assert.equal(r3.kept, 0);
    assert.equal(table.length, 29);
    assert.equal(r3.next.has("r0"), false);

    // a batch sync applies any removal (the feed really dropped them)
    table = [...thirty];
    feed = [];
    const batch = await syncWeekStats(2030, 14, "REG", { batch: true });
    assert.equal(table.length, 0);
    assert.equal(batch.next.size, 0);
  } finally {
    console.warn = warn;
  }
});

test("liveRemovalHeld: from max(20, a quarter of the stored lines) up", async () => {
  const { liveRemovalHeld } = await import("@/lib/sync/sleeper");
  assert.equal(liveRemovalHeld(0, 0), false);
  assert.equal(liveRemovalHeld(1, 1), false, "a small week loses a line as usual");
  assert.equal(liveRemovalHeld(19, 30), false);
  assert.equal(liveRemovalHeld(20, 30), true);
  assert.equal(liveRemovalHeld(30, 30), true);
  assert.equal(liveRemovalHeld(24, 100), false);
  assert.equal(liveRemovalHeld(25, 100), true);
  assert.equal(liveRemovalHeld(249, 1000), false);
  assert.equal(liveRemovalHeld(250, 1000), true);
});

test("live stats: a fingerprint read that fails after the write doesn't fail the tick, and the next tick compares in full", async () => {
  const { liveWeekStats, requestLiveWeekStats } = await import("@/lib/sync/sleeper");
  table = [];
  feed = [line("p1", { rec: 1 }), line("p2", { rec: 2 })];
  const r1 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, null), null);
  feed = [line("p1", { rec: 1, rec_td: 1 }), line("p2", { rec: 2 })];
  aggregateFailures = 1;
  const warn = console.warn;
  console.warn = () => {};
  const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r1.mark), r1.mark).finally(() => {
    console.warn = warn;
  });
  assert.equal(r2.written, 1);
  assert.equal(r2.changed, true);
  assert.deepEqual(r2.previous.get("p1"), { rec: 1 }, "the previous snapshot is not lost");
  assert.equal(r2.mark.fingerprint, "");
  // the feed is unchanged since, but the mark's fingerprint can't match: compared in full, nothing to write
  requests.length = 0;
  const res = await requestLiveWeekStats(2030, 14, r2.mark);
  assert.equal(res.notModified, true);
  const r3 = await liveWeekStats(2030, 14, res, r2.mark);
  assert.equal(r3.skipped, false);
  assert.equal(r3.written, 0);
  assert.notEqual(r3.mark.fingerprint, "");
});

test("fetchConditional: one try, a non-2xx status throws, a 304 keeps the ETag that was sent", async () => {
  const { fetchConditional } = await import("@/lib/sync/http");
  requests.length = 0;
  await assert.rejects(fetchConditional("https://example.invalid/fails", { etag: 'W/"x"' }), /HTTP 503/);
  assert.equal(requests.length, 1, "no retry");
  assert.equal(requests[0].ifNoneMatch, 'W/"x"');

  const saved = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 304 })) as typeof fetch;
  try {
    assert.deepEqual(await fetchConditional("https://example.invalid/feed", { etag: 'W/"abc"' }), { notModified: true, etag: 'W/"abc"', text: "" });
  } finally {
    globalThis.fetch = saved;
  }
});
