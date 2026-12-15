// Loading skeletons for team pages (server-safe): the kit's shimmer blocks in the Press Box anatomy.
import { SectionBarSkeleton, Skeleton } from "@/components/ui/core";
import { cn } from "@/lib/utils";

/**
 * The Roster tab while it loads: the 56px team disc beside the 28px italic caps switcher title and two status lines,
 * the five quick tiles, the week row (Week ▾ · Overview / Optimize), the ruled Starters head and six player rows.
 * Same sizes as the real page so nothing jumps.
 */
export function RosterPageSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading your roster…</span>
      <div className="mb-4">
        <div className="flex items-center gap-3">
          <Skeleton circle className="h-14 w-14 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-7 w-48 max-w-full rounded-md" />
            <Skeleton className="h-3.5 w-56 max-w-full" />
            <Skeleton className="h-3.5 w-40 max-w-full" />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-2 sm:max-w-[560px]">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[54px] rounded-tile" />
          ))}
        </div>
      </div>
      <div className="mb-3 flex min-h-11 items-center gap-2">
        <Skeleton className="mr-auto h-6 w-28 rounded-md" />
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
      <SectionBarSkeleton title="Starters" />
      <ul>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
            <Skeleton className="h-7 w-11 shrink-0 rounded-md" />
            <Skeleton circle className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className={cn("h-3.5", i % 3 === 0 ? "w-3/5" : i % 3 === 1 ? "w-4/5" : "w-1/2")} />
              <Skeleton className="h-3 w-1/4" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="h-4 w-10 shrink-0" />
            <Skeleton className="h-4 w-10 shrink-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}
