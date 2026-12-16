// Date/time formatting in the league time zone (pure, client-safe).

export function fmtDateTime(d: Date | string | null | undefined, tz: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-US", {
    timeZone: tz,
    ...(opts.weekday === false ? {} : { weekday: "short" }),
    month: "short",
    day: "numeric",
    ...(opts.year ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

export function fmtDate(d: Date | string | null | undefined, tz: string, opts: { year?: boolean } = {}): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric", ...(opts.year ? { year: "numeric" } : {}) });
}

export function fmtTime(d: Date | string | null | undefined, tz: string): string {
  if (!d) return "—";
  return new Date(d).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
}

/** "EST" / "PDT" for the zone at a moment */
export function tzAbbrev(tz: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName");
  return part?.value ?? tz;
}

export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;
}

const DAY_NAMES: Record<string, string> = { SUN: "Sun", MON: "Mon", TUE: "Tue", WED: "Wed", THU: "Thu", FRI: "Fri", SAT: "Sat" };

export function daysLabel(days: string[]): string {
  if (!days.length) return "no days";
  if (days.length === 7) return "every day";
  return days.map((d) => DAY_NAMES[d] ?? d).join(", ");
}

/** Relative "in 2d 3h" / "3h ago" */
export function relative(d: Date | string, now = Date.now()): string {
  const ms = new Date(d).getTime() - now;
  const abs = Math.abs(ms);
  const min = Math.round(abs / 60_000);
  let s: string;
  if (min < 1) s = "moments";
  else if (min < 60) s = `${min}m`;
  else if (min < 48 * 60) s = `${Math.floor(min / 60)}h ${min % 60}m`;
  else s = `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h`;
  return ms >= 0 ? `in ${s}` : `${s} ago`;
}

function safeFormat(d: Date, tz: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return d.toLocaleString("en-US", { timeZone: tz, ...opts });
  } catch {
    return d.toLocaleString("en-US", { timeZone: "UTC", ...opts });
  }
}

/** A waiver run as the Moves header says it: "Wed 3 AM", "Wed 3:30 AM" (league time zone); null = no run. */
export function runShort(at: Date | string | null | undefined, tz: string): string | null {
  if (!at) return null;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  const day = safeFormat(d, tz, { weekday: "short" });
  const time = safeFormat(d, tz, { hour: "numeric", minute: "2-digit" }).replace(":00 ", " ");
  return `${day} ${time}`;
}

const nth = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export interface WaiverHeaderLine {
  /** the bold head ("3rd"), null when the waiver order doesn't matter in this league */
  lead: string | null;
  /** 390px and up: "3rd waiver priority · claims run Wed 3 AM" */
  full: string;
  /** 360–389px: "3rd priority · claims run Wed 3 AM" */
  short: string;
  /** under 340px: "3rd priority · claims Wed 3 AM" */
  short2: string;
}

/**
 * The Moves header's second line on the Waivers segment. The team's waiver priority shows only when the order decides
 * claims (waiverOrderRelevant); the next run is in the league time zone.
 */
export function waiverHeaderLine(o: { priority: number | null | undefined; relevant: boolean; nextRun: Date | string | null | undefined; tz: string }): WaiverHeaderLine {
  const run = runShort(o.nextRun, o.tz);
  const lead = o.relevant && o.priority && o.priority > 0 ? nth(o.priority) : null;
  if (!lead) {
    const s = run ? `Claims run ${run}` : "No waiver runs scheduled";
    return { lead: null, full: s, short: s, short2: run ? `Claims ${run}` : "No runs scheduled" };
  }
  if (!run) return { lead, full: `${lead} waiver priority · no runs scheduled`, short: `${lead} priority · no runs scheduled`, short2: `${lead} priority · no runs` };
  return { lead, full: `${lead} waiver priority · claims run ${run}`, short: `${lead} priority · claims run ${run}`, short2: `${lead} priority · claims ${run}` };
}

const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

/**
 * One team's budget sub-line on the Waiver Order list: "$17 spent of $90 · −$10 by trade". "of" is what the team had
 * to spend this season (the season budget, money moved by trades, allowances and commissioner changes); trade and other
 * changes (allowances, commissioner) follow when they aren't zero.
 */
export function budgetSpentLine(
  r: { budget: number; spent: number; tradeIn: number; tradeOut: number; adjustments: number; unknown?: boolean },
  /** the league's season budget, already on screen: "of $X" only when this team's total differs from it (V12) */
  leagueBudget?: number,
): string {
  if (r.unknown) return "Budget not known yet";
  const trade = r.tradeIn - r.tradeOut;
  const total = r.budget + trade + r.adjustments;
  const parts = [total === leagueBudget ? `${money(r.spent)} spent` : `${money(r.spent)} spent of ${money(total)}`];
  if (trade) parts.push(`${signed(trade)} by trade`);
  if (r.adjustments) parts.push(`${signed(r.adjustments)} adjusted`);
  return parts.join(" · ");
}
