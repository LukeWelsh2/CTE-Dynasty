"use client";
// The Roster's week row (prototype `.weekrow`): "Week 12 ▾" opens the Week sheet; at the right the View button
// ("Overview ▾" → the View sheet) and Optimize (bolt; dimmed with its reason when the week is final or the lineup
// can't change). Optimize is left out for read-only rosters (another team).
import { Button } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function WeekRow({
  week,
  onWeek,
  viewLabel,
  onView,
  optimize,
  className,
}: {
  week: number;
  onWeek: () => void;
  viewLabel: string;
  onView: () => void;
  /** null: no Optimize button */
  optimize: { onClick: () => void; dimmed: boolean; reason?: string } | null;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={onWeek}
        data-week-picker=""
        aria-haspopup="dialog"
        aria-label={`Week ${week}: choose a week, next locks and byes`}
        className="-ml-1 mr-auto flex min-h-11 items-center gap-1 rounded-md px-1 text-title-2 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        Week {week}
        <Icon name="chevronDown" size={14} strokeWidth={2.25} />
      </button>
      <Button variant="secondary" size="sm" onClick={onView} data-view-picker="" aria-haspopup="dialog" aria-label={`Show ${viewLabel}`} className="gap-1 px-3">
        {viewLabel}
        <Icon name="chevronDown" size={12} strokeWidth={2.25} />
      </Button>
      {optimize && (
        <Button
          variant="tinted"
          size="sm"
          onClick={optimize.onClick}
          data-optimize=""
          aria-haspopup="dialog"
          aria-disabled={optimize.dimmed || undefined}
          aria-label={optimize.dimmed && optimize.reason ? `Optimize: ${optimize.reason}` : "Optimize"}
          className={cn("gap-1 px-3", optimize.dimmed && "opacity-dim")}
        >
          <Icon name="bolt" size={14} />
          Optimize
        </Button>
      )}
    </div>
  );
}
