// Power Rankings rows (server, v4 Standings row grammar): rank with its week-over-week movement (Delta) · 40px disc ·
// name (+ YOU) over "record · streak · manager" and the auto-written blurb (two lines; the whole of it when open) ·
// SCORE and PLAYOFFS columns (+ PF, All-Play, ROS/Wk and Last 5 on wide screens). Tapping a row opens the blurb, the
// injury report and every component behind the score (native <details>, no client JS).
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Delta, InjuryTag, StatGrid, TeamLogo, TeamName } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import type { PowerRow } from "@/lib/playoffs/view";
import { cn, fmtPts, ordinal } from "@/lib/utils";
import { ClinchTag, fmtProb, LastFive, NumCol, rec } from "./bits";

function Move({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="font-label text-label uppercase text-muted">New</span>;
  if (delta === 0)
    return (
      <span className="numeral text-footnote text-muted" title="No change">
        –<span className="sr-only">no change</span>
      </span>
    );
  return (
    <span title={`${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} since last week`}>
      <Delta value={delta} decimals={0} className="text-footnote" />
      <span className="sr-only">{delta > 0 ? "up" : "down"} since last week</span>
    </span>
  );
}

export function PowerList({ rows, myTeamId }: { rows: PowerRow[]; myTeamId: string | null }) {
  return (
    <ol className="[&>li+li]:border-t [&>li+li]:border-line" aria-label="Power rankings">
      {rows.map((p) => {
        const r = p.row;
        const mine = r.team.id === myTeamId;
        const delta = p.prevRank === null ? null : p.prevRank - r.powerRank;
        const streakTone = r.streak.startsWith("W") ? "text-win" : r.streak.startsWith("L") ? "text-loss" : undefined;
        const odds = p.playoffPct !== null ? fmtProb(p.playoffPct, p.playoffLock) : "–";
        return (
          <li key={r.team.id}>
            <details className="group">
              <summary className="block cursor-pointer list-none pb-3 pt-2 transition-colors duration-press active:bg-pressed active:duration-0 [&::-webkit-details-marker]:hidden [@media(hover:hover)]:hover:bg-sunken">
                <span className="flex min-h-12 items-center gap-3">
                  <span className="flex min-w-5 shrink-0 flex-col items-end">
                    <span className="numeral text-headline text-ink">{r.powerRank}</span>
                    <Move delta={delta} />
                  </span>
                  <TeamLogo team={r.team} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center">
                      {/* the sub-line names the manager in full: no first name in front (DESIGN.md §4.4) */}
                      <TeamName team={r.team} manager={p.owner ? null : undefined} className="text-headline text-ink" />
                      {mine && <YouTag />}
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-baseline text-footnote text-muted">
                      {p.marker && (
                        <span className="shrink-0 whitespace-pre">
                          <ClinchTag marker={p.marker} />
                          {" · "}
                        </span>
                      )}
                      <span className="shrink-0 whitespace-pre">
                        {rec(r.wins, r.losses, r.ties)}
                        {r.streak ? " · " : ""}
                        {r.streak && <span className={streakTone}>{r.streak}</span>}
                      </span>
                      {p.owner && <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{` · ${p.owner}`}</span>}
                    </span>
                  </span>
                  {/* wide screens: the parts of the score stay in the row */}
                  <span className="hidden shrink-0 gap-4 lg:flex">
                    <NumCol label="PF" value={fmtPts(r.pointsFor, 1)} wide title={`${ordinal(p.pfRank)} in points for`} />
                    <NumCol label="All-Play" value={`${(p.allPlayPct * 100).toFixed(0)}%`} wide />
                    <NumCol label="ROS/Wk" value={p.rosPerWeek !== null ? fmtPts(p.rosPerWeek, 1) : "–"} wide title="Rest-of-season projection per week" />
                    <span className="flex w-24 flex-col items-end">
                      <span className="font-label text-label uppercase text-muted">Last 5</span>
                      <LastFive results={r.last5} className="text-headline" />
                    </span>
                  </span>
                  <span className="flex shrink-0">
                    <NumCol label="Score" value={r.powerScore.toFixed(1)} wide />
                    <NumCol label="Playoffs" value={odds} none={p.playoffPct === null} wide />
                  </span>
                  <ChevronDown size={14} className="w-3.5 shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" aria-hidden />
                </span>
                {/* the blurb runs under the name, two lines until the row is open */}
                <span className="mt-1 line-clamp-2 block pl-[84px] pr-6 text-footnote text-ink group-open:line-clamp-none">{p.blurb}</span>
              </summary>
              <div className="mb-3 rounded-md bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                {p.injured.length > 0 && (
                  <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted" aria-label="Key players on the injury report">
                    {p.injured.map((i) => (
                      <li key={i.id} className="inline-flex items-center gap-1.5">
                        <InjuryTag status={i.status} />
                        <span className="text-ink">{i.name}</span> {i.position}
                      </li>
                    ))}
                  </ul>
                )}
                <StatGrid
                  items={[
                    { label: "Record", value: rec(r.wins, r.losses, r.ties), sub: r.streak ? <span className={streakTone}>{r.streak}</span> : undefined },
                    { label: "PF", value: fmtPts(r.pointsFor, 1), sub: ordinal(p.pfRank) },
                    { label: "All-Play", value: `${(p.allPlayPct * 100).toFixed(0)}%` },
                    { label: "ROS/Wk", value: p.rosPerWeek !== null ? fmtPts(p.rosPerWeek, 1) : "–", sub: p.rosRank ? ordinal(p.rosRank) : undefined },
                    { label: "Playoffs", value: odds, tone: p.playoffLock === "clinched" ? "good" : undefined },
                    { label: "Score", value: r.powerScore.toFixed(1), sub: "of 100" },
                  ]}
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-label text-label uppercase text-muted">
                    Last 5 <LastFive results={r.last5} className="font-sans text-callout normal-case" />
                  </span>
                  <Link href={mine ? "/team" : `/teams/${r.team.id}`} className="inline-flex min-h-11 items-center text-callout text-brand-600 dark:text-brand-400">
                    Team Page ›
                  </Link>
                </div>
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
