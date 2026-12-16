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
// A team name is content (docs/DESIGN.md §4.4): inside caps (a tab, a kicker, a ruled head) it is set in caps by
// inheritance but never tracked, and the root carries data-team-name for the strips' own rules. Inside an italic page
// title (.t-display*) the manager prefix takes the title's weight: the voice has no 400 or 500 italic face, so its
// regular weight would be a faked oblique there.
const NAME_ROOT = "tracking-normal";
/** with a manager prefix: the prefix takes the weight of an italic page title around (or on) the name */
const PREFIX_IN_TITLE =
  "[:is(.t-display,.t-display-sm,.t-display-xs)_&_.text-manager]:[font-weight:inherit] [&:is(.t-display,.t-display-sm,.t-display-xs)_.text-manager]:[font-weight:inherit]";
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
        <span className={cx(NAME_ROOT, className)} data-team-name="" title={title}>
          {name}
        </span>
      );
    // the first name stays on the line of the team name's first word: it never wraps onto a line of its own. The glued
    // chunk is the one-line pattern (V1): a chunk wider than its column ("The Commish - Concussion" in a 156px header
    // column) ends its first word in "…" instead of overflowing and being clipped mid-letter.
    const cut = name.search(/\s/);
    const head = cut === -1 ? name : name.slice(0, cut);
    const tail = cut === -1 ? "" : name.slice(cut);
    return (
      <span className={cx(NAME_ROOT, PREFIX_IN_TITLE, className)} data-team-name="" title={title}>
        <span className="inline-flex max-w-full items-baseline whitespace-nowrap align-baseline">
          <span className="shrink-0 whitespace-pre text-manager">{first} - </span>
          <span className="min-w-0 truncate">{head}</span>
        </span>
        {tail}
      </span>
    );
  }
  // one line: the first name keeps its width, the team name takes the rest and ends in "…" when it must
  return (
    <span className={cx("inline-flex min-w-0 max-w-full items-baseline align-baseline", NAME_ROOT, first && PREFIX_IN_TITLE, className)} data-team-name="" title={title}>
      {first && <span className="shrink-0 whitespace-pre text-manager">{first} - </span>}
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}
