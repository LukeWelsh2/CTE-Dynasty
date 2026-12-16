"use client";
// Phone Full Standings (Press Box; DESIGN.md "lists before tables"): the one standings list (I-049). Flat ranked rows
// under one caps column-header row: rank · logo · team (+ YOU) over a grey line with the clinch tag, the seed if the
// season ended today and the manager · two numbers picked by a column switcher (Record · Odds · Points · Form ·
// Ranks), the bye and playoff lines between the rows. Tapping a row opens every other column of the desktop table as a
// stat grid (nothing is lost), with the tiebreak note and a link to the team.
// DivisionStandingsLists: the Divisions view on phones — one column switcher over every division's list.
// StandingsColumns: the md+ table's column switcher below xl (Standings · More Stats).
import Link from "next/link";
import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Stat, TeamLogo, TeamMentions, TeamName } from "@/components/ui/core";
import { SegmentedControl } from "@/components/ui/client";
import { BarTotal, SectionBar, YouTag } from "@/components/ui/fantasy";
import { cn } from "@/lib/utils";
import { CutLine } from "./cut-line";

export interface PhoneStandingsRow {
  team: { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string };
  rank: number;
  owner: string | null;
  mine: boolean;
  marker: { code: string; title: string } | null;
  /** the clinch tag in the row's grey line: "Clinched" / "Bye Clinched" (green) or "Eliminated" (grey) */
  tag?: { text: string; out: boolean; title: string } | null;
  seed: number | null;
  /** conference playoffs: "N1" instead of "1" */
  seedLabel?: string | null;
  /** "Seed 2 · Bye" / "Seed 5" for a seeded team (if the season ended today) */
  seedText?: string | null;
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
  /** chance to win the title ("18%"), null without odds */
  title?: string | null;
  /** division view: chance to win the division */
  divOdds?: string | null;
  tieNote: string | null;
}

type Mode = "record" | "odds" | "points" | "form" | "ranks";

// five result letters at the row's figure size (17px): 0.8em boxes (a W is 13.1px wide) 2px apart = 76px, in an 80px column
function Last5({ results }: { results: ("W" | "L" | "T")[] }) {
  if (!results.length) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex gap-[2px]" aria-label={`Last ${results.length}: ${results.join(" ")}`}>
      {results.map((x, k) => (
        <span key={k} aria-hidden className={cn("inline-block w-[0.8em] text-center", x === "W" ? "text-win" : x === "L" ? "text-loss" : "text-muted")}>
          {x}
        </span>
      ))}
    </span>
  );
}

const W = { sm: "w-9", md: "w-12", lg: "w-16", l5: "w-20" } as const;

/** The column switcher's segments for these rows (Odds only with odds, Ranks only when a rank column exists). */
function modeOptions(rows: PhoneStandingsRow[], hasOdds: boolean): { value: Mode; label: string }[] {
  const hasRanks = rows.some((r) => r.divPlace !== null || r.allPlay !== null || r.power !== null);
  return [
    { value: "record", label: "Record" },
    ...(hasOdds ? [{ value: "odds" as const, label: "Odds" }] : []),
    { value: "points", label: "Points" },
    { value: "form", label: "Form" },
    ...(hasRanks ? [{ value: "ranks" as const, label: "Ranks" }] : []),
  ];
}

export function StandingsList({
  rows,
  playoffAfter,
  byeAfter,
  hasOdds,
  label = "Full standings",
  mode: shared,
}: {
  rows: PhoneStandingsRow[];
  playoffAfter: number | null;
  byeAfter: number | null;
  hasOdds: boolean;
  label?: string;
  /** the columns chosen by a switcher above several lists (DivisionStandingsLists): the list then has no switcher */
  mode?: Mode;
}) {
  const [own, setMode] = useState<Mode>("record");
  const mode = shared ?? own;
  const [open, setOpen] = useState<string | null>(null);
  const options = modeOptions(rows, hasOdds);
  const first = rows[0];
  // the teams a tiebreak note may name (the teams of this list)
  const teams = rows.map((r) => r.team);
  const cols: { key: string; head: string; title?: string; w: string; cell: (r: PhoneStandingsRow) => React.ReactNode }[] =
    mode === "record"
      ? [
          { key: "wl", head: "W–L", w: W.md, cell: (r) => r.record },
          { key: "gb", head: "GB", title: "Games back", w: W.sm, cell: (r) => <span className={r.gb === "–" ? "text-muted" : undefined}>{r.gb}</span> },
        ]
      : mode === "odds"
        ? [
            {
              key: "po",
              head: "Playoff %",
              title: "Chance to make the playoffs",
              w: W.lg,
              cell: (r) => <span className={r.oddsClinched ? "text-win" : r.oddsOut ? "text-muted" : undefined}>{r.odds ?? "–"}</span>,
            },
            { key: "ti", head: "Title", title: "Chance to win the title", w: W.md, cell: (r) => <span className={r.oddsOut ? "text-muted" : undefined}>{r.title ?? "–"}</span> },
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
      {!shared && <SegmentedControl options={options} value={mode} onChange={setMode} full ariaLabel="Columns" className="mb-3" />}
      <ol aria-label={label}>
        <li aria-hidden className="flex h-8 items-center gap-2 border-b border-rule t-label text-muted">
          <span className="w-6 text-right">#</span>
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
          // the grey line: clinch tag · seed (if the season ended today) · the manager (in full: no first name in front
          // of the team name, docs/DESIGN.md §4.4)
          const parts: React.ReactNode[] = [];
          if (r.tag)
            parts.push(
              <span key="tag" title={r.tag.title} className={cn("font-voice text-label uppercase", r.tag.out ? "text-muted" : "text-win")}>
                {r.tag.text}
              </span>,
            );
          if (r.seedText) parts.push(<span key="seed">{r.seedText}</span>);
          return (
            <Fragment key={r.team.id}>
              {byeAfter !== null && i === byeAfter && <CutLine as="li" label="Bye Line" tone="bye" />}
              {playoffAfter !== null && i === playoffAfter && <CutLine as="li" />}
              <li className={cn(i > 0 && !afterCut && "border-t border-line")}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : r.team.id)}
                  className="flex min-h-14 w-full items-center gap-2 py-2 text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
                >
                  <span className={cn("t-figure w-6 shrink-0 text-right text-rank text-ink", r.tieNote && "underline decoration-dotted underline-offset-2")}>{r.rank}</span>
                  <TeamLogo team={r.team} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center">
                      <TeamName team={r.team} manager={r.owner ? null : undefined} className="text-headline text-ink" />
                      {r.mine && <YouTag />}
                    </span>
                    {/* the tag and seed keep their room first (no shrink, but never wider than the line: then an
                        ellipsis), the manager's name takes what is left, so a narrow row (Points: two wide columns)
                        never runs into the figures */}
                    <span className="mt-0.5 flex min-w-0 items-baseline text-footnote text-muted">
                      {parts.length > 0 && (
                        <span className="max-w-full shrink-0 overflow-hidden text-ellipsis whitespace-pre">
                          {parts.map((p, k) => (
                            <Fragment key={k}>
                              {k > 0 && " · "}
                              {p}
                            </Fragment>
                          ))}
                          {r.owner ? " · " : ""}
                        </span>
                      )}
                      {r.owner && <span className="min-w-0 truncate">{r.owner}</span>}
                    </span>
                  </span>
                  {cols.map((c) => (
                    <span key={c.key} title={c.title} className={cn("t-figure shrink-0 text-right text-figure text-ink", c.w)}>
                      {c.cell(r)}
                    </span>
                  ))}
                  <ChevronDown size={14} className={cn("w-3.5 shrink-0 text-muted transition-transform duration-quick", expanded && "rotate-180")} aria-hidden />
                </button>
                {expanded && (
                  <div className="rounded-md bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                    <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                      <Stat size="sm" label="W–L–T" value={r.record} />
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
                      {hasOdds && r.title != null && <Stat size="sm" label="Title" value={r.title} />}
                    </div>
                    {r.marker && <p className="mt-3 text-footnote text-muted">{r.marker.title}</p>}
                    {r.tieNote && (
                      <p className="mt-1 text-footnote text-muted">
                        <TeamMentions text={r.tieNote} teams={teams} nameClassName="font-medium" />
                      </p>
                    )}
                    <Link href={r.mine ? "/team" : `/teams/${r.team.id}`} className="mt-1 inline-flex min-h-11 items-center text-callout text-accent">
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

/**
 * The Divisions view on phones: one column switcher (the same segments as the list's own) over every division, each
 * under its own SectionBar (conference heading first when the league has conferences), so the columns change together.
 */
export function DivisionStandingsLists({
  groups,
  hasOdds,
}: {
  groups: { key: string; title: string; conferenceHeading: string | null; rows: PhoneStandingsRow[] }[];
  hasOdds: boolean;
}) {
  const [mode, setMode] = useState<Mode>("record");
  const options = modeOptions(
    groups.flatMap((g) => g.rows),
    hasOdds,
  );
  return (
    <div>
      <SegmentedControl options={options} value={mode} onChange={setMode} full ariaLabel="Columns" className="mb-3" />
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.key}>
            {g.conferenceHeading && <h3 className="pb-2 eyebrow">{g.conferenceHeading}</h3>}
            <SectionBar title={g.title} value={<BarTotal label="Teams" value={g.rows.length} />} sticky={false} as="h3">
              <div className="pt-2">
                <StandingsList label={g.title} rows={g.rows} playoffAfter={null} byeAfter={null} hasOdds={hasOdds} mode={mode} />
              </div>
            </SectionBar>
          </div>
        ))}
      </div>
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
      <li aria-hidden className="flex h-8 items-center gap-2 border-b border-rule t-label text-muted">
        <span className="w-6 text-right">#</span>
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
              <span className="t-figure w-6 shrink-0 text-right text-rank text-ink">{r.rank}</span>
              <TeamLogo team={r.team} size={32} />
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
              <span className="t-figure w-16 shrink-0 text-right text-figure text-ink">{r.allPlay}</span>
              <span className={cn("t-figure w-12 shrink-0 text-right text-figure", luckTone)}>{luck}</span>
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
                <Link href={r.mine ? "/team" : `/teams/${r.team.id}`} className="mt-1 inline-flex min-h-11 items-center text-callout text-accent">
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

/**
 * The md+ Full Standings table's column switcher below xl (I-141): "Standings" shows the standings columns, "More
 * Stats" swaps them for the low-value ones (Pct, Div Rec, Hi Wk, Avg), so the table fits a 992px window without
 * scrolling; from xl every column shows and the switch hides. The table marks its columns with group-data classes
 * (standings-tables.tsx) and reads `data-cols` from this wrapper.
 */
export function StandingsColumns({ children }: { children: React.ReactNode }) {
  const [cols, setCols] = useState<"main" | "more">("main");
  return (
    <div data-cols={cols} className="group/cols">
      <SegmentedControl
        ariaLabel="Columns"
        value={cols}
        onChange={setCols}
        options={[
          { value: "main", label: "Standings" },
          { value: "more", label: "More Stats" },
        ]}
        className="mb-3 xl:hidden"
      />
      {children}
    </div>
  );
}
