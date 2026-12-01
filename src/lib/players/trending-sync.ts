// Sleeper-wide roster trends (job "sync-trending", hourly): the most added / dropped players across every Sleeper
// league in the last 24 hours, captured into KeyValue so /players/trends never waits on Sleeper.
// Docs: https://docs.sleeper.com/#trending-players (no API key).
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fetchJson } from "@/lib/sync/http";
import { parseTrending, readTrendingSnapshot, TRENDING_KEY, TRENDING_LIMIT, TRENDING_LOOKBACK_HOURS, type TrendingSnapshot } from "@/lib/players/research";

const URL = (kind: "add" | "drop") => `https://api.sleeper.app/v1/players/nfl/trending/${kind}?lookback_hours=${TRENDING_LOOKBACK_HOURS}&limit=${TRENDING_LIMIT}`;

/**
 * Fetch both lists and store them (both or neither: a failed request, or a response that isn't a list, throws and
 * keeps the previous snapshot).
 */
export async function syncTrending(): Promise<string> {
  const [add, drop] = await Promise.all([fetchJson<unknown>(URL("add")), fetchJson<unknown>(URL("drop"))]);
  if (!Array.isArray(add) || !Array.isArray(drop)) throw new Error("Sleeper trending: expected two lists, got an unexpected response; kept the stored snapshot");
  const snapshot: TrendingSnapshot = {
    capturedAt: new Date().toISOString(),
    lookbackHours: TRENDING_LOOKBACK_HOURS,
    limit: TRENDING_LIMIT,
    add: parseTrending(add),
    drop: parseTrending(drop),
  };
  const value = snapshot as unknown as Prisma.InputJsonValue;
  await db.keyValue.upsert({ where: { key: TRENDING_KEY }, create: { key: TRENDING_KEY, value }, update: { value } });
  return `trending: ${snapshot.add.length} adds, ${snapshot.drop.length} drops`;
}

const g = globalThis as unknown as { __cteTrendingKick?: number };
const KICK_EVERY_MS = 10 * 60_000;

/**
 * The stored snapshot. When there is none yet (a fresh deploy before the first hourly run) this starts one capture in
 * the background (through the job runner, so it is logged and never runs twice at once) and returns null; the page
 * shows "not captured yet" until it lands. At most one attempt per process every 10 minutes.
 */
export async function loadTrendingSnapshot(): Promise<TrendingSnapshot | null> {
  const row = await db.keyValue.findUnique({ where: { key: TRENDING_KEY } });
  const snap = row ? readTrendingSnapshot(row.value) : null;
  if (!snap && process.env.JOBS_ENABLED !== "false" && Date.now() - (g.__cteTrendingKick ?? 0) > KICK_EVERY_MS) {
    g.__cteTrendingKick = Date.now();
    void import("@/lib/jobs/registry").then((m) => m.runJob("sync-trending")).catch(() => {});
  }
  return snap;
}
