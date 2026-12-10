import { Skeleton } from "@/components/ui/core";

// Schedule skeleton (v4): large title + subtitle · the segmented control · the team chip · KPI trio · a section bar and
// game rows (40px disc, two lines, the right column).
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading schedule">
      <h1 className="mb-1 text-large-title text-muted">Schedule</h1>
      <Skeleton className="mb-4 h-4 w-52 rounded-md" />
      <Skeleton className="mb-4 h-9 rounded-full md:max-w-sm" />
      <Skeleton className="mb-4 h-8 w-48 rounded-full" />
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <Skeleton className="h-3 w-14 rounded" />
            <Skeleton className="h-5 w-16 rounded" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-6 h-8 rounded-md lg:max-w-[calc(100%-24rem)]" />
      <div className="lg:max-w-[calc(100%-24rem)]">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex min-h-16 items-center gap-3 border-b border-line py-2">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-2/5 rounded" />
              <Skeleton className="h-3 w-1/3 rounded" />
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-3 w-10 rounded" />
              <Skeleton className="h-5 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
