// Small presentational pieces shared by team pages (server-safe, no hooks). Theme tokens only (I-129): green / red
// are the win / loss tokens, amber the warn token, and brand blue stays for what can be tapped.
import { Badge, TeamName } from "@/components/ui/core";
import { cn, fmtMoney } from "@/lib/utils";
import type { Difficulty } from "@/lib/team/types";

/**
 * A team page's kicker: the team with its manager's first name in front ("Avery - Gridiron Gang", the kit's TeamName,
 * docs/DESIGN.md §4.4), then the page's other facts in Title Case joined by " · " ("Avery - Gridiron Gang · Week 14").
 * One line: the team name truncates first, so the facts after it stay visible (C8). `lead` goes before the name
 * ("Managing ").
 */
export function TeamSubtitle({ team, parts, lead }: { team: { id: string; name: string }; parts?: (string | null | false | undefined)[]; lead?: string }) {
  const rest = (parts ?? []).filter((p): p is string => !!p);
  return (
    <span className="flex min-w-0 max-w-full items-baseline">
      {lead && <span className="shrink-0 whitespace-pre">{lead}</span>}
      <TeamName team={team} className="min-w-0" />
      {rest.map((p) => (
        <span key={p} className="shrink-0 whitespace-pre">
          {" · "}
          {p}
        </span>
      ))}
    </span>
  );
}

/**
 * A team sub-page's line under the title in commissioner mode (OQ24): the warn status badge, then "Changes are logged"
 * on pages whose actions change the team. The kicker above keeps only the team.
 */
export function CommishMode({ logged = true }: { logged?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge variant="status" tone="warn">
        Commissioner Mode
      </Badge>
      {logged && <span className="text-footnote text-muted">Changes are logged</span>}
    </span>
  );
}

/** A section bar's count ("26 PLAYERS", "4 ROLL OVER"): the number as a readout figure, the word as the caps label
 *  (the kit's BarCount look). Pass the word in Title Case; the label face sets it in caps. */
export function BarCountWord({ n, word }: { n: number; word: string }) {
  return (
    <span className="whitespace-nowrap text-footnote text-muted">
      <b className="t-figure text-figure-md text-ink">{n}</b> <span className="font-voice text-label uppercase">{word}</span>
    </span>
  );
}

// tinted chips from the theme tokens (easy = win green, tough = loss red, average = the grey fill)
const TONE: Record<Difficulty, string> = {
  easy: "bg-win/10 text-win ring-win/20",
  avg: "bg-sunken text-muted ring-line",
  tough: "bg-loss/10 text-loss ring-loss/20",
};

const TONE_LABEL: Record<Difficulty, string> = { easy: "Easy", avg: "Avg", tough: "Tough" };

/** Opponent-rank chip: rank 1 = toughest defense vs the position */
export function DifficultyChip({ rank, of, tone, perGame, showLabel, className }: { rank: number; of: number; tone: Difficulty; perGame?: number; showLabel?: boolean; className?: string }) {
  const title = `${ordinalNum(rank)} of ${of} vs position${perGame !== undefined ? ` · ${perGame.toFixed(1)} fantasy points allowed per game` : ""} (1 = toughest)`;
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-badge font-bold tabular-nums leading-4 ring-1 ring-inset", TONE[tone], className)}>
      {showLabel && <span className="font-voice uppercase tracking-label">{TONE_LABEL[tone]}</span>}
      {rank}
    </span>
  );
}

function ordinalNum(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Horizontal cap meter (the kit's Meter look): committed vs cap, amber past 92%, red when over, dead money hatched in red */
export function CapMeter({ committed, deadMoney, cap, className }: { committed: number; deadMoney: number; cap: number; className?: string }) {
  const pct = cap > 0 ? Math.min(100, (committed / cap) * 100) : 0;
  const deadPct = cap > 0 ? Math.min(pct, (deadMoney / cap) * 100) : 0;
  const over = committed > cap;
  return (
    <div className={cn("w-full", className)}>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-meter" role="meter" aria-label="Salary cap used" aria-valuemin={0} aria-valuemax={cap} aria-valuenow={committed}>
        <div className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out-expo", over ? "bg-loss" : pct > 92 ? "bg-warn" : "bg-accent")} style={{ width: `${pct}%` }} />
        {deadPct > 0 && (
          <div
            className="absolute inset-y-0 left-0 rounded-l-full bg-[repeating-linear-gradient(45deg,rgb(var(--c-loss)/0.9)_0_3px,rgb(var(--c-loss)/0.55)_3px_6px)]"
            style={{ width: `${deadPct}%` }}
            title={`Dead money ${fmtMoney(deadMoney)}`}
          />
        )}
      </div>
    </div>
  );
}

// inline contract tags stay untracked (P1.41): the voice face, 10px caps
const TAG = "inline-flex h-[18px] items-center rounded px-1 font-voice text-badge font-bold uppercase leading-none";
const NEUTRAL = "bg-sunken text-muted";

/** A contract's tags: Ext (already extended), R (rookie deal), Tag (franchise tag) in the neutral grey (caps through the
 *  voice face), and Exp (expiring after this season) as the status pill with the warn dot (S5: the word stays on grey). */
export function ContractBadges({ isRookie, isTagged, isExtended, years, className }: { isRookie: boolean; isTagged: boolean; isExtended?: boolean; years: number | null; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)}>
      {isExtended && (
        <span title="Contract already extended" className={cn(TAG, NEUTRAL)}>
          Ext
        </span>
      )}
      {isRookie && (
        <span title="Rookie contract" className={cn(TAG, NEUTRAL)}>
          R
        </span>
      )}
      {isTagged && (
        <span title="Franchise tag" className={cn(TAG, NEUTRAL)}>
          Tag
        </span>
      )}
      {years !== null && years <= 1 && (
        <Badge variant="status" tone="warn" title="Expiring after this season" className="h-[18px] px-1.5">
          Exp
        </Badge>
      )}
    </span>
  );
}
