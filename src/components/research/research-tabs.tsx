"use client";
// Research's sub-tab strip: text tabs with a 4px blue underline under the selected label, 48 tall, sticky under the
// phone top bar (the grey bars and table headers of Research's lists stick under it: RESEARCH_STUCK_TOP). One
// horizontal scroller (no scrollbar); the selected tab is scrolled into view inside the strip (never the page).
// Keyboard: roving tabindex; ArrowLeft / ArrowRight move to the next tab and open it, Home / End the first / last.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export const RESEARCH_TABS = [
  { href: "/research", label: "News" },
  { href: "/research/stats", label: "Stats" },
  { href: "/research/rankings", label: "Rankings" },
  { href: "/research/depth-charts", label: "Depth Charts" },
  { href: "/research/trends", label: "Trends" },
  { href: "/research/adp", label: "ADP" },
  { href: "/research/injuries", label: "Injuries" },
] as const;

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

export function ResearchTabs() {
  const pathname = usePathname() ?? "/research";
  const router = useRouter();
  const active = activeIndex(pathname);
  const strip = useRef<HTMLDivElement>(null);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    settleResearchScroll();
  }, [pathname]);

  // keep the selected tab inside the strip's visible range (8px of air), without moving the page
  useEffect(() => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!el || !tab) return;
    const left = tab.offsetLeft - 8;
    const right = tab.offsetLeft + tab.offsetWidth + 8;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
  }, [active]);

  function onKeyDown(e: React.KeyboardEvent) {
    const n = RESEARCH_TABS.length;
    const next =
      e.key === "ArrowRight" ? (active + 1) % n : e.key === "ArrowLeft" ? (active - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next == null) return;
    e.preventDefault();
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
    router.push(RESEARCH_TABS[next].href, { scroll: false });
  }

  return (
    <>
    <div data-research-rest="" aria-hidden className="h-0" />
    <div
      data-research-tabs=""
      className="relative -mx-4 bg-panel shadow-[inset_0_-1px_0_rgb(var(--c-line))] max-md:sticky max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))] max-md:z-[11]"
    >
      <nav aria-label="Research">
        <div
          ref={strip}
          onKeyDown={onKeyDown}
          className="flex h-12 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 [scrollbar-width:none] after:block after:shrink-0 after:basis-2 after:content-[''] [&::-webkit-scrollbar]:hidden"
        >
          {RESEARCH_TABS.map((t, i) => {
            const selected = i === active;
            return (
              <Link
                key={t.href}
                href={t.href}
                data-tab={i}
                aria-current={selected ? "page" : undefined}
                tabIndex={selected ? 0 : -1}
                scroll={false}
                className={cn(
                  "relative flex min-w-11 shrink-0 justify-center whitespace-nowrap px-2 pt-3.5 text-callout transition-colors duration-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500",
                  selected
                    ? "text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-1 after:rounded-t-[3px] after:bg-brand-600 dark:after:bg-brand-400"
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
