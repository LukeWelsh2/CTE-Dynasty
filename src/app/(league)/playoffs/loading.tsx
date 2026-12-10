// Playoff Bracket while it loads: the title, the state line, the segmented control and a 3-column bracket of card
// skeletons in the board's own geometry (QF 0/68/136/204, SF 34/170, final 102), then a few odds rows.
import { Skeleton } from "@/components/ui/core";

const COLS: [number, number, number][] = [
  [4, 0, 68],
  [2, 34, 136],
  [1, 102, 0],
];

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading the bracket" className="lg:max-w-3xl">
      <h1 className="text-large-title text-ink">Playoff Bracket</h1>
      <Skeleton className="mt-2 h-3.5 w-3/5" />
      <Skeleton className="mt-4 h-8 w-full rounded-md" />
      <div className="relative mt-4 grid h-[304px] grid-cols-3 gap-4">
        {COLS.map(([n, y0, step], c) => (
          <div key={c} className="relative">
            <Skeleton className="h-3 w-3/4" />
            {Array.from({ length: n }, (_, i) => (
              <div key={i} className="absolute inset-x-0" style={{ top: 42 + y0 + i * step }}>
                <Skeleton className="h-14 rounded-md" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <Skeleton className="mt-6 h-8 w-full rounded-md" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex h-16 items-center gap-3 border-b border-line">
          <Skeleton circle className="h-10 w-10" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-8 w-12" />
        </div>
      ))}
    </div>
  );
}
