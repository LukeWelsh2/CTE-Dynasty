// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Owner words (Stage 4 shared piece, S4-A). Server-safe: no hooks here (OwnerWordText, which measures its room, is a
// client leaf in ./owner-word-text, re-exported below).
//
// The one grammar every player list uses for "whose is he?" (UX spec-moves §2.13.5 / spec-research §2.2), so the same
// player reads the same on Research, Moves, the search sheet and the card. Build the word with `ownerWord()` /
// `ownerWordFor()` (@/lib/players/logic, @/lib/players/context) or take `PlayerRowData.owner`.
//
//   <OwnerWordText word={w} />          line 2 of a row: "· AAA YOU" (your team by its code), "· Team B",
//                                       "· Waivers · Clears Sat", "· Locked", "· Free agent". It fills the rest of the
//                                       line and takes the short form ("· BBB", "· Clears Sat", "· FA") whenever the
//                                       full one would be cut; `short` forces it. The YOU tag never truncates: when
//                                       "· AAA YOU" would be cut, the code gives way ("· YOU", then "YOU").
//   <OwnerLead word={w} />              the 36px lead of an owner-lead list (Stats, Trends, ADP, the search sheet):
//                                       "YOU" in our blue or the team code in grey caps; nothing for a free agent
//                                       (the ⊕ from player-actions' AcquireLead goes there instead).
//   showOwnerWordInLeadList(w)          an add / owner-lead list carries the line-2 word only for a claim (the lead
//                                       already says YOU, the code or "add now").
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import { teamLabel } from "@/lib/manager-label";
import type { OwnerWord } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

export { OwnerWordText } from "./owner-word-text";

/** The lead column of an owner-lead list: YOU (our blue) or the owning team's code (grey caps; the tooltip names the
 *  team with its manager's first name: "Avery - Gridiron Gang"). */
export function OwnerLead({ word, className }: { word: OwnerWord; className?: string }) {
  if (word.kind !== "mine" && word.kind !== "team") return <span aria-hidden className={cn("block w-9", className)} />;
  return (
    <span
      title={teamLabel(word.text, word.manager)}
      className={cn("flex h-[46px] w-9 items-center justify-center font-label text-label uppercase", word.you ? "text-brand-600 dark:text-brand-400" : "text-muted", className)}
    >
      {word.you ? "You" : word.short}
    </span>
  );
}

/** In an add / owner-lead list, line 2 names the owner only for a claim ("· Waivers · Clears Sat", "· Locked"). */
export function showOwnerWordInLeadList(word: OwnerWord): boolean {
  return word.kind === "waivers" || word.kind === "locked";
}
