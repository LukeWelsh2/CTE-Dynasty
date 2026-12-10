// Loading skeletons for Standings / Power Rankings / Standings Breakdown (server-safe), in the v4 page anatomy: large
// title + subtitle, the segmented control (or the chip row), the KPI trio, a grey section bar and ranked rows
// (rank · 40px disc · two lines · two label-over-value columns).
import { cn } from "@/lib/utils";

function Bar({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-sunken", className)} />;
}

export function StandingsSkeleton({ title, rows = 12, segmented = true }: { title: string; rows?: number; segmented?: boolean; /** @deprecated the v4 pages have no rail */ rail?: boolean }) {
  return (
    <div aria-busy="true" aria-label={`Loading ${title}`}>
      <h1 className="text-large-title text-muted">{title}</h1>
      <Bar className="mb-4 mt-1.5 h-4 w-56" />
      {segmented ? (
        <Bar className="mb-4 h-9 w-full rounded-full md:max-w-sm" />
      ) : (
        <div className="mb-4 flex gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Bar key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
      )}
      <div className="mb-4 grid grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <Bar className="h-3 w-14" />
            <Bar className="h-6 w-12" />
          </div>
        ))}
      </div>
      <Bar className="h-8 w-full rounded-md" />
      <div className="[&>div+div]:border-t [&>div+div]:border-line">
        {Array.from({ length: rows }, (_, j) => (
          <div key={j} className="flex min-h-16 items-center gap-3 py-2">
            <Bar className="h-4 w-4" />
            <Bar className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Bar className="h-4 w-36" />
              <Bar className="h-3 w-24" />
            </div>
            <Bar className="h-8 w-10" />
            <Bar className="h-8 w-8" />
          </div>
        ))}
      </div>
    </div>
  );
}
