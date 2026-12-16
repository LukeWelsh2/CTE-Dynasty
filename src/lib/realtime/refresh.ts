"use client";
// One shared router.refresh() for live events. Several listeners on a page often react to the same event (the score
// ticker, the page's own live view, the standings…), and Next runs every queued refresh, so each one refetched and
// re-rendered the whole page. requestRefresh() coalesces them:
//   - calls within a short trailing window (WINDOW_MS) become one refresh;
//   - refreshes are at least MIN_GAP_MS apart, so about one is in flight at a time (a later call waits for the gap);
//   - a hidden tab (another tab in front, the window minimized) refetches nothing: it notes the request and refreshes
//     once, at once, when it is shown again.
//   const router = useRouter(); useLiveEvents([...], (e) => { if (...) requestRefresh(router); });
// Only for live events. A user's own action (a save, a confirm) keeps calling router.refresh() directly: it must not wait.
//
// The live stream has no replay, so a page can also miss events without being told. Two catch-ups cover that:
//   - armResumeRefresh (the shell's score ticker arms it on every page): a tab shown again after RESUME_MS or more
//     hidden refreshes once even when no event arrived meanwhile — iPhone Safari and the installed app freeze a page
//     in the background and cut its stream;
//   - refreshAfterReconnect (the realtime client calls it): a stream that dropped and came back (a deploy, a network
//     change, a Mac waking from sleep) refreshes once, at most once per RECONNECT_GAP_MS.
//
// Stalled refreshes (a workaround). Measured with the live harness (React commit times logged): about a quarter of
// the live refreshes whose response had fully arrived did not reach the screen until some unrelated React update ran,
// 0.5–3 s later with events every 3 s and up to 20 s at the real poller's pace. Every stalled case looked the same:
// no React commit between the end of the response and the unrelated update, then that update's commit and, 11–18 ms
// later, the refreshed page. router.refresh() renders the new payload in a transition; when that render suspends,
// React parks the transition until a ping, and the ping that should follow the payload's last chunk sometimes never
// comes. React's root, read through a DevTools hook in every stalled case probed (0.3, 1 and 2.5 s after the response
// ended): the refresh's transition lane pending, suspended and prewarmed, never pinged, no render task scheduled and
// no commit waiting on resources. So React waits for a ping from whatever the render suspended on (Next's router
// action or a Flight chunk) although every byte has arrived. Any later non-idle update releases it: scheduling one
// clears the root's suspended lanes (React's markRootUpdated), so React renders the transition again and commits it.
// (Which promise drops its ping is not established; Next 16 / React 19.3 may make this unnecessary.)
// So once the response of a refresh issued here has ended (a PerformanceObserver sees its `_rsc=` request finish),
// and the shell has not committed a new server render since the refresh was issued, the shell's RefreshNudge
// (@/components/layout/refresh-nudge) gets one trivial state update, after NUDGE_DELAYS_MS; a fallback after
// FALLBACK_MS covers a response the observer did not report. A nudge that comes too early only costs one tiny render.
// With the nudges, none of 342 refreshes in the harness reached the screen more than 0.3 s after its response ended;
// switched off, 57 of 169 took more than 0.5 s (up to 1.9 s with events every 3 s, 19.8 s with events every 21 s).
// localStorage "cte:refresh-nudge" = "off" turns the nudges off (to compare, or if they ever misbehave). Each nudge
// and each committed shell render also leaves a performance mark (NUDGE_MARK, COMMIT_MARK; only the latest of each is
// kept) for profiling.

type Refresher = { refresh: () => void };

const WINDOW_MS = 1000;
const MIN_GAP_MS = 2000;
const RESUME_MS = 60_000;
const RECONNECT_GAP_MS = 30_000;
/** after a refresh's response ended with no new shell render on screen: nudge React at these delays */
const NUDGE_DELAYS_MS = [250, 1500];
/** after the refresh was issued: the same check when no finished response was reported */
const FALLBACK_MS = 5000;
export const NUDGE_MARK = "live:refresh-nudge";
export const COMMIT_MARK = "live:shell-commit";

let target: Refresher | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let last = 0;
/** a refresh was asked for while the tab was hidden */
let missed = false;
/** when the tab went hidden (null while it is shown) */
let hiddenAt: number | null = null;
let listening = false;
let lastReconnect = -Infinity;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function run() {
  timer = null;
  if (!target) return;
  if (isHidden()) {
    missed = true;
    return;
  }
  last = Date.now();
  // taken first: the refresh may start its fetch before router.refresh() returns
  const since = clock();
  target.refresh();
  watchForStall(since);
}

// ───────── stalled refreshes (see the header) ─────────

/** the shell's trivial state update (RefreshNudge), while it is mounted */
let nudger: (() => void) | null = null;
/** performance.now() of the latest committed shell render (RefreshNudge reports it) */
let shellCommittedAt = -Infinity;
let lastShellRender: number | null = null;
/** performance.now() when the latest refresh was issued, until its response has been handled */
let issuedAt: number | null = null;
let stallTimers: ReturnType<typeof setTimeout>[] = [];
let observer: PerformanceObserver | null = null;

function mark(name: string) {
  try {
    performance.clearMarks(name);
    performance.mark(name);
  } catch {}
}

function nudgesOff(): boolean {
  try {
    return window.localStorage.getItem("cte:refresh-nudge") === "off";
  } catch {
    return false;
  }
}

/** Nudge React unless a new shell render reached the screen after the refresh issued at `since`. */
function nudgeIfStalled(since: number) {
  if (shellCommittedAt >= since || !nudger || isHidden() || nudgesOff()) return;
  mark(NUDGE_MARK);
  nudger();
}

function clearStallTimers() {
  for (const t of stallTimers) clearTimeout(t);
  stallTimers = [];
}

/** The refresh's response for the page on screen has ended: check for a stall shortly after. */
function onResponseEnd(since: number) {
  if (issuedAt !== since) return;
  issuedAt = null;
  clearStallTimers();
  stallTimers = NUDGE_DELAYS_MS.map((ms) => setTimeout(() => nudgeIfStalled(since), ms));
}

function watchForStall(since: number) {
  if (typeof window === "undefined") return;
  issuedAt = since;
  clearStallTimers();
  stallTimers = [setTimeout(() => nudgeIfStalled(since), FALLBACK_MS)];
  if (observer || typeof PerformanceObserver === "undefined") return;
  try {
    observer = new PerformanceObserver((list) => {
      const at = issuedAt;
      if (at === null) return;
      for (const e of list.getEntries()) {
        if (e.startTime < at || !e.name.includes("_rsc=")) continue;
        try {
          if (new URL(e.name, location.href).pathname !== location.pathname) continue; // a prefetch of another page
        } catch {
          continue;
        }
        onResponseEnd(at);
        return;
      }
    });
    observer.observe({ type: "resource" });
  } catch {
    observer = null;
  }
}

/** The shell's RefreshNudge mounts: its trivial update is the nudge. Returns the unregister function. */
export function registerRefreshNudge(fn: () => void): () => void {
  nudger = fn;
  return () => {
    if (nudger === fn) nudger = null;
  };
}

/** The shell committed a server render (`asOf` changes with each one): a refresh issued before now has landed. */
export function shellRendered(asOf: number): void {
  if (asOf === lastShellRender) return;
  lastShellRender = asOf;
  shellCommittedAt = clock();
  mark(COMMIT_MARK);
}

function onVisibility() {
  if (isHidden()) {
    hiddenAt ??= Date.now();
    return;
  }
  const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
  hiddenAt = null;
  if (!missed && away < RESUME_MS) return;
  missed = false;
  if (timer) clearTimeout(timer);
  run();
}

function listen() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  if (isHidden()) hiddenAt = Date.now();
  document.addEventListener("visibilitychange", onVisibility);
}

/** Ask for a router.refresh() on behalf of a live event (coalesced; deferred while the tab is hidden). */
export function requestRefresh(router: Refresher): void {
  if (typeof window === "undefined") return;
  target = router;
  listen();
  if (isHidden()) {
    missed = true;
    return;
  }
  if (timer) return;
  timer = setTimeout(run, Math.max(WINDOW_MS, last + MIN_GAP_MS - Date.now()));
}

/** Watch the tab's visibility without a pending request, so a tab shown again after a long absence catches up once.
 *  Idempotent; call it from a component mounted on every page (useLiveMatchups). */
export function armResumeRefresh(router: Refresher): void {
  if (typeof window === "undefined") return;
  target = router;
  listen();
}

/** The live stream reconnected after a drop: events sent meanwhile never arrive, so refresh once (coalesced like a live
 *  event; a stream that keeps dropping refreshes at most once per RECONNECT_GAP_MS). Needs a router from
 *  armResumeRefresh or an earlier requestRefresh. */
export function refreshAfterReconnect(): void {
  if (!target || reconnectTimer) return;
  const go = () => {
    reconnectTimer = null;
    lastReconnect = Date.now();
    if (target) requestRefresh(target);
  };
  const wait = lastReconnect + RECONNECT_GAP_MS - Date.now();
  if (wait <= 0) go();
  else reconnectTimer = setTimeout(go, wait);
}
