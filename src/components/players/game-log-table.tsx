"use client";
// Player card Game Log rows (S4-F): one flat row per game — the opponent's logo, "Week 11 @ WAS · L 20–22" over the
// stat line (or the kickoff and the opponent's rank against the position for a game to come), PTS / PROJ (or PROJ /
// OPRK) at the right. A played row expands in place to the full box score and how the points were scored.
import { useState } from "react";
import { ChevronDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { LogRow } from "./card/types";

const one = (n: number | null | undefined) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const s = (Math.round(n * 10) / 10).toFixed(1);
  return s.startsWith("-") ? `−${s.slice(1)}` : s;
};

const TONE = { tough: "text-loss", easy: "text-win", avg: "text-ink" } as const;

function Logo({ abbr }: { abbr: string | null }) {
  if (!abbr) return <span aria-hidden className="h-8 w-8 shrink-0 rounded-full bg-sunken" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`https://a.espncdn.com/i/teamlogos/nfl/500/${abbr === "WAS" ? "wsh" : abbr.toLowerCase()}.png`} alt="" aria-hidden width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 object-contain" />;
}

function Cols({ a, b }: { a: [string, string, string?]; b: [string, string, string?] }) {
  return (
    <span className="grid shrink-0 grid-cols-[48px_48px] text-right">
      {[a, b].map(([label, value, tone]) => (
        <span key={label} className="flex flex-col items-end">
          <span className="font-label text-label uppercase text-muted">{label}</span>
          <span className={cn("numeral text-headline-lg", tone ?? "text-ink")}>{value}</span>
        </span>
      ))}
    </span>
  );
}

/** A game to come (this week, Coming Up, Fantasy Playoffs): PROJ · OPRK. */
export function UpcomingRow({ r, round }: { r: LogRow; round?: string }) {
  const sub = r.bye ? "Bye week" : [round, r.kickoffLabel, r.oprk?.words].filter(Boolean).join(" · ");
  return (
    <li className="flex min-h-16 items-center gap-3 border-b border-line py-2 last:border-b-0">
      <Logo abbr={r.bye ? null : r.oppTeam} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-headline text-ink">
          Week {r.week}{" "}
          {r.bye ? (
            "Bye"
          ) : (
            <span className={cn(r.oprk && r.oprk.tone !== "avg" && TONE[r.oprk.tone])}>{r.opp ?? "–"}</span>
          )}
          {r.state === "in" && <span className="ml-1.5 font-label text-label uppercase text-live">Live</span>}
        </span>
        <span className={cn("block truncate text-footnote", r.oprk && r.oprk.tone !== "avg" ? TONE[r.oprk.tone] : "text-muted")}>{sub || " "}</span>
      </span>
      {r.state === "in" || r.state === "post" ? (
        <Cols a={["Pts", one(r.pts ?? 0)]} b={["Proj", one(r.proj)]} />
      ) : (
        <Cols a={["Proj", one(r.proj)]} b={["Oprk", r.oprk ? String(r.oprk.rank) : "–", r.oprk ? TONE[r.oprk.tone] : undefined]} />
      )}
    </li>
  );
}

/** A week already played (or missed): tap to see the box score. */
export function PlayedRow({ r }: { r: LogRow }) {
  const [open, setOpen] = useState(false);
  const can = r.played && (r.box.length > 0 || r.breakdown.length > 0);
  const head = r.bye ? `Week ${r.week} · Bye` : `Week ${r.week} ${r.opp ?? ""}${r.result ? ` · ${r.result}` : ""}`;
  const line = r.bye ? "No game" : r.played ? r.line || "No stats recorded" : r.state === "post" ? "Did not play" : "No result yet";
  const body = (
    <>
      <Logo abbr={r.bye ? null : r.oppTeam} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-headline text-ink">
          <span className="truncate">{head}</span>
          {can && <ChevronDown size={12} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} />}
        </span>
        <span className="block truncate text-footnote text-muted">
          {line}
          {r.started !== null && r.played && <span>{r.started ? " · Started" : " · Bench"}</span>}
        </span>
      </span>
      <Cols a={["Pts", r.played ? one(r.pts) : "–"]} b={["Proj", one(r.proj)]} />
    </>
  );
  return (
    <li className="border-b border-line last:border-b-0">
      {can ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left active:bg-pressed-fill">
          {body}
        </button>
      ) : (
        <div className="flex min-h-16 items-center gap-3 py-2">{body}</div>
      )}
      {open && can && (
        <div className="mb-3 grid gap-3 rounded-box bg-sunken p-3 sm:grid-cols-2">
          <dl>
            <dt className="mb-1 font-label text-label uppercase text-muted">Box Score</dt>
            {r.box.map((x) => (
              <dd key={x.key} className="flex justify-between gap-3 py-0.5 text-subhead">
                <span className="text-muted">{x.label}</span>
                <span className="numeral text-ink">{x.value}</span>
              </dd>
            ))}
          </dl>
          <dl>
            <dt className="mb-1 font-label text-label uppercase text-muted">Fantasy Points</dt>
            {r.breakdown.map((x) => (
              <dd key={x.label} className="flex justify-between gap-3 py-0.5 text-subhead">
                <span className="text-muted">{x.label}</span>
                <span className="numeral text-ink">{x.pts > 0 ? `+${x.pts}` : `−${Math.abs(x.pts)}`}</span>
              </dd>
            ))}
            <dd className="mt-1 flex justify-between gap-3 border-t border-line pt-1 text-headline">
              <span>Total</span>
              <span className="numeral">{one(r.pts)}</span>
            </dd>
          </dl>
        </div>
      )}
    </li>
  );
}
