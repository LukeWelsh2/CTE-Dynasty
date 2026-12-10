// "/" — the landing redirect (Stage 3). Home's modules moved to the League hub (/league); "/" now sends a manager to
// the Roster tab (LANDING), a viewer without a team to the hub, and anyone with an unread announcement from the last
// week that was stored with url "/" (phone pushes sent before Stage 3) to the hub's League Notes. landingFor in
// @/lib/hub/landing decides; this page only asks the one indexed question it needs. The query string is kept.
//
// It lives in its own route group, outside (league), on purpose: the (league) layout streams the app shell and
// (league)/loading.tsx's skeleton first, which turns a server redirect() into a client-side one (a 200 with a meta
// refresh). Here nothing has streamed when redirect() runs, so "/" answers with a real 307 (PWA start_url, sign-in,
// pushes and bookmarks go straight to the landing page).
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { announcementWhere, landingFor, searchString } from "@/lib/hub/landing";

export const dynamic = "force-dynamic";

export default async function LandingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [ctx, sp] = await Promise.all([getLeagueContext(), searchParams]);
  const recent = await db.notification
    .findFirst({ where: announcementWhere(ctx.user.id, ctx.league.id, new Date()), select: { id: true } })
    .catch(() => null);
  redirect(landingFor({ hasTeam: !!ctx.myTeam, recentAnnouncement: !!recent, search: searchString(sp) }));
}
