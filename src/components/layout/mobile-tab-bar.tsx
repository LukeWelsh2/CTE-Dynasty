"use client";
// The phone tab bar (below md), design system v4 §7 "Tab bar": a frosted capsule floating 63px high, inset 17px from
// the screen edges and `--tabbar-gap` (21px, or tucked into the home-indicator area) above the bottom. The selected
// tab sits on an 80×52 grey track capsule with an accent label and its filled glyph; the others are ink. Labels are
// the voice in 12px caps (600, +0.04em: 'RESEARCH' is 55px of the ~66px each tab gets at 360). The set and
// the paths each tab owns live in nav-config.ts (PHONE_TABS); `--tabbar-gap` / `--tabbar-h` come from globals.css,
// so `<main>`, fixed bottom bars and toasts clear the bar.
//
// Interactions (prototype #13 / #18):
//   - tapping the current tab on its root scrolls to the top;
//   - each tab remembers its root's scroll: leaving a tab root saves scrollY in sessionStorage
//     (`cte-tab-scroll:<tabKey>`); a tab tap that lands on that root again restores it once the page is tall enough
//     (checked every frame while the page keeps growing; given up after 1.5s without growth, 10s at most, or as soon
//     as the user touches the page).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "@/components/ui/icons";
import { PHONE_TABS, activeTabKey, isResearchRoot, isTabRoot, normalizePath, tabActive, type PhoneTab, type TabKey } from "./nav-config";

// Older imports read `tabActive` from here.
export { tabActive };

// Research is three rising bars (no lens: Research's top bar carries the player search), Moves the ⇄ arrows
const GLYPH: Record<TabKey, IconName> = { roster: "jersey", matchup: "vsBox", research: "researchBars", moves: "moves", league: "trophy" };

const SCROLL_KEY = (k: TabKey) => `cte-tab-scroll:${k}`;
/** where the last tab tap landed (e.g. Matchup's /scoring/my redirects to /scoring/<id>), so that page counts as the root */
const LANDED_KEY = (k: TabKey) => `cte-tab-root:${k}`;

function readStore(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* private mode / storage full: scroll memory is a nicety */
  }
}
function readSaved(k: TabKey): { p: string; y: number } | null {
  const raw = readStore(SCROLL_KEY(k));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { p?: unknown; y?: unknown };
    return typeof v.p === "string" && typeof v.y === "number" && Number.isFinite(v.y) ? { p: v.p, y: v.y } : null;
  } catch {
    return null;
  }
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Whether `p` is the root page of tab `k`: where its last tab tap landed, else a static root (nav-config isTabRoot),
 *  except the tab's own href once a tap showed it redirects elsewhere (Matchup's /scoring/my → /scoring/<id>). */
function isRootFor(p: string, k: TabKey): boolean {
  const landed = readStore(LANDED_KEY(k));
  if (landed === p) return true;
  const tab = PHONE_TABS.find((t) => t.key === k);
  if (landed && tab && p === tab.href) return false;
  return isTabRoot(p);
}

/** The page has rendered: no loading skeleton left in the content area. */
function contentReady(): boolean {
  return !document.querySelector("main .skeleton");
}

/**
 * Scroll to `y` once the page has rendered and is tall enough: waits for the loading skeleton to go (8s at most), then
 * tries every frame while the page is still growing (streamed sections fill in after the skeleton): it gives up 1.5s
 * after the page last grew, 10s after it rendered, or as soon as the user touches the page. For half a second after
 * landing it re-applies the position if something else (a late router scroll) moved it, unless the user has touched
 * the page.
 */
const GROW_IDLE_MS = 1500;
const READY_MAX_MS = 10_000;
function restoreScroll(y: number, alive: () => boolean, onDone: () => void) {
  const t0 = performance.now();
  let readyAt = 0;
  let lastH = 0;
  let grewAt = 0;
  let touched = false;
  const touch = () => (touched = true);
  const evs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  evs.forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
  const stopListening = () => evs.forEach((ev) => window.removeEventListener(ev, touch));
  const step = () => {
    if (!alive() || touched) return stopListening();
    const now = performance.now();
    if (!readyAt) {
      if (contentReady()) readyAt = grewAt = now;
      else if (now - t0 > 8000) return stopListening();
      else return void requestAnimationFrame(step);
    }
    const h = document.documentElement.scrollHeight;
    if (h !== lastH) {
      lastH = h;
      grewAt = now;
    }
    if (h - window.innerHeight >= y - 1) {
      stopListening();
      window.scrollTo(0, y);
      guard(now);
      return;
    }
    if (now - grewAt < GROW_IDLE_MS && now - readyAt < READY_MAX_MS) requestAnimationFrame(step);
    else stopListening();
  };
  const guard = (from: number) => {
    let moved = false;
    const touchAgain = () => (moved = true);
    evs.forEach((ev) => window.addEventListener(ev, touchAgain, { passive: true, once: true }));
    const check = () => {
      if (!alive() || moved || performance.now() - from > 500) {
        evs.forEach((ev) => window.removeEventListener(ev, touchAgain));
        onDone();
        return;
      }
      if (Math.abs(window.scrollY - y) > 40) window.scrollTo(0, y);
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  };
  requestAnimationFrame(step);
}

export function MobileTabBar({ badges = {} }: { badges?: Partial<Record<TabKey, ReactNode>> } = {}) {
  const path = normalizePath(usePathname() ?? "/");

  // ── per-tab scroll memory ──
  // the last scroll position seen, and on which path (read at navigation time, before the new page scrolls)
  const lastY = useRef<{ p: string; y: number }>({ p: path, y: 0 });
  const prevPath = useRef<string | null>(null);
  // a tab tap in flight: every path it lands on within the tab (redirects included) becomes that tab's root
  const pending = useRef<{ key: TabKey; at: number; landed?: string } | null>(null);
  const restoreRun = useRef(0);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        lastY.current = { p: lastY.current.p, y: window.scrollY };
      });
    };
    // any other navigation the user starts (a link, a form, Back) ends a tab tap in flight; a tab tap sets it again
    // in its own click handler, which runs after this capture listener
    const endTap = () => (pending.current = null);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("click", endTap, true);
    window.addEventListener("submit", endTap, true);
    window.addEventListener("popstate", endTap);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("click", endTap, true);
      window.removeEventListener("submit", endTap, true);
      window.removeEventListener("popstate", endTap);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // A layout effect, so it runs in the navigation's commit: no scroll event of the new page has been seen yet, and
  // lastY still holds where the old page was.
  useIsoLayoutEffect(() => {
    const prev = prevPath.current;
    prevPath.current = path;
    if (prev === path) return;

    const pend = pending.current;
    // a redirect hop of the tab tap in flight (/scoring/my → /scoring/<id>): nothing was seen there, nothing to save
    const hop = !!pend && pend.landed === prev;
    if (prev !== null && !hop) {
      const prevKey = activeTabKey(prev);
      if (prevKey && isRootFor(prev, prevKey) && lastY.current.p === prev) {
        writeStore(SCROLL_KEY(prevKey), JSON.stringify({ p: prev, y: Math.round(lastY.current.y) }));
      }
    }
    lastY.current = { p: path, y: 0 };
    // pick up the real position once the new page has settled (Next may or may not have scrolled it)
    const settle = requestAnimationFrame(() => {
      if (lastY.current.p === path) lastY.current = { p: path, y: window.scrollY };
    });

    if (pend && Date.now() - pend.at < 15_000 && activeTabKey(path) === pend.key) {
      // the tap stays alive until the user starts another navigation: a redirect (/scoring/my → /scoring/<id>) lands
      // a second time, and that final page is the tab's root
      pend.landed = path;
      writeStore(LANDED_KEY(pend.key), path);
      const saved = readSaved(pend.key);
      if (saved && saved.p === path && saved.y > 0) {
        const run = ++restoreRun.current;
        restoreScroll(
          saved.y,
          () => run === restoreRun.current && prevPath.current === path,
          () => {
            if (lastY.current.p === path) lastY.current = { p: path, y: window.scrollY };
          },
        );
      }
    } else if (pend) {
      pending.current = null;
    }
    return () => cancelAnimationFrame(settle);
  }, [path]);

  const onTabClick = (e: MouseEvent<HTMLAnchorElement>, tab: PhoneTab) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    restoreRun.current++; // cancel any restore still waiting
    if (path === tab.href || (tabActive(path, tab) && (readStore(LANDED_KEY(tab.key)) === path || (tab.key === "research" && isResearchRoot(path))))) {
      // already on this tab's root (for Research, any of its sub-tabs: the strip switches them): back to the top
      e.preventDefault();
      pending.current = null;
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      return;
    }
    pending.current = { key: tab.key, at: Date.now() };
  };

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "tabbar-float fixed z-tabbar isolate grid h-[calc(var(--tabbar-h)_-_var(--tabbar-gap))] grid-cols-5 rounded-full px-[15.5px] md:hidden",
        "bottom-[var(--tabbar-gap)] left-[calc(17px_+_env(safe-area-inset-left,0px))] right-[calc(17px_+_env(safe-area-inset-right,0px))]",
      )}
    >
      {PHONE_TABS.map((t) => {
        const active = tabActive(path, t);
        const badge = badges[t.key];
        return (
          <Link
            key={t.key}
            href={t.href}
            data-tab={t.key}
            aria-current={active ? "page" : undefined}
            onClick={(e) => onTabClick(e, t)}
            className={cn(
              "relative flex min-w-0 select-none flex-col items-center gap-px whitespace-nowrap pt-[13px] font-voice uppercase text-tabbar [-webkit-tap-highlight-color:transparent]",
              // the 80×52 capsule behind the selected tab (and under a pressed one), centred in the 63px bar
              "before:pointer-events-none before:absolute before:left-1/2 before:top-[5.5px] before:-z-10 before:-ml-10 before:h-[52px] before:w-20 before:rounded-full before:bg-track before:content-['']",
              active ? "text-accent" : "text-ink before:opacity-0 active:before:opacity-100",
            )}
          >
            <Icon name={GLYPH[t.key]} size={22} filled={active} />
            {badge != null && badge !== false && (
              // top-right of the 22px glyph: an 8px dot sits 2px past its right edge, 1px above its top
              <span className="pointer-events-none absolute left-[calc(50%_+_5px)] top-3 z-[1] flex">{badge}</span>
            )}
            <span className="max-w-full overflow-hidden text-ellipsis">{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
