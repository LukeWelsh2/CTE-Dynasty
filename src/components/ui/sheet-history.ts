// Open-sheet registry and "browser Back closes the top sheet" (design system v4 §8, plan S1-B history contract).
//
// Every kit `Modal` registers here while it is open. A module-level singleton, installed on first use (no provider):
// it keeps the stack of open sheets (Escape and the focus trap act on the top one only), locks page scroll while any
// sheet is up, sets `html.sheet-open` (the toaster sits lower then) and keeps each sheet as one browser-history entry.
//
// History contract (sheets are used on ~76 pages, several of which navigate or router.refresh() from a confirm, so this
// must never move the user to another page on its own):
//  1. Open: `history.pushState({ ...history.state, cteSheet: { id, idx }, … }, "")` with NO URL argument. Spreading the
//     state keeps Next's internal keys (`__NA`, the tree); with them and no URL, Next 15's patched pushState passes the
//     call straight through and does not navigate. The entry below gets an idx (replaceState) the first time.
//  2. Back while a sheet is open: the popstate closes the top sheet. No other history call — unless its owner refuses
//     to close (a save in flight keeps it open): then, a frame later, the sheet's marker is pushed again
//     (`sheetMarkerState`), so the next Back is still the sheet's and never navigates under it.
//  3. Close from the UI (×, scrim, swipe, Escape, a confirm that stays on the page): never history.back(). The current
//     entry is marked dead instead: `replaceState({ ...history.state, cteSheet: null, cteDead: true }, "")`. Nothing
//     navigates, so a router.refresh() / router.push() the page runs in the same tick cannot race it.
//  4. Close caused by a route change (the confirm navigated): nothing is written. The marker left under the new page is
//     "stale" (its sheet is not open).
//  5. One popstate listener passes over dead and stale entries: a Back or Forward that lands on one keeps travelling the
//     same way (direction from idx), and a Back from a dead / stale entry onto the page it sat on keeps going too — so
//     one Back from a new page reaches the previous page, and no Back press is ever a dead press.
//  6. The decision is the pure `sheetHistoryStep()` below (unit-tested in tests/ui-kit.test.ts).
//
// Next rewrites the current entry's state after router.refresh(), a server action or a navigation
// (`replaceState({ __NA, tree }, "", url)` without the custom keys). The wrapper installed here carries our keys
// across those writes (all of them when the URL is unchanged; only the position `cteIdx` when it changes) and stamps a
// position on entries Next pushes, so the markers and directions above survive. A sheet opened on an entry Next does
// not own (no `__NA`, e.g. after a plain `#hash` link) registers without history: Back then behaves as it always did.

/** One step for the popstate handler. */
export type SheetHistoryStep = "close-top" | "skip-back" | "skip-forward" | "none";

type Rec = Record<string, unknown>;
const rec = (s: unknown): Rec | null => (s && typeof s === "object" ? (s as Rec) : null);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** The entry's position in this tab's history (set by this module; undefined on entries it never saw). */
export function historyIdx(state: unknown): number | undefined {
  return num(rec(state)?.cteIdx);
}
/** The sheet id an entry is the marker of, if any. */
export function historySheetId(state: unknown): string | undefined {
  const m = rec(rec(state)?.cteSheet);
  return typeof m?.id === "string" ? m.id : undefined;
}
function isDead(state: unknown): boolean {
  return rec(state)?.cteDead === true;
}
/** The position of the page entry a sheet chain sits on (kept on markers and dead entries). */
function baseIdx(state: unknown): number | undefined {
  return num(rec(state)?.cteBase);
}

/**
 * What to do when the browser lands on `arrivedState`, coming from `leftState` (the entry the press started on), with
 * `openSheetIds` open (bottom → top).
 * - `close-top`: a Back that leaves an open sheet's marker, or lands on one (from a dead entry above it), closes the top
 *   sheet.
 * - `skip-back` / `skip-forward`: the entry is dead or a stale marker (its sheet is not open), so keep going the same
 *   way; and a Back from a dead / stale entry onto the page entry its sheets sat on (the same screen) keeps going back.
 * - `none`: a normal entry.
 * Direction comes from `cteIdx`; when either side has none it is taken as Back (the entry under a marker always has
 * one, so a Forward onto a marker always knows its direction).
 */
export function sheetHistoryStep(leftState: unknown, arrivedState: unknown, openSheetIds: readonly string[]): SheetHistoryStep {
  const open = new Set(openSheetIds);
  const li = historyIdx(leftState);
  const ai = historyIdx(arrivedState);
  const back = li === undefined || ai === undefined ? true : ai < li;
  const leftSheet = historySheetId(leftState);
  const arrivedSheet = historySheetId(arrivedState);

  if (back && open.size > 0 && ((leftSheet !== undefined && open.has(leftSheet)) || (arrivedSheet !== undefined && open.has(arrivedSheet)))) {
    return "close-top";
  }
  const arrivedPassable = isDead(arrivedState) || (arrivedSheet !== undefined && !open.has(arrivedSheet));
  if (arrivedPassable) return back ? "skip-back" : "skip-forward";
  const leftPassable = isDead(leftState) || (leftSheet !== undefined && !open.has(leftSheet));
  if (back && leftPassable && arrivedSheet === undefined && ai !== undefined && ai === baseIdx(leftState)) return "skip-back";
  return "none";
}

const KEYS_SAME_PAGE = ["cteSheet", "cteDead", "cteBase"] as const;

/**
 * The state to write when someone else (Next) replaces the current entry: our keys the new data lacks are carried
 * over — the position always (it is the same entry), the marker keys only when the URL is unchanged (a different URL
 * makes it a different page). Data that is not a plain object is left alone.
 */
export function carryHistoryKeys(data: unknown, current: unknown, sameUrl: boolean): unknown {
  const d = rec(data);
  const c = rec(current);
  if (!d || !c || Array.isArray(data)) return data;
  let extra: Rec | null = null;
  const take = (k: string) => {
    if (!(k in d) && k in c) (extra ??= {})[k] = c[k];
  };
  take("cteIdx");
  if (sameUrl) for (const k of KEYS_SAME_PAGE) take(k);
  return extra ? { ...d, ...(extra as Rec) } : data;
}

/**
 * The history state that makes `current` (the entry a sheet sits on) the sheet's marker one step above it: the next
 * position, the sheet id, and the page entry the sheet chain sits on (kept from `current` when it is itself a marker
 * of a sheet below).
 */
export function sheetMarkerState(current: unknown, id: string): Record<string, unknown> {
  const st = rec(current) ?? {};
  const base = historyIdx(st) ?? 0;
  const chainBase = historySheetId(st) !== undefined ? (baseIdx(st) ?? base) : base;
  const idx = base + 1;
  return { ...st, cteIdx: idx, cteSheet: { id, idx }, cteDead: false, cteBase: chainBase };
}

// ───────── The runtime singleton (browser only) ─────────

type OpenSheet = { id: string; close: () => void; isOpen: () => boolean; viaHistory: boolean; released: boolean };
export type SheetHandle = { id: string; release: () => void; isTop: () => boolean };

type Controller = {
  stack: OpenSheet[];
  dispose: () => void;
};

const GLOBAL_KEY = "__cteSheetHistory";
let ctl: (Controller & { disposed: boolean }) | null = null;

let tracked: unknown = null; // the state of the entry we are on, as last seen
let chainOrigin: { state: unknown; until: number } | null = null; // the entry a skip chain started from
let pendingSkip: { run: () => void; timer: ReturnType<typeof setTimeout> } | null = null;
let savedOverflow: string | null = null;
let ownWrite = false; // our own replaceState calls (they spread `__NA` too, but are not Next committing a traverse)
let seq = 0;

const canUseHistory = () => typeof window !== "undefined" && typeof window.history?.pushState === "function";
const isNextEntry = (s: unknown) => !!rec(s)?.__NA;
const newId = () => `s${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function sameHref(url: string | URL | null | undefined): boolean {
  if (url == null || url === "") return true;
  try {
    return new URL(String(url), window.location.href).href === window.location.href;
  } catch {
    return false;
  }
}

function controller() {
  if (ctl && !ctl.disposed) return ctl;
  const w = window as unknown as Record<string, unknown>;
  // A hot reload re-evaluates this module: retire the previous instance so only one listener acts on popstate.
  (w[GLOBAL_KEY] as Controller | undefined)?.dispose();
  const me: Controller & { disposed: boolean } = { stack: [], disposed: false, dispose: () => undefined };
  const h = window.history;
  const origPush = h.pushState;
  const origReplace = h.replaceState;

  const push: History["pushState"] = function (data, unused, url) {
    let next = data;
    if (!me.disposed) {
      try {
        // stamp a position on the entries Next pushes (navigations), so Back / Forward over markers knows its direction
        const d = rec(data);
        const ci = historyIdx(h.state);
        if (d && d.__NA && !("cteIdx" in d) && ci !== undefined) next = { ...d, cteIdx: ci + 1 };
      } catch {}
    }
    origPush.call(h, next, unused, url);
    if (!me.disposed) tracked = h.state;
  };
  const replace: History["replaceState"] = function (data, unused, url) {
    let next = data;
    let fromNext = false;
    if (!me.disposed) {
      try {
        fromNext = !ownWrite && !!rec(data)?.__NA;
        next = carryHistoryKeys(data, h.state, sameHref(url));
      } catch {}
    }
    origReplace.call(h, next, unused, url);
    if (me.disposed) return;
    tracked = h.state;
    // Next has committed the entry it just traversed to: a pending skip can go now without racing its writes
    if (fromNext && pendingSkip) {
      const p = pendingSkip;
      clearTimeout(p.timer);
      setTimeout(p.run, 0);
    }
  };
  h.pushState = push;
  h.replaceState = replace;

  const onPopState = (e: PopStateEvent) => {
    if (me.disposed) return;
    const arrived = e.state;
    const origin = chainOrigin && Date.now() < chainOrigin.until ? chainOrigin.state : tracked;
    chainOrigin = null;
    tracked = arrived;
    if (pendingSkip) {
      clearTimeout(pendingSkip.timer);
      pendingSkip = null;
    }
    const historySheets = me.stack.filter((s) => s.viaHistory);
    const step = sheetHistoryStep(
      origin,
      arrived,
      historySheets.map((s) => s.id),
    );
    if (step === "close-top") {
      const top = historySheets[historySheets.length - 1];
      if (top) {
        // ask the owner; it releases the sheet when it closes (the entry under the marker is current now, so release
        // writes nothing). An owner that refuses (`onClose={() => !pending && …}`) keeps it open: once React has had
        // two frames to commit, put the marker back so Back stays inside the sheet (scroll lock, Escape and the focus
        // trap never left the stack).
        top.close();
        const at = arrived;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (me.disposed || top.released || !top.isOpen() || !me.stack.includes(top)) return;
            const now = h.state;
            if (historyIdx(now) !== historyIdx(at) || historySheetId(now) !== historySheetId(at)) return; // moved on
            try {
              h.pushState(sheetMarkerState(now, top.id), "");
            } catch {}
          }),
        );
      }
    } else if (step === "skip-back" || step === "skip-forward") {
      const dir = step === "skip-back" ? -1 : 1;
      const run = () => {
        if (pendingSkip?.run !== run) return;
        pendingSkip = null;
        // only from the entry we landed on (a second quick press may already have moved on)
        const now = h.state;
        if (historyIdx(now) !== historyIdx(arrived) || historySheetId(now) !== historySheetId(arrived) || isDead(now) !== isDead(arrived)) return;
        chainOrigin = { state: origin, until: Date.now() + 1000 };
        if (dir < 0) h.back();
        else h.forward();
      };
      // wait for Next to commit its traverse to this entry (its replaceState above), with a fallback
      pendingSkip = { run, timer: setTimeout(run, 400) };
    }
  };
  const onHashChange = () => {
    if (!me.disposed) tracked = h.state;
  };
  window.addEventListener("popstate", onPopState);
  window.addEventListener("hashchange", onHashChange);

  me.dispose = () => {
    me.disposed = true;
    window.removeEventListener("popstate", onPopState);
    window.removeEventListener("hashchange", onHashChange);
    // the wrappers stay in the chain (Next may have wrapped them) but pass calls straight through once disposed
  };
  w[GLOBAL_KEY] = me;
  tracked = h.state;
  ctl = me;
  return me;
}

function ownReplace(data: Rec) {
  ownWrite = true;
  try {
    window.history.replaceState(data, "");
  } finally {
    ownWrite = false;
  }
}

/**
 * Install the singleton now (it is otherwise installed when the first sheet opens). The app toaster, mounted on every
 * page, calls this so dead / stale entries are passed over even after a reload, before any sheet opens.
 */
export function installSheetHistory(): void {
  if (canUseHistory()) controller();
}

function syncDocument(stack: OpenSheet[]) {
  if (typeof document === "undefined") return;
  const any = stack.length > 0;
  document.documentElement.classList.toggle("sheet-open", any);
  if (any && savedOverflow === null) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  } else if (!any && savedOverflow !== null) {
    document.body.style.overflow = savedOverflow;
    savedOverflow = null;
  }
}

function remove(entry: OpenSheet): boolean {
  const c = ctl;
  if (!c) return false;
  const i = c.stack.indexOf(entry);
  if (i === -1) return false;
  c.stack.splice(i, 1);
  syncDocument(c.stack);
  return true;
}

/**
 * Register an open sheet. `close` is called when browser Back closes it; `isOpen` says whether the owner still shows it
 * (a Back its owner refused gets the marker back). Call `release()` when the sheet closes (by Back, the UI or a route
 * change) or unmounts; it marks the sheet's history entry dead only when that entry is still the current one (a close
 * that stays on the page).
 */
export function openSheet(close: () => void, isOpen: () => boolean = () => true): SheetHandle {
  const id = newId();
  const entry: OpenSheet = { id, close, isOpen, viaHistory: false, released: false };
  if (!canUseHistory()) {
    return { id, release: () => undefined, isTop: () => true };
  }
  const c = controller();
  const h = window.history;
  try {
    const st = h.state;
    if (isNextEntry(st)) {
      const sid = historySheetId(st);
      const openHere = sid !== undefined && c.stack.some((s) => s.viaHistory && s.id === sid);
      if (isDead(st) || (sid !== undefined && !openHere)) {
        // a dead / stale entry is passed over anyway: the new sheet takes its place instead of stacking another
        const idx = historyIdx(st) ?? 1;
        ownReplace({ ...(st as Rec), cteIdx: idx, cteSheet: { id, idx }, cteDead: false, cteBase: baseIdx(st) ?? idx - 1 });
      } else {
        if (historyIdx(st) === undefined) ownReplace({ ...(st as Rec), cteIdx: 0 });
        // a sheet opened from another sheet keeps the chain's page entry as its base
        h.pushState(sheetMarkerState(h.state, id), "");
      }
      entry.viaHistory = true;
    }
  } catch {
    entry.viaHistory = false;
  }
  c.stack.push(entry);
  syncDocument(c.stack);
  return {
    id,
    isTop: () => c.stack[c.stack.length - 1] === entry,
    release: () => {
      entry.released = true;
      if (!remove(entry) || !entry.viaHistory) return;
      try {
        const st = h.state;
        if (historySheetId(st) === id) ownReplace({ ...(st as Rec), cteSheet: null, cteDead: true });
      } catch {}
    },
  };
}
