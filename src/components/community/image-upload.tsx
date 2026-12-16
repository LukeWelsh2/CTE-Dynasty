"use client";
// Image picker for profile photo, cover banner, team logo and the league logo (commissioners). Uploads to POST
// /api/upload (server checks size + magic bytes), then saves the returned URL with the matching server action.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/utils";
import { setLeagueLogoAction, setProfileImageAction, setTeamLogoAction } from "@/lib/profiles/actions";
import { FallbackImg } from "@/components/ui/league-mark";

const MAX = 2 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

/** Upload one image (≤ 2 MB PNG / JPEG / WebP / GIF) and return its /api/upload URL. Also used by the feedback form. */
export async function uploadImage(file: Blob): Promise<string> {
  if (file.size > MAX) throw new Error("Images must be 2 MB or smaller.");
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Choose a PNG, JPEG, WebP or GIF image.");
  const fd = new FormData();
  fd.append("file", file, file instanceof File ? file.name : "image");
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
  if (!res.ok || !json?.ok || !json.url) throw new Error(json?.error ?? `Upload failed (${res.status})`);
  return json.url;
}

export type UploadTarget = { kind: "avatar" } | { kind: "cover" } | { kind: "logo"; teamId: string } | { kind: "league" };

/** The disc images' longest side once uploaded: they're drawn at 96 CSS px or less, so 288 is 1:1 on a 3x screen. */
const DISC_MAX = 288;
/** The biggest picture the disc shrink takes in (a phone camera photo is 3–5 MB); what it sends is far under MAX. */
const SHRINK_IN = 15 * 1024 * 1024;

/**
 * Avatar, team logo and league logo: a picked still image larger than 288×288 is scaled down in the browser (aspect
 * kept, WebP where the browser can encode it, else PNG; transparency kept) before upload, so every page that shows the
 * disc decodes 288px instead of the original (a 2000×2000 photo is 16 MB decoded, per copy on screen), and a camera
 * photo over the 2 MB upload limit still goes through. It is decoded by an <img>, which applies the photo's EXIF
 * orientation in every current browser (a portrait phone photo is not uploaded sideways). GIFs, animated WebP / PNG
 * (the shrink would keep only the first frame), files over SHRINK_IN and anything the browser can't decode are sent as
 * they are (the upload refuses one over 2 MB with its usual message). Covers and feedback screenshots never come here.
 */
async function shrinkForDisc(file: File): Promise<Blob> {
  if (file.size > SHRINK_IN || !/^image\/(png|jpeg|webp)$/.test(file.type) || typeof document === "undefined") return file;
  let url: string | null = null;
  try {
    if (await isAnimated(file)) return file;
    url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const scale = DISC_MAX / Math.max(w, h);
    if (!(scale < 1)) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const g = canvas.getContext("2d");
    if (!g) return file;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    // an encoder the browser lacks falls back to PNG (canvas spec), which the upload accepts too
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
    return out && out.size > 0 && /^image\/(webp|png)$/.test(out.type) ? out : file;
  } catch {
    return file;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/** An animated WebP (VP8X with the animation flag) or APNG (an acTL chunk before the first IDAT), from its header. */
async function isAnimated(file: Blob): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  const tag = (at: number, t: string) => [...t].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (tag(0, "RIFF") && tag(8, "WEBP")) return tag(12, "VP8X") && ((b[20] ?? 0) & 0x02) !== 0;
  if (b[0] !== 0x89 || !tag(1, "PNG")) return false;
  // PNG chunks after the 8-byte signature: length (4 bytes, big-endian), type (4), data, CRC (4)
  for (let at = 8; at + 8 <= b.length; ) {
    if (tag(at + 4, "acTL")) return true;
    if (tag(at + 4, "IDAT")) return false;
    const len = (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;
    at += 12 + len;
  }
  return false;
}

function useImageSaver(target: UploadTarget) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const save = (url: string | null) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        const res =
          target.kind === "logo"
            ? await setTeamLogoAction({ teamId: target.teamId, url })
            : target.kind === "league"
              ? await setLeagueLogoAction({ url })
              : await setProfileImageAction({ kind: target.kind, url });
        if (!res.ok) {
          toast.error(res.error);
          resolve(false);
          return;
        }
        if (res.message) toast.success(res.message);
        router.refresh();
        resolve(true);
      }),
    );
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImage(target.kind === "cover" ? file : await shrinkForDisc(file));
      await save(url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { pick, remove: () => save(null), working: busy || pending };
}

/** Square / round image with "change" and "remove" controls (avatar, team logo). */
export function ImageUpload({
  target,
  current,
  label,
  fallback,
  round = false,
  size = 96,
  hint,
  textClassName,
}: {
  target: UploadTarget;
  current: string | null;
  label: string;
  fallback: React.ReactNode;
  round?: boolean;
  size?: number;
  hint?: string;
  /** extra classes for the label/buttons column (e.g. to clear an overlapping cover) */
  textClassName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { pick, remove, working } = useImageSaver(target);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={working}
        className={cn("group relative shrink-0 overflow-hidden ring-1 ring-line focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", round ? "rounded-full border-4 border-panel bg-panel" : "rounded-lg")}
        style={{ width: size, height: size }}
        aria-label={`Change ${label.toLowerCase()}`}
      >
        {current ? (
          // a saved image whose file has gone missing shows the fallback, not a broken image
          <FallbackImg src={current} alt={label} className="h-full w-full object-cover" fallback={<span className="flex h-full w-full items-center justify-center">{fallback}</span>} />
        ) : (
          <span className="flex h-full w-full items-center justify-center">{fallback}</span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera size={20} />
        </span>
        {working && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
            <Loader2 size={20} className="animate-spin" />
          </span>
        )}
      </button>
      <div className={cn("min-w-0", textClassName)}>
        <div className="text-headline">{label}</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => input.current?.click()} disabled={working}>
            <ImagePlus size={14} /> {current ? "Replace" : "Upload"}
          </button>
          {current && (
            <button type="button" className={buttonClass("ghost", "sm", "text-loss")} onClick={() => remove()} disabled={working}>
              <Trash2 size={12} /> Remove
            </button>
          )}
        </div>
        {hint !== "" && <p className="mt-1 text-footnote text-muted">{hint ?? "PNG, JPEG, WebP or GIF · up to 2 MB"}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={`${label} file`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void pick(f);
        }}
      />
    </div>
  );
}

/** Wide cover banner with an overlaid change button. A saved cover whose file has gone missing shows the grey cover box
 *  (FallbackImg), never a broken image (I-096). */
export function CoverUpload({ current, fallbackStyle }: { current: string | null; fallbackStyle: React.CSSProperties }) {
  const input = useRef<HTMLInputElement>(null);
  const { pick, remove, working } = useImageSaver({ kind: "cover" });
  return (
    <div className="relative h-32 overflow-hidden rounded-card bg-sunken ring-1 ring-line/70 sm:h-40">
      {current ? (
        <FallbackImg src={current} alt="Cover banner" className="h-full w-full object-cover" fallback={<div className="h-full w-full" style={fallbackStyle} />} />
      ) : (
        <div className="h-full w-full" style={fallbackStyle} />
      )}
      {working && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
          <Loader2 className="animate-spin" />
        </div>
      )}
      <div className="absolute bottom-2 right-2 flex gap-1.5">
        {current && (
          <button type="button" onClick={() => remove()} disabled={working} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-black/60 px-3 text-footnote font-semibold text-white hover:bg-black/75">
            <Trash2 size={14} /> Remove
          </button>
        )}
        <button type="button" onClick={() => input.current?.click()} disabled={working} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-black/60 px-3 text-footnote font-semibold text-white hover:bg-black/75">
          <Camera size={14} /> {current ? "Change Cover" : "Add Cover Photo"}
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Cover banner file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void pick(f);
        }}
      />
    </div>
  );
}
