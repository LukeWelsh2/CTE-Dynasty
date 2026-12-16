"use client";
// A live change's tint, replayed on the same element: the `animate-flash` look (the accent at 12%, fading out over
// 1.4 s; theme-aware) as an opacity fade on its own layer, which runs on the compositor. Remounting a tile, block or cell (a key that
// changes with the score) to restart a CSS animation rebuilt its DOM, restarted its live dot's ping and prefetched its
// link again on every score change.
//   <Link className="relative isolate …"><Flash at={flashAt} />…</Link>   `at`: the change's Date.now()
// The parent needs `relative isolate`: the tint sits under the content and over the parent's own background.
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const MS = 1400;

export function Flash({ at, className }: { at?: number | null; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    // only a fresh change: a tile or cell that mounts later (a segment opened afterwards) doesn't replay an old one
    if (!at || !el || typeof el.animate !== "function" || Date.now() - at > MS) return;
    for (const a of el.getAnimations?.() ?? []) a.cancel();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 1 : MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [at]);
  return <span ref={ref} aria-hidden className={cn("pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-accent/[0.12] opacity-0", className)} />;
}
