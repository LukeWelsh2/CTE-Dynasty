// GET /preview → the new-design prototype (preview/index.html wrapped in a document; see preview/README.md).
// Members of an imported (real) league only, never a demo account (canViewPreview): signed out → /login?next=/preview;
// anyone else or not installed → a friendly page.
import { getApiUser } from "@/lib/auth/session";
import { previewFileInfo, readPreviewFile } from "@/lib/preview/files";
import { canViewPreview } from "@/lib/preview/access";
import { etagMatches, wrapPreviewHtml } from "@/lib/preview/html";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// private: only this signed-in browser may keep a copy, and it revalidates each time (304 while unchanged)
const HEADERS = { "cache-control": "private, no-cache", "x-robots-tag": "noindex", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };
// bump when wrapPreviewHtml changes, so browsers don't keep an old wrapper around an unchanged file
const WRAPPER_VERSION = "w1";

/** Relative redirect: works behind any proxy (no host needed). */
const redirect = (location: string) => new Response(null, { status: 307, headers: { location, "cache-control": "no-store" } });

export async function GET(req: Request) {
  const user = await getApiUser();
  if (!user) return redirect("/login?next=%2Fpreview");
  if (!(await canViewPreview(user))) return redirect("/preview/not-installed");
  const info = await previewFileInfo("index.html");
  if (!info) return redirect("/preview/not-installed");
  const etag = info.etag.replace(/"$/, `-${WRAPPER_VERSION}"`);
  if (etagMatches(req.headers.get("if-none-match"), etag)) return new Response(null, { status: 304, headers: { etag, ...HEADERS } });
  const data = await readPreviewFile(info);
  if (!data) return redirect("/preview/not-installed");
  return new Response(wrapPreviewHtml(data.toString("utf8")), {
    headers: { "content-type": "text/html; charset=utf-8", etag, "last-modified": info.modified.toUTCString(), ...HEADERS },
  });
}
