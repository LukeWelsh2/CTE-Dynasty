// Background job registry. Jobs run in-process (started from src/instrumentation.ts) using croner.
// Each job returns an optional status message. Run one manually with: npm run job -- <name>
import { Cron } from "croner";
import { db } from "@/lib/db";
import { getNflState } from "@/lib/nfl/state";
import { livePollSeconds } from "@/lib/live/cadence";
import { quietFailureStep, type QuietFailures, type QuietRun } from "@/lib/jobs/failure-log";

export interface JobDef {
  /** the job's id (npm run job -- <name>; JobRun rows): shown only behind an ⓘ */
  name: string;
  /** what the commissioner pages call it (Title Case) */
  title: string;
  /** croner pattern (6 fields = with seconds). Times are in America/New_York. */
  schedule: string;
  description: string;
  run: () => Promise<string | void>;
  /** don't record JobRun rows (very frequent jobs) */
  quiet?: boolean;
}

/** The live-scoring poll interval (LIVE_POLL_SECONDS, 5 by default, kept within 5-60; see live/cadence.ts) */
export const LIVE_SECONDS = livePollSeconds();

/** Re-sync these regular-season weeks' NFL games (never throws: a failure is reported in the job's message). */
async function resyncGames(season: number, weeks: number[]): Promise<string> {
  const { resyncWeekGames } = await import("@/lib/live/game-heal");
  const out: string[] = [];
  for (const w of weeks) out.push(await resyncWeekGames(season, w));
  return out.join(", ");
}

export const JOBS: JobDef[] = [
  {
    name: "sync-players",
    title: "Player Updates",
    schedule: "15 4 * * *",
    description: "Refresh every NFL player (team, injury, depth chart, bio) from Sleeper",
    run: async () => {
      const { syncPlayers } = await import("@/lib/sync/sleeper");
      return `players: ${await syncPlayers()}`;
    },
  },
  {
    name: "sync-games",
    title: "NFL Games",
    schedule: "7 * * * *",
    description: "Refresh this week's and next week's NFL games, kickoff times and game lines",
    run: async () => {
      const { syncWeekGames } = await import("@/lib/sync/espn-schedule");
      const s = await getNflState(true);
      const a = await syncWeekGames(s.season, s.week);
      const b = s.week < 18 ? await syncWeekGames(s.season, s.week + 1) : [];
      return `games: ${a.length + b.length}`;
    },
  },
  {
    name: "sync-projections",
    title: "Projections",
    schedule: "20 */6 * * *",
    description: "Refresh weekly projections for the current and next two weeks",
    run: async () => {
      const { syncWeekProjections } = await import("@/lib/sync/sleeper");
      const s = await getNflState();
      let n = 0;
      for (let w = s.week; w <= Math.min(18, s.week + 2); w++) n += await syncWeekProjections(s.season, w);
      return `projections: ${n}`;
    },
  },
  {
    name: "sync-stat-corrections",
    title: "Stat Corrections",
    schedule: "30 5 * * *",
    description: "Re-pull last week's and this week's stats (stat corrections)",
    run: async () => {
      const { syncWeekStats } = await import("@/lib/sync/sleeper");
      const s = await getNflState();
      const weeks = [s.week - 1, s.week].filter((w) => w >= 1);
      let n = 0;
      for (const w of weeks) n += (await syncWeekStats(s.season, w, "REG", { batch: true })).count;
      // the same weeks' games too: a game row left at "pre" / "in" by a server that was down through the game would
      // otherwise keep its week Upcoming / Live beside the fresh stats (game-heal; never fails the job)
      const games = s.seasonType === "regular" ? await resyncGames(s.season, weeks) : "games: not in season";
      const { refreshAllLeagues } = await import("@/lib/jobs/league-refresh");
      await refreshAllLeagues({ includePreviousWeek: true });
      return `stats rows: ${n} · ${games}`;
    },
  },
  {
    name: "sync-season-stats",
    title: "Season Stats",
    schedule: "10 6 * * 2",
    description: "Re-pull every week of this season's stats (late stat corrections, exact missed field goal distances)",
    run: async () => {
      // sync-stat-corrections only re-pulls the last two weeks; this weekly pass reaches the older ones, e.g. a site
      // whose early weeks were synced before missed field goals carried exact distances (fgmiss_at_<yards>). Past
      // weeks' results stay as they are: only the current week's games are re-synced and its matchups refreshed (so
      // the fresh stats never sit beside a game row still "pre" and a week still Upcoming).
      const { syncWeekStats } = await import("@/lib/sync/sleeper");
      const s = await getNflState();
      if (s.seasonType === "pre" || s.seasonType === "off") return "not in season";
      const through = s.seasonType === "regular" ? s.week : 18;
      let rows = 0;
      let lines = 0;
      let exact = 0;
      for (let w = 1; w <= through; w++) {
        const r = await syncWeekStats(s.season, w, "REG", { batch: true });
        rows += r.count;
        lines += r.missedFieldGoals.lines;
        exact += r.missedFieldGoals.exact;
      }
      const games = s.seasonType === "regular" ? await resyncGames(s.season, [s.week]) : "games: not in season";
      const { refreshAllLeagues } = await import("@/lib/jobs/league-refresh");
      const refreshed = await refreshAllLeagues();
      return `weeks 1-${through}: ${rows} stats rows; exact missed FG distances on ${exact}/${lines} kicker lines · ${games} · current week ${refreshed}`;
    },
  },
  {
    name: "sync-news",
    title: "Player News",
    schedule: "*/10 * * * *",
    description: "Player news + injury reports",
    run: async () => {
      const { syncNewsAndInjuries } = await import("@/lib/sync/news");
      const result = await syncNewsAndInjuries();
      // "news.new" on every league's topic (Research › News: "↑ n New Stories"). The event bus is in-process, so only
      // browsers connected to this server see it: a run from the dev server's schedule or Commissioner › System
      // shows the pill, a CLI run (npm run job -- sync-news) never does.
      const { publishNewsArrivals } = await import("@/lib/players/news-live");
      await publishNewsArrivals(result).catch((e) => console.error("[sync-news] news.new", e));
      return JSON.stringify(result);
    },
  },
  {
    name: "sync-trending",
    title: "Trending Players",
    schedule: "25 * * * *",
    description: "Sleeper-wide most added / dropped players (last 24h) for the roster trends page",
    run: async () => {
      const { syncTrending } = await import("@/lib/players/trending-sync");
      return syncTrending();
    },
  },
  {
    name: "live-scoring",
    title: "Live Scoring",
    schedule: `*/${LIVE_SECONDS} * * * * *`,
    description: "Live scoring poller: pulls in-game stats, updates matchups instantly, sends touchdown alerts",
    quiet: true,
    run: async () => {
      const { runLiveTick } = await import("@/lib/live/poller");
      return runLiveTick();
    },
  },
  {
    name: "refresh-matchups",
    title: "Matchup Projections",
    schedule: "*/15 * * * *",
    description: "Recompute projections and win probabilities for every league's current week",
    run: async () => {
      const { refreshAllLeagues } = await import("@/lib/jobs/league-refresh");
      return refreshAllLeagues();
    },
  },
  {
    name: "playoff-odds",
    title: "Playoff Odds",
    schedule: "0 6 * * *",
    description: "Daily Monte Carlo playoff / championship odds and bracket update",
    run: async () => {
      const { computeAllPlayoffOdds } = await import("@/lib/sim/playoff-odds");
      return computeAllPlayoffOdds();
    },
  },
  {
    name: "process-waivers",
    title: "Waivers",
    schedule: "1 * * * *",
    description: "Process waiver claims when a league's waiver run is due",
    run: async () => {
      const { processDueWaivers } = await import("@/lib/waivers/process");
      return processDueWaivers();
    },
  },
  {
    name: "trade-review",
    title: "Trade Review",
    schedule: "*/5 * * * *",
    description: "Complete trades whose review period ended, expire stale offers",
    run: async () => {
      const { processTradeReviews } = await import("@/lib/trades/jobs");
      return processTradeReviews();
    },
  },
  {
    name: "draft-clock",
    title: "Draft Clock",
    schedule: "*/2 * * * * *",
    description: "Live draft timers: close auction lots, autopick expired rookie draft picks",
    quiet: true,
    run: async () => {
      const { tickDrafts } = await import("@/lib/draft/clock");
      return tickDrafts();
    },
  },
  {
    name: "rookie-rankings",
    title: "Rookie Rankings",
    schedule: "45 6 * * *",
    description: "Recompute rookie rankings and snapshot movement (offseason)",
    run: async () => {
      const { refreshAllRookieRankings } = await import("@/lib/rookies/rankings");
      return refreshAllRookieRankings();
    },
  },
  {
    name: "keeper-deadlines",
    title: "Keeper Deadlines",
    schedule: "5 * * * *",
    description: "Keeper window reminders and deadline lock",
    run: async () => {
      const { processKeeperDeadlines } = await import("@/lib/keepers/jobs");
      return processKeeperDeadlines();
    },
  },
  {
    name: "lineup-warnings",
    title: "Lineup Warnings",
    schedule: "0 * * * *",
    description: "Warn managers starting injured / bye-week players before kickoff",
    run: async () => {
      const { sendLineupWarnings } = await import("@/lib/insights/jobs");
      return sendLineupWarnings();
    },
  },
  {
    name: "weekly-recap",
    title: "Weekly Recap",
    schedule: "10 * * * *",
    description: "Generate + email the weekly recap when the league's recap day/hour arrives",
    run: async () => {
      const { runWeeklyRecaps } = await import("@/lib/recap/jobs");
      return runWeeklyRecaps();
    },
  },
  {
    name: "cleanup",
    title: "Clean-Up",
    schedule: "40 3 * * *",
    description: "Delete expired sessions, old job logs, uploaded images nothing uses any more",
    run: async () => {
      const a = await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      const b = await db.jobRun.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - 14 * 864e5) } } });
      const { cleanupOrphanUploads } = await import("@/lib/profiles/uploads-cleanup");
      const c = await cleanupOrphanUploads();
      return `sessions: ${a.count}, jobRuns: ${b.count}, uploads: ${c}`;
    },
  },
  {
    name: "proposal-deadlines",
    title: "Rule Vote Deadlines",
    schedule: "7 * * * *",
    description: "Announce rule-suggestion votes whose deadline passed and remind the commissioner to decide",
    run: async () => {
      const { processProposalDeadlines } = await import("@/lib/proposals/jobs");
      return processProposalDeadlines();
    },
  },
];

/** A job's display name ("Player Updates") from its id ("sync-players"); an unknown id is returned as written. */
export function jobTitle(name: string): string {
  return JOBS.find((j) => j.name === name)?.title ?? name;
}

/** A job's usual gap between runs (ms), read from its cron: the gap between its next two firings after `from`, so a
 *  weekly job reads 7 days and an hourly one 1 hour. null when the pattern can't be read. */
export function jobIntervalMs(schedule: string, from: Date = new Date()): number | null {
  try {
    const runs = new Cron(schedule, { timezone: "America/New_York", paused: true }).nextRuns(2, from);
    return runs.length === 2 ? runs[1].getTime() - runs[0].getTime() : null;
  } catch {
    return null;
  }
}

/**
 * Has the job missed its schedule? True when a job that records its runs has not started within about two of its
 * intervals (plus 10 minutes for the scheduler's start-up), or has no recorded run at all. Quiet jobs record nothing,
 * so they never count as overdue. Only meaningful while the scheduler is on.
 */
export function jobOverdue(job: Pick<JobDef, "schedule" | "quiet">, lastStartedAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (job.quiet) return false;
  const gap = jobIntervalMs(job.schedule, now);
  if (!gap) return false;
  if (!lastStartedAt) return true;
  return now.getTime() - lastStartedAt.getTime() > 2 * gap + 10 * 60_000;
}

const running = new Set<string>();

// Quiet jobs' failures since their last success, shared by every copy of this module in the process (the scheduler
// and Commissioner › System may load separate copies), so an outage logs one stack trace and then a line a minute.
const quietFailures: Map<string, QuietFailures> = ((globalThis as unknown as { __cteQuietFailures?: Map<string, QuietFailures> }).__cteQuietFailures ??= new Map());

function logQuietRun(name: string, run: QuietRun): void {
  const step = quietFailureStep(name, quietFailures.get(name) ?? null, Date.now(), run);
  if (step.state) quietFailures.set(name, step.state);
  else quietFailures.delete(name);
  if (step.line) (run.ok ? console.log : console.error)(step.line);
}

export async function runJob(name: string): Promise<string> {
  const job = JOBS.find((j) => j.name === name);
  if (!job) throw new Error(`Unknown job ${name}`);
  if (running.has(name)) return "skipped (already running)";
  running.add(name);
  const rec = job.quiet ? null : await db.jobRun.create({ data: { name } }).catch(() => null);
  try {
    const msg = (await job.run()) ?? "ok";
    if (rec) await db.jobRun.update({ where: { id: rec.id }, data: { status: "OK", message: String(msg).slice(0, 2000), finishedAt: new Date() } });
    if (job.quiet) logQuietRun(name, { ok: true });
    return String(msg);
  } catch (e) {
    const message = (e as Error).stack ?? String(e);
    if (rec) await db.jobRun.update({ where: { id: rec.id }, data: { status: "ERROR", message: message.slice(0, 2000), finishedAt: new Date() } }).catch(() => {});
    else if (job.quiet) logQuietRun(name, { ok: false, error: e });
    else console.error(`[job ${name}]`, message);
    return `error: ${(e as Error).message}`;
  } finally {
    running.delete(name);
  }
}
