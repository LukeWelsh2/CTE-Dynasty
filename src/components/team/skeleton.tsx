// Loading skeletons for team pages (server-safe): the kit's shimmer blocks on solid cards.
import { Skeleton } from "@/components/ui/core";
import { cn } from "@/lib/utils";

export function TeamPageSkeleton({ title, panels = 3 }: { title: string; panels?: number }) {
  return (
    <div aria-busy="true" aria-label={`Loading ${title}`}>
      <div className="mb-3 flex gap-3 overflow-hidden border-b border-line pb-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-5 w-24 shrink-0" />
        ))}
      </div>
      <Skeleton className="mb-2 h-3 w-32" />
      <div className="mb-4 text-large-title text-faint/60">{title}</div>
      {/* the summary strip: one card, four numbers */}
      <div className="card mb-4 grid grid-cols-4 gap-px overflow-hidden bg-line/80 dark:bg-white/[0.07]">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-panel px-3 py-3">
            <Skeleton className="mb-2 h-3 w-12" />
            <Skeleton className="h-6 w-14" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: panels }, (_, i) => (
          <div key={i} className={cn("card overflow-hidden", i === 0 && "lg:col-span-2")}>
            <div className="px-4 pb-2 pt-4">
              <Skeleton className="h-4 w-40" />
            </div>
            <div className="space-y-2.5 px-4 pb-4">
              {Array.from({ length: 5 }, (_, j) => (
                <Skeleton key={j} className="h-6 w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The Roster tab while it loads (REF/00): the 56px team disc with three lines, the five quick tiles, the week row
 * (Week ▾ · View · Optimize), the Starters bar and six player rows. Same sizes as the real page so nothing jumps.
 */
export function RosterPageSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading your roster…</span>
      <div className="mb-4">
        <div className="flex items-center gap-3">
          <Skeleton circle className="h-14 w-14 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-44 max-w-full rounded-md" />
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
      <div className="flex min-h-8 items-center rounded-md bg-sunken px-4">
        <span className="text-sbar text-ink">Starters</span>
      </div>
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
