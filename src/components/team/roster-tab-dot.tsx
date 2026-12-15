"use client";
// The Roster tab's red dot (phone tab bar, app-shell's `badges.roster`): shown while my lineup for the current week
// must be fixed — an empty spot, a starter who can't play or one on bye (lineupMustFix: the must-fix part of the
// Roster's one ordered problem list, lineupAlerts, I-039). It asks GET /api/team/lineup-status:
//   - on mount and on every soft navigation (pathname change);
//   - when the window regains focus or the tab becomes visible;
//   - when the server re-renders the shell (router.refresh, a server action's revalidatePath): `stamp` changes;
//   - on the league's live events in LINEUP_STATUS_EVENTS (kickoffs, scores, trades, waiver runs, adds/drops);
//   - on the window event "cte:lineup-saved", which the lineup editor fires after each save.
// Refetches are throttled (one per 4s, the last request always runs); only a save (LINEUP_SAVED_EVENT) skips the wait,
// so a burst of router.refresh calls (each re-renders the shell and changes `stamp`) costs one request. Only rendered
// for a viewer with a team.
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveEvents } from "@/lib/realtime/client";
import { LINEUP_STATUS_EVENTS, type LineupStatus } from "@/lib/realtime/events";

/** Fired on window by the lineup editor after a save or roster move, so the dot updates at once. */
export const LINEUP_SAVED_EVENT = "cte:lineup-saved";

const THROTTLE_MS = 4000;
const LIVE = new Set<string>(LINEUP_STATUS_EVENTS);

export function RosterTabDot({ leagueId, stamp }: { leagueId: string; stamp?: number | string }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<LineupStatus>({ mustFix: false, reason: null });
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const fetchNow = useCallback(async () => {
    last.current = Date.now();
    const my = ++seq.current;
    try {
      const res = await fetch("/api/team/lineup-status", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) return;
      const body = (await res.json()) as LineupStatus;
      if (my === seq.current) setStatus({ mustFix: !!body.mustFix, reason: body.reason ?? null });
    } catch {
      /* offline: keep the last answer */
    }
  }, []);

  /** Ask now, or once the throttle window ends (`force`: skip the wait — a save just landed). */
  const refresh = useCallback(
    (force = false) => {
      if (timer.current) return;
      const wait = force ? 0 : Math.max(0, last.current + THROTTLE_MS - Date.now());
      if (wait === 0) void fetchNow();
      else
        timer.current = setTimeout(() => {
          timer.current = null;
          void fetchNow();
        }, wait);
    },
    [fetchNow],
  );

  useEffect(() => {
    // throttled, not forced: the first ask runs at once anyway (nothing asked yet), later ones coalesce
    refresh();
  }, [pathname, stamp, refresh]);

  useEffect(() => {
    const onFocus = () => refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    const onSaved = () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      refresh(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(LINEUP_SAVED_EVENT, onSaved);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(LINEUP_SAVED_EVENT, onSaved);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh]);

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (LIVE.has(e.type)) refresh();
  });

  if (!status.mustFix) return null;
  return (
    <span data-roster-dot className="block h-2 w-2 rounded-full bg-loss shadow-[0_0_0_1.5px_rgb(var(--c-surface))]">
      <span className="sr-only">{status.reason ? `Lineup needs attention: ${status.reason}` : "Lineup needs attention"}</span>
    </span>
  );
}
