// Standings breakdown — "How does each division (and conference) stand, and how did every team do against every
// other?" Division tables (W-L-T, PCT, games back in the division, streak, division record, PF, PA, points rank),
// conference tables when the league configures conferences, and the head-to-head schedule grid (team × team results
// with scores, plus the weeks of meetings still to come). Wide tables scroll inside their card with the team frozen.
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, InfoButton, PageHeader, Panel, SegmentedLinks, TeamLogo } from "@/components/ui/core";
import { StandingsTabs } from "@/components/standings/bits";
import { getLeagueContext } from "@/lib/league";
import { gridRowRecord, type BreakdownGroup, type GridCell } from "@/lib/playoffs/breakdown";
import { loadBreakdown, type BreakdownTeamRow } from "@/lib/playoffs/breakdown-data";
import { cn, fmtPts, ordinal, record } from "@/lib/utils";

export const metadata: Metadata = { title: "Standings Breakdown" };

type View = "divisions" | "conferences" | "grid";

const pct = (p: number) => (p >= 1 ? "1.000" : p.toFixed(3).replace(/^0/, ""));
const gb = (n: number) => (n <= 0 ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(1));

export default async function BreakdownPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const data = await loadBreakdown(ctx);
  const myId = ctx.myTeam?.id ?? null;
  const hasConf = data.conferences.length > 0;
  const view: View = sp.view === "grid" ? "grid" : sp.view === "conferences" && hasConf ? "conferences" : "divisions";
  const views = [
    { key: "divisions", label: data.hasDivisions ? "Divisions" : "Table", href: "/standings/breakdown" },
    ...(hasConf ? [{ key: "conferences", label: "Conferences", href: "/standings/breakdown?view=conferences" }] : []),
    { key: "grid", label: "Schedule grid", href: "/standings/breakdown?view=grid" },
  ];
  const decimals = ctx.settings.scoring.decimals ?? 2;

  return (
    <div>
      <StandingsTabs active="breakdown" showPower={ctx.settings.standings.showPowerRankings} />
      <PageHeader
        kicker={`${ctx.season} season`}
        title={
          <span className="inline-flex items-center gap-1.5">
            Breakdown
            <InfoButton title="Reading the breakdown" size={18}>
              <p>
                Division order uses the league&apos;s division tiebreakers, the same as the Standings page. <b>GB</b> is games behind the division
                (or conference) leader: half the sum of the win and loss differences; ties count for neither.
              </p>
              <p>
                <b>Div</b> is the record against division rivals, <b>Strk</b> the current streak, <b>PF rk</b> the league rank by points for (equal
                totals share a rank).
              </p>
              <p>
                The schedule grid reads across: each cell is the row team&apos;s result against the column team, with the score and week. Meetings
                still to come show their week. <b>Total</b> is the row team&apos;s record in those head-to-head games (median or bonus games are not
                counted). Regular-season games only.
              </p>
              {!hasConf && <p>This league has no conferences set, so divisions are the top level.</p>}
            </InfoButton>
          </span>
        }
        subtitle={data.lastFinalWeek ? `Through week ${data.lastFinalWeek}` : "No games played yet"}
      />

      {data.rows.length === 0 ? (
        <EmptyState title="No teams yet">The breakdown fills in once the commissioner adds teams and the schedule is set.</EmptyState>
      ) : (
        <div className="space-y-4">
          <SegmentedLinks options={views} active={view} ariaLabel="Breakdown view" scroll={false} />
          {view === "divisions" && data.divisions.map((g) => <GroupTable key={g.id} group={g} myId={myId} decimals={decimals} gbLabel="GB" />)}
          {view === "conferences" &&
            data.conferences.map((c) => (
              <section key={c.id} className="space-y-3">
                <GroupTable group={c} myId={myId} decimals={decimals} gbLabel="Conf GB" title={`${c.name} conference`} />
                <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
                  {c.divisions.map((d) => (
                    <GroupTable key={d.id} group={d} myId={myId} decimals={decimals} gbLabel="GB" />
                  ))}
                </div>
              </section>
            ))}
          {view === "grid" && <ScheduleGrid data={data} myId={myId} decimals={decimals} />}
        </div>
      )}
    </div>
  );
}

function TeamCell({ r, mine }: { r: BreakdownTeamRow; mine: boolean }) {
  return (
    <Link href={mine ? "/team" : `/teams/${r.team.id}`} className="flex min-w-0 items-center gap-2 hover:underline" title={r.team.name}>
      <TeamLogo team={r.team} size={24} />
      <span className={cn("truncate font-semibold", mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>
        <span className="sm:hidden">{r.team.abbrev}</span>
        <span className="hidden sm:inline">{r.team.name}</span>
      </span>
    </Link>
  );
}

function GroupTable({ group, myId, decimals, gbLabel, title }: { group: BreakdownGroup<BreakdownTeamRow>; myId: string | null; decimals: number; gbLabel: string; title?: string }) {
  return (
    <Panel title={title ?? group.name} subtitle={`${group.rows.length} teams`} noPad>
      <div className="scroll-thin overflow-x-auto border-t border-line/70">
        <table className="tbl text-footnote">
          <thead>
            <tr>
              <th className="tbl-sticky min-w-[120px] sm:min-w-[200px]">Team</th>
              <th className="num" title="Wins-losses(-ties)">
                W-L-T
              </th>
              <th className="num">PCT</th>
              <th className="num" title="Games behind the leader">
                {gbLabel}
              </th>
              <th className="num" title="Current streak">
                Strk
              </th>
              <th className="num" title="Record against division rivals">
                Div
              </th>
              <th className="num">PF</th>
              <th className="num">PA</th>
              <th className="num" title="League rank by points for">
                PF rk
              </th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map(({ row: r, place, gb: back, pfRank }) => {
              const mine = r.teamId === myId;
              return (
                <tr key={r.teamId} className={cn(mine && "row-mine")}>
                  <td className="tbl-sticky">
                    <div className="flex items-center gap-2">
                      <span className="numeral w-4 shrink-0 text-right text-muted">{place}</span>
                      <TeamCell r={r} mine={mine} />
                    </div>
                  </td>
                  <td className="num whitespace-nowrap font-semibold">{`${r.wins}-${r.losses}-${r.ties}`}</td>
                  <td className="num">{pct(r.pct)}</td>
                  <td className="num">{gb(back)}</td>
                  <td className={cn("num", r.streak.startsWith("W") && "text-win", r.streak.startsWith("L") && "text-loss")}>{r.streak || "—"}</td>
                  <td className="num whitespace-nowrap">{record(r.divWins, r.divLosses, r.divTies)}</td>
                  <td className="num">{fmtPts(r.pointsFor, decimals)}</td>
                  <td className="num">{fmtPts(r.pointsAgainst, decimals)}</td>
                  <td className="num" title={`${ordinal(pfRank)} in points for`}>
                    {pfRank}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function GridCellView({ cell, decimals }: { cell: GridCell | undefined; decimals: number }) {
  if (!cell || !cell.games.length) return <span className="text-muted">·</span>;
  return (
    <div className="space-y-0.5">
      {cell.games.map((g) => (
        <div key={g.week} className="whitespace-nowrap leading-4" title={`Week ${g.week}${g.status === "FINAL" ? ` · ${g.result === "W" ? "won" : g.result === "L" ? "lost" : "tied"} ${fmtPts(g.pf, decimals)}–${fmtPts(g.pa, decimals)}` : ""}`}>
          <span className="mr-1 text-badge text-muted">Wk {g.week}</span>
          {g.status === "FINAL" ? (
            <>
              <b className={cn("font-bold", g.result === "W" ? "text-win" : g.result === "L" ? "text-loss" : "text-muted")}>{g.result}</b>{" "}
              <span className="numeral text-ink">
                {fmtPts(g.pf, decimals)}-{fmtPts(g.pa, decimals)}
              </span>
            </>
          ) : g.status === "LIVE" ? (
            <span className="font-semibold text-live">
              Live {fmtPts(g.pf, decimals)}-{fmtPts(g.pa, decimals)}
            </span>
          ) : (
            <span className="text-muted">upcoming</span>
          )}
        </div>
      ))}
    </div>
  );
}

function ScheduleGrid({ data, myId, decimals }: { data: Awaited<ReturnType<typeof loadBreakdown>>; myId: string | null; decimals: number }) {
  const rowOf = new Map(data.rows.map((r) => [r.teamId, r]));
  return (
    <Panel title="Schedule grid" subtitle="Row team vs column team · regular season" noPad>
      <div className="scroll-thin overflow-x-auto border-t border-line/70">
        <table className="tbl tbl-compact text-footnote">
          <thead>
            <tr>
              <th className="tbl-sticky min-w-[96px]">Team</th>
              {data.teams.map((t) => (
                <th key={t.id} className="min-w-[92px] text-center" title={t.name}>
                  <span className="inline-flex flex-col items-center gap-0.5">
                    <TeamLogo team={t} size={20} />
                    <span className={cn(t.id === myId && "text-brand-600 dark:text-brand-400")}>{t.abbrev}</span>
                  </span>
                </th>
              ))}
              <th className="num min-w-[64px]" title="Record across the grid: head-to-head games only (no median / bonus games)">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {data.teams.map((t) => {
              const row = data.grid.get(t.id);
              const tot = gridRowRecord(row);
              const mine = t.id === myId;
              const r = rowOf.get(t.id)!;
              return (
                <tr key={t.id} className={cn(mine && "row-mine")}>
                  <td className="tbl-sticky !align-top">
                    <TeamCell r={r} mine={mine} />
                  </td>
                  {data.teams.map((o) => (
                    <td key={o.id} className={cn("!align-top", o.id === t.id && "bg-sunken")}>
                      {o.id === t.id ? <span className="text-muted">—</span> : <GridCellView cell={row?.get(o.id)} decimals={decimals} />}
                    </td>
                  ))}
                  <td className="num !align-top font-semibold">{record(tot.w, tot.l, tot.t)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
