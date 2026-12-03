"use client";
// TrendChart: the one chart for change over time on detail views (weekly scores, odds history, projections).
// A thin wrapper around recharts with the v4 look: no vertical gridlines, hairline horizontal ones, small grey axis
// labels, the highlighted series in the interactive blue, others in ink and greys, a crosshair tooltip on a raised
// card. Colours come from the theme tokens (globals.css `--c-*`), read once mounted and again when the theme changes,
// so the chart follows light / dark like everything else. Re-exported from @/components/ui/client.
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Palette = { accent: string; series: string[]; grid: string; text: string; ref: string; panel: string; ink: string; hover: string; shadow: string };

/** Server render / first paint (the light tokens); replaced by the live tokens once mounted. */
const FALLBACK: Palette = {
  accent: "rgb(8 102 214)",
  series: ["rgb(8 102 214)", "rgb(32 33 33)", "rgb(101 102 103)", "rgb(165 166 167)"],
  grid: "rgb(217 218 222)",
  text: "rgb(101 102 103)",
  ref: "rgb(165 166 167)",
  panel: "rgb(255 255 255)",
  ink: "rgb(32 33 33)",
  hover: "rgb(32 33 33 / 0.04)",
  shadow: "0 0 0 1px rgb(217 218 222), 0 12px 28px -8px rgb(32 33 33 / 0.2)",
};

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(`--c-${name}`).trim();
  const rgb = (name: string, alpha?: number) => {
    const t = v(name);
    return t ? (alpha == null ? `rgb(${t})` : `rgb(${t} / ${alpha})`) : null;
  };
  const accent = rgb("accent") ?? FALLBACK.accent;
  return {
    accent,
    series: [accent, rgb("ink") ?? FALLBACK.series[1]!, rgb("muted") ?? FALLBACK.series[2]!, rgb("faint") ?? FALLBACK.series[3]!],
    grid: rgb("line") ?? FALLBACK.grid,
    text: rgb("muted") ?? FALLBACK.text,
    ref: rgb("faint") ?? FALLBACK.ref,
    panel: rgb("raised") ?? FALLBACK.panel,
    ink: rgb("ink") ?? FALLBACK.ink,
    hover: rgb("ink", 0.04) ?? FALLBACK.hover,
    shadow: css.getPropertyValue("--shadow-pop").trim() || FALLBACK.shadow,
  };
}

/** The theme's chart colours, refreshed when `<html>`'s class / theme attribute changes. */
function usePalette(): Palette {
  const [p, setP] = useState<Palette>(FALLBACK);
  useEffect(() => {
    const el = document.documentElement;
    const update = () => setP(readPalette());
    update();
    const obs = new MutationObserver(update);
    obs.observe(el, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", update);
    return () => {
      obs.disconnect();
      mq?.removeEventListener?.("change", update);
    };
  }, []);
  return p;
}

export type TrendSeries = {
  /** key in each data row */
  key: string;
  label: string;
  /** explicit color (team color); defaults to the theme: first series blue, then ink, greys */
  color?: string;
  /** dashed line (projections, averages) */
  dashed?: boolean;
};

export function TrendChart({
  data,
  x,
  series,
  kind = "line",
  height = 180,
  yFormat = (v) => String(v),
  xFormat = (v) => String(v),
  yDomain,
  referenceY,
  referenceLabel,
  className,
  ariaLabel,
}: {
  data: Record<string, number | string | null>[];
  /** key of the x value in each row (week number, date label) */
  x: string;
  series: TrendSeries[];
  kind?: "line" | "bar";
  height?: number;
  yFormat?: (v: number) => string;
  xFormat?: (v: number | string) => string;
  yDomain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  /** a horizontal reference line (league average, 50%) */
  referenceY?: number;
  referenceLabel?: string;
  className?: string;
  ariaLabel: string;
}) {
  const c = usePalette();
  const colorOf = (s: TrendSeries, i: number) => s.color ?? c.series[i % c.series.length]!;
  const axis = { stroke: c.text, fontSize: 12, tickLine: false, axisLine: false } as const;
  const tooltip = (
    <Tooltip
      cursor={kind === "line" ? { stroke: c.ref, strokeWidth: 1 } : { fill: c.hover }}
      contentStyle={{
        background: c.panel,
        border: "none",
        borderRadius: 12,
        boxShadow: c.shadow,
        color: c.ink,
        fontSize: 13,
        padding: "8px 10px",
      }}
      labelStyle={{ color: c.text, fontWeight: 700, marginBottom: 2 }}
      itemStyle={{ padding: 0 }}
      labelFormatter={(v) => xFormat(v as number | string)}
      formatter={(v, name) => [yFormat(Number(v)), name]}
    />
  );
  return (
    <div className={className} role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === "bar" ? (
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey={x} {...axis} tickFormatter={xFormat} interval="preserveStartEnd" minTickGap={8} />
            <YAxis {...axis} tickFormatter={yFormat} width={44} domain={yDomain} />
            {tooltip}
            {referenceY != null && <ReferenceLine y={referenceY} stroke={c.ref} strokeDasharray="3 3" label={referenceLabel ? { value: referenceLabel, fill: c.text, fontSize: 11, position: "insideTopRight" } : undefined} />}
            {series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={colorOf(s, i)} radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            ))}
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey={x} {...axis} tickFormatter={xFormat} interval="preserveStartEnd" minTickGap={8} />
            <YAxis {...axis} tickFormatter={yFormat} width={44} domain={yDomain} />
            {tooltip}
            {referenceY != null && <ReferenceLine y={referenceY} stroke={c.ref} strokeDasharray="3 3" label={referenceLabel ? { value: referenceLabel, fill: c.text, fontSize: 11, position: "insideTopRight" } : undefined} />}
            {series.map((s, i) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={colorOf(s, i)}
                strokeWidth={i === 0 ? 2.25 : 1.75}
                strokeDasharray={s.dashed ? "4 3" : undefined}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: c.panel }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
