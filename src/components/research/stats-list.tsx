"use client";
// Research › Stats on phones: the S4-A player rows (add / owner lead, owner word, game line, FPTS and the sorted stat)
// with the roster row's geometry (I-092: no chevron column). The stat block is the row expander: a tap on the two
// numbers opens a grey tile with the columns the row doesn't show (Avg, Proj, Age, Bye, Contract and the position's stat
// columns for the time frame) and the Watch List star, so no column is dropped on a phone. A tap anywhere else on the
// row opens the player card, as everywhere in Research. Below 400px the game line takes OppLine's compact form
// ("vs TEN 1:00").
//
// Also StickyHeadScroller: the md+ tables' sideways scroller whose header row follows the page while the table scrolls
// past (I-094: the page scrolls, not the table, so CSS `position: sticky` can't reach the window through the
// overflow-x wrapper).
import { useEffect, useRef, useState } from "react";
import { WatchStar } from "@/components/players/player-actions";
import { PlayerDataRow, type PlayerRowCol } from "@/components/players/player-row";
import { RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import type { PlayerRowData } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

export interface StatsListItem {
  row: PlayerRowData;
  cols: PlayerRowCol[];
  /** the expander's cells, in the table's column order (the ones already on the row are left out) */
  detail: { label: string; value: string; title?: string }[];
  watched: boolean;
}

export function StatsList({ items, hasTeam }: { items: StatsListItem[]; hasTeam: boolean }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div>
      {items.map((it) => {
        const id = it.row.id;
        const isOpen = open.has(id);
        const onRow = new Set(it.cols.map((c) => c.label.toUpperCase()));
        const more = it.detail.filter((d) => !onRow.has(d.label.toUpperCase()));
        return (
          <div key={id} data-stats-row={id} className="-mx-4 border-b border-line last:border-b-0 [&>[data-row]>div]:border-b-0">
            <PlayerDataRow
              row={it.row}
              lead={hasTeam ? "acquire" : "owner"}
              rowKey={`rs-st-${id}`}
              className="px-4"
              compactGame="narrow"
              cols={[]}
              action={
                <button
                  type="button"
                  onClick={() => toggle(id)}
                  aria-expanded={isOpen}
                  aria-controls={`rs-st-x-${id}`}
                  className="mr-1 flex min-h-12 flex-col items-center justify-center rounded-md pt-1 transition-colors duration-press active:bg-pressed active:duration-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                >
                  <span className="flex items-center gap-1">
                    {it.cols.slice(0, 2).map((c) => (
                      <RosterStat key={c.label} label={c.label} value={c.value} tone={c.tone} title={c.title} />
                    ))}
                  </span>
                  {/* the small chevron under the numbers (no chevron column: I-092) */}
                  <Icon name="chevronDown" size={12} className={cn("text-muted transition-transform duration-200 motion-reduce:transition-none", isOpen && "rotate-180")} />
                  <span className="sr-only">{`${isOpen ? "Hide" : "Show"} all stats for ${it.row.name}`}</span>
                </button>
              }
            />
            {isOpen && (
              <div id={`rs-st-x-${id}`} className="px-4 pb-3">
                {more.length > 0 && (
                  <dl className="grid grid-cols-4 gap-x-2 gap-y-2.5 rounded-xl bg-sunken px-3 py-2.5 min-[400px]:grid-cols-5">
                    {more.map((d) => (
                      <div key={d.label} title={d.title} className="min-w-0">
                        <dt className="truncate t-label text-muted">{d.label}</dt>
                        <dd className="t-figure truncate text-figure-md text-ink">{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="mt-1.5 flex items-center gap-1 text-footnote text-muted">
                  <WatchStar playerId={id} watched={it.watched} playerName={it.row.name} />
                  <span>Watch List</span>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A table's sideways scroller (overflow-x-auto) whose header row follows the page: while the table scrolls past the
 * top of the window the <thead> cells are moved down by `--thead-y` (give them `[transform:translateY(var(--thead-y,0px))]`
 * and a z-index), never past the table's end. `top` is what covers the window's top edge (md+: nothing).
 */
export function StickyHeadScroller({ children, className, top = 0 }: { children: React.ReactNode; className?: string; top?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let last = -1;
    const update = () => {
      raf = 0;
      const head = el.querySelector("thead");
      if (!head) return;
      const rect = el.getBoundingClientRect();
      const y = Math.round(Math.max(0, Math.min(rect.height - head.offsetHeight, top - rect.top)));
      if (y !== last) {
        last = y;
        el.style.setProperty("--thead-y", `${y}px`);
        el.toggleAttribute("data-stuck", y > 0);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [top]);
  return (
    <div ref={ref} className={cn("scroll-thin overflow-x-auto", className)}>
      {children}
    </div>
  );
}
