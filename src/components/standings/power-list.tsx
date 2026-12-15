// Power Rankings rows (server, Press Box; the Standings row grammar): one label-face column-header row over the list,
// then per team: rank with its week-over-week movement (Delta) · 40px disc · name (+ YOU) over "record · streak ·
// manager" and the auto-written blurb (two lines; the whole of it when open) · SCORE and PLAYOFFS figures (PLAYOFFS
// once the odds have run; + PF, All-Play, ROS/Wk and Last 5 on wide screens). Tapping a row opens the blurb, the
// injury report and every component behind the score (native <details>, no client JS).
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Delta, InjuryTag, StatGrid, TeamLogo, TeamName } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import type { PowerRow } from "@/lib/playoffs/view";
import { fmtPts, ordinal, record } from "@/lib/utils";
import { ClinchTag, fmtProb, LastFive, NumCol, NumHead } from "./bits";

function Move({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="t-label text-muted">New</span>;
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

// the column widths, shared by the header row and the rows (fixed, so the heads sit over the figures); Score takes
// NumCol's plain width (48, 44 under 375) so the team name keeps room on a 360px phone
const PF_W = "w-16";
const WIDE_W = "w-14";
const L5_W = "w-24";

export function PowerList({ rows, myTeamId }: { rows: PowerRow[]; myTeamId: string | null }) {
  // the Playoffs column once the league has simulated odds: before the first run it would only repeat the clinch tag
  // of the sub-line (100% / 0%) and cost the team name ~60px on a phone; the row's expander keeps the Playoffs stat
  const showOdds = rows.some((p) => p.playoffPct !== null && p.playoffLock === null);
  return (
    <>
      {/* the one column-header row (the rows carry figures only) */}
      <div aria-hidden className="flex h-8 items-center gap-3 border-b border-rule t-label text-muted">
        <span className="w-6 shrink-0 text-right">#</span>
        <span className="min-w-0 flex-1 pl-[52px]">Team</span>
        <span className="hidden shrink-0 gap-4 lg:flex">
          <NumHead wide className={PF_W}>
            PF
          </NumHead>
          <NumHead wide className={WIDE_W}>
            All-Play
          </NumHead>
          <NumHead wide className={WIDE_W} title="Rest-of-season projection per week">
            ROS/Wk
          </NumHead>
          <NumHead className={L5_W}>Last 5</NumHead>
        </span>
        <span className="flex shrink-0 gap-1.5">
          <NumHead title="Power score, 0–100">Score</NumHead>
          {showOdds && (
            <NumHead wide className={WIDE_W} title="Chance to make the playoffs">
              Playoffs
            </NumHead>
          )}
        </span>
        <span className="w-3.5 shrink-0" />
      </div>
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
                    <span className="flex w-6 shrink-0 flex-col items-end">
                      <span className="t-figure text-rank text-ink">{r.powerRank}</span>
                      <Move delta={delta} />
                    </span>
                    <TeamLogo team={r.team} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center">
                        {/* the sub-line names the manager in full: no first name in front (DESIGN.md §4.4) */}
                        <TeamName team={r.team} manager={p.owner ? null : undefined} className="text-headline text-ink" />
                        {mine && <YouTag />}
                      </span>
                      {/* tag · record · streak keep their room first (no shrink, but never wider than the line: then
                          an ellipsis), the manager's name takes what is left, so the line never runs into the figures */}
                      <span className="mt-0.5 flex min-w-0 items-baseline text-footnote text-muted">
                        <span className="max-w-full shrink-0 overflow-hidden text-ellipsis whitespace-pre">
                          {p.marker && (
                            <>
                              <ClinchTag marker={p.marker} />
                              {" · "}
                            </>
                          )}
                          {record(r.wins, r.losses, r.ties)}
                          {r.streak ? " · " : ""}
                          {r.streak && <span className={streakTone}>{r.streak}</span>}
                        </span>
                        {p.owner && <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{` · ${p.owner}`}</span>}
                      </span>
                    </span>
                    {/* wide screens: the parts of the score stay in the row */}
                    <span className="hidden shrink-0 gap-4 lg:flex">
                      <NumCol value={fmtPts(r.pointsFor, 1)} wide className={PF_W} title={`${ordinal(p.pfRank)} in points for`} />
                      <NumCol value={`${(p.allPlayPct * 100).toFixed(0)}%`} wide className={WIDE_W} title="All-play win percentage" />
                      <NumCol value={p.rosPerWeek !== null ? fmtPts(p.rosPerWeek, 1) : "–"} none={p.rosPerWeek === null} wide className={WIDE_W} title="Rest-of-season projection per week" />
                      <span className={`flex ${L5_W} shrink-0 items-center justify-end`}>
                        <LastFive results={r.last5} className="text-headline" />
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <NumCol value={r.powerScore.toFixed(1)} title="Power score" />
                      {showOdds && <NumCol value={odds} none={p.playoffPct === null} wide className={WIDE_W} title="Playoff odds" />}
                    </span>
                    <ChevronDown size={14} className="w-3.5 shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" aria-hidden />
                  </span>
                  {/* the blurb runs under the name, two lines until the row is open */}
                  <span className="mt-1 line-clamp-2 block pl-[88px] pr-6 text-footnote text-ink group-open:line-clamp-none">{p.blurb}</span>
                </summary>
                <div className="mb-3 rounded-md bg-sunken px-4 py-3 motion-safe:animate-fade-in">
                  {p.injured.length > 0 && (
                    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted" aria-label="Key players on the injury report">
                      {p.injured.map((x) => (
                        <li key={x.id} className="inline-flex items-center gap-1.5">
                          <InjuryTag status={x.status} />
                          <span className="text-ink">{x.name}</span> {x.position}
                        </li>
                      ))}
                    </ul>
                  )}
                  <StatGrid
                    items={[
                      {
                        label: "Record",
                        value: record(r.wins, r.losses, r.ties),
                        sub: r.streak ? <span className={streakTone}>{r.streak}</span> : undefined,
                      },
                      {
                        label: "PF",
                        value: fmtPts(r.pointsFor, 1),
                        sub: ordinal(p.pfRank),
                      },
                      {
                        label: "All-Play",
                        value: `${(p.allPlayPct * 100).toFixed(0)}%`,
                      },
                      {
                        label: "ROS/Wk",
                        value: p.rosPerWeek !== null ? fmtPts(p.rosPerWeek, 1) : "–",
                        sub: p.rosRank ? ordinal(p.rosRank) : undefined,
                      },
                      {
                        label: "Playoffs",
                        value: odds,
                        tone: p.playoffLock === "clinched" ? "good" : undefined,
                      },
                      {
                        label: "Score",
                        value: r.powerScore.toFixed(1),
                        sub: "of 100",
                      },
                    ]}
                  />
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 t-label text-muted">
                      Last 5 <LastFive results={r.last5} className="font-sans text-callout normal-case tracking-normal" />
                    </span>
                    <Link href={mine ? "/team" : `/teams/${r.team.id}`} className="inline-flex min-h-11 items-center text-callout text-accent">
                      Team Page ›
                    </Link>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </>
  );
}
