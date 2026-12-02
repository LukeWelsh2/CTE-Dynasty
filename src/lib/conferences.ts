// Conferences: groups of divisions (settings.general.conferences). Pure + client-safe.
// A team's conference comes from its division, so moving a team between divisions moves its conference too.
import type { ConferenceDef, LeagueSettings } from "@/lib/settings/schema";

type ConfSettings = Pick<LeagueSettings, "general">;

/** The conference a division belongs to (the first that lists it), or null. */
export function conferenceOfDivision(divisionId: string | null | undefined, settings: ConfSettings): ConferenceDef | null {
  if (!divisionId) return null;
  return (settings.general.conferences ?? []).find((c) => c.divisionIds.includes(divisionId)) ?? null;
}

/** The conference of a team (by its division), or null when it has no division or the division has no conference. */
export function conferenceOf(team: { division: string | null } | string | null | undefined, settings: ConfSettings): ConferenceDef | null {
  const div = typeof team === "string" || team == null ? team : team.division;
  return conferenceOfDivision(div ?? null, settings);
}

/** Conference id per team id (teams without a conference map to null). */
export function conferenceIdByTeam(teams: readonly { id: string; division: string | null }[], settings: ConfSettings): Map<string, string | null> {
  return new Map(teams.map((t) => [t.id, conferenceOf(t, settings)?.id ?? null]));
}

/** True when the league has at least two conferences that each hold at least one division. */
export function hasConferences(settings: ConfSettings): boolean {
  return (settings.general.conferences ?? []).filter((c) => c.divisionIds.length > 0).length >= 2;
}

/**
 * Conference-mode playoffs are usable: seeding CONFERENCE, two or more conferences, and the playoff field splits
 * evenly between them.
 */
export function conferencePlayoffs(settings: Pick<LeagueSettings, "general" | "playoffs">): { conferences: ConferenceDef[]; perConference: number } | null {
  if (settings.playoffs.seeding !== "CONFERENCE" || !hasConferences(settings)) return null;
  const conferences = settings.general.conferences.filter((c) => c.divisionIds.length > 0);
  const per = Math.floor(settings.playoffs.teams / conferences.length);
  if (per < 1) return null;
  return { conferences, perConference: per };
}

/** Problems with a conference setup (for the settings editor): unknown / shared divisions, uneven sizes. */
export function conferenceIssues(settings: ConfSettings): string[] {
  const out: string[] = [];
  const confs = settings.general.conferences ?? [];
  if (!confs.length) return out;
  const divIds = new Set(settings.general.divisions.map((d) => d.id));
  const seen = new Map<string, string>();
  for (const c of confs) {
    if (!c.divisionIds.length) out.push(`${c.name} has no divisions.`);
    for (const d of c.divisionIds) {
      if (!divIds.has(d)) out.push(`${c.name} lists a division that no longer exists.`);
      else if (seen.has(d)) out.push(`A division is in both ${seen.get(d)} and ${c.name}.`);
      else seen.set(d, c.name);
    }
  }
  const missing = settings.general.divisions.filter((d) => !seen.has(d.id));
  if (missing.length) out.push(`${missing.map((d) => d.name).join(", ")} ${missing.length === 1 ? "isn't" : "aren't"} in a conference.`);
  if (confs.length === 1) out.push("A single conference has no effect: add a second one or remove it.");
  const sizes = new Set(confs.map((c) => c.divisionIds.length));
  if (sizes.size > 1) out.push("Conferences have different numbers of divisions.");
  return out;
}

/**
 * Division ids grouped by conference for display (standings, team lists): conferences in settings order, each with
 * its divisions in settings.general.divisions order; divisions in no conference (and unknown ids from `present`)
 * last, under a null conference. Only divisions in `present` are listed; empty groups are dropped.
 */
export function divisionsByConference(settings: ConfSettings, present: Iterable<string>): { conference: ConferenceDef | null; divisionIds: string[] }[] {
  const have = new Set(present);
  const order = settings.general.divisions.map((d) => d.id);
  const known = new Set(order);
  const out: { conference: ConferenceDef | null; divisionIds: string[] }[] = [];
  const used = new Set<string>();
  if (hasConferences(settings)) {
    for (const c of settings.general.conferences) {
      const ids = order.filter((id) => c.divisionIds.includes(id) && have.has(id) && !used.has(id));
      ids.forEach((id) => used.add(id));
      if (ids.length) out.push({ conference: c, divisionIds: ids });
    }
  }
  const rest = [...order.filter((id) => have.has(id) && !used.has(id)), ...[...have].filter((id) => !known.has(id))];
  if (rest.length) out.push({ conference: null, divisionIds: rest });
  return out;
}
