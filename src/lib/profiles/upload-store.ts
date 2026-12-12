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
