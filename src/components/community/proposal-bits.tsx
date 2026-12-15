// Server-safe pieces for the rule suggestion board: the status pill, the category word and the league vote bar.
import { Badge } from "@/components/ui/core";
import { STATUS_META, categoryLabel, type ProposalStatus, type Tally } from "@/lib/proposals/logic";
import { cn } from "@/lib/utils";

type StatusTone = "brand" | "warn" | "win" | "loss" | "faint";
const STATUS_TONE: Record<ProposalStatus, StatusTone> = { OPEN: "warn", VOTING: "brand", ADOPTED: "win", REJECTED: "loss", TABLED: "faint", WITHDRAWN: "faint" };

/** The proposal's state as a status pill (a coloured dot and the caps word): an open league vote is the blue one. */
export function StatusBadge({ status, ended, className }: { status: string; ended?: boolean; className?: string }) {
  const meta = STATUS_META[status as ProposalStatus] ?? { label: status, hint: undefined };
  const tone: StatusTone = ended ? "warn" : (STATUS_TONE[status as ProposalStatus] ?? "faint");
  return (
    <Badge variant="status" tone={tone} className={className} title={meta.hint}>
      {ended ? "Vote Closed" : meta.label}
    </Badge>
  );
}

// Title Case category names for chips, selects and rows ("Waivers", never the budget's old initials)
const CATEGORY_TITLE: Record<string, string> = {
  SCORING: "Scoring",
  ROSTER: "Roster",
  TRADES: "Trades",
  WAIVERS: "Waivers",
  PLAYOFFS: "Playoffs",
  DRAFT: "Draft",
  KEEPERS: "Keepers & Contracts",
  CAP: "Salary Cap",
  GENERAL: "General",
  FUN: "Fun & Side Bets",
};

export function categoryTitle(category: string): string {
  return CATEGORY_TITLE[category] ?? categoryLabel(category);
}

/** The category as a quiet grey word (it sits after the status pill). */
export function CategoryBadge({ category, className }: { category: string; className?: string }) {
  return <span className={cn("whitespace-nowrap text-footnote text-muted", className)}>{categoryTitle(category)}</span>;
}

/** Support (green) and oppose (red) as shares of the whole league, with the pass threshold marked. The legend's middle
 *  word is the turnout ("6 of 11 Voted"), or, with `passVotes`, the pass line ("Pass: 8 Support") where the page states
 *  the turnout once already (the proposal page's League Vote bar, I-171). */
export function VoteBar({
  tally,
  thresholdPercent,
  passVotes,
  className,
  showLegend = true,
}: {
  tally: Tally;
  thresholdPercent: number;
  passVotes?: number;
  className?: string;
  showLegend?: boolean;
}) {
  const s = Math.round(tally.leagueSupport * 100);
  const o = Math.round(tally.leagueOppose * 100);
  return (
    <div className={className}>
      <div className="relative h-1.5 rounded-full bg-meter" role="img" aria-label={`${s}% of the league supports, ${o}% opposes; ${thresholdPercent}% support needed`}>
        <div className="absolute inset-y-0 left-0 overflow-hidden rounded-l-full bg-win-bar" style={{ width: `${s}%` }} />
        <div className="absolute inset-y-0 right-0 overflow-hidden rounded-r-full bg-loss" style={{ width: `${o}%` }} />
        <div className="absolute -inset-y-1 w-0.5 rounded-2xs bg-ink" style={{ left: `calc(${Math.min(100, thresholdPercent)}% - 1px)` }} title={`${thresholdPercent}% needed to pass`} />
      </div>
      {showLegend && (
        <div className="numeral mt-1 flex items-center justify-between gap-2 text-footnote text-muted">
          <span className={cn(tally.support > 0 && "font-bold text-win")}>{s}% Support</span>
          <span className="text-center">{passVotes != null ? `Pass: ${passVotes} Support` : `${tally.cast} of ${tally.managers} Voted`}</span>
          <span className={cn("text-right", tally.oppose > 0 && "font-bold text-loss")}>{o}% Oppose</span>
        </div>
      )}
    </div>
  );
}
