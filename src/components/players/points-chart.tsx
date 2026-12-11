"use client";
// Performance by Week (player card, S4-F): one 49px column per week, a 32px bar — the team colour for points scored,
// grey for a projection — the value over it, the opponent's logo and the week under it (this week bold), and a dashed
// rule where the fantasy playoffs start. Scrolls sideways inside its box (opens on this week). Tap (or ←/→) a week:
// the readout under the chart says it in words.
import { useEffect, useRef, useState } from "react";
import { NflLogo } from "@/components/ui/core";
import { cn } from "@/lib/utils";

export interface ChartWeek {
  week: number;
  pts: number | null;
  proj: number | null;
  playoff: boolean;
  /** "@ WAS" / "vs NO" / "Bye" */
  opp: string | null;
}

const COL = 49;
const H = 132;

const one = (n: number) => {
  const s = (Math.round(n * 10) / 10).toFixed(1);
  return s.startsWith("-") ? `−${s.slice(1)}` : s;
};

function readout(w: ChartWeek, current: number): string {
  const head = `Week ${w.week}${w.opp && w.opp !== "Bye" ? ` ${w.opp}` : ""}`;
  if (w.opp === "Bye") return `${head}: bye week.`;
  if (w.pts !== null) return `${head}: ${one(w.pts)} points${w.proj !== null ? ` (projected ${one(w.proj)})` : ""}${w.playoff ? " · fantasy playoffs" : ""}.`;
  if (w.proj !== null) return `${head}: projected ${one(w.proj)} points${w.playoff ? " · fantasy playoffs" : ""}.`;
  return w.week <= current ? `${head}: did not play.` : `${head}: no projection yet.`;
}

export function PointsChart({ data, currentWeek, color, playoffFrom }: { data: ChartWeek[]; currentWeek: number; color: string; playoffFrom: number | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  const cols = useRef<(HTMLButtonElement | null)[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.pts ?? 0, d.proj ?? 0)));
  const at = sel ?? data.findIndex((d) => d.week === currentWeek);

  useEffect(() => {
    const el = scroller.current;
    const i = data.findIndex((d) => d.week === currentWeek);
    if (!el || i < 0) return;
    el.scrollLeft = Math.max(0, (i + 1) * COL - el.clientWidth + COL * 2);
  }, [data, currentWeek]);

  const pick = (i: number) => {
    const j = Math.max(0, Math.min(data.length - 1, i));
    setSel(j);
    cols.current[j]?.focus();
    cols.current[j]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <div>
      <div className="mb-1 flex justify-end gap-3 font-label text-label uppercase text-muted">
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="h-2.5 w-2.5 rounded-2xs bg-track" />
          Proj
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="h-2.5 w-2.5 rounded-2xs" style={{ backgroundColor: color }} />
          Fpts
        </span>
        {playoffFrom !== null && (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="h-2.5 border-l border-dashed border-muted" />
            Playoffs
          </span>
        )}
      </div>
      <div ref={scroller} className="scroll-thin -mx-4 overflow-x-auto px-4 [scrollbar-width:none]" data-no-sheet-drag="">
        <div role="toolbar" aria-label="Fantasy points by week" className="flex" style={{ width: data.length * COL }}>
          {data.map((d, i) => {
            const v = d.pts ?? d.proj;
            const h = v !== null && v > 0 ? Math.max(3, Math.round((v / max) * H)) : 0;
            const scored = d.pts !== null;
            const on = i === at && sel !== null;
            const first = playoffFrom !== null && d.week === playoffFrom;
            return (
              <button
                key={d.week}
                ref={(el) => {
                  cols.current[i] = el;
                }}
                type="button"
                tabIndex={i === at || (at < 0 && i === 0) ? 0 : -1}
                aria-pressed={on}
                aria-label={readout(d, currentWeek)}
                onClick={() => setSel(i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") (e.preventDefault(), pick(i + 1));
                  else if (e.key === "ArrowLeft") (e.preventDefault(), pick(i - 1));
                }}
                className={cn("relative flex shrink-0 flex-col items-center outline-offset-[-2px]", first && "border-l border-dashed border-muted", on && "bg-sunken")}
                style={{ width: COL }}
              >
                <span className="flex flex-col items-center justify-end" style={{ height: H + 22 }}>
                  {v !== null && (
                    <span className={cn("numeral mb-1 text-footnote", scored ? "font-semibold text-ink" : "text-muted")}>{one(v)}</span>
                  )}
                  <span
                    aria-hidden
                    className={cn("w-8 rounded-t-md", !scored && "bg-track")}
                    style={{ height: h, backgroundColor: scored ? color : undefined }}
                  />
                </span>
                <span aria-hidden className="h-px w-full bg-line" />
                <span aria-hidden className="mt-1.5 flex h-5 items-center gap-0.5 text-footnote text-muted">
                  {d.opp === "Bye" ? (
                    <span className="font-label uppercase">Bye</span>
                  ) : d.opp ? (
                    <>
                      <span>{d.opp.startsWith("@") ? "@" : "vs"}</span>
                      <NflLogo abbr={d.opp.replace(/^(vs|@)\s*/, "")} size={18} />
                    </>
                  ) : null}
                </span>
                <span aria-hidden className={cn("numeral text-footnote", d.week === currentWeek ? "font-semibold text-ink" : "text-muted")}>
                  {d.week}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p aria-live="polite" className="mt-2 min-h-5 text-footnote text-muted">
        {sel !== null ? readout(data[sel]!, currentWeek) : "Tap a week for its points."}
      </p>
    </div>
  );
}
