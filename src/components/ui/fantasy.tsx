// Fantasy presentation kit — the canonical "Matchup" and "Roster" patterns (docs/DESIGN.md §6, design system v5 Press
// Box: the week banner and the VS square in the voice, roster stat columns as readout figures).
// Server-safe: no hooks, so server pages and client components share the same rows. Live pieces (tweening scores)
// are passed in as nodes by client callers; the header with live numbers is `MatchupHeader` (./matchup-header,
// client). The grey section bar and its helpers live in ./viz (so ./core can use them too) and are re-exported here.
import Link from "next/link";
import { nflCutoutUrl, nflLogoUrl } from "@/lib/nfl/images";
import { cnV4 } from "@/lib/ui/tw-merge";
import { slotWord } from "@/lib/ui/words";
import { NflLogo, PlayerHeadshot, headshotUrl } from "./core";
import { CutoutHeadshot } from "./headshot-img";
import { Icon, Lock, NewsMark } from "./icons";

export { SectionBar, BarTotal, SectionBarToggle, YouTag, type SectionBarToggleProps } from "./viz";
// a slot written as a word ("Superflex", "Bench", "Injured Reserve"; @/lib/ui/words), next to the pills' codes
export { slotWord };

// The v4-aware tailwind-merge (@/lib/ui/tw-merge): type roles resolve as font sizes, never as text colours.
const cx = cnV4;

// ───────────────────────────── Numbers ─────────────────────────────

/** Fantasy points without trailing zeros, like a box score: 26 · 7.75 · 63.9 · 0 (max 2 decimals). */
export function fmtPoints(v: number, maxDecimals = 2): string {
  const f = 10 ** maxDecimals;
  const r = Math.round((Number.isFinite(v) ? v : 0) * f) / f;
  return Object.is(r, -0) ? "0" : String(r);
}

// ───────────────────────────── Position + slot colours ─────────────────────────────
// Positions are identity data (like team colours): a solid capsule with white letters in the position fill; a slot
// pill is the same hue as a 2px ring and code. Red is NOT a position colour (it means live / loss / injury).
// Any other slot (FLEX, SF, IDP …) uses the FLEX grey; BN / IR / TAXI a light ring and a grey code.

const POS_FILL: Record<string, string> = {
  QB: "bg-posfill-qb",
  RB: "bg-posfill-rb",
  WR: "bg-posfill-wr",
  TE: "bg-posfill-te",
  K: "bg-posfill-k",
  DEF: "bg-posfill-def",
  DST: "bg-posfill-def",
};

const SLOT_INK: Record<string, string> = {
  QB: "text-pos-qb",
  RB: "text-pos-rb",
  WR: "text-pos-wr",
  TE: "text-pos-te",
  K: "text-pos-k",
  DEF: "text-pos-def",
  FLEX: "text-pos-flex",
  SF: "text-pos-flex",
  IDP: "text-pos-flex",
  DL: "text-pos-flex",
  LB: "text-pos-flex",
  DB: "text-pos-flex",
};
const NEUTRAL_SLOTS = new Set(["BN", "IR", "TAXI"]);

/** "SFLEX" → "SF", "W/R/T" → "FLEX", "BENCH" → "BN"; anything unknown stays as written. */
export function slotKey(slot: string): string {
  const s = slot.toUpperCase();
  if (s === "SFLEX" || s === "SUPERFLEX" || s === "OP" || s === "Q/W/R/T") return "SF";
  if (s === "FLEX" || s === "W/R/T" || s === "W/R" || s === "R/W" || s === "WRT" || s === "W/T" || s === "REC_FLEX") return "FLEX";
  if (s === "BN" || s === "BENCH") return "BN";
  if (s === "DST" || s === "D/ST") return "DEF";
  if (s === "TX" || s === "TAXI") return "TAXI";
  if (s === "IDP_FLEX" || s === "DL" || s === "LB" || s === "DB") return s === "IDP_FLEX" ? "IDP" : s;
  return s;
}

/** Solid position badge ("QB" on pink, "RB" on green …): the player's real position, before the NFL team. */
export function PosPill({ pos, className }: { pos: string | null | undefined; className?: string }) {
  const p = (pos ?? "?").toUpperCase();
  return (
    <span
      className={cx(
        "inline-grid h-[13px] min-w-[26px] shrink-0 place-items-center rounded-full px-[7px] text-badge tracking-normal text-white",
        POS_FILL[p] ?? "bg-posfill-flex",
        className,
      )}
    >
      {p === "DST" ? "DEF" : p}
    </span>
  );
}

/**
 * Slot pill (QB / RB / WR / TE / FLEX / SF / K / DEF / BN / IR / TAXI): 36×32, radius 8, a 2px inset ring and the
 * code (Saira 14.5) in the slot's position ink. `locked`: flat grey, no ring, a lock before the code (hue kept).
 * `active`: the selected spot in a move — solid blue, white code. A code that stands for a longer word ("SF", "BN",
 * "IR") carries the word as its tooltip (slotWord).
 */
export function SlotPill({
  slot,
  label,
  className,
  active,
  locked,
}: {
  slot: string;
  label?: string;
  className?: string;
  /** selected for a move */
  active?: boolean;
  /** the player's game has started: flat grey with a lock */
  locked?: boolean;
}) {
  const k = slotKey(slot);
  const neutral = NEUTRAL_SLOTS.has(k) || !SLOT_INK[k];
  const code = label ?? k;
  const word = slotWord(slot);
  const tip = word && word.toUpperCase() !== code.toUpperCase() ? word : undefined;
  // a lock shares the pill with a 4-letter code (FLEX) at the 12px fit step
  const long = code.length >= 4;
  return (
    <span
      title={tip}
      className={cx(
        "inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md pt-px font-score uppercase transition-colors duration-press",
        locked && long && !active ? "text-count leading-none" : "text-slot",
        neutral ? "text-muted" : SLOT_INK[k],
        active
          ? "bg-brand-600 text-white"
          : locked
            ? "gap-0.5 bg-sunken"
            : neutral
              ? "bg-panel shadow-[inset_0_0_0_2px_rgb(var(--c-line))]"
              : "bg-panel shadow-[inset_0_0_0_2px_currentColor]",
        className,
      )}
    >
      {locked && !active && <Lock size={8} className="-mt-px" title="Locked" />}
      {code}
    </span>
  );
}

/** Injury designation as a bold red letter after the NFL team ("PHI Q") — never a pill. */
export function InjuryLetter({ status, className }: { status: string | null | undefined; className?: string }) {
  if (!status) return null;
  const s = status.toLowerCase();
  const label = s.startsWith("q")
    ? "Q"
    : s.startsWith("d")
      ? "D"
      : s === "out" || s === "o"
        ? "O"
        : s.includes("ir") || s.includes("reserve")
          ? "IR"
          : s.includes("pup")
            ? "PUP"
            : s.includes("sus")
              ? "SUS"
              : status.toUpperCase().slice(0, 3);
  return (
    <span title={status} className={cx("shrink-0 text-footnote font-bold text-loss", className)}>
      {label}
    </span>
  );
}

// ───────────────────────────── Structure ─────────────────────────────

/**
 * The week strip on top of a matchup: 24px, our blue, rounded top corners, the label in the voice (13/16 700 caps
 * +0.08em, white; a caller's smaller live chunk takes the same role). `prevHref` / `nextHref` add the week arrows (44px
 * hit boxes); leave both out for a status-only banner (a page whose week pills already say the week). `weekSheet`: a
 * client node (a button opening the week sheet) rendered in place of the label — this file stays hook-free.
 */
export function WeekBanner({
  children,
  weekSheet,
  className,
  prevHref,
  nextHref,
  prevLabel = "Previous Week",
  nextLabel = "Next Week",
}: {
  children?: React.ReactNode;
  /** rendered in place of the label (`children`): the caller's week-sheet trigger */
  weekSheet?: React.ReactNode;
  className?: string;
  prevHref?: string | null;
  nextHref?: string | null;
  prevLabel?: string;
  nextLabel?: string;
}) {
  const label = weekSheet ?? children;
  const arrows = prevHref !== undefined || nextHref !== undefined;
  const arrow = (href: string | null | undefined, label: string, dir: "l" | "r") =>
    href ? (
      <Link
        href={href}
        aria-label={label}
        className="relative grid h-6 w-11 place-items-center text-white after:absolute after:inset-x-0 after:-inset-y-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      >
        <Icon name={dir === "l" ? "arrowLeft" : "arrowRight"} size={14} />
      </Link>
    ) : (
      <span className="grid h-6 w-11 place-items-center text-white opacity-dim" aria-hidden>
        <Icon name={dir === "l" ? "arrowLeft" : "arrowRight"} size={14} />
      </span>
    );
  return (
    <div
      className={cx(
        // a caller's button (the week-sheet trigger) keeps the caps (buttons reset text-transform) and a smaller live
        // chunk takes the banner role
        "h-6 rounded-t-banner bg-brand-600 font-voice uppercase text-banner text-white [&_.text-footnote]:text-banner [&_button]:uppercase",
        arrows ? "grid grid-cols-[44px_minmax(0,1fr)_44px] items-center" : "flex items-center justify-center gap-2 px-11",
        className,
      )}
    >
      {arrows ? (
        <>
          {arrow(prevHref, prevLabel, "l")}
          <div className="flex min-w-0 items-center justify-center gap-2 truncate">{label}</div>
          {arrow(nextHref, nextLabel, "r")}
        </>
      ) : (
        label
      )}
    </div>
  );
}

/** The deep-blue "VS" square between the two scores (32 × 32, radius 8 at the default size): the voice, 700 italic. */
export function VsBadge({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("inline-flex shrink-0 select-none items-center justify-center bg-brand-deep font-voice font-bold italic leading-none tracking-tab text-white", className)}
      style={{ width: size, height: size, borderRadius: Math.max(4, Math.round(size / 4)), fontSize: Math.max(10, Math.round(size * 0.44)) }}
    >
      VS
    </span>
  );
}

// ───────────────────────────── Matchup pattern: side-by-side rows ─────────────────────────────

export interface H2HPlayer {
  id: string;
  /** "J. Allen" (phones) */
  short: string;
  /** "Josh Allen" (sm+ and title) */
  name: string;
  position: string;
  nflTeam: string | null;
  injury: string | null;
  /** grey game line: "Sun 1:00 PM vs MIA", "Q3 4:21 · 14-10 vs MIA", "26-9 vs MIA (F)" */
  game: React.ReactNode;
  /** the game is in progress (red tint on the game line, set by the caller) */
  playing?: boolean;
  /** extra line, e.g. "Auto-sub for X" */
  note?: React.ReactNode;
}

/** One player's name block in a side-by-side (68px) matchup row (the right side mirrors). */
export function H2HPlayerBlock({ p, align, empty }: { p: H2HPlayer | null; align: "left" | "right"; empty?: string }) {
  const right = align === "right";
  if (!p) return <div className={cx("flex min-h-[68px] min-w-0 items-start pt-2.5 text-headline", empty ? "text-loss" : "text-muted", right && "justify-end")}>{empty ?? ""}</div>;
  return (
    <div className={cx("min-h-[68px] min-w-0 pb-2 pt-2.5", right && "text-right")}>
      <Link href={`/players/${p.id}`} title={p.name} className="block truncate text-headline text-ink hover:underline">
        <span className="sm:hidden">{p.short}</span>
        <span className="hidden sm:inline">{p.name}</span>
      </Link>
      <div className={cx("mt-px flex h-[15px] items-center gap-1 text-footnote text-muted", right && "justify-end")}>
        <PosPill pos={p.position} />
        {p.position !== "DEF" && <span className="shrink-0">{p.nflTeam ?? "FA"}</span>}
        <InjuryLetter status={p.injury} />
      </div>
      <div className="mt-0.5 truncate text-footnote text-muted">{p.game}</div>
      {p.note && <div className="truncate text-footnote font-bold text-accent">{p.note}</div>}
    </div>
  );
}

/** Points (22px condensed numeral) over the projection (a 14px grey readout figure). `dim`: no points yet. */
export function PointsStack({ points, projected, align, dim, className }: { points: React.ReactNode; projected: React.ReactNode; align: "left" | "right"; dim?: boolean; className?: string }) {
  return (
    <div className={cx("flex flex-col pt-1.5", align === "right" ? "items-end text-right" : "items-start text-left", className)}>
      <span className={cx("numeral whitespace-nowrap font-score text-score-row", dim ? "text-muted" : "text-ink")}>{points}</span>
      <span className="t-figure text-figure-sm text-muted" title="Projected">
        {projected}
      </span>
    </div>
  );
}

// ───────────────────────────── Roster pattern ─────────────────────────────

/** ESPN's NFL logo for a team abbreviation (same mapping as NflLogo in ./core), sized for `drawn` CSS px. */
function nflLogoSrc(abbr: string | null | undefined, drawn: number): string | null {
  if (!abbr) return null;
  return nflLogoUrl(abbr, drawn);
}

/** ESPN's transparent "full" headshot (a cut-out) for a player with an ESPN id, sized for the photo block `size`. */
function cutoutSrc(espnId: string | null | undefined, size: number): string | null {
  return espnId ? nflCutoutUrl(espnId, size * 4) : null;
}

/**
 * A player's photo with their NFL team. `variant="round"` (default, `size` = the disc): a round headshot with a small
 * NFL logo badge at its lower left. `variant="cutout"` (roster rows): the v4 photo block, `size` 48 → 56 × 46 — a
 * cut-out photo (when the player has an ESPN id) with the NFL logo behind it, else the round photo with the badge.
 */
export function HeadshotBadge({
  player,
  nflTeam,
  size = 48,
  className,
  variant = "round",
}: {
  player: { id: string; fullName: string; position?: string | null; espnId?: string | null };
  nflTeam: string | null;
  size?: number;
  className?: string;
  variant?: "round" | "cutout";
}) {
  if (variant === "cutout") {
    const def = player.position === "DEF";
    return (
      <CutoutHeadshot
        key={player.id}
        cutoutSrc={def ? null : cutoutSrc(player.espnId, size)}
        photoSrc={headshotUrl(player, Math.round((size * 40) / 48))}
        logoSrc={def ? null : nflLogoSrc(nflTeam, Math.round((size * 24) / 48))}
        name={player.fullName}
        size={size}
        def={def}
        className={className}
      />
    );
  }
  const badge = Math.max(12, Math.round(size / 3));
  return (
    <span className={cx("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <PlayerHeadshot player={player} size={size} />
      {nflTeam && player.position !== "DEF" && (
        <span
          className="absolute -bottom-0.5 -left-1 grid place-items-center rounded-full bg-surface shadow-[0_0_0_1px_rgb(var(--c-line))]"
          style={{ width: badge, height: badge }}
        >
          <NflLogo abbr={nflTeam} size={Math.round(badge * 0.75)} />
        </span>
      )}
    </span>
  );
}

// a stat column's width (a caption over it matches): 48, 56 from sm, 44 under 375px, 40 under 340px
const STAT_W = "w-12 max-[374px]:w-11 max-[339px]:w-10 sm:w-14";
// `statsAfterName` at md: the name column holds 240px (giving way to 200 at the least when a row runs out of room) and
// the stat columns follow it, so a mid-width row has no empty middle (an md row has no trailing controls: its end stays
// free). From lg, where a row ends in its controls (the Roster's ⋯ menu, and the Move-to select from xl), the name takes
// the free width again (220px at the least) and the stats sit against the controls (or the row's end): columns that
// followed the name left a ~250px hole before the ⋯ menu on a 1024 row and ~300px before the controls on a 1280 one.
const NAME_AFTER = "md:min-w-[200px] md:flex-[0_1_240px] lg:min-w-[220px] lg:flex-1";
// the stat block of a `statsAfterName` row (and its caption row): pushes the trailing controls to the end at md
const STATS_AFTER = "md:mr-auto lg:mr-0";
/**
 * The name-column and stat-block classes of a `statsAfterName` row, for a hand-built row that must line up with
 * RosterRow and RosterCaptionRow (the Roster's empty-spot rows).
 */
export const STATS_AFTER_NAME = { name: NAME_AFTER, stats: STATS_AFTER } as const;

/**
 * One right-aligned stat column in a roster row: a caps label (`.t-label`) over the number (a readout figure, 17/20).
 * `caption`: "row" (default) labels every row; "phone" labels the row below md only, where the section shows one
 * `RosterCaptionRow` from md instead; "none" never shows it (the caption row carries it at every width). A hidden
 * label still names the number for screen readers.
 */
export function RosterStat({
  label,
  value,
  tone,
  className,
  title,
  caption = "row",
}: {
  label: string;
  value: React.ReactNode;
  tone?: "good" | "bad" | "muted";
  className?: string;
  title?: string;
  caption?: "row" | "phone" | "none";
}) {
  return (
    <div title={title} className={cx("flex shrink-0 flex-col items-end justify-center pt-px text-right", STAT_W, className)}>
      <span className={cx("whitespace-nowrap t-label text-muted", caption === "phone" ? "md:sr-only" : caption === "none" && "sr-only")}>{label}</span>
      <span className={cx("t-figure text-figure", tone === "good" ? "text-win" : tone === "bad" ? "text-loss" : tone === "muted" ? "text-muted" : "text-ink")}>{value}</span>
    </div>
  );
}

/** One column's caption in a `RosterCaptionRow`: give it the same `className` (width) as the column's `RosterStat`. */
export function RosterCaption({ label, className, title }: { label: string; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("block shrink-0 whitespace-nowrap text-right t-label text-muted", STAT_W, className)}>
      {label}
    </span>
  );
}

/**
 * A section's one caption row (from md; below md each row labels its own columns): spacers in the row's slot, photo
 * and name places, then `children` — the `RosterCaption`s, in the same structure as the rows' `stats` (wrap responsive
 * column sets the same way) — and `trailing`, a spacer as wide as the rows' trailing controls. Pair it with
 * `RosterStat caption="phone"` (or "none") and the rows' `statsAfterName`. Visual only (aria-hidden): every number
 * keeps its own label for screen readers.
 */
export function RosterCaptionRow({
  children,
  trailing,
  statsAfterName,
  photo = true,
  className,
}: {
  children: React.ReactNode;
  trailing?: React.ReactNode;
  /** match rows that pass `statsAfterName` */
  statsAfterName?: boolean;
  /** the rows show a photo block (default) */
  photo?: boolean;
  className?: string;
}) {
  return (
    <div aria-hidden className={cx("hidden items-end gap-2 pb-0.5 pt-2 md:flex", className)}>
      <span className="w-9 shrink-0" />
      {photo && <span className="w-14 shrink-0" />}
      <span className={cx("min-w-0 flex-1", statsAfterName && NAME_AFTER)} />
      <div className={cx("flex shrink-0 items-end gap-1", statsAfterName && STATS_AFTER)}>{children}</div>
      {trailing && <div className="-mr-1 flex shrink-0 items-center">{trailing}</div>}
    </div>
  );
}

/** "Sun 1:00 PM" → "1:00": this week's kickoff without the weekday (an AM kickoff keeps "AM"; "Sun TBD" → "TBD"). */
function compactWhen(when: string): string {
  return when
    .trim()
    .replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s+/i, "")
    .replace(/\s*p\.?m\.?$/i, "");
}

/**
 * Opponent line: "@ DAL Thu 4:30 PM" — the opponent bold, tinted by matchup difficulty (green easy, red hard).
 * `compact` (a tight row at 360, this week's games only): "vs TEN 1:00", the weekday and PM left out.
 */
export function OppLine({
  opp,
  when,
  difficulty,
  compact,
  className,
}: {
  opp: string | null;
  when?: React.ReactNode;
  difficulty?: "easy" | "hard" | null;
  compact?: boolean;
  className?: string;
}) {
  if (!opp || opp === "BYE") return <span className={cx("truncate text-footnote font-bold text-muted", className)}>BYE</span>;
  // "@BUF" / "@ BUF" / "vs KC"
  const m = /^(@|vs\.?)\s*(.+)$/i.exec(opp.trim());
  const [pre, abbr] = m ? [m[1]!, m[2]!] : ["", opp];
  const tint = difficulty === "easy" ? "text-win" : difficulty === "hard" ? "text-loss" : "text-ink";
  const at = compact && typeof when === "string" ? compactWhen(when) : when;
  return (
    <span className={cx("truncate text-footnote text-muted", className)}>
      {pre && <span className={cx("font-bold", tint)}>{pre} </span>}
      <span className={cx("font-bold", tint)}>{abbr}</span>
      {at && <> {at}</>}
    </span>
  );
}

/**
 * A roster row (the Roster pattern, 64px): slot pill · photo block (cut-out + NFL logo) · name (+ news mark) /
 * position badge + NFL team + red injury letter / opponent line · right-aligned stat columns. `slot` is a node so the
 * lineup editor can pass a button; `stats` are `RosterStat`s. Hairlines between rows, none after a list's last row —
 * whether the rows sit in the list directly or each in its own `role="listitem"` / <li> wrapper.
 */
export function RosterRow({
  slot,
  player,
  href,
  opp,
  stats,
  news,
  className,
  dim,
  after,
  nameExtra,
  trailing,
  statsAfterName,
  onOpen,
}: {
  slot: React.ReactNode;
  player: { id: string; name: string; short?: string; position: string; nflTeam: string | null; injury: string | null; espnId?: string | null } | null;
  href?: string;
  /**
   * Client hosts only: a plain tap on the name (or the photo) calls this instead of following `href` (the host opens the
   * player card sheet in place); a modified click (new tab / window) still follows `href`.
   */
  onOpen?: () => void;
  opp?: React.ReactNode;
  stats?: React.ReactNode;
  /** show the news mark (recent news) */
  news?: boolean;
  className?: string;
  /** locked / not editable */
  dim?: boolean;
  /** anything under the row (inline controls) */
  after?: React.ReactNode;
  nameExtra?: React.ReactNode;
  /** row actions after the stats (⋯ menu) */
  trailing?: React.ReactNode;
  /** at md the stat columns follow a 240px name column instead of the row's far end (no empty middle); from lg they
   *  return to the end, against the trailing controls */
  statsAfterName?: boolean;
}) {
  const name = player && (
    <>
      <span className="sm:hidden">{player.short ?? player.name}</span>
      <span className="hidden sm:inline">{player.name}</span>
    </>
  );
  const open = onOpen
    ? (e: React.MouseEvent) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }
    : undefined;
  const photo = player && (
    <HeadshotBadge
      variant="cutout"
      player={{ id: player.id, fullName: player.name, position: player.position, espnId: player.espnId }}
      nflTeam={player.nflTeam}
      size={48}
      className={cx("mt-[3px]", dim && "opacity-60")}
    />
  );
  return (
    <div
      className={cx(
        // a row's hairline goes only after a list's last row: a row that is its wrapper's only child is not "last"
        "border-b border-line [&:last-child:not([role=listitem]>*):not(li>*)]:border-b-0 [[role=listitem]:last-child>&]:border-b-0 [li:last-child>&]:border-b-0",
        className,
      )}
    >
      <div className="flex min-h-16 items-center gap-2 py-1.5">
        <div className="shrink-0">{slot}</div>
        {player ? (
          <>
            {onOpen ? (
              <button type="button" tabIndex={-1} aria-hidden onClick={onOpen} className="shrink-0 rounded-full">
                {photo}
              </button>
            ) : (
              photo
            )}
            <div className={cx("min-w-0 flex-1", statsAfterName && NAME_AFTER)}>
              <div className="flex h-[18px] min-w-0 items-center gap-1">
                {href ? (
                  <Link
                    href={href}
                    // a plain tap opens the player card in place: prefetching every row's page was never used
                    prefetch={false}
                    title={player.name}
                    onClick={open}
                    {...(onOpen ? { "data-player-card": "", "aria-haspopup": "dialog" as const } : {})}
                    className="truncate text-headline text-ink hover:underline"
                  >
                    {name}
                  </Link>
                ) : onOpen ? (
                  <button type="button" data-player-card="" aria-haspopup="dialog" title={player.name} onClick={onOpen} className="min-w-0 truncate text-left text-headline text-ink hover:underline">
                    {name}
                  </button>
                ) : (
                  <span title={player.name} className="truncate text-headline text-ink">
                    {name}
                  </span>
                )}
                {news && <NewsMark size={12} className="text-news" title="Recent news" />}
                {nameExtra}
              </div>
              <div className="flex h-[15px] min-w-0 items-center gap-1 text-footnote text-muted">
                <PosPill pos={player.position} />
                {player.position !== "DEF" && <span className="shrink-0">{player.nflTeam ?? "FA"}</span>}
                <InjuryLetter status={player.injury} />
              </div>
              {opp && <div className="mt-0.5 flex h-4 min-w-0 items-center text-footnote">{opp}</div>}
            </div>
            {stats && <div className={cx("flex shrink-0 items-center gap-1", statsAfterName && STATS_AFTER)}>{stats}</div>}
          </>
        ) : (
          <>
            <span className="relative block h-[46px] w-14 shrink-0" aria-hidden>
              <span className="absolute left-[9px] top-0 h-[46px] w-[46px] rounded-full border-[1.5px] border-dashed border-line" />
            </span>
            <div className="min-w-0 flex-1 text-headline text-muted">Empty</div>
          </>
        )}
        {trailing && <div className="-mr-1 flex shrink-0 items-center">{trailing}</div>}
      </div>
      {after}
    </div>
  );
}
