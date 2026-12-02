"use client";
// "Send feedback": one sheet mounted by the app shell, opened from the account menu, the phone drawer and the
// test-site banner (openFeedback() fires a window event, so any client component can open it). Two questions,
// an optional screenshot (same upload as profile images; big phone screenshots are shrunk to fit 2 MB), and the
// page, screen size, device, theme and time zone captured automatically when the sheet opens.
import { useEffect, useRef, useState, useTransition } from "react";
import { ImagePlus, Loader2, MessageSquarePlus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { uploadImage } from "@/components/community/image-upload";
import { sendFeedback } from "@/lib/feedback/actions";
import { HAPPENED_MAX, TRYING_MAX, viewportLabel } from "@/lib/feedback/logic";
import { deviceLabel } from "@/lib/profiles/schema";

export const FEEDBACK_EVENT = "cte:feedback";

/** Open the feedback sheet from anywhere on a signed-in page. */
export function openFeedback() {
  window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

/** A button that opens the feedback sheet. */
export function FeedbackButton({ className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={className} onClick={openFeedback} {...rest}>
      {children ?? (
        <>
          <MessageSquarePlus size={15} aria-hidden /> Send feedback
        </>
      )}
    </button>
  );
}

interface Captured {
  path: string;
  viewport: string;
  userAgent: string;
  theme: "light" | "dark";
  standalone: boolean;
  timezone?: string;
}

function capture(): Captured {
  const nav = navigator as Navigator & { standalone?: boolean };
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {}
  return {
    path: `${location.pathname}${location.search}`.slice(0, 300),
    viewport: viewportLabel(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1),
    userAgent: navigator.userAgent.slice(0, 400),
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    standalone: !!nav.standalone || window.matchMedia?.("(display-mode: standalone)").matches === true,
    timezone,
  };
}

const MAX_BYTES = 2 * 1024 * 1024;

/** Fit a picked image under the 2 MB upload limit: re-encode big or unusual images (e.g. HEIC) as JPEG. */
async function prepareScreenshot(file: File): Promise<Blob> {
  if (/^image\/(png|jpeg|webp|gif)$/.test(file.type) && file.size <= MAX_BYTES) return file;
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("That image can't be read. Try a PNG or JPEG screenshot.");
  });
  for (const longest of [2400, 1800, 1300]) {
    const scale = Math.min(1, longest / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.7]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  }
  throw new Error("That screenshot is too large. Try cropping it.");
}

export function FeedbackDialog() {
  const [open, setOpen] = useState(false);
  const [trying, setTrying] = useState("");
  const [happened, setHappened] = useState("");
  const [shot, setShot] = useState<{ url: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [where, setWhere] = useState<Captured | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOpen = () => {
      setWhere(capture());
      setOpen(true);
    };
    window.addEventListener(FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(FEEDBACK_EVENT, onOpen);
  }, []);
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.preview)), [shot]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const blob = await prepareScreenshot(file);
      const url = await uploadImage(blob);
      setShot({ url, preview: URL.createObjectURL(blob) });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const ready = trying.trim().length >= 3 && happened.trim().length >= 3 && !uploading;
  const submit = () =>
    start(async () => {
      const w = where ?? capture();
      try {
        const r = await sendFeedback({
          trying,
          happened,
          path: w.path,
          viewport: w.viewport,
          userAgent: w.userAgent,
          screenshotUrl: shot?.url,
          context: { theme: w.theme, standalone: w.standalone, timezone: w.timezone },
        });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        toast.success(r.message ?? "Feedback sent");
        setTrying("");
        setHappened("");
        setShot(null);
        setOpen(false);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });

  const dev = where ? deviceLabel(where.userAgent) : null;
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="Send feedback"
      footer={
        <>
          <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4 sm:text-sm")} onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")} disabled={!ready || pending} onClick={submit}>
            {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} aria-hidden />} Send feedback
          </button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !pending) submit();
        }}
      >
        <label className="block">
          <span className="label">What were you trying to do?</span>
          <textarea
            name="trying"
            className="input min-h-[76px] resize-y"
            rows={3}
            maxLength={TRYING_MAX}
            value={trying}
            onChange={(e) => setTrying(e.target.value)}
            placeholder="e.g. Move a player from my bench into the lineup"
            required
          />
        </label>
        <label className="block">
          <span className="label">What happened?</span>
          <textarea
            name="happened"
            className="input min-h-[100px] resize-y"
            rows={4}
            maxLength={HAPPENED_MAX}
            value={happened}
            onChange={(e) => setHappened(e.target.value)}
            placeholder="What you saw, and what you expected instead"
            required
          />
        </label>
        <div>
          <span className="label">Screenshot (optional)</span>
          {shot ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shot.preview} alt="Screenshot to send" className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-line" />
              <button type="button" className={buttonClass("ghost", "sm", "text-loss")} onClick={() => setShot(null)}>
                <Trash2 size={13} aria-hidden /> Remove
              </button>
            </div>
          ) : (
            <button type="button" className={buttonClass("secondary", "md")} onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={15} aria-hidden />} {uploading ? "Uploading…" : "Add screenshot"}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-label="Screenshot file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void pick(f);
            }}
          />
        </div>
        {where && (
          <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] leading-[18px] text-muted">
            Sent with it: <span className="break-all text-ink">{where.path}</span> · {where.viewport} · {dev?.device} {dev?.browser}
            {where.standalone ? " (installed app)" : ""} · {where.theme} mode
          </p>
        )}
      </form>
    </Modal>
  );
}
