"use client";
// The Roster page's view (Overview / Stats / Contracts), shared by the header's More sheet ("Contracts and Cap"
// switches the view) and the lineup editor (its View sheet and number columns). Remembered per viewer in
// localStorage (try/catch: private mode, blocked storage). Without the provider (another page reusing the rows) the
// view is Overview and setting it is a no-op. `persist={false}` neither reads nor writes the saved view (the Matchup
// page's embedded rows always show game lines and Pts / Proj, whatever the Roster page last used).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { RosterView } from "@/lib/team/format";

const KEY = "cte-roster-view";
const VIEWS: RosterView[] = ["overview", "stats", "contracts"];

type Ctx = { view: RosterView; setView: (v: RosterView) => void; views: RosterView[]; /** false: no provider above (the default) */ provided: boolean };
const ViewContext = createContext<Ctx>({ view: "overview", setView: () => {}, views: VIEWS, provided: false });

export function RosterViewProvider({ children, views = VIEWS, persist = true }: { children: React.ReactNode; views?: RosterView[]; persist?: boolean }) {
  const [view, setViewState] = useState<RosterView>("overview");
  useEffect(() => {
    if (!persist) return;
    try {
      const v = window.localStorage.getItem(KEY) as RosterView | null;
      if (v && views.includes(v)) setViewState(v);
    } catch {
      /* storage unavailable: stay on Overview */
    }
  }, [views, persist]);
  const setView = useCallback(
    (v: RosterView) => {
      if (!views.includes(v)) return;
      setViewState(v);
      if (!persist) return;
      try {
        window.localStorage.setItem(KEY, v);
      } catch {
        /* not remembered — fine */
      }
    },
    [views, persist],
  );
  const value = useMemo(() => ({ view: views.includes(view) ? view : "overview", setView, views, provided: true }), [view, setView, views]);
  return <ViewContext.Provider value={value}>{children}</ViewContext.Provider>;
}

export function useRosterView(): Ctx {
  return useContext(ViewContext);
}
