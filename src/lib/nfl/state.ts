// Current NFL season/week state (from Sleeper), cached in memory and in the KeyValue table for 30 minutes. Every page
// load and every live-scoring tick (every few seconds) asks for it, so a failing refresh must stay cheap: while a stored
// state exists, a refresh is one 8 s try, and when it fails the stale state is kept in memory and the next try waits
// 2 minutes (the week changes once a week, so a stale state is fine meanwhile). Only a cold start, with nothing stored,
// keeps the default retries; a forced refresh (sync jobs and scripts) does too.
import { db } from "@/lib/db";
import { fetchJson } from "@/lib/sync/http";

export interface NflState {
  season: number;
  week: number; // current scoring week (1-18 regular season)
  displayWeek: number;
  seasonType: "pre" | "regular" | "post" | "off";
  previousSeason: number;
  seasonStartDate: string | null;
  fetchedAt: string;
}

const KEY = "nfl_state";
const STATE_URL = "https://api.sleeper.app/v1/state/nfl";
const TTL_MS = 30 * 60_000;
/** After a failed refresh, keep using the stale state this long before trying again. */
export const NFL_STATE_RETRY_MS = 2 * 60_000;
/** A refresh while a stored state exists: one try with this timeout. */
const QUICK = { timeoutMs: 8_000, retries: 0 };

const g = globalThis as unknown as { __nflState?: NflState; __nflStateRetryAt?: number };

const ageMs = (s: NflState) => Date.now() - new Date(s.fetchedAt).getTime();

export async function getNflState(force = false): Promise<NflState> {
  const mem = g.__nflState;
  if (!force && mem && (ageMs(mem) < TTL_MS || Date.now() < (g.__nflStateRetryAt ?? 0))) return mem;
  const row = await db.keyValue.findUnique({ where: { key: KEY } }).catch(() => null);
  const stored = row ? (row.value as unknown as NflState) : null;
  if (!force && stored && ageMs(stored) < TTL_MS) {
    g.__nflState = stored;
    g.__nflStateRetryAt = undefined;
    return stored;
  }
  // the newest state on hand, used when the refresh fails
  const stale = stored && mem ? (ageMs(stored) <= ageMs(mem) ? stored : mem) : stored ?? mem ?? null;
  try {
    const s = await fetchJson<Record<string, unknown>>(STATE_URL, stale && !force ? QUICK : {});
    const state: NflState = {
      season: Number(s.season),
      week: Math.max(1, Number(s.week) || 1),
      displayWeek: Math.max(1, Number(s.display_week ?? s.week) || 1),
      seasonType: (String(s.season_type) as NflState["seasonType"]) || "regular",
      previousSeason: Number(s.previous_season),
      seasonStartDate: (s.season_start_date as string) ?? null,
      fetchedAt: new Date().toISOString(),
    };
    g.__nflState = state;
    g.__nflStateRetryAt = undefined;
    await db.keyValue
      .upsert({ where: { key: KEY }, create: { key: KEY, value: state as never }, update: { value: state as never } })
      .catch((e) => console.warn("[nfl-state] could not store the state:", (e as Error).message));
    return state;
  } catch (e) {
    if (stale) {
      g.__nflState = stale;
      g.__nflStateRetryAt = Date.now() + NFL_STATE_RETRY_MS;
      console.warn(`[nfl-state] refresh failed (${(e as Error).message}); using the state from ${stale.fetchedAt}, next try in 2 min`);
      return stale;
    }
    const now = new Date();
    const season = now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
    return { season, week: 1, displayWeek: 1, seasonType: "regular", previousSeason: season - 1, seasonStartDate: null, fetchedAt: now.toISOString() };
  }
}
