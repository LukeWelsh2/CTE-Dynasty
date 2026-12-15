// The Matchup page's loading state: the week banner, the scoreboard (two discs and scores, the win line and bar), the
// tab strip (square ends over a hairline: the first-name tabs), the ruled Starters head and mirrored 68px rows.
import { SectionBarSkeleton, Skeleton, TabStripSkeleton } from "@/components/ui/core";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading matchup">
      <div className="h-6 rounded-t-banner bg-brand-600/25 motion-safe:animate-pulse" />
      <div className="mx-auto max-w-[560px] pt-4">
        <div className="flex items-start justify-between gap-2">
          <Skeleton circle className="h-14 w-14" />
          <Skeleton className="mt-2 h-10 w-20" />
          <Skeleton className="mt-2 h-10 w-20" />
          <Skeleton circle className="h-14 w-14" />
        </div>
        <Skeleton className="mx-auto mt-4 h-4 w-44" />
        <Skeleton className="mt-3 h-1.5 w-full" />
      </div>
      <TabStripSkeleton tabs={3} className="mt-6" />
      <SectionBarSkeleton title="Starters" className="mt-3.5" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="grid min-h-[68px] grid-cols-[minmax(0,1fr)_118px_minmax(0,1fr)] items-start gap-x-2 border-b border-line pt-2.5">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="flex justify-between">
            <Skeleton className="h-7 w-11" />
            <Skeleton className="h-7 w-11" />
          </div>
          <div className="flex flex-col items-end space-y-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}
