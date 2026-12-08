// Pure helpers for the team sub-pages (/teams, /teams/[id], /team/insights, /team/contracts, /team/picks,
// /team/keepers): labels and orderings only — no database access, so the pages stay thin and the rules testable.
import type { BadgeTone } from "@/components/ui/core";

/** All Teams sort views (?view=): standings order, cap room, waiver budget. */
export type TeamsView = "standings" | "cap" | "budget";

/** ?view= → the view, falling back to standings when the league has no cap / no waiver budget. Old links used view=fab. */
export function teamsView(raw: string | undefined, opts: { capOn: boolean; budgetOn: boolean }): TeamsView {
  if (raw === "cap" && opts.capOn) return "cap";
  if ((raw === "budget" || raw === "fab") && opts.budgetOn) return "budget";
  return "standings";
}

/** The segmented options for /teams (only the sorts the league can use). */
export function teamsViewOptions(opts: { capOn: boolean; budgetOn: boolean }): { key: TeamsView; label: string; href: string }[] {
  return [
    { key: "standings", label: "Standings", href: "/teams" },
    ...(opts.capOn ? [{ key: "cap" as const, label: "Cap Room", href: "/teams?view=cap" }] : []),
    ...(opts.budgetOn ? [{ key: "budget" as const, label: "Waiver Budget", href: "/teams?view=budget" }] : []),
  ];
}

type SortableTeam = { rank: number | null; capSpace: number | null; faab: number | null; faabUnknown?: boolean; team: { name: string } };

/** Teams in the view's order: standings rank, most cap room, or most waiver budget left (unknown budgets last); ties by rank. */
export function sortTeams<T extends SortableTeam>(teams: readonly T[], view: TeamsView): T[] {
  const byRank = (a: T, b: T) => (a.rank ?? 99) - (b.rank ?? 99) || a.team.name.localeCompare(b.team.name);
  const list = [...teams];
  if (view === "cap") return list.sort((a, b) => (b.capSpace ?? 0) - (a.capSpace ?? 0) || byRank(a, b));
  if (view === "budget") {
    const v = (t: T) => (t.faabUnknown ? -Infinity : (t.faab ?? 0));
    return list.sort((a, b) => v(b) - v(a) || byRank(a, b));
  }
  return list.sort(byRank);
}

/** A transaction type as a status-pill word and tone ("Claim", "Drop", …): words, never the raw enum. */
export function txLabel(type: string): { label: string; tone: BadgeTone } {
  switch (type) {
    case "ADD":
      return { label: "Add", tone: "green" };
    case "WAIVER":
      return { label: "Claim", tone: "green" };
    case "DROP":
      return { label: "Drop", tone: "red" };
    case "TRADE":
      return { label: "Trade", tone: "purple" };
    case "IR":
      return { label: "IR", tone: "amber" };
    case "TAXI":
      return { label: "Taxi", tone: "amber" };
    case "ACTIVATE":
      return { label: "Activate", tone: "brand" };
    case "CONTRACT":
      return { label: "Contract", tone: "brand" };
    case "ROOKIE_DRAFT":
    case "DRAFT":
      return { label: "Draft", tone: "brand" };
    default: {
      const w = type.replace(/_/g, " ").toLowerCase();
      return { label: w.charAt(0).toUpperCase() + w.slice(1), tone: "neutral" };
    }
  }
}

/** "2026–2028" for a run of seasons (en dash), or the one season. */
export function seasonSpan(seasons: readonly number[]): string {
  if (!seasons.length) return "";
  const first = seasons[0]!;
  const last = seasons[seasons.length - 1]!;
  return first === last ? String(first) : `${first}–${last}`;
}

/** "1.04" for a pick slot, the round ordinal when the slot isn't known. */
export function pickSlotLabel(round: number, slot: number | null): string {
  return slot ? `${round}.${String(slot).padStart(2, "0")}` : `Rd ${round}`;
}
