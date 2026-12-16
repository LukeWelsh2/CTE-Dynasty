// Sleeper public API sync: every NFL player, weekly stats and weekly projections.
// Docs: https://docs.sleeper.com  (no API key required)
import { randomBytes } from "node:crypto";
import { Prisma, SeasonType } from "@prisma/client";
import { db } from "@/lib/db";
import { fetchConditional, fetchJson, type ConditionalResponse } from "@/lib/sync/http";
import { searchName } from "@/lib/utils";
import { normalizeInjuryStatus } from "@/lib/players/logic";
import { enrichMissedFieldGoals, MISS_AT_PREFIX, totalMissedFieldGoals } from "@/lib/sync/espn-kicks";
import { fullCompareDue, LIVE_FETCH_BUDGETS } from "@/lib/live/cadence";
import { withKeyLock, type LockTails } from "@/lib/keyed-lock";

const FANTASY_POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB", "DE", "DT", "CB", "S", "SS", "FS", "OLB", "ILB", "NT", "FB"]);

type SleeperPlayer = {
  player_id: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  position?: string | null;
  fantasy_positions?: string[] | null;
  team?: string | null;
  number?: number | null;
  age?: number | null;
  birth_date?: string | null;
  height?: string | null;
  weight?: string | null;
  college?: string | null;
  years_exp?: number | null;
  status?: string | null;
  active?: boolean;
  injury_status?: string | null;
  injury_body_part?: string | null;
  injury_notes?: string | null;
  injury_start_date?: string | null;
  practice_participation?: string | null;
  practice_description?: string | null;
  depth_chart_position?: string | null;
  depth_chart_order?: number | null;
  search_rank?: number | null;
  news_updated?: number | null;
  espn_id?: number | string | null;
  gsis_id?: string | null;
  yahoo_id?: number | string | null;
  metadata?: Record<string, unknown> | null;
};

function toDate(v: string | number | null | undefined): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Import / refresh every NFL player. Returns number of players upserted. */
export async function syncPlayers(): Promise<number> {
  const data = await fetchJson<Record<string, SleeperPlayer>>("https://api.sleeper.app/v1/players/nfl", { timeoutMs: 120_000 });
  const rows: Prisma.PlayerCreateManyInput[] = [];
  for (const p of Object.values(data)) {
    const pos = p.position ?? p.fantasy_positions?.[0] ?? null;
    if (!pos || !FANTASY_POSITIONS.has(pos)) continue;
    // Skip long-retired players with no team that are inactive and have no relevance
    if (!p.active && !p.team && (p.years_exp ?? 0) > 3) continue;
    const isDef = pos === "DEF";
    const first = p.first_name ?? "";
    const last = p.last_name ?? "";
    const full = isDef ? `${first} ${last}`.trim() || p.player_id : p.full_name ?? `${first} ${last}`.trim();
    const rookieYear = Number((p.metadata as Record<string, string> | null)?.rookie_year) || null;
    rows.push({
      id: p.player_id,
      espnId: p.espn_id ? String(p.espn_id) : null,
      gsisId: p.gsis_id ? String(p.gsis_id).trim() : null,
      yahooId: p.yahoo_id ? String(p.yahoo_id) : null,
      firstName: first,
      lastName: last,
      fullName: full,
      searchName: searchName(full),
      position: pos,
      fantasyPositions: p.fantasy_positions ?? [pos],
      team: p.team ?? (isDef ? p.player_id : null),
      number: p.number ?? null,
      age: p.age ?? null,
      birthDate: toDate(p.birth_date),
      height: p.height ?? null,
      weight: p.weight ?? null,
      college: p.college ?? null,
      yearsExp: p.years_exp ?? null,
      rookieYear,
      status: p.status ?? null,
      active: isDef ? true : !!p.active,
      injuryStatus: p.injury_status ?? null,
      injuryBodyPart: p.injury_body_part ?? null,
      injuryNotes: p.injury_notes ?? null,
      injuryStartDate: toDate(p.injury_start_date),
      practiceParticipation: p.practice_participation ?? null,
      practiceDescription: p.practice_description ?? null,
      depthChartPosition: p.depth_chart_position ?? null,
      depthChartOrder: p.depth_chart_order ?? null,
      searchRank: p.search_rank ?? null,
      newsUpdatedAt: toDate(p.news_updated ?? null),
      metadata: (p.metadata ?? {}) as Prisma.InputJsonValue,
    });
  }

  // Upsert in chunks via INSERT ... ON CONFLICT (much faster than per-row upserts)
  const CHUNK = 500;
  const now = new Date();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const ids = chunk.map((r) => r.id);
    const before = new Map((await db.player.findMany({ where: { id: { in: ids } }, select: { id: true, injuryStatus: true } })).map((r) => [r.id, r.injuryStatus]));
    const existing = new Set(before.keys());
    const toCreate = chunk.filter((r) => !existing.has(r.id));
    const toUpdate = chunk.filter((r) => existing.has(r.id));
    // a changed injury status is recorded with its time (a SLEEPER injury report), so effectiveInjury can tell whether
    // the record or the injury feed is newer
    const changed = toUpdate.filter((r) => normalizeInjuryStatus(before.get(r.id)) !== normalizeInjuryStatus(r.injuryStatus));
    if (changed.length)
      await db.injuryReport.createMany({
        data: changed.map((r) => ({
          playerId: r.id,
          externalId: `sleeper-inj:${r.id}:${now.getTime()}`,
          status: normalizeInjuryStatus(r.injuryStatus),
          bodyPart: r.injuryBodyPart ?? null,
          shortComment: r.injuryNotes ?? null,
          source: "SLEEPER",
          reportedAt: now,
        })),
        skipDuplicates: true,
      });
    if (toCreate.length) await db.player.createMany({ data: toCreate, skipDuplicates: true });
    if (toUpdate.length) {
      await db.$transaction(
        toUpdate.map((r) => {
          const { id, ...rest } = r;
          return db.player.update({ where: { id }, data: rest });
        }),
      );
    }
  }
  await db.keyValue.upsert({
    where: { key: "sync_players" },
    create: { key: "sync_players", value: { at: new Date().toISOString(), count: rows.length } },
    update: { value: { at: new Date().toISOString(), count: rows.length } },
  });
  return rows.length;
}

export type SleeperStatRow = {
  player_id: string;
  week: number | null;
  season: string;
  team?: string | null;
  opponent?: string | null;
  game_id?: string | null;
  stats: Record<string, number>;
  /** the stats endpoint embeds a player summary (used to tell kickers apart by last name) */
  player?: { last_name?: string | null } | null;
};

function seasonTypeParam(t: SeasonType) {
  return t === "POST" ? "post" : t === "PRE" ? "pre" : "regular";
}

async function knownPlayerIds(): Promise<Set<string>> {
  const g = globalThis as unknown as { __playerIds?: { at: number; ids: Set<string> } };
  if (g.__playerIds && Date.now() - g.__playerIds.at < 10 * 60_000) return g.__playerIds.ids;
  const ids = new Set((await db.player.findMany({ select: { id: true } })).map((p) => p.id));
  g.__playerIds = { at: Date.now(), ids };
  return ids;
}

/** Strip Sleeper's derived/ranking fields we never score on, to keep rows small */
function cleanStats(stats: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(stats ?? {})) {
    if (k.startsWith("pos_rank") || k.startsWith("adp_") || k.startsWith("pos_adp") || k.startsWith("fan_pts_allow")) continue;
    // exact missed-FG distances are ours (written by addMissedFieldGoalDistances), never the provider's
    if (k.startsWith(MISS_AT_PREFIX)) continue;
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out;
}

/** The Sleeper stats feed of one week. */
export function weekStatsUrl(season: number, week: number, seasonType: SeasonType = "REG") {
  return `https://api.sleeper.app/stats/nfl/${season}/${week}?season_type=${seasonTypeParam(seasonType)}`;
}

/** One stat line of a week: as stored (PlayerWeekStat) or as the feed has it now. */
export interface WeekStatLine {
  playerId: string;
  team: string | null;
  opponent: string | null;
  gameId: string | null;
  stats: Record<string, number>;
}

/** A stored line as read back (jsonb stats, so typed loosely). */
export type StoredStatLine = Omit<WeekStatLine, "stats"> & { stats: unknown };

/** Same stat map, in any key order (jsonb stores keys in its own order)? */
function sameStatMap(stored: unknown, stats: Record<string, number>): boolean {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return false;
  const s = stored as Record<string, unknown>;
  const keys = Object.keys(stats);
  return Object.keys(s).length === keys.length && keys.every((k) => s[k] === stats[k]);
}

export interface StatWritePlan {
  /** lines that are new or changed (stat map, team, opponent or game) */
  upsert: WeekStatLine[];
  /** stored players the feed no longer has */
  remove: string[];
}

/**
 * Which rows to write so a week's stored stat lines end up exactly as `lines` (pure): upsert the new and changed lines
 * (the stat map compared key by key in any key order, plus team, opponent and game), remove the stored players no
 * longer in the feed, leave every other row alone. A player listed twice keeps his first line, as the old full
 * rewrite (insert, skipping duplicates) did.
 */
export function planWeekStatWrite(stored: readonly StoredStatLine[], lines: readonly WeekStatLine[]): StatWritePlan {
  const before = new Map(stored.map((r) => [r.playerId, r]));
  const seen = new Set<string>();
  const upsert: WeekStatLine[] = [];
  for (const l of lines) {
    if (seen.has(l.playerId)) continue;
    seen.add(l.playerId);
    const s = before.get(l.playerId);
    if (s && s.team === l.team && s.opponent === l.opponent && s.gameId === l.gameId && sameStatMap(s.stats, l.stats)) continue;
    upsert.push(l);
  }
  return { upsert, remove: stored.filter((r) => !seen.has(r.playerId)).map((r) => r.playerId) };
}

/** Rows per INSERT … ON CONFLICT: at 10 bound parameters a row, far below Postgres' 65,535 per statement. */
const UPSERT_CHUNK = 500;

/** A new stat row's id (the cuid default is applied by the Prisma client, not by Postgres): time-ordered, 80 random bits. */
function statRowId(): string {
  return `c${Date.now().toString(36)}${randomBytes(10).toString("hex")}`;
}

/**
 * Write a plan in one transaction: delete the removed players' rows, then one INSERT … ON CONFLICT DO UPDATE per chunk
 * of new or changed lines (bound parameters only). Untouched rows keep their id and updatedAt; a changed row keeps its
 * id and gets the current time as updatedAt (Prisma's @updatedAt is set by the client, so a raw write sets it itself:
 * in UTC, as Prisma writes this "timestamp without time zone" column, whatever the session's time zone).
 */
async function writeWeekStatPlan(season: number, week: number, seasonType: SeasonType, plan: StatWritePlan): Promise<void> {
  if (!plan.upsert.length && !plan.remove.length) return;
  const updatedAt = Prisma.sql`(${new Date().toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  if (plan.remove.length) writes.push(db.playerWeekStat.deleteMany({ where: { season, week, seasonType, playerId: { in: plan.remove } } }));
  for (let i = 0; i < plan.upsert.length; i += UPSERT_CHUNK) {
    const values = plan.upsert
      .slice(i, i + UPSERT_CHUNK)
      .map(
        (l) =>
          Prisma.sql`(${statRowId()}, ${l.playerId}, ${season}, ${week}, ${seasonType}::"SeasonType", ${l.team}, ${l.opponent}, ${l.gameId}, ${JSON.stringify(l.stats)}::jsonb, ${updatedAt})`,
      );
    writes.push(db.$executeRaw`
      INSERT INTO "PlayerWeekStat" ("id", "playerId", "season", "week", "seasonType", "team", "opponent", "gameId", "stats", "updatedAt")
      VALUES ${Prisma.join(values)}
      ON CONFLICT ("playerId", "season", "week", "seasonType") DO UPDATE SET
        "team" = EXCLUDED."team", "opponent" = EXCLUDED."opponent", "gameId" = EXCLUDED."gameId", "stats" = EXCLUDED."stats", "updatedAt" = EXCLUDED."updatedAt"`);
  }
  await db.$transaction(writes);
}

/**
 * A cheap fingerprint of a week's stored stat lines: row count + latest updatedAt (one aggregate on the week's index).
 * Every write changes it (a changed row gets a new updatedAt, a removed one lowers the count), so the live poller can
 * tell whether anything else wrote the week since its own last write.
 */
export async function weekStatsFingerprint(season: number, week: number, seasonType: SeasonType = "REG"): Promise<string> {
  const agg = await db.playerWeekStat.aggregate({ where: { season, week, seasonType }, _count: { _all: true }, _max: { updatedAt: true } });
  return `${agg._count._all}:${agg._max.updatedAt?.getTime() ?? 0}`;
}

/**
 * One stat write of a week at a time in this process (the live tick, the stat-correction and season-stats jobs, a
 * commissioner's manual run): each reads the stored lines, plans against them and writes inside the week's lock, so a
 * sync that fetched an older feed can never commit it over a newer one with an older updatedAt (which the week's
 * fingerprint would not show). On globalThis so every server bundle of the process shares it. Writers in other
 * processes are caught by the live tick's periodic full compare (fullCompareDue).
 */
const statWriteLocks: LockTails = ((globalThis as unknown as { __cteStatWriteLocks?: LockTails }).__cteStatWriteLocks ??= new Map());

function withWeekStatsLock<T>(season: number, week: number, seasonType: SeasonType, fn: () => Promise<T>): Promise<T> {
  return withKeyLock(statWriteLocks, `${season}:${week}:${seasonType}`, fn);
}

/** The live tick removes stored lines in one go only below max(this, a quarter of the stored lines): see liveRemovalHeld. */
const LIVE_REMOVAL_MIN = 20;

/**
 * Does the live tick leave a planned removal of `removing` of a week's `stored` lines undone? Yes from
 * max(LIVE_REMOVAL_MIN, a quarter of the stored lines) up: a 200 answer with an empty or cut-off list would otherwise
 * wipe the week mid-game (scores near 0–0 until the next good feed). Those lines stay as stored, and a batch sync
 * (stat corrections, season stats, sync:all, the backfill) applies the removal if the feed really dropped them.
 */
export function liveRemovalHeld(removing: number, stored: number): boolean {
  return removing > 0 && removing >= Math.max(LIVE_REMOVAL_MIN, stored / 4);
}

/** Held removals already logged, as season:week:seasonType:count (so a feed that stays cut off logs once). */
const heldRemovalsLogged = new Set<string>();

function logHeldRemoval(season: number, week: number, seasonType: SeasonType, removing: number, stored: number) {
  const key = `${season}:${week}:${seasonType}:${removing}`;
  if (heldRemovalsLogged.has(key)) return;
  if (heldRemovalsLogged.size >= 100) heldRemovalsLogged.clear();
  heldRemovalsLogged.add(key);
  console.warn(
    `[live] ${season} week ${week}${seasonType === "REG" ? "" : ` ${seasonType}`}: the stats feed lacks ${removing} of the ${stored} stored lines; they are kept (a batch stats sync applies the removal if the feed really dropped them)`,
  );
}

/**
 * Bring a week's stored stat lines in line with a feed: read what is stored (the previous snapshot), clean the feed's
 * lines, add exact missed field goal distances, then write only what changed (planWeekStatWrite). The caller holds the
 * week's lock (withWeekStatsLock).
 *
 * `live` (the live tick): a removal of many stored lines at once is held back (liveRemovalHeld): those lines keep
 * their stored stats in `next` too, so the pipeline sees no change for them. `nowMs`: the tick's time, for the exact
 * missed field goal distances' retry clock.
 */
async function applyWeekStats(season: number, week: number, seasonType: SeasonType, rows: SleeperStatRow[], opts: { batch?: boolean; live?: boolean; nowMs?: number }) {
  const ids = await knownPlayerIds();
  const previous = new Map<string, Record<string, number>>();
  const stored = await db.playerWeekStat.findMany({ where: { season, week, seasonType }, select: { playerId: true, stats: true, team: true, opponent: true, gameId: true } });
  for (const r of stored) previous.set(r.playerId, r.stats as Record<string, number>);

  const lines: { row: SleeperStatRow; stats: Record<string, number> }[] = [];
  for (const r of rows) {
    if (!ids.has(r.player_id)) continue;
    const stats = cleanStats(r.stats);
    if (!Object.keys(stats).length) continue;
    lines.push({ row: r, stats });
  }
  // before the comparison + write, so the live poller sees the exact distances as part of this snapshot
  const missedFieldGoals = await addMissedFieldGoalDistances(season, week, seasonType, lines, previous, { batch: opts.batch, now: opts.nowMs });

  const feed: WeekStatLine[] = lines.map(({ row: r, stats }) => ({ playerId: r.player_id, team: r.team ?? null, opponent: r.opponent ?? null, gameId: r.game_id ?? null, stats }));
  let plan = planWeekStatWrite(stored, feed);
  const kept = opts.live && liveRemovalHeld(plan.remove.length, stored.length) ? plan.remove : [];
  if (kept.length) {
    logHeldRemoval(season, week, seasonType, kept.length, stored.length);
    plan = { upsert: plan.upsert, remove: [] };
  }
  await writeWeekStatPlan(season, week, seasonType, plan);
  // (the first line of a player listed twice, as stored)
  const next = new Map<string, Record<string, number>>();
  for (const l of feed) if (!next.has(l.playerId)) next.set(l.playerId, l.stats);
  for (const id of kept) next.set(id, previous.get(id)!);
  return { previous, next, count: lines.length, missedFieldGoals, written: plan.upsert.length, removed: plan.remove.length, kept: kept.length };
}

/**
 * Pull weekly stats for every player and store them (only the lines that changed are written). Returns the previous +
 * new stat maps so callers can diff them to detect touchdowns and point changes. The live poller uses
 * requestLiveWeekStats + liveWeekStats instead. The fetch runs outside the week's lock, the read, compare and write
 * inside it.
 *
 * `batch`: a one-off pass (backfill, sync:all, the daily stat corrections) rather than a live tick — exact missed
 * field goal distances then get their own ESPN cache (no outage window carried over from another week), a failed
 * fetch is retried once, every game that has ended is checked again, and kicker lines left without exact distances
 * are logged.
 */
export async function syncWeekStats(season: number, week: number, seasonType: SeasonType = "REG", opts: { batch?: boolean } = {}) {
  const rows = await fetchJson<SleeperStatRow[]>(weekStatsUrl(season, week, seasonType), { timeoutMs: 45_000 });
  const { previous, next, count, missedFieldGoals } = await withWeekStatsLock(season, week, seasonType, () => applyWeekStats(season, week, seasonType, rows, { batch: opts.batch }));
  return { previous, next, count, missedFieldGoals };
}

/**
 * What a completed live tick leaves for the next one: the ETag of the feed it applied (null when Sleeper sent none), the
 * week's fingerprint (weekStatsFingerprint) once it had written, and when that feed was last compared in full.
 */
export interface LiveStatsMark {
  etag: string | null;
  fingerprint: string;
  /** the start (ms) of the tick that last compared the whole feed with the stored lines (a skipped tick keeps it) */
  comparedAt: number;
}

/** The live tick's time and its budget for the stats request (both have defaults: now and the normal budget). */
export interface LiveStatsOptions {
  /** the tick's start (ms): decides whether the mark can still be trusted (fullCompareDue) */
  nowMs?: number;
  /** the timeout of each stats request (one try): liveFetchBudgets in lib/live/cadence.ts */
  timeoutMs?: number;
}

export interface LiveWeekStats {
  /** the stored stat lines differ from what the mark's tick left (this tick wrote or removed rows, or another writer did) */
  changed: boolean;
  /** the feed is the one behind the mark and nothing else wrote the week since: nothing was parsed, read or written */
  skipped: boolean;
  /** the stored lines before this tick and the feed's lines now (both empty when skipped: no player changed) */
  previous: Map<string, Record<string, number>>;
  next: Map<string, Record<string, number>>;
  written: number;
  removed: number;
  /** stored lines the feed lacked but that were kept (liveRemovalHeld); they are in `next` with their stored stats */
  kept: number;
  /** what the next tick may rely on, once this one has completed */
  mark: LiveStatsMark;
}

/**
 * May the tick at `nowMs` trust an unchanged feed against this mark? Only when the mark has an ETag and the feed was
 * compared in full less than LIVE_FULL_COMPARE_MS ago; otherwise the tick asks for the whole feed and compares it.
 */
export function liveMarkFresh(mark: LiveStatsMark | null, nowMs: number): mark is LiveStatsMark {
  return !!mark?.etag && !fullCompareDue(mark.comparedAt, nowMs);
}

/**
 * The live tick's week-stats request (started together with the ESPN scoreboard): one try within the tick's budget,
 * sent with If-None-Match while the last completed tick's mark can be trusted (liveMarkFresh), so an unchanged feed
 * answers 304 with no body. At least once a minute it goes without, so the whole feed is compared again.
 */
export function requestLiveWeekStats(season: number, week: number, mark: LiveStatsMark | null, opts: LiveStatsOptions = {}): Promise<ConditionalResponse> {
  const nowMs = opts.nowMs ?? Date.now();
  return fetchConditional(weekStatsUrl(season, week), { etag: liveMarkFresh(mark, nowMs) ? mark.etag : null, timeoutMs: opts.timeoutMs ?? LIVE_FETCH_BUDGETS.statsTimeoutMs });
}

/**
 * The live tick's stats, from the response of requestLiveWeekStats. A 304, or a 200 carrying the mark's ETag, is the
 * feed the last completed tick applied: while the mark can be trusted (compared in full under a minute ago) and the
 * week's fingerprint still matches it (no stat-correction job, sync:all in another process or simulation reset wrote
 * the week since), nothing is parsed, read or written, and the mark is kept as it was. Otherwise the full feed (asked
 * for again without If-None-Match after a 304) is compared with what is stored and only the changed lines are
 * written, inside the week's lock together with the fingerprint read that follows. The caller keeps the returned mark
 * only once the whole tick has succeeded, so the tick after a failed one compares the full feed again.
 */
export async function liveWeekStats(season: number, week: number, response: ConditionalResponse, mark: LiveStatsMark | null, opts: LiveStatsOptions = {}): Promise<LiveWeekStats> {
  const nowMs = opts.nowMs ?? Date.now();
  const sameFeed = liveMarkFresh(mark, nowMs) && (response.notModified || response.etag === mark.etag);
  if (mark && sameFeed && (await weekStatsFingerprint(season, week)) === mark.fingerprint) {
    return { changed: false, skipped: true, previous: new Map(), next: new Map(), written: 0, removed: 0, kept: 0, mark };
  }
  // a 304 that can't be relied on has no body to compare: ask again for the whole feed
  const res = response.notModified ? await fetchConditional(weekStatsUrl(season, week), { timeoutMs: opts.timeoutMs ?? LIVE_FETCH_BUDGETS.statsTimeoutMs }) : response;
  const rows = JSON.parse(res.text) as SleeperStatRow[];
  return withWeekStatsLock(season, week, "REG", async () => {
    const r = await applyWeekStats(season, week, "REG", rows, { live: true, nowMs });
    // The lines are written: a failure from here on must not lose this tick's previous snapshot (the poller replays
    // it after a failed tick), so a fingerprint that can't be read only makes the next tick compare in full again.
    const fingerprint = await weekStatsFingerprint(season, week).catch((e: unknown) => {
      console.warn(`[live] week ${week} stats fingerprint unavailable: ${(e as Error)?.message ?? e}`);
      return null;
    });
    return {
      changed: r.written + r.removed > 0 || fingerprint === null || (mark !== null && fingerprint !== mark.fingerprint),
      skipped: false,
      previous: r.previous,
      next: r.next,
      written: r.written,
      removed: r.removed,
      kept: r.kept,
      mark: { etag: res.etag, fingerprint: fingerprint ?? "", comparedAt: nowMs },
    };
  });
}

/**
 * Kicker lines with missed field goals get exact distances (fgmiss_at_<yards>) from ESPN's play-by-play of their
 * game, only when the misses found for the kicker add up to the line's total (see espn-kicks.ts). Mutates the stats
 * in place. Never throws and never blocks the sync for long: any problem just leaves the lines as Sleeper sent them.
 * Returns how many kicker lines had misses and how many of them got exact distances; a batch pass logs the gaps.
 * `now` (ms, default the current time) is the clock of the ESPN fetch retries (the live tick passes its start).
 */
export async function addMissedFieldGoalDistances(
  season: number,
  week: number,
  seasonType: SeasonType,
  lines: { row: SleeperStatRow; stats: Record<string, number> }[],
  previous: Map<string, Record<string, number>>,
  opts: { batch?: boolean; now?: number } = {},
): Promise<{ lines: number; exact: number }> {
  const withMisses = lines.filter((l) => totalMissedFieldGoals(l.stats) > 0);
  const summary = { lines: withMisses.length, exact: 0 };
  if (!withMisses.length) return summary;
  const label = `${season} week ${week}${seasonType === "REG" ? "" : ` ${seasonType}`}`;
  try {
    const games = await db.nflGame.findMany({ where: { season, week, seasonType }, select: { id: true, homeTeam: true, awayTeam: true, state: true } });
    if (!games.length) {
      if (opts.batch) console.warn(`[sync] ${label}: no NFL games stored, so ${withMisses.length} kicker lines with missed field goals have no exact distances (sync the schedule, then the stats again)`);
      return summary;
    }
    const unnamed = withMisses.filter((l) => !l.row.player?.last_name).map((l) => l.row.player_id);
    const dbNames = new Map(
      unnamed.length ? (await db.player.findMany({ where: { id: { in: unnamed } }, select: { id: true, lastName: true } })).map((p) => [p.id, p.lastName]) : [],
    );
    const res = await enrichMissedFieldGoals({
      lines: withMisses.map((l) => ({
        playerId: l.row.player_id,
        team: l.row.team ?? null,
        stats: l.stats,
        lastName: l.row.player?.last_name ?? dbNames.get(l.row.player_id) ?? null,
      })),
      games,
      previous,
      batch: opts.batch,
      now: opts.now,
    });
    for (const l of withMisses) {
      const keys = res.keys.get(l.row.player_id);
      if (keys) Object.assign(l.stats, keys);
    }
    summary.exact = withMisses.length - res.missing.length;
    if (opts.batch && res.missing.length)
      console.warn(
        `[sync] ${label}: ${res.missing.length} of ${withMisses.length} kicker lines with missed field goals have no exact distances (games ${res.missingGames.join(", ")}); they score by distance bucket until this week's stats are synced again`,
      );
  } catch (e) {
    console.warn(`[sync] ${label}: exact missed field goal distances skipped: ${(e as Error).message}`);
  }
  return summary;
}

export async function syncWeekProjections(season: number, week: number, seasonType: SeasonType = "REG") {
  const url = `https://api.sleeper.app/projections/nfl/${season}/${week}?season_type=${seasonTypeParam(seasonType)}`;
  const rows = await fetchJson<SleeperStatRow[]>(url, { timeoutMs: 45_000 });
  const ids = await knownPlayerIds();
  const data: Prisma.PlayerWeekProjectionCreateManyInput[] = [];
  for (const r of rows) {
    if (!ids.has(r.player_id)) continue;
    const stats = cleanStats(r.stats);
    // keep ADP for rookie rankings / trade values
    for (const k of ["adp_dd_ppr", "pos_adp_dd_ppr"]) if (typeof r.stats?.[k] === "number") stats[k] = r.stats[k];
    if (!Object.keys(stats).length) continue;
    data.push({ playerId: r.player_id, season, week, seasonType, team: r.team ?? null, opponent: r.opponent ?? null, stats });
  }
  await db.$transaction([
    db.playerWeekProjection.deleteMany({ where: { season, week, seasonType } }),
    db.playerWeekProjection.createMany({ data, skipDuplicates: true }),
  ]);
  return data.length;
}

/** Backfill every regular-season week up to `throughWeek` (stats) and projections through `projThroughWeek`. */
export async function backfillSeason(season: number, throughWeek: number, projThroughWeek = 18) {
  let stats = 0;
  let proj = 0;
  for (let w = 1; w <= throughWeek; w++) stats += (await syncWeekStats(season, w, "REG", { batch: true })).count;
  for (let w = 1; w <= projThroughWeek; w++) proj += await syncWeekProjections(season, w);
  return { stats, proj };
}
