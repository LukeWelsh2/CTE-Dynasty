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

type Refresher = { refresh: () => void };

const WINDOW_MS = 1000;
const MIN_GAP_MS = 2000;
const RESUME_MS = 60_000;
const RECONNECT_GAP_MS = 30_000;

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

function run() {
  timer = null;
  if (!target) return;
  if (isHidden()) {
    missed = true;
    return;
  }
  last = Date.now();
  target.refresh();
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
