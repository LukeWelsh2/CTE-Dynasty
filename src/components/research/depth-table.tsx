"use client";
// Research › Depth Charts, one row per NFL team. Each name has his injury letter, with his owner in this league under
// it in the label face (the YOU tag, the team's code, FA, Waivers, Locked: one form for the whole list, I-166), and
// tapping a name opens his player card.
// - Phones (DepthList, I-167): logo and code with "Bye 7" under them, then the first two spots (Starter · Backup;
//   receivers WR1 · WR2). The team block is the row expander: it opens the remaining spots (3rd, RB 4th, WR3–WR6) and
//   the deeper names, each a 44px row.
// - md+ (DepthTable): the team column frozen at the left, one column per spot and the deeper names (44px hit areas).
import { useState } from "react";
import { PlayerCardButton } from "@/components/players/player-card";
import { shortName } from "@/components/players/research-bits";
import { NflLogo } from "@/components/ui/core";
import { InjuryLetter, YouTag } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { teamLabel } from "@/lib/manager-label";
import type { DepthName, DepthTeamRow } from "@/lib/players/depth-charts";
import type { OwnerWord } from "@/lib/players/logic";
import type { DepthPosition } from "@/lib/players/research";
import { cn } from "@/lib/utils";

/** The spot columns per position (spec-research §6); every name past them goes in DEEPER. */
function depthSpotLabels(pos: DepthPosition): string[] {
  if (pos === "WR") return ["WR1", "WR2", "WR3", "WR4", "WR5", "WR6"];
  if (pos === "RB") return ["Starter", "Backup", "3rd", "4th"];
  if (pos === "K") return ["Starter", "Backup"];
  return ["Starter", "Backup", "3rd"];
}

type Words = Record<string, OwnerWord>;

/** Whose he is, in the label face: YOU, the team's code, FA, Waivers, Locked (one way across the list). */
function Marker({ word }: { word: OwnerWord | undefined }) {
  if (!word) return null;
  if (word.kind === "mine") return <YouTag className="ml-0" />;
  if (word.kind === "team")
    return (
      <span title={teamLabel(word.text, word.manager)} className="t-label text-muted">
        {word.short}
      </span>
    );
  const text = word.kind === "waivers" ? "Waivers" : word.kind === "locked" ? "Locked" : "FA";
  return (
    <span title={word.kind === "fa" ? "Free agent" : word.text} className="t-label text-muted">
      {text}
    </span>
  );
}

/** A receiver's Sleeper spot ("SWR") when it says more than "WR". */
function spotOf(pos: DepthPosition, n: DepthName | undefined): string | undefined {
  return pos === "WR" && n?.depthChartPosition && n.depthChartPosition !== "WR" ? n.depthChartPosition : undefined;
}

/** A name over its owner marker; the whole box opens the card. */
function Cell({ n, spot, words, className }: { n: DepthName | undefined; spot?: string; words: Words; className?: string }) {
  if (!n) return <span className={cn("flex items-center text-callout text-muted", className)}>–</span>;
  return (
    <PlayerCardButton
      playerId={n.id}
      playerName={n.fullName}
      className={cn(
        "flex min-w-0 flex-col justify-center rounded-none text-left transition-colors duration-press focus-visible:ring-inset active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span title={n.fullName} className="truncate text-headline text-ink">
          {shortName(n.fullName)}
        </span>
        <InjuryLetter status={n.injury} />
      </span>
      <span className="flex min-w-0 items-center gap-1 text-footnote text-muted">
        {spot && <span className="t-label">{spot} ·</span>}
        <Marker word={words[n.id]} />
        {n.rosterStatus && <span className="t-label">· {n.rosterStatus}</span>}
      </span>
    </PlayerCardButton>
  );
}

/** The deeper names: 24px text with a 44px hit area each. */
function Deeper({ names, words, rows }: { names: DepthName[]; words: Words; rows?: boolean }) {
  if (!names.length) return <span className="text-muted">–</span>;
  if (rows)
    return (
      <>
        {names.map((n) => (
          <PlayerCardButton
            key={n.id}
            playerId={n.id}
            playerName={n.fullName}
            className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-none border-t border-line text-left transition-colors duration-press focus-visible:ring-inset active:bg-pressed active:duration-0"
          >
            <span className="truncate text-callout text-ink">{shortName(n.fullName)}</span>
            <InjuryLetter status={n.injury} />
            <span className="ml-auto shrink-0">
              <Marker word={words[n.id]} />
            </span>
          </PlayerCardButton>
        ))}
      </>
    );
  return (
    <span className="flex flex-wrap gap-x-3">
      {names.map((n) => (
        <PlayerCardButton
          key={n.id}
          playerId={n.id}
          playerName={n.fullName}
          className="relative inline-flex min-h-6 items-center rounded-sm text-footnote text-ink underline-offset-2 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] [@media(hover:hover)]:hover:underline"
        >
          {shortName(n.fullName)}
          {n.injury ? <InjuryLetter status={n.injury} className="ml-0.5" /> : null}
        </PlayerCardButton>
      ))}
    </span>
  );
}

function TeamId({ t }: { t: DepthTeamRow }) {
  return (
    <span className="flex min-w-0 items-center gap-2" title={t.name}>
      <NflLogo abbr={t.abbr} size={24} />
      <span className="min-w-0">
        <span className="block text-headline text-ink">{t.abbr}</span>
        <span className="block whitespace-nowrap text-footnote text-muted">{t.bye ? `Bye ${t.bye}` : "No bye"}</span>
      </span>
    </span>
  );
}

/** Phones: a row per team with the first two spots; the team block opens the rest (I-167). */
export function DepthList({ pos, teams, words }: { pos: DepthPosition; teams: DepthTeamRow[]; words: Words }) {
  const labels = depthSpotLabels(pos);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (abbr: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(abbr)) n.delete(abbr);
      else n.add(abbr);
      return n;
    });
  return (
    <div>
      {/* the columns' captions, on the rows' grid */}
      <div aria-hidden className="-mx-4 grid grid-cols-[108px_minmax(0,1fr)_minmax(0,1fr)] border-b border-line py-1.5">
        <span className="t-label pl-4 text-muted">Team</span>
        <span className="t-label px-2 text-muted">{labels[0]}</span>
        <span className="t-label pl-2 pr-4 text-muted">{labels[1]}</span>
      </div>
      {teams.map((t) => {
        const all = [...t.columns.flat(), ...t.rest];
        const spots = all.slice(0, labels.length);
        const more = labels.slice(2);
        const deeper = all.slice(labels.length);
        const hasMore = spots.length > 2 || deeper.length > 0;
        const isOpen = open.has(t.abbr);
        return (
          <div key={t.abbr} data-team={t.abbr} className="-mx-4 border-b border-line">
            <div className="grid min-h-16 grid-cols-[108px_minmax(0,1fr)_minmax(0,1fr)]">
              <button
                type="button"
                onClick={() => toggle(t.abbr)}
                aria-expanded={isOpen}
                aria-controls={`dc-x-${t.abbr}`}
                disabled={!hasMore}
                className="flex min-w-0 items-center gap-1 pl-4 pr-2 text-left transition-colors duration-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent enabled:active:bg-pressed enabled:active:duration-0"
              >
                <TeamId t={t} />
                {hasMore && (
                  <Icon name="chevronDown" size={12} className={cn("ml-auto shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none", isOpen && "rotate-180")} />
                )}
                <span className="sr-only">{`${isOpen ? "Hide" : "Show"} the rest of the ${t.name} depth chart`}</span>
              </button>
              <Cell n={spots[0]} spot={spotOf(pos, spots[0])} words={words} className="px-2" />
              <Cell n={spots[1]} spot={spotOf(pos, spots[1])} words={words} className="pl-2 pr-4" />
            </div>
            {isOpen && (
              <div id={`dc-x-${t.abbr}`} className="px-4 pb-3">
                <div className="rounded-xl bg-sunken px-3">
                  {more.map((label, i) => (
                    <div key={label} className={cn("flex min-h-12 items-stretch", i > 0 && "border-t border-line")}>
                      <span className="t-label flex w-14 shrink-0 items-center text-muted">{label}</span>
                      <Cell n={spots[i + 2]} spot={spotOf(pos, spots[i + 2])} words={words} className="flex-1" />
                    </div>
                  ))}
                  <div className={cn("pb-1", more.length > 0 && "border-t border-line")}>
                    <span className="t-label flex min-h-9 items-center text-muted">Deeper</span>
                    <Deeper names={deeper} words={words} rows />
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** md+: the team column frozen at the left, a column per spot, the deeper names. */
export function DepthTable({ pos, teams, words }: { pos: DepthPosition; teams: DepthTeamRow[]; words: Words }) {
  const labels = depthSpotLabels(pos);
  return (
    <div className="scroll-thin overflow-x-auto">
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
                  <TeamId t={t} />
                </td>
                {labels.map((_, i) => (
                  <td key={i} className="max-w-[160px]">
                    <Cell n={spots[i]} words={words} spot={spotOf(pos, spots[i])} className="-mx-2 -my-1.5 h-16 w-[calc(100%+1rem)] px-2" />
                  </td>
                ))}
                <td className="text-footnote text-muted">
                  <Deeper names={deeper} words={words} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
