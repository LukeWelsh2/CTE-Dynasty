// Research › Depth Charts' table: a row per NFL team (logo, code, bye) frozen at the left, then one cell per depth spot
// (Starter · Backup · 3rd …, receivers WR1–WR6) and the deeper names. A cell is the player's name with his injury letter
// over his owner marker in this league (YOU, the team's code, Free agent, On waivers, Locked); tapping it opens his
// player card. The table scrolls sideways inside itself.
import { PlayerCardButton } from "@/components/players/player-card";
import { shortName } from "@/components/players/research-bits";
import { NflLogo } from "@/components/ui/core";
import { InjuryLetter } from "@/components/ui/fantasy";
import { teamLabel } from "@/lib/manager-label";
import type { DepthName, DepthTeamRow } from "@/lib/players/depth-charts";
import type { OwnerWord } from "@/lib/players/logic";
import type { DepthPosition } from "@/lib/players/research";
import { cn } from "@/lib/utils";

/** The spot columns per position (spec-research §6); every name past them goes in DEEPER. */
export function depthSpotLabels(pos: DepthPosition): string[] {
  if (pos === "WR") return ["WR1", "WR2", "WR3", "WR4", "WR5", "WR6"];
  if (pos === "RB") return ["Starter", "Backup", "3rd", "4th"];
  if (pos === "K") return ["Starter", "Backup"];
  return ["Starter", "Backup", "3rd"];
}

function Marker({ word }: { word: OwnerWord | undefined }) {
  if (!word) return null;
  if (word.kind === "mine") return <span className="font-label text-label uppercase text-brand-600 dark:text-brand-400">You</span>;
  if (word.kind === "team")
    return (
      <span title={teamLabel(word.text, word.manager)} className="font-label text-label uppercase text-muted">
        {word.short}
      </span>
    );
  return <span className="text-footnote text-muted">{word.kind === "waivers" ? "On waivers" : word.kind === "locked" ? "Locked" : "Free agent"}</span>;
}

function Cell({ n, spot, words }: { n: DepthName | undefined; spot?: string; words: Map<string, OwnerWord> }) {
  if (!n) return <span className="text-callout text-muted">–</span>;
  const w = words.get(n.id);
  return (
    <PlayerCardButton
      playerId={n.id}
      playerName={n.fullName}
      className="-mx-2 -my-1.5 flex h-16 w-[calc(100%+1rem)] flex-col justify-center rounded-none px-2 text-left transition-colors duration-press focus-visible:ring-inset active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
    >
      <span className="flex min-w-0 items-center gap-1">
        <span title={n.fullName} className="truncate text-headline text-ink">
          {shortName(n.fullName)}
        </span>
        <InjuryLetter status={n.injury} />
      </span>
      <span className="flex min-w-0 items-center gap-1 text-footnote text-muted">
        {spot && <span>{spot} ·</span>}
        <Marker word={w} />
        {n.rosterStatus && <span>· {n.rosterStatus}</span>}
      </span>
    </PlayerCardButton>
  );
}

export function DepthTable({ pos, teams, words }: { pos: DepthPosition; teams: DepthTeamRow[]; words: Map<string, OwnerWord> }) {
  const labels = depthSpotLabels(pos);
  return (
    <div className="scroll-thin -mx-4 overflow-x-auto sm:mx-0">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <th className="tbl-sticky left-0 z-[2] w-[92px] min-w-[92px] bg-panel pl-4">Team</th>
            {labels.map((h) => (
              <th key={h} className="min-w-[120px]">
                {h}
              </th>
            ))}
            <th className="min-w-[160px]">Deeper</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => {
            const all = [...t.columns.flat(), ...t.rest];
            const spots = all.slice(0, labels.length);
            const deeper = all.slice(labels.length);
            return (
              <tr key={t.abbr} data-team={t.abbr}>
                <td className="tbl-sticky left-0 z-[1] bg-panel pl-4">
                  <span className="flex items-center gap-2" title={t.name}>
                    <NflLogo abbr={t.abbr} size={24} />
                    <span className="min-w-0">
                      <span className="block text-headline text-ink">{t.abbr}</span>
                      <span className="block whitespace-nowrap text-footnote text-muted">{t.bye ? `Bye: ${t.bye}` : "No bye"}</span>
                    </span>
                  </span>
                </td>
                {labels.map((_, i) => (
                  <td key={i} className={cn("max-w-[160px]")}>
                    <Cell n={spots[i]} words={words} spot={pos === "WR" && spots[i]?.depthChartPosition && spots[i]!.depthChartPosition !== "WR" ? spots[i]!.depthChartPosition! : undefined} />
                  </td>
                ))}
                <td className="text-footnote text-muted">
                  {deeper.length ? (
                    <span className="flex flex-wrap gap-x-2">
                      {deeper.map((n) => (
                        <PlayerCardButton key={n.id} playerId={n.id} playerName={n.fullName} className="inline-flex min-h-6 items-center rounded-sm text-footnote text-ink underline-offset-2 [@media(hover:hover)]:hover:underline">
                          {shortName(n.fullName)}
                          {n.injury ? <InjuryLetter status={n.injury} className="ml-0.5" /> : null}
                        </PlayerCardButton>
                      ))}
                    </span>
                  ) : (
                    "–"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
