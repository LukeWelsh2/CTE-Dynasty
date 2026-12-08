"use client";
// The Matchup header (docs/DESIGN.md §6.1, design system v4 — the canonical "Matchup" pattern, 128px on phones):
// 48px round logos at the edges with a rank badge at the outer top corner and the record under them; the two scores
// (Saira 29) either side of the deep-blue VS square with the projections in grey under each; centred caps rows
// (TO PLAY / PLAYING, WIN with the leader green and the trailer red); then the split 4px win bar — each half a grey
// track that fills from the centre, the leader's share green. Before kickoff both scores are ink; once a game is on
// the trailer's score is grey. `size="md"` is the compact version (League Home); it adds the team names under the logos.
import Link from "next/link";
import { cnV4 } from "@/lib/ui/tw-merge";
import { LiveNumber } from "./client";
import { TeamLogo, type TeamLike } from "./core";
import { VsBadge } from "./fantasy";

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
  showNames,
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
  /** team names under the logos (Home; the Matchup page shows them in its segmented control) */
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
          <div className="truncate text-headline text-ink">{left.team.name}</div>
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
  const sideW = showNames ? (lg ? 72 : 64) : logo;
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
        <Side side={left} logo={logo} showNames={showNames} align="left" />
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
        <Side side={right} logo={logo} showNames={showNames} align="right" />
        <div className={cx("col-span-3 col-start-2 row-start-2", lg ? "mt-[7px]" : "mt-1.5")}>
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

function Side({ side, logo, showNames, align }: { side: MatchupHeaderSide; logo: number; showNames?: boolean; align: "left" | "right" }) {
  const right = align === "right";
  return (
    <Link
      href={side.href}
      title={side.team.name}
      aria-label={side.team.name}
      className={cx(
        "group row-span-2 row-start-1 flex min-w-0 flex-col items-center pt-px transition-opacity duration-press active:opacity-70 active:duration-0",
        right ? "col-start-5" : "col-start-1",
      )}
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
      {showNames && (
        <span className={cx("mt-1.5 line-clamp-2 w-full break-words text-center text-footnote font-bold group-hover:underline", side.mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>{side.team.name}</span>
      )}
      {side.record && <span className="numeral mt-2 whitespace-nowrap text-footnote text-muted">{side.record}</span>}
    </Link>
  );
}
