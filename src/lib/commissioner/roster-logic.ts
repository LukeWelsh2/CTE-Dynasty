// Pure helpers for commissioner roster tools. Client-safe.
import { activeRosterLimit, capEnforcement, capLimit, capWarningNote, deadMoneyCharges, isPreseasonPhase } from "@/lib/roster-rules";
import { playoffGameKey } from "@/lib/stats/manager-stats";
import type { LeagueSettings } from "@/lib/settings/schema";

export interface DeadMoneyPreview {
  total: number;
  bySeason: { season: number; amount: number }[];
  reason: string | null;
}

/** Dead money a cut would create (mirrors dropPlayerFromTeam in roster-ops). */
export function deadMoneyPreview(
  spot: { salary: number; contractYears: number; isRookieContract: boolean },
  settings: LeagueSettings,
  season: number,
  week: number,
  phase?: string | null,
): DeadMoneyPreview {
  const s = settings.salaryCap;
  if (!s.enabled) return { total: 0, bySeason: [], reason: "Salary cap is off" };
  if (!s.deadMoney.enabled) return { total: 0, bySeason: [], reason: "Dead money is off" };
  if (spot.isRookieContract && s.deadMoney.rookieContractsExempt) return { total: 0, bySeason: [], reason: "Rookie contracts are exempt" };
  if (!isPreseasonPhase(phase) && s.deadMoney.waivedInSeasonBeforeWeek && week < s.deadMoney.waivedInSeasonBeforeWeek) return { total: 0, bySeason: [], reason: `Cuts before Week ${s.deadMoney.waivedInSeasonBeforeWeek} are free` };
  if (spot.salary <= s.minSalary) return { total: 0, bySeason: [], reason: "Minimum-salary cuts are free" };
  const bySeason = deadMoneyCharges(spot, settings, season, week, { preseason: isPreseasonPhase(phase) });
  return { total: bySeason.reduce((a, d) => a + d.amount, 0), bySeason, reason: null };
}

/** Contract sanity checks for commissioner edits (warnings: the commissioner may override league limits). */
export function contractWarnings(c: { salary: number; contractYears: number }, settings: LeagueSettings): string[] {
  const w: string[] = [];
  const cap = settings.salaryCap;
  if (cap.enabled && c.salary < cap.minSalary) w.push(`Salary is below the $${cap.minSalary} league minimum.`);
  if (cap.enabled && cap.maxSalary !== null && c.salary > cap.maxSalary) w.push(`Salary is above the $${cap.maxSalary} league maximum.`);
  if (settings.contracts.enabled && c.contractYears > settings.contracts.maxYears) w.push(`Contract is longer than the ${settings.contracts.maxYears}-year maximum.`);
  if (settings.contracts.enabled && c.contractYears < settings.contracts.minYears) w.push(`Contract is shorter than the ${settings.contracts.minYears}-year minimum.`);
  return w;
}

/** Remove dead money entries for one team + season from a LeaguePlayerState.deadCap list */
export function forgiveEntries(deadCap: { teamId: string; season: number; amount: number }[], teamId: string, season: number | null) {
  const kept = deadCap.filter((d) => !(d.teamId === teamId && (season === null || d.season === season)));
  const removed = deadCap.filter((d) => d.teamId === teamId && (season === null || d.season === season));
  return { kept, removed, amount: removed.reduce((a, d) => a + d.amount, 0) };
}

/**
 * Roster settings in force right now, for roster validation in commissioner views: roster.maxActiveRoster replaced
 * by activeRosterLimit (the offseason limit outside the season until the cutdown deadline) — the same limit every
 * transaction path uses. Returns `settings` itself when nothing changes.
 */
export function effectiveRosterSettings(settings: LeagueSettings, phase: string, now: Date = new Date()): LeagueSettings {
  const max = activeRosterLimit(settings, { phase, now });
  return max === settings.roster.maxActiveRoster ? settings : { ...settings, roster: { ...settings.roster, maxActiveRoster: max } };
}

export interface AmnestyStatus {
  allowed: number;
  used: number;
  remaining: number;
}

/** Amnesty cuts (settings.salaryCap.deadMoney.amnestyCutsPerTeam) are counted over the life of the league. */
export function amnestyStatus(settings: LeagueSettings, used: number): AmnestyStatus {
  const allowed = settings.salaryCap.enabled && settings.salaryCap.deadMoney.enabled ? settings.salaryCap.deadMoney.amnestyCutsPerTeam : 0;
  return { allowed, used, remaining: Math.max(0, allowed - used) };
}

/**
 * Luxury tax owed on a soft-cap overage: settings.salaryCap.luxuryTaxRate × dollars over the cap, rounded
 * up to whole dollars. Zero for hard caps and for payrolls at or under the cap.
 */
export function luxuryTaxFor(committed: number, settings: LeagueSettings): number {
  const c = settings.salaryCap;
  if (!c.enabled || c.capType !== "SOFT" || committed <= c.cap || !(c.luxuryTaxRate > 0)) return 0;
  return Math.ceil((committed - c.cap) * c.luxuryTaxRate - 1e-9);
}

/**
 * Cap problem for a payroll (incl. dead money), or null. Hard cap: over the cap. Soft cap: over the cap plus
 * salaryCap.softCapMaxOverage (no limit when that is null; overages then only owe luxury tax).
 */
export function capProblem(committed: number, settings: LeagueSettings): string | null {
  const c = settings.salaryCap;
  if (!c.enabled) return null;
  const ceiling = capLimit(settings);
  if (ceiling === null || committed <= ceiling) return null;
  return `Salary is $${committed}, over the $${ceiling} ${c.capType === "SOFT" ? "soft-cap limit" : "cap"} by $${committed - ceiling}.`;
}

/**
 * How a luxury tax is collected, as the site actually applies it (same wording as the rulebook): only DUES is
 * collected automatically (the dues ledger); next year's cap and FAB charges are the commissioner's to apply.
 */
export const LUXURY_TAX_PAID_AS: Record<LeagueSettings["salaryCap"]["luxuryTaxPaidAs"], string> = {
  NEXT_YEAR_CAP: "settled by the commissioner",
  FAAB: "paid in waiver budget (charged by the commissioner)",
  DUES: "added to the team's league dues",
};

/**
 * The cap as the league enforces it right now (capEnforcement: phase, salaryCap.enforceInSeason, the offseason rule).
 * `problem` is capProblem only while over-cap rosters are blocked (BLOCK): that's an illegal roster. While the cap is
 * off (in season with enforceInSeason false) or only a warning, an over-cap payroll is allowed: `allowed` carries the
 * overage and why, for an informational list instead of an "illegal roster" alert.
 */
export function capStatusNow(
  committed: number,
  settings: LeagueSettings,
  phase: string | null | undefined,
  now: Date = new Date(),
): { problem: string | null; allowed: { over: number; ceiling: number; why: string } | null } {
  const msg = capProblem(committed, settings);
  if (!msg) return { problem: null, allowed: null };
  const mode = capEnforcement(settings, phase, now);
  if (mode === "BLOCK") return { problem: msg, allowed: null };
  const ceiling = capLimit(settings) ?? settings.salaryCap.cap;
  const why = mode === "WARN" ? capWarningNote(settings) : "The cap isn't enforced during the season (Settings › Salary cap).";
  return { problem: null, allowed: { over: committed - ceiling, ceiling, why } };
}

/**
 * niche.minimumStartersOrForfeit: a team below the minimum loses its regular season matchup whatever the score.
 * Playoff games are decided by the score alone (the scoreboard never forfeits them), so they are never at risk.
 */
export function forfeitApplies(minimumStarters: number, playing: number, regularSeasonGame: boolean): boolean {
  return regularSeasonGame && minimumStarters > 0 && playing < minimumStarters;
}

/** A matchup row's result fields (recalculating a week compares them before / after). */
export interface ResultRow {
  id: string;
  season: number;
  winnerTeamId: string | null;
  status: string;
  isPlayoff: boolean;
  isConsolation: boolean;
  bracketRound: number | null;
  bracketSlot: number | null;
}

/**
 * Games whose result changed between two snapshots of matchup rows (by id): a final row whose winner changed. The
 * weeks of a multi-week playoff game are one game, so a recalculation that re-settles its earlier weeks too counts
 * once.
 */
export function changedResults(before: readonly ResultRow[], after: readonly ResultRow[]): number {
  const prev = new Map(before.map((m) => [m.id, m]));
  const games = new Set<string>();
  for (const m of after) {
    const p = prev.get(m.id);
    if (!p || m.status !== "FINAL" || p.winnerTeamId === m.winnerTeamId) continue;
    games.add(playoffGameKey(m) ?? m.id);
  }
  return games.size;
}
