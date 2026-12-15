// The trade pages' sibling row (TradesNav: Propose · Calculator · Block · History, the MAIN_NAV short names), the
// league trade-rules strip of /trades/new (the one trading-window notice, I-075), the pure (client-safe) cap wording and
// drop math the trade pages and the accept dialog share, and the facts of the Trade Rules and Trading Is Closed sheets
// (tradeRulesSheetData, tradingClosedData).
import Link from "next/link";
import { Ban, CalendarClock, Gavel, Lock, Scale, ShieldCheck, Ticket, Timer, DollarSign, Users } from "lucide-react";
import { pageName } from "@/components/layout/nav-config";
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

/**
 * A trade page's tab name: its MAIN_NAV short name ("Calculator"), else `short` ("Block": "Trade Block" would push the
 * four tabs past a 360px phone's width, segmentedFits).
 */
function navLabel(path: "/trades/new" | "/trades/calculator" | "/trades/block" | "/trades/history", short: string): string {
  return pageName(path)?.short ?? short;
}

/**
 * The sibling row of the calculator, history and block pages (I-149): Propose · Calculator · Block · History, at
 * most four, so they share a 360px phone's width. Offers is the top bar's back circle and the main nav; the
 * commissioner's review lives in the commissioner pages; /trades/new has no row. Pass it as PageHeader's `nav`.
 * (`isCommish` and `counts` are accepted for older callers and ignored.)
 */
export function TradesNav({ active, showBlock, className }: { active: string; showBlock: boolean; isCommish?: boolean; counts?: { received?: number }; className?: string }) {
  const tabs = [
    { key: "new", label: navLabel("/trades/new", "Propose"), href: "/trades/new" },
    { key: "calculator", label: navLabel("/trades/calculator", "Calculator"), href: "/trades/calculator" },
    ...(showBlock ? [{ key: "block", label: navLabel("/trades/block", "Block"), href: "/trades/block" }] : []),
    { key: "history", label: navLabel("/trades/history", "History"), href: "/trades/history" },
  ];
  return <TabLinks tabs={tabs} active={active} ariaLabel="Trade pages" className={className} />;
}

/**
 * The trading window as one status line (open / closing this week / closed) with every league trade rule behind an ⓘ
 * sheet — the rules are reference material, the window is the one thing a manager needs at a glance. On /trades/new it
 * is the page's one "trading is closed" notice (I-075): `planHref` adds the inline "Plan in the Calculator" link while
 * the window is shut.
 */
export function TradeRulesStrip({ rules, className, planHref }: { rules: TradeRulesSummary; className?: string; planHref?: string }) {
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
        <span className="line-clamp-2 min-w-0">
          {windowText}
          {!rules.windowOpen && planHref && (
            <>
              {" "}
              <Link href={planHref} className="whitespace-nowrap text-accent hover:underline">
                Plan in the Calculator ›
              </Link>
            </>
          )}
        </span>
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
  /** settings.general.commissionerMessage (the sheet points to it on the League hub's League Notes) */
  message: string | null;
  sections: { title: string; value?: { label: string; value: string }; rows: RuleLineData[] }[];
}

function dayText(d: Date, tz: string, withTime = false): string {
  return d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) });
}

/** "Mon, Nov 23 at 8:15 PM" (league time zone). */
function dayAtTime(d: Date, tz: string): string {
  const day = d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  const time = d.toLocaleString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  return `${day} at ${time}`;
}

/** The Checks row for the salary cap: "$300 hard cap; must stay under after the trade". */
function capCheckText(rules: Pick<TradeRulesSummary, "requireCapCompliance" | "capMode" | "capLimit">, settings: LeagueSettings): string {
  const cap = settings.salaryCap;
  if (!cap.enabled) return "None";
  const size = cap.capType === "SOFT" ? `${fmtMoney(cap.cap)} soft cap${cap.softCapMaxOverage ? `, up to ${fmtMoney(cap.cap + cap.softCapMaxOverage)}` : ""}` : `${fmtMoney(cap.cap)} hard cap`;
  const rule =
    rules.requireCapCompliance && rules.capLimit !== null ? "must stay under after the trade" : rules.capMode !== "OFF" && rules.capLimit !== null ? "only a warning in trades" : "not enforced in trades";
  return `${size}; ${rule}`;
}

/**
 * Every trade rule the league runs, from settings and the phase-aware summary: Calendar (deadline, reopen week, offer
 * expiry), Checks (the review, roster limit, the salary cap once, picks, counts, locks) and Contracts (length, cap
 * floor, waiver budget). Built on the server; the sheet only renders it (I-155: each fact once).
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
  const review: RuleLineData =
    rules.reviewType === "NONE"
      ? { label: "Review", value: "None: trades process right away" }
      : rules.reviewType === "COMMISSIONER"
        ? { label: "Review", value: "Commissioner approval" }
        : {
            label: "Review",
            value: `League vote: ${rules.vetoVotesRequired} veto${rules.vetoVotesRequired === 1 ? "" : "es"} within ${rules.reviewPeriodHours} hours block a trade; ${rules.voteEligibility === "ALL_TEAMS" ? "every team votes" : "teams not in the trade vote"}`,
            stack: true,
          };
  const untradable = [!rules.irTradable && "IR", !rules.taxiTradable && "taxi"].filter(Boolean).join(" and ");
  const checks: RuleLineData[] = [
    review,
    { label: "Roster", value: `Up to ${rules.maxActive} active players after the trade`, stack: true },
    { label: "Salary Cap", value: capCheckText(rules, settings), stack: settings.salaryCap.enabled },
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
    ...(cap.enabled && cap.floor ? [{ label: "Cap floor", value: fmtMoney(cap.floor) }] : []),
    ...(settings.waivers.type === "FAB"
      ? [{ label: "Waiver Budget", value: `${rules.faab ? "Tradable" : "Not tradable"} \u00b7 ${fmtMoney(settings.waivers.faabBudget)} to start` }]
      : []),
  ];
  return {
    subtitle: win.open ? "Trading open" : "Trading closed",
    message: settings.general.commissionerMessage?.trim() || null,
    sections: [
      { title: "Calendar", value: { label: "Week", value: String(week) }, rows: calendar },
      { title: "Checks", rows: checks },
      { title: "Contracts", rows: contracts },
    ],
  };
}

/** The closed sheet's facts: tiles (DEADLINE / CLOSED / REOPENS) and a sentence that adds only what the tiles can't
 *  (I-155): when it closed, or why. The sheet follows it with "Plan offers in the Calculator ›". */
export interface TradingClosedData {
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
  const sentence = pastDeadline
    ? win.deadlineAt
      ? `Closed ${dayAtTime(win.deadlineAt, tz)}.`
      : `Closed at the end of Week ${win.deadlineWeek}.`
    : (win.reason ?? win.reopen?.sentence ?? "Trading is closed right now.");
  return { tiles, sentence };
}
