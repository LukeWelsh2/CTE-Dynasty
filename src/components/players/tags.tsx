// Small presentational pieces shared by the players table, quick card, profile, news and injury pages.
// No client hooks and no server-only imports: usable from server and client components.
import Link from "next/link";
import { Newspaper } from "lucide-react";
import { Badge, TeamLogo, TeamName } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { cn, timeAgo } from "@/lib/utils";

export interface OwnerTagTeam {
  teamId: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  isMine: boolean;
  /** the team's manager first name (managerFirstName, @/lib/manager-label; null = none) */
  manager?: string | null;
}

/**
 * Fantasy owner: team logo + abbreviation (the tooltip, or `full`, names the team with its manager's first name:
 * "Avery - Gridiron Gang", docs/DESIGN.md §4.4), "FA", or "W (Wed)" for players on waivers
 */
export function OwnerTag({
  owner,
  waiver,
  className,
  full,
  compact,
}: {
  owner: OwnerTagTeam | null;
  waiver?: { processAtLabel?: string | null; weekday?: string | null; reason?: string } | null;
  className?: string;
  full?: boolean;
  /** phone rows: "W Wed" instead of "W (Wed)" */
  compact?: boolean;
}) {
  if (owner)
    return (
      <Link
        href={owner.isMine ? "/team" : `/teams/${owner.teamId}`}
        title={teamLabel(owner.name, owner.manager)}
        className={cn("inline-flex min-w-0 items-center gap-1.5 font-semibold text-ink hover:underline", owner.isMine && "text-accent", className)}
      >
        <TeamLogo team={{ name: owner.name, abbrev: owner.abbrev, logoUrl: owner.logoUrl, primaryColor: owner.primaryColor, secondaryColor: owner.secondaryColor }} size={18} />
        {full ? (
          <TeamName team={{ id: owner.teamId, name: owner.name }} manager={owner.manager} className="text-footnote font-semibold" />
        ) : (
          <span className="truncate text-footnote font-semibold">{owner.abbrev}</span>
        )}
      </Link>
    );
  if (waiver)
    return (
      <Badge tone="amber" className={cn(compact && "px-1.5 tracking-normal", className)} title={`${waiver.reason ? `${waiver.reason}. ` : ""}${waiver.processAtLabel ? `Claims process ${waiver.processAtLabel}` : ""}`}>
        W{waiver.weekday ? (compact ? ` ${waiver.weekday}` : ` (${waiver.weekday})`) : ""}
      </Badge>
    );
  // a free agent: "FA" in the owner words' label face (I-007)
  return (
    <span title="Free agent" className={cn("font-voice text-label uppercase tracking-label text-muted", className)}>
      FA
    </span>
  );
}

/** Recent news indicator (the Roster pattern's news icon) linking to the player's news tab; 28px hit area. `tz`: the
 *  league time zone (an older story's date in the tooltip). */
export function NewsDot({ playerId, news, tz, className }: { playerId: string; news: { headline: string; publishedAt: string } | null; tz?: string; className?: string }) {
  if (!news) return null;
  return (
    <Link
      href={`/players/${playerId}?tab=news`}
      title={`${news.headline} (${timeAgo(news.publishedAt, tz)})`}
      aria-label={`Recent news: ${news.headline}`}
      className={cn("-m-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-news hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", className)}
    >
      <Newspaper size={14} aria-hidden />
    </Link>
  );
}

/** Phone rows: "Sun 1:00 PM" → "Sun 1pm", "Thu 8:20 PM" → "Thu 8:20pm" (any other text passes through) */
export function shortKickoff(s: string): string {
  return s.replace(/:00\s?([AP]M)/, "$1").replace(/\s?([AP]M)\b/, (_, m: string) => m.toLowerCase());
}

/** Opponent + kickoff / live status / final result */
export function GameCell({ game, bye, kickoffLabel }: { game: { label: string; state: string; statusDetail: string | null; result: string | null } | null; bye?: boolean; kickoffLabel?: string | null }) {
  if (!game) return <span className="text-footnote font-semibold text-muted">{bye ? "BYE" : "—"}</span>;
  const win = game.result?.startsWith("W");
  const loss = game.result?.startsWith("L");
  return (
    <span className="block whitespace-nowrap leading-tight">
      <span className="text-footnote font-semibold">{game.label}</span>
      <span
        className={cn(
          "block text-footnote",
          game.state === "in" ? "font-bold text-live" : game.state === "post" ? (win ? "text-win" : loss ? "text-loss" : "text-muted") : "text-muted",
        )}
      >
        {game.state === "post" ? (game.result ?? "Final") : game.state === "in" ? (game.statusDetail ?? "Live") : (kickoffLabel ?? game.statusDetail ?? "")}
      </span>
    </span>
  );
}

const CATEGORY_TONES: Record<string, "red" | "brand" | "purple" | "neutral"> = { INJURY: "red", NEWS: "brand", ANALYSIS: "purple", TRANSACTION: "neutral" };

const CATEGORY_WORDS: Record<string, string> = { INJURY: "Injury", NEWS: "News", ANALYSIS: "Analysis", TRANSACTION: "Transaction" };

export function CategoryBadge({ category }: { category: string }) {
  // Title Case written out (a stored category we don't know keeps its first letter up)
  const word = CATEGORY_WORDS[category] ?? `${category.charAt(0)}${category.slice(1).toLowerCase()}`;
  return <Badge tone={CATEGORY_TONES[category] ?? "neutral"}>{word}</Badge>;
}

/** Practice participation chip (DNP / LP / FP) */
export function PracticeTag({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted">—</span>;
  const v = value.toUpperCase();
  const tone = v.startsWith("DNP") || v.includes("DID NOT") ? "red" : v.startsWith("LP") || v.includes("LIMITED") ? "amber" : v.startsWith("FP") || v.includes("FULL") ? "green" : "neutral";
  return <Badge tone={tone}>{value}</Badge>;
}
