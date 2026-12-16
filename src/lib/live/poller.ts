// Live scoring tick (job "live-scoring", every LIVE_POLL_SECONDS: 5 by default, see cadence.ts).
// Idle path: one cheap query — are any of this NFL week's games in progress, about to kick off, or
// just finished? If not (and SIMULATED_LIVE isn't on) return "idle" without any external calls.
// Live path: the ESPN scoreboard and the Sleeper week stats are requested at the same time (the stats
// with If-None-Match, so an unchanged feed answers 304 without a body) → the game rows and the stat
// lines that changed are written → shared pipeline (events, matchups, live events, win-probability
// history, touchdown alerts). A quiet tick (no stat and no game change) skips the pipeline, except for
// a heartbeat that keeps the matchup rows at most a minute old. After the games, while only final games
// keep the poller awake, a full tick runs every 30 seconds and the ticks between return at once.
import { db } from "@/lib/db";
import { getNflState } from "@/lib/nfl/state";
import { leagueWeekFor } from "@/lib/league-week";
import { resolveSettings } from "@/lib/settings/schema";
import { syncWeekGames } from "@/lib/sync/espn-schedule";
import { liveWeekStats, requestLiveWeekStats, weekStatsUrl, type LiveStatsMark } from "@/lib/sync/sleeper";
import { processWeekUpdate } from "@/lib/live/pipeline";
import { AFTER_GAMES_TICK_MS, afterGamesTickDue, heartbeatGapMs, livePollSeconds, pipelineDue } from "@/lib/live/cadence";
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

interface LiveMemory {
  lastSimCheck: number;
  /** the games as the last completed tick saw them (state, clock, score, ball) */
  gamesKey: string;
  /** what the last completed tick left for the week-stats feed it read (ETag + the week's fingerprint), by feed URL */
  stats: Map<string, LiveStatsMark>;
  /** when the last full tick (both feeds) started: the after-games cadence */
  lastFullTickMs: number;
  /** when the last tick whose pipeline ran to the end started; null = none yet in this process */
  lastPipelineMs: number | null;
  /** the previous tick failed: the next one runs the pipeline whatever changed */
  failed: boolean;
}

// on globalThis so a dev hot reload keeps it (a shape from older code gets the missing fields)
const g = globalThis as unknown as { __cteLive?: Partial<LiveMemory> };
const held = (g.__cteLive ??= {});
held.lastSimCheck ??= 0;
held.gamesKey ??= "";
held.stats ??= new Map();
held.lastFullTickMs ??= 0;
held.lastPipelineMs ??= null;
held.failed ??= false;
const mem = held as LiveMemory;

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

  // After the games: only a game that ended within RECENT_FINAL_MS keeps the poller awake (late stat
  // changes), so a full tick runs every AFTER_GAMES_TICK_MS and the ticks between fetch nothing.
  if (awake.every((x) => x.state === "post") && !afterGamesTickDue(mem.lastFullTickMs, now.getTime())) {
    return `live week ${week}: games final, checking every ${AFTER_GAMES_TICK_MS / 1000}s`;
  }
  mem.lastFullTickMs = now.getTime();

  try {
    const message = await liveTick(season, week, nfl, now);
    mem.failed = false;
    return message;
  } catch (e) {
    mem.failed = true;
    throw e;
  }
}

/** One full tick: both feeds, the changed rows, then the pipeline unless the tick is quiet. */
async function liveTick(season: number, week: number, nfl: Awaited<ReturnType<typeof getNflState>>, now: Date): Promise<string> {
  // (a) game clocks / scores / possession (the changed rows are written as soon as ESPN answers) and (b) the
  // week's stat feed, requested at the same time; a failure of either fails the tick once both have settled
  const url = weekStatsUrl(season, week);
  const mark = mem.stats.get(url) ?? null;
  const [gamesRes, feedRes] = await Promise.allSettled([syncWeekGames(season, week, "REG", { live: true }), requestLiveWeekStats(season, week, mark)]);
  if (gamesRes.status === "rejected") throw gamesRes.reason;
  if (feedRes.status === "rejected") throw feedRes.reason;
  const games = gamesRes.value;
  const gamesKey = JSON.stringify(games.map((x) => [x.id, x.state, x.clock, x.homeScore, x.awayScore, x.possession, x.redZone]));
  const gamesChanged = gamesKey !== mem.gamesKey;

  // (c) stat lines (previous = what the DB had, next = provider now), after the game rows: exact missed
  // field goal distances look at the games' states
  const stats = await liveWeekStats(season, week, feedRes.value, mark);
  const inProgress = games.filter((x) => x.state === "in").length;
  // only what this tick has fully handled is remembered (see liveWeekStats)
  const remember = () => {
    mem.gamesKey = gamesKey;
    mem.stats.clear();
    mem.stats.set(url, stats.mark);
  };

  const due = { statsChanged: stats.changed, gamesChanged, previousFailed: mem.failed, lastRunMs: mem.lastPipelineMs, nowMs: now.getTime() };
  if (!pipelineDue(due, heartbeatGapMs(livePollSeconds()))) {
    remember();
    return `live week ${week}: ${inProgress} in progress, no changes${stats.skipped ? " (stats feed unchanged)" : ""}`;
  }

  // (d-f) leagues currently playing this NFL week
  const leagues = (await db.league.findMany({ where: { season } }))
    .map((l) => ({ league: l, settings: resolveSettings(l.settings) }))
    .filter((x) => leagueWeekFor(x.league, x.settings, nfl) === week)
    .map((x) => ({ id: x.league.id, settings: x.settings }));

  // First sync of the week arriving mid-game (poller was down at kickoff): record the plays, but don't
  // fire a burst of stale touchdown alerts.
  const { previous, next } = stats;
  const catchUp = previous.size === 0 && [...next.values()].some((st) => (st.pass_td ?? 0) + (st.rush_td ?? 0) + (st.rec_td ?? 0) > 0);
  const res = await processWeekUpdate({ season, week, previous, next, leagues, games, gamesChanged, sendAlerts: !catchUp });
  remember();
  mem.lastPipelineMs = now.getTime();
  return `live week ${week}: ${inProgress} in progress, ${res.changedPlayers} players changed, ${res.events} plays, ${res.matchupsChanged} matchups, ${res.alerts} alerts${catchUp ? " (catch-up sync, alerts suppressed)" : ""}`;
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
