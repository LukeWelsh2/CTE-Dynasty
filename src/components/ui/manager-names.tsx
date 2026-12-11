"use client";
// Manager first names for team names (docs/DESIGN.md §4.4): "Avery - Gridiron Gang".
//
//   - `ManagerNamesProvider` is mounted once, in the app shell (src/components/layout/app-shell.tsx), with the league's
//     teamId → first name map (loadManagerFirstNames, @/lib/manager-names).
//   - `TeamNameView` is what the kit's <TeamName> renders (import TeamName from @/components/ui/core, not this).
//   - `useManagerFirstName(teamId)` / `useTeamLabel()` give client code the same answer as a string, for places that
//     cannot style text (<option>, a title attribute): useTeamLabel()(team) → "Avery - Gridiron Gang".
// Without a provider (auth pages, tests) the map is empty: a team shows its name alone unless a first name is passed.
import { createContext, useCallback, useContext, type ReactNode } from "react";
import { cnV4 } from "@/lib/ui/tw-merge";
import { teamLabel } from "@/lib/manager-label";

const cx = cnV4;
const EMPTY: Readonly<Record<string, string>> = Object.freeze({});
const ManagerNamesContext = createContext<Readonly<Record<string, string>>>(EMPTY);

/** Mount once around the app (the shell): the league's teamId → manager first name. */
export function ManagerNamesProvider({ names, children }: { names: Record<string, string>; children: ReactNode }) {
  return <ManagerNamesContext.Provider value={names}>{children}</ManagerNamesContext.Provider>;
}

/** The first name of a team's manager in the current league (null: none, unknown team or no provider). */
export function useManagerFirstName(teamId: string | null | undefined): string | null {
  const names = useContext(ManagerNamesContext);
  return (teamId && names[teamId]) || null;
}

/**
 * The plain-string team name with its manager's first name, for text that cannot be styled: an <option>, a title
 * attribute, a string-built sentence. `manager` (a first name, or null for none) overrides the league map.
 */
export function useTeamLabel(): (team: { id?: string | null; name: string; manager?: string | null }) => string {
  const names = useContext(ManagerNamesContext);
  return useCallback((team) => teamLabel(team.name, team.manager !== undefined ? team.manager : team.id ? names[team.id] : null), [names]);
}

export interface TeamNameViewProps {
  /** the team's id: looks its manager up in the league map when `manager` is not given */
  id?: string | null;
  name: string;
  /** the manager's first name; null = none (the manager is already shown beside it); undefined = the league map */
  manager?: string | null;
  /** inline text that may wrap between words (a sentence, a two-line clamp); default: one line, the team name truncating */
  wrap?: boolean;
  className?: string;
  /** a tooltip; one that is just the bare team name shows the full "Avery - Gridiron Gang" label it stands for */
  title?: string;
}

/** The kit's team name renderer (see TeamName in ./viz). */
export function TeamNameView({ id, name, manager, wrap, className, title: titleProp }: TeamNameViewProps) {
  const looked = useManagerFirstName(manager === undefined ? id : null);
  const first = (manager === undefined ? looked : manager?.trim()) || null;
  const title = titleProp !== undefined && titleProp === name ? teamLabel(name, first) : titleProp;
  if (wrap) {
    if (!first)
      return (
        <span className={className} title={title}>
          {name}
        </span>
      );
    // the first name stays on the line of the team name's first word: it never wraps onto a line of its own
    const cut = name.search(/\s/);
    const head = cut === -1 ? name : name.slice(0, cut);
    const tail = cut === -1 ? "" : name.slice(cut);
    return (
      <span className={className} title={title}>
        <span className="whitespace-nowrap">
          <span className="text-manager">{first} - </span>
          {head}
        </span>
        {tail}
      </span>
    );
  }
  // one line: the first name keeps its width, the team name takes the rest and ends in "…" when it must
  return (
    <span className={cx("inline-flex min-w-0 max-w-full items-baseline align-baseline", className)} title={title}>
      {first && <span className="shrink-0 whitespace-pre text-manager">{first} - </span>}
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}
