// Research › Injuries' phone row: the S4-A player row (owner lead, the injury on line 3, the SLOT column for a starter)
// with the report's latest note and its small print under it, one full-bleed hairline below the pair. The whole row
// opens the player card. Server-safe.
//
// Line 3 names the designation only where the group does not (I-090): under "Out" it reads "Quadriceps · LP"; in the
// mixed groups (IR / PUP, Other) and when grouped by game or team it reads "IR · Shoulder". It is one run of text that
// wraps after the dot when it does not fit (360px: "Questionable ·" / "Shoulder LP"), so no word is cut.
import { PlayerDataRow } from "@/components/players/player-row";
import type { PlayerRowCol } from "@/components/players/player-row";
import { PracticeTag } from "@/components/players/tags";
import type { PlayerRowData } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

export function InjuryItem({
  row,
  status,
  severe,
  showStatus = true,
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
  /** write the designation on line 3 (false under a bar that already names it) */
  showStatus?: boolean;
  bodyPart?: string | null;
  practice?: string | null;
  practiceDerived?: boolean;
  col?: PlayerRowCol | null;
  note?: string | null;
  /** the grey line under the note ("Your starter · Updated 3h ago · est. return Dec 14") */
  small?: React.ReactNode;
}) {
  const line3 =
    showStatus || bodyPart || practice ? (
      <span className="min-w-0 text-footnote leading-4 [overflow-wrap:anywhere]">
        {showStatus && <b className={cn("font-bold", severe ? "text-loss" : "text-ink")}>{status}</b>}
        {showStatus && bodyPart && <span className="text-muted">{"\u00a0· "}</span>}
        {bodyPart && <span className={showStatus ? "text-muted" : "text-ink"}>{bodyPart}</span>}
        {practice && (
          <>
            {(showStatus || bodyPart) && " "}
            <span className="inline-block align-[-3px]" title={practiceDerived ? "From the latest injury-report note" : "Practice participation"}>
              <PracticeTag value={practice} />
            </span>
          </>
        )}
      </span>
    ) : (
      false
    );
  return (
    <div data-injury={row.id} className="-mx-4 border-b border-line last:border-b-0 [&>[data-row]>div]:border-b-0">
      <PlayerDataRow row={row} lead="owner" rowKey={`rs-inj-${row.id}`} className="px-4" cols={col ? [col] : []} line3={line3} line3Wrap />
      {(note || small) && (
        <div className="-mt-1 pb-2.5 pl-[116px] pr-4 text-footnote text-muted">
          {note && <p className="line-clamp-2 [text-wrap:pretty]">{note}</p>}
          {/* wraps rather than cutting "est. return Dec 14" at 360px */}
          {small && <p className={cn("[text-wrap:pretty]", note && "mt-0.5")}>{small}</p>}
        </div>
      )}
    </div>
  );
}
