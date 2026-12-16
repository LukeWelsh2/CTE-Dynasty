// The week stat lines the syncs write (src/lib/sync/sleeper.ts) and the live tick's conditional stats request
// (src/lib/sync/http.ts fetchConditional): only new, changed and removed lines are written (planWeekStatWrite), and a
// feed the last completed tick applied is neither parsed nor compared again while the stored week is untouched.
// Runs against stand-ins for the database and for Sleeper (no database, no network); made-up players and teams.
import { test } from "node:test";
import assert from "node:assert/strict";

type Row = { playerId: string; team: string | null; opponent: string | null; gameId: string | null; stats: unknown; updatedAt: Date };

/** the stored week as the database stand-in holds it */
let table: Row[] = [];
const calls: string[] = [];
const upserted: unknown[][] = [];
const KNOWN = ["p1", "p2", "p3", "p4", "p5"];

// the database stand-in: @/lib/db reuses globalThis.__prisma, so it must be set before sleeper.ts is imported
(globalThis as unknown as { __prisma?: unknown }).__prisma = {
  player: {
    findMany: async () => {
      calls.push("player.findMany");
      return KNOWN.map((id) => ({ id }));
    },
  },
  playerWeekStat: {
    findMany: async () => {
      calls.push("stats.findMany");
      return table.map(({ playerId, team, opponent, gameId, stats }) => ({ playerId, team, opponent, gameId, stats }));
    },
    aggregate: async () => {
      calls.push("stats.aggregate");
      const max = table.reduce<Date | null>((m, r) => (!m || r.updatedAt > m ? r.updatedAt : m), null);
      return { _count: { _all: table.length }, _max: { updatedAt: max } };
    },
    deleteMany: (args: { where: { playerId: { in: string[] } } }) => {
      calls.push("stats.deleteMany");
      table = table.filter((r) => !args.where.playerId.in.includes(r.playerId));
      return Promise.resolve({ count: args.where.playerId.in.length });
    },
  },
  // INSERT … ON CONFLICT DO UPDATE: the rows arrive as bound values, ten per row
  $executeRaw: (_strings: TemplateStringsArray, ...parts: { values?: unknown[] }[]) => {
    calls.push("stats.upsert");
    const values = parts.flatMap((p) => p.values ?? []);
    for (let i = 0; i < values.length; i += 10) {
      const [, playerId, , , , team, opponent, gameId, stats, updatedAt] = values.slice(i, i + 10) as [string, string, number, number, string, string | null, string | null, string | null, string, string];
      upserted.push(values.slice(i, i + 10));
      table = table.filter((r) => r.playerId !== playerId);
      table.push({ playerId, team, opponent, gameId, stats: JSON.parse(stats), updatedAt: new Date(updatedAt) });
    }
    return Promise.resolve(values.length / 10);
  },
  $transaction: async (ops: Promise<unknown>[]) => {
    calls.push("transaction");
    return Promise.all(ops);
  },
};

// Sleeper stand-in: answers like the real feed (a weak ETag of the body; 304 to a matching If-None-Match)
let feed: unknown[] = [];
let sendEtag = true;
let ignoreIfNoneMatch = false;
const requests: { url: string; ifNoneMatch: string | null }[] = [];
const etagOf = (body: string) => `W/"${body.length}-${[...body].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16)}"`;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const ifNoneMatch = new Headers(init?.headers).get("if-none-match");
  requests.push({ url, ifNoneMatch });
  if (url === "https://example.invalid/fails") return new Response("busy", { status: 503 });
  const body = JSON.stringify(feed);
  const etag = etagOf(body);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sendEtag) headers.etag = etag;
  if (sendEtag && !ignoreIfNoneMatch && ifNoneMatch === etag) return new Response(null, { status: 304, headers: { etag } });
  return new Response(body, { status: 200, headers });
}) as typeof fetch;

const line = (playerId: string, stats: Record<string, number>, team = "AAA", opponent = "BBB", gameId = "g1") => ({ player_id: playerId, week: 14, season: "2030", team, opponent, game_id: gameId, stats });
const stored = (playerId: string, stats: Record<string, number>, over: Partial<Row> = {}): Row => ({ playerId, team: "AAA", opponent: "BBB", gameId: "g1", stats, updatedAt: new Date("2030-12-08T18:00:00Z"), ...over });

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
  const r2 = await liveWeekStats(2030, 14, await requestLiveWeekStats(2030, 14, r1.mark), r1.mark);
  assert.equal(r2.changed, true);
  assert.equal(r2.written, 1);
  assert.equal(r2.removed, 1);
  assert.deepEqual(
    table.map((r) => r.playerId).sort(),
    ["p1", "p4"],
  );
  assert.equal(calls.filter((c) => c === "transaction").length, 1, "one transaction for the delete and the upsert");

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
