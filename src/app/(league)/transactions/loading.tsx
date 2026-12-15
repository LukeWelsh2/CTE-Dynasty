import { SectionBarSkeleton, Skeleton } from "@/components/ui/core";

// Transactions skeleton (Press Box): the kicker and the large title, then the log first (its heading, the type chips,
// the Filters row, a day bar and rows); from lg the League Trades rail beside it.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading transactions">
      <Skeleton className="mb-1 h-4 w-28 rounded" />
      <Skeleton className="mb-4 h-10 w-56 max-w-full rounded-md md:h-[50px] md:w-72" />
      <div className="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        <div className="min-w-0">
          <Skeleton className="h-6 w-44 rounded-md" />
          <div className="mt-3 flex gap-2 overflow-hidden">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-20 shrink-0 rounded-full" />
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="ml-auto h-9 w-16 rounded-full" />
          </div>
          <Skeleton className="mt-3 h-4 w-40 rounded" />
          <SectionBarSkeleton className="mt-3" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex gap-3 border-b border-line py-3">
              <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-1/2 rounded" />
                <Skeleton className="h-3 w-20 rounded" />
                <Skeleton className="h-4 w-4/5 rounded" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden min-w-0 lg:block">
          <SectionBarSkeleton title="League Trades" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line py-2">
              <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-3/5 rounded" />
                <Skeleton className="h-3 w-4/5 rounded" />
              </div>
            </div>
          ))}
          <Skeleton className="mt-6 h-16 rounded-bcard" />
        </div>
      </div>
    </div>
  );
}
