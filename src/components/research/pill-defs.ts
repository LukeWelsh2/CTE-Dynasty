// The pickers behind Research's filter pills (server-safe: pages build them with their own hrefs).
import { NFL_TEAMS } from "@/lib/nfl/teams";
import type { LeagueSettings } from "@/lib/settings/schema";
import { positionFilterOptions, type PositionFilter } from "@/lib/players/logic";
import type { PillDef } from "./filter-pills";

const POS_SUB: Record<string, string> = {
  ALL: "Every position",
  FLEX: "RB, WR and TE",
  QB: "Quarterbacks",
  RB: "Running backs",
  WR: "Wide receivers",
  TE: "Tight ends",
  K: "Kickers",
  DEF: "Team defenses",
  DL: "Defensive linemen",
  LB: "Linebackers",
  DB: "Defensive backs",
};

export function positionLabel(p: string): string {
  return p === "ALL" ? "All Positions" : p === "DEF" ? "DST" : p === "FLEX" ? "Flex" : p;
}

/** Position: All Positions · QB · RB · WR · TE · Flex · K · DST (+ IDP); `only` limits the list (ADP: QB–TE). */
export function positionPill(settings: Pick<LeagueSettings, "roster">, current: string, hrefFor: (p: PositionFilter) => string, only?: readonly string[]): PillDef {
  const opts = positionFilterOptions(settings).filter((p) => !only || p === "ALL" || only.includes(p));
  return {
    key: "pos",
    title: "Position",
    current,
    short: "Positions",
    options: opts.map((p) => ({ value: p, label: positionLabel(p), sub: POS_SUB[p], href: hrefFor(p) })),
  };
}

/** NFL Team: All Teams, then the 32 teams A→Z by code (logo · full name · code). */
export function teamPill(current: string | null, hrefFor: (abbr: string | null) => string): PillDef {
  const teams = [...NFL_TEAMS].sort((a, b) => a.abbr.localeCompare(b.abbr));
  return {
    key: "team",
    title: "NFL Team",
    kind: "teams",
    current: current ?? "ALL",
    short: "Teams",
    options: [{ value: "ALL", label: "All Teams", href: hrefFor(null) }, ...teams.map((t) => ({ value: t.abbr, label: `${t.city} ${t.name}`, sub: t.abbr, href: hrefFor(t.abbr) }))],
  };
}

/** Players: All Players · My Roster · Free Agents · Rostered (· Rookies), from availabilityOptions. */
export function whoPill(
  options: { value: string; label: string; sub: string; team?: { id: string; name: string }; detail?: string }[],
  current: string,
  hrefFor: (v: string) => string,
): PillDef {
  return { key: "who", title: "Players", current, short: "Players", options: options.map((o) => ({ ...o, href: hrefFor(o.value) })) };
}

/** A picker with fixed options (Ranking, Trend, Time Frame, Story Type). */
export function choicePill(key: string, title: string, current: string, options: { value: string; label: string; sub?: string; href: string }[]): PillDef {
  return { key, title, current, options };
}
