"use client";
// Roster row pieces shared by the lineup editor and its sheets (Move, Fill, Optimize): the third line (game line in
// Overview, season points in Stats, contract end in Contracts), the number columns of a view and a compact player row
// for sheets. The game line reads "vs DAL Sun 1:00 PM" (opponent tinted by matchup difficulty), "● Q3 8:17 · 21–17 vs
// NO" live, "W 27–24 vs DEN · Final" once over. On a narrow row it drops whole parts rather than cut a word (./fit-lines:
// " · Final" and a kickoff's " PM" first, then " vs NO", then the live score) — the list's root carries
// useFitGameLines().
import type { ReactNode } from "react";
import { OppLine, RosterRow as RosterRowView, RosterStat, SlotPill, fmtPoints } from "@/components/ui/fantasy";
import { type RosterCol, type RosterView } from "@/lib/team/format";
import type { RosterRow } from "@/lib/team/types";
import { cn, fmtMoney, fmtPts, ordinal } from "@/lib/utils";
import { FIT_DROP } from "./fit-lines";

const dash = (s: string) => s.replace(/(\d)-(\d)/g, "$1–$2");
/** The line element: fitted by useFitGameLines (data-gl, group/gl); `truncate` only as the last resort. */
const LINE = "group/gl block min-w-0 truncate text-footnote text-muted";

export function GameLineText({ r, className }: { r: RosterRow; className?: string }) {
  const g = r.game;
  if (r.rosterStatus === "GONE") return <span className={cn("truncate text-footnote italic text-muted", className)}>No longer on the roster</span>;
  if (g.state === "bye") return <span className={cn("truncate text-footnote font-bold text-muted", className)}>{g.status === "Free agent" ? "Free agent" : "Bye"}</span>;
  if (g.state === "pre") {
    // "Sun 1:00 PM": the meridiem drops first on a narrow row ("Sun 1:00")
    const m = /^(.*?)(\s[AP]M)$/.exec(g.status);
    return (
      <span data-gl="" className={cn("group/gl flex min-w-0", className)}>
        <OppLine
          opp={g.opp}
          when={
            m ? (
              <>
                {m[1]}
                <span data-drop="1" className={FIT_DROP[1]}>
                  {m[2]}
                </span>
              </>
            ) : (
              g.status
            )
          }
          difficulty={r.oprk?.tone === "easy" ? "easy" : r.oprk?.tone === "tough" ? "hard" : null}
          className="min-w-0"
        />
      </span>
    );
  }
  const vs = g.opp && g.opp !== "BYE" ? (
    <span data-drop="2" className={FIT_DROP[2]}>
      {" "}
      {g.opp}
    </span>
  ) : null;
  if (g.state === "in")
    return (
      <span data-gl="" className={cn(LINE, className)}>
        <span aria-hidden className="text-live">● </span>
        <b className="font-bold text-ink">{g.status}</b>
        {g.score && (
          <span data-drop="3" className={FIT_DROP[3]}>
            {" · "}
            {dash(g.score)}
          </span>
        )}
        {vs}
      </span>
    );
  // final: "W 27–24 vs DEN · Final" (the W / L score already says it's over, so " · Final" drops first)
  return (
    <span data-gl="" className={cn(LINE, className)}>
      {g.score ? dash(g.score) : "Final"}
      {g.score && vs}
      {g.score && (
        <span data-drop="1" className={FIT_DROP[1]}>
          {" · Final"}
        </span>
      )}
    </span>
  );
}

/** The third line of a roster row for a view. */
export function RowLine3({ r, view, season }: { r: RosterRow; view: RosterView; season: number }) {
  if (view === "stats" && r.rosterStatus !== "GONE")
    return (
      <span className="min-w-0 truncate text-footnote text-muted">
        {fmtPts(r.seasonTotal, 1)} pts in {r.seasonGames} game{r.seasonGames === 1 ? "" : "s"}
      </span>
    );
  if (view === "contracts" && r.contractEnd != null && r.rosterStatus !== "GONE")
    return <span className="min-w-0 truncate text-footnote text-muted">{r.contractEnd <= season ? "Ends after this season" : `Through ${r.contractEnd}`}</span>;
  return <GameLineText r={r} />;
}

/** One number column of a roster row. */
export function rosterStat(col: RosterCol, r: RosterRow, opts: { lg?: boolean } = {}): ReactNode {
  const started = r.game.state === "in" || r.game.state === "post";
  const w = opts.lg ? "w-12" : undefined;
  switch (col) {
    case "pts":
      // live points stay in ink (REF/17): the live dot and the game line already say "live"
      return <RosterStat key="pts" label="Pts" value={started ? fmtPoints(r.points, 1) : "—"} tone={started ? undefined : "muted"} className={w} />;
    case "proj": {
      const v = r.game.state === "in" ? r.liveProjected : r.projected;
      return <RosterStat key="proj" label="Proj" value={v || r.projected ? fmtPts(v, 1) : "0.0"} className={w} />;
    }
    case "oprk":
      return (
        <RosterStat
          key="oprk"
          label="Oprk"
          title={r.oprk ? `${ordinal(r.oprk.rank)} of ${r.oprk.of} against ${r.pos} · ${r.oprk.perGame.toFixed(1)} points allowed a game (1st = toughest)` : undefined}
          value={r.oprk ? r.oprk.rank : "—"}
          tone={!r.oprk ? "muted" : r.oprk.tone === "easy" ? "good" : r.oprk.tone === "tough" ? "bad" : undefined}
          className={w}
        />
      );
    case "avg":
      return <RosterStat key="avg" label="Avg" value={r.seasonGames ? fmtPts(r.seasonAvg, 1) : "—"} tone={r.seasonGames ? undefined : "muted"} className={w} />;
    case "last3":
      return <RosterStat key="last3" label="Last 3" value={r.last3 != null ? fmtPts(r.last3, 1) : "—"} tone={r.last3 != null ? undefined : "muted"} className={cn("w-[52px] max-[374px]:w-12", w)} />;
    case "total":
      return <RosterStat key="total" label="Season" value={fmtPts(r.seasonTotal, 1)} className={opts.lg ? "w-14" : undefined} />;
    case "bye":
      return <RosterStat key="bye" label="Bye" value={r.byeWeek ?? "—"} tone={r.onBye ? "bad" : r.byeWeek ? undefined : "muted"} className={opts.lg ? "w-10" : undefined} />;
    case "salary":
      return <RosterStat key="salary" label="Salary" value={r.salary != null ? fmtMoney(r.salary) : "—"} tone={r.salary != null ? undefined : "muted"} className={w} />;
    case "yrs":
      return (
        <RosterStat
          key="yrs"
          label="Yrs"
          title={r.contractEnd ? `Contract runs through ${r.contractEnd}` : undefined}
          value={r.contractYears ?? "—"}
          tone={r.contractYears != null ? undefined : "muted"}
          className={opts.lg ? "w-10" : "w-10 max-[374px]:w-9"}
        />
      );
  }
}

/** A compact player row inside a sheet (Move, Fill): slot pill · photo · name / position + team / line 3 · columns. */
export function SheetPlayerRow({
  r,
  slot,
  slotActive,
  cols,
  view = "overview",
  season,
  after,
  nameExtra,
  dim,
  className,
}: {
  r: RosterRow;
  slot: string;
  slotActive?: boolean;
  cols: RosterCol[];
  view?: RosterView;
  season: number;
  after?: ReactNode;
  nameExtra?: ReactNode;
  dim?: boolean;
  className?: string;
}) {
  return (
    <RosterRowView
      className={cn("border-b-0", dim && "opacity-dim", className)}
      slot={<SlotPill slot={slot} active={slotActive} />}
      player={{ id: r.playerId, name: r.name, short: r.short, position: r.position, nflTeam: r.nflTeam, injury: r.injuryStatus, espnId: r.espnId }}
      news={r.hasNews}
      nameExtra={nameExtra}
      opp={<RowLine3 r={r} view={view} season={season} />}
      stats={
        <>
          {cols.map((c) => rosterStat(c, r))}
          {after}
        </>
      }
    />
  );
}
