// The shared live refresh (@/lib/realtime/refresh) in a fake browser: a virtual clock and timer queue, a fake
// PerformanceObserver and document.visibilityState. Covers the stalled-refresh nudges (a response's end is reported by
// the observer; a prefetch of the same pathname must not take the watch away from the refresh's own response) and the
// Roster's own throttle (createRefreshThrottle: a tab shown again refreshes once). The module keeps state, so the
// fallback without a PerformanceObserver is in refresh-nudge-fallback.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";

// ── a virtual clock and timer queue (performance.now, Date.now, setTimeout, clearTimeout)
let now = 1_000_000;
type Timer = { id: number; at: number; fn: () => void };
let timers: Timer[] = [];
let nextId = 1;
const g = globalThis as unknown as Record<string, unknown>;
g.setTimeout = (fn: () => void, ms = 0) => {
  const t = { id: nextId++, at: now + Math.max(0, ms), fn };
  timers.push(t);
  return t.id;
};
g.clearTimeout = (id: number) => {
  timers = timers.filter((t) => t.id !== id);
};
const realDateNow = Date.now;
Date.now = () => 1_700_000_000_000 + now;
function advance(ms: number) {
  const end = now + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = timers[0];
    if (!t || t.at > end) break;
    timers.shift();
    now = t.at;
    t.fn();
  }
  now = end;
}

// ── the browser globals refresh.ts reads
const doc = {
  visibilityState: "visible" as "visible" | "hidden",
  handlers: [] as (() => void)[],
  addEventListener(type: string, fn: () => void) {
    if (type === "visibilitychange") this.handlers.push(fn);
  },
};
function setVisible(visible: boolean) {
  doc.visibilityState = visible ? "visible" : "hidden";
  for (const h of doc.handlers) h();
}
type Entry = { name: string; startTime: number };
let observerCb: ((list: { getEntries: () => Entry[] }) => void) | null = null;
g.performance = { now: () => now, mark: () => {}, clearMarks: () => {} };
g.window = { localStorage: { getItem: () => null } };
g.document = doc;
g.location = { href: "https://site.test/scoring?week=5", pathname: "/scoring", search: "?week=5" };
g.PerformanceObserver = class {
  constructor(cb: typeof observerCb) {
    observerCb = cb;
  }
  observe() {}
};
/** the browser reports finished resource entries (at their responseEnd) */
function resourceEnded(...entries: Entry[]) {
  observerCb?.({ getEntries: () => entries });
}
const OWN = (startTime: number) => ({ name: "https://site.test/scoring?week=5&_rsc=own", startTime });
const PREFETCH = (startTime: number) => ({ name: "https://site.test/scoring?week=3&_rsc=pre", startTime });

const nudges: number[] = [];
const refreshes: number[] = [];
const router = { refresh: () => void refreshes.push(now) };
let asOf = 0;

async function load() {
  const mod = await import("@/lib/realtime/refresh");
  mod.registerRefreshNudge(() => nudges.push(now));
  return mod;
}
type Mod = Awaited<ReturnType<typeof load>>;
/** a quiet start: the last refresh landed, every timer ran, nothing recorded */
function quiet(mod: Mod) {
  mod.shellRendered(++asOf);
  advance(30_000);
  nudges.length = 0;
  refreshes.length = 0;
}
/** ask for a refresh and let the shared window pass: the time it was issued */
function issue(mod: Mod): number {
  mod.requestRefresh(router);
  advance(1000);
  assert.equal(refreshes.length, 1, "the refresh was issued after the shared window");
  return refreshes[0]!;
}

test("nudges 250 ms and 1.5 s after the refresh's own response ended, and the fallback at issue + 5 s while it stays parked", async () => {
  const mod = await load();
  quiet(mod);
  const issued = issue(mod);
  advance(2500);
  resourceEnded(OWN(issued + 10));
  const end = now;
  advance(10_000); // React keeps the refresh parked: the test never commits the shell
  assert.deepEqual(
    nudges.map((t) => t - end),
    [250, 1500, 2500],
  );
});

test("entries of another page, or that started before the refresh was issued, schedule nothing", async () => {
  const mod = await load();
  quiet(mod);
  const issued = issue(mod);
  advance(500);
  resourceEnded({ name: "https://site.test/team?_rsc=x", startTime: issued + 5 }, OWN(issued - 50), { name: "https://site.test/scoring", startTime: issued + 5 });
  advance(10_000);
  assert.deepEqual(
    nudges.map((t) => t - issued),
    [5000],
    "only the fallback",
  );
});

test("a prefetch of the same pathname that ends first still leaves nudges for the refresh's own response", async () => {
  const mod = await load();
  quiet(mod);
  const issued = issue(mod);
  advance(400);
  resourceEnded(PREFETCH(issued + 100)); // a ?week= prefetch started after the refresh and ended before its response
  const prefetchEnd = now;
  advance(2100);
  resourceEnded(OWN(issued + 5)); // the refresh's own response, 2.5 s after it was issued; React parks it
  const end = now;
  advance(10_000);
  assert.deepEqual(
    nudges.filter((t) => t <= end).map((t) => t - prefetchEnd),
    [250, 1500],
    "checks after the prefetch (a spurious nudge only costs one tiny render)",
  );
  assert.deepEqual(
    nudges.filter((t) => t > end).map((t) => t - end),
    [250, 1500, 2500],
    "and after the refresh's own response, with the fallback kept",
  );
});

test("one report with several matching entries schedules one set of checks", async () => {
  const mod = await load();
  quiet(mod);
  const issued = issue(mod);
  advance(600);
  resourceEnded(PREFETCH(issued + 100), OWN(issued + 5));
  const end = now;
  advance(10_000);
  assert.deepEqual(
    nudges.map((t) => t - end),
    [250, 1500, 4400],
  );
});

test("no nudge once the shell committed a server render after the refresh was issued", async () => {
  const mod = await load();
  quiet(mod);
  const issued = issue(mod);
  advance(800);
  resourceEnded(PREFETCH(issued + 5));
  advance(100);
  resourceEnded(OWN(issued + 5));
  mod.shellRendered(++asOf); // the refresh landed
  advance(10_000);
  assert.deepEqual(nudges, [], "neither the checks scheduled before the commit nor the fallback nudge");
  // a report after the commit (another prefetch) schedules nothing
  resourceEnded(PREFETCH(issued + 20));
  advance(10_000);
  assert.deepEqual(nudges, []);
  // the same render committed again (a re-render with the same asOf) is not a new commit; a new refresh is watched again
  const next = (() => {
    refreshes.length = 0;
    return issue(mod);
  })();
  mod.shellRendered(asOf);
  advance(2000);
  resourceEnded(OWN(next + 5));
  const end = now;
  advance(10_000);
  assert.deepEqual(
    nudges.map((t) => t - end),
    [250, 1500, 3000],
  );
});

test("nothing while hidden: a refresh asked for while hidden waits for the tab, and a check due while hidden does not nudge", async () => {
  const mod = await load();
  quiet(mod);
  setVisible(false);
  mod.requestRefresh(router);
  advance(10_000);
  assert.deepEqual(refreshes, [], "no refresh while hidden");
  assert.deepEqual(nudges, []);
  setVisible(true); // shown again: the missed refresh runs at once
  assert.deepEqual(refreshes, [now]);
  const issued = now;
  advance(300);
  resourceEnded(OWN(issued + 1));
  setVisible(false); // hidden again before the checks come due
  advance(10_000);
  assert.deepEqual(nudges, [], "no nudge while hidden");
  setVisible(true); // a short absence with nothing missed: no refresh
  assert.equal(refreshes.length, 1);
});

test("throttledRefreshWait: the wait counts the surface's own request and every refresh issued; a later refresh covers the request", async () => {
  const { throttledRefreshWait } = await load();
  const GAP = 15_000;
  assert.equal(throttledRefreshWait(100_000, 100_000, 0, 0, GAP), 0, "nothing recent: at once");
  assert.equal(throttledRefreshWait(100_000, 100_000, 95_000, 0, GAP), 10_000, "its own request 5 s ago");
  assert.equal(throttledRefreshWait(100_000, 100_000, 80_000, 96_000, GAP), 11_000, "a refresh issued for someone else 4 s ago");
  assert.equal(throttledRefreshWait(100_000, 90_000, 80_000, 96_000, GAP), null, "issued after the request: already covered");
  assert.equal(throttledRefreshWait(100_000, 96_000, 80_000, 96_000, GAP), 11_000, "issued in the same millisecond: not counted as covering");
  assert.equal(throttledRefreshWait(200_000, 199_000, 10_000, 20_000, GAP), 0, "never below zero");
});

test("createRefreshThrottle: a tab shown again refreshes once, and the next refresh waits a full gap from that one", async () => {
  const mod = await load();
  quiet(mod);
  const GAP = 15_000;
  const throttle = mod.createRefreshThrottle(GAP, router);
  // shown: the first event refreshes after the shared window
  throttle.ask();
  advance(1000);
  assert.equal(refreshes.length, 1);
  assert.equal(mod.lastRefreshIssuedAt(), Date.now());
  // hidden for a while, an event every 5 s: the throttle's timer fires while hidden (a missed refresh), nothing is issued
  setVisible(false);
  for (let i = 0; i < 10; i++) {
    advance(5000);
    throttle.ask();
  }
  assert.equal(refreshes.length, 1, "no refresh while hidden");
  advance(500);
  setVisible(true);
  assert.equal(refreshes.length, 2, "one refresh as the tab is shown");
  const shown = now;
  // with no event after it, that refresh covers everything the throttle held
  advance(40_000);
  assert.equal(refreshes.length, 2, "no second refresh a few seconds later");
  // events again: the next refresh waits a full gap after the latest one issued
  const before = refreshes.length;
  const issued = refreshes.at(-1)!;
  assert.equal(issued, shown);
  setVisible(false);
  setVisible(true); // a short absence with nothing missed: no refresh
  assert.equal(refreshes.length, before);
  throttle.ask();
  advance(1000);
  assert.equal(refreshes.length, before + 1, "more than a gap after the last refresh: at once (after the shared window)");
  const third = refreshes.at(-1)!;
  for (let i = 0; i < 20; i++) {
    advance(1000);
    throttle.ask();
  }
  assert.equal(refreshes.length, before + 2, "one more refresh during 20 s of events");
  assert.ok(refreshes.at(-1)! - third >= GAP, `${refreshes.at(-1)! - third} ms after the previous refresh`);
  throttle.cancel();
  advance(60_000);
  assert.equal(refreshes.length, before + 2, "cancelled: the pending request is dropped");
});

test("createRefreshThrottle: a refresh issued for another listener after the event covers it", async () => {
  const mod = await load();
  quiet(mod);
  const throttle = mod.createRefreshThrottle(15_000, router);
  throttle.ask();
  advance(1000);
  assert.equal(refreshes.length, 1);
  advance(3000);
  throttle.ask(); // waits for the gap
  advance(500);
  mod.requestRefresh(router); // another listener (a scores.refresh) asks meanwhile
  advance(2000);
  assert.equal(refreshes.length, 2, "the other listener's refresh");
  advance(30_000);
  assert.equal(refreshes.length, 2, "the throttle's pending request was covered by it");
  throttle.cancel();
});

test("restore the clock", () => {
  Date.now = realDateNow;
});
