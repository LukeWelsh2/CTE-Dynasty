// Research › Injuries' row: the S4-A player row (owner lead, the designation on line 3, an optional SLOT column) with
// the report's latest note and its small print under it, one full-bleed hairline below the pair. Server-safe.
import { PlayerDataRow } from "@/components/players/player-row";
import type { PlayerRowCol } from "@/components/players/player-row";
import { PracticeTag } from "@/components/players/tags";
import type { PlayerRowData } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

export function InjuryItem({
  row,
  status,
  severe,
  bodyPart,
  practice,
  practiceDerived,
  col,
  note,
  small,
}: {
  row: PlayerRowData;
  /** the designation ("Out", "Questionable", "IR"…) */
  status: string;
  /** Out / Doubtful and worse: the designation in the loss colour */
  severe: boolean;
  bodyPart?: string | null;
  practice?: string | null;
  practiceDerived?: boolean;
  col?: PlayerRowCol | null;
  note?: string | null;
  /** the grey line under the note (updated, est. return, who starts him) */
  small?: React.ReactNode;
}) {
  return (
    <div data-injury={row.id} className="-mx-4 border-b border-line last:border-b-0 [&>[data-row]>div]:border-b-0">
      <PlayerDataRow
        row={row}
        lead="owner"
        rowKey={`rs-inj-${row.id}`}
        className="px-4"
        cols={col ? [col] : []}
        line3={
          <span className="flex min-w-0 items-center gap-1.5 text-footnote">
            <b className={cn("shrink-0 font-bold", severe ? "text-loss" : "text-ink")}>{status}</b>
            {bodyPart && <span className="min-w-0 truncate text-muted">· {bodyPart}</span>}
            {practice && (
              <span className="shrink-0" title={practiceDerived ? "From the latest injury-report note" : "Practice participation"}>
                <PracticeTag value={practice} />
              </span>
            )}
          </span>
        }
      />
      {(note || small) && (
        <div className="-mt-1 pb-2.5 pl-[116px] pr-4 text-footnote text-muted">
          {note && <p className="line-clamp-2 [text-wrap:pretty]">{note}</p>}
          {small && <p className={cn("truncate", note && "mt-0.5")}>{small}</p>}
        </div>
      )}
    </div>
  );
}
