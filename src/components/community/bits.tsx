// Small shared pieces for the League / community pages (server-safe), design system v4 + Press Box:
//   NumCol (a caps label over a readout figure at a row's right: "HIGH / 214.84", "RECORD / 9–2"; the kit's
//   RosterStat roles), KeyTiles (grey key tiles in one row: "SALARY CAP / $300"), FlatList (rows with full-width
//   hairlines), DiscRow (a 40px disc · bold title (+ YOU / a caps tag) · one grey line · number columns, optionally a
//   link), SectionNav (the in-page jump chips), ExpandRow (a row that opens in place). Records are `record()`
//   (@/lib/utils): en dashes, "9–2".
import Link from "next/link";
import { Avatar, ResultPill as KitResultPill, TeamLogo, TeamName, YouTag, chipClass } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/** A caps label over a readout figure, right-aligned at a row's end ("HIGH / 214.84"); the kit's stat-column roles
 *  (`.t-label` over `.t-figure text-figure`, as RosterStat). `wide` keeps 4-digit points. */
export function NumCol({ label, value, wide, className, tone }: { label: string; value: React.ReactNode; wide?: boolean; className?: string; tone?: "win" | "loss" | "muted" }) {
  return (
    <span className={cn("flex shrink-0 flex-col items-end text-right", wide ? "min-w-14" : "min-w-11", className)}>
      <span className="whitespace-nowrap t-label text-muted">{label}</span>
      <span className={cn("whitespace-nowrap t-figure text-figure", tone === "win" ? "text-win" : tone === "loss" ? "text-loss" : tone === "muted" ? "text-muted" : "text-ink")}>{value}</span>
    </span>
  );
}

export type KeyTile = { label: string; value: React.ReactNode; sub?: React.ReactNode; title?: string };

/** Grey key tiles in one row, 4px apart, the row's outer corners rounded: a caps label over an 18px bold value. */
export function KeyTiles({ items, className }: { items: KeyTile[]; className?: string }) {
  return (
    <dl className={cn("grid auto-cols-fr grid-flow-col gap-1 overflow-hidden rounded-bcard", className)}>
      {items.map((it) => (
        <div key={it.label} title={it.title} className="flex min-h-12 min-w-0 flex-col items-center justify-center bg-sunken px-1 py-1.5 text-center">
          {/* the caps label wraps to a second line instead of clipping ("WAIVER / BUDGET" in a 4-up row at 360px); the
              figure keeps to the tile's foot (mt-auto), so a row's figures stay on one line when one label wraps */}
          <dt className="max-w-full t-label text-muted [text-wrap:balance]">{it.label}</dt>
          <dd className="mt-auto max-w-full truncate t-figure text-figure text-ink">{it.value}</dd>
          {it.sub != null && <dd className="max-w-full truncate text-footnote text-muted">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A flat list: rows on the page with full-width hairlines between them (no card). */
export function FlatList({ children, className, as: Tag = "ul" }: { children: React.ReactNode; className?: string; as?: "ul" | "ol" }) {
  return <Tag className={cn("[&>li+li]:border-t [&>li+li]:border-line", className)}>{children}</Tag>;
}

/**
 * The v4 list row: a 40px disc (team logo, avatar, glyph) · a bold title (YOU tag / a caps `tag` after it) over one
 * grey line · number columns at the right · a chevron for links. 64px tall; `wrap` lets the title run to two lines.
 */
export function DiscRow({
  href,
  lead,
  title,
  sub,
  mine,
  tag,
  right,
  chevron,
  wrap,
  className,
  titleText,
}: {
  href?: string;
  lead?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  mine?: boolean;
  /** a caps tag after the title ("NO MANAGER") */
  tag?: React.ReactNode;
  right?: React.ReactNode;
  chevron?: boolean;
  wrap?: boolean;
  className?: string;
  titleText?: string;
}) {
  const inner = (
    <>
      {lead && <span className="flex shrink-0 items-center">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline">
          <span className={cn("min-w-0 text-subhead font-bold text-ink", wrap ? "line-clamp-2 [text-wrap:pretty]" : "truncate")} title={titleText ?? (typeof title === "string" ? title : undefined)}>
            {title}
          </span>
          {mine && <YouTag />}
          {tag && <span className="ml-1.5 shrink-0 whitespace-nowrap t-label text-muted">{tag}</span>}
        </span>
        {sub != null && sub !== false && sub !== "" && <span className={cn("mt-0.5 block text-footnote text-muted", wrap ? "line-clamp-2" : "truncate")}>{sub}</span>}
      </span>
      {right != null && <span className="flex shrink-0 items-center gap-3">{right}</span>}
      {chevron && href && <Icon name="chevronRight" size={13} className="-mr-0.5 shrink-0 text-faint" />}
    </>
  );
  const cls = cn("flex min-h-16 items-center gap-3 py-2.5", className);
  return href ? (
    <Link href={href} className={cn(cls, "-mx-4 px-4 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken")}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** A 40px grey disc with a glyph (the Champions trophy, an award). */
export function GlyphDisc({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted [&>svg]:h-5 [&>svg]:w-5", className)}>{children}</span>;
}

/** W / L / T pill — the kit's ResultPill with an accessible name. */
export function ResultPill({ result, className }: { result: "W" | "L" | "T"; className?: string }) {
  return (
    <span role="img" aria-label={result === "W" ? "Win" : result === "L" ? "Loss" : "Tie"} className="inline-flex">
      <KitResultPill result={result} className={className} />
    </span>
  );
}

export interface ManagerLike {
  userId: string | null;
  name: string;
  avatarUrl: string | null;
  team?: { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string } | null;
  /** the first name in front of the team name when this "manager" is an unowned team (no user): see ManagerIdentity */
  firstName?: string | null;
}

/**
 * A manager's name. An identity without a user is an unowned team standing in for its manager (its `name` is the team
 * name), so it reads as a team name: the kit's TeamName, with the manager to invite's first name in front when the
 * league import set one (docs/DESIGN.md §4.4). `className` sizes either.
 */
export function ManagerName({ m, className }: { m: ManagerLike; className?: string }) {
  if (!m.userId && m.team) return <TeamName team={{ id: m.team.id, name: m.name }} manager={m.firstName} title={m.name} className={className} />;
  return (
    <span className={className} title={m.name}>
      {m.name}
    </span>
  );
}

/** Avatar + name (+ team) that links to the manager profile when the manager is known. An open team (no manager)
 *  is named once — its logo, the team name and an OPEN TEAM tag — with `openLine` (its former manager, or "No
 *  manager") as the grey line (I-173), not its name twice. */
export function ManagerChip({
  m,
  size = 28,
  showTeam = true,
  openLine,
  className,
}: {
  m: ManagerLike;
  size?: number;
  showTeam?: boolean;
  /** an open team's grey line: "Former manager: Sam" or "No manager" */
  openLine?: string | null;
  className?: string;
}) {
  const open = !m.userId && m.team ? m.team : null;
  const inner = open ? (
    <>
      <TeamLogo team={open} size={size >= 32 ? 32 : 24} round className="shrink-0" />
      <span className="min-w-0">
        <span className="flex min-w-0 items-baseline">
          <ManagerName m={m} className="truncate font-bold text-ink" />
          <span className="ml-1.5 shrink-0 whitespace-nowrap t-label text-muted">Open Team</span>
        </span>
        {showTeam && openLine && <span className="block truncate text-footnote text-muted">{openLine}</span>}
      </span>
    </>
  ) : (
    <>
      <Avatar name={m.name} src={m.avatarUrl} size={size} />
      <span className="min-w-0">
        <ManagerName m={m} className="block truncate font-bold text-ink" />
        {showTeam && m.team && m.userId && (
          <span className="flex min-w-0 items-center gap-1.5 text-footnote text-muted" title={m.team.name}>
            <TeamLogo team={m.team} size={16} round className="shrink-0" /> <span className="truncate">{m.team.name}</span>
          </span>
        )}
      </span>
    </>
  );
  return m.userId ? (
    <Link href={`/managers/${m.userId}`} className={cn("flex min-h-8 min-w-0 items-center gap-2 hover:[&_span.block]:underline", className)}>
      {inner}
    </Link>
  ) : (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>{inner}</span>
  );
}

export function pct3(p: number) {
  return p.toFixed(3).replace(/^0/, "");
}

export function signed(n: number, d = 1) {
  const v = n.toFixed(d);
  return n > 0 ? `+${v}` : v;
}

/** In-page jump chips for long pages (v4 chip row): one row of grey chips that scrolls sideways on phones. */
export function SectionNav({ items, className }: { items: { id: string; label: string }[]; className?: string }) {
  return (
    <div className={cn("-mx-4 mb-4 min-w-0", className)}>
      <ScrollRow as="nav" snap={false} aria-label="On this page" className="-my-1.5 gap-1 px-4 py-1.5">
        {items.map((i) => (
          <a key={i.id} href={`#${i.id}`} className={chipClass(false, "md")}>
            {i.label}
          </a>
        ))}
      </ScrollRow>
    </div>
  );
}

/**
 * A list row that expands in place (server-safe <details>, the Standings pattern): the summary is the row (≥56px,
 * chevron on the right), the body renders below on a sunken band — use it for the columns a phone can't show.
 */
export function ExpandRow({ summary, children, mine: _mine, className }: { summary: React.ReactNode; children: React.ReactNode; /** kept for older callers: show the YOU tag in the summary instead */ mine?: boolean; className?: string }) {
  return (
    <li>
      <details className="group">
        <summary
          className={cn(
            "-mx-4 flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken [&::-webkit-details-marker]:hidden",
            className,
          )}
        >
          {summary}
          <Icon name="chevronDown" size={12} className="shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" />
        </summary>
        <div className="mb-2 rounded-md bg-sunken px-4 py-3">{children}</div>
      </details>
    </li>
  );
}
