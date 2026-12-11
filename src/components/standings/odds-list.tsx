"use client";
// Phone playoff odds (docs/DESIGN.md §5.2, v4 list): one 64px row per team — logo 40 · team (+ YOU) / record ·
// clinch · manager · two label-over-value numbers chosen by a segmented column switcher (Odds | Seeding |
// Projection); tapping a row opens every column of the desktop table as a stat grid. md+ shows OddsTable instead.
// Props are frozen (the Standings page's odds view uses this list too).
import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Stat, TeamLogo, TeamName } from "@/components/ui/core";
import { SegmentedControl } from "@/components/ui/client";
import { YouTag } from "@/components/ui/fantasy";
import { cn } from "@/lib/utils";

export interface PhoneOddsRow {
  team: { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string };
  owner: string | null;
  mine: boolean;
  marker: { code: string; title: string } | null;
  record: string;
  projRecord: string | null;
  projPF: string;
  playoff: string;
  /** change in playoff odds since the previous snapshot, in points */
  playoffDelta: number | null;
  playoffClinched: boolean;
  out: boolean;
  bye: string;
  division: string | null;
  finals: string;
  title: string;
  titleDelta: number | null;
  avgSeed: string;
  swing: string | null;
}

type Mode = "odds" | "seed" | "proj";

function Delta({ d }: { d: number | null }) {
  if (!d) return null;
  return <span className={cn("text-footnote font-bold", d > 0 ? "text-win" : "text-loss")}>{`${d > 0 ? "▲" : "▼"}${Math.abs(d)}`}</span>;
}

export function OddsList({ rows, swingLabel, hasRemaining }: { rows: PhoneOddsRow[]; swingLabel: string | null; hasRemaining: boolean }) {
  const [mode, setMode] = useState<Mode>("odds");
  const [open, setOpen] = useState<string | null>(null);
  const modes: [Mode, string][] = [
    ["odds", "Odds"],
    ["seed", "Seeding"],
    ...(hasRemaining ? ([["proj", "Projection"]] as [Mode, string][]) : []),
  ];
  const heads: Record<Mode, [string, string]> = { odds: ["Playoffs", "Title"], seed: ["Bye", "Avg Seed"], proj: ["Proj Rec", "Proj PF"] };
  return (
    <div>
      <SegmentedControl ariaLabel="Columns" full value={mode} onChange={setMode} options={modes.map(([value, label]) => ({ value, label }))} className="mb-2" />
      <ol aria-label="Playoff odds">

        {rows.map((r, i) => {
          const expanded = open === r.team.id;
          const a =
            mode === "odds" ? (
              <span className={cn(r.playoffClinched ? "text-win" : r.out ? "text-muted" : "text-ink")}>{r.playoff}</span>
            ) : mode === "seed" ? (
              r.bye
            ) : (
              (r.projRecord ?? "—")
            );
          const b = mode === "odds" ? r.title : mode === "seed" ? r.avgSeed : r.projPF;
          return (
            <li key={r.team.id} className={cn(i > 0 && "border-t border-line")}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : r.team.id)}
                className="flex min-h-16 w-full items-center gap-3 py-2 text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
              >
                <TeamLogo team={r.team} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center">
                    {/* the sub-line names the manager (docs/DESIGN.md §4.4): no first name before the team here */}
                    <TeamName team={r.team} manager={r.owner ? null : undefined} title={r.team.name} className="text-headline text-ink" />
                    {r.mine && <YouTag />}
                  </span>
                  <span className="mt-0.5 block truncate text-footnote text-muted">
                    {r.record}
                    {r.marker ? (
                      <span className="font-bold" title={r.marker.title}>
                        {" "}
                        · {r.marker.code}
                      </span>
                    ) : null}
                    {r.owner ? ` · ${r.owner}` : ""}
                  </span>
                </span>
                <span className="flex w-14 shrink-0 flex-col items-end">
                  <span className="whitespace-nowrap font-label text-label uppercase text-muted">{heads[mode][0]}</span>
                  <span className="numeral whitespace-nowrap text-headline text-ink">{a}</span>
                </span>
                <span className="flex w-14 shrink-0 flex-col items-end">
                  <span className="whitespace-nowrap font-label text-label uppercase text-muted">{heads[mode][1]}</span>
                  <span className="numeral whitespace-nowrap text-headline text-ink">{b}</span>
                </span>
                <ChevronDown size={14} className={cn("w-3.5 shrink-0 text-faint transition-transform duration-200", expanded && "rotate-180")} aria-hidden />
              </button>
              {expanded && (
                <div className="mb-2 rounded-bcard bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                  <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                    <Stat size="sm" label="Record" value={r.record} />
                    {r.projRecord && <Stat size="sm" label="Proj Rec" value={r.projRecord} />}
                    <Stat size="sm" label="Proj PF" value={r.projPF} />
                    <Stat size="sm" label="Playoffs" value={r.playoff} tone={r.playoffClinched ? "good" : undefined} sub={<Delta d={r.playoffDelta} />} />
                    <Stat size="sm" label="Bye" value={r.bye} />
                    {r.division !== null && <Stat size="sm" label="Division" value={r.division} />}
                    <Stat size="sm" label="Finals" value={r.finals} />
                    <Stat size="sm" label="Title" value={r.title} sub={<Delta d={r.titleDelta} />} />
                    <Stat size="sm" label="Avg Seed" value={r.avgSeed} />
                    {swingLabel && r.swing !== null && <Stat size="sm" label={swingLabel} value={r.swing} />}
                  </div>
                  <Link href={r.mine ? "/team" : `/teams/${r.team.id}`} className="mt-2 inline-flex min-h-10 items-center text-callout text-brand-600 hover:underline dark:text-brand-400">
                    Team Page ›
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
