// Core UI primitives (server-safe), design system v5 Press Box. Client-only widgets live in ./client.tsx.
// Recipes and when to use what: docs/DESIGN.md (§0 rules, §1 tokens, §2 type roles and the `.t-*` bundles, §7 kit).
import { Fragment, isValidElement, useId } from "react";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { CutoutHeadshot, HeadshotImg } from "./headshot-img";
import { Icon } from "./icons";
import { InfoButton } from "./info-button";
import { FallbackImg } from "./league-mark";
import { ScrollRow } from "./scroll-row";
import { PublishShellContext } from "./shell-context";
import { SectionBar, summaryValueIsWide, TeamName, YouTag } from "./viz";
import { nflCutoutUrl, nflLogoUrl } from "@/lib/nfl/images";
import { segmentedFits } from "@/lib/ui/segmented";
import { teamMonogramFill } from "@/lib/ui/team-color";
import { cnV4 } from "@/lib/ui/tw-merge";

// v3/v4 presentation primitives (SummaryStrip, Stat, StatGrid, StatRow, KeyChips, CompareBar, Ring, RankBar, Sparkline,
// SectionHeader, SectionBar, YouTag, Collapsible, MatchupRow, SeeAll, …) and the ⓘ button
export * from "./viz";
export { InfoButton } from "./info-button";

// The kit merges classes with the v4-aware tailwind-merge (@/lib/ui/tw-merge), the same one behind the app-wide `cn`:
// type roles (`text-callout`, `text-footnote`, …), named radii and shadows resolve by group, never as colours.
const cn = cnV4;

// a 44px hit area around a smaller control (needs `relative` on the control)
const HIT_44 = "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";

// ───────── Buttons ─────────
type BtnVariant = "primary" | "secondary" | "tinted" | "ghost" | "plain" | "danger" | "success" | "gold";
type BtnSize = "xs" | "sm" | "md" | "lg";

// v4 capsules: no shadow, no scale on press; the pressed state is a darker fill. Disabled = dimmed to .38.
const btnBase =
  "relative inline-flex select-none items-center justify-center whitespace-nowrap rounded-full transition-[background-color,color,opacity] duration-press ease-out active:duration-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-dim aria-disabled:opacity-dim [&>svg]:shrink-0";
const PILL_RING = "shadow-[inset_0_0_0_1px_rgb(var(--c-line))]";
const btnVariants: Record<BtnVariant, string> = {
  // the one interactive blue, white label
  primary: "bg-brand-600 text-white active:bg-brand-700 [@media(hover:hover)]:hover:bg-brand-700",
  // a light pill with a hairline ring, ink label
  secondary: `bg-pill text-ink ${PILL_RING} active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken`,
  // the secondary pill with a blue label ("Optimize")
  tinted: `bg-pill text-accent ${PILL_RING} active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken`,
  ghost: "text-ink active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken",
  // a text button in the blue
  plain: "text-accent active:opacity-50 [@media(hover:hover)]:hover:bg-sunken",
  // destructive: the secondary pill with a red label
  danger: `bg-pill text-loss ${PILL_RING} active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken`,
  // retired in v4 (one blue for anything you can tap): render as the primary button
  success: "bg-brand-600 text-white active:bg-brand-700 [@media(hover:hover)]:hover:bg-brand-700",
  gold: "bg-brand-600 text-white active:bg-brand-700 [@media(hover:hover)]:hover:bg-brand-700",
};
// Buttons stay Figtree (what you read and tap). lg 48 (16/22 700 on the filled button) · md 44, 40 from sm (16/22
// 500) · sm 32 (14/20 500, 44 hit area) · xs 28 (12/16 500)
const btnSizes: Record<BtnSize, string> = {
  xs: "h-7 min-w-7 gap-1 px-2.5 text-footnote font-medium after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']",
  sm: "h-8 gap-1.5 px-3 text-callout after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']",
  md: "h-11 gap-2 px-4 text-button sm:h-10",
  lg: "h-12 gap-2 px-5 text-button",
};

/** The single source of button styles (SubmitButton / ActionButton in ./client use it too). */
export function buttonClass(variant: BtnVariant = "primary", size: BtnSize = "md", className?: string) {
  const filled = variant === "primary" || variant === "success" || variant === "gold";
  return cn(btnBase, btnVariants[variant], btnSizes[size], filled && size === "lg" && "font-bold", className);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: { href: string; variant?: BtnVariant; size?: BtnSize; className?: string; children: React.ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

type IconBtnVariant = "ghost" | "secondary" | "tinted" | "onDark";
const iconBtnVariants: Record<IconBtnVariant, string> = {
  ghost: "text-muted active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken [@media(hover:hover)]:hover:text-ink",
  secondary: `bg-pill text-ink ${PILL_RING} active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken`,
  tinted: `bg-pill text-accent ${PILL_RING} active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken`,
  // legacy (v4 has no dark surfaces): same as ghost
  onDark: "text-muted active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken [@media(hover:hover)]:hover:text-ink",
};

/** Icon-only button / link: always labelled (aria-label + tooltip). md 40, sm 32; both have a 44px hit area. */
export function IconButton({
  label,
  children,
  variant = "ghost",
  size = "md",
  href,
  className,
  ...rest
}: {
  label: string;
  children: React.ReactNode;
  variant?: IconBtnVariant;
  size?: "sm" | "md";
  href?: string;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className">) {
  const cls = cn(
    "relative inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,opacity] duration-press ease-out after:absolute after:content-[''] active:duration-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-dim aria-disabled:opacity-dim",
    size === "md" ? "h-10 w-10 after:-inset-0.5" : "h-8 w-8 after:-inset-1.5",
    iconBtnVariants[variant],
    className,
  );
  if (href)
    return (
      <Link href={href} aria-label={label} title={label} className={cls}>
        {children}
      </Link>
    );
  return (
    <button type="button" aria-label={label} title={label} className={cls} {...rest}>
      {children}
    </button>
  );
}

/**
 * The "See All" link at the right of a section title or panel header: our blue, 14/20, no chevron, a 44px hit area
 * (the header line stays 24 tall). Children name the destination ("Box Score", "Standings"); none (or "All") reads
 * "See All".
 */
export function MoreLink({ href, children, className }: { href: string; children?: React.ReactNode; className?: string }) {
  const label = children == null || children === "" || children === "All" ? "See All" : children;
  return (
    <Link
      href={href}
      className={cn(
        "relative inline-flex min-h-6 shrink-0 items-center whitespace-nowrap text-callout text-accent transition-opacity duration-press after:absolute after:-inset-x-3 after:-inset-y-2.5 after:content-[''] active:opacity-50 active:duration-0 [@media(hover:hover)]:hover:underline [@media(hover:hover)]:hover:underline-offset-2",
        className,
      )}
    >
      {label}
    </Link>
  );
}

// ───────── Panels ─────────
/**
 * A titled block. `variant="card"` (default): the title sits OUTSIDE, as a voice heading (20/24 caps, `.t-head`;
 * + one grey subline, an ⓘ `info` and header `actions`, usually `<MoreLink>`), over a bordered card (1px ring, radius
 * 16, no shadow) whose body pads 16 (`noPad` for lists / tables that run to its edges). `variant="bar"`: a ruled
 * `SectionBar` (title, `actions` as its value, ⓘ) over a flat list on the page (no card). `id` is the anchor in both.
 */
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  noPad,
  id,
  info,
  infoTitle,
  variant = "card",
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  noPad?: boolean;
  id?: string;
  /** "how this works" content, opened from an ⓘ button next to the title (keeps explanations out of the flow) */
  info?: React.ReactNode;
  infoTitle?: string;
  variant?: "card" | "bar";
}) {
  if (variant === "bar" && title != null && title !== false && title !== "") {
    return (
      <SectionBar title={title} value={actions} info={info} infoTitle={infoTitle} id={id} className={className}>
        {subtitle && <Note>{subtitle}</Note>}
        <div className={cn("min-w-0", bodyClassName)}>{children}</div>
      </SectionBar>
    );
  }
  const header = title || actions || subtitle;
  const keepsOverflow = /(^|\s)overflow-visible(\s|$)/.test(className ?? "");
  const body = <div className={cn(!noPad && "p-4", noPad && "[&>:first-child]:border-t-0", bodyClassName)}>{children}</div>;
  if (!header)
    return (
      <section id={id} className={cn("card overflow-hidden", className)}>
        {body}
      </section>
    );
  return (
    // block flow (not flex): the header's 10px gap and an open ⓘ tip's 8px margin collapse, as on the prototype
    <section id={id} className={cn("min-w-0", className)}>
      {/* wraps (actions drop below the title) instead of squeezing a long title down to "…" on phones */}
      <header data-info-anchor="" className="mb-2.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          {title && (
            <div className="flex min-h-6 min-w-0 items-center gap-1">
              <h2 className="min-w-0 break-words t-head text-ink">{title}</h2>
              {info && <InfoButton title={infoTitle ?? (plainText(title) || "this section")}>{info}</InfoButton>}
            </div>
          )}
          {subtitle && <p className="text-callout text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="ml-auto flex min-h-6 max-w-full shrink-0 flex-wrap items-center gap-2 text-callout text-muted">{actions}</div>}
      </header>
      <div className={cn("card min-w-0", keepsOverflow ? "overflow-visible" : "overflow-hidden")}>{body}</div>
    </section>
  );
}

/** Plain text of a title made of strings / fragments / simple inline tags; undefined for anything richer. */
function plainText(node: React.ReactNode): string | undefined {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    let out = "";
    for (const n of node) {
      const t = plainText(n as React.ReactNode);
      if (t === undefined) return undefined;
      out += t;
    }
    return out;
  }
  if (isValidElement(node) && (node.type === Fragment || (typeof node.type === "string" && ["span", "b", "strong", "em", "i", "small"].includes(node.type))))
    return plainText((node.props as { children?: React.ReactNode }).children);
  return undefined;
}

/** A kicker longer than this wraps at 360px (13px caps fill a 328px line at about 45 characters). */
const KICKER_MAX = 45;

/**
 * The page's head (Press Box): a 13/16 caps kicker (`.t-kicker`: the season line, a context line) over the page name
 * — 38/40 italic caps, 48/50 from md (`.t-display`, at most two balanced lines) — with `actions` at the right (below on
 * phones). `kicker` falls back to `subtitle`; a sentence-case sub-line under the name shows only when both are given.
 * `info` puts an ⓘ beside a plain-text title (the explanation opens under the head). `nav` is the page's
 * sub-navigation (a TabLinks / SegmentedLinks strip), always directly under the head. It publishes the title (or
 * `shortTitle`) and `context` to the phone top bar, which shows them once the page name scrolls away.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  kicker,
  className,
  shortTitle,
  context,
  info,
  infoTitle,
  nav,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  kicker?: React.ReactNode;
  className?: string;
  /** a shorter title for the top bar ("Playoff Odds" → "Odds"); required when the title is not plain text */
  shortTitle?: React.ReactNode;
  /** what the top bar shows instead of the title once the page scrolls (Matchup: the live score) */
  context?: React.ReactNode;
  /** "how this works" behind an ⓘ beside the title (the title stays plain text, so the top bar can show it) */
  info?: React.ReactNode;
  /** what the ⓘ explains (default: the title) */
  infoTitle?: string;
  /** the page's sub-navigation, rendered directly under the head (16px below the name). A `<TabLinks sticky>` is
   *  rendered as the head's sibling (no wrapper box), so it can stick under the phone top bar. */
  nav?: React.ReactNode;
}) {
  const key = useId();
  const text = plainText(title);
  // a sticky strip needs the page column as its containing block, so it gets no wrapper around it
  const navSticky = nav != null && isValidElement(nav) && Boolean((nav.props as { sticky?: boolean }).sticky);
  const top = kicker ?? subtitle;
  const sub = kicker != null && kicker !== false ? subtitle : null;
  if (process.env.NODE_ENV !== "production") {
    if (!text && shortTitle == null) console.warn("[PageHeader] the title has no plain text and no shortTitle: the phone top bar will show nothing once it scrolls.");
    const k = plainText(top);
    if (k && k.length > KICKER_MAX) console.warn(`[PageHeader] kicker over ${KICKER_MAX} characters wraps at 360px: "${k}"`);
  }
  const head = (
    <div data-info-anchor="" className={cn("flex flex-wrap items-end justify-between gap-x-3 gap-y-3", nav && !navSticky ? null : cn("mb-4", className))}>
      <div className="min-w-0">
        {top != null && top !== false && top !== "" && <div className="t-kicker mb-1">{top}</div>}
        {info ? (
          <div className="flex min-w-0 items-center gap-2">
            <h1 data-large-title={key} className="min-w-0 break-words t-display text-ink">
              {title}
            </h1>
            <InfoButton title={infoTitle ?? (text || "this page")}>{info}</InfoButton>
          </div>
        ) : (
          <h1 data-large-title={key} className="break-words t-display text-ink">
            {title}
          </h1>
        )}
        {sub != null && sub !== false && sub !== "" && <p className="mt-1 max-w-[70ch] text-callout text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
      {/* a rich title (a logo + TeamName) has no plain text: the bar then takes the short title */}
      <PublishShellContext title={text || shortTitle || undefined} shortTitle={shortTitle} context={context} largeTitleKey={key} />
    </div>
  );
  if (!nav) return head;
  if (navSticky)
    return (
      <>
        {head}
        {nav}
      </>
    );
  return (
    <div className={cn("mb-4", className)}>
      {head}
      <div className="mt-4 min-w-0">{nav}</div>
    </div>
  );
}

/**
 * Where a reading-width page sits inside the shell's 1400px column. The owner's call (I-019): "mx-auto" centres it
 * (the look most reading pages had), "" aligns it left with the shell's content edge.
 */
const READING_ALIGN = "mx-auto";

/**
 * The page's frame (I-019): one of two widths instead of one-off containers. `full` (default): the shell's 1400px
 * column, for boards, tables and two-column pages. `reading`: 768px, for a list, a form or an article (settings,
 * notifications, rules, recaps). Wrap the whole page in it, PageHeader included, so the frame never jumps.
 */
export function PageFrame({
  width = "full",
  children,
  className,
}: {
  width?: "full" | "reading";
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("w-full min-w-0", width === "reading" ? cn("max-w-3xl", READING_ALIGN) : "mx-auto max-w-[1400px]", className)}>{children}</div>;
}

/** Small uppercase heading for a group inside a card or above a list (optional right-side slot). */
export function SectionLabel({ children, right, className, as: Tag = "h3" }: { children: React.ReactNode; right?: React.ReactNode; className?: string; as?: "h2" | "h3" | "h4" | "div" }) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <Tag className="eyebrow">{children}</Tag>
      {right}
    </div>
  );
}

// ───────── Badges ─────────
// no "purple": that is the TE position ink, and position colour belongs to the slot pill and position badge only (S7)
type Tone = "neutral" | "brand" | "gold" | "green" | "red" | "amber" | "live" | "win" | "loss" | "warn" | "accent" | "faint";
export type BadgeTone = Tone;
// default Badge: a small grey capsule, the word in the tone's ink (all ≥ 4.5:1 on the grey); `live` is the red fill
const BADGE_TONE: Record<Tone, string> = {
  neutral: "bg-sunken text-muted",
  faint: "bg-sunken text-muted",
  brand: "bg-sunken text-accent",
  accent: "bg-sunken text-accent",
  gold: "bg-sunken text-ink",
  green: "bg-sunken text-win",
  win: "bg-sunken text-win",
  red: "bg-sunken text-loss",
  loss: "bg-sunken text-loss",
  amber: "bg-sunken text-warn",
  warn: "bg-sunken text-warn",
  live: "bg-live-fill text-white",
};
// status pill: the 6px dot's colour (gold stays on trophy glyphs: a "gold" pill draws the neutral dot; pass `icon`
// for a trophy)
const STATUS_DOT: Record<Tone, string> = {
  neutral: "bg-faint",
  faint: "bg-faint",
  brand: "bg-accent",
  accent: "bg-accent",
  gold: "bg-faint",
  green: "bg-win",
  win: "bg-win",
  red: "bg-loss",
  loss: "bg-loss",
  amber: "bg-warn",
  warn: "bg-warn",
  live: "bg-live-dot",
};

/** The status pill's tone for a trade / claim / proposal state ("COMPLETED" → win, "VETOED" → loss, …). */
export function statusTone(status: string | null | undefined): Tone {
  const s = (status ?? "").toUpperCase();
  if (s === "COMPLETED" || s === "PROCESSED" || s === "APPROVED" || s === "WON" || s === "SUCCESS" || s === "EXECUTED") return "win";
  if (s === "REVERSED" || s === "REJECTED" || s === "VETOED" || s === "FAILED" || s === "LOST" || s === "DENIED") return "loss";
  if (s === "PROPOSED" || s === "COUNTERED" || s === "PENDING" || s === "REVIEW" || s === "OPEN") return "warn";
  if (s === "ACCEPTED") return "accent";
  if (s === "LIVE") return "live";
  return "faint";
}

/**
 * Badge. Default: a small grey capsule (10/13) with the word in the tone's ink (`live` = the red fill).
 * `variant="status"`: the status pill — a 20px grey capsule, a 6px dot in the tone's colour and the word as a
 * stand-alone caps label in the voice (COMPLETED · PROPOSED · VETOED …; `statusTone()` maps a state to its tone).
 * `live` pulses. Upright and untransformed inside a leaning title.
 */
export function Badge({
  tone = "neutral",
  variant = "default",
  className,
  children,
  title,
  icon,
}: {
  tone?: Tone;
  variant?: "default" | "status";
  className?: string;
  children: React.ReactNode;
  title?: string;
  /** status pill: a glyph drawn in place of the dot (a gold trophy for "Champion": gold stays on trophy glyphs) */
  icon?: React.ReactNode;
}) {
  if (variant === "status")
    return (
      <span title={title} className={cn("inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-sunken px-2 font-voice text-label uppercase not-italic tracking-label text-muted", className)}>
        {icon ?? (tone === "live" ? <LiveDot /> : <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[tone])} />)}
        {children}
      </span>
    );
  return (
    <span title={title} className={cn("inline-flex h-4 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-badge not-italic", BADGE_TONE[tone], className)}>
      {children}
    </span>
  );
}

// Positions are identity data: the solid position fills (white letters ≥ 4.9:1 in both themes). FLEX / SF / IDP and
// any other code use the FLEX fill; bench / IR / taxi are a hairline capsule with a grey code.
const POS_FILL: Record<string, string> = {
  QB: "bg-posfill-qb",
  RB: "bg-posfill-rb",
  WR: "bg-posfill-wr",
  TE: "bg-posfill-te",
  K: "bg-posfill-k",
  DEF: "bg-posfill-def",
  DST: "bg-posfill-def",
};
const POS_NEUTRAL = new Set(["BN", "BENCH", "IR", "TAXI", "TX", "?"]);

/** Position badge: a solid capsule in the position fill, white 10/13 letters, at least 26 × 13. */
export function PosBadge({ pos, className }: { pos: string | null | undefined; className?: string }) {
  const p = (pos ?? "?").toUpperCase();
  const neutral = POS_NEUTRAL.has(p);
  return (
    <span
      className={cn(
        "inline-grid h-[13px] min-w-[26px] shrink-0 place-items-center rounded-full px-[7px] text-badge tracking-normal",
        neutral ? "text-muted shadow-[inset_0_0_0_1px_rgb(var(--c-line))]" : cn("text-white", POS_FILL[p] ?? "bg-posfill-flex"),
        className,
      )}
    >
      {p === "SFLEX" || p === "SUPERFLEX" ? "SF" : p === "DST" ? "DEF" : p}
    </span>
  );
}

/** Injury designation: a red letter (Q / D / O / IR / PUP / SUS) after the NFL team, not a filled tag. */
export function InjuryTag({ status, className }: { status: string | null | undefined; className?: string }) {
  if (!status) return null;
  const s = status.toLowerCase();
  let label = status;
  let tone = "text-loss";
  if (s.startsWith("q")) label = "Q";
  else if (s.startsWith("d")) label = "D";
  else if (s === "out" || s === "o") label = "O";
  else if (s.includes("ir") || s.includes("reserve")) label = "IR";
  else if (s.includes("pup")) label = "PUP";
  else if (s.includes("sus")) label = "SUS";
  else if (s === "na" || s === "cov") {
    label = status.toUpperCase();
    tone = "text-muted";
  }
  return (
    <span title={status} className={cn("inline-flex shrink-0 items-center text-footnote font-bold leading-none", tone, className)}>
      {label}
    </span>
  );
}

/** Pulsing 6px live dot. Its background colour pings outward; pass `className="bg-white"` on red fills. */
export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("live-dot h-1.5 w-1.5 bg-live-dot", className)} />;
}

/** The game-state pill used by every matchup view: LIVE (pulsing red dot, red word), FINAL, UPCOMING. */
export function GameStatus({ status, label, className }: { status: string; label?: React.ReactNode; className?: string }) {
  if (status === "LIVE")
    return (
      <Badge variant="status" tone="live" className={cn("text-live", className)}>
        {label ?? "Live"}
      </Badge>
    );
  if (status === "FINAL")
    return (
      <Badge variant="status" tone="neutral" className={className}>
        {label ?? "Final"}
      </Badge>
    );
  return (
    <Badge variant="status" tone="neutral" className={className}>
      {label ?? "Upcoming"}
    </Badge>
  );
}

// ───────── Chips & segmented controls ─────────
/**
 * The chip: a 32px grey block, radius 6, a caps label in the voice (15/20 600; sm: 28px, 13/16); the selected chip is
 * the blue fill. A 44px hit area. `name`: a chip that carries a person, a team or a search term keeps Figtree as
 * written (14/20 500). Use on client <button>s; `<Chip>` renders links / static chips. Jump-link rows (section
 * anchors) are chips too; tabs and switches are not (TabLinks / SegmentedLinks / SegmentedControl).
 */
export function chipClass(active = false, size: "sm" | "md" = "md", className?: string, opts?: { name?: boolean }) {
  return cn(
    "relative inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-chip transition-[background-color,color] duration-press ease-out active:duration-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
    opts?.name
      ? cn("font-sans font-medium normal-case tracking-normal", size === "md" ? "min-h-8 px-2.5 text-callout" : "min-h-7 min-w-7 px-2 text-footnote")
      : cn("font-voice uppercase", size === "md" ? "min-h-8 px-2.5 text-chip" : "min-h-7 min-w-7 px-2 text-chip-sm"),
    size === "md" ? HIT_44 : "after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']",
    active ? "bg-brand-600 text-white active:bg-brand-700" : "bg-sunken text-ink active:bg-pressed-fill [@media(hover:hover)]:hover:bg-track",
    className,
  );
}

export function Chip({
  href,
  active = false,
  count,
  icon,
  children,
  size = "md",
  name,
  className,
  title,
  scroll,
}: {
  href?: string;
  active?: boolean;
  count?: number | string | null;
  icon?: React.ReactNode;
  children: React.ReactNode;
  size?: "sm" | "md";
  /** the chip carries a person, a team or a search term: Figtree as written, not voice caps */
  name?: boolean;
  className?: string;
  title?: string;
  /** passed to next/link (false keeps the scroll position when the chip only changes a filter) */
  scroll?: boolean;
}) {
  const inner = (
    <>
      {icon}
      {children}
      {count != null && count !== "" && (
        <span className={cn("t-figure inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-count", active ? "bg-white/20 text-white" : "bg-track text-muted")}>{count}</span>
      )}
    </>
  );
  if (href)
    return (
      <Link href={href} scroll={scroll} title={title} aria-current={active ? "page" : undefined} data-active={active || undefined} className={chipClass(active, size, className, { name })}>
        {inner}
      </Link>
    );
  return (
    <span title={title} data-active={active || undefined} className={chipClass(active, size, cn("after:hidden", className), { name })}>
      {inner}
    </span>
  );
}

type SegOption = { key: string; label: React.ReactNode; href: string; title?: string };
/** Tabs (`tabs`): the 40px underline strip — sub-pages and views of one page. Switches (`switch`): the 32px capsule —
 *  a value or filter inside a view (a second control under a strip is always a switch). */
export type SegVariant = "tabs" | "switch";

// a sticky strip sits under the phone top bar; globals.css then moves the sticky section bars down by its height
const STRIP_STICKY = "max-md:sticky max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))] max-md:z-sticky max-md:bg-panel";

/** The link tab strip / switch. `fill`: fit its labels, fill the row, or fill the row on phones only. */
function SegmentedNav({
  options,
  active,
  fill,
  variant = "tabs",
  className,
  ariaLabel,
  scroll,
}: {
  options: SegOption[];
  active: string;
  fill: "fit" | "full" | "phone";
  variant?: SegVariant;
  className?: string;
  ariaLabel?: string;
  scroll?: boolean;
}) {
  const sw = variant === "switch";
  return (
    <div className={cn("flex min-w-0", fill === "full" ? "w-full" : fill === "phone" ? "w-full sm:w-fit sm:max-w-full" : "w-fit max-w-full", className)}>
      {/* the scroller pads 6px above and below so each item keeps its 44px hit area unclipped */}
      <ScrollRow as="nav" snap={false} aria-label={ariaLabel} className="-my-1.5 min-w-0 flex-1 py-1.5">
        <div className={cn("segmented", sw && "segmented-switch", fill === "full" && "flex w-max min-w-full", fill === "phone" && "flex w-max min-w-full sm:inline-flex sm:min-w-0")}>
          {options.map((o) => (
            <Link
              key={o.key}
              href={o.href}
              scroll={scroll}
              title={o.title}
              aria-current={o.key === active ? "page" : undefined}
              className={cn(
                "segmented-item relative after:absolute after:inset-x-0 after:content-['']",
                // a 28px switch item grows 8px each way to 44; a 40px tab 2px each way
                sw ? "after:-inset-y-2" : "after:-inset-y-0.5",
                fill === "full" && "flex-1",
                fill === "phone" && "flex-1 sm:flex-none",
              )}
            >
              {o.label}
            </Link>
          ))}
        </div>
      </ScrollRow>
    </div>
  );
}

/**
 * Tabs or a switch driven by links (URL state, server friendly). `variant="tabs"` (default): the 40px underline strip
 * (caps 14/16, the selected tab ink over a 3px accent underline); `variant="switch"`: the 32px capsule (a grey track,
 * the selected option a white thumb, caps 13/16). Each option has a 44px hit area. `full` stretches it to the
 * container width. Scrolls sideways (with a 24px edge fade) if it ever runs out of room.
 */
export function SegmentedLinks({
  options,
  active,
  full,
  variant = "tabs",
  className,
  ariaLabel,
  scroll,
}: {
  options: SegOption[];
  active: string;
  full?: boolean;
  variant?: SegVariant;
  className?: string;
  ariaLabel?: string;
  scroll?: boolean;
}) {
  return <SegmentedNav options={options} active={active} fill={full ? "full" : "fit"} variant={variant} className={className} ariaLabel={ariaLabel} scroll={scroll} />;
}

/**
 * Link-based section tabs (server friendly). Pass `active` as the current key. `variant="tabs"` (default): the
 * underline strip — up to 4 tabs whose labels fit a 360px phone (`segmentedFits`, @/lib/ui/segmented) share the
 * phone's width; more, or longer labels, keep their own widths and scroll sideways (24px edge fade, the active tab
 * scrolled into view). `variant="switch"`: the capsule while the labels fit a phone, else a row of chips. Every tab
 * passed is shown. ("underline" / "segmented" are the older names of tabs / switch.) `sticky`: the strip sticks under
 * the phone top bar (sticky section bars then stick below it). Put it in PageHeader's `nav`, or directly under it.
 */
export function TabLinks({
  tabs,
  active,
  className,
  variant = "tabs",
  sticky,
  ariaLabel,
}: {
  tabs: { key: string; label: React.ReactNode; href: string }[];
  active: string;
  className?: string;
  variant?: SegVariant | "underline" | "segmented";
  sticky?: boolean;
  ariaLabel?: string;
}) {
  const v: SegVariant = variant === "switch" || variant === "segmented" ? "switch" : "tabs";
  const fits = segmentedFits(tabs.map((t) => t.label), v);
  const wrap = cn("mb-4", sticky && STRIP_STICKY, className);
  if (v === "tabs" || fits)
    return (
      <div data-sticky-subnav={sticky ? "" : undefined} className={cn("min-w-0", wrap)}>
        <SegmentedNav options={tabs} active={active} fill={fits ? "phone" : "fit"} variant={v} ariaLabel={ariaLabel} />
      </div>
    );
  return (
    <div data-sticky-subnav={sticky ? "" : undefined} className={cn("min-w-0", wrap)}>
      <ScrollRow as="nav" aria-label={ariaLabel} className="-my-1.5 gap-2 py-1.5">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined} className={chipClass(t.key === active)}>
            {t.label}
          </Link>
        ))}
      </ScrollRow>
    </div>
  );
}

// ───────── Numbers & live data ─────────
// Scores are Saira Extra Condensed 800 (narrow, so a 22px score sits where a 15px one did): sm = row points 22/24,
// md = 29/32, lg = the matchup header's 40/42 (48/50 from md)
const SCORE_SIZES = {
  sm: "font-score text-score-row",
  md: "font-score text-score",
  lg: "font-score text-score-lg md:text-score-xl",
} as const;

/** Big tabular score / stat figure (the signature numeral). `dim` for the trailing side. */
export function ScoreNumber({
  value,
  decimals = 2,
  size = "md",
  dim,
  className,
  placeholder = "—",
}: {
  value: number | null | undefined;
  decimals?: number;
  size?: keyof typeof SCORE_SIZES;
  dim?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const text = value == null || Number.isNaN(value) ? placeholder : value.toFixed(decimals);
  return <span className={cn("numeral", SCORE_SIZES[size], dim ? "text-muted" : "text-ink", className)}>{text}</span>;
}

/**
 * Win-probability bar, split at the centre: two 4px tracks 8px apart, each side's share growing outward from the
 * middle. The leader's share is green (`win-bar`), the other grey (`win-trail`); an even game is grey on both sides.
 * `leftColor` / `rightColor` / `glow` are accepted for older call sites and ignored.
 */
export function WinProbBar({
  left,
  leftColor: _leftColor,
  rightColor: _rightColor,
  size = "sm",
  glow: _glow,
  label,
  className,
}: {
  left: number;
  leftColor?: string;
  rightColor?: string;
  size?: "xs" | "sm" | "md";
  glow?: boolean;
  label?: string;
  className?: string;
}) {
  const p = Number.isFinite(left) ? Math.max(0, Math.min(1, left)) : 0.5;
  const pct = Math.round(p * 1000) / 10;
  const h = size === "xs" ? "h-[3px]" : size === "md" ? "h-1.5" : "h-1";
  const fill = "absolute inset-y-0 rounded-2xs transition-[width] duration-base ease-standard";
  return (
    <div
      className={cn("grid w-full grid-cols-2 gap-2", h, className)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label ?? "Win probability"}
    >
      <span className="relative overflow-hidden rounded-2xs bg-meter">
        <span className={cn(fill, "right-0", p > 0.5 ? "bg-win-bar" : "bg-win-trail")} style={{ width: `${pct}%` }} />
      </span>
      <span className="relative overflow-hidden rounded-2xs bg-meter">
        <span className={cn(fill, "left-0", p < 0.5 ? "bg-win-bar" : "bg-win-trail")} style={{ width: `${Math.round((100 - pct) * 10) / 10}%` }} />
      </span>
    </div>
  );
}

// ───────── Layout helpers ─────────
/**
 * Save / bid / propose bar. Phones: a floating raised card 8px above the bottom tab bar (safe-area aware) that renders
 * its own spacer so the end of the page stays reachable. md+: sticky to the bottom of its container
 * (`desktop="static"` keeps it in flow, `"hidden"` hides it).
 */
export function StickyActionBar({
  children,
  className,
  innerClassName,
  desktop = "sticky",
  label = "Actions",
}: {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  desktop?: "sticky" | "static" | "hidden";
  label?: string;
}) {
  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <div
        role="region"
        aria-label={label}
        className={cn(
          "fixed inset-x-0 bottom-[calc(var(--tabbar-h)+0.5rem)] z-40 animate-rise pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]",
          desktop === "sticky" ? "md:sticky md:bottom-4 md:mt-4 md:px-0" : desktop === "static" ? "md:static md:mt-4 md:animate-none md:px-0" : "md:hidden",
          className,
        )}
      >
        <div className={cn("mx-auto flex max-w-[1400px] flex-wrap items-center justify-end gap-2 rounded-card bg-raised px-4 py-3 shadow-raised", innerClassName)}>{children}</div>
      </div>
    </>
  );
}

/** Loading placeholder block (the fill grey, a slow pulse). `circle` for avatars / logos. */
export function Skeleton({ className, circle }: { className?: string; circle?: boolean }) {
  return <span aria-hidden className={cn("skeleton block", circle && "rounded-full", className)} />;
}

// gold stays on trophy glyphs: a "gold" meter draws the brand bar
const METER_TONES = {
  brand: "bg-accent",
  good: "bg-win-bar",
  warn: "bg-warn",
  bad: "bg-loss",
  gold: "bg-accent",
  neutral: "bg-win-trail",
} as const;

/**
 * Share of a whole (cap used, waiver budget spent, roster spots): a 4px track (6 at `md`). Over 100% fills
 * completely. With `caption` / `valueText` it renders a labelled row: caption left, value right, bar under.
 */
export function Meter({
  value,
  max,
  tone = "brand",
  size = "sm",
  label,
  caption,
  valueText,
  className,
}: {
  value: number;
  max: number;
  tone?: keyof typeof METER_TONES;
  size?: "sm" | "md";
  /** accessible name of the bar */
  label?: string;
  /** visible label above the bar (left) */
  caption?: React.ReactNode;
  /** visible value above the bar (right) */
  valueText?: React.ReactNode;
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const bar = (
    <div
      role="meter"
      aria-label={label ?? (typeof caption === "string" ? caption : undefined)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      className={cn("w-full overflow-hidden rounded-2xs bg-meter", size === "md" ? "h-1.5" : "h-1", !(caption || valueText) && className)}
    >
      <span className={cn("block h-full rounded-2xs transition-[width] duration-700 ease-out-expo", METER_TONES[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
  if (!(caption || valueText)) return bar;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="truncate text-footnote text-muted">{caption}</span>
        <span className="numeral shrink-0 text-footnote font-bold text-ink">{valueText}</span>
      </div>
      {bar}
    </div>
  );
}

/** The drag handle at the top of a phone bottom sheet (hidden from sm, where sheets become dialogs). */
export function SheetGrabber({ className }: { className?: string }) {
  return <span aria-hidden className={cn("absolute left-1/2 top-1.5 h-[5px] w-9 -translate-x-1/2 rounded-full bg-meter sm:hidden", className)} />;
}

/** Row classes for <Dropdown> menus (links and buttons): 44px rows, 14/20, a grey press. */
export const menuItemClass =
  "flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left text-callout text-ink transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken [&>svg]:shrink-0 [&>svg]:text-muted";
/** A non-interactive caption row at the top of a <Dropdown> menu. */
export const menuLabelClass = "mx-1.5 mb-1 border-b border-line px-3 pb-2 pt-1.5 text-footnote text-muted";

// ───────── Lists ─────────
/**
 * A list of `<ListRow>`s with an optional section title (a voice heading, 20/24 caps `.t-head`; `right` slot) and a
 * footnote. Phones: flat rows on the page, hairlines from margin to margin, no card. From sm: a bordered card with the
 * hairlines inset 16.
 */
export function ListGroup({
  title,
  right,
  footer,
  children,
  className,
  listClassName,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  listClassName?: string;
}) {
  return (
    <section className={className}>
      {title && (
        <div data-info-anchor="" className="mb-2.5 flex min-h-6 items-center justify-between gap-3">
          <h2 className="min-w-0 truncate t-head text-ink">{title}</h2>
          {right && <div className="flex shrink-0 items-center gap-2 text-callout text-muted">{right}</div>}
        </div>
      )}
      <ul
        className={cn(
          "[&>li+li]:relative [&>li+li]:before:pointer-events-none [&>li+li]:before:absolute [&>li+li]:before:inset-x-0 [&>li+li]:before:top-0 [&>li+li]:before:z-[1] [&>li+li]:before:border-t [&>li+li]:before:border-line [&>li+li]:before:content-['']",
          "max-sm:[&>li>*]:px-0 sm:overflow-hidden sm:rounded-card sm:bg-panel sm:shadow-card sm:[&>li+li]:before:inset-x-4",
          listClassName,
        )}
      >
        {children}
      </ul>
      {footer && <p className="py-2 text-footnote text-muted">{footer}</p>}
    </section>
  );
}

/**
 * The list row: leading logo / headshot · title (+ ONE grey subline) · a right-aligned primary number (`value`, + a
 * small grey `valueSub`) or any `trailing` node. 48px tall with one line, 64 with a subline; titles truncate with a
 * tooltip. A grey press when it is a link. `mine` adds the YOU tag after the title.
 */
export function ListRow({
  href,
  leading,
  title,
  subtitle,
  trailing,
  value,
  valueSub,
  valueTone,
  chevron,
  mine,
  className,
  titleText,
  as: Tag = "li",
}: {
  href?: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  /** the row's primary number, right-aligned (14/18 bold tabular) */
  value?: React.ReactNode;
  valueSub?: React.ReactNode;
  valueTone?: "good" | "bad" | "muted";
  chevron?: boolean;
  /** my team / my player: the YOU tag after the title */
  mine?: boolean;
  className?: string;
  /** tooltip for a truncated non-string title */
  titleText?: string;
  as?: "li" | "div";
}) {
  const two = subtitle != null && subtitle !== false && subtitle !== "";
  const inner = (
    <>
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center">
          <span className={cn("min-w-0 truncate text-ink", two ? "text-subhead font-bold" : "text-callout")} title={titleText ?? (typeof title === "string" ? title : undefined)}>
            {title}
          </span>
          {mine && <YouTag />}
        </span>
        {two && <span className="mt-0.5 block truncate text-footnote text-muted">{subtitle}</span>}
      </span>
      {value != null && (
        <span className="shrink-0 text-right">
          <span className={cn("numeral block text-headline", valueTone === "good" ? "text-win" : valueTone === "bad" ? "text-loss" : valueTone === "muted" ? "text-muted" : "text-ink")}>{value}</span>
          {valueSub != null && <span className="block text-footnote text-muted">{valueSub}</span>}
        </span>
      )}
      {trailing != null && <span className="shrink-0 text-right">{trailing}</span>}
      {chevron && <Icon name="chevronRight" size={13} className="-mr-0.5 text-faint" />}
    </>
  );
  const cls = cn(
    "flex items-center gap-3 px-4 py-2",
    two ? "min-h-16" : "min-h-12",
    href && "transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
    className,
  );
  return (
    <Tag>
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </Tag>
  );
}

// ───────── Button cards ─────────
/**
 * A white raised button card (radius 12, `shadow-bcard`): one per place to go or thing to do (menus, pickers, the
 * League hub's rows). One line: 48px, the title in the button role (16/22) with an optional grey `detail` at the
 * right. With a `subtitle`: 64px, a bold 14/18 title over a grey 12/16 line. `checked` shows the blue check (a picker's
 * current choice); a link without `checked` shows a chevron. `danger`: a red title. `onClick` only from client code.
 */
export function ButtonCard({
  href,
  onClick,
  title,
  detail,
  subtitle,
  icon,
  danger,
  checked,
  className,
  type = "button",
  disabled,
  scroll,
}: {
  href?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  title: React.ReactNode;
  /** a short value at the right ("$4", "3 of 4") */
  detail?: React.ReactNode;
  /** a grey second line (makes the card 64 tall) */
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  danger?: boolean;
  /** true: the blue check (selected); false: an unselected choice in a picker */
  checked?: boolean;
  className?: string;
  /** a form's submit card */
  type?: "button" | "submit";
  disabled?: boolean;
  /** passed to next/link */
  scroll?: boolean;
}) {
  const two = subtitle != null && subtitle !== false && subtitle !== "";
  const titleCls = cn("min-w-0 truncate", danger ? "text-loss" : "text-ink");
  const inner = (
    <>
      {icon && <span className="flex shrink-0 items-center text-muted [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
      {two ? (
        <span className="min-w-0 flex-1">
          <span className={cn(titleCls, "block text-subhead font-bold")}>{title}</span>
          <span className="mt-0.5 block truncate text-footnote text-muted">{subtitle}</span>
        </span>
      ) : (
        <span className={cn(titleCls, "flex-1 text-button")}>{title}</span>
      )}
      {detail != null && detail !== false && <span className="numeral min-w-0 max-w-[50%] shrink truncate text-callout text-muted">{detail}</span>}
      {checked === true && <Icon name="check" size={17} className="text-accent" />}
      {checked === undefined && href && <Icon name="chevronRight" size={13} className="text-faint" />}
    </>
  );
  const cls = cn(
    "relative flex w-full items-center gap-2 rounded-bcard bg-raised px-4 py-2 text-left shadow-bcard transition-colors duration-press focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
    two ? "min-h-16 gap-3" : "min-h-12",
    (href || onClick || type === "submit") && "active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
    disabled && "pointer-events-none opacity-dim",
    className,
  );
  if (href)
    return (
      <Link href={href} scroll={scroll} aria-current={checked ? "page" : undefined} aria-disabled={disabled || undefined} className={cls}>
        {inner}
      </Link>
    );
  if (onClick || type === "submit")
    return (
      <button type={type} onClick={onClick} disabled={disabled} aria-pressed={checked === undefined ? undefined : checked} className={cls}>
        {inner}
      </button>
    );
  return <div className={cls}>{inner}</div>;
}

/** Button cards stacked 8px apart. `label` names the group for screen readers. */
export function ButtonStack({ children, className, label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <div role={label ? "group" : undefined} aria-label={label} className={cn("grid grid-cols-1 gap-2", className)}>
      {children}
    </div>
  );
}

// ───────── Quiet blocks ─────────
/** A grey message box (radius 28, the fill grey, 16 padding): a news blurb, a reversed trade's reason. The title is a
 *  compact caps head in the voice (14/16, `.t-sbar-sm`). */
export function GreyBox({ children, title, icon, className }: { children: React.ReactNode; title?: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  const head = title != null || icon != null;
  return (
    <div className={cn("rounded-box bg-sunken p-4 text-body text-article", className)}>
      {head && (
        <div className="flex min-h-6 items-center gap-2 t-sbar-sm text-article">
          {icon && <span className="flex shrink-0 items-center text-muted [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
          {title}
        </div>
      )}
      {head ? <div className="mt-2">{children}</div> : children}
    </div>
  );
}

/** A footnote line under or between blocks (12/16 grey, 8px above and below). */
export function Note({ children, className, as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "p" }) {
  return <Tag className={cn("py-2 text-footnote text-muted [text-wrap:pretty]", className)}>{children}</Tag>;
}

/** An empty list's one row: a 40px grey disc with the list's glyph, a bold title and a grey line (+ an action). */
export function EmptyRow({
  icon,
  title,
  sub,
  children,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const line = sub ?? children;
  return (
    <div className={cn("flex min-h-16 items-center gap-3 py-3", className)}>
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted [&>svg]:h-5 [&>svg]:w-5">
        {icon ?? <Icon name="info" size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-subhead font-bold text-ink">{title}</span>
        {line != null && line !== false && <span className="mt-0.5 block text-footnote text-muted [text-wrap:balance]">{line}</span>}
      </span>
      {action && <span className="shrink-0">{action}</span>}
    </div>
  );
}

/**
 * Nothing to show. Default: centred on the page (no box) — a 32px grey glyph, a 16/22 bold title, a grey 14/20 line.
 * `variant="row"`: the one-row form inside a list (`EmptyRow`).
 */
export function EmptyState({
  title,
  children,
  icon,
  className,
  variant = "block",
}: {
  title: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  variant?: "block" | "row";
}) {
  if (variant === "row")
    return (
      <EmptyRow icon={icon} title={title} className={className}>
        {children}
      </EmptyRow>
    );
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-8 text-center", className)}>
      {icon && (
        <div aria-hidden className="mb-3 flex items-center justify-center text-muted [&>svg]:h-8 [&>svg]:w-8 [&>svg]:[stroke-width:1.5]">
          {icon}
        </div>
      )}
      <div className="text-headline-lg text-ink [text-wrap:balance]">{title}</div>
      {children && <div className="mt-1 max-w-[26em] text-callout text-muted [text-wrap:balance]">{children}</div>}
    </div>
  );
}

/**
 * One number in a grey tile: a caps label (`.t-label`) over a readout figure (`.t-figure`, 28/30) (+ one grey line).
 * `size="md"`: a 16/20 figure, for a word, a date or a long value ("On Demand", "3 of 25"); without `size` a value that
 * is not a short figure takes it, so a word never breaks inside a narrow tile.
 */
export function StatTile({
  label,
  value,
  sub,
  className,
  tone,
  size,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  className?: string;
  tone?: "good" | "bad" | "neutral";
  size?: "lg" | "md";
}) {
  const md = (size ?? (summaryValueIsWide(value, 3) ? "md" : "lg")) === "md";
  return (
    <div className={cn("min-w-0 rounded-tile bg-sunken px-3 py-2.5", className)}>
      <div className="truncate t-label text-muted">{label}</div>
      <div className={cn("t-figure mt-0.5 whitespace-normal break-words text-ink", md ? "text-figure-md" : "text-figure-lg", tone === "good" && "text-win", tone === "bad" && "text-loss")}>{value}</div>
      {sub && <div className="mt-0.5 text-footnote text-muted">{sub}</div>}
    </div>
  );
}

// ───────── Crests (Press Box P7) ─────────
/** Saira Extra Condensed 800 advance widths in em (A–Z then 0–9, measured); any other character counts 0.42. */
const CREST_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const CREST_EM = [
  0.425, 0.409, 0.323, 0.416, 0.342, 0.317, 0.41, 0.435, 0.216, 0.258, 0.414, 0.312, 0.623, 0.439, 0.42, 0.404, 0.42, 0.42, 0.369, 0.351, 0.425, 0.412, 0.662,
  0.427, 0.396, 0.367, 0.398, 0.277, 0.383, 0.367, 0.393, 0.383, 0.391, 0.358, 0.404, 0.391,
];
/** Figtree 700 advance widths in em for initials: M and W run wide, I narrow, the rest at most about 0.79. */
const INITIAL_EM: Record<string, number> = { M: 0.86, W: 0.99, I: 0.29, J: 0.56, L: 0.54, F: 0.56 };
/** Disc → letter size (Saira 800, about 0.4 × the disc): ≤ 30 → 12, then interpolated; × 0.39 above 64. */
const CREST_STEPS: readonly (readonly [number, number])[] = [
  [30, 12],
  [32, 13],
  [36, 14],
  [40, 16],
  [44, 17],
  [48, 19],
  [56, 22],
  [64, 25],
];
/** Crest and initial letters never render under this size. */
export const CREST_MIN_FONT = 12;
/** A team crest under this disc size shows no letters (the team's code or name sits beside it, or the disc grows). */
export const CREST_MIN_DISC = 24;
/** Letters may fill this share of the disc's width. */
const CREST_ROOM = 0.82;

const half = (n: number) => Math.floor(n * 2) / 2;

/** The letter size the ladder gives a disc (before any wide-glyph fit). */
export function crestStep(size: number): number {
  if (size <= CREST_STEPS[0]![0]) return CREST_MIN_FONT;
  const last = CREST_STEPS[CREST_STEPS.length - 1]!;
  if (size >= last[0]) return size === last[0] ? last[1] : half(size * 0.39);
  let i = 0;
  while (CREST_STEPS[i + 1]![0] < size) i++;
  const [s0, f0] = CREST_STEPS[i]!;
  const [s1, f1] = CREST_STEPS[i + 1]!;
  return half(f0 + ((size - s0) * (f1 - f0)) / (s1 - s0));
}

function crestEm(letters: string, tracking: number): number {
  let em = 0;
  for (const ch of letters) {
    const i = CREST_GLYPHS.indexOf(ch);
    em += (i >= 0 ? CREST_EM[i]! : 0.42) + tracking;
  }
  return em;
}

function initialsEm(letters: string): number {
  let em = 0;
  for (const ch of letters) em += INITIAL_EM[ch] ?? 0.79;
  return em;
}

/** Fit `text` in `room` px from `step` px: shrink, but never under 12px; drop letters from the end (down to `min`). */
function fitLetters(text: string, step: number, room: number, emOf: (s: string) => number, min: number): { letters: string; fontSize: number } {
  let letters = text;
  for (;;) {
    const em = emOf(letters);
    if (em * step <= room) return { letters, fontSize: step };
    const fit = half(room / em);
    if (fit >= CREST_MIN_FONT) return { letters, fontSize: fit };
    if (letters.length <= min) return { letters, fontSize: CREST_MIN_FONT };
    letters = letters.slice(0, -1);
  }
}

/**
 * A team crest's letters (Press Box P7): Saira Extra Condensed 800 at the `crestStep` size (about 0.4 × the disc;
 * 24 → 12, 40 → 16, 64 → 25), tracked 0.02em above 30px. Letters wider than 0.82 × the disc ('MMWW', 'WWW') shrink
 * to fit but never under 12px: before that a letter is dropped from the end (to two at least). Under 24px the disc
 * shows no letters. `tracking` is in em.
 */
export function monogramFont(size: number, label: string): { letters: string; fontSize: number; tracking: number } {
  const text = label.trim().toUpperCase().slice(0, 4);
  if (size < CREST_MIN_DISC || !text) return { letters: "", fontSize: 0, tracking: 0 };
  const tracking = size <= 30 ? 0 : 0.02;
  return { ...fitLetters(text, crestStep(size), size * CREST_ROOM, (l) => crestEm(l, tracking), 2), tracking };
}

/** A person's initials on the same ladder (Figtree 700, never under 12px; one initial when two do not fit). */
export function avatarFont(size: number, initials: string): { letters: string; fontSize: number } {
  const text = initials.slice(0, 2);
  if (!text) return { letters: "", fontSize: 0 };
  const out = fitLetters(text, crestStep(size), size * CREST_ROOM, initialsEm, 1);
  // a disc too small for even one 12px initial stays plain
  return initialsEm(out.letters) * out.fontSize <= size * CREST_ROOM ? out : { letters: "", fontSize: 0 };
}

// ───────── Identity ─────────
const DISC_RING = "outline outline-[0.5px] -outline-offset-[0.5px] outline-black/[0.08] dark:outline-white/10";

/**
 * A person's photo, else (also when the image fails to load: a deleted or lost upload) their initials in a grey disc,
 * on the crest ladder (`avatarFont`: never under 12px; one initial on a small disc).
 */
export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  const face = avatarFont(size, initials);
  const disc = (
    <span
      role={face.letters ? undefined : "img"}
      aria-label={face.letters ? undefined : name}
      // the full name on hover when the disc shows fewer letters than the initials
      title={face.letters.length < initials.length ? name : undefined}
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full bg-track font-bold text-ink", className)}
      style={{ width: size, height: size, fontSize: face.letters ? face.fontSize : undefined }}
    >
      {face.letters}
    </span>
  );
  if (src) return <FallbackImg src={src} alt={name} size={size} className={cn("shrink-0 rounded-full object-cover", DISC_RING, className)} style={{ width: size, height: size }} fallback={disc} />;
  return disc;
}

export type TeamLike = { name: string; abbrev?: string | null; logoUrl?: string | null; primaryColor?: string | null; secondaryColor?: string | null };

/**
 * Fantasy team logo: the uploaded logo, else (also when the image fails to load: a deleted or lost upload) a round
 * crest — the team colour muted until its white letters pass 4.5:1 (`teamMonogramFill`), the code in Saira 800 sized
 * by `monogramFont` (never under 12px). Under 24px the crest has no letters (the code or name sits beside it; where
 * the disc is the only identity, use 24px or more); it still names the team to screen readers and on hover. Use the
 * sizes 24 / 32 / 40 / 48 / 64. Always round (`round` is kept for older call sites).
 */
export function TeamLogo({ team, size = 32, className, round: _round }: { team: TeamLike; size?: number; className?: string; /** kept: every logo is round */ round?: boolean }) {
  const label = (team.abbrev || team.name.slice(0, 3)).trim().toUpperCase().slice(0, 4);
  const crest = monogramFont(size, label);
  const lettered = crest.letters !== "";
  const monogram = (
    <span
      role={lettered ? undefined : "img"}
      aria-label={lettered ? undefined : team.name}
      // the team on hover when the disc shows no letters or fewer than its code
      title={crest.letters.length < label.length ? team.name : undefined}
      className={cn("inline-flex shrink-0 select-none items-center justify-center overflow-hidden whitespace-nowrap rounded-full font-score font-extrabold leading-none text-white", DISC_RING, className)}
      style={{
        width: size,
        height: size,
        fontSize: lettered ? crest.fontSize : undefined,
        letterSpacing: lettered && crest.tracking ? `${crest.tracking}em` : undefined,
        background: teamMonogramFill(team.primaryColor),
      }}
    >
      {crest.letters}
    </span>
  );
  if (team.logoUrl)
    return <FallbackImg src={team.logoUrl} alt={team.name} size={size} className={cn("shrink-0 rounded-full bg-sunken object-cover", DISC_RING, className)} style={{ width: size, height: size }} fallback={monogram} />;
  return monogram;
}

/**
 * Team identity row: logo + truncating name (+ meta line). The name is the kit's <TeamName> ("Avery - Gridiron Gang":
 * `manager` as there; with `team.id` the league map finds it). `mine` adds the YOU tag after the name.
 */
export function TeamIdentity({
  team,
  manager,
  size = 28,
  sub,
  href,
  mine,
  reverse,
  className,
  nameClassName,
}: {
  team: TeamLike & { id?: string | null };
  /** the manager's first name (null = none); default: the league map by `team.id` */
  manager?: string | null;
  size?: number;
  sub?: React.ReactNode;
  href?: string | null;
  mine?: boolean;
  /** logo on the right, text right-aligned (the away side of a matchup) */
  reverse?: boolean;
  className?: string;
  nameClassName?: string;
}) {
  const body = (
    <>
      <TeamLogo team={team} size={size} />
      <span className={cn("min-w-0", reverse && "text-right")}>
        <span className={cn("flex min-w-0 items-center", reverse && "justify-end")}>
          <TeamName team={team} manager={manager} title={team.name} className={cn("font-bold leading-tight text-ink", href && "group-hover:underline", nameClassName)} />
          {mine && <YouTag />}
        </span>
        {sub && <span className="mt-0.5 block truncate text-footnote text-muted">{sub}</span>}
      </span>
    </>
  );
  const cls = cn("flex min-w-0 items-center gap-2.5", reverse && "flex-row-reverse", className);
  return href ? (
    <Link href={href} className={cn("group", cls)}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** NFL team logo from ESPN CDN, at the size it is drawn (@/lib/nfl/images) */
export function NflLogo({ abbr, size = 20, className }: { abbr: string | null | undefined; size?: number; className?: string }) {
  if (!abbr) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={nflLogoUrl(abbr, size)} alt={abbr} width={size} height={size} className={cn("shrink-0 object-contain", className)} loading="lazy" decoding="async" />;
}

/** A player's round photo (Sleeper); a defense's is its team logo, sized for drawing at `drawn` CSS px. */
export function headshotUrl(player: { id: string; position?: string | null; espnId?: string | null }, drawn = 48): string {
  if (player.position === "DEF") return nflLogoUrl(player.id, drawn);
  return `https://sleepercdn.com/content/nfl/players/thumb/${player.id}.jpg`;
}

/**
 * A player's photo. `variant="round"` (default): a round headshot (`size` = the disc); a defense shows its team logo.
 * `variant="cutout"`: the v4 roster photo block (56 × 46 at `size` 48) — a cut-out photo when the player has an ESPN id,
 * with the NFL logo (`nflTeam`) behind it, else the round photo.
 */
export function PlayerHeadshot({
  player,
  size = 36,
  className,
  variant = "round",
  nflTeam,
}: {
  player: { id: string; fullName: string; position?: string | null; espnId?: string | null };
  size?: number;
  className?: string;
  variant?: "round" | "cutout";
  /** the NFL team, for the cut-out block's logo */
  nflTeam?: string | null;
}) {
  const def = player.position === "DEF";
  if (variant === "cutout")
    return (
      <CutoutHeadshot
        key={player.id}
        cutoutSrc={!def && player.espnId ? nflCutoutUrl(player.espnId, size * 4) : null}
        photoSrc={headshotUrl(player, Math.round((size * 40) / 48))}
        logoSrc={!def && nflTeam ? nflLogoUrl(nflTeam, Math.round((size * 24) / 48)) : null}
        name={player.fullName}
        size={size}
        def={def}
        className={className}
      />
    );
  return (
    <HeadshotImg
      src={headshotUrl(player, size)}
      name={player.fullName}
      size={size}
      className={cn("shrink-0 rounded-full bg-sunken object-cover object-top", DISC_RING, def && "rounded-none bg-transparent object-contain p-0.5 outline-0", className)}
    />
  );
}

/** Player name link with position / team and the injury letter ("Name  Q" over "WR · LAR") */
export function PlayerLink({
  player,
  showMeta = true,
  showHeadshot = false,
  className,
  size = 28,
}: {
  player: { id: string; fullName: string; position: string; team: string | null; injuryStatus?: string | null };
  showMeta?: boolean;
  showHeadshot?: boolean;
  className?: string;
  size?: number;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {showHeadshot && <PlayerHeadshot player={player} size={size} />}
      <span className="min-w-0">
        <span className="flex items-center gap-1">
          <Link href={`/players/${player.id}`} prefetch={false} title={player.fullName} className="truncate font-bold text-ink hover:text-accent hover:underline">
            {player.fullName}
          </Link>
          <InjuryTag status={player.injuryStatus} />
        </span>
        {showMeta && (
          <span className="block text-footnote text-muted">
            {player.position} {player.team ? `· ${player.team}` : "· FA"}
          </span>
        )}
      </span>
    </span>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("my-3 border-line", className)} />;
}

/** A labelled form field: the grey 14/20 label, the control, an optional 12/16 grey hint. */
export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-footnote text-muted">{hint}</span>}
    </label>
  );
}

const ALERT_INK = {
  info: "text-accent",
  warn: "text-warn",
  error: "text-loss",
  success: "text-win",
} as const;

function AlertGlyph({ tone }: { tone: keyof typeof ALERT_INK }) {
  if (tone === "warn") return <Icon name="warn" size={20} />;
  if (tone === "success") return <Icon name="checkCircle" size={20} />;
  if (tone === "error") return <CircleAlert size={20} strokeWidth={2.2} aria-hidden />;
  return <Icon name="info" size={20} />;
}

/**
 * A message in a bordered card (1px ring, radius 16, no tinted fill) with the tone's glyph at the left: blue info,
 * amber warning, red error, green success. `icon={false}` hides the glyph; a node replaces it.
 */
export function Alert({
  tone = "info",
  children,
  className,
  icon,
}: {
  tone?: "info" | "warn" | "error" | "success";
  children: React.ReactNode;
  className?: string;
  icon?: boolean | React.ReactNode;
}) {
  const glyph = icon === false || icon === null ? null : icon === true || icon === undefined ? <AlertGlyph tone={tone} /> : icon;
  return (
    <div className={cn("card flex items-start gap-3 px-4 py-3 text-callout text-ink", className)}>
      {glyph && (
        <span className={cn("flex shrink-0 items-center [&>svg]:h-5 [&>svg]:w-5", ALERT_INK[tone])} aria-hidden>
          {glyph}
        </span>
      )}
      <div className="min-w-0 flex-1 self-center">{children}</div>
    </div>
  );
}
