// Self-healing NFL game rows (server; no "server-only" so the jobs can use it from a CLI run too).
//
// A page that shows the current week (scoreboard, matchup) calls healStaleWeekGames before it refreshes the stored
// matchup rows: when a game row looks stale (game-freshness isStaleGameRow: "pre" after kickoff, "in" with a frozen
// clock) the week is re-synced from ESPN, throttled per season + week per process and bounded by a short timeout, so a
// slow or failing ESPN never hangs or breaks the page (errors are logged, never thrown). The jobs that pull stats use
// resyncWeekGames to re-sync a week outright. Both leave a week alone while a commissioner simulation owns its rows.
import { db } from "@/lib/db";
import { syncWeekGames } from "@/lib/sync/espn-schedule";
import { getSimState } from "@/lib/live/simulate";
import { gameRowsChanged, healDue, HEAL_TIMEOUT_MS, staleGameRows } from "@/lib/live/game-freshness";

interface HealMemory {
  /** season:week → last re-sync attempt from a page load (ms) */
  attempts: Map<string, number>;
  /** season:week → a re-sync still running */
  inflight: Map<string, Promise<boolean>>;
  /** season:week → last re-sync that changed a game row (ms) */
  healedAt: Map<string, number>;
}

const g = globalThis as unknown as { __cteGameHeal?: HealMemory };
const mem = (g.__cteGameHeal ??= { attempts: new Map(), inflight: new Map(), healedAt: new Map() });

const weekKey = (season: number, week: number) => `${season}:${week}`;

/** When this process last re-synced the week's games with a change (ms since epoch, 0 = never). */
export function weekGamesHealedAt(season: number, week: number): number {
  return mem.healedAt.get(weekKey(season, week)) ?? 0;
}

const GAME_SELECT = { id: true, state: true, homeScore: true, awayScore: true, period: true, clock: true, startTime: true } as const;

/**
 * Re-sync one regular-season week's games from ESPN. Skipped ("simulated") while a commissioner simulation of that week
 * owns its game rows. Resolves whether any game's state, score, clock or kickoff changed; rejects when ESPN fails.
 */
async function resync(season: number, week: number): Promise<{ changed: boolean; skipped: boolean; games: number }> {
  const sim = await getSimState();
  if (sim && sim.season === season && sim.week === week) return { changed: false, skipped: true, games: 0 };
  const before = await db.nflGame.findMany({ where: { season, week, seasonType: "REG" }, select: GAME_SELECT });
  const after = await syncWeekGames(season, week);
  const changed = gameRowsChanged(before, after);
  if (changed) mem.healedAt.set(weekKey(season, week), Date.now());
  return { changed, skipped: false, games: after.length };
}

function withTimeout<T>(p: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), timeoutMs);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Page-load self-heal for one week's games: when a stored game row is stale, re-sync the week from ESPN (at most once
 * per HEAL_THROTTLE_MS per process, one at a time) and wait up to `timeoutMs` for it. Resolves true when game rows
 * changed in time (the caller then refreshes the week's matchups). A re-sync that outlasts the timeout keeps running
 * in the background; weekGamesHealedAt tells the next page load that the stored matchups predate it. Never throws.
 */
export async function healStaleWeekGames(season: number, week: number, opts: { now?: Date; timeoutMs?: number } = {}): Promise<boolean> {
  const now = opts.now ?? new Date();
  const key = weekKey(season, week);
  try {
    if (mem.inflight.has(key) || !healDue(mem.attempts.get(key) ?? 0, now.getTime())) return false;
    // the week is claimed before the first await (the stale check), so page loads arriving meanwhile skip instead of
    // each starting its own re-sync; the claim is released by its own job only
    const job: Promise<boolean> = (async () => {
      const rows = await db.nflGame.findMany({ where: { season, week, seasonType: "REG" }, select: { state: true, startTime: true, updatedAt: true } });
      if (!staleGameRows(rows, now).length) return false;
      mem.attempts.set(key, now.getTime());
      return (await resync(season, week)).changed;
    })()
      .catch((e) => {
        console.error(`[live] stale game check / re-sync of ${season} week ${week} games failed: ${(e as Error)?.message ?? e}`);
        return false;
      })
      .finally(() => {
        if (mem.inflight.get(key) === job) mem.inflight.delete(key);
      });
    mem.inflight.set(key, job);
    return await withTimeout(job, opts.timeoutMs ?? HEAL_TIMEOUT_MS, false);
  } catch (e) {
    console.error(`[live] stale game check for ${season} week ${week} failed: ${(e as Error)?.message ?? e}`);
    return false;
  }
}

/**
 * Jobs: re-sync one week's games outright (after a stats pull, so a game row left behind by a server that was down
 * through the game catches up with the stats). Never throws; returns a short status for the job's message.
 */
export async function resyncWeekGames(season: number, week: number): Promise<string> {
  try {
    const r = await resync(season, week);
    if (r.skipped) return `week ${week} games: skipped (simulation running)`;
    return `week ${week} games: ${r.games}${r.changed ? " (updated)" : ""}`;
  } catch (e) {
    console.error(`[jobs] re-sync of ${season} week ${week} games failed: ${(e as Error)?.message ?? e}`);
    return `week ${week} games: error (${(e as Error)?.message ?? e})`;
  }
}
