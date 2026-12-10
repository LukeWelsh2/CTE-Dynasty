// Where "/" sends a signed-in member (src/app/(landing)/page.tsx redirects there). Pure: the page counts the one
// notification query (announcementWhere) and passes the answer in. First match wins:
//   1. an unread COMMISSIONER notification stored with url "/" from the last 7 days → the hub's notes (/league#notes):
//      phone pushes sent before Stage 3 open "/" straight from the service worker without marking anything read;
//   2. no team (a teamless commissioner or member) → the League hub, not an empty Roster;
//   3. otherwise → LANDING (nav-config, default "/team").
// The query string comes along ("/?x=1" → "/team?x=1"); a hash goes after it ("/league?x=1#notes").
import { LANDING, LEAGUE_HUB } from "@/components/layout/nav-config";

/** How long an unread "/" announcement still takes over the landing page. */
export const ANNOUNCEMENT_LANDING_DAYS = 7;

export interface LandingInput {
  hasTeam: boolean;
  /** an unread "/" COMMISSIONER notification newer than ANNOUNCEMENT_LANDING_DAYS exists */
  recentAnnouncement: boolean;
  /** the request's query string, with or without the "?" ("" for none) */
  search?: string;
  /** override LANDING (tests) */
  landing?: string;
}

function queryOf(search: string | undefined): string {
  const q = (search ?? "").replace(/^\?/, "");
  return q ? `?${q}` : "";
}

export function landingFor(i: LandingInput): string {
  const q = queryOf(i.search);
  if (i.recentAnnouncement) return `${LEAGUE_HUB}${q}#notes`;
  if (!i.hasTeam) return `${LEAGUE_HUB}${q}`;
  return `${i.landing ?? LANDING}${q}`;
}

/** The oldest createdAt an announcement may have and still count (now − 7 days). */
export function announcementSince(now: Date): Date {
  return new Date(now.getTime() - ANNOUNCEMENT_LANDING_DAYS * 24 * 3600_000);
}

/**
 * The Prisma `where` for rule 1 (plain data, so it stays testable): the viewer's unread COMMISSIONER notifications
 * whose stored url is exactly "/", newer than a week, for this league (or league-less). Served by the
 * (userId, readAt) index.
 */
export function announcementWhere(userId: string, leagueId: string, now: Date) {
  return {
    userId,
    readAt: null,
    type: "COMMISSIONER",
    url: "/",
    createdAt: { gte: announcementSince(now) },
    OR: [{ leagueId }, { leagueId: null }],
  };
}

/** A URLSearchParams-like record (Next's searchParams) back to a query string. */
export function searchString(params: Record<string, string | string[] | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) u.append(k, x);
  }
  return u.toString();
}
