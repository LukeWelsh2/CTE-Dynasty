"use client";
// Player card (S4-F) small pieces shared by the tabs: section heads, key-value rows, the fit-to-width text, team marks.
import { useLayoutEffect, useRef, useState } from "react";
import { NflLogo } from "@/components/ui/core";
import { cn } from "@/lib/utils";

/**
 * Text that takes the fullest of `forms` that fits its box on one line (then truncates the last). Re-measures when the
 * box resizes.
 */
export function FitText({ forms, className, as: Tag = "span", id }: { forms: string[]; className?: string; as?: "span" | "h1" | "h2" | "p"; id?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const [i, setI] = useState(0);
  const key = forms.join("|");
  useLayoutEffect(() => {
    setI(0);
  }, [key]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth + 1 && i < forms.length - 1) setI(i + 1);
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - w) > 1) {
        w = el.clientWidth;
        setI(0);
      }
    });
    ro.observe(el);
    // measured before the self-hosted faces loaded (wider fallback metrics), the text may have stepped down needlessly:
    // fit again once the fonts are ready (the same pattern as band.tsx's BandName)
    let live = true;
    document.fonts?.ready.then(() => live && setI(0)).catch(() => {});
    return () => {
      live = false;
      ro.disconnect();
    };
  }, []);
  return (
    <Tag ref={ref as React.Ref<never>} id={id} className={cn("block min-w-0 truncate", className)} title={forms[0]}>
      {forms[Math.min(i, forms.length - 1)]}
    </Tag>
  );
}

/** A label · value row with a full-bleed hairline (Player Bio, Contract). */
export function KV({ label, value, className }: { label: React.ReactNode; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 last:border-b-0", className)}>
      <dt className="min-w-0 text-body text-ink">{label}</dt>
      <dd className="min-w-0 text-right text-headline-lg text-ink [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

/**
 * A blue text button in a section head ("All Stats", "All News"): switches the card's tab. Its 44 hit area hangs 10
 * above and below (`-my-2.5`), so in the layout it is the head's 24 title row and the text shares the title's line.
 */
export function TabLink({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="-my-2.5 inline-flex min-h-11 items-center text-callout text-accent active:opacity-50">
      {children}
    </button>
  );
}

/** An NFL team's logo, sized for a row (no logo for a free agent). */
export function TeamMark({ abbr, size = 28, className }: { abbr: string | null | undefined; size?: number; className?: string }) {
  if (!abbr) return <span aria-hidden className={cn("inline-block shrink-0 rounded-full bg-sunken", className)} style={{ width: size, height: size }} />;
  return <NflLogo abbr={abbr} size={size} className={className} />;
}

/** One decimal ("23.8"), a true minus, "–" for nothing. */
export function pts(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const s = (Math.round(n * 10) / 10).toFixed(1);
  return s.startsWith("-") ? `−${s.slice(1)}` : s;
}

/** A stat value as the tables show it: whole numbers plain, fractions to one place. */
export function statText(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return (Math.round(n * 10) / 10).toFixed(1);
}

/** A loading placeholder for a tab body. */
export function TabSkeleton() {
  return (
    <div aria-hidden className="space-y-3 px-4 py-5">
      <div className="h-16 rounded-box bg-sunken" />
      <div className="h-6 w-1/2 rounded-md bg-sunken" />
      <div className="h-32 rounded-box bg-sunken" />
      <div className="h-6 w-2/3 rounded-md bg-sunken" />
      <div className="h-24 rounded-box bg-sunken" />
    </div>
  );
}

/** A tab that couldn't load. */
export function TabError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="px-4 py-8 text-center">
      <p className="text-body text-ink">{message}</p>
      <button type="button" onClick={onRetry} className="mt-2 min-h-11 text-callout text-accent">
        Try Again
      </button>
    </div>
  );
}
