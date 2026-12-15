// Small server-safe pieces shared by the transactions, waivers, keepers and season pages. (TxNav, the Transactions |
// Waivers & Budget tabs, is gone: each page now links the other with one pointer row, I-030.)
import { cn } from "@/lib/utils";

/** Money chip: "$12 Budget", "$4 Sal", "$2 Dead" — a quiet grey pill with a tinted figure, tabular, never wraps. */
export function MoneyChip({ amount, kind, className }: { amount: number; kind: "fab" | "salary" | "dead"; className?: string }) {
  const tone = kind === "fab" ? "text-win" : kind === "dead" ? "text-loss" : "text-ink";
  return (
    <span className={cn("inline-flex shrink-0 items-baseline whitespace-nowrap rounded-full bg-sunken px-2 py-px", className)}>
      <span className={cn("t-figure text-figure-sm font-bold", tone)}>${amount}</span>
      <span className="ml-1 t-label text-muted">{kind === "fab" ? "Budget" : kind === "dead" ? "Dead" : "Sal"}</span>
    </span>
  );
}

/** Payroll vs cap bar (dead money shaded at the start). */
export function PayrollMeter({ committed, cap, dead = 0, className }: { committed: number; cap: number; dead?: number; className?: string }) {
  const pct = cap > 0 ? Math.min(100, (committed / cap) * 100) : 0;
  const deadPct = cap > 0 ? Math.min(pct, (dead / cap) * 100) : 0;
  const over = committed > cap;
  return (
    <div className={cn("relative h-2 w-full overflow-hidden rounded-full bg-meter", className)} role="meter" aria-label="Payroll against the cap" aria-valuemin={0} aria-valuemax={cap} aria-valuenow={committed}>
      <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-loss" : pct > 92 ? "bg-warn" : "bg-accent")} style={{ width: `${pct}%` }} />
      {deadPct > 0 && <div className="absolute inset-y-0 left-0 rounded-l-full bg-loss/60" style={{ width: `${deadPct}%` }} />}
    </div>
  );
}

/** Label + value line for rule summaries (a StatRow-style key / value line). */
export function RuleLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-4 border-b border-line/70 py-2 text-callout last:border-0">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-ink">{children}</dd>
    </div>
  );
}
