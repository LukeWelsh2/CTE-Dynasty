"use client";
// Shell context: lets a page tell the app shell what to show in the phone top bar's centre once its large title has
// scrolled away (docs/DESIGN.md §3.3 "Top bar": a tab root rests on the league wordmark, a pushed page on an empty
// centre; the page's own title — Matchup: the score — fades in once its large title has scrolled under the bar). The
// page publishes; the shell's `ScrollTitle` reads.
//
//   - `ShellProvider` is mounted once, in the app shell (src/components/layout/app-shell.tsx).
//   - Pages publish through `PageHeader` (which renders `<PublishShellContext/>`), or, with a custom header, by
//     calling `usePublishContext({ title, shortTitle?, context?, button? })` in a client component. The hook returns a
//     callback ref: attach it to the custom header so the shell can watch it scroll away.
//   - `button`: the bar's centre becomes a button, shown at rest and scrolled (the Message Board: "# General ▾" opens
//     the channel list). Its `onClick` may change identity on every render; the shell always calls the latest one.
//   - `useShellTitle()` → `{ title, shortTitle, context, button, largeTitleRef, version }`. `largeTitleRef.current` is
//     the element to observe (an IntersectionObserver); `version` changes whenever the publisher or that element
//     changes, so an effect that depends on it re-observes.
//
// Publishing clears on unmount, so a page that publishes nothing leaves the bar's resting centre. Several publishers
// stack: the most recent one wins until it unmounts. Without a provider (auth pages, tests) every call is a harmless
// no-op.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A title button: the bar's centre as a control that opens a sheet or menu (a ▾ follows the label). */
export type ShellTitleButton = {
  /** the button's text, Title Case as written ("# General"); plain text reads best */
  label: ReactNode;
  onClick: () => void;
  /** what it opens (aria-haspopup); default "dialog" (a Modal sheet) */
  haspopup?: "dialog" | "menu" | "listbox";
  /** whether what it opens is open now (aria-expanded) */
  expanded?: boolean;
  /** the accessible name when the label alone does not say what the button does ("Channel: General. Switch channel") */
  ariaLabel?: string;
};

export type ShellTitleInput = {
  /** the page's title (plain text reads best in the bar) */
  title?: ReactNode;
  /** a shorter form for narrow bars ("Playoff Odds" → "Odds") */
  shortTitle?: ReactNode;
  /** what the bar shows instead of the title once the page scrolls (Matchup: the live score) */
  context?: ReactNode;
  /** the bar's centre is this button instead, at rest and scrolled (phones; the page keeps its own header from md) */
  button?: ShellTitleButton;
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
    () => ({ title: state.top?.title, shortTitle: state.top?.shortTitle, context: state.top?.context, button: state.top?.button, largeTitleRef, version: state.version }),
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
export function usePublishContext({ title, shortTitle, context, button }: ShellTitleInput): (el: HTMLElement | null) => void {
  const actions = useContext(ActionsContext);
  const idRef = useRef(0);
  if (idRef.current === 0) idRef.current = ++seq;
  const [el, setEl] = useState<HTMLElement | null>(null);

  // the title button is republished only when what it shows changes; its click always runs the caller's latest handler
  const onClickRef = useRef<(() => void) | undefined>(button?.onClick);
  useIsoLayoutEffect(() => {
    onClickRef.current = button?.onClick;
  });
  const hasButton = !!button;
  const { label: btnLabel, haspopup: btnPopup, expanded: btnExpanded, ariaLabel: btnAria } = button ?? {};
  const btn = useMemo<ShellTitleButton | undefined>(
    () => (hasButton ? { label: btnLabel, haspopup: btnPopup, expanded: btnExpanded, ariaLabel: btnAria, onClick: () => onClickRef.current?.() } : undefined),
    [hasButton, btnLabel, btnPopup, btnExpanded, btnAria],
  );

  useIsoLayoutEffect(() => {
    actions?.set({ id: idRef.current, title, shortTitle, context, button: btn, el });
  }, [actions, title, shortTitle, context, btn, el]);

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
