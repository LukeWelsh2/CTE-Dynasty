// When a memoized Roster row (the lineup editor's RosterLine) may skip its redraw: every prop is the same value or
// object as the last render, except the xl "Move to" select's options, which the editor rebuilds on every render and
// are compared by value. A live burst (one scoring update) then redraws only the rows whose player it changed: the
// rows keep their objects while their live values stand (liveRosterRows in @/lib/realtime/live-merge) and the
// editor's callbacks are stable. Pure; tested in tests/live-merge.test.ts.

/** The "Move to" select of a row (xl, Roster page): the current spot and the options, in words. */
export interface MoveToOptions {
  from: string;
  list: { value: string; label: string; disabled?: boolean }[];
}

/** Two "Move to" selects that render the same (null: no select). */
export function sameMoveToOptions(a: MoveToOptions | null, b: MoveToOptions | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.from !== b.from || a.list.length !== b.list.length) return false;
  return a.list.every((o, i) => {
    const p = b.list[i]!;
    return o.value === p.value && o.label === p.label && !!o.disabled === !!p.disabled;
  });
}

/** React.memo's comparator for a Roster row: every prop by identity (Object.is), `so` (the Move to options) by value. */
export function sameRowProps<P extends { so: MoveToOptions | null }>(a: P, b: P): boolean {
  const pa = a as Record<string, unknown>;
  const pb = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(pa), ...Object.keys(pb)])) if (k !== "so" && !Object.is(pa[k], pb[k])) return false;
  return sameMoveToOptions(a.so, b.so);
}
