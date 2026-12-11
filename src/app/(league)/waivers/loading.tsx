// Waivers & Budget skeleton: large title, the Transactions | Waivers & Budget control, the KPI trio, then grey bars
// over rows in the page's two columns (one column on phones).
import { Skeleton } from "@/components/ui/core";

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
      <Skeleton className="mb-2 h-8 w-56 rounded-lg" />
      <Skeleton className="mb-4 h-4 w-64 rounded" />
      <Skeleton className="mb-3 h-8 w-full rounded-full sm:w-80" />
      <Skeleton className="h-[72px] rounded-card" />
      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="space-y-6">
          <div>
            <Skeleton className="h-8 rounded-md" />
            <Rows n={2} />
          </div>
          <div>
            <Skeleton className="h-8 rounded-md" />
            <Rows n={4} />
          </div>
        </div>
        <div>
          <Skeleton className="h-8 rounded-md" />
          <Rows n={5} />
        </div>
      </div>
    </div>
  );
}
