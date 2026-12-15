"use client";
// Research's sub-tab strip (Press Box tabs, DESIGN §10: the pattern for five or more sub-tabs): the seven pages of
// nav-config's RESEARCH_PAGES, in its order and with its names, in the voice (14/16 caps), 40 tall on a 1px hairline;
// the selected tab ink over a 3px accent underline. Sticky under the phone top bar: `data-sticky-subnav` makes the
// sticky section bars (and anchor jumps) clear it. One horizontal scroller (no scrollbar) that fades 24px on the edge
// with more tabs; the selected tab is scrolled into view inside the strip (never the page), again once the fonts load.
// Keyboard: roving tabindex; ArrowLeft / ArrowRight move to the next tab and open it, Home / End the first / last.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { RESEARCH_PAGES } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The strip's tabs: nav-config's Research pages (the desktop Research menu and the phone sheet read the same list). */
export const RESEARCH_TABS = RESEARCH_PAGES.map((p) => ({ key: p.key, label: p.title, href: p.href }));

/**
 * After a sub-tab switch or a filter pick: a stuck strip stays stuck and the new panel starts at its top under it
 * (scroll to the strip's resting place when the page is below it); a page above that point does not move.
 */
export function settleResearchScroll() {
  if (typeof window === "undefined") return;
  const sentinel = document.querySelector<HTMLElement>("[data-research-rest]");
  const wrap = document.querySelector<HTMLElement>("[data-research-tabs]");
  if (!sentinel || !wrap) return;
  const stickTop = parseFloat(getComputedStyle(wrap).top) || 0;
  const rest = Math.max(0, Math.round(sentinel.getBoundingClientRect().top + window.scrollY - stickTop));
  if (window.scrollY > rest) window.scrollTo({ top: rest });
}

function activeIndex(pathname: string): number {
  let best = 0;
  RESEARCH_TABS.forEach((t, i) => {
    if (i > 0 && (pathname === t.href || pathname.startsWith(`${t.href}/`))) best = i;
  });
  return best;
}

/** The fade's room: a tab is "in view" only clear of the 24px fade at either edge. */
const FADE = 24;

type Fade = "" | "l" | "r" | "lr";

export function ResearchTabs() {
  const pathname = usePathname() ?? "/research";
  const router = useRouter();
  const active = activeIndex(pathname);
  const strip = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<Fade>("");

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    settleResearchScroll();
  }, [pathname]);

  // the 24px fade on the edge that has more tabs
  const updateFade = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max - el.scrollLeft > 2;
    setFade(left && right ? "lr" : left ? "l" : right ? "r" : "");
  }, []);

  // keep the selected tab clear of the fades (centred when it was out of view), without moving the page
  const showActive = useCallback(() => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!el || !tab) return;
    const left = tab.offsetLeft - FADE;
    const right = tab.offsetLeft + tab.offsetWidth + FADE;
    if (left < el.scrollLeft || right > el.scrollLeft + el.clientWidth) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
    updateFade();
  }, [active, updateFade]);

  useIsoLayoutEffect(() => {
    showActive();
    // the voice font changes the tab widths: place the selected tab again once it has loaded, unless the user has
    // scrolled the strip meanwhile
    const el = strip.current;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!el || !fonts || fonts.status === "loaded") return;
    let touched = false;
    const mark = () => (touched = true);
    el.addEventListener("pointerdown", mark, { passive: true });
    el.addEventListener("wheel", mark, { passive: true });
    let alive = true;
    fonts.ready.then(() => alive && !touched && showActive()).catch(() => {});
    return () => {
      alive = false;
      el.removeEventListener("pointerdown", mark);
      el.removeEventListener("wheel", mark);
    };
  }, [showActive]);

  useEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateFade);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateFade]);

  function onKeyDown(e: React.KeyboardEvent) {
    const n = RESEARCH_TABS.length;
    const next =
      e.key === "ArrowRight" ? (active + 1) % n : e.key === "ArrowLeft" ? (active - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next == null) return;
    e.preventDefault();
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
    router.push(RESEARCH_TABS[next]!.href, { scroll: false });
  }

  return (
    <>
      <div data-research-rest="" aria-hidden className="h-0" />
      <div
        data-research-tabs=""
        data-sticky-subnav=""
        className="relative -mx-4 bg-panel shadow-[inset_0_-1px_0_rgb(var(--c-line))] forced-colors:border-b forced-colors:border-[CanvasText] max-md:sticky max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))] max-md:z-[11]"
      >
        <nav aria-label="Research">
          <div
            ref={strip}
            onKeyDown={onKeyDown}
            onScroll={updateFade}
            data-fade={fade || undefined}
            className="scroll-fade flex h-10 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 [scrollbar-width:none] after:block after:shrink-0 after:basis-2 after:content-[''] [&::-webkit-scrollbar]:hidden"
          >
            {RESEARCH_TABS.map((t, i) => {
              const selected = i === active;
              return (
                <Link
                  key={t.key}
                  href={t.href}
                  data-tab={i}
                  aria-current={selected ? "page" : undefined}
                  tabIndex={selected ? 0 : -1}
                  scroll={false}
                  className={cn(
                    "relative flex min-w-11 shrink-0 items-center justify-center whitespace-nowrap px-2 font-voice uppercase text-tab transition-colors duration-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                    selected
                      ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-[3px] after:bg-accent after:content-[''] after:[print-color-adjust:exact] forced-colors:after:bg-[Highlight]"
                      : "text-muted active:text-ink [@media(hover:hover)]:hover:text-ink",
                  )}
                >
                  {t.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </>
  );
}
