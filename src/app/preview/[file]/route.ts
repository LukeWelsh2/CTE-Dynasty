// GET /preview/<name>.json → a data file of the new-design prototype (data.json, player-detail.json, …), fetched by
// the page with relative URLs. Members of an imported league only (401 signed out, 403 otherwise: canViewPreview);
// private, revalidated caching.
import { getApiUser } from "@/lib/auth/session";
import { previewFileInfo, readPreviewFile } from "@/lib/preview/files";
import { canViewPreview, PREVIEW_MEMBERS_ONLY } from "@/lib/preview/access";
import { etagMatches, isPreviewDataFile } from "@/lib/preview/html";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEADERS = { "cache-control": "private, no-cache", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" };

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (file === "index.html") return new Response(null, { status: 308, headers: { location: "/preview" } });
  if (!isPreviewDataFile(file)) return Response.json({ error: "Not found" }, { status: 404 });
  const user = await getApiUser();
  if (!user) return Response.json({ error: "Sign in to see the preview." }, { status: 401, headers: { "cache-control": "no-store" } });
  if (!(await canViewPreview(user))) return Response.json({ error: PREVIEW_MEMBERS_ONLY }, { status: 403, headers: { "cache-control": "no-store" } });
  const info = await previewFileInfo(file);
  if (!info) return Response.json({ error: `${file} isn't installed. See preview/README.md.` }, { status: 404, headers: { "cache-control": "no-store" } });
  if (etagMatches(req.headers.get("if-none-match"), info.etag)) return new Response(null, { status: 304, headers: { etag: info.etag, ...HEADERS } });
  const data = await readPreviewFile(info);
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "application/json; charset=utf-8", etag: info.etag, "last-modified": info.modified.toUTCString(), ...HEADERS },
  });
}
