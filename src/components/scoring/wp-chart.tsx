"use client";
// Win Chance chart for one matchup (design system v4, prototype drawWp): the left team's chance over the week as one
// 2px accent line over a light fill, 100 / 50 / 0 gridlines (50 dashed) with their labels at the right, weekday ticks
// along the bottom, and a readout line above it — "Now, Sun 2:45 PM · 78% · 104.2–90.1" (live), "Final · 100% · …"
// once decided — that a pointer or the arrow keys scrub ("Sun 4:25 PM · 64% · 88.1–70.2"). Before kickoff it is one
// sentence: "The chart starts with the first kickoff, Thu 8:15 PM." Points sit evenly spaced in recorded order (the
// stored history is sampled on movement, so a time axis would be mostly flat Mondays). The biggest swings, each
// labelled with the scoring play behind it, follow below (a real-app extra). score.update extends the line live, at the
// event's server time; a refresh merges the stored history (sampled at most once a minute) with the live points newer
// than its newest point (mergeWpPoints), so the line never steps back and stays about the size a fresh load draws.
// The chart is memoized (a matchup page re-renders on every player.points event; its props only change on a refresh),
// its drawing is computed once per change of rows, width or time zone, and its date formatters are built once.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useLiveEvents } from "@/lib/realtime/client";
import { mergeWpPoints } from "@/lib/realtime/live-merge";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import type { BigPlay, WpPoint } from "@/lib/live/types";
import { timeLabel } from "@/lib/live/format";
import { cn } from "@/lib/utils";

interface Row {
  t: number;
  /** the left team's chance, 0–1 */
  wp: number;
  left: number;
  right: number;
}

/**
 * Live points kept between refreshes (20 minutes of 5 s updates; the oldest go first). A refresh keeps only the ones
 * newer than the stored history, so this bound only matters while refreshes stall.
 */
const MAX_LIVE = 240;
const H = 148;
const TOP = 6;
const BOT = 20;
const GUTTER = 34;
const PH = H - TOP - BOT;

const NO_PLAYS: BigPlay[] = [];
const NO_SWINGS: Swing[] = [];

/**
 * One formatter per kind and time zone, built once: an Intl.DateTimeFormat costs far more to build than to use, and
 * the weekday ticks format every row.
 */
const FORMATS = new Map<string, Intl.DateTimeFormat>();
export function chartDateFormat(kind: "when" | "day", tz: string): Intl.DateTimeFormat {
  const key = `${kind}|${tz}`;
  let f = FORMATS.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", kind === "when" ? { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: tz } : { weekday: "short", timeZone: tz });
    FORMATS.set(key, f);
  }
  return f;
}
/** "Sun 4:25 PM" in the league timezone */
const whenLabel = (t: number, tz: string) => chartDateFormat("when", tz).format(new Date(t));
const dayLabel = (t: number, tz: string) => chartDateFormat("day", tz).format(new Date(t));
const y = (wp: number) => TOP + (1 - wp) * PH;
const pct = (wp: number, final: boolean) => {
  const v = Math.round(wp * 100);
  return final ? v : Math.min(99, Math.max(1, v));
};

export const WinProbChart = memo(function WinProbChart({
  leagueId,
  matchupId,
  points: initial,
  leftIsHome,
  leftName,
  rightName,
  tz,
  status,
  plays = NO_PLAYS,
  firstKickoff,
}: {
  leagueId: string;
  matchupId: string;
  points: WpPoint[];
  leftIsHome: boolean;
  leftName: string;
  rightName: string;
  tz: string;
  status: string;
  /** scoring plays for these two teams, used to label the biggest swings */
  plays?: BigPlay[];
  /** the week's first kickoff ("Thu 8:15 PM"), for the pregame sentence */
  firstKickoff?: string | null;
}) {
  // the points that arrived live (score.update), at the event's server time; a game back to Upcoming (a reset
  // simulation) starts over
  const [live, setLive] = useState<WpPoint[]>([]);
  const [seenStatus, setSeenStatus] = useState(status);
  if (seenStatus !== status) {
    setSeenStatus(status);
    if (status === "UPCOMING" && live.length) setLive([]);
  }
  const rows = useMemo<Row[]>(
    () =>
      mergeWpPoints(initial, live).map((p) => ({
        t: new Date(p.at).getTime(),
        wp: leftIsHome ? p.homeWinProb : 1 - p.homeWinProb,
        left: leftIsHome ? p.homeScore : p.awayScore,
        right: leftIsHome ? p.awayScore : p.homeScore,
      })),
    [initial, live, leftIsHome],
  );
  const [scrub, setScrub] = useState<number | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => setW(Math.floor(el.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // extend the line live between server refreshes
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type !== "score.update") return;
    const u = e.data as ScoreUpdateEvent;
    if (u.matchupId !== matchupId || u.status === "UPCOMING") return;
    setLive((l) => [...l.slice(-(MAX_LIVE - 1)), { at: e.at, homeWinProb: u.homeWinProb, homeScore: u.homeScore, awayScore: u.awayScore }]);
  });

  const final = status === "FINAL";
  const span = rows.length ? rows[rows.length - 1]!.t - rows[0]!.t : 0;
  const drawn = status !== "UPCOMING" && rows.length >= 2 && span >= 30_000;
  const W = w || 334;
  const PW = Math.max(40, W - GUTTER);
  const geo = useMemo(() => (drawn ? chartGeometry(rows, PW, tz) : null), [drawn, rows, PW, tz]);
  const swings = useMemo(() => (drawn ? biggestSwings(rows, plays) : NO_SWINGS), [drawn, rows, plays]);
  if (!geo) {
    return (
      <p className="py-1 text-callout text-muted">
        {status === "UPCOMING" ? (
          firstKickoff ? (
            <>
              The chart starts with the first kickoff, <span className="whitespace-nowrap">{firstKickoff}</span>.
            </>
          ) : (
            "The chart starts with the first kickoff."
          )
        ) : final ? (
          "No in-game history was recorded for this game."
        ) : (
          "The chart fills in as scores change."
        )}
      </p>
    );
  }

  const { pts, line, area, ticks } = geo;
  const n = rows.length;
  const at = Math.min(scrub ?? n - 1, n - 1);
  const cur = rows[at]!;
  const [cx, cy] = pts[at]!;
  const lead = (wp: number) => pct(wp, final && at === n - 1);
  const readLabel = scrub != null ? whenLabel(cur.t, tz) : final ? "Final" : `Now, ${whenLabel(cur.t, tz)}`;
  const pick = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(n - 1, Math.round(((px - 1) / (PW - 2)) * (n - 1))));
  };

  return (
    <figure className="py-1">
      <figcaption className="h-5 truncate text-callout tabular-nums text-muted" aria-live="polite">
        {readLabel} · <b className="font-bold text-ink">{lead(cur.wp)}%</b> · {cur.left.toFixed(1)}–{cur.right.toFixed(1)}
      </figcaption>
      <div ref={hostRef} className="mt-2 w-full select-none">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          role="img"
          tabIndex={0}
          aria-label={`${leftName} win chance from ${pct(rows[0]!.wp, false)}% to ${lead(rows[n - 1]!.wp)}% against ${rightName}. Use the arrow keys to read earlier points.`}
          className="block overflow-visible rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          style={{ touchAction: "pan-y" }}
          onPointerDown={(e) => setScrub(pick(e.clientX, e.currentTarget))}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" || e.buttons) setScrub(pick(e.clientX, e.currentTarget));
          }}
          onPointerLeave={() => setScrub(null)}
          onPointerUp={(e) => {
            if (e.pointerType !== "mouse") setScrub(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setScrub((s) => Math.max(0, Math.min(n - 1, (s ?? n - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
            } else if (e.key === "Escape" || e.key === "End") setScrub(null);
            else if (e.key === "Home") setScrub(0);
          }}
          onBlur={() => setScrub(null)}
        >
          <line x1={0} x2={PW} y1={TOP} y2={TOP} style={{ stroke: "rgb(var(--c-line))" }} strokeWidth={1} />
          <line x1={0} x2={PW} y1={y(0.5)} y2={y(0.5)} style={{ stroke: "rgb(var(--c-line))" }} strokeWidth={1} strokeDasharray="3 3" />
          <line x1={0} x2={PW} y1={TOP + PH} y2={TOP + PH} style={{ stroke: "rgb(var(--c-line))" }} strokeWidth={1} />
          <g style={{ fill: "rgb(var(--c-muted))" }} fontSize={12} fontFamily="inherit">
            <text x={W} y={TOP + 4} textAnchor="end">
              100%
            </text>
            <text x={W} y={y(0.5) + 4} textAnchor="end">
              50%
            </text>
            <text x={W} y={TOP + PH + 4} textAnchor="end">
              0%
            </text>
            {ticks.map((t) => (
              <text key={`${t.label}-${t.x}`} x={t.x} y={H - 4} textAnchor={t.first ? "start" : "middle"}>
                {t.label}
              </text>
            ))}
          </g>
          <path d={area} style={{ fill: "rgb(var(--c-accent) / 0.08)" }} stroke="none" />
          <path d={line} fill="none" style={{ stroke: "rgb(var(--c-accent))" }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {scrub != null && <line x1={cx} x2={cx} y1={TOP} y2={TOP + PH} style={{ stroke: "rgb(var(--c-muted))" }} strokeWidth={1} />}
          <circle cx={cx} cy={cy} r={4} style={{ fill: "rgb(var(--c-accent))", stroke: "rgb(var(--c-surface))" }} strokeWidth={2} />
        </svg>
      </div>
      {swings.length > 0 && (
        <div className="mt-3">
          <h3 className="t-label text-muted">Biggest Swings</h3>
          <ul className="mt-1 divide-y divide-line">
            {swings.map((s) => (
              <li key={s.t} className="flex min-h-11 items-center gap-2.5 py-1.5 text-footnote">
                <span className={cn("numeral w-11 shrink-0 text-right font-bold", s.delta >= 0 ? "text-win" : "text-loss")}>
                  {s.delta >= 0 ? "+" : "−"}
                  {Math.abs(Math.round(s.delta))}%
                </span>
                <span className="min-w-0 flex-1 text-ink">{s.label}</span>
                <span className="numeral shrink-0 text-muted">{timeLabel(new Date(s.t), tz)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </figure>
  );
});

/** The line, its fill and the weekday ticks for two or more rows spread evenly over a plot PW wide. */
function chartGeometry(rows: Row[], PW: number, tz: string) {
  const n = rows.length;
  const x = (i: number) => (i / (n - 1)) * (PW - 2) + 1;
  const pts = rows.map((r, i) => [x(i), y(r.wp)] as const);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${pts[n - 1]![0].toFixed(1)} ${TOP + PH} L${pts[0]![0].toFixed(1)} ${TOP + PH} Z`;
  const ticks: { x: number; label: string; first: boolean }[] = [];
  let lastX = -99;
  let lastDay = "";
  rows.forEach((r, i) => {
    const day = dayLabel(r.t, tz);
    if (day !== lastDay && x(i) - lastX > 30 && x(i) < PW - 16) {
      ticks.push({ x: x(i), label: day, first: i === 0 });
      lastX = x(i);
    }
    lastDay = day;
  });
  return { pts, line, area, ticks };
}

interface Swing {
  t: number;
  delta: number;
  label: string;
}

/** Largest win-chance moves (≥ 5 points), labeled with the scoring play(s) recorded in that window. */
function biggestSwings(rows: Row[], plays: BigPlay[]): Swing[] {
  const out: Swing[] = [];
  for (let i = 1; i < rows.length; i++) {
    const delta = (rows[i]!.wp - rows[i - 1]!.wp) * 100;
    if (Math.abs(delta) < 5) continue;
    const from = rows[i - 1]!.t;
    const to = rows[i]!.t + 10_000;
    const inWindow = plays.filter((p) => {
      const t = new Date(p.at).getTime();
      return t > from && t <= to;
    });
    const best = inWindow.sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
    out.push({ t: rows[i]!.t, delta, label: best ? `${best.description}${inWindow.length > 1 ? ` +${inWindow.length - 1} more` : ""}` : "Scoring change" });
  }
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
}
