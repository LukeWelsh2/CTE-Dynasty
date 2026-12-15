// Who manages a team, for display. Pure + client-safe (no db): server pages, client components and tests share it.
//
//   - managerLabel / placeholderLabel: the full line ("Avery Quinn", "Manager to invite: Avery", "No manager").
//   - managerFirstName / firstNameOf: the manager's FIRST NAME that prefixes a team name everywhere a team is shown
//     ("Avery - Gridiron Gang", docs/DESIGN.md §4.4). The owner's first word (Team.owner → User.name), else the
//     imported league's placeholder (Team.placeholderManager: the first name of the manager still to be invited), else
//     none. Never invented.
//   - teamLabel: the plain-string form for places that cannot style text (<option>, title attributes): "Avery - Gridiron
//     Gang". Rendered UI uses the kit's <TeamName> (@/components/ui/core), which sets the first name smaller.
//   - TEAM_MANAGER_SELECT / TEAM_MANAGER_INCLUDE: Prisma fragments a loader spreads into its team query to get what
//     managerFirstName needs in the same query (no N+1).
import type { Prisma } from "@prisma/client";

export function placeholderLabel(t: { placeholderManager?: string | null } | null | undefined): string | null {
  const n = t?.placeholderManager?.trim();
  return n ? `Manager to invite: ${n}` : null;
}

export function managerLabel(t: { placeholderManager?: string | null } | null | undefined, owner?: { name: string } | null): string {
  return owner?.name ?? placeholderLabel(t) ?? "No manager";
}

/**
 * The first word of a person's name ("Avery Quinn" → "Avery"), or null for an empty / missing name. A name that
 * starts with "The" and goes on ("The Commish") is a nickname: the whole name is the first name, never "The" (I-047).
 * No other words are special: Al, Bo, Ed, Jo and An are real first names.
 */
export function firstNameOf(name: string | null | undefined): string | null {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!words.length) return null;
  if (words.length > 1 && words[0]!.toLowerCase() === "the") return words.join(" ");
  return words[0]!;
}

/** What managerFirstName reads: a team with its owner's name (TEAM_MANAGER_SELECT) and the import placeholder. */
export type TeamManagerLike = { owner?: { name?: string | null } | null; placeholderManager?: string | null } | null | undefined;

/**
 * The first name shown before a team's name (contract: the owner's first word when the team has an owner, else the
 * trimmed Team.placeholderManager, else null — never invented). `owner` may be passed separately when the loader keeps
 * it apart from the team row.
 */
export function managerFirstName(team: TeamManagerLike, owner?: { name?: string | null } | null): string | null {
  const o = owner !== undefined ? owner : team?.owner;
  return firstNameOf(o?.name) ?? firstNameOf(team?.placeholderManager);
}

/** The plain-string team name with its manager's first name: "Avery - Gridiron Gang" (just the name without one). */
export function teamLabel(name: string, firstName?: string | null): string {
  const f = firstName?.trim();
  return f ? `${f} - ${name}` : name;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * A line of app-built text cut at every whole-word mention of a listed team's name ("Ahead of Gridiron Gang: won the
 * head-to-head" → ["Ahead of ", { team }, ": won the head-to-head"]), so the UI can show each named team in the
 * TeamName format (<TeamMentions>, @/components/ui/core). Case-sensitive; where names overlap the longest wins ("Gridiron
 * Gang" over "Gang"); "Gang" is not found inside "Gangsters". Text naming none of `teams` comes back as one string.
 */
export function splitTeamMentions<T extends { name: string }>(text: string, teams: readonly T[]): (string | { team: T })[] {
  const list = teams.filter((t) => t.name.trim()).sort((a, b) => b.name.length - a.name.length);
  const out: (string | { team: T })[] = [];
  let from = 0;
  let i = 0;
  while (i < text.length) {
    const hit = list.find((t) => {
      const n = t.name;
      if (!text.startsWith(n, i)) return false;
      if (WORD_CHAR.test(n[0]!) && i > 0 && WORD_CHAR.test(text[i - 1]!)) return false;
      const end = i + n.length;
      return !(WORD_CHAR.test(n[n.length - 1]!) && end < text.length && WORD_CHAR.test(text[end]!));
    });
    if (!hit) {
      i++;
      continue;
    }
    if (i > from) out.push(text.slice(from, i));
    out.push({ team: hit });
    i += hit.name.length;
    from = i;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** splitTeamMentions as one plain string with each team's label (a title attribute): "Ahead of Avery - Gridiron Gang: …". */
export function labelTeamMentions<T extends { name: string }>(text: string, teams: readonly T[], labelOf: (team: T) => string): string {
  return splitTeamMentions(text, teams)
    .map((p) => (typeof p === "string" ? p : labelOf(p.team)))
    .join("");
}

/** teamId → manager first name, for every team that has one (the league-wide map behind <TeamName>). */
export function managerFirstNameMap(teams: readonly ({ id: string } & NonNullable<TeamManagerLike>)[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of teams) {
    const f = managerFirstName(t);
    if (f) out[t.id] = f;
  }
  return out;
}

/**
 * Spread into a Prisma team `select` (`select: { id: true, name: true, ...TEAM_MANAGER_SELECT }`) to load what
 * managerFirstName reads in the same query. A select that already picks `owner` adds `name: true` to it instead.
 */
export const TEAM_MANAGER_SELECT = {
  placeholderManager: true,
  owner: { select: { name: true } },
} as const satisfies Prisma.TeamSelect;

/** The same for a team `include` (a full Team row already carries placeholderManager): `include: { ...TEAM_MANAGER_INCLUDE }`. */
export const TEAM_MANAGER_INCLUDE = {
  owner: { select: { name: true } },
} as const satisfies Prisma.TeamInclude;
