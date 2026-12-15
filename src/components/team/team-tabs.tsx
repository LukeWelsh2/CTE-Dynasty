// The My Team sub-pages' sibling row (design system v4): Roster · Insights · Contracts · Picks · Keepers · All Teams ·
// Roster Grid as the kit's chip row (seven labels never fit a 360px segmented control, so TabLinks scrolls them and
// centres the active chip). `teamId` keeps a commissioner on the team they're managing (?team=) on every tab that
// reads it; Keepers appears only when the league uses keepers. Every tab is also in the Roster tab's More sheet.
import { SectionBarSkeleton, Skeleton, TabLinks, TabStripSkeleton } from "@/components/ui/core";
import { cn } from "@/lib/utils";

export type TeamTab = "roster" | "insights" | "contracts" | "picks" | "keepers" | "teams" | "grid";

export function teamTabList({ teamId, keepers = true }: { teamId?: string | null; keepers?: boolean }) {
  const q = teamId ? `?team=${encodeURIComponent(teamId)}` : "";
  return [
    { key: "roster", label: "Roster", href: `/team${q}` },
    { key: "insights", label: "Insights", href: `/team/insights${q}` },
    { key: "contracts", label: "Contracts", href: `/team/contracts${q}` },
    { key: "picks", label: "Picks", href: `/team/picks${q}` },
    ...(keepers ? [{ key: "keepers", label: "Keepers", href: `/team/keepers${q}` }] : []),
    { key: "teams", label: "All Teams", href: "/teams" },
    { key: "grid", label: "Roster Grid", href: "/teams/grid" },
  ];
}

/** Sub-navigation shared by the My Team pages, under the large title. */
export function TeamTabs({ active, teamId, keepers = true, className }: { active: TeamTab; teamId?: string | null; keepers?: boolean; className?: string }) {
  return <TabLinks tabs={teamTabList({ teamId, keepers })} active={active} className={cn("mb-4", className)} />;
}

/**
 * The loading state of a team sub-page (Press Box anatomy): the kicker line over the italic caps title, the tab strip,
 * the KPI strip and ruled section heads over flat rows. Same sizes as the real pages so nothing jumps when they stream
 * in.
 */
export function TeamSubPageSkeleton({ title, kpis = 3, sections = 2, rows = 4, chips = true }: { title: string; kpis?: number; sections?: number; rows?: number; chips?: boolean }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading {title}…</span>
      <div className="mb-4">
        <Skeleton className="mb-1 h-4 w-48 max-w-full" />
        <div className="t-display t-italic-pad text-ink">{title}</div>
      </div>
      {chips && <TabStripSkeleton tabs={5} className="mb-4" />}
      {kpis > 0 && (
        <div className={cn("mb-5 grid gap-2", kpis === 2 ? "grid-cols-2" : kpis === 3 ? "grid-cols-3" : "grid-cols-4")}>
          {Array.from({ length: kpis }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5">
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-5 w-14" />
            </div>
          ))}
        </div>
      )}
      {Array.from({ length: sections }, (_, s) => (
        <div key={s} className="mb-5">
          <SectionBarSkeleton />
          <ul>
            {Array.from({ length: rows }, (_, i) => (
              <li key={i} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-b-0">
                <Skeleton circle className="h-10 w-10 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className={cn("h-3.5", i % 2 ? "w-1/2" : "w-3/5")} />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="h-4 w-12 shrink-0" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
