// A commissioner's score adjustment (src/lib/commissioner/schedule-actions.ts, via rescoreAdjustedWeek in
// src/lib/commissioner/rescore.ts): the week's matchups are recomputed, then open pages are told to refetch that week
// (scores.refresh), since the live pipeline can't see the change. Runs against the in-process bus; no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { LiveEvent } from "@/lib/realtime/bus";

// rescore.ts reaches @/lib/db through @/lib/scoreboard; the recompute is a stand-in here, so the database is never used
(globalThis as unknown as { __prisma?: unknown }).__prisma = {};

const settings = {} as LeagueSettings;

test("the adjusted week is recomputed, then every open page of the league hears scores.refresh for it", async () => {
  const { rescoreAdjustedWeek } = await import("@/lib/commissioner/rescore");
  const { subscribe, topics } = await import("@/lib/realtime/bus");
  const order: string[] = [];
  const heard: LiveEvent[] = [];
  const off = subscribe([topics.league("league-a")], (e) => {
    order.push("published");
    heard.push(e);
  });
  const other: LiveEvent[] = [];
  const offOther = subscribe([topics.league("league-b")], (e) => other.push(e));
  try {
    await rescoreAdjustedWeek("league-a", 2030, 14, settings, async (leagueId, season, week, s) => {
      assert.equal(s, settings);
      order.push(`recompute ${leagueId} ${season} week ${week}`);
    });
  } finally {
    off();
    offOther();
  }
  assert.deepEqual(order, ["recompute league-a 2030 week 14", "published"]);
  assert.equal(heard[0].type, "scores.refresh");
  assert.deepEqual(heard[0].data, { week: 14 });
  assert.equal(other.length, 0);
});

test("a recompute that fails publishes nothing (the action reports the error)", async () => {
  const { rescoreAdjustedWeek } = await import("@/lib/commissioner/rescore");
  const { subscribe, topics } = await import("@/lib/realtime/bus");
  const heard: LiveEvent[] = [];
  const off = subscribe([topics.league("league-a")], (e) => heard.push(e));
  try {
    await assert.rejects(
      rescoreAdjustedWeek("league-a", 2030, 14, settings, async () => {
        throw new Error("db down");
      }),
      /db down/,
    );
  } finally {
    off();
  }
  assert.equal(heard.length, 0);
});

test("adding and removing an adjustment both recompute through it, and both still write their audit rows", () => {
  const src = readFileSync(new URL("../src/lib/commissioner/schedule-actions.ts", import.meta.url), "utf8");
  const body = (name: string) => {
    const start = src.indexOf(`export async function ${name}(`);
    assert.ok(start >= 0, name);
    const end = src.indexOf("\nexport async function ", start + 1);
    return src.slice(start, end < 0 ? undefined : end);
  };
  const add = body("addScoreAdjustment");
  assert.match(add, /await rescoreAdjustedWeek\(ctx\.league\.id, ctx\.season, input\.week, ctx\.settings\);/);
  assert.match(add, /audit\(tx, ctx, "score\.adjust",/);
  assert.doesNotMatch(add, /refreshWeekMatchups\(/);
  const del = body("deleteScoreAdjustment");
  assert.match(del, /await rescoreAdjustedWeek\(ctx\.league\.id, adj\.season, adj\.week, ctx\.settings\);/);
  assert.match(del, /audit\(tx, ctx, "score\.adjust_delete",/);
  assert.doesNotMatch(del, /refreshWeekMatchups\(/);
});
