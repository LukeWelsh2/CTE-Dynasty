// Uploaded images (profile photos, profile covers, team and league logos, feedback screenshots) are stored in the
// database (UploadedImage) so they survive redeploys: every deploy starts a fresh container with an empty disk. Older
// versions saved them to public/uploads; such legacy files (local dev, or a volume mounted there) are still served,
// and are copied into the table the first time they are read (or by the nightly cleanup job). readUpload is the only
// reader of image bytes: every other query here selects names and dates.
import { readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import {
  IMAGE_MIME,
  MAX_UPLOAD_BYTES,
  referencedUploadNames,
  sniffImage,
  UPLOAD_QUOTA,
  UPLOAD_URL_COLUMNS,
  uploadContentType,
  uploadExt,
  uploadNameOf,
  uploadUrl,
  type ImageExt,
  type UploadRef,
  type UploadUrlColumn,
} from "@/lib/profiles/images";

/** Where older versions saved uploads; legacy files are still read from (and deleted in) this folder. */
export function legacyUploadDir() {
  return path.join(process.cwd(), "public", "uploads");
}

/** Store a new upload (its bytes already checked: size, and magic bytes → `ext`). */
export async function saveUpload(name: string, ext: ImageExt, bytes: Uint8Array<ArrayBuffer>, uploadedById: string) {
  // select the name only, so the insert doesn't send the bytes back
  await db.uploadedImage.create({ data: { name, contentType: IMAGE_MIME[ext], size: bytes.byteLength, data: bytes, uploadedById }, select: { name: true } });
}

export type UploadedImageData = { data: Uint8Array<ArrayBuffer>; contentType: string };

/**
 * An upload's bytes and Content-Type, or null when it doesn't exist: the table first, then a legacy file in
 * public/uploads, which is copied into the table on the way (best effort: a failed copy is logged and the image is
 * still served). The caller decides who may see it.
 */
export async function readUpload(name: string): Promise<UploadedImageData | null> {
  const ext = uploadExt(name);
  if (!ext) return null;
  const row = await db.uploadedImage.findUnique({ where: { name }, select: { contentType: true, data: true } });
  if (row) return { data: row.data, contentType: uploadContentType(name, row.contentType) ?? IMAGE_MIME[ext] };
  const file = path.join(legacyUploadDir(), name);
  const data = await readFile(file).then(
    (buf) => new Uint8Array(buf),
    () => null,
  );
  if (!data) return null;
  await storeLegacyUpload(name, ext, data, file).catch((e) => console.warn(`[uploads] could not copy ${name} into the database: ${(e as Error).message}`));
  return { data, contentType: IMAGE_MIME[ext] };
}

/**
 * Copy a legacy file into the table, keeping its file time as createdAt. True when a row was added; false when it
 * isn't an image of its name's type within the size limit, or is already stored (left as it is: idempotent).
 */
async function storeLegacyUpload(name: string, ext: ImageExt, data: Uint8Array<ArrayBuffer>, file: string): Promise<boolean> {
  if (data.byteLength > MAX_UPLOAD_BYTES || sniffImage(data) !== ext) return false;
  const { mtime } = await stat(file);
  // ON CONFLICT DO NOTHING: two first reads at the same time store it once
  const { count } = await db.uploadedImage.createMany({ data: [{ name, contentType: IMAGE_MIME[ext], size: data.byteLength, data, createdAt: mtime }], skipDuplicates: true });
  return count > 0;
}

/** Copy one legacy file from `dir` into the table (see storeLegacyUpload). False when there is no such file or nothing was added. */
export async function copyLegacyUpload(name: string, dir = legacyUploadDir()): Promise<boolean> {
  const ext = uploadExt(name);
  if (!ext) return false;
  const file = path.join(dir, name);
  const data = await readFile(file).then(
    (buf) => new Uint8Array(buf),
    () => null,
  );
  return data ? storeLegacyUpload(name, ext, data, file) : false;
}

/**
 * For each column that can hold an upload URL (UPLOAD_URL_COLUMNS: profile photos, profile covers, team and league
 * logos, feedback screenshots), the values among `urls` it holds, selecting that column only. Typed by the list, so a
 * column added there doesn't compile until it is looked up here.
 */
const COLUMN_LOOKUPS: Record<UploadUrlColumn, (urls: string[]) => Promise<(string | null)[]>> = {
  "User.avatarUrl": (urls) => db.user.findMany({ where: { avatarUrl: { in: urls } }, select: { avatarUrl: true } }).then((rows) => rows.map((r) => r.avatarUrl)),
  "ManagerProfile.coverUrl": (urls) => db.managerProfile.findMany({ where: { coverUrl: { in: urls } }, select: { coverUrl: true } }).then((rows) => rows.map((r) => r.coverUrl)),
  "Team.logoUrl": (urls) => db.team.findMany({ where: { logoUrl: { in: urls } }, select: { logoUrl: true } }).then((rows) => rows.map((r) => r.logoUrl)),
  "League.logoUrl": (urls) => db.league.findMany({ where: { logoUrl: { in: urls } }, select: { logoUrl: true } }).then((rows) => rows.map((r) => r.logoUrl)),
  "Feedback.screenshotUrl": (urls) => db.feedback.findMany({ where: { screenshotUrl: { in: urls } }, select: { screenshotUrl: true } }).then((rows) => rows.map((r) => r.screenshotUrl)),
};

/** Which of these uploads (names) something still uses: any column of UPLOAD_URL_COLUMNS points at it. */
export async function uploadsInUse(names: readonly string[]): Promise<Set<string>> {
  const urls = names.map(uploadUrl);
  if (!urls.length) return new Set();
  const found = await Promise.all(UPLOAD_URL_COLUMNS.map((column) => COLUMN_LOOKUPS[column](urls)));
  return referencedUploadNames(found.flat());
}

/** What an account stored in the last UPLOAD_QUOTA window: how many images, and their total size (sizes only, never the bytes). */
export async function uploadQuotaUsed(userId: string, now = Date.now()): Promise<{ count: number; bytes: number }> {
  const r = await db.uploadedImage.aggregate({
    where: { uploadedById: userId, createdAt: { gte: new Date(now - UPLOAD_QUOTA.windowMs) } },
    _count: { _all: true },
    _sum: { size: true },
  });
  return { count: r._count._all, bytes: r._sum.size ?? 0 };
}

/** Of these upload names, the ones stored nowhere (no table row, no legacy file in `dir`): what readUpload can't serve. Sorted; names only. */
export async function missingUploads(names: readonly string[], dir = legacyUploadDir()): Promise<string[]> {
  const valid = [...new Set(names)].filter((n) => uploadExt(n) !== null);
  if (!valid.length) return [];
  const rows = await db.uploadedImage.findMany({ where: { name: { in: valid } }, select: { name: true } });
  const stored = new Set(rows.map((r) => r.name));
  const missing: string[] = [];
  for (const name of valid) {
    if (stored.has(name)) continue;
    const onDisk = await stat(path.join(dir, name)).then(
      (s) => s.isFile(),
      () => false,
    );
    if (!onDisk) missing.push(name);
  }
  return missing.sort();
}

/**
 * For a save that points a column at an upload URL: true when its image is stored (a row, or a legacy file). The
 * profile, logo and feedback actions refuse to point at a lost image: a restore (@/lib/profiles/restore) lets whoever
 * could set every row pointing at it fill it in, so a new pointer to a lost name must not be possible.
 */
export async function uploadIsStored(url: string): Promise<boolean> {
  const name = uploadNameOf(url);
  return name !== null && (await missingUploads([name])).length === 0;
}

const uploadUrlIn = (urls: string[]) => ({ in: urls });

/** The rows of each upload column that point at these URLs, as UploadRefs; typed by UPLOAD_URL_COLUMNS, so a column added there doesn't compile until it is looked up here. */
const REF_LOOKUPS: Record<UploadUrlColumn, (urls: string[]) => Promise<{ url: string | null; ref: UploadRef }[]>> = {
  "User.avatarUrl": (urls) =>
    db.user
      .findMany({ where: { avatarUrl: uploadUrlIn(urls) }, select: { id: true, name: true, avatarUrl: true } })
      .then((rows) => rows.map((r) => ({ url: r.avatarUrl, ref: { column: "User.avatarUrl" as const, userId: r.id, label: r.name } }))),
  "ManagerProfile.coverUrl": (urls) =>
    db.managerProfile
      .findMany({ where: { coverUrl: uploadUrlIn(urls) }, select: { userId: true, coverUrl: true, user: { select: { name: true } } } })
      .then((rows) => rows.map((r) => ({ url: r.coverUrl, ref: { column: "ManagerProfile.coverUrl" as const, userId: r.userId, label: r.user.name } }))),
  "Team.logoUrl": (urls) =>
    db.team
      .findMany({ where: { logoUrl: uploadUrlIn(urls) }, select: { id: true, leagueId: true, name: true, logoUrl: true } })
      .then((rows) => rows.map((r) => ({ url: r.logoUrl, ref: { column: "Team.logoUrl" as const, teamId: r.id, leagueId: r.leagueId, label: r.name } }))),
  "League.logoUrl": (urls) =>
    db.league
      .findMany({ where: { logoUrl: uploadUrlIn(urls) }, select: { id: true, name: true, logoUrl: true } })
      .then((rows) => rows.map((r) => ({ url: r.logoUrl, ref: { column: "League.logoUrl" as const, leagueId: r.id, label: r.name } }))),
  "Feedback.screenshotUrl": (urls) =>
    db.feedback
      .findMany({ where: { screenshotUrl: uploadUrlIn(urls) }, select: { screenshotUrl: true } })
      .then((rows) => rows.map((r) => ({ url: r.screenshotUrl, ref: { column: "Feedback.screenshotUrl" as const, label: "" } }))),
};

/**
 * Every row that points at each of these uploads, in every column of UPLOAD_URL_COLUMNS and every league, with what the
 * restore check needs (canRestoreRef) and a label for the audit log. Names no row points at are left out.
 */
export async function uploadRefs(names: readonly string[]): Promise<Map<string, UploadRef[]>> {
  const out = new Map<string, UploadRef[]>();
  const urls = [...new Set(names)].filter((n) => uploadExt(n) !== null).map(uploadUrl);
  if (!urls.length) return out;
  const found = await Promise.all(UPLOAD_URL_COLUMNS.map((column) => REF_LOOKUPS[column](urls)));
  for (const { url, ref } of found.flat()) {
    const name = uploadNameOf(url);
    if (!name) continue;
    const list = out.get(name);
    if (list) list.push(ref);
    else out.set(name, [ref]);
  }
  return out;
}

/**
 * Store the bytes a browser sent back for a lost upload, under its old name (@/lib/profiles/restore), and its audit row
 * in the same transaction. True when stored; false when it is stored already (another device was first): a stored
 * image is never replaced. Restored rows carry no uploader, so they don't count toward anyone's daily upload quota
 * (they add no new image: the name was already in use); the audit row names who restored it. The caller has checked
 * who may restore it and that the bytes are an image of the name's type within the size limit.
 */
export async function restoreUpload(
  name: string,
  ext: ImageExt,
  bytes: Uint8Array<ArrayBuffer>,
  audit: { leagueId: string; actorId: string; summary: string },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    // ON CONFLICT DO NOTHING; select nothing back, so the insert doesn't return the bytes
    const { count } = await tx.uploadedImage.createMany({ data: [{ name, contentType: IMAGE_MIME[ext], size: bytes.byteLength, data: bytes, uploadedById: null }], skipDuplicates: true });
    if (count === 0) return false;
    await tx.auditLog.create({
      data: { leagueId: audit.leagueId, actorId: audit.actorId, action: "upload.restore", targetType: "upload", targetId: name, details: { summary: audit.summary, size: bytes.byteLength } },
    });
    return true;
  });
}

/** Delete an upload wherever it is kept: its table row and any legacy file in `dir`. */
export async function deleteUpload(name: string, dir = legacyUploadDir()) {
  if (!uploadExt(name)) return;
  await db.uploadedImage.deleteMany({ where: { name } });
  await unlink(path.join(dir, name)).catch(() => null);
}

/** Delete a replaced or removed upload once nothing references it any more. True when it was deleted. */
export async function deleteUploadIfUnused(url: string | null | undefined): Promise<boolean> {
  const name = uploadNameOf(url);
  if (!name || (await uploadsInUse([name])).size > 0) return false;
  await deleteUpload(name);
  return true;
}
