"use client";
// Phone Full Standings (v4; DESIGN.md "lists before tables"): flat ranked rows under a label-face column head, two or
// three numbers picked by a column switcher (Record · Points · Form · Ranks). Tapping a row opens every other column of
// the desktop table as a stat grid (nothing is lost), with the tiebreak note and a link to the team.
import Link from "next/link";
import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Stat, TeamLogo, TeamMentions, TeamName } from "@/components/ui/core";
import { SegmentedControl } from "@/components/ui/client";
import { YouTag } from "@/components/ui/fantasy";
import { cn } from "@/lib/utils";
import { CutLine } from "./cut-line";

export interface PhoneStandingsRow {
  team: { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string };
  rank: number;
  owner: string | null;
  mine: boolean;
  marker: { code: string; title: string } | null;
  seed: number | null;
  /** conference playoffs: "N1" instead of "1" */
  seedLabel?: string | null;
  byeSeed: boolean;
  record: string;
  pct: string;
  gb: string;
  /** division record */
  div: string | null;
  /** place in the division ("E2") */
  divPlace: string | null;
  pf: string;
  pa: string;
  diff: number;
  streak: string;
  last5: ("W" | "L" | "T")[];
  allPlay: string | null;
  median: string | null;
  /** power rank (null when the league hides power rankings) */
  power: number | null;
  hiWk: number;
  avg: string;
  odds: string | null;
  /** change in playoff odds since last week, in points */
  oddsDelta: number | null;
  oddsClinched: boolean;
  oddsOut: boolean;
  /** division view: chance to win the division */
  divOdds?: string | null;
  tieNote: string | null;
}

type Mode = "record" | "points" | "form" | "ranks";

function Last5({ results }: { results: ("W" | "L" | "T")[] }) {
  if (!results.length) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex gap-[3px]" aria-label={`Last ${results.length}: ${results.join(" ")}`}>
      {results.map((x, k) => (
        <span key={k} aria-hidden className={cn("inline-block w-[1.05em] text-center", x === "W" ? "text-win" : x === "L" ? "text-loss" : "text-muted")}>
          {x}
        </span>
      ))}
    </span>
  );
}

const W = { sm: "w-9", md: "w-12", lg: "w-16", l5: "w-[4.75rem]" } as const;

export function StandingsList({
  rows,
  playoffAfter,
  byeAfter,
  hasOdds,
  label = "Full standings",
}: {
  rows: PhoneStandingsRow[];
  playoffAfter: number | null;
  byeAfter: number | null;
  hasOdds: boolean;
  label?: string;
}) {
  const [mode, setMode] = useState<Mode>("record");
  const [open, setOpen] = useState<string | null>(null);
  const hasRanks = rows.some((r) => r.divPlace !== null || r.allPlay !== null || r.power !== null);
  const options: { value: Mode; label: string }[] = [
    { value: "record", label: "Record" },
    { value: "points", label: "Points" },
    { value: "form", label: "Form" },
    ...(hasRanks ? [{ value: "ranks" as const, label: "Ranks" }] : []),
  ];
  const first = rows[0];
  // the teams a tiebreak note may name (the teams of this list)
  const teams = rows.map((r) => r.team);
  const cols: { key: string; head: string; title?: string; w: string; cell: (r: PhoneStandingsRow) => React.ReactNode }[] =
    mode === "record"
      ? [
          { key: "wl", head: "W-L", w: W.md, cell: (r) => r.record },
          { key: "gb", head: "GB", title: "Games back", w: W.sm, cell: (r) => <span className={r.gb === "–" ? "text-muted" : undefined}>{r.gb}</span> },
        ]
      : mode === "points"
        ? [
            { key: "pf", head: "PF", title: "Points for", w: W.lg, cell: (r) => r.pf },
            { key: "pa", head: "PA", title: "Points against", w: W.lg, cell: (r) => r.pa },
          ]
        : mode === "form"
          ? [
              { key: "st", head: "Strk", title: "Streak", w: W.sm, cell: (r) => r.streak || "–" },
              { key: "l5", head: "Last 5", w: W.l5, cell: (r) => <Last5 results={r.last5} /> },
            ]
          : [
              ...(first?.divPlace !== null ? [{ key: "div", head: "Div", title: "Place in the division", w: W.sm, cell: (r: PhoneStandingsRow) => r.divPlace ?? "–" }] : []),
              ...(first?.allPlay !== null ? [{ key: "ap", head: "All-Play", w: W.lg, cell: (r: PhoneStandingsRow) => r.allPlay ?? "–" }] : []),
              ...(first?.power !== null ? [{ key: "pwr", head: "Pwr", title: "Power ranking", w: W.sm, cell: (r: PhoneStandingsRow) => r.power || "–" }] : []),
            ];
  return (
    <div>
      <SegmentedControl options={options} value={mode} onChange={setMode} full ariaLabel="Columns" className="mb-3" />
      <ol aria-label={label}>
        <li aria-hidden className="flex h-8 items-center gap-2 border-b border-rule font-label text-label uppercase text-muted">
          <span className="w-5 text-right">#</span>
          <span className="flex-1">Team</span>
          {cols.map((c) => (
            <span key={c.key} className={cn("shrink-0 whitespace-nowrap text-right", c.w)}>
              {c.head}
            </span>
          ))}
          <span className="w-3.5" />
        </li>
        {rows.map((r, i) => {
          const expanded = open === r.team.id;
          const afterCut = (playoffAfter !== null && i === playoffAfter) || (byeAfter !== null && i === byeAfter);
          return (
            <Fragment key={r.team.id}>
              {byeAfter !== null && i === byeAfter && <CutLine as="li" label="Bye Line" tone="bye" />}
              {playoffAfter !== null && i === playoffAfter && <CutLine as="li" />}
              <li className={cn(i > 0 && !afterCut && "border-t border-line")}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : r.team.id)}
                  className="flex min-h-12 w-full items-center gap-2 py-1.5 text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
                >
                  <span className={cn("numeral w-5 shrink-0 text-right text-headline text-muted", r.tieNote && "underline decoration-dotted underline-offset-2")}>{r.rank}</span>
                  <TeamLogo team={r.team} size={24} />
                  <span className="flex min-w-0 flex-1 items-center">
                    <TeamName team={r.team} className="text-headline text-ink" />
                    {r.mine && <YouTag />}
                  </span>
                  {cols.map((c) => (
                    <span key={c.key} title={c.title} className={cn("numeral shrink-0 whitespace-nowrap text-right text-headline text-ink", c.w)}>
                      {c.cell(r)}
                    </span>
                  ))}
                  <ChevronDown size={14} className={cn("w-3.5 shrink-0 text-muted transition-transform duration-quick", expanded && "rotate-180")} aria-hidden />
                </button>
                {expanded && (
                  <div className="rounded-md bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                    <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                      <Stat size="sm" label="W-L-T" value={r.record} />
                      <Stat size="sm" label="Pct" value={r.pct} />
                      <Stat size="sm" label="GB" value={r.gb} />
                      <Stat size="sm" label="PF" value={r.pf} />
                      <Stat size="sm" label="PA" value={r.pa} />
                      <Stat size="sm" label="Diff" value={`${r.diff > 0 ? "+" : ""}${r.diff.toFixed(2)}`} tone={r.diff >= 0 ? "good" : "bad"} />
                      <Stat size="sm" label="Streak" value={r.streak || "–"} tone={r.streak.startsWith("W") ? "good" : r.streak.startsWith("L") ? "bad" : undefined} />
                      <Stat size="sm" label="Last 5" value={<Last5 results={r.last5} />} />
                      {r.divPlace !== null && <Stat size="sm" label="Div" value={r.divPlace} />}
                      {r.div !== null && <Stat size="sm" label="Div Rec" value={r.div} />}
                      {r.allPlay !== null && <Stat size="sm" label="All-Play" value={r.allPlay} />}
                      {r.power !== null && <Stat size="sm" label="Pwr" value={r.power || "–"} />}
                      {r.median !== null && <Stat size="sm" label="Median" value={r.median} />}
                      <Stat size="sm" label="High Wks" value={r.hiWk} />
                      <Stat size="sm" label="Avg" value={r.avg} />
                      {r.divOdds != null && <Stat size="sm" label="Div %" value={r.divOdds} />}
                      {hasOdds && (
                        <Stat
                          size="sm"
                          label="Playoffs"
                          value={r.odds ?? "–"}
                          sub={r.oddsDelta ? <span className={r.oddsDelta > 0 ? "text-win" : "text-loss"}>{`${r.oddsDelta > 0 ? "▲" : "▼"}${Math.abs(r.oddsDelta)} wk`}</span> : undefined}
                        />
                      )}
                    </div>
                    <p className="mt-3 text-footnote text-muted">
                      {r.owner ?? "No manager"}
                      {r.seed ? ` · ${r.seedLabel ? `Seed ${r.seedLabel}` : `${r.byeSeed ? "Bye seed" : "Seed"} ${r.seed}`}` : ""}
                      {r.marker ? ` · ${r.marker.title}` : ""}
                    </p>
                    {r.tieNote && (
                      <p className="mt-1 text-footnote text-muted">
                        <TeamMentions text={r.tieNote} teams={teams} nameClassName="font-medium" />
                      </p>
                    )}
                    <Link href={r.mine ? "/team" : `/teams/${r.team.id}`} className="mt-1 inline-flex min-h-11 items-center text-callout text-brand-600 dark:text-brand-400">
                      Team Page ›
                    </Link>
                  </div>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

export interface PhoneAllPlayRow {
  team: PhoneStandingsRow["team"];
  rank: number;
  owner: string | null;
  mine: boolean;
  allPlay: string;
  apPct: string;
  actual: string;
  expW: string;
  luck: number;
  pf: string;
  hiWk: number;
  loWk: number;
  best: string;
}

/** Phone all-play standings: rank · team · all-play record · luck; tap a row for the rest of the table's columns. */
export function AllPlayList({ rows }: { rows: PhoneAllPlayRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol aria-label="All-play standings">
      <li aria-hidden className="flex h-8 items-center gap-2 border-b border-rule font-label text-label uppercase text-muted">
        <span className="w-5 text-right">#</span>
        <span className="flex-1">Team</span>
        <span className="w-16 whitespace-nowrap text-right">All-Play</span>
        <span className="w-12 whitespace-nowrap text-right">Luck</span>
        <span className="w-3.5" />
      </li>
      {rows.map((r, i) => {
        const expanded = open === r.team.id;
        const luckTone = r.luck >= 0.5 ? "text-win" : r.luck <= -0.5 ? "text-loss" : "text-muted";
        const luck = `${r.luck > 0 ? "+" : ""}${r.luck.toFixed(1)}`;
        return (
          <li key={r.team.id} className={cn(i > 0 && "border-t border-line")}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : r.team.id)}
              className="flex min-h-14 w-full items-center gap-2 py-1.5 text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
            >
              <span className="numeral w-5 shrink-0 text-right text-headline text-muted">{r.rank}</span>
              <TeamLogo team={r.team} size={24} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center">
                  {/* the sub-line names the manager in full: no first name in front of the team name (DESIGN.md §4.4) */}
                  <TeamName team={r.team} manager={r.owner ? null : undefined} className="text-headline text-ink" />
                  {r.mine && <YouTag />}
                </span>
                <span className="block truncate text-footnote text-muted">
                  {r.actual} actual{r.owner ? ` · ${r.owner}` : ""}
                </span>
              </span>
              <span className="numeral w-16 shrink-0 text-right text-headline text-ink">{r.allPlay}</span>
              <span className={cn("numeral w-12 shrink-0 text-right text-headline", luckTone)}>{luck}</span>
              <ChevronDown size={14} className={cn("w-3.5 shrink-0 text-muted transition-transform duration-quick", expanded && "rotate-180")} aria-hidden />
            </button>
            {expanded && (
              <div className="rounded-md bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                  <Stat size="sm" label="All-Play" value={r.allPlay} />
                  <Stat size="sm" label="AP Pct" value={r.apPct} />
                  <Stat size="sm" label="Actual" value={r.actual} />
                  <Stat size="sm" label="Exp W" value={r.expW} />
                  <Stat size="sm" label="Luck" value={luck} tone={r.luck >= 0.5 ? "good" : r.luck <= -0.5 ? "bad" : "muted"} />
                  <Stat size="sm" label="PF" value={r.pf} />
                  <Stat size="sm" label="High Wks" value={r.hiWk} />
                  <Stat size="sm" label="Low Wks" value={r.loWk} />
                  <Stat size="sm" label="Best" value={r.best} />
                </div>
                <Link href={r.mine ? "/team" : `/teams/${r.team.id}`} className="mt-1 inline-flex min-h-11 items-center text-callout text-brand-600 dark:text-brand-400">
                  Team Page ›
                </Link>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
