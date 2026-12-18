// The browser side of giving back uploads the server lost (@/lib/profiles/restore), free of React and the DOM so it
// can be tested: for each lost image the server lists, read this browser's own saved copy (its HTTP cache) and send it
// back, one at a time; and when this browser asks again. UploadRestorer (the app shell) supplies the requests.
import { MAX_UPLOAD_BYTES, UPLOAD_NAME } from "@/lib/profiles/images";

/** How long a browser waits to ask again after a check that went through, and after one that didn't. */
export const CHECK_EVERY_MS = 6 * 3600_000;
export const RETRY_AFTER_MS = 10 * 60_000;

export type RestoreIo = {
  /** This browser's saved copy of the image, or null when it has none (or it can't be read). */
  readSaved: (name: string) => Promise<Blob | null>;
  /** Send a saved copy back: the response status, and whether the server stored it. Rejects when the request fails. */
  send: (name: string, image: Blob) => Promise<{ status: number; restored: boolean }>;
};

/**
 * One pass over the lost images: how many the server stored, how many this browser had no copy of (none saved, or an
 * empty or oversized one), how many sends failed in a way a later try could get past (no answer, or an answer other
 * than a final refusal), and whether the pass stopped before the end (signed out, another league opened, rate limited,
 * or stopped).
 */
export type RestoreRound = { restored: number; notSaved: number; failed: number; cutShort: boolean };

/** Refusals a later try wouldn't change: empty body, not this user's to restore, too big, not the image that was lost. */
const FINAL_REFUSALS: ReadonlySet<number> = new Set([400, 403, 413, 415]);
/** Answers that end the round, since the server would answer the rest the same way: signed out, another league open, rate limited. */
const ROUND_ENDERS: ReadonlySet<number> = new Set([401, 409, 429]);

/** The image names in a GET /api/upload/restore answer, each once; anything that isn't an upload name is dropped. */
export function lostNamesFrom(json: unknown): string[] {
  const names = (json as { names?: unknown } | null)?.names;
  if (!Array.isArray(names)) return [];
  return [...new Set(names.filter((n): n is string => typeof n === "string" && UPLOAD_NAME.test(n)))];
}

/**
 * Send back every listed image this browser still has, one at a time. An image with no saved copy, an empty or
 * oversized one, or one the server refuses for good (FINAL_REFUSALS: not this user's to restore, not the image that
 * was lost) is skipped; any other unsuccessful answer counts as failed (tried again later); signed out (401), another
 * league opened in another tab (409) or rate limited (429) ends the round, and so does `signal` once aborted.
 */
export async function restoreFromSaved(names: readonly string[], io: RestoreIo, signal?: AbortSignal): Promise<RestoreRound> {
  const round: RestoreRound = { restored: 0, notSaved: 0, failed: 0, cutShort: false };
  for (const name of names) {
    if (signal?.aborted) break;
    const image = await io.readSaved(name).catch(() => null);
    if (!image || image.size === 0 || image.size > MAX_UPLOAD_BYTES) {
      round.notSaved++;
      continue;
    }
    let res: { status: number; restored: boolean };
    try {
      res = await io.send(name, image);
    } catch {
      round.failed++;
      continue;
    }
    if (ROUND_ENDERS.has(res.status)) {
      round.cutShort = true;
      break;
    }
    if (res.restored) round.restored++;
    else if ((res.status < 200 || res.status > 299) && !FINAL_REFUSALS.has(res.status)) round.failed++;
  }
  if (signal?.aborted) round.cutShort = true;
  return round;
}

/** True for a round that went all the way through with no failed send; null is a check whose list couldn't be read. */
export function roundWentThrough(round: RestoreRound | null): boolean {
  return round !== null && !round.cutShort && round.failed === 0;
}

/** When this browser asks next: CHECK_EVERY_MS after a round that went through, RETRY_AFTER_MS after any other. */
export function nextCheckAt(now: number, round: RestoreRound | null): number {
  return now + (roundWentThrough(round) ? CHECK_EVERY_MS : RETRY_AFTER_MS);
}

/**
 * Whether a check is due, given the stored next-check time: none or unreadable, already passed, or further off than
 * any time this module sets (the clock was set back).
 */
export function checkDue(stored: string | null, now: number): boolean {
  const at = Number(stored);
  if (!stored || !Number.isFinite(at)) return true;
  return now >= at || at - now > CHECK_EVERY_MS;
}

/**
 * When a page that found no check due should look again: the stored time when it is a short wait (a round another
 * page claimed, or the retry after one that didn't go through: at most RETRY_AFTER_MS off), else null (the 6-hour wait
 * after a round that went through, which a later visit picks up). Without it, a page reloaded or closed mid-round
 * would leave the rest of that round to whichever page opens after the claim runs out.
 */
export function retryAt(stored: string | null, now: number): number | null {
  if (checkDue(stored, now)) return null;
  const at = Number(stored);
  return at - now <= RETRY_AFTER_MS ? at : null;
}

/** The localStorage key for the next-check time: one per user and league, so another account or league in this browser checks too. */
export function restoreCheckKey(userId: string, leagueId: string): string {
  return `cte.uploadRestore.next:${userId}:${leagueId}`;
}

/**
 * The request for this browser's saved copy of an image. "only-if-cached" (same-origin only) answers from the HTTP
 * cache and fails when there is no copy, without asking the server: a server answer would be the lost image's 404,
 * which can push a copy this browser does have out of its cache. A browser without it uses "force-cache", which asks
 * the server only when the cache has no copy.
 */
export function savedCopyInit(cacheOnly: boolean, signal?: AbortSignal): RequestInit {
  return cacheOnly
    ? { cache: "only-if-cached", mode: "same-origin", credentials: "same-origin", signal }
    : { cache: "force-cache", credentials: "same-origin", signal };
}

/**
 * The toast after a round that gave back `restored` images, or null when it gave back none. It also counts the
 * `notSaved` others this device had no copy of, which stay missing until another device that showed them opens the
 * site or someone uploads them again. A round that gave back nothing stays quiet: every device that never showed the
 * images would otherwise say so every few hours.
 */
export function restoredMessage(restored: number, notSaved = 0): { title: string; description: string } | null {
  if (restored <= 0) return null;
  const done = restored === 1 ? "This device still had it saved, so everyone sees it again." : "This device still had them saved, so everyone sees them again.";
  const rest =
    notSaved <= 0 ? "" : notSaved === 1 ? " 1 more wasn't saved here, so upload that one again." : ` ${notSaved} more weren't saved here, so upload those again.`;
  return { title: restored === 1 ? "1 missing photo restored" : `${restored} missing photos restored`, description: done + rest };
}
