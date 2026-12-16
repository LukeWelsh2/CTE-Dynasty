// Pure rules for stale NFL game rows and the matchup status they imply (safe anywhere: no database, no fetch).
//
// NflGame rows are kept fresh by the live-scoring poller (every LIVE_POLL_SECONDS while a game is near or in play: a
// row ESPN changed at once, an unchanged "in" / "pre" row at least once a minute, see gameRowWriteNeeded) and the
// hourly sync-games job. When the server isn't running its scheduler through a game (a redeploy, a sleeping
// host, a restart), a row can sit at "pre" long after kickoff, or at "in" with a frozen clock, while the stats syncs
// already carry the players' points. These helpers spot such rows (so a page load can re-sync the week from ESPN, see
// game-heal.ts) and keep the matchup status honest from the stats alone until it does.

/** A game still "pre" this long after its scheduled kickoff is worth checking against ESPN. */
export const PRE_KICKOFF_GRACE_MS = 5 * 60_000;
/** A "pre" row past kickoff that was checked already (delayed / postponed): check it again after this long. */
export const PRE_RECHECK_MS = 15 * 60_000;
/**
 * An "in" row nothing has written for this long has a frozen clock (the poller writes it whenever ESPN changes it, and
 * at least once a minute: LIVE_GAME_REWRITE_MS plus one poll interval).
 */
export const IN_STALE_MS = 5 * 60_000;
/**
 * The live poller skips a game row ESPN has nothing new for, but still rewrites an "in" or "pre" row last written
 * longer ago than this, so updatedAt keeps telling isStaleGameRow the row is watched ("in": IN_STALE_MS; "pre" past
 * kickoff: PRE_KICKOFF_GRACE_MS / PRE_RECHECK_MS). Every other sync of the games writes every row.
 */
export const LIVE_GAME_REWRITE_MS = 60_000;
/**
 * An "in" row whose kickoff is further away than this is a commissioner simulation's (simulated rows keep the real,
 * future kickoff); never re-synced from ESPN.
 */
export const SIM_FUTURE_KICKOFF_MS = 15 * 60_000;
/** A page load re-syncs one week's games at most this often (per server process). */
export const HEAL_THROTTLE_MS = 2 * 60_000;
/** How long a page load waits for that re-sync before rendering with what is stored. */
export const HEAL_TIMEOUT_MS = 3_000;
/** Without a game re-sync, stored matchup rows are recomputed on a page load at most this often. */
export const MATCHUP_REFRESH_GAP_MS = 90_000;

export type MatchupStatus = "UPCOMING" | "LIVE" | "FINAL";

export interface GameRowFreshness {
  state: string;
  startTime: Date | string;
  updatedAt: Date | string;
}

const ms = (d: Date | string) => new Date(d).getTime();

/**
 * Is a stored game row out of date? "pre" more than PRE_KICKOFF_GRACE_MS after kickoff and not looked at since then
 * (or not for PRE_RECHECK_MS), or "in" and not written for IN_STALE_MS. "post" rows are final.
 */
export function isStaleGameRow(g: GameRowFreshness, now: Date): boolean {
  const t = now.getTime();
  const kickoff = ms(g.startTime);
  const updated = ms(g.updatedAt);
  if (g.state === "pre") {
    if (t - kickoff < PRE_KICKOFF_GRACE_MS) return false;
    return updated < kickoff + PRE_KICKOFF_GRACE_MS || t - updated > PRE_RECHECK_MS;
  }
  if (g.state === "in") {
    if (kickoff - t > SIM_FUTURE_KICKOFF_MS) return false;
    return t - updated > IN_STALE_MS;
  }
  return false;
}

export function staleGameRows<T extends GameRowFreshness>(games: readonly T[], now: Date): T[] {
  return games.filter((g) => isStaleGameRow(g, now));
}

const sameField = (a: unknown, b: unknown) => (a instanceof Date || b instanceof Date ? a != null && b != null && ms(a as Date) === ms(b as Date) : a === b);

/**
 * The live poller's write decision for one game row: write it when ESPN's data (`next`, every column the sync writes)
 * differs from the stored row in any field (dates by their time), or when the row is "in" or "pre" and was last
 * written more than LIVE_GAME_REWRITE_MS ago; otherwise leave the row as it is.
 */
export function gameRowWriteNeeded(stored: Readonly<Record<string, unknown>> & GameRowFreshness, next: Readonly<Record<string, unknown>>, now: Date): boolean {
  for (const [key, value] of Object.entries(next)) if (!sameField(stored[key], value)) return true;
  return (stored.state === "in" || stored.state === "pre") && now.getTime() - ms(stored.updatedAt) > LIVE_GAME_REWRITE_MS;
}

/** Throttle: may this process re-sync a week's games again (last attempt at `lastAttemptMs`, 0 = never)? */
export function healDue(lastAttemptMs: number, nowMs: number, gapMs = HEAL_THROTTLE_MS): boolean {
  return nowMs - lastAttemptMs >= gapMs;
}

export interface GameRowScore {
  id: string;
  state: string;
  homeScore: number;
  awayScore: number;
  period: number | null;
  clock: string | null;
  startTime: Date | string;
}

/** Did a re-sync change anything the scores or the matchup status depend on (a game's state, score, clock or kickoff)? */
export function gameRowsChanged(before: readonly GameRowScore[], after: readonly GameRowScore[]): boolean {
  const prev = new Map(before.map((g) => [g.id, g]));
  return after.some((g) => {
    const p = prev.get(g.id);
    return !p || p.state !== g.state || p.homeScore !== g.homeScore || p.awayScore !== g.awayScore || p.period !== g.period || p.clock !== g.clock || ms(p.startTime) !== ms(g.startTime);
  });
}

/**
 * Should a page load recompute the stored matchup rows? Always once the week's games were re-synced after the rows
 * (and the last refresh) were computed, even right after an import wrote them; otherwise at most every `gapMs`.
 */
export function matchupRefreshDue(p: { nowMs: number; oldestRowMs: number; lastRefreshMs: number; gamesHealedMs: number }, gapMs = MATCHUP_REFRESH_GAP_MS): boolean {
  if (p.gamesHealedMs > p.lastRefreshMs && p.gamesHealedMs > p.oldestRowMs) return true;
  return p.nowMs - p.oldestRowMs >= gapMs && p.nowMs - p.lastRefreshMs >= gapMs;
}

/**
 * The League hub's narrower rule (it shows the stored rows as they are, and a whole week's recompute in front of most
 * loads of the busiest page is too slow): recompute only when the rows predate a game re-sync (as matchupRefreshDue), or
 * are behind the week's games — still UPCOMING once a game has started, not FINAL once every game is — and no page load
 * recomputed them within `gapMs`. Never routinely: the refresh-matchups job, the live poller, lineup saves and the Scores /
 * Matchup pages keep the rows current.
 */
export function hubMatchupRefreshDue(
  p: { nowMs: number; oldestRowMs: number; lastRefreshMs: number; gamesHealedMs: number; statuses: readonly string[]; games: readonly { state: string }[] },
  gapMs = MATCHUP_REFRESH_GAP_MS,
): boolean {
  if (p.gamesHealedMs > p.lastRefreshMs && p.gamesHealedMs > p.oldestRowMs) return true;
  if (p.nowMs - p.lastRefreshMs < gapMs) return false;
  const byGames = weekMatchupStatus(p.games, false);
  return p.statuses.some((s) => (s === "UPCOMING" && byGames !== "UPCOMING") || (byGames === "FINAL" && s !== "FINAL"));
}

/** A player's stat line shows he has played: games played > 0, or (no gp key) any non-zero stat. */
export function hasPlayedStats(stats: Record<string, number> | null | undefined): boolean {
  if (!stats) return false;
  const gp = stats.gp;
  return gp !== undefined ? gp > 0 : Object.values(stats).some((v) => v !== 0);
}

/**
 * A league week's matchup status: FINAL once every game is final, LIVE once any game has started or any player has
 * stats for the week (a game row left at "pre" by a server that was down through the game), else UPCOMING.
 */
export function weekMatchupStatus(games: readonly { state: string }[], anyStats: boolean): MatchupStatus {
  if (games.length > 0 && games.every((g) => g.state === "post")) return "FINAL";
  return anyStats || games.some((g) => g.state !== "pre") ? "LIVE" : "UPCOMING";
}

/**
 * The status a view shows for a stored matchup row: the row's own, except that a row still UPCOMING while the week's
 * games or stats (`derived`, from weekMatchupStatus) show play has started reads LIVE until a refresh lands. Never
 * FINAL from here: only a refresh decides the winner.
 */
export function displayMatchupStatus(stored: string, derived: MatchupStatus): string {
  return stored === "UPCOMING" && derived !== "UPCOMING" ? "LIVE" : stored;
}

export interface PlayLine {
  player: unknown;
  gameState: string;
  pts?: { stats: Record<string, number> | null } | null;
}

/**
 * Starters to play / playing / done. A starter whose game row still says "pre" but who already has stats has played
 * (his game's row is stale), so he isn't counted as yet to play.
 */
export function playStateCounts(lines: readonly PlayLine[]): { yetToPlay: number; inProgress: number; done: number } {
  let yetToPlay = 0;
  let inProgress = 0;
  let done = 0;
  for (const l of lines) {
    if (!l.player) continue;
    if (l.gameState === "in") inProgress++;
    else if (l.gameState === "pre" && !hasPlayedStats(l.pts?.stats)) yetToPlay++;
    else done++;
  }
  return { yetToPlay, inProgress, done };
}

/** Does any line (starters and bench) of these team scores carry stats for the week? */
export function anyPlayedStats(teams: Iterable<{ starters: readonly PlayLine[]; bench: readonly PlayLine[] } | null | undefined>): boolean {
  for (const t of teams) {
    if (!t) continue;
    if (t.starters.some((l) => !!l.player && hasPlayedStats(l.pts?.stats)) || t.bench.some((l) => !!l.player && hasPlayedStats(l.pts?.stats))) return true;
  }
  return false;
}
