// Giving back uploaded images the server lost (@/lib/profiles/restore): who may restore what (canRestoreRef,
// restorableUploads), the audit words (restoredWhat), the league each request names (restoreListUrl, restoreSendUrl,
// restoreForOtherLeague), and the browser side (@/lib/profiles/restore-client): the names it accepts, its round of
// sending saved copies back, when it asks again, how it reads a saved copy and its toast. Plus source checks: a missing
// image is answered no-store, both restore routes refuse another league's request, and every action that saves an
// image URL refuses a lost one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  canRestoreRef,
  MAX_UPLOAD_BYTES,
  restorableUploads,
  restoredWhat,
  restoreForOtherLeague,
  restoreListUrl,
  restoreSendUrl,
  type RestoreScope,
  type UploadRef,
} from "@/lib/profiles/images";
import {
  CHECK_EVERY_MS,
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
  type RestoreIo,
} from "@/lib/profiles/restore-client";

const n = (c: string, ext = "png") => `${c.repeat(32)}.${ext}`;

// league L1 has teams t1 (managed by u1, who asks) and t2 (u2); league L2 has teams x1 (u3) and y1 (u1 again). A
// co-commissioner without full powers restores like a manager: only their own images.
const manager: RestoreScope = { userId: "u1", leagueId: "L1", myTeamIds: new Set(["t1", "y1"]), fullPowers: false, ownerIds: new Set(["u1", "u2"]) };
const commish: RestoreScope = { ...manager, fullPowers: true };

const photo = (userId: string): UploadRef => ({ column: "User.avatarUrl", userId, label: userId });
const cover = (userId: string): UploadRef => ({ column: "ManagerProfile.coverUrl", userId, label: userId });
const logo = (teamId: string, leagueId = "L1"): UploadRef => ({ column: "Team.logoUrl", teamId, leagueId, label: teamId });
const leagueLogo = (leagueId = "L1"): UploadRef => ({ column: "League.logoUrl", leagueId, label: leagueId });
const screenshot: UploadRef = { column: "Feedback.screenshotUrl", label: "" };

test("canRestoreRef: a manager restores their own images; other people's need full commissioner powers", () => {
  // a manager (or a co-commissioner without full powers): their own photo, cover and team logo, nothing of another team's
  for (const ref of [photo("u1"), cover("u1"), logo("t1")]) assert.equal(canRestoreRef(ref, manager), true, ref.column);
  for (const ref of [photo("u2"), cover("u2"), logo("t2"), leagueLogo()]) assert.equal(canRestoreRef(ref, manager), false, ref.column);
  // their own team in another league counts (they set its logo from there; their photo is shared by every league),
  // another league's team that isn't theirs doesn't
  assert.equal(canRestoreRef(logo("y1", "L2"), manager), true);
  assert.equal(canRestoreRef(logo("x1", "L2"), manager), false);
  // full powers: every team logo of the active league and those teams' managers' photos (one upload sets both) and the
  // league logo; never another league's team or logo, a photo of someone without a team here, or anyone's cover
  for (const ref of [logo("t2"), photo("u2"), leagueLogo()]) assert.equal(canRestoreRef(ref, commish), true, ref.column);
  for (const ref of [logo("x1", "L2"), photo("u3"), cover("u2"), leagueLogo("L2")]) assert.equal(canRestoreRef(ref, commish), false, ref.column);
  // nobody restores a feedback screenshot
  assert.equal(canRestoreRef(screenshot, commish), false);
});

test("restorableUploads: a name is restorable only when every row pointing at it is one the user could set", () => {
  const MINE = n("1");
  const THEIRS = n("2", "jpg");
  const COVERED = n("3", "webp");
  const TWO_LEAGUES = n("4");
  const IN_FEEDBACK = n("5", "gif");
  const LEAGUE = n("6");
  const UNUSED = n("7");
  const MINE_TWICE = n("8", "jpg");
  const refs = new Map<string, UploadRef[]>([
    [MINE, [photo("u1"), logo("t1")]], // a manager's one upload: their photo and their team's logo
    [MINE_TWICE, [photo("u1"), logo("y1", "L2")]], // their photo, and their team's logo in their other league
    [THEIRS, [logo("t2"), photo("u2")]], // another team's logo and its manager's photo
    // u1 pointed their own cover at t2's lost logo: that doesn't make it u1's to fill in (with full powers, which
    // cover t2's logo anyway, it is)
    [COVERED, [cover("u1"), logo("t2")]],
    [TWO_LEAGUES, [logo("t2"), logo("x1", "L2")]],
    [IN_FEEDBACK, [photo("u1"), screenshot]],
    [LEAGUE, [leagueLogo()]],
    [UNUSED, []],
    ["../../etc/passwd", [photo("u1")]],
  ]);
  assert.deepEqual(restorableUploads(refs, manager), [MINE, MINE_TWICE].sort());
  assert.deepEqual(restorableUploads(refs, commish), [MINE, MINE_TWICE, THEIRS, COVERED, LEAGUE].sort());
});

test("restoredWhat names what a restore filled in, for the audit log of the league it ran in", () => {
  const ringers: UploadRef = { column: "Team.logoUrl", teamId: "t", leagueId: "L1", label: "Bell Ringers" };
  const marcus: UploadRef = { column: "User.avatarUrl", userId: "u", label: "Marcus" };
  assert.equal(restoredWhat([ringers, marcus], "L1"), "Bell Ringers logo and Marcus's photo");
  assert.equal(restoredWhat([ringers, ringers], "L1"), "Bell Ringers logo");
  assert.equal(restoredWhat([leagueLogo()], "L1"), "League logo");
  assert.equal(restoredWhat([{ column: "ManagerProfile.coverUrl", userId: "u", label: "Marcus" }], "L1"), "Marcus's cover");
  assert.equal(restoredWhat([ringers, marcus, leagueLogo(), screenshot, cover("Dee")], "L1"), "Bell Ringers logo, Marcus's photo, league logo and 2 more");
  assert.equal(restoredWhat([], "L1"), "An image");
  // another league's team or logo isn't named in this league's log (a manager's photo is also their team's logo there)
  assert.equal(restoredWhat([marcus, logo("y1", "L2"), leagueLogo("L2")], "L1"), "Marcus's photo");
  assert.equal(restoredWhat([logo("y1", "L2")], "L1"), "An image");
  assert.equal(restoredWhat([logo("y1", "L2")], "L2"), "Y1 logo");
});

const A = n("a");
const B = n("b", "jpg");
const C = n("c", "webp");
const D = n("d");
const E = n("e", "gif");

test("lostNamesFrom keeps valid upload names once and drops everything else", () => {
  assert.deepEqual(lostNamesFrom({ ok: true, names: [A, A, B, "../x.png", 7, null, `${"a".repeat(32)}.svg`] }), [A, B]);
  assert.deepEqual(lostNamesFrom({ ok: true, names: "nope" }), []);
  assert.deepEqual(lostNamesFrom(null), []);
  assert.deepEqual(lostNamesFrom("x"), []);
});

/** A fake browser: `saved` is what its cache holds; `answers` what the server says to each send (default: stored). */
function fakeIo(saved: Record<string, Blob | null | Error>, answers: Record<string, { status: number; restored: boolean } | Error> = {}) {
  const read: string[] = [];
  const sent: string[] = [];
  const io: RestoreIo = {
    readSaved: async (name) => {
      read.push(name);
      const v = saved[name];
      if (v instanceof Error) throw v;
      return v ?? null;
    },
    send: async (name) => {
      sent.push(name);
      const a = answers[name] ?? { status: 200, restored: true };
      if (a instanceof Error) throw a;
      return a;
    },
  };
  return { io, read, sent };
}
const png = (size = 100) => new Blob([new Uint8Array(size)], { type: "image/png" });

test("restoreFromSaved sends back what this browser has and counts what the server stored", async () => {
  const { io, sent } = fakeIo({ [A]: png(), [B]: null, [C]: png(0), [D]: png(MAX_UPLOAD_BYTES + 1), [E]: png() }, { [E]: { status: 200, restored: false } });
  assert.deepEqual(await restoreFromSaved([A, B, C, D, E], io), { restored: 1, notSaved: 3, failed: 0, cutShort: false });
  // no saved copy, an empty one and an oversized one are never sent (not saved here); one another device restored
  // first counts as neither
  assert.deepEqual(sent, [A, E]);
});

test("restoreFromSaved: a final refusal is skipped, any other failure is counted for a retry", async () => {
  const mixed = fakeIo(
    { [A]: new Error("cache read failed"), [B]: png(), [C]: png(), [D]: png(), [E]: png() },
    { [B]: { status: 403, restored: false }, [C]: new Error("offline"), [D]: { status: 503, restored: false } },
  );
  // a saved copy that can't be read counts as not saved here
  assert.deepEqual(await restoreFromSaved([A, B, C, D, E], mixed.io), { restored: 1, notSaved: 1, failed: 2, cutShort: false });
  assert.deepEqual(mixed.sent, [B, C, D, E]);
  // refusals a later try wouldn't change: empty, not this user's, too big, not the lost image; and stored meanwhile
  for (const status of [400, 403, 413, 415]) {
    const refused = fakeIo({ [A]: png() }, { [A]: { status, restored: false } });
    assert.deepEqual(await restoreFromSaved([A], refused.io), { restored: 0, notSaved: 0, failed: 0, cutShort: false }, `${status} is final`);
  }
  assert.deepEqual(await restoreFromSaved([A], fakeIo({ [A]: png() }, { [A]: { status: 200, restored: false } }).io), { restored: 0, notSaved: 0, failed: 0, cutShort: false });
  // anything else is worth another try: an older server without the route, a timeout, a server error
  for (const status of [404, 408, 500, 502]) {
    const odd = fakeIo({ [A]: png() }, { [A]: { status, restored: false } });
    assert.deepEqual(await restoreFromSaved([A], odd.io), { restored: 0, notSaved: 0, failed: 1, cutShort: false }, `${status} is tried again`);
  }
});

test("restoreFromSaved: signed out, another league opened or rate limited ends the round", async () => {
  for (const status of [401, 409, 429]) {
    const ended = fakeIo({ [A]: png(), [B]: png(), [C]: png() }, { [B]: { status, restored: false } });
    assert.deepEqual(await restoreFromSaved([A, B, C], ended.io), { restored: 1, notSaved: 0, failed: 0, cutShort: true });
    assert.deepEqual(ended.read, [A, B], `${status} ends the round`);
  }
});

test("restore requests name the league the page was rendered for; another league's is refused", () => {
  assert.equal(restoreListUrl("L1"), "/api/upload/restore?league=L1");
  assert.equal(restoreSendUrl(A, "L1"), `/api/upload/restore/${A}?league=L1`);
  assert.equal(restoreListUrl("a b&c"), "/api/upload/restore?league=a%20b%26c");
  assert.equal(restoreForOtherLeague(`http://x${restoreListUrl("L1")}`, "L1"), false);
  assert.equal(restoreForOtherLeague(`http://x${restoreSendUrl(A, "L1")}`, "L2"), true);
  assert.equal(restoreForOtherLeague(restoreListUrl("a b&c"), "a b&c"), false);
  // a request that names no league is taken as the active league's
  assert.equal(restoreForOtherLeague("http://x/api/upload/restore", "L2"), false);
  for (const file of ["src/app/api/upload/restore/route.ts", "src/app/api/upload/restore/[file]/route.ts"]) {
    const route = readFileSync(join(process.cwd(), file), "utf8");
    assert.match(route, /if \(restoreForOtherLeague\(req\.url, ctx\.league\.id\)\) return [^\n]*409/, file);
  }
});

test("restoreFromSaved stops once its signal is aborted", async () => {
  const stop = new AbortController();
  const { io, read } = fakeIo({ [A]: png(), [B]: png() });
  const send = io.send;
  io.send = async (name, image) => {
    const res = await send(name, image);
    stop.abort();
    return res;
  };
  assert.deepEqual(await restoreFromSaved([A, B], io, stop.signal), { restored: 1, notSaved: 0, failed: 0, cutShort: true });
  assert.deepEqual(read, [A]);
  // aborted from the start: nothing is read
  const idle = fakeIo({ [A]: png() });
  assert.deepEqual(await restoreFromSaved([A], idle.io, AbortSignal.abort()), { restored: 0, notSaved: 0, failed: 0, cutShort: true });
  assert.deepEqual(idle.read, []);
});

test("a browser asks again 6 hours after a round that went through and 10 minutes after any other, per user and league", () => {
  const now = 1_000_000;
  // a round that went through, even with images this device didn't have, waits 6 hours
  assert.equal(roundWentThrough({ restored: 0, notSaved: 3, failed: 0, cutShort: false }), true);
  assert.equal(roundWentThrough(null), false);
  assert.equal(nextCheckAt(now, { restored: 2, notSaved: 1, failed: 0, cutShort: false }), now + CHECK_EVERY_MS);
  assert.equal(nextCheckAt(now, { restored: 2, notSaved: 0, failed: 1, cutShort: false }), now + RETRY_AFTER_MS);
  assert.equal(nextCheckAt(now, { restored: 0, notSaved: 0, failed: 0, cutShort: true }), now + RETRY_AFTER_MS);
  assert.equal(nextCheckAt(now, null), now + RETRY_AFTER_MS, "the list itself couldn't be read");
  // due: nothing stored, junk, a time that has passed; not due: a time ahead; due again: a time further ahead than any
  // this sets (the clock was set back)
  for (const stored of [null, "", "soon", String(now - 1), String(now)]) assert.equal(checkDue(stored, now), true, String(stored));
  for (const stored of [String(now + 1), String(now + CHECK_EVERY_MS)]) assert.equal(checkDue(stored, now), false, stored);
  assert.equal(checkDue(String(now + CHECK_EVERY_MS + 1), now), true);
  // a page that finds a short wait pending (another page's round or a retry) looks again then; the 6-hour wait after
  // a round that went through is left to a later visit, and a due check needs no second look
  assert.equal(retryAt(String(now + 1), now), now + 1);
  assert.equal(retryAt(String(now + RETRY_AFTER_MS), now), now + RETRY_AFTER_MS);
  assert.equal(retryAt(String(now + RETRY_AFTER_MS + 1), now), null);
  assert.equal(retryAt(String(now + CHECK_EVERY_MS), now), null);
  for (const stored of [null, "", "soon", String(now - 1), String(now), String(now + CHECK_EVERY_MS + 1)]) assert.equal(retryAt(stored, now), null, String(stored));
  // one stored time per user and league in a browser
  assert.notEqual(restoreCheckKey("u1", "L1"), restoreCheckKey("u1", "L2"));
  assert.notEqual(restoreCheckKey("u1", "L1"), restoreCheckKey("u2", "L1"));
});

test("a saved copy is read from the cache alone where the browser allows it, so a lost image's 404 never replaces it", () => {
  const url = "http://localhost/api/upload/" + A;
  assert.deepEqual({ ...savedCopyInit(true) }, { cache: "only-if-cached", mode: "same-origin", credentials: "same-origin", signal: undefined });
  assert.equal(new Request(url, savedCopyInit(true)).cache, "only-if-cached");
  // only-if-cached is same-origin only: the request can't be built in any other mode
  assert.throws(() => new Request(url, { ...savedCopyInit(true), mode: "cors" }), TypeError);
  assert.deepEqual({ ...savedCopyInit(false) }, { cache: "force-cache", credentials: "same-origin", signal: undefined });
  const stop = new AbortController();
  assert.equal(savedCopyInit(true, stop.signal).signal, stop.signal);
});

test("the toast after a round says how many came back, and how many this device didn't have", () => {
  assert.equal(restoredMessage(0), null);
  assert.equal(restoredMessage(0, 5), null, "a device that had none stays quiet");
  assert.deepEqual(restoredMessage(1), { title: "1 missing photo restored", description: "This device still had it saved, so everyone sees it again." });
  assert.deepEqual(restoredMessage(12), { title: "12 missing photos restored", description: "This device still had them saved, so everyone sees them again." });
  assert.deepEqual(restoredMessage(12, 0), restoredMessage(12));
  assert.deepEqual(restoredMessage(10, 2), {
    title: "10 missing photos restored",
    description: "This device still had them saved, so everyone sees them again. 2 more weren't saved here, so upload those again.",
  });
  assert.deepEqual(restoredMessage(1, 1), {
    title: "1 missing photo restored",
    description: "This device still had it saved, so everyone sees it again. 1 more wasn't saved here, so upload that one again.",
  });
});

test("a missing image is answered no-store, so a restored one shows on the next load", () => {
  const route = readFileSync(join(process.cwd(), "src/app/api/upload/[file]/route.ts"), "utf8");
  assert.match(route, /const NOT_FOUND = \{ status: 404, headers: \{ "cache-control": "no-store" \} \}/);
  assert.equal((route.match(/new Response\("Not found", NOT_FOUND\)/g) ?? []).length, 2);
  assert.match(route, /status: 401, headers: \{ "cache-control": "no-store" \}/);
});

test("every action that saves an image URL refuses one whose image is lost", () => {
  // a new pointer to a lost name would let its author restore their own bytes into whatever else points at it
  const src = readFileSync(join(process.cwd(), "src/lib/profiles/actions.ts"), "utf8");
  const actions = src.split(/(?=^export async function )/m).slice(1);
  const savers = actions.filter((a) => /\b(avatarUrl|coverUrl|logoUrl): (url|d\.url)\b/.test(a));
  assert.deepEqual(
    savers.map((a) => /^export async function (\w+)/.exec(a)?.[1]),
    ["setProfileImageAction", "setTeamLogoAction", "setLeagueLogoAction"],
  );
  for (const a of savers) {
    const name = /^export async function (\w+)/.exec(a)?.[1];
    const writes = [...a.matchAll(/db\.(user|team|league|managerProfile)\.(update|upsert)\(/g)].map((m) => m.index ?? 0);
    const check = a.indexOf("await assertNotLost(");
    assert.ok(check >= 0 && writes.length > 0 && writes.every((at) => at > check), `${name} checks before it saves`);
  }
  const feedback = readFileSync(join(process.cwd(), "src/lib/feedback/actions.ts"), "utf8");
  const check = feedback.indexOf("!(await uploadIsStored(input.screenshotUrl))");
  assert.ok(check >= 0 && check < feedback.indexOf("db.feedback.create("), "sendFeedback checks the screenshot before it saves");
});
