// Deletes uploaded images that nothing references any more (abandoned uploads: picked in the image picker but never
// saved, or left behind by a failed save or a deleted user, team, league or feedback report). Sweeps the database
// (UploadedImage, read by name and date only, never the bytes) and legacy files an older version saved in
// public/uploads. In use means a profile photo, profile cover, team or league logo or feedback screenshot points at
// it (uploadsInUse). Uploads younger than `minAgeMs` are kept so one that is about to be attached is never removed.
// Legacy files that stay are copied into the database, so they outlive the disk even if nobody opens them first.
// Safe to run repeatedly.
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { UPLOAD_NAME, uploadsOldEnough, type StoredUpload } from "@/lib/profiles/images";
import { copyLegacyUpload, deleteUpload, legacyUploadDir, uploadsInUse } from "@/lib/profiles/upload-store";

/** Legacy upload files in `dir` with their file times (none when the folder is missing). */
async function legacyFiles(dir: string): Promise<StoredUpload[]> {
  const names = await readdir(dir).then(
    (all) => all.filter((n) => UPLOAD_NAME.test(n)),
    () => [] as string[],
  );
  const files: StoredUpload[] = [];
  for (const name of names) {
    const s = await stat(path.join(dir, name)).catch(() => null);
    if (s?.isFile()) files.push({ name, at: s.mtimeMs });
  }
  return files;
}

export async function cleanupOrphanUploads(opts: { minAgeMs?: number; now?: number; dir?: string } = {}): Promise<string> {
  const dir = opts.dir ?? legacyUploadDir();
  const now = opts.now ?? Date.now();
  const minAgeMs = opts.minAgeMs ?? 24 * 3600_000;
  const rows = await db.uploadedImage.findMany({ select: { name: true, createdAt: true } });
  const files = await legacyFiles(dir);
  const stored = new Set(rows.map((r) => r.name));
  const total = new Set([...stored, ...files.map((f) => f.name)]).size;
  if (!total) return "no uploads";

  const old = uploadsOldEnough([...rows.map((r) => ({ name: r.name, at: r.createdAt.getTime() })), ...files], { now, minAgeMs });
  const removed = new Set<string>();
  if (old.length) {
    const used = await uploadsInUse(old);
    for (const name of old) {
      if (used.has(name)) continue;
      await deleteUpload(name, dir).then(
        () => removed.add(name),
        (e) => console.warn(`[uploads] could not delete ${name}: ${(e as Error).message}`),
      );
    }
  }

  let copied = 0;
  for (const f of files) {
    if (stored.has(f.name) || removed.has(f.name)) continue;
    if (await copyLegacyUpload(f.name, dir).catch(() => false)) copied++;
  }
  const parts = [`uploads: ${total}`, old.length ? `orphans removed: ${removed.size}` : "none old enough to check"];
  if (copied) parts.push(`legacy files copied to the database: ${copied}`);
  return parts.join(", ");
}
