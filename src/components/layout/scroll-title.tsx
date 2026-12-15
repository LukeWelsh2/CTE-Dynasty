"use client";
// The phone top bar's centre and the shell's back-navigation memory (design system v4 §7 "Top bar", §12 #13).
//
//   - `ScrollTitle`: at rest a tab root shows the league wordmark and a pushed page an empty centre (`home` = null);
//     once the page's large title (published through the kit's shell context: `PageHeader`, or `usePublishContext`)
//     has scrolled under the bar, the page's context (Matchup: the score) or title cross-fades in, in the same spot,
//     upright in the voice (17px caps). A page that publishes a title button (the Message Board's channel picker) gets
//     that button as the centre, at rest and scrolled. Every title fits by one rule: centred on the screen when it fits
//     twice the smaller half of the room between the bar's chrome (left circle + 8 … pill group − 8); otherwise slid
//     off centre to the nearest place inside the room; otherwise the published `shortTitle` (or, for a plain title that
//     is the page's name in nav-config's PAGE_TITLES, its short form there). Only a title too long even then is cut
//     with an ellipsis inside the room (a page that shows a time or a score publishes a short form).
//   - `ShellHistory` (mounted once, by the top bar): keeps this tab's stack of in-app pages in sessionStorage, so the
//     back circle knows whether Back stays in the app, and remembers each page's scroll position, restoring it after a
//     Back / Forward when the page did not restore it itself. An in-app link to another page's `#anchor` (a stored
//     notification's `/waivers#results`) scrolls to that section once the page has rendered it, and so does a full
//     page load of one (`/league#notes` from a phone alert, `/waivers#order`, `/team/keepers#league`).
//   - `useShellBack(path)`: the back circle's action — router.back() when the previous page was in the app, else the
//     current tab's root (`backRootFor`).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useShellTitle } from "@/components/ui/shell-context";
import { backRootFor, normalizePath, pageName } from "./nav-config";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// ───────── Fit rule (pure) ─────────

export type TitleFit = { mode: "centre" } | { mode: "shift"; left: number } | { mode: "over" };

/**
 * Where a title `w` px wide goes in a bar whose free room runs from `L` to `R` (the chrome's edges ± 8) with the
 * screen centre at `c` (all in the same coordinates). Centred when it fits twice the smaller half-room; else the
 * nearest left edge inside the room (whole pixels, rounded away from the control it is pushed against); else "over"
 * (take the short form).
 */
export function fitTitle(w: number, L: number, R: number, c: number): TitleFit {
  const half = Math.min(c - L, R - c);
  // no tolerance here: the centred slot is exactly 2 × half wide, and a title that truncates inside itself (a TeamName)
  // would draw a stray "…" for a sub-pixel overflow; slid off centre by a pixel it shows whole
  if (w <= 2 * half) return { mode: "centre" };
  if (w <= R - L + 0.5) {
    const want = c - w / 2;
    const hi = R - w;
    if (want <= L) return { mode: "shift", left: Math.ceil(L) };
    if (want >= hi) return { mode: "shift", left: Math.floor(hi) };
    return { mode: "shift", left: Math.round(want) };
  }
  return { mode: "over" };
}

/** Place one title slot by the fit rule. Returns false when it does not fit even off centre. */
function placeSlot(bar: HTMLElement, slot: HTMLElement, inner: HTMLElement, clipIfOver: boolean): boolean {
  slot.style.cssText = "";
  inner.classList.remove("truncate");
  const left = bar.querySelector<HTMLElement>("[data-tb-left]");
  const right = bar.querySelector<HTMLElement>("[data-tb-right]");
  const br = bar.getBoundingClientRect();
  if (!left || !right || br.width === 0) return true;
  const L = left.getBoundingClientRect().right + 8 - br.left;
  const R = right.getBoundingClientRect().left - 8 - br.left;
  const c = br.width / 2;
  // the title's own (natural) width, measured with the slot uncapped: in the centred slot the inner span is capped
  // (max-w-full), and a rich title (logo + name, a one-line TeamName) then truncates inside its own `min-w-0 truncate`
  // part, which scrollWidth cannot see — the capped width would always say "fits centred" and cut it short
  slot.style.cssText = "max-width:none;width:max-content";
  // plus the slot's own side padding (only the title button has any, px-2): the box set below must hold it too
  const cs = getComputedStyle(slot);
  const w = Math.max(inner.getBoundingClientRect().width, inner.scrollWidth) + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  slot.style.cssText = "";
  const fit = fitTitle(w, L, R, c);
  if (fit.mode === "centre") return true;
  if (fit.mode === "shift") {
    slot.style.cssText = `left:${fit.left}px;transform:none;max-width:none;width:${Math.ceil(w)}px`;
    return true;
  }
  if (clipIfOver) {
    slot.style.cssText = `left:${Math.ceil(L)}px;transform:none;max-width:none;width:${Math.max(0, Math.floor(R - L))}px`;
    inner.classList.add("truncate");
  }
  return false;
}

// ───────── ScrollTitle ─────────

const SLOT =
  // the CSS box before measuring (and whenever the title fits centred): centred on the bar, as wide as twice the smaller
  // half-room (the pill group, 99, is the wider side): 100% − 2 × (16 + 99 + 8). The voice, upright 17px caps (the
  // wordmark leans on its own)
  "absolute left-1/2 top-1 flex h-[45px] max-w-[calc(100%-246px)] -translate-x-1/2 items-center justify-center overflow-hidden whitespace-nowrap font-voice uppercase text-bar text-ink transition-opacity duration-quick ease-out";

const filled = (n: ReactNode) => n != null && n !== false && n !== "";

/**
 * The top bar's centre on phones. `home` is shown at rest (the league wordmark on a tab root; null on a pushed page,
 * which rests empty); the page's published context (or title) replaces it once the page's large title has scrolled
 * under the bar, and a published title button replaces both. `barRef` is the bar row; its `[data-tb-left]` and
 * `[data-tb-right]` children are the chrome the title must clear.
 */
export function ScrollTitle({ home, barRef }: { home: ReactNode; barRef: RefObject<HTMLElement | null> }) {
  const { title, shortTitle, context, button, largeTitleRef, version } = useShellTitle();
  const path = usePathname() ?? "/";
  const [past, setPast] = useState(false);
  const [short, setShort] = useState(false);
  const homeSlot = useRef<HTMLSpanElement>(null);
  const homeInner = useRef<HTMLSpanElement>(null);
  const ctxSlot = useRef<HTMLSpanElement>(null);
  const ctxInner = useRef<HTMLSpanElement>(null);
  const btnSlot = useRef<HTMLButtonElement>(null);
  const btnInner = useRef<HTMLSpanElement>(null);

  const full = context ?? title;
  const hasCtx = filled(full);
  // a plain title that is this page's name in the title map borrows the map's short form when it published none
  const mapped = pageName(path);
  const shortForm = filled(shortTitle) ? shortTitle : !filled(context) && typeof title === "string" && mapped?.short && mapped.title === title ? mapped.short : null;
  const hasShort = filled(shortForm);
  const shown = hasCtx && past && !button;

  // a new publisher starts from its full form
  useEffect(() => setShort(false), [version]);

  // the large title scrolled under the bar → the context takes the league name's place
  useEffect(() => {
    const el = largeTitleRef.current;
    if (!el) {
      // a publisher without an element to watch: its title shows once the page scrolls at all
      const on = () => setPast(window.scrollY > 40);
      on();
      window.addEventListener("scroll", on, { passive: true });
      return () => window.removeEventListener("scroll", on);
    }
    if (typeof IntersectionObserver === "undefined") return;
    let io: IntersectionObserver | null = null;
    let lastTop = -1;
    const make = () => {
      const bar = barRef.current?.closest("header") ?? barRef.current;
      const top = Math.max(0, Math.round(bar?.getBoundingClientRect().bottom ?? 0));
      if (top === lastTop && io) return;
      lastTop = top;
      io?.disconnect();
      io = new IntersectionObserver(
        ([e]) => {
          if (!e) return;
          const edge = e.rootBounds ? e.rootBounds.top : top;
          setPast(!e.isIntersecting && e.boundingClientRect.bottom <= edge + 1);
        },
        { rootMargin: `-${top}px 0px 0px 0px`, threshold: [0, 1] },
      );
      io.observe(el);
    };
    make();
    window.addEventListener("resize", make);
    return () => {
      io?.disconnect();
      window.removeEventListener("resize", make);
    };
  }, [largeTitleRef, barRef, version]);

  // fit both titles (and again on resize and once the web font is in)
  const fit = useCallback(() => {
    const bar = barRef.current;
    if (!bar) return;
    if (homeSlot.current && homeInner.current) placeSlot(bar, homeSlot.current, homeInner.current, true);
    if (btnSlot.current && btnInner.current) placeSlot(bar, btnSlot.current, btnInner.current, true);
    if (ctxSlot.current && ctxInner.current) {
      const ok = placeSlot(bar, ctxSlot.current, ctxInner.current, short || !hasShort);
      if (!ok && !short && hasShort) setShort(true);
    }
  }, [barRef, short, hasShort]);
  useIsoLayoutEffect(fit, [fit, home, full, shortForm, button, version]);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fit()) : null;
    ro?.observe(bar);
    let alive = true;
    document.fonts?.ready.then(() => alive && fit()).catch(() => undefined);
    return () => {
      alive = false;
      ro?.disconnect();
    };
  }, [barRef, fit]);

  if (button)
    return (
      <button
        ref={btnSlot}
        type="button"
        onClick={button.onClick}
        aria-haspopup={button.haspopup ?? "dialog"}
        aria-expanded={button.expanded}
        aria-label={button.ariaLabel}
        className={cn(SLOT, "rounded-full px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:opacity-60")}
      >
        <span ref={btnInner} className="inline-flex min-w-0 max-w-full items-center gap-1">
          <span className="min-w-0 truncate">{button.label}</span>
          <ChevronDown size={15} strokeWidth={2.5} aria-hidden className="shrink-0 text-muted" />
        </span>
      </button>
    );

  return (
    <>
      <span ref={homeSlot} aria-hidden={shown || undefined} className={cn(SLOT, shown ? "pointer-events-none opacity-0" : "opacity-100")}>
        <span ref={homeInner} className="inline-block min-w-0 max-w-full">
          {home}
        </span>
      </span>
      {hasCtx && (
        <span ref={ctxSlot} aria-hidden={!shown || undefined} className={cn(SLOT, "tabular-nums", shown ? "opacity-100" : "pointer-events-none opacity-0")}>
          <span ref={ctxInner} className="inline-block min-w-0 max-w-full">
            {short && hasShort ? shortForm : full}
          </span>
        </span>
      )}
    </>
  );
}

// ───────── In-app history (pure) ─────────

const NAV_KEY = "cte-nav-stack";
const SCROLL_PREFIX = "cte-scroll:";
const NAV_MAX = 50;

/**
 * The page stack when the app (re)loads. A reload keeps it (its top is this page); a Back / Forward into the app
 * trims it to this page; any other load (a typed URL, a link from outside, a full-page link) starts a new stack.
 */
export function loadNavStack(stack: readonly string[], path: string, navType: string): string[] {
  const p = normalizePath(path);
  if (navType === "reload" && stack[stack.length - 1] === p) return [...stack];
  if (navType === "back_forward") {
    const i = stack.lastIndexOf(p);
    if (i >= 0) return stack.slice(0, i + 1);
  }
  return [p];
}

/** The page stack after an in-app navigation: a push adds the page; a Back onto the page below pops. */
export function stepNavStack(stack: readonly string[], path: string, kind: "push" | "pop"): string[] {
  const p = normalizePath(path);
  const top = stack[stack.length - 1];
  if (top === p) return [...stack]; // only the query or hash changed
  if (kind === "pop" && stack[stack.length - 2] === p) return stack.slice(0, -1);
  return [...stack, p].slice(-NAV_MAX); // a push, or a Forward (whose entries a Back already dropped)
}

/** Whether Back from `path` stays in the app (the page under it in this tab's stack was ours). */
export function canGoBackInApp(stack: readonly string[], path: string): boolean {
  return stack.length >= 2 && stack[stack.length - 1] === normalizePath(path);
}

function readStack(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(NAV_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}
function writeStack(stack: string[]) {
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify(stack));
  } catch {}
}
function readScroll(key: string): number | null {
  try {
    const v = sessionStorage.getItem(SCROLL_PREFIX + key);
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
function writeScroll(key: string, y: number) {
  try {
    sessionStorage.setItem(SCROLL_PREFIX + key, String(Math.round(y)));
  } catch {}
}

// ───────── ShellHistory (runtime) ─────────

let popMark: { key: string; y: number | null; at: number } | null = null;
let committedKey: string | null = null;
let restoring = false;

/** After a Back / Forward: if the page is not at its saved place once it has rendered, put it there (≤ 1s). */
function restoreScroll(y: number) {
  restoring = true;
  let cancelled = false;
  let stable = 0;
  const t0 = performance.now();
  const cancel = () => {
    cancelled = true;
  };
  const opts = { passive: true, once: true } as const;
  window.addEventListener("wheel", cancel, opts);
  window.addEventListener("touchstart", cancel, opts);
  window.addEventListener("keydown", cancel, { once: true });
  const done = () => {
    restoring = false;
    window.removeEventListener("wheel", cancel);
    window.removeEventListener("touchstart", cancel);
    window.removeEventListener("keydown", cancel);
  };
  const tick = () => {
    if (cancelled) return done();
    if (Math.abs(window.scrollY - y) <= 10) {
      // the page (or we) restored it: hold it two frames so a late layout shift is caught
      if (++stable >= 2) return done();
    } else {
      stable = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max >= y - 10) window.scrollTo(0, Math.min(y, max));
    }
    if (performance.now() - t0 > 1000) return done();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The element id a URL's `#hash` names ("" for none): "#results" → "results", "#a%20b" → "a b". */
export function hashTargetId(hash: string): string {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * After an in-app navigation to `/page#id`: Next scrolls to the hash while the route's loading skeleton is still up
 * (the section does not exist yet), so wait — up to 8s — until the skeleton has gone and the element exists, then
 * bring it to the top (html `scroll-padding-top` clears the phone top bar). For 600ms after that it is kept there
 * if streamed content above shifts it. Any wheel, touch or key from the user stops it.
 */
function scrollToHash(id: string) {
  restoring = true;
  let cancelled = false;
  const t0 = performance.now();
  let landedAt = 0;
  let landedTop = 0;
  const cancel = () => {
    cancelled = true;
  };
  window.addEventListener("wheel", cancel, { passive: true, once: true });
  window.addEventListener("touchstart", cancel, { passive: true, once: true });
  window.addEventListener("keydown", cancel, { once: true });
  const done = () => {
    restoring = false;
    window.removeEventListener("wheel", cancel);
    window.removeEventListener("touchstart", cancel);
    window.removeEventListener("keydown", cancel);
  };
  const tick = () => {
    if (cancelled || hashTargetId(location.hash) !== id) return done();
    const now = performance.now();
    const el = document.querySelector("main .skeleton") ? null : document.getElementById(id);
    if (!landedAt) {
      if (el) {
        el.scrollIntoView({ block: "start" });
        landedAt = now;
        landedTop = el.getBoundingClientRect().top;
      } else if (now - t0 > 8000) return done();
    } else {
      if (!el || now - landedAt > 600) return done();
      if (Math.abs(el.getBoundingClientRect().top - landedTop) > 8) el.scrollIntoView({ block: "start" });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Mounted once (the top bar, inside a Suspense boundary: it reads `useSearchParams`). Tracks this tab's in-app page
 * stack and every page's scroll position (sessionStorage), restores the position after a Back / Forward when the page
 * did not, and brings a pushed page's `#anchor` into view once it has rendered.
 */
export function ShellHistory(): null {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const first = useRef(true);

  // Back / Forward: note where we arrived and the place saved for it (read now, before any scroll event of the traverse)
  useEffect(() => {
    const onPop = () => {
      const key = location.pathname + location.search;
      if (key === committedKey) return; // a sheet's history entry (same page)
      const mark = { key, y: readScroll(key), at: Date.now() };
      popMark = mark;
      restoring = true;
      // never stop saving for good if that page never commits
      setTimeout(() => {
        if (popMark === mark) {
          popMark = null;
          restoring = false;
        }
      }, 3000);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // remember the scroll position of the page we are on
  useEffect(() => {
    let raf = 0;
    const save = () => {
      raf = 0;
      if (!restoring) writeScroll(location.pathname + location.search, window.scrollY);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(save);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  // every committed page: update the stack; after a Back / Forward, restore the scroll
  useEffect(() => {
    const key = pathname + (search ? `?${search}` : "");
    if (first.current) {
      first.current = false;
      let navType = "navigate";
      try {
        navType = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type ?? "navigate";
      } catch {}
      writeStack(loadNavStack(readStack(), pathname, navType));
      committedKey = key;
      // a full page load of /page#id (a link from another site, a phone alert, a bookmark): the browser's own fragment
      // scroll can run while the page is still its loading skeleton and land at the top — bring the section in once
      // it exists (/league#notes, /waivers#order, /team/keepers#league). Not on a reload: the browser restores that.
      const firstHash = hashTargetId(location.hash);
      if (firstHash && navType === "navigate") scrollToHash(firstHash);
      return;
    }
    const pop = popMark && popMark.key === key && Date.now() - popMark.at < 3000 ? popMark : null;
    popMark = null;
    writeStack(stepNavStack(readStack(), pathname, pop ? "pop" : "push"));
    committedKey = key;
    const hashId = hashTargetId(location.hash);
    if (pop && pop.y != null && !hashId) restoreScroll(pop.y);
    else if (!pop && hashId) scrollToHash(hashId);
    else restoring = false;
  }, [pathname, search]);

  return null;
}

/** The back circle's action: Back when the page below in this tab was ours, else the tab's root page. */
export function useShellBack(path: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    if (canGoBackInApp(readStack(), path)) router.back();
    else router.push(backRootFor(path));
  }, [router, path]);
}
