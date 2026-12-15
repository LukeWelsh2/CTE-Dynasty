"use client";
// Horizontally scrolling row (tabs, pills, the score ticker): snaps to its children, fades the edge that has
// more content (so phones show the row scrolls) and scrolls the active child into view on mount. It is its
// own module (no imports from ./core) so server components like TabLinks can render it. `gutter` runs the row to the
// screen edges on phones while snapped children keep the 16px page gutter (scroll padding).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Fade = "" | "l" | "r" | "lr";

/** Edge-to-edge on phones: -16px margins, 16px padding and 16px scroll padding, so the first chip snaps to the
 *  gutter, not the screen edge; "sm" / "md" go back inside the page column from that width. */
const GUTTER = {
  all: "-mx-4 px-4 scroll-px-4",
  sm: "-mx-4 px-4 scroll-px-4 sm:mx-0 sm:px-0 sm:scroll-px-0",
  md: "-mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:scroll-px-0",
} as const;

export function ScrollRow({
  as: Tag = "div",
  className,
  children,
  snap = true,
  gutter,
  ...rest
}: {
  as?: "div" | "nav" | "ul";
  className?: string;
  children: React.ReactNode;
  /** snap children to the start edge while scrolling (default on) */
  snap?: boolean;
  /** run edge to edge on phones and keep the 16px gutter when snapping: `true` at every width, "sm" / "md" up to
   *  that width */
  gutter?: boolean | "sm" | "md";
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = useRef<HTMLElement | null>(null);
  const [fade, setFade] = useState<Fade>("");

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max - el.scrollLeft > 2;
    setFade(left && right ? "lr" : left ? "l" : right ? "r" : "");
  }, []);

  // bring the active tab / pill into view (centered) without scrolling the page vertically
  const centerActive = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"], [data-active="true"]');
    if (active && el.scrollWidth > el.clientWidth) {
      const s = el.getBoundingClientRect();
      const a = active.getBoundingClientRect();
      if (a.left < s.left || a.right > s.right) el.scrollLeft += a.left - s.left - (s.width - a.width) / 2;
    }
    update();
  }, [update]);

  useIsoLayoutEffect(() => {
    centerActive();
    // the web fonts change chip widths: centre again once they have loaded, unless the user has scrolled the row
    const el = ref.current;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!el || !fonts || fonts.status === "loaded") return;
    let touched = false;
    const mark = () => (touched = true);
    el.addEventListener("pointerdown", mark, { passive: true });
    el.addEventListener("wheel", mark, { passive: true });
    let alive = true;
    fonts.ready.then(() => alive && !touched && centerActive()).catch(() => {});
    return () => {
      alive = false;
      el.removeEventListener("pointerdown", mark);
      el.removeEventListener("wheel", mark);
    };
  }, [centerActive]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => ro.disconnect();
  }, [update, children]);

  return (
    <Tag
      ref={ref as never}
      onScroll={update}
      data-fade={fade || undefined}
      className={cn(
        "scroll-thin scroll-fade flex overflow-x-auto overscroll-x-contain",
        snap && "snap-x snap-proximity [&>*]:snap-start",
        gutter && GUTTER[gutter === true ? "all" : gutter],
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
