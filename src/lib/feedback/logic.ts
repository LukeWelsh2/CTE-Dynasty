// "Send feedback" (pure + client-safe): statuses, the form schema, inbox filters and notification wording.
// Server actions: ./actions.ts. Inbox: /commissioner/feedback. Form: @/components/feedback/feedback-dialog.
import { z } from "zod";
import { isUploadUrl } from "@/lib/profiles/images";

export const FEEDBACK_STATUSES = ["NEW", "PLANNED", "FIXED", "WONT_FIX"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = { NEW: "New", PLANNED: "Planned", FIXED: "Fixed", WONT_FIX: "Won't Fix" };
/** Badge tone per status, in theme tones (blue = waiting on the commissioner, warn = accepted, win = done, grey = closed). */
export const FEEDBACK_STATUS_TONE: Record<FeedbackStatus, "brand" | "warn" | "win" | "neutral"> = { NEW: "brand", PLANNED: "warn", FIXED: "win", WONT_FIX: "neutral" };

export function isFeedbackStatus(v: unknown): v is FeedbackStatus {
  return typeof v === "string" && (FEEDBACK_STATUSES as readonly string[]).includes(v);
}

export const TRYING_MAX = 1000;
export const HAPPENED_MAX = 2000;
export const NOTE_MAX = 500;

export const PATH_MAX = 300;
/** Stand-in origin used only to check that a path resolves to this site. */
const PATH_ORIGIN = "http://app.invalid";

/** Raw form: one leading "/" not followed by "/" or "\", then no whitespace, control character or backslash. */
const RAW_PATH = /^\/(?![/\\])[^\s\\\x00-\x1f\x7f-\x9f]*$/;
/** Characters that must not appear once the path is percent-decoded (C0/C1 controls, line separators, backslash). */
const DECODED_BAD = /[\x00-\x1f\x7f-\x9f\u2028\u2029\\]/;

/** True when the path, decoded up to three times, still starts with exactly one "/" and has no control character. */
function decodedPathOk(p: string): boolean {
  let cur = p;
  for (let i = 0; i < 3; i++) {
    let next: string;
    try {
      next = decodeURIComponent(cur);
    } catch {
      return false; // malformed escape ("%E0%A4%A")
    }
    if (DECODED_BAD.test(next) || !/^\/(?![/\\])/.test(next)) return false;
    if (next === cur) return true;
    cur = next;
  }
  return true;
}

/**
 * A page path on this site ("/players?pos=RB"), normalised to pathname + search + hash, or null when anything
 * could read it as another site. Three checks, in order:
 *  1. raw: one leading "/" and no whitespace, control character or backslash anywhere (browsers drop tab / CR / LF
 *     while parsing a URL, so "/\t/host" would turn into "//host", and treat "\" as "/");
 *  2. decoded: percent-decoding (repeated, for double encoding) must not produce a control character, a backslash
 *     or a leading "//" ("/%2F/host", "/%5Chost", "/%09/host");
 *  3. strict same-origin: resolved against a stand-in origin it must stay on that origin, and the normalised result
 *     must pass checks 1 and 2 again (dot segments can collapse to "//host": "/.//host", "/.%2e//host").
 * Used when a report is saved and again before the inbox renders a link or a notification points at it.
 */
export function safeAppPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.trim();
  if (!p || p.length > PATH_MAX) return null;
  if (!RAW_PATH.test(p) || !decodedPathOk(p)) return null;
  let u: URL;
  try {
    u = new URL(p, PATH_ORIGIN);
  } catch {
    return null;
  }
  if (u.origin !== PATH_ORIGIN || u.username || u.password) return null;
  const out = `${u.pathname}${u.search}${u.hash}`;
  if (out.length > PATH_MAX || !RAW_PATH.test(out) || !decodedPathOk(out)) return null;
  return out;
}

const appPath = z
  .string()
  .refine((v) => safeAppPath(v) !== null, "Not a page on this site.")
  .transform((v) => safeAppPath(v)!);

/**
 * What the form sends. The two answers are required; everything captured automatically is best-effort and is
 * dropped (not rejected) when malformed, so a strange browser never blocks a report.
 */
export const feedbackSchema = z.object({
  trying: z.string().trim().min(3, "Say what you were trying to do.").max(TRYING_MAX, `Keep "What were you trying to do?" under ${TRYING_MAX} characters.`),
  happened: z.string().trim().min(3, "Say what happened.").max(HAPPENED_MAX, `Keep "What happened?" under ${HAPPENED_MAX} characters.`),
  path: appPath.optional().catch(undefined),
  viewport: z
    .string()
    .trim()
    .regex(/^\d{2,5}x\d{2,5}( @\d{1,2}(\.\d{1,2})?x)?$/)
    .optional()
    .catch(undefined),
  userAgent: z.string().trim().max(400).optional().catch(undefined),
  screenshotUrl: z
    .string()
    .trim()
    .refine((v) => v === "" || isUploadUrl(v), "That screenshot didn't upload. Attach it again.")
    .optional()
    .transform((v) => v || undefined),
  context: z
    .object({
      theme: z.enum(["light", "dark"]).optional().catch(undefined),
      standalone: z.boolean().optional().catch(undefined),
      timezone: z.string().trim().max(64).optional().catch(undefined),
    })
    .optional()
    .catch(undefined)
    .transform((v) => v ?? {}),
});
export type FeedbackInput = z.input<typeof feedbackSchema>;

export const feedbackStatusSchema = z.object({
  id: z.string().trim().min(1).max(64),
  status: z.enum(FEEDBACK_STATUSES),
  note: z
    .string()
    .trim()
    .max(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters.`)
    .optional()
    .transform((v) => v || undefined),
});

/** "390x844 @3x" (CSS pixels, plus the device pixel ratio when it isn't 1). */
export function viewportLabel(width: number, height: number, dpr = 1): string {
  const base = `${Math.round(width)}x${Math.round(height)}`;
  const r = Math.round(dpr * 100) / 100;
  return Number.isFinite(r) && r > 0 && r !== 1 ? `${base} @${r}x` : base;
}

/** Shorten to `max` characters on a word boundary when possible, with an ellipsis. */
export function clip(text: string, max: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

// ───────── Inbox filters ─────────
export const FEEDBACK_FILTERS = ["open", "new", "planned", "fixed", "wont_fix", "all"] as const;
export type FeedbackFilter = (typeof FEEDBACK_FILTERS)[number];
export const FEEDBACK_FILTER_LABEL: Record<FeedbackFilter, string> = { open: "Open", new: "New", planned: "Planned", fixed: "Fixed", wont_fix: "Won't Fix", all: "All" };

/** The `?status=` filter; "open" (New + Planned) by default. */
export function parseFeedbackFilter(v: string | string[] | undefined): FeedbackFilter {
  const s = (Array.isArray(v) ? v[0] : v)?.toLowerCase();
  return (FEEDBACK_FILTERS as readonly string[]).includes(s ?? "") ? (s as FeedbackFilter) : "open";
}

/** Statuses a filter shows (null = every status). */
export function filterStatuses(f: FeedbackFilter): FeedbackStatus[] | null {
  if (f === "all") return null;
  if (f === "open") return ["NEW", "PLANNED"];
  return [f.toUpperCase() as FeedbackStatus];
}

export type FeedbackCounts = Record<FeedbackStatus, number> & { open: number; total: number };

/** Count per status from `groupBy` rows (unknown statuses only count toward the total). */
export function feedbackCounts(rows: { status: string; count: number }[]): FeedbackCounts {
  const c: FeedbackCounts = { NEW: 0, PLANNED: 0, FIXED: 0, WONT_FIX: 0, open: 0, total: 0 };
  for (const r of rows) {
    c.total += r.count;
    if (isFeedbackStatus(r.status)) c[r.status] += r.count;
  }
  c.open = c.NEW + c.PLANNED;
  return c;
}

/** Inbox link that opens one report. */
export function feedbackHref(id: string): string {
  return `/commissioner/feedback?status=all&item=${encodeURIComponent(id)}#fb-${encodeURIComponent(id)}`;
}

// ───────── Notification wording ─────────
export function newFeedbackNotice(sender: string, trying: string): { title: string; body: string } {
  return { title: `Feedback from ${sender}`, body: clip(trying, 140) };
}

export function fixedNotice(trying: string, note?: string | null): { title: string; body: string } {
  return { title: "Your feedback was fixed", body: `“${clip(trying, 90)}”${note ? ` · ${clip(note, 140)}` : ""}` };
}
