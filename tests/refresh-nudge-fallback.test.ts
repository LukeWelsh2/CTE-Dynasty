// The stalled-refresh nudge (@/lib/realtime/refresh) in a browser without a PerformanceObserver: no response end is
// ever reported, so the one check is the fallback, FALLBACK_MS after the refresh was issued. A file of its own: the
// module creates its observer once, on the first refresh (refresh-nudge.test.ts covers the observer).
import { test } from "node:test";
import assert from "node:assert/strict";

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
g.performance = { now: () => now, mark: () => {}, clearMarks: () => {} };
g.window = { localStorage: { getItem: () => null } };
g.document = { visibilityState: "visible", addEventListener: () => {} };
g.location = { href: "https://site.test/scoring", pathname: "/scoring", search: "" };
delete g.PerformanceObserver;

test("without a PerformanceObserver: one nudge at issue + 5 s while the refresh stays parked, none once it landed", async () => {
  assert.equal(typeof PerformanceObserver, "undefined");
  const mod = await import("@/lib/realtime/refresh");
  const nudges: number[] = [];
  mod.registerRefreshNudge(() => nudges.push(now));
  const refreshes: number[] = [];
  const router = { refresh: () => void refreshes.push(now) };
  mod.shellRendered(1);

  mod.requestRefresh(router);
  advance(1000);
  assert.equal(refreshes.length, 1);
  advance(20_000); // React keeps it parked: no shell commit
  assert.deepEqual(
    nudges.map((t) => t - refreshes[0]!),
    [5000],
  );

  // the next refresh lands 2 s after it was issued: the fallback finds the commit and does nothing
  nudges.length = 0;
  mod.requestRefresh(router);
  advance(1000);
  assert.equal(refreshes.length, 2);
  advance(2000);
  mod.shellRendered(2);
  advance(20_000);
  assert.deepEqual(nudges, []);
});

test("restore the clock", () => {
  Date.now = realDateNow;
});
