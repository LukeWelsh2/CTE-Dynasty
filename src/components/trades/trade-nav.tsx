// Section navigation + league trade-rules strip shared by every trade page, the pure (client-safe) cap wording and
// drop math the trade pages and the accept dialog share, and the rows of the Trade Rules sheet (tradeRulesSheetData).
import { Ban, CalendarClock, Gavel, Lock, Scale, ShieldCheck, Ticket, Timer, DollarSign, Users } from "lucide-react";
import { InfoButton, TabLinks } from "@/components/ui/core";
import type { TradeRulesSummary } from "@/lib/trades/assets";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { TradeWindowInfo } from "@/lib/trades/views";
import { cn, fmtMoney } from "@/lib/utils";

/**
 * The cap chip of the rules strip, as checkTrade applies the cap: over-cap trades must be fixed while
 * trades.requireCapCompliance holds under a blocking cap (requireCapCompliance), only carry a warning while the cap is
 * checked at all (capEnforcement WARN, or BLOCK without trades.requireCapCompliance) and nothing otherwise.
 */
export function tradeCapRuleText(rules: Pick<TradeRulesSummary, "requireCapCompliance" | "capMode" | "capLimit" | "capLimitLabel">): string {
  if (rules.requireCapCompliance && rules.capLimit !== null) return `Must stay under the ${fmtMoney(rules.capLimit)} ${rules.capLimitLabel}`;
  if (rules.capMode !== "OFF" && rules.capLimit !== null) return "Cap is only a warning in trades";
  return "Cap not enforced in trades";
}

/** A drop the accept dialog offers: its cap hit (spotCapHit) and the dead money its release adds this season. */
export interface AcceptDropCap {
  id: string;
  capHit: number;
  deadMoney: number;
  status: string;
}

/**
 * What the drops picked in the accept dialog clear, counted the way the server's checkTrade counts them: each drop takes
 * its cap hit off this season's payroll (an IR player who doesn't count against the cap frees $0, a taxi player only
 * his taxi share) and adds the dead money of his release; only an active player clears an active-roster spot.
 */
export function acceptDropTally(candidates: readonly AcceptDropCap[], dropIds: readonly string[]): { freed: number; activeDrops: number } {
  const picked = candidates.filter((c) => dropIds.includes(c.id));
  return {
    freed: picked.reduce((a, c) => a + c.capHit - c.deadMoney, 0),
    activeDrops: picked.filter((c) => c.status !== "IR" && c.status !== "TAXI").length,
  };
}

export function TradesNav({ active, showBlock, isCommish, counts }: { active: string; showBlock: boolean; isCommish?: boolean; counts?: { received?: number } }) {
  const tabs = [
    { key: "center", label: counts?.received ? `Offers (${counts.received})` : "Offers", href: "/moves?seg=trades" },
    { key: "new", label: "Propose", href: "/trades/new" },
    { key: "calculator", label: "Calculator", href: "/trades/calculator" },
    ...(showBlock ? [{ key: "block", label: "Trade Block", href: "/trades/block" }] : []),
    { key: "history", label: "History", href: "/trades/history" },
    ...(isCommish ? [{ key: "commish", label: "Commissioner Review", href: "/commissioner/trades" }] : []),
  ];
  return <TabLinks tabs={tabs} active={active} />;
}

/**
 * The trading window as one status line (open / closing this week / closed) with every league trade rule behind an ⓘ
 * sheet — the rules are reference material, the window is the one thing a manager needs at a glance.
 */
export function TradeRulesStrip({ rules, className }: { rules: TradeRulesSummary; className?: string }) {
  const review =
    rules.reviewType === "NONE"
      ? "No review"
      : rules.reviewType === "COMMISSIONER"
        ? "Commissioner approval"
        : `League vote · ${rules.vetoVotesRequired} vetoes · ${rules.reviewPeriodHours}h${rules.voteEligibility === "ALL_TEAMS" ? " · every team votes" : ""}`;
  const untradable = [!rules.irTradable && "IR", !rules.taxiTradable && "taxi"].filter(Boolean).join(" and ");
  const windowText = rules.windowOpen ? rules.windowNote ?? "Trading open" : rules.windowReason ?? "Trading closed";
  const urgent = !rules.windowOpen || !!rules.windowNote?.includes("this week");
  const items: { icon: React.ReactNode; label: string; text: string }[] = [
    { icon: <CalendarClock size={15} />, label: "Window", text: windowText },
    { icon: <Gavel size={15} />, label: "Review", text: review },
    { icon: <Timer size={15} />, label: "Offers expire", text: `After ${rules.offerExpirationHours}h` },
    ...(rules.picks && rules.pickSeasons.length ? [{ icon: <Ticket size={15} />, label: "Draft picks", text: `${rules.pickSeasons[0]}–${rules.pickSeasons[rules.pickSeasons.length - 1]} tradable${rules.picksNeedDues ? " once dues are paid" : ""}` }] : []),
    ...(rules.faab ? [{ icon: <DollarSign size={15} />, label: "Waiver Budget", text: "Tradable" }] : []),
    ...(rules.capEnabled ? [{ icon: <ShieldCheck size={15} />, label: "Salary cap", text: tradeCapRuleText(rules) }] : []),
    ...(rules.maxTeams > 2 ? [{ icon: <Users size={15} />, label: "Teams per trade", text: `Up to ${rules.maxTeams}` }] : []),
    ...(rules.tradeBackCooldownDays > 0 ? [{ icon: <Timer size={15} />, label: "Trade-backs", text: `Not for ${rules.tradeBackCooldownDays} days` }] : []),
    ...(rules.maxPlayersPerSide ? [{ icon: <Users size={15} />, label: "Players per side", text: `Max ${rules.maxPlayersPerSide}` }] : []),
    ...(!rules.allowUnbalanced ? [{ icon: <Scale size={15} />, label: "Player counts", text: "Even counts only" }] : []),
    ...(untradable ? [{ icon: <Ban size={15} />, label: "Untradable", text: `${untradable[0].toUpperCase()}${untradable.slice(1)} players` }] : []),
    ...(rules.lockedPlayersPolicy === "BLOCK" ? [{ icon: <Lock size={15} />, label: "Locked players", text: "Players who already played wait for next week" }] : []),
    ...(rules.retainMax > 0 ? [{ icon: <DollarSign size={15} />, label: "Salary retention", text: `Up to ${rules.retainMax}% of a salary` }] : []),
  ];
  return (
    <div className={cn("mb-3 flex min-h-10 items-center gap-2", className)}>
      <span
        title={windowText}
        className={cn(
          "inline-flex min-w-0 items-start gap-2 rounded-xl px-3 py-1.5 text-footnote font-semibold leading-[18px]",
          "bg-sunken",
          !rules.windowOpen ? "text-loss" : urgent ? "text-warn" : "text-ink",
        )}
      >
        <span aria-hidden className={cn("mt-[5px] h-2 w-2 shrink-0 rounded-full", !rules.windowOpen ? "bg-loss" : urgent ? "bg-warn" : "bg-win")} />
        <span className="line-clamp-2 min-w-0">{windowText}</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center text-footnote font-medium text-muted">
        Rules
        <InfoButton title="Trade Rules" label="League trade rules">
          <ul className="divide-y divide-line/70">
            {items.map((it) => (
              <li key={it.label} className="flex min-h-11 items-center gap-3 py-2 text-callout font-normal">
                <span className="shrink-0 text-muted">{it.icon}</span>
                <span className="w-28 shrink-0 text-muted">{it.label}</span>
                <span className="min-w-0 flex-1 text-right font-medium text-ink">{it.text}</span>
              </li>
            ))}
          </ul>
        </InfoButton>
      </span>
    </div>
  );
}

// ───────────────────────────── Trade Rules sheet rows (server-built, serializable) ─────────────────────────────

export interface RuleLineData {
  label: string;
  value: string;
  /** label over the value (long values: the deadline, the reopen week) instead of side by side */
  stack?: boolean;
}

export interface TradeRulesSheetData {
  /** "Trading open" / "Trading closed" */
  subtitle: string;
  /** settings.general.commissionerMessage */
  message: string | null;
  sections: { title: string; value?: { label: string; value: string }; rows: RuleLineData[] }[];
}

function dayText(d: Date, tz: string, withTime = false): string {
  return d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) });
}

/**
 * Every trade rule the league runs, from settings and the phase-aware summary: Calendar (deadline, reopen week, offer
 * expiry), Review (who approves, period, vetoes, voters), Checks (roster limit, cap, picks, budget, counts, locks)
 * and Contracts (length, cap, floor, waiver budget). Built on the server; the sheet only renders it.
 */
export function tradeRulesSheetData(
  rules: TradeRulesSummary,
  win: Pick<TradeWindowInfo, "open" | "reason" | "note" | "deadlineWeek" | "deadlineAt" | "reopen">,
  settings: LeagueSettings,
  week: number,
  now: Date = new Date(),
): TradeRulesSheetData {
  const tz = settings.general.timezone;
  const t = settings.trades;
  const deadline = !t.enabled
    ? "Trading is off"
    : win.deadlineWeek
      ? `End of Week ${win.deadlineWeek}${win.deadlineAt ? ` (${win.deadlineAt.getTime() < now.getTime() ? "passed " : ""}${dayText(win.deadlineAt, tz)})` : ""}`
      : "No deadline";
  const calendar: RuleLineData[] = [
    { label: "Trade deadline", value: deadline, stack: true },
    win.open ? { label: "Trading window", value: win.note ?? "Open", stack: true } : { label: "Trading reopens", value: win.reopen?.label ?? win.reason ?? "Closed", stack: true },
    { label: "Offers expire", value: `After ${rules.offerExpirationHours} hours` },
  ];
  const review: RuleLineData[] =
    rules.reviewType === "NONE"
      ? [{ label: "Review", value: "None: trades process right away" }]
      : rules.reviewType === "COMMISSIONER"
        ? [{ label: "Review", value: "Commissioner approval" }]
        : [
            { label: "Review", value: "League vote" },
            { label: "Review period", value: `${rules.reviewPeriodHours} hours` },
            { label: "Vetoes to block", value: String(rules.vetoVotesRequired) },
            { label: "Who votes", value: rules.voteEligibility === "ALL_TEAMS" ? "Every team" : "Teams not in the trade" },
          ];
  const untradable = [!rules.irTradable && "IR", !rules.taxiTradable && "taxi"].filter(Boolean).join(" and ");
  const checks: RuleLineData[] = [
    { label: "Roster", value: `Up to ${rules.maxActive} active players after the trade` , stack: true },
    ...(rules.capEnabled ? [{ label: "Salary cap", value: tradeCapRuleText(rules), stack: true }] : []),
    ...(rules.picks && rules.pickSeasons.length
      ? [{ label: "Draft picks", value: `${rules.pickSeasons[0]}\u2013${rules.pickSeasons[rules.pickSeasons.length - 1]} tradable${rules.picksNeedDues ? " once dues are paid" : ""}` }]
      : [{ label: "Draft picks", value: "Not tradable" }]),
    ...(rules.lockedPickSeasons?.length ? rules.lockedPickSeasons.map((l) => ({ label: `${l.season} picks`, value: l.reason, stack: true })) : []),
    { label: "Teams per trade", value: rules.maxTeams > 2 ? `Up to ${rules.maxTeams}` : "2" },
    ...(rules.maxPlayersPerSide ? [{ label: "Players per side", value: `Max ${rules.maxPlayersPerSide}` }] : []),
    ...(!rules.allowUnbalanced ? [{ label: "Player counts", value: "Even counts only" }] : []),
    ...(rules.tradeBackCooldownDays > 0 ? [{ label: "Trade-backs", value: `Not for ${rules.tradeBackCooldownDays} days` }] : []),
    ...(untradable ? [{ label: "Untradable", value: `${untradable[0].toUpperCase()}${untradable.slice(1)} players` }] : []),
    ...(rules.lockedPlayersPolicy === "BLOCK" ? [{ label: "Locked players", value: "Players who already played wait for next week", stack: true }] : []),
    ...(rules.retainMax > 0 ? [{ label: "Salary retention", value: `Up to ${rules.retainMax}% of a salary` }] : []),
  ];
  const c = settings.contracts;
  const cap = settings.salaryCap;
  const contracts: RuleLineData[] = [
    { label: "Length", value: c.minYears === c.maxYears ? `${c.maxYears} year${c.maxYears === 1 ? "" : "s"}` : `${c.minYears} to ${c.maxYears} years` },
    ...(cap.enabled
      ? [
          { label: "Salary cap", value: `${fmtMoney(cap.cap)}, ${cap.capType === "SOFT" ? `soft (up to ${fmtMoney(cap.cap + (cap.softCapMaxOverage ?? 0))})` : "hard"}` },
          ...(cap.floor ? [{ label: "Cap floor", value: fmtMoney(cap.floor) }] : []),
        ]
      : [{ label: "Salary cap", value: "None" }]),
    ...(settings.waivers.type === "FAB"
      ? [{ label: "Waiver budget", value: `${rules.faab ? "Tradable" : "Not tradable"} \u00b7 ${fmtMoney(settings.waivers.faabBudget)} to start` }]
      : []),
  ];
  return {
    subtitle: win.open ? "Trading open" : "Trading closed",
    message: settings.general.commissionerMessage?.trim() || null,
    sections: [
      { title: "Calendar", value: { label: "Week", value: String(week) }, rows: calendar },
      { title: "Review", rows: review },
      { title: "Checks", rows: checks },
      { title: "Contracts", value: { label: "Years", value: c.minYears === c.maxYears ? String(c.maxYears) : `${c.minYears}\u2013${c.maxYears}` }, rows: contracts },
    ],
  };
}

/** The closed sheet's facts: tiles (DEADLINE / CLOSED / REOPENS), its sub-title and the sentence. */
export interface TradingClosedData {
  subtitle: string | null;
  tiles: { label: string; value: string }[];
  sentence: string;
}

export function tradingClosedData(win: Pick<TradeWindowInfo, "reason" | "deadlineWeek" | "deadlineAt" | "reopen" | "deadlineLabel">, settings: LeagueSettings, phase: string): TradingClosedData {
  const tz = settings.general.timezone;
  const pastDeadline = phase === "REGULAR" && !!win.deadlineWeek && !!win.reason?.includes("deadline");
  const tiles = [
    ...(win.deadlineWeek ? [{ label: "Deadline", value: `Week ${win.deadlineWeek}` }] : []),
    ...(pastDeadline && win.deadlineAt ? [{ label: "Closed", value: win.deadlineAt.toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric" }) }] : []),
    ...(win.reopen ? [{ label: "Reopens", value: win.reopen.tile }] : []),
  ];
  const first = pastDeadline
    ? win.deadlineAt
      ? `The trade deadline passed ${dayText(win.deadlineAt, tz, true)}.`
      : `The trade deadline (end of Week ${win.deadlineWeek}) has passed.`
    : (win.reason ?? "Trading is closed right now.");
  return { subtitle: pastDeadline ? win.deadlineLabel : null, tiles, sentence: [first, win.reopen?.sentence].filter(Boolean).join(" ") };
}
