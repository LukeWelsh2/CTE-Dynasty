import { SectionBarSkeleton, Skeleton } from "@/components/ui/core";

// Schedule skeleton (Press Box): the kicker bar over the page name (.t-display), the My Games / All Games switch
// (a 32px capsule), the team chip, the This Week head over one game row, then the Regular Season head and its game
// rows (40px disc, two lines, the right column).
function GameRowSkeleton() {
  return (
    <div className="flex min-h-16 items-center gap-3 border-b border-line py-2">
      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-4 w-2/5 rounded" />
        <Skeleton className="h-3 w-1/3 rounded" />
      </div>
      <Skeleton className="h-5 w-24 rounded" />
    </div>
  );
}

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading schedule">
      <Skeleton className="mb-1 h-4 w-44 rounded-md" />
      <h1 className="t-display mb-4 text-muted">Schedule</h1>
      <Skeleton className="mb-4 h-8 w-52 rounded-full" />
      <Skeleton className="mb-4 h-8 w-56 rounded-chip" />
      <div className="lg:max-w-[calc(100%-24rem)]">
        <SectionBarSkeleton title="This Week" />
        <GameRowSkeleton />
        <SectionBarSkeleton title="Regular Season" className="mt-6" />
        {Array.from({ length: 8 }, (_, i) => (
          <GameRowSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
