// The week stat write against a real Postgres (src/lib/sync/sleeper.ts: the INSERT … ON CONFLICT chunks, the delete,
// updatedAt in UTC, the week's fingerprint), which the stand-ins in live-stats.test.ts can't check. Skipped unless
// CTE_PG_TESTS=1. Run it on a copy of the database, never the app's own (it refuses one named cte_dynasty):
//   CTE_PG_TESTS=1 DATABASE_URL=<a copy> npx tsx --test tests/live-stats-pg.test.ts
// It writes stat lines for a scratch season (2999) of existing players and deletes them again; Sleeper is a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";

const dbName = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
  } catch {
    return "";
  }
})();
const skip = !process.env.CTE_PG_TESTS
  ? "set CTE_PG_TESTS=1, with DATABASE_URL pointing at a database copy, to run"
  : dbName === "cte_dynasty"
    ? "refusing to write the app database: point DATABASE_URL at a copy"
    : false;

const SEASON = 2999;
const WEEK = 1;
type FeedLine = { player_id: string; team: string; opponent: string; game_id: string; stats: Record<string, number> };

test("1,001 lines in three statements, a duplicate, reordered keys, changes, removals and UTC times on a real database", { skip }, async () => {
  const { db } = await import("@/lib/db");
  const { syncWeekStats, liveWeekStats, requestLiveWeekStats, weekStatsFingerprint } = await import("@/lib/sync/sleeper");
  let feed: FeedLine[] = [];
  let etag = 0;
  globalThis.fetch = (async () => new Response(JSON.stringify(feed), { status: 200, headers: { "content-type": "application/json", etag: `"v${++etag}"` } })) as typeof fetch;
  const read = async () => new Map((await db.playerWeekStat.findMany({ where: { season: SEASON, week: WEEK, seasonType: "REG" } })).map((r) => [r.playerId, r]));
  const expectFeed = async (lines: FeedLine[]) => {
    const want = new Map<string, FeedLine>();
    for (const l of lines) if (!want.has(l.player_id)) want.set(l.player_id, l);
    const rows = await read();
    assert.equal(rows.size, want.size);
    for (const [id, l] of want) {
      const r = rows.get(id);
      assert.ok(r, id);
      assert.deepEqual(r.stats, l.stats);
      assert.equal(r.team, l.team);
      assert.equal(r.opponent, l.opponent);
      assert.equal(r.gameId, l.game_id);
    }
    return rows;
  };
  try {
    await db.playerWeekStat.deleteMany({ where: { season: SEASON } });
    const ids = (await db.player.findMany({ select: { id: true }, orderBy: { id: "asc" }, take: 1002 })).map((p) => p.id);
    assert.equal(ids.length, 1002, "the database needs 1,002 players");
    const lines = ids.slice(0, 1001).map((id, i): FeedLine => ({ player_id: id, team: "AAA", opponent: i % 2 ? "BBB" : "CCC", game_id: `g${i % 16}`, stats: { rec: i % 9, rec_yd: i, rush_att: 1 } }));

    // 1,001 lines (500 + 500 + 1 rows a statement) and a player listed twice (his first line is kept)
    feed = [...lines, { ...lines[0], stats: { rec: 99 } }];
    const started = Date.now();
    await syncWeekStats(SEASON, WEEK, "REG", { batch: true });
    const first = await expectFeed(feed);
    for (const r of first.values()) assert.ok(r.updatedAt.getTime() >= started - 2_000 && r.updatedAt.getTime() <= Date.now() + 2_000, "updatedAt is the write's time, read back as UTC");

    // every stat map with its keys in another order: nothing to write (the live path's first tick)
    feed = lines.map((l) => ({ ...l, stats: Object.fromEntries(Object.entries(l.stats).reverse()) }));
    const fp = await weekStatsFingerprint(SEASON, WEEK);
    const same = await liveWeekStats(SEASON, WEEK, await requestLiveWeekStats(SEASON, WEEK, null), null);
    assert.equal(same.written + same.removed, 0);
    assert.equal(await weekStatsFingerprint(SEASON, WEEK), fp);

    // a line changed on each side of the 500-row boundary, two players dropped, one added: only those rows move
    await new Promise((resolve) => setTimeout(resolve, 5));
    feed = [...lines.filter((_, i) => i !== 10 && i !== 20), { player_id: ids[1001], team: "BBB", opponent: "AAA", game_id: "g3", stats: { pass_yd: 12 } }].map((l) =>
      l.player_id === ids[499] || l.player_id === ids[500] ? { ...l, opponent: "DDD", stats: { ...l.stats, rec_td: 1 } } : l,
    );
    await syncWeekStats(SEASON, WEEK, "REG", { batch: true });
    const after = await expectFeed(feed);
    assert.equal(after.size, 1000);
    for (const [id, r] of after) {
      const moved = id === ids[499] || id === ids[500] || id === ids[1001];
      if (moved) assert.ok(r.updatedAt.getTime() > first.get(ids[0])!.updatedAt.getTime(), `${id} rewritten`);
      else assert.equal(r.updatedAt.getTime(), first.get(id)!.updatedAt.getTime(), `${id} left alone`);
      if (first.has(id)) assert.equal(r.id, first.get(id)!.id, "a changed row keeps its id");
    }
    assert.notEqual(await weekStatsFingerprint(SEASON, WEEK), fp);
  } finally {
    await db.playerWeekStat.deleteMany({ where: { season: SEASON } });
    await db.$disconnect();
  }
});
