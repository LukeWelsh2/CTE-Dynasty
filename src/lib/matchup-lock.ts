// Imported results lock (Matchup.locked, set by an import such as the CBS league import, with Matchup.source).
// A locked matchup's stored homeScore / awayScore / winnerTeamId / status are the official result: live scoring
// (refreshWeekMatchups and everything that calls it — the scoring poller, the daily refresh, lineup changes, score
// re-runs after a scoring-settings change, commissioner recalculations and score adjustments), schedule edits and
// regeneration never rewrite or delete them. Standings, history, power rankings, odds and manager stats read the
// stored scores, so they use the imported result. Pure helpers + the messages the commissioner tools show.

export interface LockLike {
  locked?: boolean | null;
}

export const isLockedMatchup = (m: LockLike | null | undefined): boolean => !!m?.locked;

/** Prisma `where` fragment for rows a recompute may touch. */
export const UNLOCKED = { locked: false } as const;

/** Where an imported result came from, for display (Matchup.source "CBS_IMPORT" → "CBS"); null = not recorded. */
export function importSourceLabel(source: string | null | undefined): string | null {
  const s = (source ?? "").replace(/[_\s-]*import(ed)?$/i, "").trim();
  if (!s) return null;
  if (/^cbs/i.test(s)) return "CBS";
  return s.length <= 4 ? s.toUpperCase() : s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export function lockedWeekMessage(week: number, what: string): string {
  return `Week ${week}'s results were imported and are locked, so they can't be ${what}. Imported scores always stay as they were.`;
}

/** Why a regeneration from `fromWeek` is refused when weeks fromWeek..after-1 hold imported (locked) results. */
export function lockedRangeMessage(fromWeek: number, after: number): string {
  const range = after - 1 > fromWeek ? `Weeks ${fromWeek}-${after - 1} include` : `Week ${fromWeek} includes`;
  return `${range} imported results, which are locked. Regenerate from Week ${after} on.`;
}

/** First week after the last locked regular-season week (null = no locked weeks). */
export function firstWeekAfterLocked(rows: readonly { week: number; locked?: boolean | null }[]): number | null {
  const locked = rows.filter((r) => r.locked).map((r) => r.week);
  return locked.length ? Math.max(...locked) + 1 : null;
}
