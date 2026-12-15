// Fallback loading state for every league page without a loading.tsx of its own (the League hub has its own:
// league/loading.tsx). It renders inside the app shell, so it only sketches a neutral Press Box page: the caps kicker
// and the page name, a tab strip (square ends over a hairline, never a capsule: history, settings, trades and the
// commissioner pages all open on tab rows), a ruled section head with the slash, and rows — never one particular
// page's layout. Pulse skeletons that stop under reduced motion.
import { SectionBarSkeleton, Skeleton, TabStripSkeleton } from "@/components/ui/core";

export default function LeagueLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <Skeleton className="mb-1 h-4 w-28" />
      <Skeleton className="mb-4 h-10 w-56 rounded-md md:h-[50px] md:w-72" />
      <TabStripSkeleton tabs={3} className="mb-5" />
      <SectionBarSkeleton />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
          <Skeleton circle className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={i % 3 === 0 ? "h-4 w-3/5 rounded" : i % 3 === 1 ? "h-4 w-2/5 rounded" : "h-4 w-1/2 rounded"} />
            <Skeleton className="h-3 w-4/5 rounded" />
          </div>
          <Skeleton className="h-4 w-10 shrink-0 rounded" />
        </div>
      ))}
    </div>
  );
}
