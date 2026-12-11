// Moves skeleton (spec-moves §2.10): the team header, the segmented control, then the Waivers blocks where the page
// puts them (search · position · Free Agents bar + rows · Search Free Agents card · Your Claims · Rostered Players).
import { Skeleton } from "@/components/ui/core";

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
        <div className="flex items-center gap-3">
          <Skeleton circle className="h-16 w-16 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-44 rounded" />
            <Skeleton className="h-3.5 w-56 rounded" />
            <Skeleton className="h-3.5 w-40 rounded" />
          </div>
        </div>
        <Skeleton className="mb-4 mt-[9px] h-8 rounded-full" />
        <Skeleton className="h-10 rounded-full" />
        <Skeleton className="mt-4 h-8 rounded-full" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <Skeleton className="h-8 rounded-md" />
            <RowSk />
            <RowSk />
            <RowSk />
            <Skeleton className="mt-2 h-16 rounded-bcard" />
          </div>
          <div>
            <Skeleton className="h-8 rounded-md" />
            <RowSk />
          </div>
        </div>
        <div>
          <Skeleton className="h-8 rounded-md" />
          <RowSk />
          <RowSk />
          <RowSk />
          <RowSk />
        </div>
      </div>
    </div>
  );
}
