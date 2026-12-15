import { type ClassValue } from "clsx";
import { cnV4 } from "@/lib/ui/tw-merge";

/** clsx + a tailwind-merge that knows the type roles (Figtree, the Barlow voice and the Saira scores), `font-voice` /
 *  `font-demi`, the tracking keys, radii and shadows (plain twMerge would read `text-footnote` as a colour and drop it
 *  next to `text-muted`, and `font-demi` as a family that drops `font-voice`). */
export function cn(...inputs: ClassValue[]) {
  return cnV4(inputs);
}

export function fmtPts(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return n.toFixed(decimals);
}

/** Whole dollars: "$1,250"; negative amounts (cap space, room, waiver budget deltas) read "-$5", never "$-5". */
export function fmtMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const r = Math.round(n);
  return `${r < 0 ? "-" : ""}$${Math.abs(r).toLocaleString("en-US")}`;
}

export function fmtPct(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${(n * 100).toFixed(decimals)}%`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** A win–loss(–tie) record with en dashes (U+2013): "9–2", "5–5–1". The one record format, shell and pages alike. */
export function record(w: number, l: number, t = 0): string {
  return t ? `${w}–${l}–${t}` : `${w}–${l}`;
}

/** A game's score line with an en dash: scoreline(27, 24) → "27–24"; with `decimals` the numbers are fixed first
 *  (scoreline(101.5, 99.24, 2) → "101.50–99.24"). Strings pass through as written. */
export function scoreline(a: number | string, b: number | string, decimals?: number): string {
  const f = (v: number | string) => (typeof v === "number" && decimals != null ? v.toFixed(decimals) : String(v));
  return `${f(a)}–${f(b)}`;
}

// A hyphenated record or score of 1–3 digit numbers that stands alone: not part of a longer number or word ("2026-12-12",
// "IR-1"), never TeamName's spaced " - ". The leading character is captured instead of a lookbehind, which iOS Safari
// before 16.4 cannot parse (this module ships in every client bundle).
const HYPHEN_RECORD = /(^|[^\w-])(\d{1,3})-(\d{1,3})(?:-(\d{1,3}))?(?![\w-])/g;

/** En-dash the hyphen records and scores inside stored text at display time ("went 9-2" → "went 9–2"; season
 *  snapshots, recaps and other text saved before records used en dashes). Dates, codes and "Marcus - Helmet" stay. */
export function dashRecords(text: string): string;
export function dashRecords(text: string | null | undefined): string | null | undefined;
export function dashRecords(text: string | null | undefined): string | null | undefined {
  if (!text || !text.includes("-")) return text;
  return text.replace(HYPHEN_RECORD, (_m, pre: string, a: string, b: string, c: string | undefined) => `${pre}${a}–${b}${c ? `–${c}` : ""}`);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function searchName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * "just now" / "5m ago" / "3h ago" / "2d ago", then the date ("Dec 3"). Pass the league time zone
 * (`settings.general.timezone`): without it the date is the runtime's own zone, which on the server is not the
 * league's. `now` is for tests.
 */
export function timeAgo(date: Date | string | number, timeZone?: string, now: number = Date.now()): string {
  const d = new Date(date).getTime();
  const diff = now - d;
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(timeZone ? { timeZone } : {}) });
}

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0);
}

export function groupBy<T, K extends string | number>(arr: T[], fn: (t: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of arr) {
    const k = fn(item);
    (out[k] ||= []).push(item);
  }
  return out;
}

/** Standard normal CDF (used for win probabilities) */
export function normCdf(x: number): number {
  // Abramowitz & Stegun 7.1.26 approximation of erf
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const a = [0.254829592, -0.284496736, 1.421413741, -1.453152027, 1.061405429];
  const poly = ((((a[4] * t + a[3]) * t + a[2]) * t + a[1]) * t + a[0]) * t;
  const erf = 1 - poly * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

export function heightDisplay(inches: string | number | null | undefined): string {
  const n = Number(inches);
  if (!n) return "—";
  return `${Math.floor(n / 12)}'${n % 12}"`;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
