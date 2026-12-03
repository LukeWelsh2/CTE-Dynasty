"use client";
// Shell context: lets a page tell the app shell what to show in the phone top bar's centre once its large title has
// scrolled away (design system v4 §7 "Top bar": the league name cross-fades to the page's own title; Matchup's is
// the score). The page publishes; the shell's `ScrollTitle` reads.
//
//   - `ShellProvider` is mounted once, in the app shell (src/components/layout/app-shell.tsx).
//   - Pages publish through `PageHeader` (which renders `<PublishShellContext/>`), or, with a custom header, by
//     calling `usePublishContext({ title, shortTitle?, context? })` in a client component. The hook returns a callback
//     ref: attach it to the custom header so the shell can watch it scroll away.
//   - `useShellTitle()` → `{ title, shortTitle, context, largeTitleRef, version }`. `largeTitleRef.current` is the
//     element to observe (an IntersectionObserver); `version` changes whenever the publisher or that element changes,
//     so an effect that depends on it re-observes.
//
// Publishing clears on unmount, so a page that publishes nothing leaves the league name in the bar. Several
// publishers stack: the most recent one wins until it unmounts. Without a provider (auth pages, tests) every call is a
// harmless no-op.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type ShellTitleInput = {
  /** the page's title (plain text reads best in the bar) */
  title?: ReactNode;
  /** a shorter form for narrow bars ("Playoff Odds" → "Odds") */
  shortTitle?: ReactNode;
  /** what the bar shows instead of the title once the page scrolls (Matchup: the live score) */
  context?: ReactNode;
};

export type ShellTitle = ShellTitleInput & {
  /** the page's large title element (or custom header) to watch; null when the page published none */
  largeTitleRef: RefObject<HTMLElement | null>;
  /** bumps whenever the publisher, its values or its large-title element change */
  version: number;
};

type Entry = ShellTitleInput & { id: number; el: HTMLElement | null };
type Actions = { set: (entry: Entry) => void; remove: (id: number) => void };

const NO_REF: RefObject<HTMLElement | null> = { current: null };
const StateContext = createContext<ShellTitle>({ largeTitleRef: NO_REF, version: 0 });
const ActionsContext = createContext<Actions | null>(null);

let seq = 0;

/** Mount once around the app (the shell). Holds the published title stack. */
export function ShellProvider({ children }: { children: ReactNode }) {
  const largeTitleRef = useRef<HTMLElement | null>(null);
  const stack = useRef<Entry[]>([]);
  const [state, setState] = useState<{ top: Entry | null; version: number }>({ top: null, version: 0 });

  const sync = useCallback(() => {
    const top = stack.current[stack.current.length - 1] ?? null;
    largeTitleRef.current = top?.el ?? null;
    setState((s) => ({ top, version: s.version + 1 }));
  }, []);

  const actions = useMemo<Actions>(
    () => ({
      set(entry) {
        const i = stack.current.findIndex((e) => e.id === entry.id);
        if (i >= 0) stack.current[i] = entry;
        else stack.current.push(entry);
        sync();
      },
      remove(id) {
        const before = stack.current.length;
        stack.current = stack.current.filter((e) => e.id !== id);
        if (stack.current.length !== before) sync();
      },
    }),
    [sync],
  );

  const value = useMemo<ShellTitle>(
    () => ({ title: state.top?.title, shortTitle: state.top?.shortTitle, context: state.top?.context, largeTitleRef, version: state.version }),
    [state],
  );

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={value}>{children}</StateContext.Provider>
    </ActionsContext.Provider>
  );
}

/**
 * Publish this page's title / short title / context to the top bar while the calling component is mounted. Returns a
 * callback ref for the element whose scrolling away should swap the bar's centre (the large title or a custom header).
 */
export function usePublishContext({ title, shortTitle, context }: ShellTitleInput): (el: HTMLElement | null) => void {
  const actions = useContext(ActionsContext);
  const idRef = useRef(0);
  if (idRef.current === 0) idRef.current = ++seq;
  const [el, setEl] = useState<HTMLElement | null>(null);

  useIsoLayoutEffect(() => {
    actions?.set({ id: idRef.current, title, shortTitle, context, el });
  }, [actions, title, shortTitle, context, el]);

  useEffect(() => {
    const id = idRef.current;
    return () => actions?.remove(id);
  }, [actions]);

  return useCallback((node: HTMLElement | null) => setEl(node), []);
}

/** The shell's reader (ScrollTitle): what the current page published, and the element to watch. */
export function useShellTitle(): ShellTitle {
  return useContext(StateContext);
}

const escapeAttr = (v: string) => (typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(v) : v.replace(/["\\]/g, "\\$&"));

/**
 * Renders nothing; publishes its props while mounted. `PageHeader` (server-safe) renders it next to its `<h1
 * data-large-title={key}>` and passes the same `largeTitleKey`, so the shell can watch that heading.
 */
export function PublishShellContext({
  title,
  shortTitle,
  context,
  largeTitleKey,
}: ShellTitleInput & {
  /** the `data-large-title` value of the element to watch */
  largeTitleKey?: string;
}): null {
  const setEl = usePublishContext({ title, shortTitle, context });
  useIsoLayoutEffect(() => {
    if (!largeTitleKey || typeof document === "undefined") return;
    setEl(document.querySelector<HTMLElement>(`[data-large-title="${escapeAttr(largeTitleKey)}"]`));
    return () => setEl(null);
  }, [largeTitleKey, setEl]);
  return null;
}
