// Uploaded images stored in the database: the pure helpers behind POST / GET /api/upload, removeUnusedUpload and the
// cleanup job (upload names, served Content-Type, the columns that reference uploads, which uploads are referenced,
// which are old enough to sweep, the daily quota, the capped body read), and the recap pages' current team logos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  IMAGE_MIME,
  isUploadUrl,
  readCapped,
  referencedUploadNames,
  sniffImage,
  UPLOAD_QUOTA,
  UPLOAD_URL_COLUMNS,
  uploadContentType,
  uploadExt,
  uploadNameOf,
  uploadsOldEnough,
  uploadUrl,
  withinUploadQuota,
} from "@/lib/profiles/images";
import { withLiveLogos, type RecapTeam } from "@/lib/recap/types";

const A = `${"a".repeat(32)}.png`;
const B = `${"0123456789abcdef".repeat(2)}.jpg`;
const C = `${"f".repeat(32)}.webp`;
const D = `${"1".repeat(32)}.gif`;

test("uploadNameOf takes the stored name out of an upload URL and nothing else", () => {
  assert.equal(uploadNameOf(uploadUrl(A)), A);
  assert.equal(uploadNameOf(`/api/upload/${B}`), B);
  for (const bad of [
    null,
    undefined,
    "",
    A, // a bare name is not a URL
    `/api/upload/${A}?v=2`,
    `/api/upload/${A}#x`,
    `/api/upload/../${A}`,
    `/api/upload/x/${A}`,
    `https://img.example.com/api/upload/${A}`,
    `/api/upload/${"A".repeat(32)}.png`, // upper-case hex
    `/api/upload/${"a".repeat(31)}.png`,
    `/api/upload/${"a".repeat(32)}.jpeg`,
    `/api/upload/${"a".repeat(32)}.svg`,
    `/api/upload/${"a".repeat(32)}.png.html`,
  ]) {
    assert.equal(uploadNameOf(bad), null, String(bad));
    assert.equal(isUploadUrl(bad), false, String(bad));
  }
});

test("uploadExt reads the type from a valid name only", () => {
  assert.equal(uploadExt(A), "png");
  assert.equal(uploadExt(B), "jpg");
  assert.equal(uploadExt(C), "webp");
  assert.equal(uploadExt(D), "gif");
  assert.equal(uploadExt("../etc/passwd"), null);
  assert.equal(uploadExt(`${"a".repeat(32)}.svg`), null);
  assert.equal(uploadExt(`x${A}`), null);
});

test("uploadContentType: the stored image type, else the name's extension, never anything else", () => {
  assert.equal(uploadContentType(A), "image/png");
  assert.equal(uploadContentType(B, null), "image/jpeg");
  assert.equal(uploadContentType(C, "image/webp"), "image/webp");
  // a stored type is used only when it is one of the four image types
  assert.equal(uploadContentType(A, "image/gif"), "image/gif");
  for (const odd of ["text/html", "image/svg+xml", "application/octet-stream", "IMAGE/PNG", "image/png; charset=utf-8", ""]) {
    assert.equal(uploadContentType(A, odd), "image/png", odd);
  }
  // not an upload name: no type at all
  assert.equal(uploadContentType("evil.html", "image/png"), null);
  assert.equal(uploadContentType(`${"a".repeat(32)}.svg`), null);
});

test("a sniffed upload's name and served type agree", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const ext = sniffImage(png);
  assert.equal(ext, "png");
  const name = `${"9".repeat(32)}.${ext}`;
  assert.equal(uploadNameOf(uploadUrl(name)), name);
  assert.equal(uploadContentType(name, IMAGE_MIME[ext!]), "image/png");
});

test("referencedUploadNames collects the uploads the image columns point at", () => {
  const used = referencedUploadNames([
    uploadUrl(A), // a profile photo …
    uploadUrl(A), // … that is also its manager's team logo
    null, // no cover
    undefined,
    uploadUrl(B), // a league logo
    "https://sleepercdn.com/avatars/abc", // not ours
    `/api/upload/${C}?x=1`, // not a stored upload URL
    "",
  ]);
  assert.deepEqual([...used].sort(), [A, B].sort());
  assert.equal(referencedUploadNames([]).size, 0);
  assert.equal(referencedUploadNames([null, undefined, "nope"]).size, 0);
});

test("uploadsOldEnough keeps young uploads and counts a name from its newest copy", () => {
  const now = Date.parse("2026-03-01T12:00:00Z");
  const hour = 3600_000;
  const day = 24 * hour;
  const items = [
    { name: A, at: now - 3 * day }, // old table row
    { name: B, at: now - 2 * hour }, // uploaded two hours ago: maybe about to be attached
    { name: C, at: now - 5 * day }, // legacy file …
    { name: C, at: now - 1 * hour }, // … copied into the table an hour ago: its row is new
    { name: D, at: now - day }, // exactly the minimum age
    { name: "../../secrets.png", at: 0 }, // never a candidate
    { name: `${"a".repeat(32)}.svg`, at: 0 },
  ];
  assert.deepEqual(uploadsOldEnough(items, { now, minAgeMs: day }), [A, D].sort());
  // minAgeMs 0 (manual sweep): everything stored up to now, each name once, sorted
  assert.deepEqual(uploadsOldEnough(items, { now, minAgeMs: 0 }), [A, B, C, D].sort());
  // a clock that runs ahead (stored "in the future") is never treated as old
  assert.deepEqual(uploadsOldEnough([{ name: A, at: now + 5_000 }], { now, minAgeMs: 0 }), []);
  // order doesn't matter for duplicates
  assert.deepEqual(uploadsOldEnough([{ name: C, at: now - hour }, { name: C, at: now - 5 * day }], { now, minAgeMs: day }), []);
  // a bad time keeps the upload
  assert.deepEqual(uploadsOldEnough([{ name: A, at: Number.NaN }], { now, minAgeMs: 0 }), []);
  assert.deepEqual(uploadsOldEnough([], { now, minAgeMs: 0 }), []);
});

test("cleanup decision: old and unreferenced uploads go, referenced or young ones stay", () => {
  const now = Date.parse("2026-03-01T12:00:00Z");
  const day = 24 * 3600_000;
  const stored = [
    { name: A, at: now - 10 * day }, // the league logo
    { name: B, at: now - 10 * day }, // abandoned in the image picker
    { name: C, at: now - 10 * day }, // a feedback screenshot
    { name: D, at: now - 60_000 }, // picked a minute ago, not saved yet
  ];
  const old = uploadsOldEnough(stored, { now, minAgeMs: day });
  const used = referencedUploadNames([uploadUrl(A), null, uploadUrl(C), "https://a.espncdn.com/logo.png"]);
  assert.deepEqual(
    old.filter((n) => !used.has(n)),
    [B],
  );
});

test("every image or URL column in the schema is an upload column or one known never to hold an upload", () => {
  // uploadsInUse checks UPLOAD_URL_COLUMNS before an image is deleted: a column missing there would lose its images
  const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");
  const columns: string[] = [];
  for (const m of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    for (const f of m[2]!.matchAll(/^\s*(\w+)\s+String(\?|\[\])?(\s|$)/gm)) {
      if (/(url|image|img|photo|logo|avatar|cover|screenshot|picture|icon|banner)/i.test(f[1]!)) columns.push(`${m[1]}.${f[1]}`);
    }
  }
  // links and news-feed images: never an /api/upload URL
  const NOT_UPLOADS = ["NewsItem.url", "NewsItem.imageUrl", "Notification.url"];
  assert.deepEqual(
    [...columns].sort(),
    [...UPLOAD_URL_COLUMNS, ...NOT_UPLOADS].sort(),
    "a new image or URL column: add it to UPLOAD_URL_COLUMNS (src/lib/profiles/images.ts) or, if it never holds an upload, to NOT_UPLOADS here",
  );
  assert.equal(new Set(UPLOAD_URL_COLUMNS).size, UPLOAD_URL_COLUMNS.length);
});

test("withinUploadQuota: one more upload fits while both the count and the bytes stay within the day's quota", () => {
  const MB = 1024 * 1024;
  const quota = { count: 3, bytes: 5 * MB };
  assert.equal(withinUploadQuota({ count: 0, bytes: 0 }, 2 * MB, quota), true);
  assert.equal(withinUploadQuota({ count: 2, bytes: 3 * MB }, 2 * MB, quota), true); // exactly at both limits
  assert.equal(withinUploadQuota({ count: 3, bytes: 0 }, 1, quota), false); // a fourth image
  assert.equal(withinUploadQuota({ count: 1, bytes: 3 * MB }, 2 * MB + 1, quota), false); // one byte over
  // the early check (before the body is read) uses size 0: refused once the count or the bytes are used up
  assert.equal(withinUploadQuota({ count: 2, bytes: 5 * MB - 1 }, 0, quota), true);
  assert.equal(withinUploadQuota({ count: 2, bytes: 5 * MB + 1 }, 0, quota), false);
  // the default quota is a rolling day, roomy enough for a commissioner setting every team's logo (20 images at the
  // 2 MB maximum) on one evening
  assert.equal(UPLOAD_QUOTA.windowMs, 24 * 3600_000);
  assert.equal(withinUploadQuota({ count: 19, bytes: 19 * 2 * MB }, 2 * MB), true);
});

const streamOf = (...parts: number[][]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(new Uint8Array(p));
      c.close();
    },
  });

test("readCapped joins a body up to the limit and refuses anything longer", async () => {
  assert.deepEqual(await readCapped(streamOf([1, 2, 3], [4], [5, 6, 7]), 7), new Uint8Array([1, 2, 3, 4, 5, 6, 7]));
  assert.equal(await readCapped(streamOf([1, 2, 3], [4], [5, 6, 7]), 6), null);
  assert.deepEqual(await readCapped(streamOf(), 0), new Uint8Array(0));
  assert.deepEqual(await readCapped(null, 10), new Uint8Array(0));
});

test("readCapped stops reading a body that never ends (chunked, no Content-Length) once it passes the limit", async () => {
  let pulled = 0;
  let cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull(c) {
      pulled++;
      c.enqueue(new Uint8Array(1024).fill(7));
    },
    cancel() {
      cancelled = true;
    },
  });
  assert.equal(await readCapped(endless, 4 * 1024), null);
  assert.equal(cancelled, true);
  assert.ok(pulled <= 6, `read ${pulled} chunks of 1 KB for a 4 KB limit`);
});

test("a capped body still parses as the multipart form the image picker sends", async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const fd = new FormData();
  fd.append("file", new Blob([png], { type: "image/png" }), "photo.png");
  const sent = new Response(fd);
  const type = sent.headers.get("content-type") ?? "";
  const body = await readCapped(sent.body, 64 * 1024);
  assert.ok(body);
  const form = await new Response(body, { headers: { "content-type": type } }).formData();
  const file = form.get("file");
  assert.ok(file instanceof Blob);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), png);
  assert.equal(sniffImage(new Uint8Array(await file.arrayBuffer())), "png");
  // the same form with a limit below its size is refused before any parsing
  assert.equal(await readCapped(new Response(fd).body, png.byteLength), null);
});

test("a stored recap shows each team's logo as it is today, the rest as the week was", () => {
  const team = (id: string, logoUrl: string | null): RecapTeam => ({
    id,
    name: `Team ${id.toUpperCase()}`,
    abbrev: id.toUpperCase(),
    logoUrl,
    primaryColor: "#123456",
    secondaryColor: "#654321",
    owner: null,
    record: "3-1",
    rank: 2,
  });
  const stored = { a: team("a", uploadUrl(A)), b: team("b", null), c: team("c", uploadUrl(B)) };
  const live = new Map<string, string | null>([
    ["a", uploadUrl(C)],
    ["b", uploadUrl(D)],
    ["c", null],
  ]);
  const out = withLiveLogos(stored, live);
  assert.equal(out.a!.logoUrl, uploadUrl(C)); // replaced since (the old image is deleted)
  assert.equal(out.b!.logoUrl, uploadUrl(D)); // added since
  assert.equal(out.c!.logoUrl, null); // removed since: the monogram
  assert.equal(out.a!.record, "3-1"); // the snapshot otherwise stays
  assert.equal(out.a!.name, "Team A");
  // a team the league doesn't have any more keeps what the recap stored
  assert.equal(withLiveLogos({ z: team("z", uploadUrl(A)) }, live).z!.logoUrl, uploadUrl(A));
  assert.equal(stored.a.logoUrl, uploadUrl(A)); // the stored content isn't changed
});
