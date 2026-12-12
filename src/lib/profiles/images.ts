// Uploaded images, the pure parts: validation (file type is decided by magic bytes, never by the client's name or
// MIME), upload names and URLs, the columns that reference uploads, the per-account quota, reading a capped request
// body, the Content-Type an upload is served with, and the cleanup's reference and age checks.
// Storage (database + legacy files) is @/lib/profiles/upload-store.

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export type ImageExt = "png" | "jpg" | "webp" | "gif";

export const IMAGE_MIME: Record<ImageExt, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

/** Detect png / jpeg / webp / gif from the first bytes of a file. */
export function sniffImage(bytes: Uint8Array): ImageExt | null {
  const b = bytes;
  const at = (i: number, ...vals: number[]) => vals.every((v, k) => b[i + k] === v);
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (b.length >= 6 && (at(0, 0x47, 0x49, 0x46, 0x38, 0x37, 0x61) || at(0, 0x47, 0x49, 0x46, 0x38, 0x39, 0x61))) return "gif";
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}

/** Stored upload file names: 32 hex chars + a known extension. Anything else is rejected (no path tricks). */
export const UPLOAD_NAME = /^[a-f0-9]{32}\.(png|jpg|webp|gif)$/;

export function uploadUrl(name: string) {
  return `/api/upload/${name}`;
}

/** The stored image name in an upload URL ("/api/upload/<name>" → "<name>"), or null for any other value. */
export function uploadNameOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/^\/api\/upload\/([^/?#]+)$/);
  return m && UPLOAD_NAME.test(m[1]) ? m[1] : null;
}

/** True for URLs this app serves for uploaded images */
export function isUploadUrl(url: string | null | undefined): boolean {
  return uploadNameOf(url) !== null;
}

/**
 * Every column that can hold an upload URL, as "Model.field". uploadsInUse (@/lib/profiles/upload-store) checks each
 * one before an image is deleted, so an image column missing here would lose its images: tests/uploads.test.ts fails
 * until every *Url column in prisma/schema.prisma is listed here or among the columns that never hold an upload.
 */
export const UPLOAD_URL_COLUMNS = ["User.avatarUrl", "ManagerProfile.coverUrl", "Team.logoUrl", "League.logoUrl", "Feedback.screenshotUrl"] as const;
export type UploadUrlColumn = (typeof UPLOAD_URL_COLUMNS)[number];

/**
 * What one account may store in a rolling day. The rate limit in POST /api/upload lives in memory (it starts over on
 * every restart) and an unused upload waits a day for the nightly cleanup, so this is what bounds how much one account
 * can add to the database.
 */
export const UPLOAD_QUOTA = { windowMs: 24 * 3600_000, count: 50, bytes: 50 * 1024 * 1024 } as const;

/** True when one more upload of `size` bytes fits the quota, given what the account stored in the window (`used`). */
export function withinUploadQuota(used: { count: number; bytes: number }, size: number, quota: { count: number; bytes: number } = UPLOAD_QUOTA): boolean {
  return used.count + 1 <= quota.count && used.bytes + size <= quota.bytes;
}

/**
 * A request body in memory, never more than `max` bytes of it: null as soon as it is longer (reading stops there).
 * Unlike a Content-Length check this also holds for a body sent without one (chunked).
 */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (body) {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** The image type in a stored upload name ("<32 hex>.png" → "png"), or null when it isn't one. */
export function uploadExt(name: string): ImageExt | null {
  const m = UPLOAD_NAME.exec(name);
  return m ? (m[1] as ImageExt) : null;
}

const SERVED_TYPES: ReadonlySet<string> = new Set(Object.values(IMAGE_MIME));

/**
 * The Content-Type an upload is served with: its stored type when that is one of the four image types, else the type
 * of its name's extension; null for a name that isn't an upload name. Never a type that came with a request.
 */
export function uploadContentType(name: string, stored?: string | null): string | null {
  const ext = uploadExt(name);
  if (!ext) return null;
  return stored && SERVED_TYPES.has(stored) ? stored : IMAGE_MIME[ext];
}

/**
 * The uploaded images these column values point at (profile photo, cover, team / league logo and feedback screenshot
 * URLs), as a set of names. Nulls, external URLs and anything else that isn't an upload URL are ignored.
 */
export function referencedUploadNames(values: Iterable<string | null | undefined>): Set<string> {
  const names = new Set<string>();
  for (const v of values) {
    const name = uploadNameOf(v);
    if (name) names.add(name);
  }
  return names;
}

/** A stored upload as the cleanup sees it: its name and when it was stored (row createdAt or legacy file time, in ms). */
export type StoredUpload = { name: string; at: number };

/**
 * Names of the uploads stored at least `minAgeMs` before `now`, each once, sorted; names that aren't upload names are
 * skipped. An upload kept twice (a table row and a legacy file) counts from its newer copy, so it never looks older
 * than it is.
 */
export function uploadsOldEnough(items: Iterable<StoredUpload>, opts: { now: number; minAgeMs: number }): string[] {
  const newest = new Map<string, number>();
  for (const { name, at } of items) {
    if (!UPLOAD_NAME.test(name)) continue;
    const prev = newest.get(name);
    newest.set(name, prev === undefined || at > prev ? at : prev);
  }
  return [...newest]
    .filter(([, at]) => opts.now - at >= opts.minAgeMs)
    .map(([name]) => name)
    .sort();
}
