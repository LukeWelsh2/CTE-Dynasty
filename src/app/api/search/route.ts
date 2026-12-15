import { db } from "@/lib/db";
import { getLeagueContextOrNull } from "@/lib/league";
import { RESEARCH_PAGES, visibleNav } from "@/components/layout/nav-config";
import { searchName } from "@/lib/utils";
import { managerFirstName, TEAM_MANAGER_INCLUDE, teamLabel } from "@/lib/manager-label";

export const dynamic = "force-dynamic";

type PageHit = { label: string; href: string; description?: string };

/**
 * Page results besides the desktop sections: the Research tab and each of its sub-tabs (RESEARCH_PAGES, in the strip's
 * order and names), and the Moves tab with its two segments (Stage 4). MAIN_NAV's own entries (All Players →
 * /research/stats, Free Agents → /moves?seg=waivers, Trade Center → /moves?seg=trades, …) come first.
 */
const TAB_PAGES: PageHit[] = [
  { label: "Research", href: "/research" },
  ...RESEARCH_PAGES.map((p) => ({ label: `Research › ${p.title}`, href: p.href, description: p.description })),
  { label: "Moves", href: "/moves" },
  { label: "Moves › Waivers", href: "/moves?seg=waivers" },
  { label: "Moves › Trades", href: "/moves?seg=trades" },
];

export async function GET(req: Request) {
  const ctx = await getLeagueContextOrNull();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (!q) return Response.json({ results: [] });
  const sn = searchName(q);
  const [players, teams, members] = await Promise.all([
    db.player.findMany({
      where: { OR: [{ searchName: { contains: sn } }, { lastName: { startsWith: q, mode: "insensitive" } }] },
      orderBy: [{ active: "desc" }, { searchRank: { sort: "asc", nulls: "last" } }],
      take: 10,
      include: { rosterSpots: { where: { leagueId: ctx.league.id }, include: { team: { include: TEAM_MANAGER_INCLUDE } } } },
    }),
    db.team.findMany({ where: { leagueId: ctx.league.id, name: { contains: q, mode: "insensitive" } }, take: 5 }),
    db.leagueMember.findMany({ where: { leagueId: ctx.league.id, user: { name: { contains: q, mode: "insensitive" } } }, include: { user: true, team: true }, take: 5 }),
  ]);
  // one result per address (a section and its first child often share it), commissioner pages only for the commissioner.
  // A page matches on its name, its menu description or its address, so an old name still finds a renamed page
  // ("chat" → Message Board, "jobs" → System).
  const seen = new Set<string>();
  const ql = q.toLowerCase();
  const pages = [...visibleNav(ctx.isCommish).flatMap((n): PageHit[] => [{ label: n.label, href: n.href }, ...(n.children ?? [])]), ...TAB_PAGES]
    .filter((p) => [p.label, p.description, p.href].some((s) => s?.toLowerCase().includes(ql)))
    .filter((p) => (seen.has(p.href) ? false : (seen.add(p.href), true)))
    .slice(0, 5);
  const results = [
    ...players.map((p) => ({
      type: "player" as const,
      id: p.id,
      label: p.fullName,
      position: p.position,
      sub: `${p.position} · ${p.team ?? "FA"}${p.rosterSpots[0] ? "" : " · Free agent"}`,
      // the rostering team: the search sheet shows it as a TeamName ("Avery - Gridiron Gang", the first name smaller)
      ...(p.rosterSpots[0]
        ? {
            owner: {
              id: p.rosterSpots[0].team.id,
              name: p.rosterSpots[0].team.name,
              manager: managerFirstName(p.rosterSpots[0].team),
              label: teamLabel(p.rosterSpots[0].team.name, managerFirstName(p.rosterSpots[0].team)),
              salary: p.rosterSpots[0].salary,
            },
          }
        : {}),
      href: `/players/${p.id}`,
    })),
    // a team result's label is the team name: the search sheet renders it with <TeamName> (the manager's first name in front)
    ...teams.map((t) => ({ type: "team" as const, id: t.id, label: t.name, sub: "Fantasy team", href: `/teams/${t.id}` })),
    ...members.map((m) => ({ type: "manager" as const, id: m.userId, label: m.user.name, sub: m.team?.name ?? "Manager", href: `/managers/${m.userId}` })),
    ...pages.map((p) => ({ type: "page" as const, id: p.href, label: p.label, sub: p.href, href: p.href })),
  ];
  return Response.json({ results });
}
