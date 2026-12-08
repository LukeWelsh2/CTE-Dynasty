// Small presentational pieces for live scoring + schedule (no hooks: usable from server and client components).
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Badge, chipClass, GameStatus, NflLogo, WinProbBar } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ScrollRow } from "@/components/ui/scroll-row";
import { contrastPair } from "@/components/home/bits";
import { dateLabel, gameStatusLabel, kickoffOrTbd, kickoffTbd as isKickoffTbd, wpPercent } from "@/lib/live/format";
import type { GameLite } from "@/lib/live/types";

/**
 * An NFL logo for the scores lists. In dark mode it sits on a light disc (size + 4) so the dark logos (Raiders, Ravens,
 * Saints, …) don't vanish on the black page; in light mode the disc is invisible.
 */
export function NflLogoDisc({ abbr, size = 20 }: { abbr: string; size?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full dark:bg-white" style={{ width: size + 4, height: size + 4 }}>
      <NflLogo abbr={abbr} size={size} />
    </span>
  );
}

type WpTeam = { name: string; abbrev: string; primaryColor: string; secondaryColor: string };

/**
 * Win probability row (DESIGN.md recipe): the two percentages as numerals with a team-colored dot at either end, a
 * caption in the middle and the kit's two-segment bar underneath. `leftProb` is the left team's chance (0-1).
 */
export function WinProbRow({
  leftProb,
  left,
  right,
  final = false,
  caption,
  size = "md",
  glow = true,
  className,
}: {
  leftProb: number;
  left: WpTeam;
  right: WpTeam;
  /** the result is decided: show 100 / 0 instead of clamping to 1–99 */
  final?: boolean;
  /** middle label ("Win probability"; a multi-week playoff game: "Game win probability") */
  caption?: string;
  size?: "sm" | "md";
  glow?: boolean;
  className?: string;
}) {
  const [lc, rc] = contrastPair(left, right);
  const l = wpPercent(leftProb, final);
  const r = final ? 100 - l : wpPercent(1 - leftProb, false);
  const label = caption ?? (final ? "Result" : "Win probability");
  const pct = size === "md" ? "text-headline" : "text-footnote";
  return (
    <div className={className}>
      <div className={cn("flex items-center justify-between gap-2", size === "md" ? "mb-1.5" : "mb-1")}>
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/30" style={{ background: lc }} aria-hidden />
          <span className={cn("numeral font-semibold text-ink", pct)}>{l}%</span>
          {size === "sm" && <span className="truncate text-footnote font-semibold text-muted">{left.abbrev}</span>}
        </span>
        <span className="eyebrow truncate">{label}</span>
        <span className="inline-flex min-w-0 items-center justify-end gap-1.5">
          {size === "sm" && <span className="truncate text-footnote font-semibold text-muted">{right.abbrev}</span>}
          <span className={cn("numeral font-semibold text-ink", pct)}>{r}%</span>
          <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/30" style={{ background: rc }} aria-hidden />
        </span>
      </div>
      <WinProbBar
        left={final ? l / 100 : leftProb}
        leftColor={lc}
        rightColor={rc}
        size={size === "md" ? "md" : "sm"}
        glow={glow}
        label={`${label}: ${left.name} ${l}%, ${right.name} ${r}%`}
      />
    </div>
  );
}

/** LIVE / Final / Upcoming badge plus the playoff round label ("Semifinals"), when there is one. */
export function MatchupStatus({ status, label, className }: { status: string; label?: string | null; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <GameStatus status={status} />
      {label && (
        <Badge tone="neutral" className="min-w-0 truncate">
          {label}
        </Badge>
      )}
    </span>
  );
}

/**
 * A kickoff whose time isn't set yet. The schedule feed marks it "TBD" and parks it at midnight US Eastern (its own
 * calendar day), which must never show as a made-up "12:00 AM" (docs/DESIGN.md §4.3). One rule for every surface:
 * `kickoffTbd` in @/lib/live/format.
 */
export function kickoffTbd(g: Pick<GameLite, "statusDetail" | "startTime" | "state">): boolean {
  return isKickoffTbd(g);
}

/** The kickoff's day as a group heading ("Sun, Dec 27"): the league time zone, or the feed's own day while TBD. */
export function gameDayLabel(g: Pick<GameLite, "statusDetail" | "startTime" | "state">, tz: string): string {
  return dateLabel(g.startTime, kickoffTbd(g) ? "America/New_York" : tz);
}

/** "Sun 1:00 PM" in the league time zone, or "Sun · time TBD" before the time is set. */
export function kickoffText(g: Pick<GameLite, "statusDetail" | "startTime" | "state">, tz: string): string {
  return kickoffOrTbd(g, tz);
}

/** Game status text with live styling (Q3 4:21 in red, Final muted, kickoff time; "Sun · time TBD" before it's set) */
export function GameStatusText({ game, tz, className }: { game: GameLite | null | undefined; tz: string; className?: string }) {
  if (!game) return <span className={cn("text-muted", className)}>Bye</span>;
  const label = gameStatusLabel(game, tz); // "Sun · time TBD" before the time is set
  return <span className={cn("tabular-nums", game.state === "in" ? "font-semibold text-live" : "text-muted", className)}>{label}</span>;
}

/** The line before kickoff as plain numbers: "KC −1.5 · O/U 42.5" (a true minus sign), "Pick'em". */
export function gameLineText(g: Pick<GameLite, "oddsDetails" | "overUnder">): string {
  const spread = g.oddsDetails ? (g.oddsDetails.toUpperCase() === "EVEN" ? "Pick'em" : g.oddsDetails.replace(/(^|\s)-(?=\d)/g, "$1−")) : null;
  return [spread, g.overUnder ? `O/U ${g.overUnder}` : null].filter(Boolean).join(" · ");
}

export function PointsDelta({ points, className }: { points: number; className?: string }) {
  const pos = points >= 0;
  return (
    <span className={cn("numeral font-semibold", pos ? "text-win" : "text-loss", className)}>
      {pos ? "+" : "−"}
      {Math.abs(points).toFixed(2)}
    </span>
  );
}

/**
 * Week picker (v4 chip row): one 32px chip per week in a sideways scroller that brings the selected week into view.
 * The selected week is the blue chip; the current week carries a small dot; playoff weeks a trophy glyph (their round
 * name is the chip's title and its screen-reader text). Any week can be picked.
 */
export function WeekPills({
  weeks,
  active,
  current,
  hrefFor,
  label = "Week",
  markers,
  hash,
}: {
  weeks: number[];
  active: number;
  current: number;
  hrefFor: (w: number) => string;
  label?: string;
  markers?: Record<number, string>;
  /** in-page anchors (plain <a>, no client navigation) */
  hash?: boolean;
}) {
  return (
    <ScrollRow as="nav" aria-label={`${label} selector`} className="-mx-4 mb-3 scroll-px-4 gap-2 px-4 py-1.5 sm:mx-0 sm:scroll-px-0 sm:px-0">
      {weeks.map((w) => {
        const on = w === active;
        const cls = chipClass(on, "md", "min-w-11 tabular-nums");
        const inner = (
          <>
            <span className="sr-only">{label} </span>
            {w}
            {markers?.[w] && (
              <>
                <Icon name="trophy" size={12} className={on ? "text-white" : "text-muted"} />
                <span className="sr-only">, {markers[w]}</span>
              </>
            )}
            {w === current && (
              <>
                {!on && <span aria-hidden className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand-600 dark:bg-brand-400" />}
                <span className="sr-only"> (current week)</span>
              </>
            )}
          </>
        );
        return hash ? (
          <a key={w} href={hrefFor(w)} aria-current={on ? "page" : undefined} title={markers?.[w]} className={cls}>
            {inner}
          </a>
        ) : (
          <Link key={w} href={hrefFor(w)} aria-current={on ? "page" : undefined} title={markers?.[w]} className={cls}>
            {inner}
          </Link>
        );
      })}
    </ScrollRow>
  );
}

export function TeamRecord({ record, rank, className }: { record: string; rank?: number | null; className?: string }) {
  return (
    <span className={cn("numeral text-footnote text-muted", className)}>
      {record}
      {rank ? ` · ${ordinalShort(rank)}` : ""}
    </span>
  );
}

export function ordinalShort(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]!);
}
