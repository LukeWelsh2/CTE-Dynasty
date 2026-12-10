import { Skeleton } from "@/components/ui/core";

// Transactions skeleton (v4): large title · KPI four · League Trades bar + rows · log header, chips, a day bar + rows.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading transactions">
      <Skeleton className="mb-2 h-9 w-56 rounded-lg" />
      <Skeleton className="mb-5 h-4 w-32 rounded-md" />
      <div className="grid grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <Skeleton className="h-3 w-14 rounded" />
            <Skeleton className="h-5 w-8 rounded" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-6 h-8 rounded-md" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line py-2">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-3/5 rounded" />
            <Skeleton className="h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
      <Skeleton className="mt-8 h-6 w-44 rounded-md" />
      <div className="mt-3 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-20 shrink-0 rounded-full" />
        ))}
      </div>
      <Skeleton className="mt-4 h-8 rounded-md" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-line py-3">
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-1/2 rounded" />
            <Skeleton className="h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}
