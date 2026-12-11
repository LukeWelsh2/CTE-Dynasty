"use client";
// Research › Stats on phones: the S4-A player rows (add / owner lead, owner word, game line, FPTS and the sorted stat)
// with a row expander: the chevron opens a grey tile with every column the md+ table shows for the time frame
// (FPTS, Avg, Proj, Age, Bye, Contract and the position's stat columns), so no column is dropped on a phone. A tap on
// the row itself opens the player card, as everywhere in Research.
import { useState } from "react";
import { WatchStar } from "@/components/players/player-actions";
import { PlayerDataRow, type PlayerRowCol } from "@/components/players/player-row";
import { Icon } from "@/components/ui/icons";
import type { PlayerRowData } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

export interface StatsListItem {
  row: PlayerRowData;
  cols: PlayerRowCol[];
  /** the expander's cells, in the table's column order */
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
        return (
          <div key={id} data-stats-row={id} className="-mx-4 border-b border-line last:border-b-0 [&>[data-row]>div]:border-b-0">
            <PlayerDataRow
              row={it.row}
              lead={hasTeam ? "acquire" : "owner"}
              rowKey={`rs-st-${id}`}
              className="px-4"
              cols={it.cols}
              action={
                <button
                  type="button"
                  onClick={() => toggle(id)}
                  aria-expanded={isOpen}
                  aria-controls={`rs-st-x-${id}`}
                  aria-label={`${isOpen ? "Hide" : "Show"} all stats for ${it.row.name}`}
                  className="grid h-11 w-8 place-items-center rounded-full text-muted transition-colors duration-press active:bg-pressed [@media(hover:hover)]:hover:text-ink"
                >
                  <Icon name="chevronDown" size={12} className={cn("transition-transform duration-200 motion-reduce:transition-none", isOpen && "rotate-180")} />
                </button>
              }
            />
            {isOpen && (
              <div id={`rs-st-x-${id}`} className="px-4 pb-3">
                <dl className="grid grid-cols-4 gap-x-2 gap-y-2.5 rounded-xl bg-sunken px-3 py-2.5 min-[400px]:grid-cols-5">
                  {it.detail.map((d) => (
                    <div key={d.label} title={d.title} className="min-w-0">
                      <dt className="truncate font-label text-label uppercase text-muted">{d.label}</dt>
                      <dd className="numeral truncate text-callout text-ink">{d.value}</dd>
                    </div>
                  ))}
                </dl>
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
