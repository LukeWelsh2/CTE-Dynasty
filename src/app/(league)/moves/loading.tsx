// Moves skeleton (spec-moves §2.10, Press Box P3.13): the 22px team title and its one fact line, the
// [Waivers · Trades] tab strip, then the Waivers blocks where the page puts them (search · position switch · Free
// Agents bar + rows · Watching · On Waivers Now · Rostered Players). Section heads are the ruled bars.
import { SectionBarSkeleton, Skeleton, TabStripSkeleton } from "@/components/ui/core";

function RowSk() {
  return (
    <div className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
      <Skeleton circle className="h-7 w-7 shrink-0" />
      <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-32 rounded" />
        <Skeleton className="h-3 w-24 rounded" />
      </div>
      <Skeleton className="h-8 w-16 rounded" />
    </div>
  );
}

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading moves" data-sk="moves">
      <div className="sm:max-w-[560px]">
        {/* the 22/26 italic caps team name, then the 15/20 fact line */}
        <Skeleton className="h-[26px] w-56 max-w-full rounded" />
        <Skeleton className="mt-1 h-5 w-64 max-w-full rounded" />
        <TabStripSkeleton tabs={2} className="mb-4 mt-4" />
        <Skeleton className="h-10 rounded-full" />
        <Skeleton className="mt-4 h-8 rounded-full" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div>
            <SectionBarSkeleton title="Free Agents" />
            <RowSk />
            <RowSk />
            <RowSk />
          </div>
        </div>
        <div className="space-y-6">
          <div>
            <SectionBarSkeleton title="On Waivers Now" />
            <RowSk />
          </div>
          <div>
            <SectionBarSkeleton title="Rostered Players" />
            <RowSk />
            <RowSk />
            <RowSk />
          </div>
        </div>
      </div>
    </div>
  );
}
