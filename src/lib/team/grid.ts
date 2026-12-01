// Pure helpers for the roster grid (/teams/grid): every team's roster bucketed by position, with IR and taxi
// squads as their own rows. No database access (tests/breakdown.test.ts covers it with the other grid logic).
import type { LeagueSettings } from "@/lib/settings/schema";
import { normalizePosition } from "@/lib/settings/stat-catalog";

const OFFENSE = ["QB", "RB", "WR", "TE", "K", "DEF"];
const IDP = ["DL", "LB", "DB"];

export interface GridSection {
  key: string;
  label: string;
}

/**
 * The grid's rows: the fantasy positions the league uses (offense, kicker / defense when a slot takes them, IDP when
 * enabled), then IR and Taxi when the league has those slots. "Other" catches anything else on a roster so no player
 * is ever left out.
 */
export function gridSections(settings: Pick<LeagueSettings, "roster">): GridSection[] {
  const eligible = new Set(settings.roster.slots.flatMap((s) => s.eligible.map((e) => normalizePosition(e))));
  const positions = [
    ...OFFENSE.filter((p) => ["QB", "RB", "WR", "TE"].includes(p) || eligible.has(p)),
    ...(settings.roster.idpEnabled ? IDP : IDP.filter((p) => eligible.has(p))),
  ];
  return [
    ...positions.map((p) => ({ key: p, label: p })),
    ...(settings.roster.irSlots > 0 ? [{ key: "IR", label: "IR" }] : []),
    ...(settings.roster.taxiSlots > 0 ? [{ key: "TAXI", label: "Taxi" }] : []),
  ];
}

/** Which grid row a roster spot belongs in: IR / taxi squads first, else the player's fantasy position (or "OTHER"). */
export function gridSectionFor(spot: { status: string; position: string }, sections: readonly GridSection[]): string {
  if (spot.status === "IR" && sections.some((s) => s.key === "IR")) return "IR";
  if (spot.status === "TAXI" && sections.some((s) => s.key === "TAXI")) return "TAXI";
  const pos = normalizePosition(spot.position);
  return sections.some((s) => s.key === pos) ? pos : "OTHER";
}

/**
 * Bucket one team's roster into grid rows. Inside a row players keep the order of `spots` (callers sort first,
 * e.g. by season points). Every spot lands somewhere: unknown positions go to "OTHER".
 */
export function groupForGrid<T extends { status: string; position: string }>(spots: readonly T[], sections: readonly GridSection[]): Map<string, T[]> {
  const out = new Map<string, T[]>(sections.map((s) => [s.key, [] as T[]]));
  for (const s of spots) {
    const key = gridSectionFor(s, sections);
    const arr = out.get(key) ?? [];
    arr.push(s);
    out.set(key, arr);
  }
  return out;
}
