// GET /api/upload/<file> → serves an uploaded image (signed-in users only). Read from the database (UploadedImage);
// a file an older version saved to public/uploads is still served, and copied into the database on the way.
import { getApiUser } from "@/lib/auth/session";
import { UPLOAD_NAME } from "@/lib/profiles/images";
import { readUpload } from "@/lib/profiles/upload-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// a missing image is never kept in a browser's cache: one restored from a saved copy (@/lib/profiles/restore) shows
// on the next load
const NOT_FOUND = { status: 404, headers: { "cache-control": "no-store" } };

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!UPLOAD_NAME.test(file)) return new Response("Not found", NOT_FOUND);
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
  const image = await readUpload(file);
  if (!image) return new Response("Not found", NOT_FOUND);
  return new Response(image.data, {
    headers: {
      // the stored type or the name's extension (uploadContentType), never anything from the request
      "content-type": image.contentType,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
