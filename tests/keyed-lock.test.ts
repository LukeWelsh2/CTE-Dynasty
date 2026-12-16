// The per-key promise lock (src/lib/keyed-lock.ts) that keeps one week's stat writes from overlapping: runs of one key
// in call order, one at a time; other keys unaffected; a failure doesn't block the queue; the map empties itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withKeyLock, type LockTails } from "@/lib/keyed-lock";

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test("runs of one key go one at a time, in call order", async () => {
  const tails: LockTails = new Map();
  const log: string[] = [];
  const first = gate();
  const a = withKeyLock(tails, "2030:14:REG", async () => {
    log.push("a start");
    await first.opened;
    log.push("a end");
    return "a";
  });
  const b = withKeyLock(tails, "2030:14:REG", async () => {
    log.push("b");
    return "b";
  });
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(log, ["a start"], "b waits for a");
  first.open();
  assert.deepEqual(await Promise.all([a, b]), ["a", "b"]);
  assert.deepEqual(log, ["a start", "a end", "b"]);
});

test("another key doesn't wait", async () => {
  const tails: LockTails = new Map();
  const held = gate();
  const a = withKeyLock(tails, "2030:14:REG", () => held.opened);
  let other = false;
  await withKeyLock(tails, "2030:15:REG", async () => {
    other = true;
  });
  assert.equal(other, true);
  held.open();
  await a;
});

test("a failed run rejects its own caller only; the next run of the key still goes", async () => {
  const tails: LockTails = new Map();
  const a = withKeyLock(tails, "k", async () => {
    throw new Error("deadlock");
  });
  const b = withKeyLock(tails, "k", async () => "b");
  await assert.rejects(a, /deadlock/);
  assert.equal(await b, "b");
});

test("the map holds a key only while its runs are pending", async () => {
  const tails: LockTails = new Map();
  const held = gate();
  const a = withKeyLock(tails, "k", () => held.opened);
  const b = withKeyLock(tails, "k", async () => undefined);
  assert.equal(tails.size, 1);
  held.open();
  await Promise.all([a, b]);
  await tick();
  assert.equal(tails.size, 0);
  // many weeks over a season: nothing piles up
  for (let w = 1; w <= 18; w++) await withKeyLock(tails, `2030:${w}:REG`, async () => w);
  await tick();
  assert.equal(tails.size, 0);
  // a failure leaves nothing behind either
  await withKeyLock(tails, "k", async () => {
    throw new Error("x");
  }).catch(() => undefined);
  await tick();
  assert.equal(tails.size, 0);
});
