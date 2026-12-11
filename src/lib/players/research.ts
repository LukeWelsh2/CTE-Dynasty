// Pure helpers for the player research pages (depth charts, roster trends, rankings). No database access: safe for
// client components and unit tests (tests/research.test.ts).
import { injurySeverity } from "@/lib/players/logic";

// ───────────────────────────── Depth charts ─────────────────────────────

export const DEPTH_POSITIONS = ["QB", "RB", "WR", "TE", "K"] as const;
export type DepthPosition = (typeof DEPTH_POSITIONS)[number];

/** Sleeper's receiver spots (left, right, slot) plus a plain "WR" some feeds use, in display order */
export const WR_SPOTS = ["LWR", "RWR", "SWR", "WR"] as const;

/** `Player.depthChartPosition` values that belong on each depth chart */
const DEPTH_KEYS: Record<DepthPosition, readonly string[]> = { QB: ["QB"], RB: ["RB"], WR: WR_SPOTS, TE: ["TE"], K: ["K", "PK"] };

export function parseDepthPosition(raw: string | null | undefined): DepthPosition {
  const v = (raw ?? "").toUpperCase();
  return (DEPTH_POSITIONS as readonly string[]).includes(v) ? (v as DepthPosition) : "QB";
}

export interface DepthEntry {
  fullName: string;
  depthChartPosition: string | null;
  depthChartOrder: number | null;
  /** Sleeper relevance rank (lower = more relevant): breaks ties between equal depth orders */
  searchRank?: number | null;
}

/** Is this player listed on `pos`'s depth chart (a depth spot of that position and an order)? */
export function onDepthChart(pos: DepthPosition, p: Pick<DepthEntry, "depthChartPosition" | "depthChartOrder">): boolean {
  const spot = p.depthChartPosition?.toUpperCase();
  return !!spot && p.depthChartOrder !== null && p.depthChartOrder !== undefined && DEPTH_KEYS[pos].includes(spot);
}

function byDepthOrder(a: DepthEntry, b: DepthEntry): number {
  return (a.depthChartOrder ?? 999) - (b.depthChartOrder ?? 999) || (a.searchRank ?? 1e9) - (b.searchRank ?? 1e9) || a.fullName.localeCompare(b.fullName);
}

/**
 * One ordered receiver list from Sleeper's three receiver spots. Tier n holds the n-th receiver at each spot (the
 * starters are tier 1: the first LWR, RWR and SWR); tiers come in order, and inside a tier receivers sort by their
 * depth-chart order, then by spot (LWR, RWR, SWR). Players without a receiver spot or an order are left out.
 */
export function mergeWrDepth<T extends DepthEntry>(players: T[]): { list: T[]; tiers: T[][] } {
  const bySpot = new Map<string, T[]>();
  for (const p of players) {
    if (!onDepthChart("WR", p)) continue;
    const spot = p.depthChartPosition!.toUpperCase();
    const arr = bySpot.get(spot) ?? [];
    arr.push(p);
    bySpot.set(spot, arr);
  }
  for (const arr of bySpot.values()) arr.sort(byDepthOrder);
  const spots = WR_SPOTS.filter((s) => bySpot.has(s));
  const depth = Math.max(0, ...spots.map((s) => bySpot.get(s)!.length));
  const tiers: T[][] = [];
  for (let i = 0; i < depth; i++) {
    const tier = spots.flatMap((s) => {
      const p = bySpot.get(s)![i];
      return p ? [{ p, spot: WR_SPOTS.indexOf(s) }] : [];
    });
    tier.sort((a, b) => (a.p.depthChartOrder ?? 999) - (b.p.depthChartOrder ?? 999) || a.spot - b.spot);
    tiers.push(tier.map((t) => t.p));
  }
  return { list: tiers.flat(), tiers };
}

/**
 * Depth chart cells for one NFL team at one position: `columns[0]` = starter(s), `[1]` = backup(s), `[2]` = 3rd
 * string; `rest` = everyone deeper. Receivers fill each column with a whole tier (usually three players).
 */
export function depthColumns<T extends DepthEntry>(pos: DepthPosition, players: T[], n = 3): { columns: T[][]; rest: T[] } {
  if (pos === "WR") {
    const { tiers } = mergeWrDepth(players);
    return { columns: Array.from({ length: n }, (_, i) => tiers[i] ?? []), rest: tiers.slice(n).flat() };
  }
  const list = players.filter((p) => onDepthChart(pos, p)).sort(byDepthOrder);
  return { columns: Array.from({ length: n }, (_, i) => (list[i] ? [list[i]!] : [])), rest: list.slice(n) };
}

// ───────────────────────────── Hot / cold ─────────────────────────────

export interface WeeklyPointsLine {
  /** fantasy points by week (league scoring) */
  byWeek: Map<number, number>;
  /** weeks the player took the field (see `tookTheField`) */
  playedWeeks: number[];
}

export interface HotCold {
  /** average of the games played in the recent window */
  recentAvg: number;
  /** average of every game played through `throughWeek` */
  seasonAvg: number;
  /** recentAvg − seasonAvg */
  delta: number;
  games: number;
  recentGames: number;
  /** first and last week of the recent window */
  from: number;
  through: number;
}

const statNum = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Did the player take the field that week? Stricter than `playedInGame`: Sleeper writes `gms_active: 1` with no
 * other stat for weeks a player sat out (IR, inactive, did not play), so that flag is not proof. A week counts only
 * when `gp` > 0, he played an offensive, defensive or special-teams snap, or the line scores fantasy points.
 */
export function tookTheField(stats: Record<string, unknown> | null | undefined, points: number): boolean {
  if (!stats) return false;
  return statNum(stats.gp) > 0 || statNum(stats.off_snp) + statNum(stats.def_snp) + statNum(stats.st_snp) > 0 || points !== 0;
}

/**
 * The hot / cold input for one player: league points by week and the weeks he took the field (`tookTheField`),
 * from the raw weekly stat lines.
 */
export function weeklyPointsLine(
  weeks: Iterable<[number, { stats: Record<string, unknown> | null | undefined }]> | null | undefined,
  byWeek: Map<number, number> | null | undefined,
): WeeklyPointsLine | null {
  if (!weeks) return null;
  const pts = byWeek ?? new Map<number, number>();
  const playedWeeks: number[] = [];
  for (const [w, l] of weeks) if (tookTheField(l.stats, pts.get(w) ?? 0)) playedWeeks.push(w);
  return { byWeek: pts, playedWeeks: playedWeeks.sort((a, b) => a - b) };
}

export const HOT_COLD_WINDOW = 3;
export const HOT_COLD_MIN_GAMES = 4;
export const HOT_COLD_MIN_RECENT = 2;

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Recent form vs the season: the average of the games played in the last `window` completed weeks against the
 * average of every game played this season (both through `throughWeek`). Null when the player has fewer than
 * `minGames` games, or fewer than `minRecent` games inside the window (an injury or a bye leaves too little to say).
 */
export function hotColdFor(
  line: WeeklyPointsLine | null | undefined,
  throughWeek: number,
  opts: { window?: number; minGames?: number; minRecent?: number } = {},
): HotCold | null {
  if (!line || throughWeek < 1) return null;
  const window = opts.window ?? HOT_COLD_WINDOW;
  const minGames = opts.minGames ?? HOT_COLD_MIN_GAMES;
  const minRecent = opts.minRecent ?? HOT_COLD_MIN_RECENT;
  const played = [...new Set(line.playedWeeks)].filter((w) => w >= 1 && w <= throughWeek).sort((a, b) => a - b);
  if (played.length < minGames) return null;
  const from = Math.max(1, throughWeek - window + 1);
  const recent = played.filter((w) => w >= from);
  if (recent.length < Math.min(minRecent, window)) return null;
  const pts = (w: number) => line.byWeek.get(w) ?? 0;
  const seasonAvg = played.reduce((s, w) => s + pts(w), 0) / played.length;
  const recentAvg = recent.reduce((s, w) => s + pts(w), 0) / recent.length;
  return { recentAvg: r2(recentAvg), seasonAvg: r2(seasonAvg), delta: r2(recentAvg - seasonAvg), games: played.length, recentGames: recent.length, from, through: throughWeek };
}

/** Hottest (largest positive delta first) or coldest (most negative first); ties by season average, higher first. */
export function rankHotCold<T extends { hc: HotCold }>(rows: T[], kind: "hot" | "cold", limit = 25): T[] {
  const list = rows.filter((r) => (kind === "hot" ? r.hc.delta > 0 : r.hc.delta < 0));
  list.sort((a, b) => (kind === "hot" ? b.hc.delta - a.hc.delta : a.hc.delta - b.hc.delta) || b.hc.seasonAvg - a.hc.seasonAvg);
  return list.slice(0, limit);
}

/**
 * Last completed fantasy week: the current week once all of its NFL games are final, else the week before.
 * `states` are the current week's game states ("pre" | "in" | "post").
 */
export function lastCompletedWeek(week: number, states: string[]): number {
  return states.length > 0 && states.every((s) => s === "post") ? week : week - 1;
}

// ───────────────────────────── Lineup risk ─────────────────────────────

/** Lineup risk of a starter with an injury designation: ruled out (out / IR / PUP / suspended…), doubtful, questionable */
export type LineupRisk = "out" | "doubtful" | "questionable";

export function lineupRisk(status: string | null | undefined): LineupRisk | null {
  if (!status) return null;
  const sev = injurySeverity(status);
  if (sev >= 3) return "out";
  if (sev === 2) return "doubtful";
  return sev >= 1 ? "questionable" : null;
}

// ───────────────────────────── Sleeper trending ─────────────────────────────

export interface TrendingEntry {
  playerId: string;
  /** adds (or drops) across every Sleeper league in the lookback window */
  count: number;
}

export interface TrendingSnapshot {
  capturedAt: string;
  lookbackHours: number;
  limit: number;
  add: TrendingEntry[];
  drop: TrendingEntry[];
}

export const TRENDING_KEY = "sleeper_trending";
export const TRENDING_LOOKBACK_HOURS = 24;
export const TRENDING_LIMIT = 50;

/** Sleeper's `/v1/players/nfl/trending/{add|drop}` payload → entries (malformed items dropped, highest count first) */
export function parseTrending(raw: unknown): TrendingEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: TrendingEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.player_id === "string" ? o.player_id : typeof o.player_id === "number" ? String(o.player_id) : null;
    const count = typeof o.count === "number" ? o.count : Number(o.count);
    if (!id || !Number.isFinite(count)) continue;
    out.push({ playerId: id, count });
  }
  return out.sort((a, b) => b.count - a.count);
}

/** A stored snapshot (KeyValue JSON) or null when the value doesn't have the expected shape */
export function readTrendingSnapshot(v: unknown): TrendingSnapshot | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.capturedAt !== "string" || Number.isNaN(new Date(o.capturedAt).getTime())) return null;
  const list = (x: unknown): TrendingEntry[] =>
    Array.isArray(x) ? x.filter((e): e is TrendingEntry => !!e && typeof e === "object" && typeof (e as TrendingEntry).playerId === "string" && typeof (e as TrendingEntry).count === "number") : [];
  return {
    capturedAt: o.capturedAt,
    lookbackHours: typeof o.lookbackHours === "number" ? o.lookbackHours : TRENDING_LOOKBACK_HOURS,
    limit: typeof o.limit === "number" ? o.limit : TRENDING_LIMIT,
    add: list(o.add),
    drop: list(o.drop),
  };
}

// ───────────────────────────── Availability filter ─────────────────────────────

export const AVAIL_OPTIONS = ["all", "fa", "rostered", "mine"] as const;
export type Avail = (typeof AVAIL_OPTIONS)[number];

export function parseAvailability(raw: string | null | undefined, hasTeam: boolean, fallback: Avail = "all"): Avail {
  const v = (raw ?? "").toLowerCase();
  const a = (AVAIL_OPTIONS as readonly string[]).includes(v) ? (v as Avail) : fallback;
  return a === "mine" && !hasTeam ? "all" : a;
}

/** Does a player with this owner pass the availability filter? */
export function matchesAvailability(a: Avail, ownerTeamId: string | null | undefined, myTeamId: string | null | undefined): boolean {
  if (a === "all") return true;
  if (a === "fa") return !ownerTeamId;
  if (a === "rostered") return !!ownerTeamId;
  return !!ownerTeamId && ownerTeamId === myTeamId;
}

/** Position ranks ("WR12") inside a list already sorted best-first; `posOf` maps a row to its fantasy position. */
export function positionRanks<T>(sorted: T[], posOf: (r: T) => string): Map<T, number> {
  const seen = new Map<string, number>();
  const out = new Map<T, number>();
  for (const r of sorted) {
    const p = posOf(r);
    const n = (seen.get(p) ?? 0) + 1;
    seen.set(p, n);
    out.set(r, n);
  }
  return out;
}

/** Rankings and ADP add "Rookies" (first-year players) to the Players options. */
export const RANK_AVAIL_OPTIONS = ["all", "mine", "fa", "rostered", "rookie"] as const;
export type RankAvail = (typeof RANK_AVAIL_OPTIONS)[number];

export function parseRankAvailability(raw: string | null | undefined, hasTeam: boolean): RankAvail {
  const v = (raw ?? "").toLowerCase();
  const a = (RANK_AVAIL_OPTIONS as readonly string[]).includes(v) ? (v as RankAvail) : "all";
  return a === "mine" && !hasTeam ? "all" : a;
}

/** Does a player pass the Rankings / ADP Players filter? (`rookie`: first-year player, `yearsExp` 0) */
export function matchesRankAvailability(a: RankAvail, ownerTeamId: string | null | undefined, myTeamId: string | null | undefined, yearsExp: number | null | undefined): boolean {
  if (a === "rookie") return yearsExp === 0;
  return matchesAvailability(a, ownerTeamId, myTeamId);
}

/**
 * The Players picker's options (title — sub), in the spec's order; "My Roster" only with a team. `team` (my team's id
 * and name) makes "My Roster"'s sub-line the team with its manager's first name (the picker renders it with TeamName).
 */
export function availabilityOptions(opts: {
  hasTeam: boolean;
  teamName?: string | null;
  team?: { id: string; name: string } | null;
  rookies?: boolean;
  myTeams?: boolean;
}): { value: string; label: string; sub: string; team?: { id: string; name: string } }[] {
  const out: { value: string; label: string; sub: string; team?: { id: string; name: string } }[] = [{ value: "all", label: "All Players", sub: "Rostered or not" }];
  if (opts.hasTeam)
    out.push({ value: "mine", label: "My Roster", sub: opts.team?.name || opts.teamName || "Your players", ...(opts.team ? { team: { id: opts.team.id, name: opts.team.name } } : {}) });
  if (opts.hasTeam && opts.myTeams) out.push({ value: "myteams", label: "My NFL Teams", sub: "Stories about your players' NFL teams" });
  out.push({ value: "fa", label: "Free Agents", sub: "Not on a league roster" });
  out.push({ value: "rostered", label: "Rostered", sub: "On any league roster" });
  if (opts.rookies) out.push({ value: "rookie", label: "Rookies", sub: "First-year players" });
  return out;
}

// ───────────────────────────── Boards (Rankings, ADP) ─────────────────────────────

/**
 * The Talent Only board's contract override for valuePlayer (src/lib/value/context.ts): no salary and no years, so the
 * contract-surplus component drops out and free agents compare fairly with rostered players. The value model itself
 * is untouched; this only changes the input it is given.
 */
export const TALENT_ONLY_CONTRACT: { salary: null; contractYears: null } = { salary: null, contractYears: null };

/**
 * Rank a board best-first: sort by `valueOf` (high first; nulls and non-finite values dropped), ties share the better
 * rank (1, 2, 2, 4) and break by name. Returns the rows in order with their rank.
 */
export function rankBoard<T>(rows: T[], valueOf: (r: T) => number | null | undefined, nameOf: (r: T) => string, dir: "desc" | "asc" = "desc"): { row: T; rank: number; value: number }[] {
  const sign = dir === "desc" ? -1 : 1;
  const list = rows
    .map((row) => ({ row, value: valueOf(row) }))
    .filter((x): x is { row: T; value: number } => typeof x.value === "number" && Number.isFinite(x.value))
    .sort((a, b) => sign * (a.value - b.value) || nameOf(a.row).localeCompare(nameOf(b.row)));
  let rank = 0;
  return list.map((x, i) => {
    if (i === 0 || x.value !== list[i - 1].value) rank = i + 1;
    return { ...x, rank };
  });
}

/** ADP's positions: Sleeper has no dynasty ADP for kickers or defenses. */
export const ADP_POSITIONS = ["QB", "RB", "WR", "TE"] as const;

export interface AdpEntry {
  id: string;
  name: string;
  position: string;
  /** the median weekly ADP */
  adp: number;
  /** talent-only dynasty value (null: no value) */
  value: number | null;
}

/**
 * The ADP board at a position ("ALL" or one of ADP_POSITIONS): the players in ADP order with their ADP RK (ties share)
 * and VAL RK (their rank among the same players by talent-only value; null without a value). Pure.
 */
export function adpBoard<T extends AdpEntry>(entries: T[], pos: string): { entry: T; adpRank: number; valueRank: number | null }[] {
  const list = entries.filter((e) => (ADP_POSITIONS as readonly string[]).includes(e.position) && (pos === "ALL" || e.position === pos));
  const byAdp = rankBoard(list, (e) => e.adp, (e) => e.name, "asc");
  const byValue = new Map(rankBoard(list, (e) => e.value, (e) => e.name).map((x) => [x.row.id, x.rank]));
  return byAdp.map((x) => ({ entry: x.row, adpRank: x.rank, valueRank: byValue.get(x.row.id) ?? null }));
}

/** Trend counts that never get cut: 343K (100,000+), 16.6K (1,000–99,999), 950; 99,950–99,999 → 100K. */
export function compactCount(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v >= 99_950) return `${Math.round(v / 1000)}K`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

// ───────────────────────────── News (Research › News) ─────────────────────────────

/**
 * Who a story is about (`scope`): every story, ones about my roster, ones about my players' NFL teams, ones about a
 * player on no league roster (free agents and the waiver wire), ones about a player on any league roster.
 */
export const NEWS_SCOPES = ["all", "mine", "myteams", "fa", "rostered"] as const;
export type NewsScope = (typeof NEWS_SCOPES)[number];

export function parseNewsScope(v: string | undefined | null): NewsScope {
  const s = (v ?? "").toLowerCase();
  return (NEWS_SCOPES as readonly string[]).includes(s) ? (s as NewsScope) : "all";
}

/** A video story (an outlet's /video/ page): the feed's meta line says "• Video". */
export function isVideoUrl(url: string | null | undefined): boolean {
  return !!url && /\/video\//i.test(url);
}

/**
 * The head's player for a story. With a position or NFL team filter, a tagged player who matches both (one of mine
 * first); with no filter, or when no tagged player matches, one of mine, then the first tagged.
 */
export function storyHeadPlayer<T extends { id: string; position: string; team?: string | null }>(
  players: T[],
  mine: ReadonlySet<string>,
  positions: readonly string[] | null,
  nfl: string | null = null,
): T | null {
  if (positions || nfl) {
    const matching = players.filter((p) => (!positions || positions.includes(p.position)) && (!nfl || p.team === nfl));
    const head = matching.find((p) => mine.has(p.id)) ?? matching[0];
    if (head) return head;
  }
  return players.find((p) => mine.has(p.id)) ?? players[0] ?? null;
}

// ───────────────────────────── Old addresses ─────────────────────────────

/**
 * The Research address for an old page's query string: every parameter kept (repeated ones too), `extra` first
 * (e.g. `{ view: "inactives" }` for /players/inactives → /research/injuries?view=inactives&by=team).
 */
export function researchRedirect(path: string, sp: Record<string, string | string[] | undefined>, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(extra);
  for (const [k, v] of Object.entries(sp)) {
    if (k in extra || v == null) continue;
    for (const x of Array.isArray(v) ? v : [v]) p.append(k, x);
  }
  const s = p.toString();
  return `${path}${s ? `?${s}` : ""}`;
}

// ───────────────────────────── Empty lists ─────────────────────────────

const POS_PLURAL: Record<string, string> = {
  ALL: "players",
  FLEX: "flex players",
  QB: "quarterbacks",
  RB: "running backs",
  WR: "wide receivers",
  TE: "tight ends",
  K: "kickers",
  DEF: "defenses",
  DL: "defensive linemen",
  LB: "linebackers",
  DB: "defensive backs",
};

/**
 * "None of the 600 players on this board are free agent tight ends." — a filtered list that came back empty, from the
 * list's universe, the Players filter and the position.
 */
export function noneSentence(universe: string, who: string, pos: string): string {
  const all = pos === "ALL";
  const word = POS_PLURAL[pos] ?? "players";
  const phrase =
    who === "fa"
      ? all
        ? "free agents"
        : `free agent ${word}`
      : who === "rookie"
        ? all
          ? "rookies"
          : `rookie ${word}`
        : who === "rostered"
          ? all
            ? "on a league roster"
            : `rostered ${word}`
          : who === "mine"
            ? all
              ? "on your roster"
              : `${word} on your roster`
            : word;
  return `None of ${universe} are ${phrase}.`;
}
