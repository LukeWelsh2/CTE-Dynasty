"use client";
// Trade Rules sheet (bottom sheet): a one-line "From the Commissioner ›" pointer when the commissioner has left a message
// (the message itself lives in League Notes on the League hub, I-097), then ruled section heads over label / value rows
// (Calendar · Checks · Contracts), all built on the server from settings by tradeRulesSheetData
// (@/components/trades/trade-nav) and handed in as plain data. An OK pill closes it.
import Link from "next/link";
import { Modal } from "@/components/ui/client";
import { buttonClass } from "@/components/ui/core";
import { BarTotal, SectionBar } from "@/components/ui/viz";
import { Icon } from "@/components/ui/icons";
import type { RuleLineData, TradeRulesSheetData } from "@/components/trades/trade-nav";

function RuleLine({ row }: { row: RuleLineData }) {
  if (row.stack)
    return (
      <li className="py-3">
        <div className="text-callout text-ink">{row.label}</div>
        <div className="mt-0.5 text-callout font-bold text-ink [text-wrap:pretty]">{row.value}</div>
      </li>
    );
  return (
    <li className="flex min-h-12 items-center justify-between gap-x-4 py-2">
      <span className="min-w-0 text-callout text-ink">{row.label}</span>
      <span className="min-w-0 text-right text-callout font-bold text-ink">{row.value}</span>
    </li>
  );
}

/** The rules body (also usable inline, e.g. on a desktop side column). */
export function TradeRulesBody({ data }: { data: TradeRulesSheetData }) {
  return (
    <div className="space-y-4">
      {data.message && (
        <Link
          href="/league#notes"
          className="-mx-4 flex min-h-12 items-center gap-3 border-b border-line px-4 text-callout sm:-mx-5 sm:px-5 font-bold text-ink transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
        >
          <Icon name="chatBubble" size={20} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1 truncate">From the Commissioner</span>
          <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
        </Link>
      )}
      {data.sections.map((s) => (
        <SectionBar key={s.title} title={s.title} sticky={false} value={s.value ? <BarTotal label={s.value.label} value={s.value.value} /> : undefined}>
          <ul className="[&>li+li]:border-t [&>li+li]:border-line">
            {s.rows.map((r) => (
              <RuleLine key={r.label} row={r} />
            ))}
          </ul>
        </SectionBar>
      ))}
    </div>
  );
}

export function TradeRulesSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: TradeRulesSheetData }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Trade Rules"
      subtitle={data.subtitle}
      footer={
        <button type="button" className={buttonClass("secondary", "lg", "w-full")} onClick={onClose}>
          OK
        </button>
      }
    >
      <TradeRulesBody data={data} />
    </Modal>
  );
}
