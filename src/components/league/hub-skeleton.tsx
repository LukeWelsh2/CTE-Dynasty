// The League hub's loading shape (league/loading.tsx and the (league) fallback): the identity header, the five tiles,
// the blue week banner over score tiles, the button-card stack, then a section of rows — and on desktop the second
// column. The kit's pulse Skeleton (stops under reduced motion).
import { Skeleton } from "@/components/ui/core";
import { cn } from "@/lib/utils";

function Rows({ n, className }: { n: number; className?: string }) {
  return (
    <div className={cn("[&>*+*]:border-t [&>*+*]:border-line", className)}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex min-h-16 items-center gap-3 py-2.5">
          <Skeleton circle className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={cn("h-3.5", i % 2 ? "w-2/5" : "w-3/5")} />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-10 shrink-0" />
        </div>
      ))}
    </div>
  );
}

function Cards({ n }: { n: number }) {
  return (
    <div className="grid gap-2">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex h-12 items-center justify-between rounded-bcard bg-raised px-4 shadow-bcard">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      ))}
    </div>
  );
}

export function HubSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-8">
      <span className="sr-only">Loading…</span>
      <div className="min-w-0 space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton circle className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-6 w-44 rounded-lg" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
            <Skeleton className="h-3.5 w-52 max-w-full" />
          </div>
        </div>
        <div className="grid grid-cols-5 gap-2 sm:max-w-[560px]">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[54px] rounded-tile" />
          ))}
        </div>
        <div>
          <div className="h-6 rounded-t-banner bg-brand-600/80" />
          <div className="mt-2 flex gap-2 overflow-hidden">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-[88px] w-[148px] shrink-0 rounded-bcard" />
            ))}
          </div>
        </div>
        <div className="lg:hidden">
          <Cards n={7} />
        </div>
        <div className="pt-2">
          <Skeleton className="mb-2 h-5 w-36" />
          <Rows n={5} />
        </div>
      </div>
      <div className="hidden min-w-0 space-y-6 lg:block">
        <Cards n={7} />
        <div>
          <Skeleton className="mb-2 h-5 w-32" />
          <Rows n={4} />
        </div>
      </div>
    </div>
  );
}
