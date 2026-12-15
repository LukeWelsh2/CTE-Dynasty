// Loading skeletons for live scoring + schedule pages (server-safe). Each sketches its page's Press Box anatomy, so
// nothing jumps when the page lands: the caps kicker bar over the page name (.t-display: 40px, 50px from md), the week
// chips, the status-only week banner, ruled section heads (SectionBarSkeleton) and rows.
import { SectionBarSkeleton, TabStripSkeleton } from "@/components/ui/core";
import { cn } from "@/lib/utils";

function Bar({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-sunken", className)} />;
}

/** A week chip row (32px grey chips). */
function ChipRow({ n = 9 }: { n?: number }) {
  return (
    <div className="-mx-4 mb-3 flex gap-2 overflow-hidden px-4 py-1.5 sm:mx-0 sm:px-0">
      {Array.from({ length: n }, (_, i) => (
        <Bar key={i} className="h-8 w-11 shrink-0 rounded-chip" />
      ))}
    </div>
  );
}

/** The kicker bar and the page name, as PageHeader draws them. */
function Head({ title, kicker = "w-40" }: { title: string; kicker?: string }) {
  return (
    <>
      <Bar className={cn("mb-1 h-4", kicker)} />
      <h1 className="t-display mb-4 text-muted">{title}</h1>
    </>
  );
}

/** Scores (/scoring): kicker and name, week chips, the Matchups head over the status banner and game blocks; a right
 *  rail (NFL Games, Big Plays) from lg. */
export function ScoreboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading scores">
      <Head title="Scores" />
      <ChipRow />
      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <SectionBarSkeleton title="Matchups" />
          <div className="mt-2 h-6 animate-pulse rounded-t-banner bg-brand-600/20" />
          <div className="divide-y divide-line">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-1 py-3">
                {[0, 1].map((j) => (
                  <div key={j} className="flex min-h-10 items-center gap-3">
                    <span className="grid w-10 place-items-center">
                      <Bar className="h-8 w-8 rounded-full" />
                    </span>
                    <div className="flex-1 space-y-1.5">
                      <Bar className="h-4 w-36" />
                      <Bar className="h-3 w-16" />
                    </div>
                    <Bar className="h-5 w-14" />
                  </div>
                ))}
                <Bar className="ml-[52px] mt-2 h-1" />
                <Bar className="ml-[52px] h-3 w-40" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-6 pt-6 lg:pt-0">
          {["NFL Games", "Big Plays"].map((t) => (
            <div key={t} className="space-y-2">
              <SectionBarSkeleton title={t} />
              {Array.from({ length: 4 }, (_, j) => (
                <Bar key={j} className="h-12 w-full" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** NFL Games (/scoring/nfl): kicker and name, week chips, the My Players Only chip, the status banner, a day head and
 *  game rows. */
export function NflGamesSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading NFL games">
      <Head title="NFL Games" kicker="w-32" />
      <ChipRow />
      <Bar className="mb-4 h-8 w-64 rounded-chip" />
      <div className="mb-4 h-6 animate-pulse rounded-t-banner bg-brand-600/20" />
      {[3, 6].map((rows, d) => (
        <div key={d} className="mb-6">
          <SectionBarSkeleton />
          <div className="divide-y divide-line">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-center gap-4 py-2.5">
                <div className="flex-1 space-y-2">
                  <Bar className="h-5 w-44" />
                  <Bar className="h-5 w-40" />
                  <Bar className="ml-[34px] h-3 w-48" />
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Bar className="h-4 w-20" />
                  <Bar className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MatchupSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading matchup" className="space-y-4">
      <div className="flex h-10 items-center justify-between">
        <Bar className="h-4 w-24" />
        <Bar className="h-4 w-20" />
      </div>
      <div className="-mx-4 bg-panel px-4 pb-3 pt-3 sm:mx-0 sm:rounded-card sm:px-5 sm:shadow-card">
        <div className="h-9 animate-pulse rounded-full bg-brand-600/20" />
        <div className="mx-auto mt-4 flex max-w-[560px] items-start justify-between gap-2">
          <Bar className="h-[52px] w-[52px] rounded-full" />
          <Bar className="mt-2 h-9 w-20" />
          <Bar className="mt-2 h-[34px] w-[34px] rounded-[9px]" />
          <Bar className="mt-2 h-9 w-20" />
          <Bar className="h-[52px] w-[52px] rounded-full" />
        </div>
        <Bar className="mx-auto mt-4 h-4 w-48" />
        <Bar className="mt-3 h-1.5 w-full" />
        <TabStripSkeleton tabs={3} className="mt-4" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex min-h-[76px] items-center gap-3 border-b border-line/70 last:border-0">
            <div className="flex-1 space-y-1.5">
              <Bar className="h-4 w-20" />
              <Bar className="h-3 w-14" />
              <Bar className="h-3 w-24" />
            </div>
            <Bar className="h-7 w-11" />
            <Bar className="h-7 w-11" />
            <div className="flex flex-1 flex-col items-end space-y-1.5">
              <Bar className="h-4 w-20" />
              <Bar className="h-3 w-14" />
              <Bar className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ScheduleSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading schedule">
      <Head title="Schedule" kicker="w-32" />
      <Bar className="mb-4 h-10 w-64 rounded-[10px]" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
        <div className="space-y-4">
          <div className="card grid grid-cols-4 overflow-hidden">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="space-y-2 px-3 py-3">
                <Bar className="h-3 w-10" />
                <Bar className="h-6 w-12" />
              </div>
            ))}
          </div>
          <div className="card overflow-hidden">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="flex min-h-[60px] items-center gap-3 border-b border-line/70 px-4 py-2 last:border-0">
                <Bar className="h-5 w-6" />
                <Bar className="h-7 w-7 rounded-md" />
                <div className="flex-1 space-y-1.5">
                  <Bar className="h-4 w-40" />
                  <Bar className="h-3 w-28" />
                </div>
                <Bar className="h-8 w-16" />
              </div>
            ))}
          </div>
        </div>
        <div className="card space-y-3 p-4">
          <Bar className="h-5 w-28" />
          {Array.from({ length: 5 }, (_, j) => (
            <Bar key={j} className="h-9 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
