"use client";
// Always mounted by the app shell, draws nothing. Gives back uploaded images the server lost (@/lib/profiles/restore):
// a few seconds after the site opens, when a check is due for this user and league in this browser (6 hours after one
// that went through, 10 minutes after one that didn't), it asks GET /api/upload/restore which of the images this user
// may restore are missing, and sends each one this browser still has saved (uploads are served with a year-long cache,
// so a device that showed one keeps a copy) to POST /api/upload/restore/<name>. Both requests name the league this
// page was rendered for, so a league opened in another tab mid-round ends it (409) instead of refusing the rest. A page
// that opens while a round or retry is pending (another tab's, or one this tab's reload cut short) looks again when it
// is due. Almost always the list is empty and that one small request is all it costs.
import { useEffect } from "react";
import { toast } from "sonner";
import { restoreListUrl, restoreSendUrl } from "@/lib/profiles/images";
import {
  checkDue,
  lostNamesFrom,
  nextCheckAt,
  restoreCheckKey,
  restoredMessage,
  restoreFromSaved,
  retryAt,
  RETRY_AFTER_MS,
  roundWentThrough,
  savedCopyInit,
  type RestoreRound,
} from "@/lib/profiles/restore-client";

const DELAY_MS = 4000;
/**
 * Times one open page looks at most: the first, then again when a pending round or retry is due (after a round that
 * didn't go through, or one another page claimed). Each look runs at most one round.
 */
const CHECKS_PER_PAGE = 3;

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, at: number) {
  try {
    window.localStorage.setItem(key, String(at));
  } catch {
    // private mode / storage off: it checks again on the next visit, which is harmless
  }
}

let cacheOnly: boolean | null = null;
/** Whether this browser takes "only-if-cached" (savedCopyInit): an engine without it throws building the request. */
function canReadCacheOnly(): boolean {
  if (cacheOnly === null) {
    try {
      new Request(`${window.location.origin}/api/upload/restore`, { cache: "only-if-cached", mode: "same-origin" });
      cacheOnly = true;
    } catch {
      cacheOnly = false;
    }
  }
  return cacheOnly;
}

export function UploadRestorer({ userId, leagueId }: { userId: string; leagueId: string }) {
  useEffect(() => {
    const key = restoreCheckKey(userId, leagueId);
    const stop = new AbortController();
    let timer = 0;
    let checks = 0;

    const readSaved = async (name: string): Promise<Blob | null> => {
      const res = await fetch(`/api/upload/${name}`, savedCopyInit(canReadCacheOnly(), stop.signal));
      return res.ok ? res.blob() : null;
    };
    const send = async (name: string, image: Blob) => {
      const res = await fetch(restoreSendUrl(name, leagueId), {
        method: "POST",
        body: image,
        headers: { "content-type": image.type || "application/octet-stream" },
        cache: "no-store",
        credentials: "same-origin",
        signal: stop.signal,
      });
      const json = (await res.json().catch(() => null)) as { restored?: unknown } | null;
      return { status: res.status, restored: res.ok && json?.restored === true };
    };

    /** Look again at `at` (plus a second, so the stored time has passed), unless this page has looked often enough. */
    const later = (at: number) => {
      if (checks < CHECKS_PER_PAGE) timer = window.setTimeout(check, Math.max(0, at - Date.now()) + 1000);
    };

    const check = async () => {
      if (stop.signal.aborted) return;
      checks++;
      const stored = readStored(key);
      if (!checkDue(stored, Date.now())) {
        // another page's round, or a retry, is pending: look again once it's due, in case that page closed mid-round
        const at = retryAt(stored, Date.now());
        if (at !== null) later(at);
        return;
      }
      if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
      // claimed first: a tab opened meanwhile doesn't run a second round, and a page closed mid-round tries again soon
      store(key, Date.now() + RETRY_AFTER_MS);
      let round: RestoreRound | null = null;
      try {
        const res = await fetch(restoreListUrl(leagueId), { cache: "no-store", credentials: "same-origin", signal: stop.signal });
        if (res.ok) round = await restoreFromSaved(lostNamesFrom(await res.json().catch(() => null)), { readSaved, send }, stop.signal);
      } catch {
        round = null;
      }
      if (stop.signal.aborted) return;
      const next = nextCheckAt(Date.now(), round);
      store(key, next);
      const message = restoredMessage(round?.restored ?? 0, round?.notSaved ?? 0);
      if (message) toast.success(message.title, { description: message.description });
      if (!roundWentThrough(round)) later(next);
    };

    timer = window.setTimeout(check, DELAY_MS);
    return () => {
      stop.abort();
      window.clearTimeout(timer);
    };
  }, [userId, leagueId]);
  return null;
}
