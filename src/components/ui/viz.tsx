// Presentation primitives (server-safe), re-exported from ./core. Each kind of data has ONE look across the app —
// docs/DESIGN.md "Pattern catalogue" maps data → component (design system v5 Press Box):
//   summary numbers → SummaryStrip (the KPI trio) · label-above-number → Stat / StatGrid · key/value → StatRow
//   key numbers in a row → KeyChips · head-to-head → CompareBar (+ CompareHeader) · one percentage → Ring
//   share of a whole → Meter (./core) · ranking → RankBar rows · change over time → Sparkline / TrendChart (./client)
//   status → ResultPill / Delta / GameStatus · a matchup → MatchupRow · section titles → SectionHeader
//   list heads → SectionBar (a 36px ruled head with the accent slash, sticky on phones; its value BarTotal /
//   BarCount) · secondary detail → Collapsible (or ShowMore in ./client), explanations → InfoButton · your own team
//   in a list → YouTag. Numbers are readout figures (`.t-figure` + a figure role), labels the voice (`.t-label`).
// SectionBar / BarTotal / SectionBarToggle / YouTag live here (not in ./fantasy) so ./core can use them without an
// import cycle; ./fantasy re-exports them.
import Link from "next/link";
import { cnV4 } from "@/lib/ui/tw-merge";
import { ChevronDown } from "./icons";
import { InfoButton } from "./info-button";
import { TeamNameView } from "./manager-names";
import { splitTeamMentions } from "@/lib/manager-label";
import { labelText } from "@/lib/ui/segmented";

// The v4-aware tailwind-merge (@/lib/ui/tw-merge): type roles resolve as font sizes, never as text colours.
const cx = cnV4;

type Tone = "good" | "bad" | "live" | "brand" | "muted";
const TONE_TEXT: Record<Tone, string> = {
  good: "text-win",
  bad: "text-loss",
  live: "text-live",
  brand: "text-accent",
  muted: "text-muted",
};

// ───────── YOU tag ─────────
/** "YOU" after your own team's name in any list (the voice's caps label, our blue; upright inside a leaning title).
 *  Never "(you)". */
export function YouTag({ className }: { className?: string }) {
  return <span className={cx("ml-1.5 inline-block shrink-0 align-[1px] font-voice text-label uppercase not-italic text-accent", className)}>You</span>;
}

// ───────── Team name (with the manager's first name) ─────────
/**
 * A fantasy team's name as every page shows it (docs/DESIGN.md §4.4): the manager's first name, a spaced hyphen, then
 * the team name — "Avery - Gridiron Gang" — the "Avery - " part a step smaller (`text-manager`: 0.8 of the name's
 * size, never under 12px) and regular weight, in the name's colour. Size, weight and colour come from `className` or
 * the parent, like any text.
 *
 * - The first name: `manager` when given (a first name, e.g. from a stored snapshot; `null` = show none because the
 *   manager is already beside the name), else the league map by `team.id` (ManagerNamesProvider in the app shell),
 *   else none: the team name alone, no dash.
 * - One line by default: the first name never truncates, the team name ends in "…" when space runs out (put it in a
 *   `min-w-0` flex child or a block, like any truncating text). `wrap` = inline text for sentences and two-line clamps:
 *   it may wrap between the team name's words, but the first name always stays with the first word.
 * - Plain strings (an <option>, a title attribute): `teamLabel(name, firstName)` from @/lib/manager-label, or
 *   `useTeamLabel()` from @/components/ui/manager-names in a client component. A `title` that is just the bare team
 *   name shows as that full label, so `title={team.name}` needs no lookup.
 */
export function TeamName({
  team,
  manager,
  wrap,
  className,
  title,
}: {
  team: { id?: string | null; name: string };
  manager?: string | null;
  wrap?: boolean;
  className?: string;
  title?: string;
}) {
  // only primitives cross into the client view (a server caller may hold a full Team row)
  return <TeamNameView id={team.id ?? null} name={team.name} manager={manager} wrap={wrap} className={className} title={title} />;
}

/**
 * A line of app-built text that names teams (a tiebreak note "Ahead of Gridiron Gang: won the head-to-head", a rule
 * problem, a settings value "Gridiron Gang vs Harbor Hawks") with every named team as an inline <TeamName wrap> — "Ahead
 * of Avery - Gridiron Gang: …". Only whole-word mentions of the listed `teams` count (splitTeamMentions,
 * @/lib/manager-label); text naming none of them shows as it is. `nameClassName` goes on each TeamName (in a 12px
 * regular line, `font-medium`, so the team name stands a step above its first name, §4.4).
 */
export function TeamMentions({
  text,
  teams,
  className,
  nameClassName,
}: {
  text: string;
  teams: readonly { id?: string | null; name: string; manager?: string | null }[];
  className?: string;
  nameClassName?: string;
}) {
  const parts = splitTeamMentions(text, teams);
  return (
    <span className={className}>
      {parts.map((p, i) => (typeof p === "string" ? p : <TeamName key={i} team={p.team} manager={p.team.manager} wrap className={nameClassName} />))}
    </span>
  );
}

// ───────── Section bar (heads every list) ─────────
// The Press Box ruled head: no slab — the page colour, 36px tall, flush with the rows' edges, the accent slash before
// a 15/18 caps title and a 2px rule under it (`.slash` / `.ruled` in globals.css). In a card or sheet body with no
// side padding, give the head's container px-4 so the slash and the value keep off the edge.
// Sticky under the top bar on phones. `--topbar-h` is the sticky top bar's height below the safe area (the shell sets
// it; 0 when the bar does not stick), so a stuck section bar never hides under it. The stuck head stays opaque through
// max-md:bg-panel (SBAR_BAR never sets a background, so cn() keeps it) and keeps its rule (an inset shadow).
// `--subnav-h` is a sticky tab strip's height (TabLinks sticky; globals.css sets it while one is on the page).
const SBAR_STICKY = "max-md:sticky max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px)+var(--subnav-h,0px))] max-md:z-sticky max-md:bg-panel";
// (an #anchor jump clears the phone top bar through html scroll-padding-top in globals.css; this is the extra 12px)
const SBAR_ANCHOR = "scroll-mt-3";
const SBAR_BAR = "slash ruled flex min-h-9 items-center gap-3";
const SBAR_TITLE = "min-w-0 truncate font-voice uppercase text-sbar text-ink";
const SBAR_VALUE = "ml-auto flex shrink-0 items-center whitespace-nowrap text-footnote text-muted";

export type SectionBarToggleProps = {
  title: React.ReactNode;
  /** right side: "PROJ: 155.8" (`<BarTotal>`) or "14 of 16" */
  value?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  id?: string;
  className?: string;
  as?: "h2" | "h3" | "div";
  /** id of the region the bar opens */
  controls?: string;
};

/**
 * A toggling section bar (Matchup's Bench / Win Chance, Reserves): the whole ruled head is a button with a chevron
 * (44px hit area grown into the gap above). It stays in the flow (never sticky). No hooks: render it from a client
 * component, which owns `open`.
 */
export function SectionBarToggle({ title, value, open, onToggle, id, className, as: As = "h2", controls }: SectionBarToggleProps) {
  const button = (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cx(
        SBAR_BAR,
        "relative w-full text-left transition-colors duration-press after:absolute after:inset-x-0 after:-top-3 after:bottom-0 active:bg-pressed active:duration-0",
      )}
    >
      <span className={cx(SBAR_TITLE, "flex-1")}>{title}</span>
      {value != null && value !== false && <span className={SBAR_VALUE}>{value}</span>}
      <ChevronDown size={12} className={cx("text-muted transition-transform duration-quick", open && "rotate-180")} />
    </button>
  );
  return (
    <div data-info-anchor="" id={id} className={cx(SBAR_ANCHOR, className)}>
      {As === "div" ? button : <As className="contents">{button}</As>}
    </div>
  );
}

/**
 * The section bar ("Starters | PTS: 15.30 · PROJ: 134.0", "Bench | 14 OF 16"): a 36px ruled head — the accent slash,
 * a 15/18 caps title (Title Case written by hand), an optional value at the right (BarTotal / BarCount), an optional
 * ⓘ — over a 2px rule. Sticky under the top bar on phones (`sticky={false}` keeps it in the flow, e.g. inside a
 * sheet). With `children` it renders the whole section (`<section id>` = the bar + the list), so the bar sticks only
 * while its own list is on screen. `toggle` makes it a disclosure bar (SectionBarToggle). `right` is the older name of
 * `value`.
 */
export function SectionBar({
  title,
  value,
  right,
  info,
  infoTitle,
  id,
  sticky = true,
  toggle,
  className,
  as: As = "h2",
  children,
}: {
  title: React.ReactNode;
  value?: React.ReactNode;
  /** @deprecated use `value` */
  right?: React.ReactNode;
  /** "how this works" behind an ⓘ after the label */
  info?: React.ReactNode;
  infoTitle?: string;
  /** anchor id: on the `<section>` when there are children, else on the bar */
  id?: string;
  /** stick under the top bar on phones (default on) */
  sticky?: boolean;
  /** a disclosure bar: the caller owns `open` (children render only while open) */
  toggle?: { open: boolean; onToggle: () => void; controls?: string };
  className?: string;
  as?: "h2" | "h3" | "div";
  children?: React.ReactNode;
}) {
  const v = value ?? right;
  if (toggle) {
    const bar = <SectionBarToggle title={title} value={v} open={toggle.open} onToggle={toggle.onToggle} controls={toggle.controls} as={As} id={children ? undefined : id} className={children ? undefined : className} />;
    if (children == null) return bar;
    return (
      <section id={id} className={cx(SBAR_ANCHOR, className)}>
        {bar}
        {toggle.open && children}
      </section>
    );
  }
  const bar = (
    // data-info-anchor: an ⓘ tip opens after this wrapper, outside the sticky bar, so it scrolls with the rows
    <div data-info-anchor="" id={children ? undefined : id} className={cx(sticky && SBAR_STICKY, !children && SBAR_ANCHOR, !children && className)}>
      <div className={SBAR_BAR}>
        <div className="flex min-w-0 items-center gap-1">
          <As className={SBAR_TITLE}>{title}</As>
          {info && (
            <InfoButton title={infoTitle ?? (labelText(title).trim() || "this section")}>
              {info}
            </InfoButton>
          )}
        </div>
        {v != null && v !== false && v !== "" && <div className={SBAR_VALUE}>{v}</div>}
      </div>
    </div>
  );
  if (children == null) return bar;
  return (
    <section id={id} className={cx("relative", SBAR_ANCHOR, className)}>
      {bar}
      {children}
    </section>
  );
}

/** One "LABEL: value" pair of a section bar's value: the inline caps label (untracked), then the readout figure. */
function BarPair({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <span className={className}>
      <span className="font-voice text-label uppercase">{label}:</span> <b className="numeral font-voice text-figure-md text-ink">{value}</b>
    </span>
  );
}

/**
 * "PROJ: 155.8" for a section bar: the caps label, then the value as a 16px readout figure. `second` adds a pair
 * after a dot ("PTS: 15.30 · PROJ: 134.0", the Roster Starters bar while games are live); its `className` can hide it
 * on narrow screens (`max-sm:hidden`).
 */
export function BarTotal({
  label,
  value,
  second,
}: {
  label: string;
  value: React.ReactNode;
  second?: { label: string; value: React.ReactNode; className?: string } | null;
}) {
  return (
    <span className="whitespace-nowrap text-footnote text-muted">
      <BarPair label={label} value={value} />
      {second && (
        <span className={second.className}>
          <span aria-hidden> · </span>
          <BarPair label={second.label} value={second.value} />
        </span>
      )}
    </span>
  );
}

/** "14 OF 16" for a section bar: how many rows show out of how many (the count a figure, "of N" the caps label). */
export function BarCount({ shown, total, className }: { shown: React.ReactNode; total: React.ReactNode; className?: string }) {
  return (
    <span className={cx("whitespace-nowrap text-footnote text-muted", className)}>
      <b className="t-figure text-figure-md text-ink">{shown}</b> <span className="font-voice text-label uppercase">of {total}</span>
    </span>
  );
}

// ───────── Number column (ranked lists) ─────────
/** A NumCol / NumHead width: 48 (44 under 375, 40 under 340), or `wide` at least 56 (48 under 375). */
export function numColWidth(wide?: boolean): string {
  return wide ? "min-w-14 max-[374px]:min-w-12" : "w-12 max-[374px]:w-11 max-[339px]:w-10";
}

/**
 * One column of a ranked list row (Playoff Race, Power Rankings, Championship Odds): a readout figure (17/20), under
 * a caps label when the list has no column-header row (`label`), so every row keeps one column edge. A list with a
 * NumHead header row leaves the label out.
 */
export function NumCol({ label, value, none, wide, title, className }: { label?: string; value: React.ReactNode; none?: boolean; wide?: boolean; title?: string; className?: string }) {
  return (
    <span title={title} className={cx("flex shrink-0 flex-col items-end justify-center text-right", numColWidth(wide), className)}>
      {label && <span className="whitespace-nowrap t-label text-muted">{label}</span>}
      <span className={cx("t-figure text-figure", none ? "text-muted" : "text-ink")}>{value}</span>
    </span>
  );
}

/** A NumCol's caps label in the list's one column-header row (the same width, so the heads sit over the figures). */
export function NumHead({ children, wide, title, className }: { children: React.ReactNode; wide?: boolean; title?: string; className?: string }) {
  return (
    <span title={title} className={cx("shrink-0 whitespace-nowrap text-right", numColWidth(wide), className)}>
      {children}
    </span>
  );
}

/** The ruled head while its section loads: the slash and rule with a 96px placeholder word, or a muted `title`. */
export function SectionBarSkeleton({ title, className }: { title?: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden className={cx(SBAR_BAR, className)}>
      {title ? <span className={cx(SBAR_TITLE, "text-muted")}>{title}</span> : <span className="skeleton h-3.5 w-24" />}
    </div>
  );
}

/** A tab strip while it loads: 40px, full width, square ends, the hairline under it, a placeholder word per tab. */
export function TabStripSkeleton({ tabs = 2, className }: { tabs?: number; className?: string }) {
  return (
    <div aria-hidden className={cx("flex h-10 w-full shadow-[inset_0_-1px_0_rgb(var(--c-line))]", className)}>
      {Array.from({ length: Math.max(1, tabs) }, (_, i) => (
        <span key={i} className="flex min-w-0 flex-1 items-center justify-center px-3 sm:max-w-40">
          <span className="skeleton h-3.5 w-16" />
        </span>
      ))}
    </div>
  );
}

// ───────── Section header (a section title on the page) ─────────
/**
 * A voice heading (20/24 700 caps, Title Case written by hand) with an optional grey subline, an ⓘ for explanations
 * and a right slot (usually `<MoreLink>` "See All", or a quiet value). Use between blocks ("Around the League").
 */
export function SectionHeader({
  title,
  sub,
  info,
  infoTitle,
  action,
  as: Tag = "h2",
  className,
  id,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  info?: React.ReactNode;
  infoTitle?: string;
  action?: React.ReactNode;
  as?: "h2" | "h3";
  className?: string;
  id?: string;
}) {
  return (
    <div data-info-anchor="" className={cx("mb-2.5 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <div className="flex min-h-6 min-w-0 items-center gap-1">
          <Tag id={id} className={cx("truncate t-head text-ink", id && SBAR_ANCHOR)}>
            {title}
          </Tag>
          {info && <InfoButton title={infoTitle ?? (labelText(title).trim() || "this section")}>{info}</InfoButton>}
        </div>
        {sub && <p className="truncate text-callout text-muted">{sub}</p>}
      </div>
      {action && <div className="flex min-h-6 shrink-0 items-center gap-2 text-callout text-muted">{action}</div>}
    </div>
  );
}

// ───────── Numbers ─────────
export type SummaryItem = {
  label: string;
  /** a shorter label shown below sm, where a 4-up strip has a quarter of a phone row ("Budgets" for "Waiver Budget");
   *  the full label shows from sm and is the label's tooltip */
  shortLabel?: string;
  value: React.ReactNode;
  /** one short grey line under the number ("4th of 12", "of $300") */
  sub?: React.ReactNode;
  tone?: Tone;
  href?: string;
  /** tooltip / accessible description of the number */
  title?: string;
  /** the figure size: "lg" keeps 28px on phones too; "fit" steps the strip down to 17px below sm. Default: decided
   *  from the item count and the values (a word or a wide value at 360px steps the strip down below sm). */
  size?: "lg" | "fit";
};

/** Room for one value at 360px (a 328px row split n ways, less the 16px cell padding), in 28px figure characters. */
const FIT_CHARS: Record<number, number> = { 1: 21, 2: 10, 3: 6, 4: 4 };
/** A short number, money, percentage, place or record ("175.06", "$1,234", "85%", "1st", "9–2", "–"). */
const FIGURE_RE = /^[-+–−]?\$?[\d,.]+(%|st|nd|rd|th|[kKmM])?$|^\d+[–-]\d+([–-]\d+)?$|^[–—-]$/;

/** Whether a SummaryStrip value is too wide for 28px at 360px with `n` items (a word, or a long figure). */
export function summaryValueIsWide(value: React.ReactNode, n: number): boolean {
  const text = labelText(value).trim();
  if (!text) return false;
  const room = FIT_CHARS[Math.min(4, Math.max(1, n))]!;
  return !FIGURE_RE.test(text) ? text.length * 1.1 > room : text.length > room;
}

/**
 * The KPI trio: the 2–4 numbers that answer a page's main question, on the white page (no card): a caps label over a
 * 28/30 readout figure (+ one grey subline), centred columns split by short dividers that lean with the slash. One row
 * on every width. On phones the strip steps down to 17px figures when it has four items or a value that would not fit
 * at 360px (a word like "Superflex", a duration like "4d 10h 3m"); from sm every strip shows 28px figures. An item's
 * `size` overrides the choice.
 */
export function SummaryStrip({ items, header, className }: { items: SummaryItem[]; /** full-width first row (e.g. a team identity link) */ header?: React.ReactNode; className?: string }) {
  const shown = items.slice(0, 4);
  const n = Math.max(1, shown.length);
  const step = n >= 4 || shown.some((it) => it.size === "fit" || (it.size !== "lg" && summaryValueIsWide(it.value, n)));
  return (
    <dl className={cx("grid gap-y-2", n === 1 ? "grid-cols-1" : n === 2 ? "grid-cols-2" : n === 3 ? "grid-cols-3" : "grid-cols-4", className)}>
      {header && <div className="col-span-full min-w-0">{header}</div>}
      {shown.map((it, i) => {
        const fit = it.size === "fit" || (it.size !== "lg" && step);
        const body = (
          <>
            <dt className="max-w-full truncate t-label text-muted" title={it.shortLabel ? it.label : undefined}>
              {it.shortLabel ? (
                <>
                  <span className="sm:hidden">{it.shortLabel}</span>
                  <span className="max-sm:hidden">{it.label}</span>
                </>
              ) : (
                it.label
              )}
            </dt>
            <dd className={cx("t-figure max-w-full truncate", fit ? "text-figure sm:text-figure-lg" : "text-figure-lg", it.tone ? TONE_TEXT[it.tone] : "text-ink")}>{it.value}</dd>
            {it.sub != null && <dd className="max-w-full truncate text-footnote text-muted">{it.sub}</dd>}
          </>
        );
        const cls = cx(
          "relative flex min-w-0 flex-col items-center px-2 text-center",
          // the divider leans with the slash and spans the label and the figure
          i > 0 && "before:absolute before:left-0 before:top-1.5 before:w-px before:bg-line before:[transform:skewX(var(--lean))]",
          i > 0 && (step ? "before:h-7 sm:before:h-9" : "before:h-9"),
        );
        return it.href ? (
          <Link key={it.label} href={it.href} title={it.title} className={cx(cls, "rounded-md transition-colors duration-press hover:bg-sunken active:bg-pressed")}>
            {body}
          </Link>
        ) : (
          <div key={it.label} title={it.title} className={cls}>
            {body}
          </div>
        );
      })}
    </dl>
  );
}

// readout figures: sm 17/20, md 28/30 (600, tabular lining numerals)
const STAT_SIZES = {
  sm: "t-figure text-figure",
  md: "t-figure text-figure-lg",
} as const;

/** A caps label above a readout figure (+ one grey subline). The unit of StatGrid. */
export function Stat({
  label,
  value,
  sub,
  tone,
  size = "md",
  align = "left",
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: Tone;
  size?: keyof typeof STAT_SIZES;
  align?: "left" | "center" | "right";
  className?: string;
}) {
  return (
    <div className={cx("min-w-0", align === "center" && "text-center", align === "right" && "text-right", className)}>
      <div className="truncate t-label text-muted">{label}</div>
      <div className={cx("mt-0.5 truncate", STAT_SIZES[size], tone ? TONE_TEXT[tone] : "text-ink")}>{value}</div>
      {sub != null && <div className="truncate text-footnote text-muted">{sub}</div>}
    </div>
  );
}

/** Breakdown as a grid of Stats (label above number) — instead of prose or a 2-row table. */
export function StatGrid({
  items,
  cols = 3,
  size = "sm",
  className,
}: {
  items: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; tone?: Tone; key?: string }[];
  cols?: 2 | 3 | 4;
  size?: keyof typeof STAT_SIZES;
  className?: string;
}) {
  return (
    <div className={cx("grid gap-x-4 gap-y-4", cols === 2 ? "grid-cols-2" : cols === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4", className)}>
      {items.map((it, i) => (
        <Stat key={it.key ?? (typeof it.label === "string" ? it.label : i)} label={it.label} value={it.value} sub={it.sub} tone={it.tone} size={size} />
      ))}
    </div>
  );
}

/** Key / value line (a 48px row): label left, the value right as a 17px readout figure (+ optional grey note). */
export function StatRow({
  label,
  value,
  sub,
  tone,
  className,
  strong,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: Tone;
  className?: string;
  /** totals row: bold label + value */
  strong?: boolean;
}) {
  return (
    <div className={cx("flex min-h-12 items-center justify-between gap-3 py-2", className)}>
      <div className="min-w-0">
        <div className={cx("truncate text-callout text-ink", strong && "font-bold")}>{label}</div>
        {sub && <div className="truncate text-footnote text-muted">{sub}</div>}
      </div>
      <div className={cx("t-figure shrink-0 text-figure", tone ? TONE_TEXT[tone] : "text-ink")}>{value}</div>
    </div>
  );
}

/** Signed change: "+3.2" green, "−1.4" red, "0.0" grey. */
export function Delta({ value, decimals = 1, suffix = "", className, invert }: { value: number; decimals?: number; suffix?: string; className?: string; invert?: boolean }) {
  const r = Number(value.toFixed(decimals));
  const good = invert ? r < 0 : r > 0;
  const bad = invert ? r > 0 : r < 0;
  return (
    <span className={cx("numeral font-bold", good ? "text-win" : bad ? "text-loss" : "text-muted", className)}>
      {r > 0 ? "+" : r < 0 ? "−" : ""}
      {Math.abs(r).toFixed(decimals)}
      {suffix}
    </span>
  );
}

/** W / L / T result: the letter in the win / loss colour, bold, no fill. Pass a streak like "W3" to show it whole. */
export function ResultPill({ result, className, title }: { result: string; className?: string; title?: string }) {
  const k = result.trim().charAt(0).toUpperCase();
  return (
    <span
      title={title}
      className={cx(
        "numeral inline-flex h-5 min-w-5 shrink-0 items-center justify-center text-headline leading-none",
        k === "W" ? "text-win" : k === "L" ? "text-loss" : "text-muted",
        className,
      )}
    >
      {result}
    </span>
  );
}

// ───────── Key chips ─────────
export type KeyChipItem = {
  label: string;
  /** used under 375px wide ("NEXT YR" for "NEXT SEASON") */
  shortLabel?: string;
  value: React.ReactNode;
  tone?: "win" | "loss" | "warn";
};
const CHIP_TONE = { win: "text-win", loss: "text-loss", warn: "text-warn" } as const;

/**
 * Grey key chips in one row ("ROOM NOW: $4 · NEXT SEASON: $82 · ENDING: 6"): 32px, radius 6, 4 apart.
 * `fit`: "equal" (default) gives every chip the same width; "content" sizes each chip to its text (sharing out the
 * spare room) and wraps a chip that no longer fits onto a second row, so short chips never stretch and long ones
 * never truncate — for narrow places (sheets, a desktop aside).
 */
export function KeyChips({ items, className, fit = "equal" }: { items: KeyChipItem[]; className?: string; fit?: "equal" | "content" }) {
  return (
    <dl className={cx(fit === "content" ? "flex flex-wrap gap-1" : "grid auto-cols-fr grid-flow-col gap-1", className)}>
      {items.map((it) => (
        <div
          key={it.label}
          className={cx(
            "flex h-8 items-baseline justify-center gap-1 overflow-hidden whitespace-nowrap rounded-chip bg-sunken px-2 pt-[5px]",
            fit === "content" ? "max-w-full flex-[1_0_auto]" : "min-w-0",
          )}
        >
          <dt className={cx("min-w-0 t-label text-muted", it.shortLabel && "truncate")}>
            {it.shortLabel ? (
              <>
                <span className="max-[374px]:hidden">{it.label}:</span>
                <span className="hidden max-[374px]:inline" aria-hidden>
                  {it.shortLabel}:
                </span>
              </>
            ) : (
              `${it.label}:`
            )}
          </dt>
          <dd className={cx("t-figure shrink-0 text-figure-md", it.tone ? CHIP_TONE[it.tone] : "text-ink")}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ───────── Bars & charts ─────────
/**
 * Head-to-head stat row: value left · caps label centre · value right, with a split 4px bar under it — each half a
 * track that fills from the centre, scaled to the bigger value; the leader bold, its share in `leftColor` /
 * `rightColor` (default the win-bar green), the other share grey.
 */
export function CompareBar({
  label,
  left,
  right,
  leftText,
  rightText,
  decimals = 1,
  lowerIsBetter,
  leftColor = "rgb(var(--c-win-bar))",
  rightColor = "rgb(var(--c-win-bar))",
  className,
}: {
  label: React.ReactNode;
  left: number;
  right: number;
  leftText?: React.ReactNode;
  rightText?: React.ReactNode;
  decimals?: number;
  lowerIsBetter?: boolean;
  leftColor?: string;
  rightColor?: string;
  className?: string;
}) {
  const max = Math.max(Math.abs(left), Math.abs(right));
  const lp = max > 0 ? (Math.abs(left) / max) * 100 : 0;
  const rp = max > 0 ? (Math.abs(right) / max) * 100 : 0;
  const tie = Math.abs(left - right) < 1e-9;
  const leftLeads = !tie && (lowerIsBetter ? left < right : left > right);
  const rightLeads = !tie && !leftLeads;
  const fmt = (v: number) => v.toFixed(decimals);
  const trail = "rgb(var(--c-win-trail))";
  return (
    <div className={cx("py-2", className)}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2">
        <span className={cx("numeral truncate text-callout", leftLeads ? "font-bold text-ink" : "text-muted")}>{leftText ?? fmt(left)}</span>
        <span className="truncate text-center t-label text-muted">{label}</span>
        <span className={cx("numeral truncate text-right text-callout", rightLeads ? "font-bold text-ink" : "text-muted")}>{rightText ?? fmt(right)}</span>
      </div>
      <div className="mt-1.5 grid h-1 grid-cols-2 gap-2" aria-hidden>
        <span className="flex justify-end overflow-hidden rounded-2xs bg-meter">
          <span className="block h-full rounded-2xs transition-[width] duration-base ease-standard" style={{ width: `${lp}%`, background: leftLeads || tie ? leftColor : trail }} />
        </span>
        <span className="flex overflow-hidden rounded-2xs bg-meter">
          <span className="block h-full rounded-2xs transition-[width] duration-base ease-standard" style={{ width: `${rp}%`, background: rightLeads || tie ? rightColor : trail }} />
        </span>
      </div>
    </div>
  );
}

/** Column heads for a list of CompareBars: left side identity · right side identity. */
export function CompareHeader({ left, right, className }: { left: React.ReactNode; right: React.ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-center justify-between gap-3 border-b border-line pb-2", className)}>
      <div className="min-w-0">{left}</div>
      <div className="min-w-0 text-right">{right}</div>
    </div>
  );
}

/**
 * One headline percentage as a ring (win probability, playoff odds). `value` 0..1. The centre shows the % unless
 * `children` replaces it.
 */
export function Ring({
  value,
  size = 64,
  stroke = 6,
  color = "rgb(var(--c-accent))",
  label,
  children,
  className,
}: {
  value: number | null | undefined;
  size?: number;
  stroke?: number;
  color?: string;
  /** accessible name ("Win probability") */
  label?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const v = value == null || !Number.isFinite(value) ? null : Math.max(0, Math.min(1, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pctText = v == null ? "—" : v > 0.995 && v < 1 ? ">99%" : v < 0.005 && v > 0 ? "<1%" : `${Math.round(v * 100)}%`;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v == null ? undefined : Math.round(v * 100)}
      className={cx("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-meter))" strokeWidth={stroke} />
        {v != null && v > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * v} ${c}`}
            className="transition-[stroke-dasharray] duration-base ease-standard"
          />
        )}
      </svg>
      <span className="numeral absolute inset-0 flex items-center justify-center font-bold text-ink" style={{ fontSize: Math.max(11, Math.round(size * 0.25)) }}>
        {children ?? pctText}
      </span>
    </span>
  );
}

/**
 * A ranked list row (render inside `<RankList>` / any `<ul>`): rank · visual · name (+ YOU when `mine`) and a grey
 * subline · a 4px bar under the name scaled to the leader · the value at the right. `mine` fills the bar blue.
 */
export function RankBar({
  rank,
  leading,
  title,
  sub,
  value,
  max,
  display,
  valueSub,
  mine,
  href,
  titleText,
  className,
}: {
  rank?: React.ReactNode;
  leading?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  value: number;
  max: number;
  /** formatted value (defaults to value.toFixed(1)) */
  display?: React.ReactNode;
  valueSub?: React.ReactNode;
  mine?: boolean;
  href?: string;
  titleText?: string;
  className?: string;
}) {
  const pct = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  const inner = (
    <>
      {rank != null && <span className="t-figure w-6 shrink-0 text-right text-rank text-ink">{rank}</span>}
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="flex min-w-0 shrink items-baseline">
            <span title={titleText ?? (typeof title === "string" ? title : undefined)} className="min-w-0 truncate text-headline text-ink">
              {title}
            </span>
            {mine && <YouTag />}
          </span>
          {sub && <span className="numeral min-w-[2.5rem] shrink-[2] truncate text-footnote text-muted">{sub}</span>}
        </span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-2xs bg-meter" aria-hidden>
          <span className={cx("block h-full rounded-2xs", mine ? "bg-accent" : "bg-win-trail")} style={{ width: `${pct}%` }} />
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="numeral block text-headline text-ink">{display ?? value.toFixed(1)}</span>
        {valueSub && <span className="block text-footnote text-muted">{valueSub}</span>}
      </span>
    </>
  );
  const cls = cx("flex min-h-16 items-center gap-3 px-4 py-2", href && "transition-colors duration-press hover:bg-sunken active:bg-pressed active:duration-0", className);
  return <li>{href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
}

/** A flat list of RankBars (or ListRows) separated by hairlines. */
export function RankList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cx("divide-y divide-line", className)}>{children}</ul>;
}

/**
 * Tiny line for a trend inside a row (weekly scores, odds history). Stroke is `currentColor` (default the muted
 * grey; pass `className="text-accent"` to highlight). `area` adds a faint fill; the last point gets a dot.
 */
export function Sparkline({
  data,
  width = 72,
  height = 24,
  area,
  baseline,
  className,
  label,
  strokeWidth = 1.5,
}: {
  data: (number | null | undefined)[];
  width?: number;
  height?: number;
  area?: boolean;
  /** draw a dashed reference line at this value (e.g. league average) */
  baseline?: number;
  className?: string;
  label?: string;
  strokeWidth?: number;
}) {
  const pts = data.map((v, i) => ({ i, v })).filter((p): p is { i: number; v: number } => p.v != null && Number.isFinite(p.v));
  if (pts.length < 2) return <span className={cx("inline-block", className)} style={{ width, height }} aria-hidden />;
  const vals = pts.map((p) => p.v).concat(baseline != null ? [baseline] : []);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pad = strokeWidth + 1.5;
  const sx = (i: number) => pad + (i / Math.max(1, data.length - 1)) * (width - pad * 2);
  const sy = (v: number) => (max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - pad * 2));
  const d = pts.map((p, k) => `${k ? "L" : "M"}${sx(p.i).toFixed(1)} ${sy(p.v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1]!;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cx("shrink-0 overflow-visible text-muted", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {baseline != null && <line x1={pad} x2={width - pad} y1={sy(baseline)} y2={sy(baseline)} stroke="currentColor" strokeOpacity={0.3} strokeDasharray="2 2" strokeWidth={1} />}
      {area && <path d={`${d} L${sx(last.i).toFixed(1)} ${height - 1} L${sx(pts[0]!.i).toFixed(1)} ${height - 1} Z`} fill="currentColor" fillOpacity={0.08} />}
      <path d={d} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={sx(last.i)} cy={sy(last.v)} r={2.25} fill="currentColor" />
    </svg>
  );
}

// ───────── Disclosure ─────────
/**
 * Secondary detail behind a tap (server-safe `<details>`). `variant="row"` (default): a 48px row with an optional
 * right-side value and the 12px chevron; `variant="bar"`: a toggling ruled section head (the "Bench", "Win Chance"
 * bars). The content renders below when open. Use for "About" rows, tiebreakers, full breakdowns.
 */
export function Collapsible({
  summary,
  meta,
  children,
  defaultOpen,
  className,
  bodyClassName,
  variant = "row",
}: {
  summary: React.ReactNode;
  meta?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  bodyClassName?: string;
  variant?: "row" | "bar";
}) {
  if (variant === "bar") {
    return (
      <details className={cx("group", className)} open={defaultOpen}>
        <summary
          className={cx(
            SBAR_BAR,
            "relative cursor-pointer list-none transition-colors duration-press after:absolute after:inset-x-0 after:-top-3 after:bottom-0 active:bg-pressed active:duration-0 [&::-webkit-details-marker]:hidden",
          )}
        >
          <span className={cx(SBAR_TITLE, "flex-1")}>{summary}</span>
          {meta && <span className={SBAR_VALUE}>{meta}</span>}
          <ChevronDown size={12} className="text-muted transition-transform duration-quick group-open:rotate-180" />
        </summary>
        <div className={cx("pb-3 pt-1", bodyClassName)}>{children}</div>
      </details>
    );
  }
  return (
    <details className={cx("group", className)} open={defaultOpen}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 py-2 text-callout text-ink transition-colors duration-press hover:text-accent [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        {meta && <span className="numeral shrink-0 text-callout text-muted">{meta}</span>}
        <ChevronDown size={12} className="text-muted transition-transform duration-quick group-open:rotate-180" />
      </summary>
      <div className={cx("pb-3", bodyClassName)}>{children}</div>
    </details>
  );
}

// ───────── Matchup row ─────────
type MatchTeam = { id: string; name: string; abbrev?: string | null; logoUrl?: string | null; primaryColor?: string | null; secondaryColor?: string | null };
export type MatchupRowSide = {
  team: MatchTeam;
  score: number;
  projected: number;
  record?: string | null;
  /** the manager's first name before the team name (a stored snapshot's); default: the league map (<TeamName>) */
  manager?: string | null;
};

/**
 * The one matchup row (home scoreboard, scoreboard page, schedules): two team lines (logo · name (+ YOU) · record ·
 * condensed score) and a status column (live dot / Final / the favourite's odds before kickoff). Before kickoff the
 * scores are the projections in grey; once a game is on, the trailer is grey. `mine` tints your game.
 */
export function MatchupRow({
  away,
  home,
  status,
  homeWinProb,
  href,
  mine,
  myTeamId,
  decimals = 2,
  winnerTeamId,
  label,
  note,
  logo,
  className,
}: {
  away: MatchupRowSide | null;
  home: MatchupRowSide | null;
  status: string;
  homeWinProb?: number | null;
  href?: string;
  mine?: boolean;
  myTeamId?: string | null;
  decimals?: number;
  /** decided result (playoff tiebreaks); otherwise the higher score wins once final */
  winnerTeamId?: string | null;
  /** round label ("Semifinal") shown in the status column */
  label?: string | null;
  /** an extra grey line under the teams (multi-week game state) */
  note?: React.ReactNode;
  /** render prop for the team logo (TeamLogo lives in ./core) */
  logo?: (team: MatchTeam) => React.ReactNode;
  className?: string;
}) {
  const live = status === "LIVE";
  const final = status === "FINAL";
  const upcoming = !live && !final;
  const both = away && home;
  const leaderId = !both ? null : final && winnerTeamId ? winnerTeamId : away.score === home.score ? null : away.score > home.score ? away.team.id : home.team.id;
  const fav = both && homeWinProb != null ? (homeWinProb >= 0.5 ? home : away) : null;
  const favPct = homeWinProb != null ? Math.max(homeWinProb, 1 - homeWinProb) : null;
  const line = (s: MatchupRowSide | null, key: string) => {
    if (!s) return <div key={key} className="flex h-9 items-center text-callout text-muted">Bye</div>;
    const lead = leaderId === s.team.id;
    const trailing = !upcoming && leaderId !== null && !lead;
    const me = !!myTeamId && s.team.id === myTeamId;
    return (
      <div key={key} className="flex h-9 min-w-0 items-center gap-2.5">
        {logo?.(s.team)}
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="flex min-w-0 items-baseline">
            <TeamName team={s.team} manager={s.manager} title={s.team.name} className={cx("text-headline", trailing ? "text-muted" : "text-ink")} />
            {me && <YouTag />}
          </span>
          {s.record && <span className="numeral shrink-0 text-footnote text-muted">{s.record}</span>}
        </span>
        <span className={cx("numeral shrink-0 font-score text-score-row", upcoming || trailing ? "text-muted" : "text-ink")}>{upcoming ? s.projected.toFixed(1) : s.score.toFixed(decimals)}</span>
      </div>
    );
  };
  const statusCol = (
    <span className="flex w-[4.5rem] shrink-0 flex-col items-end justify-center gap-0.5 border-l border-line pl-3 text-right text-footnote">
      {live ? (
        <span className="inline-flex items-center gap-1 t-label text-live">
          <span className="live-dot h-1.5 w-1.5 bg-live-dot" aria-hidden /> Live
        </span>
      ) : final ? (
        <span className="t-label text-ink">Final</span>
      ) : (
        <span className="t-label text-muted">Proj</span>
      )}
      {label && (
        <span className="max-w-full truncate text-muted" title={label}>
          {label}
        </span>
      )}
      {!final && fav && favPct != null && (
        // the favourite's abbreviation drops under the percentage when the two don't fit the column (never cut)
        <span className="numeral flex max-w-full flex-wrap justify-end gap-x-1 text-muted" title="Win probability">
          <span>{Math.round(favPct * 100)}%</span>
          {fav.team.abbrev && <span className="max-w-full truncate">{fav.team.abbrev}</span>}
        </span>
      )}
    </span>
  );
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        {line(away, "a")}
        {line(home, "h")}
        {note && <span className="mt-0.5 block truncate text-footnote text-muted">{note}</span>}
      </span>
      {statusCol}
    </>
  );
  const cls = cx(
    "relative flex items-center gap-3 px-4 py-2",
    mine && "bg-accent/[0.04] dark:bg-accent/[0.07]",
    href && "transition-colors duration-press hover:bg-sunken active:bg-pressed active:duration-0",
    className,
  );
  return href ? (
    <Link href={href} className={cls} aria-label={both ? `${away.team.name} vs ${home.team.name}` : "Matchup"}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** "See All" footer link for a list (a 48px row, our blue, no chevron). */
export function SeeAll({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cx(
        "flex min-h-12 items-center justify-center gap-1 border-t border-line text-callout text-accent transition-colors duration-press hover:bg-sunken active:bg-pressed active:duration-0",
        className,
      )}
    >
      {children}
    </Link>
  );
}
