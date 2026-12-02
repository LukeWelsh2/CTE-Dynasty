// New-design preview: reads the prototype bundle from disk. The folder is preview/ at the app root (PREVIEW_DIR
// overrides it, e.g. a mounted volume). The bundle files are not in the repo; see preview/README.md.
import "server-only";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { isPreviewDataFile, previewEtag } from "@/lib/preview/html";

export function previewDir(): string {
  const dir = process.env.PREVIEW_DIR?.trim();
  return dir ? path.resolve(dir) : path.join(process.cwd(), "preview");
}

export interface PreviewFileInfo {
  file: string;
  etag: string;
  modified: Date;
}

/** index.html or a data .json file of the bundle (size + mtime for caching), or null when it isn't installed. */
export async function previewFileInfo(name: string): Promise<PreviewFileInfo | null> {
  if (name !== "index.html" && !isPreviewDataFile(name)) return null;
  const file = path.join(previewDir(), name);
  try {
    const st = await stat(file);
    if (!st.isFile()) return null;
    return { file, etag: previewEtag(st.size, st.mtimeMs), modified: st.mtime };
  } catch {
    return null;
  }
}

export async function readPreviewFile(info: PreviewFileInfo): Promise<Buffer | null> {
  return readFile(info.file).catch(() => null);
}
