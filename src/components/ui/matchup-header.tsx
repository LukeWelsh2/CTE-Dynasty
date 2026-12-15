"use client";
// The Matchup header (docs/DESIGN.md §6.1, design system v5 Press Box — the canonical "Matchup" pattern):
// 48px round logos at the edges; the two scores (Saira 800, 40/42 and 48/50 from md, at every width — the compact
// `size="md"` is the Home card's 24/28) either side of the deep-blue VS square, a big grey italic VS watermark behind
// it; under each score its projection, labelled ("PROJ 134.0"). Under the logos each side's name in the kit's
// TeamName format ("Avery - Gridiron Gang", docs/DESIGN.md §4.4), mirrored: the two names share the full width (the
// space under the VS column too), below sm each wraps to two lines, from sm one line, the team name truncating. Under
// the names, at each outer edge, the record with the rank ("9–2 · 1st", "9–2 · Seed 1" in the playoffs). Centred caps
// rows: TO PLAY, PLAYING (only while someone is playing), WIN (the leader green, the trailer red; none once the result
// is decided — the caller's final line gives the margin). Then the split 4px win bar: two grey tracks 8 apart, each
// filling from the centre, the leader's share green (a decided game: the winner's half full). Before kickoff both
// scores are ink; once a game is on the trailer's score is grey.
import Link from "next/link";
import { cnV4 } from "@/lib/ui/tw-merge";
import { ordinal } from "@/lib/utils";
import { LiveNumber } from "./client";
import { TeamLogo, TeamName, type TeamLike } from "./core";
import { VsBadge } from "./fantasy";
import { useTeamLabel } from "./manager-names";

// The v4-aware tailwind-merge (@/lib/ui/tw-merge): type roles resolve as font sizes, never as text colours.
const cx = cnV4;

export interface MatchupHeaderSide {
  team: TeamLike & { id: string };
  href: string;
  record?: string | null;
  /** the standings rank or the playoff seed, written after the record: "9–2 · 1st", "9–2 · Seed 1" */
  badge?: number | null;
  /** what `badge` is; default: a seed when `badgeTitle` says "seed", else a standings rank */
  badgeKind?: "rank" | "seed";
  /** the rank's tooltip ("1st in the standings", "Seed 1") */
  badgeTitle?: string;
  score: number;
  projected: number;
  yetToPlay?: number | null;
  playing?: number | null;
  mine?: boolean;
  /** the manager's first name before the team name (null = none); default: the league map by `team.id` */
  manager?: string | null;
}

/** whole percent, 1–99 while a game can still flip; 0 / 100 once decided */
function pct(p: number, final: boolean) {
  const v = Math.round(p * 100);
  return final ? v : Math.min(99, Math.max(1, v));
}

const PRESS = "transition-opacity duration-press active:opacity-70 active:duration-0";

export function MatchupHeader({
  left,
  right,
  leftWinProb,
  status,
  decided,
  winLabel = "Win",
  size = "lg",
  showNames = true,
  showProjected = true,
  decimals = 2,
  toPlayWhenFinal,
  className,
}: {
  left: MatchupHeaderSide;
  right: MatchupHeaderSide | null;
  leftWinProb: number;
  /** UPCOMING | LIVE | FINAL */
  status: string;
  /** the result is decided (final): the WIN row goes and the split bar shows the result (the winner's half full) */
  decided?: boolean;
  winLabel?: string;
  size?: "lg" | "md";
  /** the side names under the logos ("Avery - Gridiron Gang"); on by default, `false` leaves them out */
  showNames?: boolean;
  /** the labelled projections under the scores (off for an imported final score, which has none) */
  showProjected?: boolean;
  /** score decimals (the league's `settings.scoring.decimals`; default 2): "0.00" before kickoff, "101.50" live */
  decimals?: number;
  /** keep the TO PLAY row once the week is final ("0 TO PLAY 0", the Matchup page, REF/34); off by default */
  toPlayWhenFinal?: boolean;
  className?: string;
}) {
  const lg = size === "lg";
  const logo = lg ? 48 : 40;
  const upcoming = status === "UPCOMING";
  const final = status === "FINAL";
  if (!right) {
    return (
      <div className={cx("flex items-center gap-3", className)}>
        <TeamLogo team={left.team} size={logo} round />
        <div className="min-w-0">
          <div className="min-w-0 text-headline text-ink">
            <TeamName team={left.team} manager={left.manager} title={left.team.name} />
          </div>
          <RecordLine side={left} className="block" />
        </div>
      </div>
    );
  }
  const l = pct(leftWinProb, !!decided);
  const r = 100 - l;
  const even = l === r;
  const leftLeads = l > r;
  const tone = (lead: boolean) => (even ? "text-muted" : lead ? "text-win" : "text-loss");
  // before kickoff both scores read in ink (the projections carry the story); once a game is on, the trailer is grey
  const greyL = !upcoming && left.score < right.score;
  const greyR = !upcoming && right.score < left.score;
  const ytp = (!final || !!toPlayWhenFinal) && left.yetToPlay != null && right.yetToPlay != null;
  // PLAYING only says something while someone is on the field ("0 PLAYING 0" is a row that says nothing)
  const playing = status === "LIVE" && left.playing != null && right.playing != null && (left.playing > 0 || right.playing > 0);
  // a decided game has no chance left to state ("100% WIN 0%"): the bar shows the result, the final line the margin
  const win = !decided;
  const vs = lg ? 32 : 28;
  const rows = showNames ? "row-start-3" : "row-start-2";
  const rowsGap = lg ? "mt-[7px]" : "mt-1.5";
  // the Saira scores sit in fixed boxes against the VS square (H24); never a step-down on this header (DB-03): under
  // 375px the gaps narrow to 6px, so each score box is 88px and "143.86" (82.5px at 40px) fits
  const scoreCls = cx("numeral block whitespace-nowrap font-score", lg ? "text-score-lg md:text-score-xl" : "text-score-md");
  const kv = "grid h-5 grid-cols-[minmax(0,1fr)_minmax(44px,auto)_minmax(0,1fr)] items-center gap-x-[3px]";
  const kvLabel = "whitespace-nowrap px-0.5 text-center t-label text-muted";
  const kvFigure = "t-figure text-figure-md";
  // the line takes the figure's 20px line box (not the body's 24), so it sits tight under the score
  const projection = (v: number) =>
    showProjected && (
      <span className="block whitespace-nowrap font-voice text-figure-md text-muted" title="Projected">
        <span className="mr-1 font-voice text-label uppercase">Proj</span>
        <span className="t-figure text-figure-md">{v.toFixed(1)}</span>
      </span>
    );
  const barLabel = decided ? (even ? "Tied" : `${(leftLeads ? left : right).team.name} won`) : `${winLabel}: ${left.team.name} ${l}%, ${right.team.name} ${r}%`;
  return (
    <div className={cx("relative", className)}>
      {lg && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-[9px] -translate-x-1/2 select-none font-voice italic text-watermark leading-none text-sunken">
          VS
        </span>
      )}
      <div
        className={cx("relative grid items-start", lg ? "gap-x-[9px] pt-4 max-[374px]:gap-x-1.5" : "gap-x-1.5 pt-2")}
        style={{ gridTemplateColumns: `${logo}px minmax(0,1fr) ${vs}px minmax(0,1fr) ${logo}px` }}
      >
        <SideLogo side={left} logo={logo} showNames={showNames} align="left" />
        <div className="col-start-2 row-start-1 min-w-0 text-right">
          <span className={cx(scoreCls, greyL ? "text-muted" : "text-ink")}>
            <LiveNumber value={left.score} decimals={decimals} />
          </span>
          {projection(left.projected)}
        </div>
        {/* the VS square centred on the digits: Saira's figures sit centred in their line box (42 / 50 / 28) */}
        <div className={cx("col-start-3 row-start-1 flex justify-center", lg && "mt-[5px] md:mt-[9px]")}>
          <VsBadge size={vs} />
        </div>
        <div className="col-start-4 row-start-1 min-w-0 text-left">
          <span className={cx(scoreCls, greyR ? "text-muted" : "text-ink")}>
            <LiveNumber value={right.score} decimals={decimals} />
          </span>
          {projection(right.projected)}
        </div>
        <SideLogo side={right} logo={logo} showNames={showNames} align="right" />
        {showNames && (
          <>
            {/* the two names share the full width (the space under the VS column too), 16 apart */}
            <div className={cx("col-span-5 col-start-1 row-start-2 grid grid-cols-2 gap-x-4", lg ? "mt-2" : "mt-1.5")}>
              <SideName side={left} align="left" />
              <SideName side={right} align="right" />
            </div>
            <RecordLine side={left} className={cx("col-span-2 col-start-1 text-left", rows, rowsGap)} />
            <RecordLine side={right} className={cx("col-span-2 col-start-4 text-right", rows, rowsGap)} />
          </>
        )}
        {(ytp || playing || win) && (
          <div className={cx("col-span-3 col-start-2", rows, rowsGap)}>
            {ytp && (
              <div className={kv}>
                <span className={cx(kvFigure, "text-right text-ink")}>{left.yetToPlay}</span>
                <span className={kvLabel}>To Play</span>
                <span className={cx(kvFigure, "text-left text-ink")}>{right.yetToPlay}</span>
              </div>
            )}
            {playing && (
              <div className={kv}>
                <span className={cx(kvFigure, "text-right text-ink")}>{left.playing}</span>
                <span className={cx(kvLabel, "text-live")}>Playing</span>
                <span className={cx(kvFigure, "text-left text-ink")}>{right.playing}</span>
              </div>
            )}
            {win && (
              <div className={kv}>
                <span className={cx(kvFigure, "text-right", tone(leftLeads))}>{l}%</span>
                <span className={kvLabel}>{winLabel}</span>
                <span className={cx(kvFigure, "text-left", tone(!leftLeads && !even))}>{r}%</span>
              </div>
            )}
          </div>
        )}
      </div>
      {/* split win bar: two grey tracks 8 apart, each filling from the centre; the leader's share green */}
      <div className={cx("grid h-1 grid-cols-2 gap-2", win || ytp || playing ? "mt-px" : "mt-2")} role="img" aria-label={barLabel}>
        <span className="flex justify-end overflow-hidden rounded-2xs bg-meter">
          <span className={cx("block h-full rounded-2xs transition-[width] duration-base ease-standard", !even && leftLeads ? "bg-win-bar" : "bg-win-trail")} style={{ width: `${l}%` }} />
        </span>
        <span className="flex overflow-hidden rounded-2xs bg-meter">
          <span className={cx("block h-full rounded-2xs transition-[width] duration-base ease-standard", !even && !leftLeads ? "bg-win-bar" : "bg-win-trail")} style={{ width: `${r}%` }} />
        </span>
      </div>
    </div>
  );
}

/** The record (en dash) and the rank or seed: "9–2 · 1st", "9–2 · Seed 1" (the rank's tooltip says what it is). */
function RecordLine({ side, className }: { side: MatchupHeaderSide; className?: string }) {
  // a stored "9-2" still reads with the en dash (the team name's own " - " is never a record)
  const rec = side.record ? side.record.replace(/(\d)-(?=\d)/g, "$1–") : null;
  const seed = side.badgeKind ? side.badgeKind === "seed" : /seed/i.test(side.badgeTitle ?? "");
  const rank = side.badge ? (seed ? `Seed ${side.badge}` : ordinal(side.badge)) : null;
  if (!rec && !rank) return null;
  return (
    <span className={cx("numeral whitespace-nowrap text-footnote text-muted", className)}>
      {rec}
      {rec && rank && " · "}
      {rank && <span title={side.badgeTitle}>{rank}</span>}
    </span>
  );
}

/** One side's logo in its outer column (the side's link; a second tap target when the name line is shown). */
function SideLogo({ side, logo, showNames, align }: { side: MatchupHeaderSide; logo: number; showNames: boolean; align: "left" | "right" }) {
  const label = useTeamLabel()({ id: side.team.id, name: side.team.name, manager: side.manager });
  return (
    <Link
      href={side.href}
      title={label}
      aria-label={side.team.name}
      // with the name line, the name is the link a keyboard or screen reader meets; the logo is a second tap target
      {...(showNames ? { tabIndex: -1, "aria-hidden": true } : {})}
      className={cx("row-start-1 flex min-w-0 flex-col items-center pt-px", PRESS, align === "right" ? "col-start-5" : "col-start-1", !showNames && "row-span-2")}
    >
      <TeamLogo team={side.team} size={logo} round className={side.mine ? "ring-[1.5px] ring-accent ring-offset-2 ring-offset-panel" : undefined} />
      {!showNames && <RecordLine side={side} className="mt-2" />}
    </Link>
  );
}

/**
 * One side's name: left-aligned on the left, right-aligned on the right, in its half of the header. Below sm it wraps
 * to two lines (then "…"), so a phone shows the full identity; from sm it is one line.
 */
function SideName({ side, align }: { side: MatchupHeaderSide; align: "left" | "right" }) {
  const right = align === "right";
  const label = useTeamLabel()({ id: side.team.id, name: side.team.name, manager: side.manager });
  return (
    <div className={cx("flex min-w-0", right && "justify-end")}>
      <Link
        href={side.href}
        title={label}
        className={cx("line-clamp-2 min-w-0 max-w-full text-headline hover:underline sm:line-clamp-1", PRESS, right ? "text-right" : "text-left", side.mine ? "text-accent" : "text-ink")}
      >
        <TeamName team={side.team} manager={side.manager} wrap />
      </Link>
    </div>
  );
}
