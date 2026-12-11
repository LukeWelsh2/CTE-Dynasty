// Small server-safe building blocks shared by the standings, power rankings and playoff pages (v4).
//
// Exports used outside this package (props frozen): fmtProb, fmtWhen, MarkerLegend (the Playoff Bracket page), and for
// the League hub: RankRow + NumCol + ClinchTag (the Standings / Playoff Race row grammar), rec (an en-dash record).
import Link from "next/link";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Chip, SegmentedLinks, TeamLogo, TeamName } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { MARKER_INFO, type Marker } from "@/lib/sim/clinch";
import { cn } from "@/lib/utils";

export type StandingsTab = "standings" | "breakdown" | "power" | "playoffs";

/**
 * The Standings pages' sibling links as the kit chip row (Standings · Breakdown · Power · Bracket), the current page
 * blue. Power only when the league shows power rankings (`settings.standings.showPowerRankings`).
 */
export function StandingsTabs({ active, showPower = true, className }: { active: StandingsTab; showPower?: boolean; className?: string }) {
  // short words so the four chips fit a 375px phone without scrolling (the full name is the chip's title)
  const tabs: { key: StandingsTab; label: string; title: string; href: string }[] = [
    { key: "standings", label: "Standings", title: "Standings", href: "/standings" },
    { key: "breakdown", label: "Breakdown", title: "Standings Breakdown", href: "/standings/breakdown" },
    ...(showPower ? [{ key: "power" as const, label: "Power", title: "Power Rankings", href: "/standings/power" }] : []),
    { key: "playoffs", label: "Bracket", title: "Playoff Bracket", href: "/playoffs" },
  ];
  return (
    <ScrollRow as="nav" aria-label="Standings pages" className={cn("-mx-4 -my-1.5 scroll-px-4 gap-2 px-4 py-1.5 sm:mx-0 sm:scroll-px-0 sm:px-0", className)}>
      {tabs.map((t) => (
        <Chip key={t.key} href={t.href} active={t.key === active} title={t.title}>
          {t.label}
        </Chip>
      ))}
    </ScrollRow>
  );
}

/** A record with an en dash: "9–2", "6–5–1". */
export const rec = (w: number, l: number, t = 0) => (t ? `${w}–${l}–${t}` : `${w}–${l}`);

const TAG_WORDS: Record<Marker, string> = { z: "Bye Clinched", y: "Clinched", x: "Clinched", e: "Eliminated" };

/** The row sub-line's clinch tag (label face, caps): CLINCHED / BYE CLINCHED in green, ELIMINATED in grey. */
export function ClinchTag({ marker, className }: { marker: Marker | null | undefined; className?: string }) {
  if (!marker) return null;
  return (
    <span title={MARKER_INFO[marker].description} className={cn("font-label text-label uppercase", marker === "e" ? "text-muted" : "text-win", className)}>
      {TAG_WORDS[marker]}
    </span>
  );
}

/** One label-over-value column of a list row (48 wide; 44 under 375, 40 under 340), so every row keeps one column edge. */
export function NumCol({ label, value, none, wide, title }: { label: string; value: React.ReactNode; none?: boolean; wide?: boolean; title?: string }) {
  return (
    <span title={title} className={cn("flex shrink-0 flex-col items-end justify-center text-right", wide ? "min-w-14 max-[374px]:min-w-12" : "w-12 max-[374px]:w-11 max-[339px]:w-10")}>
      <span className="whitespace-nowrap font-label text-label uppercase text-muted">{label}</span>
      <span className={cn("numeral whitespace-nowrap text-headline", none ? "text-muted" : "text-ink")}>{value}</span>
    </span>
  );
}

export interface RankRowTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

/**
 * A ranked team row (the Standings and Playoff Race grammar; REF 51/52): rank · 40px disc · name (+ YOU) over one grey
 * sub-line · label-over-value columns. 64 tall; the whole row opens the team (yours: /team). `rank` may be a seed label.
 */
export function RankRow({
  rank,
  team,
  manager,
  mine,
  sub,
  cols,
  label,
  title,
  className,
}: {
  rank: React.ReactNode;
  team: RankRowTeam;
  /** the manager's first name before the team name ("Avery - Gridiron Gang"); null = none; default: the league map */
  manager?: string | null;
  mine: boolean;
  /** the grey sub-line (tags · manager · streak) */
  sub?: React.ReactNode;
  /** the right columns (NumCol) */
  cols?: React.ReactNode;
  /** accessible name of the row link */
  label?: string;
  /** hover note (a tie note) */
  title?: string;
  /** on the <li> (a hairline above it, …) */
  className?: string;
}) {
  return (
    <li className={className}>
      <Link
        href={mine ? "/team" : `/teams/${team.id}`}
        aria-label={label}
        title={title}
        className="flex min-h-16 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
      >
        <span className="numeral min-w-5 shrink-0 text-right text-headline text-muted">{rank}</span>
        <TeamLogo team={team} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center">
            <TeamName team={team} manager={manager} className="text-headline text-ink" />
            {mine && <YouTag />}
          </span>
          {sub != null && sub !== "" && <span className="mt-0.5 block truncate text-footnote text-muted">{sub}</span>}
        </span>
        {cols && <span className="flex shrink-0">{cols}</span>}
      </Link>
    </li>
  );
}

/** Flat rows with full-bleed hairlines between them (none above the first or below the last). */
export const ROWS = "[&>li+li]:border-t [&>li+li]:border-line";

/** Segmented control built from links (server friendly) — the kit's SegmentedLinks under the old name. */
export function SegmentLinks({ items, active, label, full }: { items: { key: string; label: string; href: string }[]; active: string; label: string; full?: boolean }) {
  return <SegmentedLinks options={items} active={active} ariaLabel={label} full={full} scroll={false} />;
}

// v3: clinch markers are quiet letter chips (green = in, grey = out); the meaning is in the title / legend
const MARKER_TONE: Record<Marker, string> = {
  z: "bg-win/10 text-win",
  y: "bg-win/10 text-win",
  x: "bg-win/10 text-win",
  e: "bg-ink/[0.06] text-muted",
};

export function ClinchBadge({ marker, className }: { marker: Marker | null | undefined; className?: string }) {
  if (!marker) return null;
  return (
    <span
      title={MARKER_INFO[marker].description}
      aria-label={MARKER_INFO[marker].description}
      className={cn("inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-badge font-bold leading-none", MARKER_TONE[marker], className)}
    >
      {marker}
    </span>
  );
}

export function MarkerLegend({ markers }: { markers?: Marker[] }) {
  const list = markers ?? (["x", "y", "z", "e"] as Marker[]);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
      {list.map((m) => (
        <li key={m} className="inline-flex items-center gap-1.5">
          <ClinchBadge marker={m} />
          {MARKER_INFO[m].description}
        </li>
      ))}
    </ul>
  );
}

export function LastFive({ results, className }: { results: ("W" | "L" | "T")[]; className?: string }) {
  if (!results.length) return <span className="text-muted">—</span>;
  const text = results.join(" ");
  return (
    <span className={cn("numeral inline-flex items-center gap-[3px] font-bold", className)} title={`Last ${results.length}: ${text}`}>
      <span className="sr-only">Last {results.length}: {text}</span>
      {results.map((r, i) => (
        <span key={i} aria-hidden className={cn("inline-block w-[1.05em] text-center", r === "W" ? "text-win" : r === "L" ? "text-loss" : "text-muted")}>
          {r}
        </span>
      ))}
    </span>
  );
}

export function Streak({ value }: { value: string }) {
  if (!value) return <span className="text-muted">—</span>;
  const w = value.startsWith("W");
  const l = value.startsWith("L");
  return <span className={cn("font-semibold tabular-nums", w && "text-win", l && "text-loss")}>{value}</span>;
}

export function Movement({ delta, className }: { delta: number | null; className?: string }) {
  if (delta === null) return <span className={cn("text-badge text-muted", className)}>new</span>;
  if (delta === 0)
    return (
      <span className={cn("inline-flex items-center text-muted", className)} title="No change">
        <Minus size={12} aria-hidden />
        <span className="sr-only">No change</span>
      </span>
    );
  const up = delta > 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-bold tabular-nums", up ? "text-win" : "text-loss", className)} title={`${up ? "Up" : "Down"} ${Math.abs(delta)}`}>
      {up ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />}
      {Math.abs(delta)}
      <span className="sr-only">{up ? "up" : "down"}</span>
    </span>
  );
}

/** Probability text: whole percents, "<1%" / ">99%" unless mathematically decided. */
export function fmtProb(p: number | null | undefined, decided?: "clinched" | "eliminated" | null): string {
  if (decided === "clinched") return "100%";
  if (decided === "eliminated") return "0%";
  if (p === null || p === undefined || Number.isNaN(p)) return "—";
  if (p >= 0.995) return ">99%";
  if (p < 0.005) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export function OddsCell({ p, decided, delta, showBar = true }: { p: number | null | undefined; decided?: "clinched" | "eliminated" | null; delta?: number | null; showBar?: boolean }) {
  const text = fmtProb(p, decided);
  const width = decided === "clinched" ? 100 : decided === "eliminated" ? 0 : Math.round((p ?? 0) * 100);
  const d = delta !== null && delta !== undefined && Math.abs(delta) >= 0.005 ? Math.round(delta * 100) : 0;
  return (
    <span className="inline-flex min-w-[64px] flex-col items-end gap-0.5">
      <span className="inline-flex items-baseline gap-1">
        {d !== 0 && (
          <span className={cn("text-badge font-semibold tabular-nums", d > 0 ? "text-win" : "text-loss")} title="Change since last week">
            {d > 0 ? "▲" : "▼"}
            {Math.abs(d)}
          </span>
        )}
        <span className={cn("font-semibold tabular-nums", decided === "clinched" && "text-win", (decided === "eliminated" || text === "<1%") && "text-muted")}>{text}</span>
      </span>
      {showBar && p !== null && p !== undefined && (
        <span className="h-1 w-14 overflow-hidden rounded-full bg-sunken" aria-hidden>
          <span className={cn("block h-full rounded-full", decided === "clinched" ? "bg-win" : "bg-brand-600 dark:bg-brand-400")} style={{ width: `${width}%` }} />
        </span>
      )}
    </span>
  );
}

export interface TeamCellTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

export function TeamCell({
  team,
  manager,
  owner,
  myTeamId,
  marker,
  seed,
  seedLabel,
  byeSeed,
  size = 28,
  compact,
}: {
  team: TeamCellTeam;
  /** the manager's first name before the team name; null = none; default: the league map (none when `owner` is shown) */
  manager?: string | null;
  /** the manager line under the name (its full name; null = "No manager"): the first name is then not repeated */
  owner?: string | null;
  myTeamId?: string | null;
  marker?: Marker | null;
  seed?: number | null;
  /** shown instead of "#seed" (conference playoffs: "N1") */
  seedLabel?: string | null;
  byeSeed?: boolean;
  size?: number;
  compact?: boolean;
}) {
  const mine = team.id === myTeamId;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TeamLogo team={team} size={size} />
      <span className="min-w-0">
        <span className="flex min-w-0 items-center gap-1">
          <Link
            href={mine ? "/team" : `/teams/${team.id}`}
            className={cn("truncate font-semibold hover:underline", mine ? "text-brand-600 dark:text-brand-400" : "text-ink", compact ? "max-w-[120px] sm:max-w-[220px]" : "max-w-[150px] sm:max-w-[240px]")}
          >
            <TeamName team={team} manager={manager !== undefined ? manager : owner !== undefined ? null : undefined} />
          </Link>
          <ClinchBadge marker={marker} />
          {seed ? (
            <span
              title={seedLabel ? `Seed ${seedLabel} if the season ended today` : byeSeed ? `Seed ${seed} (first-round bye) if the season ended today` : `Seed ${seed} if the season ended today`}
              className={cn("inline-flex h-4 items-center rounded px-1 text-badge font-semibold leading-none", byeSeed ? "bg-ink/[0.08] text-ink" : "bg-ink/[0.05] text-muted")}
            >
              {seedLabel ?? `#${seed}`}
            </span>
          ) : null}
        </span>
        {owner !== undefined && <span className="block truncate text-xs leading-tight text-muted">{owner ?? "No manager"}</span>}
      </span>
    </span>
  );
}



/** "Nov 24, 6:00 AM" in the league timezone. */
export function fmtWhen(d: Date | string, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(d));
  } catch {
    return new Date(d).toLocaleString();
  }
}
