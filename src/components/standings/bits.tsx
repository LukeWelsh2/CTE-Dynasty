// Small server-safe building blocks shared by the standings, power rankings and playoff pages (Press Box).
//
// Exports used outside this file: StandingsTabs (every standings page), fmtProb, fmtWhen, MarkerLegend (the Playoff
// Bracket page), and the ranked-row grammar RankRow + NumCol / NumHead + ClinchTag (Playoff Race, Power Rankings,
// Championship Odds). Records come from record() in @/lib/utils (an en dash).
import Link from "next/link";
import { TabLinks, TeamLogo, TeamName } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { MARKER_INFO, type Marker } from "@/lib/sim/clinch";
import { cn } from "@/lib/utils";

export type StandingsTab = "standings" | "breakdown" | "power" | "playoffs";

/**
 * The standings family's sibling pages as the page's tab strip (TabLinks, the underline strip): Standings · Breakdown
 * · Power · Bracket, directly under the page name (PageHeader `nav`). Power only when the league shows power rankings
 * (`settings.standings.showPowerRankings`). The playoff odds (/playoffs?view=odds) are a view of the Bracket tab.
 * The four labels run one character over segmentedFits' budget, so the strip keeps the tabs' own widths (335px):
 * below 375px the tabs take 10px side padding instead of 12 (319px), so all four fit a 360px phone without scrolling.
 */
export function StandingsTabs({ active, showPower = true, className }: { active: StandingsTab; showPower?: boolean; className?: string }) {
  const tabs: { key: StandingsTab; label: string; href: string }[] = [
    { key: "standings", label: "Standings", href: "/standings" },
    { key: "breakdown", label: "Breakdown", href: "/standings/breakdown" },
    ...(showPower ? [{ key: "power" as const, label: "Power", href: "/standings/power" }] : []),
    { key: "playoffs", label: "Bracket", href: "/playoffs" },
  ];
  return <TabLinks tabs={tabs} active={active} ariaLabel="Standings pages" className={cn("mb-0 max-[374px]:[&_.segmented-item]:px-2.5", className)} />;
}

const TAG_WORDS: Record<Marker, string> = { z: "Bye Clinched", y: "Clinched", x: "Clinched", e: "Eliminated" };

/** The row sub-line's clinch tag (inline caps in the line, untracked): CLINCHED / BYE CLINCHED in green, ELIMINATED in grey. */
export function ClinchTag({ marker, className }: { marker: Marker | null | undefined; className?: string }) {
  if (!marker) return null;
  return (
    <span title={MARKER_INFO[marker].description} className={cn("font-voice text-label uppercase", marker === "e" ? "text-muted" : "text-win", className)}>
      {TAG_WORDS[marker]}
    </span>
  );
}

// NumCol / NumHead / numColWidth live in the kit (@/components/ui/viz, via ./core) so every ranked list shares one
// readout column (P5.13); re-exported here for the standings callers.
export { NumCol, NumHead, numColWidth } from "@/components/ui/core";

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
        <span className="t-figure min-w-6 shrink-0 text-right text-rank text-ink">{rank}</span>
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

// clinch markers are quiet letter chips (green = in, grey = out; both pass AA); the meaning is in the title / legend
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
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-footnote text-muted">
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
          <span className={cn("block h-full rounded-full", decided === "clinched" ? "bg-win" : "bg-accent")} style={{ width: `${width}%` }} />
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
            className={cn("truncate font-semibold hover:underline", mine ? "text-accent" : "text-ink", compact ? "max-w-[120px] sm:max-w-[220px]" : "max-w-[150px] sm:max-w-[240px]")}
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
        {owner !== undefined && <span className="block truncate text-footnote text-muted">{owner ?? "No manager"}</span>}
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
