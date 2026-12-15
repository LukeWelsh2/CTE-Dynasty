"use client";
// Player card (S4-F) Stats tab: Stats & Projections (the home of the YTD / this week / rest-of-season lines; Overview
// keeps only the ROS total), Ranks, Splits, the season's stats by group, every week's stat line and the
// rest-of-season projections (the old Projections tab). Tables scroll sideways inside their box with a sticky first
// column; the page never scrolls sideways.
import { SectionHeader, StatTile } from "@/components/ui/core";
import { cn } from "@/lib/utils";
import { KV, pts, statText } from "./bits";
import type { CardHead, CardOverview, CardStats } from "./types";

/** This season's totals, this week's projection and the rest of the season's, in league points and stat columns. */
export function StatsTable({ cols, rows, first = "Stats" }: { cols: CardOverview["table"]["cols"]; rows: CardOverview["table"]["rows"]; first?: string }) {
  return (
    <div className="scroll-thin -mx-4 overflow-x-auto" data-no-sheet-drag="">
      <table className="tbl min-w-full whitespace-nowrap">
        <thead>
          <tr>
            <th className="tbl-sticky pl-4">{first}</th>
            <th className="num">Fpts</th>
            {cols.map((c) => (
              <th key={c.key} className="num" title={c.label}>
                {c.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={cn(r.proj && "text-muted")}>
              <td className="tbl-sticky pl-4 text-ink">{r.label}</td>
              <td className="num font-semibold text-ink">{pts(r.pts)}</td>
              {r.values.map((v, i) => (
                <td key={cols[i]!.key} className="num">
                  {statText(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatsTab({ head, data }: { head: CardHead; data: CardStats }) {
  const table = data.table;
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      {table && (
        <section aria-label="Stats and projections">
          <SectionHeader title="Stats & Projections" info="This season's totals, this week's projection and the rest of the season's, scored with this league's settings." infoTitle="Stats & Projections" />
          <StatsTable cols={table.cols} rows={table.rows} />
        </section>
      )}
      <section aria-label="Ranks">
        <SectionHeader
          title="Ranks"
          info="Players with at least one game this season, ranked by season fantasy points (league scoring); Pts/G ranks by points a game. Ties share a rank."
          infoTitle="Ranks"
          action={<span className="text-footnote text-muted">{data.among}</span>}
        />
        <div className="grid grid-cols-3 gap-1">
          {data.ranks.map((r) => (
            <StatTile key={r.label} label={r.label} className="text-center" size="md" value={r.value} sub={r.sub || undefined} />
          ))}
        </div>
      </section>
      <section aria-label="Splits">
        <SectionHeader title="Splits" action={<span className="text-footnote text-muted">{data.splits.rows[0]?.label.replace(/^Season \((\d+)\)$/, "$1 games")}</span>} />
        {data.splitList.length ? (
          <dl>
            {data.splitList.map((s) => (
              <KV key={s.label} label={s.label} value={s.value} />
            ))}
          </dl>
        ) : (
          <p className="text-subhead text-muted">No games played yet.</p>
        )}
        {data.splitList.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 t-label text-muted">Per Game</p>
            <Table first="Split" cols={data.splits.cols} rows={data.splits.rows.map((r) => ({ key: r.label, label: r.label, pts: r.pts, values: r.values }))} />
          </div>
        )}
      </section>
      {data.season.map((g) => (
        <section key={g.group} aria-label={g.group}>
          <SectionHeader title={g.group} />
          {g.rows.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Stat</th>
                  <th className="num">Total</th>
                  <th className="num">Per Game</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td className="num font-semibold">{statText(r.total)}</td>
                    <td className="num text-muted">{r.perGame === null ? "–" : r.perGame.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-subhead text-muted">No {g.group.toLowerCase()} stats recorded.</p>
          )}
        </section>
      ))}
      <section aria-label="Week by week">
        <SectionHeader title="Week by Week" action={<span className="text-footnote text-muted">{head.season}</span>} />
        {data.weeks.rows.length ? (
          <Table first="Week" opp cols={data.weeks.cols} rows={data.weeks.rows.map((r) => ({ key: r.label, label: r.label.replace("Week ", "Wk "), opp: r.opp, pts: r.pts, values: r.values }))} />
        ) : (
          <p className="text-subhead text-muted">No games played yet.</p>
        )}
      </section>
      <section aria-label="Projections">
        <SectionHeader
          title="Projections"
          info="Weekly stat projections scored with this league's settings. Weeks after the fantasy season are greyed and left out of the rest-of-season total."
          infoTitle="Projections"
          action={
            <span className="text-footnote text-muted">
              <span className="t-label">ROS</span> <b className="t-figure text-figure-md text-ink">{pts(data.projections.rosTotal)}</b> · Wk {data.projections.rosFrom}–{data.projections.rosTo}
            </span>
          }
        />
        {data.projections.rows.length ? (
          <Table
            first="Week"
            opp
            cols={data.projections.cols}
            rows={data.projections.rows.map((r) => ({ key: String(r.week), label: `Wk ${r.week}`, opp: r.bye ? "Bye" : r.opp, pts: r.pts, values: r.values, muted: !r.inSeason }))}
          />
        ) : (
          <p className="text-subhead text-muted">No games left this season.</p>
        )}
      </section>
    </div>
  );
}

function Table({
  first,
  opp,
  cols,
  rows,
}: {
  first: string;
  opp?: boolean;
  cols: CardStats["weeks"]["cols"];
  rows: { key: string; label: string; opp?: string | null; pts: number | null; values: (number | null)[]; muted?: boolean }[];
}) {
  return (
    <div className="scroll-thin -mx-4 overflow-x-auto" data-no-sheet-drag="">
      <table className="tbl min-w-full whitespace-nowrap">
        <thead>
          <tr>
            <th className="tbl-sticky pl-4">{first}</th>
            {opp && <th>Opp</th>}
            <th className="num">Fpts</th>
            {cols.map((c) => (
              <th key={c.key} className="num" title={c.label}>
                {c.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={cn(r.muted && "text-muted")}>
              <td className="tbl-sticky pl-4">{r.label}</td>
              {opp && <td>{r.opp ?? "–"}</td>}
              <td className="num font-semibold">{pts(r.pts)}</td>
              {r.values.map((v, i) => (
                <td key={cols[i]!.key} className="num">
                  {statText(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
