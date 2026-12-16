// Live scoring tick (job "live-scoring", every LIVE_POLL_SECONDS: 5 by default, see cadence.ts).
// Idle path: one cheap query — are any of this NFL week's games in progress, about to kick off, or
// just finished? If not (and SIMULATED_LIVE isn't on) return "idle" without any external calls.
// Live path (fullLiveTick in tick.ts, with this file's feeds, database reads and pipeline): the ESPN scoreboard and
// the Sleeper week stats are requested at the same time (the stats with If-None-Match, so an unchanged feed answers
// 304 without a body, and in full at least once a minute) → the game rows and the stat lines that changed are written
// → shared pipeline (events, matchups, live events, win-probability history, touchdown alerts). A quiet tick (no stat
// and no game change) skips the pipeline, except for a heartbeat that keeps the matchup rows at most a minute old.
// After the games, while only final games keep the poller awake, a full tick runs every 30 seconds and the ticks
// between return at once. After a failed tick the feeds get longer time budgets for 5 minutes.
import { db } from "@/lib/db";
import { getNflState, type NflState } from "@/lib/nfl/state";
import { leagueWeekFor } from "@/lib/league-week";
import { resolveSettings } from "@/lib/settings/schema";
import { syncWeekGames } from "@/lib/sync/espn-schedule";
import { liveWeekStats, requestLiveWeekStats, weekStatsUrl } from "@/lib/sync/sleeper";
import { processWeekUpdate, type PipelineLeague } from "@/lib/live/pipeline";
import { fullLiveTick, liveMemory, type LiveMemory, type LiveTickDeps } from "@/lib/live/tick";
import { ensureSimLoop, getSimState, maintainSimulation, simAvailability, simLoopRunning, startSimulation } from "@/lib/live/simulate";

/** Poll this long before kickoff (clock / inactive updates) */
const PRE_KICKOFF_MS = 5 * 60_000;
/** Games that kicked off within this window and are final keep being polled for late stat changes */
const RECENT_FINAL_MS = 4 * 60 * 60_000;
/**
 * A game still "pre" this long after its scheduled kickoff is postponed / suspended (the hourly
 * sync-games job keeps states fresh), so it stops waking the poller.
 */
const STALE_PRE_MS = 6 * 60 * 60_000;
/** How often the idle path also checks on a stored simulation (resume after restarts) */
const SIM_CHECK_MS = 60_000;

// on globalThis so a dev hot reload keeps it (a shape from older code gets the missing fields)
const g = globalThis as unknown as { __cteLive?: Partial<LiveMemory> };
const mem = liveMemory((g.__cteLive ??= {}));

export async function runLiveTick(): Promise<string> {
  const nfl = await getNflState();
  const now = new Date();
  const simulatedEnv = process.env.SIMULATED_LIVE === "true";
  const { season, week } = nfl;

  const awake =
    nfl.seasonType === "regular"
      ? await db.nflGame.findMany({
          where: {
            season,
            week,
            seasonType: "REG",
            OR: [
              { state: "in" },
              { state: "pre", startTime: { lte: new Date(now.getTime() + PRE_KICKOFF_MS), gte: new Date(now.getTime() - STALE_PRE_MS) } },
              { state: "post", startTime: { gte: new Date(now.getTime() - RECENT_FINAL_MS) } },
            ],
          },
          select: { state: true },
        })
      : [];

  if (!awake.length) {
    if (simulatedEnv) return runSimulatedEnv(season, week);
    if (now.getTime() - mem.lastSimCheck > SIM_CHECK_MS) {
      mem.lastSimCheck = now.getTime();
      const sim = await maintainSimulation(now);
      if (sim) return `simulating week ${sim.week} (${sim.status} ${sim.step}/${sim.totalSteps})`;
    }
    return "idle";
  }

  // A commissioner simulation of this week owns its game rows and stat lines (it only runs while no
  // real game of the week has started): real ESPN / Sleeper syncs would wipe it, so leave it alone.
  const simState = await getSimState();
  if (simState && simState.season === season && simState.week === week) {
    const sim = await maintainSimulation(now);
    if (sim) return `simulating week ${sim.week} (${sim.status} ${sim.step}/${sim.totalSteps})`;
  }

  // a full tick (after the games, only every AFTER_GAMES_TICK_MS: a final game keeps the poller awake for late stat
  // changes until RECENT_FINAL_MS after its kickoff)
  return fullLiveTick(liveTickDeps(nfl), mem, { season, week, awake, now });
}

/** The live tick's I/O: ESPN scoreboard, Sleeper week stats, the leagues playing the week, the shared pipeline. */
function liveTickDeps(nfl: NflState): LiveTickDeps {
  return {
    syncGames: (season, week, budget) => syncWeekGames(season, week, "REG", { live: true, timeoutMs: budget.timeoutMs, retries: budget.retries }),
    statsUrl: (season, week) => weekStatsUrl(season, week),
    requestStats: requestLiveWeekStats,
    applyStats: liveWeekStats,
    leagues: (season, week) => leaguesPlaying(season, week, nfl),
    pipeline: processWeekUpdate,
  };
}

/** The leagues currently playing this NFL week. */
async function leaguesPlaying(season: number, week: number, nfl: NflState): Promise<PipelineLeague[]> {
  return (await db.league.findMany({ where: { season } }))
    .map((l) => ({ league: l, settings: resolveSettings(l.settings) }))
    .filter((x) => leagueWeekFor(x.league, x.settings, nfl) === week)
    .map((x) => ({ id: x.league.id, settings: x.settings }));
}

/** SIMULATED_LIVE=true: keep a simulation of the current week running whenever its real games haven't started. */
async function runSimulatedEnv(season: number, week: number): Promise<string> {
  const sim = await maintainSimulation();
  if (sim) {
    if (sim.status === "running" && !simLoopRunning()) ensureSimLoop(sim.intervalMs);
    return `simulating week ${sim.week} (${sim.status} ${sim.step}/${sim.totalSteps})`;
  }
  const avail = await simAvailability(season, week);
  if (!avail.ok) return `idle (simulation unavailable: ${avail.reason})`;
  const res = await startSimulation({ season, week, speed: "normal", alerts: true, startedById: null, leagueId: null, driver: "env" });
  return res.ok ? `simulation started for week ${week}` : `idle (${res.error})`;
}
