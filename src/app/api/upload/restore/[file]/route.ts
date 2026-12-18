// POST /api/upload/restore/<name>?league=<id> (body: the image's bytes) → { ok, restored }
// Gives back an uploaded image the server lost (@/lib/profiles/restore), from a browser that still has it saved: only
// an image that is stored nowhere and that every row pointing at is one this user may fill in (restoreCheck; 409 when
// ?league= names another league than the session's active one, switched in another tab mid-round). The checks
// of POST /api/upload apply (≤ 2 MB, magic bytes, a rate limit), and the bytes must be the image type its name says; no
// daily quota, since a restore adds no new image (the name is already in use). Stored under the same name, so every
// page that points at it shows it again; a stored image is never replaced (restored: false when another device was
// first). Audit-logged with what it filled in, in the same transaction.
import { getLeagueContextOrNull } from "@/lib/league";
import { RateLimiter, sharedLimiter } from "@/lib/chat/rate-limit";
import { MAX_UPLOAD_BYTES, readCapped, restoreForOtherLeague, restoredWhat, sniffImage, uploadExt } from "@/lib/profiles/images";
import { missingUploads, restoreUpload } from "@/lib/profiles/upload-store";
import { restoreCheck } from "@/lib/profiles/restore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// no minimum gap (UploadRestorer sends a league's images one after another), at most 60 in 10 minutes
const limiter = () => sharedLimiter("upload-restore", () => new RateLimiter(0, { count: 60, windowMs: 10 * 60_000 }));

const NO_STORE = { "cache-control": "no-store" };
const TOO_BIG = "Images must be 2 MB or smaller.";

function err(error: string, status: number) {
  return Response.json({ ok: false, error }, { status, headers: NO_STORE });
}

export async function POST(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const ext = uploadExt(file);
  if (!ext) return err("Not found", 404);
  const ctx = await getLeagueContextOrNull();
  if (!ctx) return err("Sign in to restore images.", 401);
  if (restoreForOtherLeague(req.url, ctx.league.id)) return err("Another league is open. Try again.", 409);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) return err(TOO_BIG, 413);
  if (!limiter().check(ctx.user.id).ok) return err("Too many images at once. Try again in a few minutes.", 429);

  let summary: string;
  try {
    const check = await restoreCheck(ctx);
    if (!check.restorable.includes(file)) return err("That image isn't one you can restore.", 403);
    if ((await missingUploads([file])).length === 0) return Response.json({ ok: true, restored: false }, { headers: NO_STORE });
    summary = restoredWhat(check.refs.get(file) ?? [], ctx.league.id);
  } catch (e) {
    console.error("[upload] could not check an image to restore:", (e as Error).message);
    return err("Couldn't restore the image. Try again.", 500);
  }

  let bytes: Uint8Array<ArrayBuffer> | null;
  try {
    // never more than the size limit in memory, also for a body sent without a Content-Length (chunked)
    bytes = await readCapped(req.body, MAX_UPLOAD_BYTES);
  } catch {
    return err("Send the image's bytes as the request body.", 400);
  }
  if (!bytes) return err(TOO_BIG, 413);
  if (bytes.byteLength === 0) return err("That file is empty.", 400);
  if (sniffImage(bytes) !== ext) return err("That isn't the image that was lost.", 415);

  try {
    const restored = await restoreUpload(file, ext, bytes, { leagueId: ctx.league.id, actorId: ctx.user.id, summary });
    if (restored) console.info(`[upload] restored ${file} (${bytes.byteLength} bytes, ${summary}) from a saved copy in a browser`);
    return Response.json({ ok: true, restored }, { headers: NO_STORE });
  } catch (e) {
    console.error("[upload] could not store a restored image:", (e as Error).message);
    return err("Couldn't restore the image. Try again.", 500);
  }
}
