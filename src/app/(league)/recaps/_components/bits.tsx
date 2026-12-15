// Small presentational pieces shared by the recap archive and week pages (server-safe).
import Link from "next/link";
import { ArrowDown, ArrowUp, Armchair, CloudRain, Clover, Flame, Lightbulb, Minus, Swords, ThumbsDown, Trophy, Waves } from "lucide-react";
import { InfoButton, TeamLogo, TeamName as KitTeamName } from "@/components/ui/core";
import { cn, dashRecords } from "@/lib/utils";
import { fmtNum } from "@/lib/recap/compute";
import { recapTeamManager, type AwardKey, type RecapTeam } from "@/lib/recap/types";
import { teamLabel } from "@/lib/manager-label";

export function pts(n: number, decimals: number) {
  return fmtNum(n, decimals);
}

export function pctText(p: number) {
  return `${Math.round(p * 100)}%`;
}

export function fmtWhen(iso: string | Date | null | undefined, tz: string, withTime = true): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}), timeZone: tz }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString("en-US");
  }
}

export const UNKNOWN_TEAM: RecapTeam = { id: "", name: "Unknown team", abbrev: "?", logoUrl: null, primaryColor: "#1f3fa1", secondaryColor: "#f5b301", owner: null, record: null, rank: null };

export function teamOf(teams: Record<string, RecapTeam>, id: string | null | undefined): RecapTeam {
  return (id && teams[id]) || UNKNOWN_TEAM;
}

/** Only #rgb/#rrggbb colors reach inline styles. */
export function safeColor(c: string | null | undefined, fallback = "#1f3fa1"): string {
  return c && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim()) ? c.trim() : fallback;
}

/** The team's disc (the kit TeamLogo sizes its monogram to the disc). */
export function RecapLogo({ team, size = 24, className }: { team: RecapTeam; size?: number; className?: string }) {
  return <TeamLogo team={team} size={size} className={className} />;
}

/** Compact award names for dense lists. */
export const AWARD_SHORT: Record<AwardKey, string> = {
  TOP_SCORE: "Top score",
  LOWEST_SCORE: "Low score",
  BIGGEST_BLOWOUT: "Blowout",
  CLOSEST_GAME: "Closest game",
  BEST_DECISION: "Best call",
  BENCH_BLUNDER: "Bench blunder",
  LUCKIEST_WIN: "Luckiest win",
  UNLUCKIEST_LOSS: "Unlucky loss",
  WAIVER_HERO: "Waiver hero",
};

/**
 * The manager's first name for a recap team: from the recap's own snapshot (the owner when the recap was made), so an
 * old recap keeps that season's manager. None when the snapshot has no owner.
 */
export function recapManager(team: Pick<RecapTeam, "owner" | "manager">): string | null {
  return recapTeamManager(team);
}

/** A recap team: logo + "Avery - Gridiron Gang" (the kit TeamName; with `showRecord` the owner is on the line below, so no prefix). */
export function TeamName({ team, className, logo = 24, showRecord = false }: { team: RecapTeam; className?: string; logo?: number | false; showRecord?: boolean }) {
  const ownerBelow = showRecord && !!team.owner;
  const manager = ownerBelow ? null : recapManager(team);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {logo !== false && <RecapLogo team={team} size={logo} />}
      <span className="min-w-0">
        {team.id ? (
          <Link href={`/teams/${team.id}`} title={teamLabel(team.name, manager)} className="flex min-w-0 font-bold leading-6 text-ink [@media(hover:hover)]:hover:text-brand-600 [@media(hover:hover)]:hover:underline dark:[@media(hover:hover)]:hover:text-brand-400">
            <KitTeamName team={team} manager={manager} />
          </Link>
        ) : (
          <span className="flex min-w-0 font-bold">
            <KitTeamName team={team} manager={manager} />
          </span>
        )}
        {showRecord && (team.record || team.owner) && (
          <span className="block truncate text-footnote text-muted">{[dashRecords(team.record), team.owner].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </span>
  );
}

const AWARD_ICONS: Record<AwardKey, typeof Trophy> = {
  TOP_SCORE: Trophy,
  LOWEST_SCORE: ThumbsDown,
  BIGGEST_BLOWOUT: Flame,
  CLOSEST_GAME: Swords,
  BEST_DECISION: Lightbulb,
  BENCH_BLUNDER: Armchair,
  LUCKIEST_WIN: Clover,
  UNLUCKIEST_LOSS: CloudRain,
  WAIVER_HERO: Waves,
};

// v4: a quiet grey disc; the glyph tells the award. The week's top score keeps the one trophy colour (gold = trophy
// glyphs only); good news green, bad news red, the rest grey.
const AWARD_TONES: Record<AwardKey, string> = {
  TOP_SCORE: "bg-sunken text-gold",
  LOWEST_SCORE: "bg-sunken text-loss",
  BIGGEST_BLOWOUT: "bg-sunken text-muted",
  CLOSEST_GAME: "bg-sunken text-muted",
  BEST_DECISION: "bg-sunken text-win",
  BENCH_BLUNDER: "bg-sunken text-loss",
  LUCKIEST_WIN: "bg-sunken text-win",
  UNLUCKIEST_LOSS: "bg-sunken text-muted",
  WAIVER_HERO: "bg-sunken text-muted",
};

export function AwardIcon({ k, size = 18, className }: { k: AwardKey; size?: number; className?: string }) {
  const Icon = AWARD_ICONS[k] ?? Trophy;
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full", AWARD_TONES[k], className)} style={{ width: size + 14, height: size + 14 }} aria-hidden>
      <Icon size={size} />
    </span>
  );
}

export function MoveArrow({ change, className }: { change: number; className?: string }) {
  if (change > 0)
    return (
      <span className={cn("numeral inline-flex items-center gap-0.5 text-footnote font-bold text-win", className)} title={`Up ${change}`}>
        <ArrowUp size={13} aria-hidden />
        {change}
        <span className="sr-only">places up</span>
      </span>
    );
  if (change < 0)
    return (
      <span className={cn("numeral inline-flex items-center gap-0.5 text-footnote font-bold text-loss", className)} title={`Down ${-change}`}>
        <ArrowDown size={13} aria-hidden />
        {-change}
        <span className="sr-only">places down</span>
      </span>
    );
  return (
    <span className={cn("inline-flex items-center text-muted", className)} title="No change">
      <Minus size={13} aria-hidden />
      <span className="sr-only">no change</span>
    </span>
  );
}

/** Two-color win probability bar (away left, home right). */
export function ProbBar({ left, leftColor, rightColor, className, label }: { left: number; leftColor: string; rightColor: string; className?: string; label: string }) {
  const l = Math.max(2, Math.min(98, Math.round(left * 100)));
  return (
    <div className={cn("flex h-2 w-full overflow-hidden rounded-full bg-sunken", className)} role="img" aria-label={label}>
      <div style={{ width: `${l}%`, background: safeColor(leftColor) }} />
      <div style={{ width: `${100 - l}%`, background: safeColor(rightColor, "#f5b301") }} />
    </div>
  );
}

/** Win-probability line chart for the home team (SVG, 50% guide). */
export function WinProbChart({ series, homeColor, awayColor, homeName, awayName, className }: { series: number[]; homeColor: string; awayColor: string; homeName: string; awayName: string; className?: string }) {
  if (series.length < 2) return null;
  const W = 300;
  const H = 80;
  const pad = 4;
  const x = (i: number) => pad + (i * (W - pad * 2)) / (series.length - 1);
  const y = (p: number) => pad + (1 - p) * (H - pad * 2);
  const d = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const area = `${d} L${x(series.length - 1).toFixed(1)},${y(0.5)} L${x(0).toFixed(1)},${y(0.5)} Z`;
  return (
    <figure className={cn("w-full", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-20 w-full" role="img" aria-label={`Win probability over the week: ${homeName} versus ${awayName}`}>
        <rect x="0" y="0" width={W} height={H / 2} fill={safeColor(homeColor)} opacity="0.07" />
        <rect x="0" y={H / 2} width={W} height={H / 2} fill={safeColor(awayColor, "#f5b301")} opacity="0.07" />
        <line x1={pad} x2={W - pad} y1={y(0.5)} y2={y(0.5)} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 3" />
        <path d={area} fill={safeColor(homeColor)} opacity="0.12" />
        <path d={d} fill="none" stroke={safeColor(homeColor)} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <figcaption className="t-label flex justify-between text-muted">
        <span>Kickoff</span>
        <span>Final</span>
      </figcaption>
    </figure>
  );
}

/** Efficiency bar (0..1) colored by quality. */
export function EffBar({ value, className, compact = false }: { value: number; className?: string; compact?: boolean }) {
  const pctv = Math.round(value * 100);
  const tone = value >= 0.95 ? "bg-win" : value >= 0.85 ? "bg-brand-600" : value >= 0.75 ? "bg-warn" : "bg-loss";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className={cn("h-1.5 w-full min-w-[60px] overflow-hidden rounded-full bg-meter", compact && "hidden sm:block")} aria-hidden>
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(2, pctv)}%` }} />
      </div>
      <span className={cn("numeral shrink-0 text-right text-footnote font-bold", compact ? "w-full sm:w-10" : "w-10")}>{pctv}%</span>
    </div>
  );
}

/** Section title between blocks (the voice head, Title Case written by hand) — explanations in the ⓘ. */
export function SectionTitle({ id, title, subtitle, actions, info }: { id?: string; title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; info?: React.ReactNode }) {
  return (
    <div id={id} className="mb-2 flex scroll-mt-16 items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <h2 className="truncate t-head text-ink">{title}</h2>
          {info && <InfoButton title={title}>{info}</InfoButton>}
        </div>
        {subtitle && <p className="truncate text-footnote text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 pb-0.5">{actions}</div>}
    </div>
  );
}
