// Where the old list addresses go since Stage 4 (plan §3.4): the Players page became Research › Stats, its acquire
// views (status=available|fa|waivers) became Moves › Waivers, and the Trade Center became Moves › Trades. Pure, so the
// redirect stubs (src/app/(league)/players/page.tsx, src/app/(league)/trades/page.tsx) and tests share one rule.
// next.config.ts redirects the same addresses first (a real 307) with the same rule (any letter case, the last value
// when the key repeats); these stubs are the safety net should a request ever reach the page. Every query parameter
// keeps its name and value (ground rule 11).
import { researchRedirect } from "@/lib/players/research";
import { STATS_PATH } from "@/lib/players/filters";

type RawParams = Record<string, string | string[] | undefined>;

/** The Players page's acquire views: they live on Moves › Waivers now. */
export const ACQUIRE_STATUSES = ["available", "fa", "waivers"] as const;

/** Moves (Stage 4 tab): `?seg=waivers` (the default) or `?seg=trades`. */
export const MOVES_PATH = "/moves";

// Next's `has` query match reads the last value of a repeated key, so the stub does too.
const last = (v: string | string[] | undefined) => (Array.isArray(v) ? v[v.length - 1] : v);

/** Whether an old /players query was an acquire view (free agents, the waiver wire, or both). */
export function isAcquireStatus(status: string | string[] | undefined): boolean {
  return (ACQUIRE_STATUSES as readonly string[]).includes((last(status) ?? "").trim().toLowerCase());
}

/**
 * The new address of an old `/players?…` link: `status=available|fa|waivers` → `/moves?seg=waivers&…`; anything else
 * (every other status, team:<id>, watch, mine, sort, page, …) → `/research/stats?…`. The query is kept as it is.
 */
export function playersRedirectTarget(sp: RawParams): string {
  if (isAcquireStatus(sp.status)) return researchRedirect(MOVES_PATH, sp, { seg: "waivers" });
  return researchRedirect(STATS_PATH, sp);
}

/** The new address of an old `/trades?…` link (the Trade Center): Moves › Trades, `tab` (received|sent|review|recent) kept. */
export function tradesRedirectTarget(sp: RawParams): string {
  return researchRedirect(MOVES_PATH, sp, { seg: "trades" });
}
