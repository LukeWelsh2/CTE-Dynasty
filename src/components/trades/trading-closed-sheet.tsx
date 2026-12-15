"use client";
// The Trades segment's tile row and its two sheets.
//   TradeTiles: Propose · Calculator · Block (trades.showTradeBlock) · Rules · Review (commissioner) as grey quick
//   tiles (the QuickTiles geometry, composed here so a dimmed Propose can open a sheet instead of a toast).
//   TradingClosedSheet: "Trading Is Closed" with DEADLINE / CLOSED / REOPENS tiles and one sentence that adds only what
//   the tiles can't (when it closed, or why), then "Plan offers in the Calculator ›" (I-155), from tradingClosedData
//   (@/components/trades/trade-nav). No sub-title: the title and the tiles say it. The Rules tile opens TradeRulesSheet.
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Modal } from "@/components/ui/client";
import { buttonClass } from "@/components/ui/core";
import { Icon, type IconName } from "@/components/ui/icons";
import { KeyTiles } from "@/components/community/bits";
import { cn } from "@/lib/utils";
import { TradeRulesSheet } from "@/components/trades/trade-rules-sheet";
import type { TradeRulesSheetData, TradingClosedData } from "@/components/trades/trade-nav";

export function TradingClosedSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: TradingClosedData }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Trading Is Closed"
      size="sm"
      footer={
        <button type="button" className={buttonClass("secondary", "lg", "w-full")} onClick={onClose}>
          OK
        </button>
      }
    >
      <div className="space-y-4">
        {data.tiles.length > 0 && <KeyTiles items={data.tiles} />}
        <p className="text-body text-ink [text-wrap:pretty]">
          {data.sentence}{" "}
          <Link href="/trades/calculator" className="whitespace-nowrap font-bold text-accent hover:underline">
            Plan offers in the Calculator ›
          </Link>
        </p>
      </div>
    </Modal>
  );
}

const TILE =
  "relative flex h-[54px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-tile bg-sunken px-0.5 text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function TileBody({ icon, label, shortLabel, dim, dot }: { icon: IconName; label: string; shortLabel?: string; dim?: boolean; dot?: boolean }) {
  return (
    <>
      <span className={cn("relative flex h-[21px] items-center justify-center", dim && "opacity-dim")} aria-hidden>
        <Icon name={icon} size={21} />
        {dot && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-live-fill ring-2 ring-sunken" />}
      </span>
      <span className={cn("max-w-full truncate t-tile text-muted", dim && "opacity-dim")}>
        {shortLabel ? (
          <>
            <span className="max-[374px]:hidden">{label}</span>
            <span className="hidden max-[374px]:inline">{shortLabel}</span>
          </>
        ) : (
          label
        )}
      </span>
    </>
  );
}

export interface TradeTilesProps {
  /** the viewer can propose right now (league window open, the viewer's team not locked) */
  canPropose: boolean;
  /** why Propose is off when the window is open but the viewer can't trade (no team, eliminated team) */
  proposeReason?: string | null;
  /** the closed sheet's facts (null while the window is open) */
  closed: TradingClosedData | null;
  rules: TradeRulesSheetData;
  showBlock: boolean;
  isCommish: boolean;
  /** accepted trades waiting on the commissioner (a red dot on Review) */
  reviewCount?: number;
  className?: string;
}

export function TradeTiles({ canPropose, proposeReason, closed, rules, showBlock, isCommish, reviewCount = 0, className }: TradeTilesProps) {
  const [sheet, setSheet] = useState<"rules" | "closed" | null>(null);
  const items: React.ReactNode[] = [];
  if (canPropose)
    items.push(
      <Link key="propose" href="/trades/new" aria-label="Propose" className={TILE}>
        <TileBody icon="movesCircle" label="Propose" />
      </Link>,
    );
  else
    items.push(
      <button
        key="propose"
        type="button"
        aria-label={closed ? "Propose a trade: trading is closed" : `Propose a trade: ${proposeReason ?? "not available"}`}
        aria-haspopup={closed ? "dialog" : undefined}
        onClick={() => (closed ? setSheet("closed") : proposeReason && toast(proposeReason))}
        className={TILE}
      >
        <TileBody icon="movesCircle" label="Propose" dim />
      </button>,
    );
  items.push(
    <Link key="calc" href="/trades/calculator" aria-label="Calculator" className={TILE}>
      <TileBody icon="calcCircle" label="Calculator" shortLabel="Calc" />
    </Link>,
  );
  if (showBlock)
    items.push(
      <Link key="block" href="/trades/block" aria-label="Trade block" className={TILE}>
        <TileBody icon="blockCircle" label="Block" />
      </Link>,
    );
  items.push(
    <button key="rules" type="button" aria-label="Trade rules" aria-haspopup="dialog" onClick={() => setSheet("rules")} className={TILE}>
      <TileBody icon="book" label="Rules" />
    </button>,
  );
  if (isCommish)
    items.push(
      <Link key="review" href="/commissioner/trades" aria-label={reviewCount ? `Review (${reviewCount} waiting)` : "Review"} className={TILE}>
        <TileBody icon="checkCircle" label="Review" dot={reviewCount > 0} />
      </Link>,
    );
  const cols = items.length;
  return (
    <>
      <ul className={cn("grid gap-2", cols <= 3 ? "grid-cols-3" : cols === 4 ? "grid-cols-4" : "grid-cols-5", className)}>
        {items.map((it, i) => (
          <li key={i} className="min-w-0">
            {it}
          </li>
        ))}
      </ul>
      <TradeRulesSheet open={sheet === "rules"} onClose={() => setSheet(null)} data={rules} />
      {closed && <TradingClosedSheet open={sheet === "closed"} onClose={() => setSheet(null)} data={closed} />}
    </>
  );
}
