"use client";
// Player card (S4-F) action pill on the band: mine → Move · Trade · Drop; a free agent → Add (or Claim) · Watch;
// another team's → Trade · Watch. A refused action stays in the pill, dimmed, and says why on tap (locked, trading
// closed, no team). Every glyph carries its word: under it on phones (the tab-bar label, so three actions still fit
// beside the close button at 360), beside it from 768px.
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { CardHead } from "./types";

type Glyph = "move" | "trade" | "drop" | "add" | "watch";

function PillGlyph({ name, on }: { name: Glyph; on?: boolean }) {
  const c = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 md:h-[22px] md:w-[22px]">
      {name === "watch" ? (
        <path d="M12 3.6l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2 6.9 19l1.1-5.6-4.2-3.9 5.7-.7z" {...c} fill={on ? "currentColor" : "none"} />
      ) : (
        <>
          <circle cx="12" cy="12" r="9.2" {...c} />
          {name === "move" && <path d="M9 16.5v-9M6.8 9.7 9 7.5l2.2 2.2M15 7.5v9m-2.2-2.2 2.2 2.2 2.2-2.2" {...c} />}
          {name === "trade" && <path d="M7.5 9.5h9m-2.2-2.2 2.2 2.2-2.2 2.2M16.5 14.5h-9m2.2-2.2-2.2 2.2 2.2 2.2" {...c} />}
          {name === "drop" && <path d="M7.8 12h8.4" {...c} />}
          {name === "add" && <path d="M12 7.8v8.4M7.8 12h8.4" {...c} />}
        </>
      )}
    </svg>
  );
}

export interface PillHandlers {
  onMove: () => void;
  onTrade: () => void;
  onDrop: () => void;
  onAcquire: () => void;
  onWatch: () => void;
}

interface Item {
  key: Glyph;
  label: string;
  word: string;
  ok: boolean;
  reason: string | null;
  on?: boolean;
  run: () => void;
}

function items(head: CardHead, h: PillHandlers): Item[] {
  const a = head.actions;
  const n = head.player.shortName;
  const watch: Item = { key: "watch", label: a.watched ? `Stop watching ${n}` : `Watch ${n}`, word: a.watched ? "Watching" : "Watch", ok: true, reason: null, on: a.watched, run: h.onWatch };
  const trade: Item = { key: "trade", label: head.owner?.isMine ? `Trade ${n}` : `Trade for ${n}`, word: "Trade", ok: a.trade.ok, reason: a.trade.reason, run: h.onTrade };
  switch (a.kind) {
    case "mine":
      return [
        { key: "move", label: `Move ${n}`, word: "Move", ok: a.move.ok, reason: a.move.reason, run: h.onMove },
        trade,
        { key: "drop", label: `Drop ${n}`, word: "Drop", ok: a.drop.ok, reason: a.drop.reason, run: h.onDrop },
      ];
    case "fa": {
      const claim = a.acquire.mode === "claim" || !!a.acquire.pendingClaim;
      const word = a.acquire.pendingClaim ? "Claimed" : claim ? "Claim" : "Add";
      return [
        { key: "add", label: a.acquire.pendingClaim ? `Edit your claim on ${n}` : `${claim ? "Claim" : "Add"} ${n}`, word, ok: a.acquire.ok || !!a.acquire.pendingClaim, reason: a.acquire.reason, run: h.onAcquire },
        watch,
      ];
    }
    case "other":
      return [trade, watch];
    default:
      return [];
  }
}

/** The glass pill: a white-tinted group of icon buttons on the band colour. */
export function ActionPill({ head, handlers, className, pressed }: { head: CardHead; handlers: PillHandlers; className?: string; pressed?: Glyph | null }) {
  const list = items(head, handlers);
  if (!list.length) return null;
  return (
    <div className={cn("flex h-[45px] items-stretch overflow-hidden rounded-full bg-white/[0.18] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.35)]", className)}>
      {list.map((it) => (
        <button
          key={it.key}
          type="button"
          aria-label={it.label}
          aria-pressed={it.key === "watch" ? !!it.on : it.key === pressed ? true : undefined}
          aria-disabled={!it.ok || undefined}
          title={it.ok ? it.label : (it.reason ?? it.label)}
          onClick={() => (it.ok ? it.run() : toast(it.reason ?? "Not available right now."))}
          className={cn(
            "flex min-w-11 flex-col items-center justify-center gap-px px-2.5 text-white transition-colors duration-press active:bg-white/20 active:duration-0 md:flex-row md:gap-1.5 md:px-3.5",
            // the action whose sheet or confirm is open (Drop while its confirm shows) keeps the pressed fill
            it.key === pressed && "bg-white/20",
            !it.ok && "opacity-dim",
          )}
        >
          <PillGlyph name={it.key} on={it.on} />
          <span aria-hidden className="font-voice uppercase text-tabbar md:text-tab">
            {it.word}
          </span>
        </button>
      ))}
    </div>
  );
}
