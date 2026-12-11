// Exact missed field goal distances from ESPN's play-by-play.
//
// Sleeper (our stat feed) only reports missed field goals in distance buckets (fgmiss_0_19 … fgmiss_50p), so a
// league that scores misses by exact distance (e.g. "-1 for 30-45 yards, nothing from 46+") cannot tell a 46-yard
// miss from a 40-yard one. ESPN's game summary has every kick: in drives.previous[].plays[] a miss has type
// "Field Goal Missed" (or "Blocked Field Goal") with text like "J.Kicker 46 yard field goal is No Good, Wide
// Right, ..." and statYardage 46 (0 for a blocked kick, so its distance comes from the text).
//
// During the stats sync, each kicker stat line with misses gets one key per distance, `fgmiss_at_<yards>` = number
// of misses from exactly that many yards — but ONLY when the play-by-play misses matched to that kicker add up to
// the line's total misses (and agree with every bucket the line has). Otherwise the line gets no exact keys and the
// scoring engine keeps using the buckets.
//
// Sleeper counts a blocked field goal as a miss (in fgmiss and in its distance bucket; the line also carries
// fg_blkd), checked against 2026 games, so blocked kicks are part of the count.
//
// Everything here is pure except fetchGameSummary / fetchMissedFieldGoals (network) and enrichMissedFieldGoals
// (network through an injectable fetcher + a small in-process cache). Nothing touches the database.
import { fetchJson } from "@/lib/sync/http";
import { normalizeNflTeam, nameWords } from "@/lib/import/names";
import { ESPN_TEAM_IDS } from "@/lib/live/format";

type StatMap = Record<string, number>;

/** One missed field goal attempt from ESPN's play-by-play. */
export interface MissedFieldGoal {
  /** ESPN play id ("" when the play had none) */
  playId: string;
  /** kicking team as our team code (WAS, JAX, LAR …); null when the summary doesn't say */
  team: string | null;
  /** kicker as written in the play text, e.g. "J.Kicker" ("" when the text names nobody) */
  kicker: string;
  /** kick distance in yards; null when neither statYardage nor the text gives it */
  yards: number | null;
  blocked: boolean;
}

/** Prefix of the exact-distance keys written on a kicker's stat line: fgmiss_at_46 = misses from 46 yards. */
export const MISS_AT_PREFIX = "fgmiss_at_";
const MISS_AT_KEY = /^fgmiss_at_(\d+)$/;
/** Sleeper's miss buckets: fgmiss_40_49 (a range) and fgmiss_50p (open-ended) */
const MISS_BUCKET_KEY = /^fgmiss_(\d+)_(\d+)$|^fgmiss_(\d+)p$/;

// ───────────────────────────── Parsing ─────────────────────────────

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * "J.Kicker 46 yard field goal …" / "J. Doe 46-yard field goal …" / "J.Kicker 71 yard fair catch free kick field
 * goal …" → [kicker, yards]
 */
const FG_TEXT = /^(.*?)\s*\b(\d{1,2})\s*-?\s*(?:yards?|yds?)\.?\s+(?:[a-z-]+\s+){0,4}?field goal\b/i;
/** Leading "(Field Goal formation)" / "(4:21 - 4th)" groups ESPN sometimes puts before the play */
const LEADING_PARENS = /^(?:\s*\([^)]*\))+\s*/;

function validYards(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 99;
}

/** ESPN team id → our team code, from the summary itself (header, box score, drives), falling back to the fixed table. */
function teamIdMap(root: Json): Map<string, string> {
  const map = new Map<string, string>();
  const add = (team: unknown) => {
    const t = obj(team);
    const id = str(t?.id);
    const code = normalizeNflTeam(str(t?.abbreviation));
    if (id && code && !map.has(id)) map.set(id, code);
  };
  for (const c of arr(obj(arr(obj(root.header)?.competitions)[0])?.competitors)) add(obj(c)?.team);
  for (const t of arr(obj(root.boxscore)?.teams)) add(obj(t)?.team);
  const drives = obj(root.drives);
  for (const d of [...arr(drives?.previous), ...arr(drives?.current), drives?.current]) add(obj(d)?.team);
  return map;
}

function teamFromId(id: string, ids: Map<string, string>): string | null {
  if (!id) return null;
  return ids.get(id) ?? normalizeNflTeam(ESPN_TEAM_IDS[id]) ?? null;
}

/** The kicking team: the play's offense participant, else the team in possession at the snap, else the drive's team. */
function playTeam(play: Json, drive: Json | null, ids: Map<string, string>): string | null {
  const offense = arr(play.teamParticipants)
    .map(obj)
    .find((t) => str(t?.type).toLowerCase() === "offense");
  const fromOffense = teamFromId(str(offense?.id), ids);
  if (fromOffense) return fromOffense;
  const fromStart = teamFromId(str(obj(obj(play.start)?.team)?.id), ids);
  if (fromStart) return fromStart;
  const dt = obj(drive?.team);
  return normalizeNflTeam(str(dt?.abbreviation)) ?? teamFromId(str(dt?.id), ids);
}

/** A missed (or blocked) field goal attempt that counts — penalties that wipe the kick out ("No Play") do not. */
function missFromPlay(play: Json, drive: Json | null, ids: Map<string, string>): MissedFieldGoal | null {
  const type = str(obj(play.type)?.text).trim();
  const text = str(play.text);
  // a kick nullified by a penalty is not an attempt (ESPN: type "Penalty" and/or "… - No Play." in the text)
  if (/penalty/i.test(type) || /\bno play\b/i.test(text) || /\bnullified\b/i.test(text)) return null;
  const typeMiss = /field goal missed|missed field goal|blocked field goal|field goal blocked/i.test(type);
  const textMiss = /field goal is (no good|blocked)/i.test(text) && !/field goal good/i.test(type);
  if (!typeMiss && !textMiss) return null;

  const clean = text.replace(LEADING_PARENS, "");
  const m = FG_TEXT.exec(clean);
  const textYards = m ? Number(m[2]) : null;
  const statYards = typeof play.statYardage === "number" ? play.statYardage : null;
  // statYardage is the kick distance on a plain miss; on a blocked kick it is 0 and on a returned miss it is the
  // return, so those take the distance from the text
  const plain = /^field goal missed$/i.test(type);
  const yards = plain && validYards(statYards) ? statYards : validYards(textYards) ? textYards : null;
  return {
    playId: str(play.id),
    team: playTeam(play, drive, ids),
    kicker: (m?.[1] ?? "").trim(),
    yards,
    blocked: /block/i.test(type) || /\bblocked\b/i.test(text),
  };
}

/**
 * Every missed field goal attempt in an ESPN game summary (drives.previous, drives.current during a live game, and
 * a top-level plays list if present), deduped by play id. Defensive about missing fields: never throws.
 */
export function parseMissedFieldGoals(summary: unknown): MissedFieldGoal[] {
  const root = obj(summary);
  if (!root) return [];
  const ids = teamIdMap(root);
  const out: MissedFieldGoal[] = [];
  const seen = new Set<string>();
  const visit = (p: unknown, drive: Json | null) => {
    const play = obj(p);
    if (!play) return;
    const key = str(play.id) || `${str(obj(play.period)?.number)}|${str(obj(play.clock)?.displayValue)}|${str(play.text)}`;
    if (seen.has(key)) return;
    const miss = missFromPlay(play, drive, ids);
    if (!miss) return;
    seen.add(key);
    out.push(miss);
  };
  const drives = obj(root.drives);
  const current = drives?.current;
  for (const d of [...arr(drives?.previous), ...(Array.isArray(current) ? current : current ? [current] : [])]) {
    const drive = obj(d);
    if (drive) for (const p of arr(drive.plays)) visit(p, drive);
  }
  for (const p of arr(root.plays)) visit(p, null);
  return out;
}

// ───────────────────────────── Stat-line helpers ─────────────────────────────

/** Total missed field goals on a stat line: fgmiss, or the non-overlapping buckets when fgmiss is absent. */
export function totalMissedFieldGoals(stats: StatMap | null | undefined): number {
  if (!stats) return 0;
  if (typeof stats.fgmiss === "number" && Number.isFinite(stats.fgmiss)) return Math.max(0, Math.round(stats.fgmiss));
  const b = (k: string) => Math.max(0, num(stats[k]));
  return Math.round(b("fgmiss_0_19") + b("fgmiss_20_29") + b("fgmiss_30_39") + b("fgmiss_40_49") + Math.max(b("fgmiss_50p"), b("fgmiss_50_59") + b("fgmiss_60p")));
}

/** Every bucket the line reports (fgmiss_40_49, fgmiss_50p, fgmiss_60p …) holds exactly the distances that fall in it. */
export function bucketsAgree(stats: StatMap, yards: number[]): boolean {
  for (const [k, v] of Object.entries(stats)) {
    const m = MISS_BUCKET_KEY.exec(k);
    if (!m) continue;
    const lo = Number(m[1] ?? m[3]);
    const hi = m[2] !== undefined ? Number(m[2]) : Infinity;
    const inRange = yards.filter((y) => y >= lo && y <= hi).length;
    if (inRange !== Math.round(num(v))) return false;
  }
  return true;
}

/** [46, 46, 30] → { fgmiss_at_46: 2, fgmiss_at_30: 1 } */
export function missDistanceKeys(yards: number[]): StatMap {
  const out: StatMap = {};
  for (const y of yards) out[`${MISS_AT_PREFIX}${y}`] = (out[`${MISS_AT_PREFIX}${y}`] ?? 0) + 1;
  return out;
}

/** The exact miss distances a stat line carries, one entry per miss ({ fgmiss_at_46: 2 } → [46, 46]). */
export function readMissDistances(stats: StatMap | null | undefined): number[] {
  const out: number[] = [];
  for (const [k, v] of Object.entries(stats ?? {})) {
    const m = MISS_AT_KEY.exec(k);
    if (!m) continue;
    for (let i = 0; i < Math.round(num(v)); i++) out.push(Number(m[1]));
  }
  return out.sort((a, b) => a - b);
}

/** Exact keys a line had last sync, kept when they still fit the line (same total, same buckets). */
export function carryOverMissDistances(prev: StatMap | null | undefined, stats: StatMap): StatMap | null {
  const yards = readMissDistances(prev);
  if (!yards.length || yards.length !== totalMissedFieldGoals(stats) || !bucketsAgree(stats, yards)) return null;
  return missDistanceKeys(yards);
}

// ───────────────────────────── Matching ─────────────────────────────

/** A stat line that may get exact miss distances. */
export interface KickerMissLine {
  playerId: string;
  /** NFL team of the line (any common code: JAC/JAX, WSH/WAS, LA/LAR are all fine) */
  team: string | null;
  stats: StatMap;
  /** used to tell kickers apart when one team has several with misses */
  lastName?: string | null;
}

function nameKey(name: string): string[] {
  return nameWords(name);
}

/** The name words of a kicker token without its leading initials ("W.", "Ka.", "A.J." — ESPN writes the first name that way) */
function kickerWords(token: string): string[] {
  return nameKey(token.trim().replace(/^(?:[A-Za-z]{1,3}\.\s*)+/, ""));
}

/** "J.Kicker" / "Ja.Kicker" / "Jon Kicker" vs last name "Kicker" */
export function kickerNameMatches(token: string, lastName: string | null | undefined): boolean {
  const last = nameKey(lastName ?? "");
  if (!last.length) return false;
  const words = kickerWords(token);
  if (!words.length) return false;
  if (words.join("") === last.join("")) return true;
  // full first + last name: compare the trailing words
  return words.length > last.length && words.slice(-last.length).join("") === last.join("");
}

function acceptLine(line: KickerMissLine, candidates: MissedFieldGoal[]): StatMap | null {
  const total = totalMissedFieldGoals(line.stats);
  if (total <= 0 || candidates.length !== total) return null;
  const yards: number[] = [];
  for (const c of candidates) {
    if (c.yards === null) return null;
    yards.push(c.yards);
  }
  if (!bucketsAgree(line.stats, yards)) return null;
  return missDistanceKeys(yards);
}

/**
 * Exact-distance keys for one team's kicker lines from that team's missed kicks. One kicker with misses takes the
 * misses in his name plus any whose play text names nobody — a miss the text credits to somebody else (a punter, an
 * emergency kicker) is never his; without a last name to go by he takes all of them. Several kickers are told apart
 * by last name. A line gets keys only when its matched misses add up to its total misses and fit its buckets.
 */
export function matchTeamMisses(lines: KickerMissLine[], misses: MissedFieldGoal[]): Map<string, StatMap> {
  const out = new Map<string, StatMap>();
  const withMisses = lines.filter((l) => totalMissedFieldGoals(l.stats) > 0);
  if (!withMisses.length) return out;
  if (withMisses.length === 1) {
    const line = withMisses[0]!;
    const mine = nameKey(line.lastName ?? "").length ? misses.filter((m) => !kickerWords(m.kicker).length || kickerNameMatches(m.kicker, line.lastName)) : misses;
    const keys = acceptLine(line, mine);
    if (keys) out.set(line.playerId, keys);
    return out;
  }
  const owners = misses.map((m) => withMisses.filter((l) => kickerNameMatches(m.kicker, l.lastName)));
  for (const line of withMisses) {
    // a kick whose name fits two of the team's kickers can't be placed
    if (owners.some((o) => o.length > 1 && o.includes(line))) continue;
    const keys = acceptLine(
      line,
      misses.filter((_, i) => owners[i]!.length === 1 && owners[i]![0] === line),
    );
    if (keys) out.set(line.playerId, keys);
  }
  return out;
}

/** Exact-distance keys for every kicker line of one game (lines and kicks are split by team, aliases allowed). */
export function matchGameMisses(lines: KickerMissLine[], misses: MissedFieldGoal[]): Map<string, StatMap> {
  const out = new Map<string, StatMap>();
  const teams = new Map<string, KickerMissLine[]>();
  for (const l of lines) {
    const t = normalizeNflTeam(l.team);
    if (!t) continue;
    if (!teams.has(t)) teams.set(t, []);
    teams.get(t)!.push(l);
  }
  for (const [team, teamLines] of teams) {
    const teamMisses = misses.filter((m) => m.team !== null && normalizeNflTeam(m.team) === team);
    for (const [id, keys] of matchTeamMisses(teamLines, teamMisses)) out.set(id, keys);
  }
  return out;
}

// ───────────────────────────── Fetching ─────────────────────────────

export function espnSummaryUrl(eventId: string): string {
  return `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(eventId)}`;
}

/** ESPN game summary JSON, or null on any failure (never throws). */
export async function fetchGameSummary(eventId: string, timeoutMs = 5_000): Promise<unknown | null> {
  try {
    return await fetchJson<unknown>(espnSummaryUrl(eventId), { timeoutMs, retries: 0 });
  } catch {
    return null;
  }
}

/** Missed field goals of one ESPN game, or null when the summary couldn't be fetched. */
export async function fetchMissedFieldGoals(eventId: string, timeoutMs = 5_000): Promise<MissedFieldGoal[] | null> {
  const json = await fetchGameSummary(eventId, timeoutMs);
  return json === null ? null : parseMissedFieldGoals(json);
}

// ───────────────────────────── Enrichment (sync step) ─────────────────────────────

export interface GameRef {
  /** ESPN event id (NflGame.id) */
  id: string;
  homeTeam: string;
  awayTeam: string;
  /** NflGame.state: "pre" | "in" | "post" (a game that has ended is checked against ESPN once more) */
  state?: string | null;
}

interface CachedGame {
  /** total misses Sleeper reported for the game when it was fetched */
  total: number;
  misses: MissedFieldGoal[] | null;
  /** every kicker line of the game got exact keys */
  complete: boolean;
  /** a fetch succeeded after the game ended (so a corrected spot has been picked up) */
  final: boolean;
  attempts: number;
  retryAt: number;
}

export interface MissCache {
  games: Map<string, CachedGame>;
  /** no ESPN fetches before this time (two or more fetches of the last live call all failed) */
  downUntil: number;
  warned: boolean;
}

export function newMissCache(): MissCache {
  return { games: new Map(), downUntil: 0, warned: false };
}

function sharedCache(): MissCache {
  const g = globalThis as unknown as { __cteMissCache?: MissCache };
  return (g.__cteMissCache ??= newMissCache());
}

/**
 * Max ESPN summary fetches in one sync call: a full week, so a backfill or a cold start gets every game. Live ticks
 * normally fetch 0-1 (cache + carried keys).
 */
export const MAX_SUMMARY_FETCHES = 16;
/** Fetches run this many at a time; when a whole first batch (2+ games) fails, the rest are skipped (ESPN down) */
const FETCH_CONCURRENCY = 4;
const FETCH_TIMEOUT_MS = 5_000;
/** An incomplete match (ESPN behind Sleeper) or a failed fetch is retried after this, doubling per attempt up to MAX_RETRY_MS */
const RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;
/** Live ticks: after two or more fetches of a call all failed, ESPN is left alone this long */
const OUTAGE_MS = 5 * 60_000;
const MAX_CACHED_GAMES = 300;

export interface EnrichInput {
  /** stat lines of the week (lines without misses are ignored) */
  lines: KickerMissLine[];
  /** the week's NFL games (ESPN event ids) */
  games: GameRef[];
  /** stat lines as stored before this sync (exact keys still valid are kept without a fetch) */
  previous?: Map<string, StatMap>;
  fetchMisses?: (eventId: string) => Promise<MissedFieldGoal[] | null>;
  /**
   * A one-off pass over a week (backfill, sync:all, the daily stat corrections) rather than a live tick: it uses its
   * own cache unless one is passed, ignores any outage window, retries a failed fetch once, and checks every game that
   * has ended against ESPN again.
   */
  batch?: boolean;
  cache?: MissCache;
  now?: number;
  maxFetches?: number;
  log?: (msg: string) => void;
}

export interface EnrichResult {
  /** playerId → fgmiss_at_* keys to add to that line */
  keys: Map<string, StatMap>;
  fetched: number;
  failed: number;
  /** lines whose keys were kept from the previous sync */
  carried: number;
  /** kicker lines with misses (each needs exact keys to score by exact distance) */
  lines: number;
  /** lines with misses left without exact keys (they score by bucket) */
  missing: string[];
  /** ESPN event ids of the games those lines belong to ("<team>?" when the line's team has no game this week) */
  missingGames: string[];
}

/**
 * Exact miss distances for the kicker lines of a week. Per game: when every kicker line still fits the keys it had
 * last sync, those are kept (no fetch), except that a game that has ended is fetched once more to pick up a corrected
 * spot. Otherwise the game's summary is fetched — once per change in the game's total misses (cached in-process), at
 * most `maxFetches` per call, with a short timeout; an incomplete match or a failed fetch is retried with backoff.
 * ESPN being down never throws: lines just keep their previous keys when those still fit, or get none.
 */
export async function enrichMissedFieldGoals(input: EnrichInput): Promise<EnrichResult> {
  const now = input.now ?? Date.now();
  const batch = !!input.batch;
  const cache = input.cache ?? (batch ? newMissCache() : sharedCache());
  const fetchMisses = input.fetchMisses ?? ((id: string) => fetchMissedFieldGoals(id, FETCH_TIMEOUT_MS));
  const maxFetches = input.maxFetches ?? MAX_SUMMARY_FETCHES;
  const log = input.log ?? ((m: string) => console.warn(m));
  const res: EnrichResult = { keys: new Map(), fetched: 0, failed: 0, carried: 0, lines: 0, missing: [], missingGames: [] };

  const missLines = input.lines.filter((l) => totalMissedFieldGoals(l.stats) > 0);
  res.lines = missLines.length;
  if (!missLines.length) return res;

  const gameByTeam = new Map<string, GameRef>();
  for (const g of input.games) {
    for (const t of [g.homeTeam, g.awayTeam]) {
      const code = normalizeNflTeam(t);
      if (code) gameByTeam.set(code, g);
    }
  }
  const byGame = new Map<string, { game: GameRef; lines: KickerMissLine[] }>();
  for (const l of missLines) {
    const t = normalizeNflTeam(l.team);
    const g = t ? gameByTeam.get(t) : undefined;
    if (!g) {
      res.missing.push(l.playerId);
      const noGame = `${t ?? l.team ?? ""}?`;
      if (!res.missingGames.includes(noGame)) res.missingGames.push(noGame);
      continue;
    }
    if (!byGame.has(g.id)) byGame.set(g.id, { game: g, lines: [] });
    byGame.get(g.id)!.lines.push(l);
  }

  type Plan = { game: GameRef; lines: KickerMissLine[]; total: number; carried: (StatMap | null)[]; misses: MissedFieldGoal[] | null; fetch: boolean };
  const plans: Plan[] = [];
  let fetches = 0;
  for (const { game, lines } of byGame.values()) {
    const total = lines.reduce((a, l) => a + totalMissedFieldGoals(l.stats), 0);
    const carried = lines.map((l) => carryOverMissDistances(input.previous?.get(l.playerId), l.stats));
    const hit = cache.games.get(game.id);
    const sameTotal = !!hit && hit.total === total;
    // a game that has ended is checked against ESPN once more (a corrected spot), even when every line keeps its keys
    const finalCheck = game.state === "post" && !(sameTotal && hit!.final);
    if (carried.every(Boolean) && !finalCheck) {
      lines.forEach((l, i) => res.keys.set(l.playerId, carried[i]!));
      res.carried += lines.length;
      continue;
    }
    const plan: Plan = { game, lines, total, carried, misses: null, fetch: false };
    let reuse = false;
    if (hit && sameTotal) {
      if (hit.complete && !finalCheck) {
        const matched = hit.misses ? matchGameMisses(lines, hit.misses) : new Map<string, StatMap>();
        // a line that changed since (a corrected bucket, same total) no longer fits: fetch again on the normal backoff
        if (lines.every((l) => matched.has(l.playerId))) reuse = true;
        else hit.complete = false;
      }
      // backoff after a failed or incomplete fetch
      if (!reuse && now < hit.retryAt) reuse = true;
    }
    if (reuse) plan.misses = hit!.misses;
    else if (fetches < maxFetches && (batch || now >= cache.downUntil) && /^\d+$/.test(game.id)) {
      plan.fetch = true;
      fetches++;
    }
    plans.push(plan);
  }

  const fetchOnce = async (id: string): Promise<MissedFieldGoal[] | null> => {
    try {
      return await fetchMisses(id);
    } catch {
      return null;
    }
  };
  const toFetch = plans.filter((p) => p.fetch);
  let attempted = 0;
  for (let i = 0; i < toFetch.length; i += FETCH_CONCURRENCY) {
    if (attempted >= 2 && !res.fetched) {
      // every fetch so far failed: ESPN is down, don't wait on the rest
      for (const p of toFetch.slice(i)) p.fetch = false;
      break;
    }
    const batchOf = toFetch.slice(i, i + FETCH_CONCURRENCY);
    attempted += batchOf.length;
    await Promise.all(
      batchOf.map(async (p) => {
        // a backfill or correction pass doesn't come back to this week: give a failed game a second try
        const misses = (await fetchOnce(p.game.id)) ?? (batch ? await fetchOnce(p.game.id) : null);
        p.misses = misses;
        if (misses) res.fetched++;
        else res.failed++;
      }),
    );
  }
  if (attempted && !res.fetched && (attempted >= 2 || batch)) {
    // one failed game only backs off that game; two or more failing together means ESPN itself is down
    if (!batch) cache.downUntil = now + OUTAGE_MS;
    if (!cache.warned) log(`[espn-kicks] ESPN game summaries unavailable; exact missed field goal distances are skipped for now`);
    cache.warned = true;
  } else if (res.fetched) cache.warned = false;

  for (const p of plans) {
    const fresh = p.misses ? matchGameMisses(p.lines, p.misses) : new Map<string, StatMap>();
    p.lines.forEach((l, i) => {
      const keys = fresh.get(l.playerId) ?? p.carried[i];
      if (!keys) {
        res.missing.push(l.playerId);
        if (!res.missingGames.includes(p.game.id)) res.missingGames.push(p.game.id);
        return;
      }
      res.keys.set(l.playerId, keys);
      if (!fresh.has(l.playerId)) res.carried++;
    });
    if (p.fetch) {
      const prev = cache.games.get(p.game.id);
      const prevSame = !!prev && prev.total === p.total;
      const attempts = prevSame ? prev!.attempts + 1 : 1;
      const complete = !!p.misses && p.lines.every((l) => fresh.has(l.playerId));
      const final = (!!p.misses && p.game.state === "post") || (prevSame && prev!.final);
      cache.games.delete(p.game.id);
      cache.games.set(p.game.id, { total: p.total, misses: p.misses, complete, final, attempts, retryAt: now + Math.min(RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS) });
    }
  }
  while (cache.games.size > MAX_CACHED_GAMES) cache.games.delete(cache.games.keys().next().value!);
  return res;
}
