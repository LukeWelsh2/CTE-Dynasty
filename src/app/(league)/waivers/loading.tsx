// Waivers & Budget skeleton (Press Box): the page name (no kicker), the KPI trio, then the two columns (one on
// phones): the Your Claims pointer and Recent Results; the Waiver Order (or Waiver Budget) under its ruled head.
import { SectionBarSkeleton, Skeleton } from "@/components/ui/core";

function Rows({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex min-h-16 items-center gap-3 border-b border-line py-2 last:border-b-0">
          <Skeleton circle className="h-9 w-9 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-36 rounded" />
            <Skeleton className="h-3 w-24 rounded" />
          </div>
          <Skeleton className="h-6 w-12 rounded" />
        </div>
      ))}
    </>
  );
}

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading waivers">
      <Skeleton className="mb-4 h-10 w-64 max-w-full rounded-md md:h-[50px] md:w-96" />
      <div className="grid grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5 px-2">
            <Skeleton className="h-3 w-14 rounded" />
            <Skeleton className="h-7 w-16 rounded" />
            <Skeleton className="h-3 w-12 rounded" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="space-y-6">
          <Skeleton className="h-16 rounded-bcard" />
          <div>
            <SectionBarSkeleton title="Recent Results" />
            <Rows n={4} />
          </div>
        </div>
        <div>
          <SectionBarSkeleton />
          <Rows n={5} />
        </div>
      </div>
    </div>
  );
}
