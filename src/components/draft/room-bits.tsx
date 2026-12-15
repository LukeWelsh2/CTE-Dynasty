"use client";
// Pieces shared by the live rookie draft room and the auction room (client): the room title block, the compact fixed
// clock bar that appears once the big clock card scrolls away, position filter chips and the phone tab switch.
import { useEffect, useRef, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { InfoButton } from "@/components/ui/info-button";
import { chipClass } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { usePublishContext } from "@/components/ui/shell-context";
import { cn } from "@/lib/utils";
import { DraftStatusBadge } from "./center";

/**
 * Room title: the caps kicker (+ the live-connection word), the draft's name as a crest title (28/30 italic caps) with
 * its status pill beside it (outside the heading, so it stays upright), ONE grey line of facts (+ ⓘ with the rules)
 * and the actions. Publishes the name (or `shortTitle`) to the phone top bar once it scrolls away.
 */
export function RoomHeader({
  eyebrow,
  name,
  shortTitle,
  status,
  facts,
  info,
  connected,
  actions,
  nav,
}: {
  eyebrow: string;
  name: string;
  /** the phone top bar's title when the name is too wide for it */
  shortTitle?: string;
  status: string;
  facts: string;
  info?: React.ReactNode;
  connected: boolean;
  actions?: React.ReactNode;
  /** the page's draft switch (other drafts of this kind), directly under the head like PageHeader's `nav` */
  nav?: React.ReactNode;
}) {
  const titleRef = usePublishContext({ title: name, shortTitle });
  const head = (
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <div className="t-kicker mb-1 flex items-center gap-2">
          {eyebrow}
          <span className={cn("inline-flex items-center gap-1", connected ? "text-win" : "text-loss")} title={connected ? "Live updates connected" : "Reconnecting…"}>
            {connected ? <Wifi size={13} aria-hidden /> : <WifiOff size={13} aria-hidden />} {connected ? "Live" : "Offline"}
          </span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 ref={titleRef} className="min-w-0 break-words t-display-sm t-italic-pad text-ink">
            {name}
          </h1>
          <DraftStatusBadge status={status} />
        </div>
        <div className="mt-1 flex min-w-0 items-center gap-1 text-footnote text-muted">
          <span className="min-w-0 truncate">{facts}</span>
          {info && <InfoButton title="Room Rules">{info}</InfoButton>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
  if (!nav) return head;
  return (
    <div>
      {head}
      <div className="mt-4 min-w-0">{nav}</div>
    </div>
  );
}

/** True once `ref`'s element has scrolled above the top of the viewport (for the compact fixed clock bar). */
export function useScrolledPast<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, past };
}

/** Compact clock bar pinned to the top of the screen while the big clock card is out of view. */
export function FixedClockBar({ show, children, tone, onTap, label }: { show: boolean; children: React.ReactNode; tone?: "mine" | "urgent"; onTap?: () => void; label: string }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)] max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))] max-md:pt-0">
      <button
        type="button"
        onClick={onTap}
        aria-label={label}
        className={cn(
          "bar-top pointer-events-auto mx-auto flex h-12 w-full max-w-[1400px] animate-rise items-center gap-2.5 bg-chrome px-3 text-left sm:px-4",
          tone === "mine" && "shadow-[inset_0_-2px_0_rgb(var(--c-accent)),0_1px_0_rgb(var(--c-line))]",
          tone === "urgent" && "shadow-[inset_0_-2px_0_rgb(var(--c-live)),0_1px_0_rgb(var(--c-line))]",
        )}
      >
        {children}
      </button>
    </div>
  );
}

/** Position filter chips in a sideways-scrolling row (40px on phones). */
export function PosChips({ positions, value, onChange, label = "Filter by position" }: { positions: string[]; value: string; onChange: (p: string) => void; label?: string }) {
  return (
    <ScrollRow role="group" aria-label={label} className="-mx-4 gap-2 px-4 sm:mx-0 sm:px-0">
      {["ALL", ...positions].map((p) => (
        <button key={p} type="button" aria-pressed={value === p} data-active={value === p || undefined} onClick={() => onChange(p)} className={chipClass(value === p, "md")}>
          {p === "ALL" ? "All" : p}
        </button>
      ))}
    </ScrollRow>
  );
}

/** The room's tab strip (full width, the 3px underline on the selected view). Items with `mobileOnly` hide from lg,
 *  where they sit in the side rail. Each tab keeps a 44px hit area. */
export function RoomTabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: React.ReactNode; mobileOnly?: boolean }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" aria-label="Room views" className="segmented segmented-full">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn("segmented-item !px-2 after:absolute after:inset-x-0 after:-inset-y-0.5 after:content-['']", t.mobileOnly && "lg:!hidden")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
