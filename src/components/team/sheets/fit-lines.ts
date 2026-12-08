"use client";
// Fit a roster row's game line before cutting it (prototype fitLines, system.md §7 Fit). A line is built from parts
// that each say at which level they drop (`data-drop`): 1 = " · Final" and a kickoff's " PM", 2 = " vs NO", 3 = the
// live NFL score. Every line of one list (the closest role="list", else the observed root) takes the same level — one
// structure per list — and a level is used only when a line it would shorten is still cut. `truncate` stays on the
// line as the last resort. The level is written as data-fit="l1" | "l2" | "l3" on each line (`group/gl`), and the
// parts hide with the FIT_DROP classes below.
import { useCallback, useRef } from "react";

/** Classes for a line part that drops at level 1, 2 or 3 (the line carries `group/gl` and `data-gl`). */
export const FIT_DROP = {
  1: "group-data-[fit]/gl:hidden",
  2: "group-data-[fit=l2]/gl:hidden group-data-[fit=l3]/gl:hidden",
  3: "group-data-[fit=l3]/gl:hidden",
} as const;

const LEVELS = ["", "l1", "l2", "l3"] as const;

/** Does the line's content need more room than its box (measured with a range, so a sub-pixel overflow counts)? */
function over(el: HTMLElement, rg: Range): boolean {
  const cs = getComputedStyle(el);
  const box = el.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  if (box <= 0) return false; // not laid out (a hidden segment)
  rg.selectNodeContents(el);
  return rg.getBoundingClientRect().width > box + 0.01;
}

/** Give every game line under `root` the smallest level that fits it (per list). */
export function fitGameLines(root: HTMLElement) {
  const lines = [...root.querySelectorAll<HTMLElement>("[data-gl]")];
  if (!lines.length) return;
  const groups = new Map<Element, HTMLElement[]>();
  for (const el of lines) {
    const key = el.closest('[role="list"]') ?? root;
    const g = groups.get(key);
    if (g) g.push(el);
    else groups.set(key, [el]);
  }
  const rg = document.createRange();
  for (const els of groups.values()) {
    let level = 0;
    for (const el of els) el.removeAttribute("data-fit");
    for (let lv = 1; lv <= 3; lv++) {
      if (!els.some((el) => el.querySelector(`[data-drop="${lv}"]`) && over(el, rg))) continue;
      level = lv;
      for (const el of els) el.setAttribute("data-fit", LEVELS[lv]!);
    }
    if (!level) for (const el of els) el.removeAttribute("data-fit");
  }
}

/** Watch `el`: refit on resize, on content changes (live points, moves) and once the fonts load. Returns a cleanup. */
function observe(el: HTMLElement): () => void {
  let raf = 0;
  const run = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => fitGameLines(el));
  };
  run();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
  ro?.observe(el);
  // content only (not attributes): writing data-fit must not trigger another pass
  const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(run) : null;
  mo?.observe(el, { childList: true, subtree: true, characterData: true });
  let alive = true;
  document.fonts?.ready.then(() => alive && run()).catch(() => {});
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    mo?.disconnect();
  };
}

/** A callback ref that keeps the game lines inside the element fitted (attach it to a list's or a sheet's root). */
export function useFitGameLines(): (el: HTMLElement | null) => void {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    cleanup.current?.();
    cleanup.current = el ? observe(el) : null;
  }, []);
}
