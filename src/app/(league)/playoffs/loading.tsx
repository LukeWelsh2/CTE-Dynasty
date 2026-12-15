// Playoff Bracket while it loads, in the page's anatomy: the kicker line, the page name in t-display, the Standings tab
// strip, the bracket switch (the 32px capsule), a 3-column bracket of card skeletons in the board's own geometry (QF
// 0/68/136/204, SF 34/170, final 102), then the Championship Odds bar and a few rows (the rail from xl).
import { SectionBarSkeleton, Skeleton, TabStripSkeleton } from "@/components/ui/core";

const COLS: [number, number, number][] = [
  [4, 0, 68],
  [2, 34, 136],
  [1, 102, 0],
];

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading the bracket">
      <div className="mb-1 flex h-4 items-center">
        <Skeleton className="h-3 w-56" />
      </div>
      <h1 className="t-display text-muted">Playoff Bracket</h1>
      <TabStripSkeleton tabs={4} className="mb-4 mt-4" />
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start xl:gap-x-8">
        <div className="min-w-0">
          <Skeleton className="h-8 w-full rounded-full md:max-w-md" />
          <div className="relative mt-4 grid h-[304px] grid-cols-3 gap-4 md:max-w-[720px] xl:max-w-none">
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
        </div>
        <div className="mt-6 min-w-0 md:max-xl:max-w-[720px] xl:mt-0">
          <SectionBarSkeleton />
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
      </div>
    </div>
  );
}
