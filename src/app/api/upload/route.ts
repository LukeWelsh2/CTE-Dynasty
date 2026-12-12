// POST /api/upload (multipart, field "file") → { ok, url }
// Signed-in users only; ≤ 2 MB; PNG / JPEG / WebP / GIF verified by magic bytes; at most UPLOAD_QUOTA a day per
// account. Stored in the database as <random>.<ext> (UploadedImage, so it survives redeploys) and served by
// GET /api/upload/<file>.
import crypto from "node:crypto";
import { getApiUser } from "@/lib/auth/session";
import { RateLimiter, sharedLimiter } from "@/lib/chat/rate-limit";
import { IMAGE_MIME, MAX_UPLOAD_BYTES, readCapped, sniffImage, UPLOAD_QUOTA, uploadUrl, withinUploadQuota } from "@/lib/profiles/images";
import { saveUpload, uploadQuotaUsed } from "@/lib/profiles/upload-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const limiter = () => sharedLimiter("upload", () => new RateLimiter(1000, { count: 20, windowMs: 10 * 60_000 }));

/** The image plus its multipart wrapping (boundaries, field and file name). */
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
const TOO_BIG = "Images must be 2 MB or smaller.";
const QUOTA_REACHED = `You've reached the daily upload limit (${UPLOAD_QUOTA.count} images or ${UPLOAD_QUOTA.bytes / 1024 / 1024} MB). Try again tomorrow.`;

function err(error: string, status: number) {
  return Response.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const user = await getApiUser();
  if (!user) return err("Sign in to upload images.", 401);
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return err(TOO_BIG, 413);
  const rl = limiter().check(user.id);
  if (!rl.ok) return err("Too many uploads — try again in a few minutes.", 429);
  // uploads are kept in the database, so each account also has a daily quota (the rate limit above lives in memory)
  let used: { count: number; bytes: number };
  try {
    used = await uploadQuotaUsed(user.id);
  } catch (e) {
    console.error("[upload] could not check the upload quota:", (e as Error).message);
    return err("Couldn't save the image. Try again.", 500);
  }
  if (!withinUploadQuota(used, 0)) return err(QUOTA_REACHED, 429);

  let form: FormData;
  try {
    // never more than MAX_BODY_BYTES in memory, also for a body sent without a Content-Length (chunked)
    const body = await readCapped(req.body, MAX_BODY_BYTES);
    if (!body) return err(TOO_BIG, 413);
    form = await new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return err("Send the image as multipart form data in a field named “file”.", 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return err("Choose an image to upload.", 400);
  if (file.size === 0) return err("That file is empty.", 400);
  if (file.size > MAX_UPLOAD_BYTES) return err(TOO_BIG, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return err(TOO_BIG, 413);
  const ext = sniffImage(bytes);
  if (!ext) return err("Only PNG, JPEG, WebP or GIF images are allowed.", 415);
  if (!withinUploadQuota(used, bytes.byteLength)) return err(QUOTA_REACHED, 429);

  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  try {
    await saveUpload(name, ext, bytes, user.id);
  } catch (e) {
    console.error("[upload] could not store the image:", (e as Error).message);
    return err("Couldn't save the image. Try again.", 500);
  }
  return Response.json({ ok: true, url: uploadUrl(name), type: IMAGE_MIME[ext], size: bytes.byteLength });
}
