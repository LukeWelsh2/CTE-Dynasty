// GET /api/upload/restore?league=<id> → { ok, names }: the active league's uploaded images that this user may give back
// and that the server no longer has (lost by an older version, @/lib/profiles/restore). UploadRestorer reads each one
// from the browser's own cache and sends it to POST /api/upload/restore/<name>. Names only; usually an empty list.
// 409 when ?league= names another league than the session's active one (switched in another tab).
import { getLeagueContextOrNull } from "@/lib/league";
import { restoreForOtherLeague } from "@/lib/profiles/images";
import { lostUploads } from "@/lib/profiles/restore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };

export async function GET(req: Request) {
  const ctx = await getLeagueContextOrNull();
  if (!ctx) return Response.json({ ok: false, error: "Sign in required" }, { status: 401, headers: NO_STORE });
  if (restoreForOtherLeague(req.url, ctx.league.id)) return Response.json({ ok: false, error: "Another league is open. Try again." }, { status: 409, headers: NO_STORE });
  try {
    return Response.json({ ok: true, names: await lostUploads(ctx) }, { headers: NO_STORE });
  } catch (e) {
    console.error("[upload] could not list lost images:", (e as Error).message);
    return Response.json({ ok: false, error: "Couldn't check the images. Try again later." }, { status: 500, headers: NO_STORE });
  }
}
