// Fallback loading state for every league page without a loading.tsx of its own (the League hub has its own:
// league/loading.tsx). It renders inside the app shell, so it only sketches a neutral v4 page: large title + subtitle,
// a segmented control, a grey section bar and rows — never one particular page's layout. Pulse skeletons that stop
// under reduced motion.
import { Skeleton } from "@/components/ui/core";

export default function LeagueLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <Skeleton className="mb-2 h-9 w-56 rounded-lg" />
      <Skeleton className="mb-5 h-4 w-40 rounded-md" />
      <Skeleton className="mb-5 h-9 w-full rounded-full md:max-w-sm" />
      <Skeleton className="h-8 rounded-md" />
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
