"use client";
// The Matchup header (docs/DESIGN.md §6.1, design system v4 — the canonical "Matchup" pattern, 128px on phones):
// 48px round logos at the edges with a rank badge at the outer top corner and the record under them; the two scores
// (Saira 29) either side of the deep-blue VS square with the projections in grey under each; centred caps rows
// (TO PLAY / PLAYING, WIN with the leader green and the trailer red); then the split 4px win bar — each half a grey
// track that fills from the centre, the leader's share green. Before kickoff both scores are ink; once a game is on
// the trailer's score is grey. `size="md"` is the compact version (League Home).
// Each side's name sits on its own line under the logos, mirrored (left-aligned on the left, right-aligned on the
// right), in the kit's TeamName format ("Avery - Gridiron Gang", docs/DESIGN.md §4.4): one line per side that ends
// before the VS column, the team name truncating, so the two names never meet each other or the centre.
import Link from "next/link";
import { cnV4 } from "@/lib/ui/tw-merge";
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
  /** rank / seed shown as a small badge on the logo */
  badge?: number | null;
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
  /** the result is decided (final): win % shows 100 / 0 */
  decided?: boolean;
  winLabel?: string;
  size?: "lg" | "md";
  /** the side names under the logos ("Avery - Gridiron Gang"); on by default, `false` leaves them out */
  showNames?: boolean;
  /** the grey projections under the scores (off for an imported final score, which has none) */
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
          {left.record && <div className="numeral text-footnote text-muted">{left.record}</div>}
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
  const playing = status === "LIVE" && left.playing != null && right.playing != null;
  const sideW = logo;
  const vs = lg ? 32 : 28;
  // numbers meet the VS square 9px out (the score / projection / caps-row edge, one per half)
  const scoreCls = cx("numeral block whitespace-nowrap font-num", lg ? "text-score" : "text-[24px] font-extrabold leading-7");
  const kv = "grid grid-cols-[minmax(0,1fr)_minmax(44px,auto)_minmax(0,1fr)] items-center gap-x-[3px] h-5 text-callout";
  const kvLabel = "whitespace-nowrap px-0.5 text-center font-label text-label uppercase text-muted";
  return (
    <div className={cx("relative", className)}>
      {lg && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-[9px] -translate-x-1/2 select-none font-sans text-[74px] font-extrabold leading-none tracking-[-0.02em] text-sunken">
          VS
        </span>
      )}
      <div
        className={cx("relative grid items-start", lg ? "gap-x-[9px] pt-[15px]" : "gap-x-1.5 pt-2")}
        style={{ gridTemplateColumns: `${sideW}px minmax(0,1fr) ${vs}px minmax(0,1fr) ${sideW}px` }}
      >
        <Side side={left} logo={logo} showNames={showNames} lg={lg} align="left" />
        <div className="col-start-2 row-start-1 min-w-0 text-right">
          <span className={cx(scoreCls, greyL ? "text-muted" : "text-ink")}>
            <LiveNumber value={left.score} decimals={decimals} />
          </span>
          {showProjected && (
            <span className="numeral -mt-[3px] block text-callout text-muted" title="Projected">
              {left.projected.toFixed(1)}
            </span>
          )}
        </div>
        <div className={cx("col-start-3 row-start-1 flex justify-center", lg ? "mt-[9px]" : "mt-0.5")}>
          <VsBadge size={vs} />
        </div>
        <div className="col-start-4 row-start-1 min-w-0 text-left">
          <span className={cx(scoreCls, greyR ? "text-muted" : "text-ink")}>
            <LiveNumber value={right.score} decimals={decimals} />
          </span>
          {showProjected && (
            <span className="numeral -mt-[3px] block text-callout text-muted" title="Projected">
              {right.projected.toFixed(1)}
            </span>
          )}
        </div>
        <Side side={right} logo={logo} showNames={showNames} lg={lg} align="right" />
        <div className={cx("col-span-3 col-start-2", showNames ? "row-start-3" : "row-start-2", lg ? "mt-[7px]" : "mt-1.5")}>
          {ytp && (
            <div className={kv}>
              <span className="numeral text-right text-ink">{left.yetToPlay}</span>
              <span className={kvLabel}>To Play</span>
              <span className="numeral text-left text-ink">{right.yetToPlay}</span>
            </div>
          )}
          {playing && (
            <div className={kv}>
              <span className="numeral text-right text-ink">{left.playing}</span>
              <span className={cx(kvLabel, "text-live")}>Playing</span>
              <span className="numeral text-left text-ink">{right.playing}</span>
            </div>
          )}
          <div className={kv}>
            <span className={cx("numeral text-right font-bold", tone(leftLeads))}>{l}%</span>
            <span className={kvLabel}>{winLabel}</span>
            <span className={cx("numeral text-left font-bold", tone(!leftLeads && !even))}>{r}%</span>
          </div>
        </div>
      </div>
      {/* split win bar: two grey tracks 8 apart, each filling from the centre; the leader's share green */}
      <div className="mt-px grid h-1 grid-cols-2 gap-2" role="img" aria-label={`${winLabel}: ${left.team.name} ${l}%, ${right.team.name} ${r}%`}>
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

/**
 * One side: the logo (rank badge on its outer corner) in the outer column; the name line under it, spanning the outer
 * column and the score column (left-aligned on the left, right-aligned on the right; never into the VS column); the
 * record under that, on the side's outer edge. The name is the side's link (the logo repeats it for taps).
 */
function Side({ side, logo, showNames, lg, align }: { side: MatchupHeaderSide; logo: number; showNames: boolean; lg: boolean; align: "left" | "right" }) {
  const right = align === "right";
  const label = useTeamLabel()({ id: side.team.id, name: side.team.name, manager: side.manager });
  const press = "transition-opacity duration-press active:opacity-70 active:duration-0";
  return (
    <>
      <Link
        href={side.href}
        title={label}
        aria-label={side.team.name}
        // with the name line, the name is the link a keyboard or screen reader meets; the logo is a second tap target
        {...(showNames ? { tabIndex: -1, "aria-hidden": true } : {})}
        className={cx("row-start-1 flex min-w-0 flex-col items-center pt-px", press, right ? "col-start-5" : "col-start-1", !showNames && "row-span-2")}
      >
        <span className="relative">
          <TeamLogo team={side.team} size={logo} round className={side.mine ? "ring-[1.5px] ring-brand-600 ring-offset-2 ring-offset-panel dark:ring-brand-400" : undefined} />
          {side.badge ? (
            <span
              title={side.badgeTitle}
              className={cx(
                "numeral absolute -top-2 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-sunken px-1 text-footnote text-muted shadow-[0_0_0_1px_rgb(var(--c-line))]",
                right ? "-right-2" : "-left-2",
              )}
            >
              {side.badge}
            </span>
          ) : null}
        </span>
        {!showNames && side.record && <span className="numeral mt-2 whitespace-nowrap text-footnote text-muted">{side.record}</span>}
      </Link>
      {showNames && (
        <>
          <div className={cx("row-start-2 flex min-w-0", lg ? "mt-2" : "mt-1.5", right ? "col-span-2 col-start-4 justify-end" : "col-span-2 col-start-1")}>
            <Link
              href={side.href}
              title={label}
              className={cx("flex min-w-0 max-w-full text-headline hover:underline", press, right && "justify-end", side.mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}
            >
              <TeamName team={side.team} manager={side.manager} />
            </Link>
          </div>
          {side.record && (
            <span className={cx("numeral row-start-3 whitespace-nowrap text-footnote text-muted", right ? "col-start-5 text-right" : "col-start-1 text-left", lg ? "mt-[7px]" : "mt-1.5")}>
              {side.record}
            </span>
          )}
        </>
      )}
    </>
  );
}
