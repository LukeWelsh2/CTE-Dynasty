// Loading skeletons for Standings / Power Rankings / Standings Breakdown (server-safe), in the Press Box page anatomy:
// the kicker line, the page name in t-display (so the page doesn't jump when it lands), the Standings tab strip, the
// KPI trio, the view switch (the 32px capsule: Overall · Divisions · All-Play), a ruled section bar and ranked rows
// (rank · 40px disc · two lines · two figures).
import { SectionBarSkeleton, Skeleton, TabStripSkeleton } from "@/components/ui/core";

export function StandingsSkeleton({
  title,
  rows = 12,
  segmented = true,
  tabs = 4,
}: {
  title: string;
  rows?: number;
  /** the page's view switch under the tabs (a capsule) */
  segmented?: boolean;
  /** the Standings tab strip's tab count (Standings · Breakdown · Power · Bracket) */
  tabs?: number;
  /** @deprecated the pages have no rail */
  rail?: boolean;
}) {
  return (
    <div aria-busy="true" aria-label={`Loading ${title}`}>
      {/* the kicker line (13/16) over the page name */}
      <div className="mb-1 flex h-4 items-center">
        <Skeleton className="h-3 w-48" />
      </div>
      <h1 className="t-display text-muted">{title}</h1>
      <TabStripSkeleton tabs={tabs} className="mb-4 mt-4" />
      <div className="mb-4 grid grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-6 w-12" />
          </div>
        ))}
      </div>
      {segmented && <Skeleton className="mb-4 h-8 w-full rounded-full md:max-w-sm" />}
      <SectionBarSkeleton />
      <div className="[&>div+div]:border-t [&>div+div]:border-line">
        {Array.from({ length: rows }, (_, j) => (
          <div key={j} className="flex min-h-16 items-center gap-3 py-2">
            <Skeleton className="ml-2 h-4 w-4" />
            <Skeleton circle className="h-10 w-10" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-5 w-10" />
            <Skeleton className="h-5 w-10" />
          </div>
        ))}
      </div>
    </div>
  );
}
