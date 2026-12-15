"use client";
// The Roster's week row (prototype `.weekrow`): "WEEK 12 ▾" in the voice (22/24 caps) opens the Week sheet; at the
// right the View button ("Overview ▾" → the View sheet) and Optimize (bolt; dimmed with its reason when the week is
// final or the lineup can't change). Optimize is left out for read-only rosters (another team), the View button where
// a page has no views. WeekRowLinks is the same row for a server page (Insights, I-009/I-059): "WEEK 12 ▾" opens a
// small week chooser whose chips are links (?week=N).
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { weekHref, type WeekNav } from "./week-picker";

export function WeekRow({
  week,
  onWeek,
  viewLabel,
  onView,
  optimize,
  className,
  weekLabel,
}: {
  week: number;
  onWeek: () => void;
  /** the View button's label ("Overview"); left out: no View button */
  viewLabel?: string;
  onView?: () => void;
  /** null: no Optimize button */
  optimize: { onClick: () => void; dimmed: boolean; reason?: string } | null;
  className?: string;
  /** the week button's accessible name (default: the Roster's Week sheet) */
  weekLabel?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={onWeek}
        data-week-picker=""
        aria-haspopup="dialog"
        aria-label={weekLabel ?? `Week ${week}: choose a week, next locks and byes`}
        className="-ml-1 mr-auto flex min-h-11 items-center gap-1 rounded-md px-1 font-voice text-week uppercase text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        Week {week}
        <Icon name="chevronDown" size={14} strokeWidth={2.25} />
      </button>
      {viewLabel && onView && (
        <Button variant="secondary" size="sm" onClick={onView} data-view-picker="" aria-haspopup="dialog" aria-label={`Show ${viewLabel}`} className="gap-1 px-3">
          {viewLabel}
          <Icon name="chevronDown" size={12} strokeWidth={2.25} />
        </Button>
      )}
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

/**
 * The Roster's week row on a server page: "WEEK 12 ▾" opens a week chooser (the season's weeks as chips that link to
 * ?week=N, the current week marked Now). `firstWeek` is settings.general.firstWeek.
 */
export function WeekRowLinks({ nav, firstWeek = 1, className }: { nav: WeekNav; firstWeek?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const first = Math.max(1, firstWeek);
  const weeks = Array.from({ length: Math.max(0, nav.maxWeek - first + 1) }, (_, i) => first + i);
  return (
    <>
      <WeekRow week={nav.week} onWeek={() => setOpen(true)} optimize={null} weekLabel={`Week ${nav.week}: choose a week`} className={className} />
      <Modal open={open} onClose={() => setOpen(false)} title="Choose a Week" subtitle={`Week ${nav.week}`}>
        <nav aria-label="Choose a week">
          <ul className="flex flex-wrap gap-1">
            {weeks.map((w) => (
              <li key={w}>
                <Link
                  href={weekHref(nav, w)}
                  onClick={() => setOpen(false)}
                  aria-current={w === nav.week ? "page" : undefined}
                  className={cn(
                    "inline-flex h-11 min-w-11 flex-col items-center justify-center rounded-chip px-2 text-callout font-medium transition-colors",
                    w === nav.week ? "bg-accent text-surface" : "bg-sunken text-ink active:bg-pressed-fill",
                  )}
                >
                  <span className="numeral leading-none">{w}</span>
                  {w === nav.currentWeek && <span className={cn("mt-0.5 t-label leading-none", w === nav.week ? "text-surface/80" : "text-muted")}>Now</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Modal>
    </>
  );
}
