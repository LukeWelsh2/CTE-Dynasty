// Standings Breakdown (Press Box sub-page) — "The head-to-head Schedule Grid": how every team did against every other.
// The page name under "Through Week N" → the Standings tabs → [Schedule Grid · Conferences] (a switch; Conferences only
// when the league has them) → a trio of my head-to-head facts (series won and lost, meetings left) → the team × team
// grid (results with scores, plus the weeks of meetings still to come), or one SectionBar per conference / division
// over a .tbl (W–L–T, Pct, games back in the group, streak, division record, PF, PA, points rank). Every wide table
// scrolls sideways inside its own box with the Team column frozen; the page never scrolls sideways.
// The division tables live on /standings (?view=division); the old ?view=divisions here redirects there (I-069).
// URL: ?view=grid (default) | conferences.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState, PageHeader, SegmentedLinks, SummaryStrip, TeamLogo, TeamName, type SummaryItem } from "@/components/ui/core";
import { BarTotal, SectionBar } from "@/components/ui/fantasy";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { StandingsTabs } from "@/components/standings/bits";
import { getLeagueContext } from "@/lib/league";
import { gridRowRecord, type BreakdownGroup, type GridCell } from "@/lib/playoffs/breakdown";
import { loadBreakdown, type BreakdownTeamRow } from "@/lib/playoffs/breakdown-data";
import { cn, fmtPts, ordinal, record } from "@/lib/utils";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";

/** teamId → manager first name (the shell's map, same request): only for plain-string tooltips; names render with <TeamName> */
type Names = Record<string, string>;

const PAGE = PAGE_TITLES["/standings/breakdown"];

export const metadata: Metadata = { title: PAGE.title };

type View = "grid" | "conferences";

const pct = (p: number) => (p >= 1 ? "1.000" : p.toFixed(3).replace(/^0/, ""));
const gb = (n: number) => {
  if (n <= 0) return "–";
  const whole = Math.floor(n);
  return n - whole >= 0.25 ? `${whole || ""}½` : String(whole);
};

export default async function BreakdownPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  // the division tables have one home: the Divisions view of /standings
  if (sp.view === "divisions") redirect(ctx.settings.general.divisions.length > 0 ? "/standings?view=division" : "/standings");
  const [data, names] = await Promise.all([loadBreakdown(ctx), loadManagerFirstNames(ctx.league.id)]);
  const myId = ctx.myTeam?.id ?? null;
  const hasConf = data.conferences.length > 0;
  const view: View = sp.view === "conferences" && hasConf ? "conferences" : "grid";
  const views = [
    { key: "grid", label: "Schedule Grid", href: "/standings/breakdown" },
    ...(hasConf ? [{ key: "conferences", label: "Conferences", href: "/standings/breakdown?view=conferences" }] : []),
  ];
  const decimals = ctx.settings.scoring.decimals ?? 2;

  // the trio: my head-to-head season series, which no standings row shows — opponents I lead and trail, and the
  // meetings still to play (conferences: my place in the conference instead)
  const summary: SummaryItem[] = [];
  if (myId && view === "grid") {
    const row = data.grid.get(myId);
    const cells = [...(row?.values() ?? [])];
    const played = cells.filter((c) => c.w + c.l + c.t > 0);
    const left = cells.reduce((n, c) => n + c.games.filter((g) => g.status !== "FINAL").length, 0);
    if (played.length) {
      summary.push(
        { label: "Series Won", value: String(played.filter((c) => c.w > c.l).length), sub: `Of ${played.length} teams`, title: `Opponents you have more head-to-head wins than losses against, of the ${played.length} you have played` },
        { label: "Series Lost", value: String(played.filter((c) => c.l > c.w).length), sub: `Of ${played.length} teams`, title: `Opponents you have more head-to-head losses than wins against, of the ${played.length} you have played` },
        { label: "Left to Play", value: String(left), sub: "Regular season", title: "Your regular-season games still to come" },
      );
    }
  }
  if (myId && view === "conferences") {
    const conf = data.conferences.find((c) => c.rows.some((x) => x.row.teamId === myId));
    const me = conf?.rows.find((x) => x.row.teamId === myId);
    if (conf && me)
      summary.push(
        { label: "Conf Place", value: ordinal(me.place), sub: `${conf.name} Conference` },
        { label: "Conf GB", value: gb(me.gb), title: "Games behind the conference leader" },
        { label: "PF Rank", value: ordinal(me.pfRank), title: "League rank by points for" },
      );
  }

  const groupInfo = (
    <>
      <p>
        Division order uses the league&apos;s division tiebreakers, the same as the Standings page. <b>GB</b> is games behind the division (or conference) leader: half the sum of the win and loss
        differences; ties count for neither.
      </p>
      <p>
        <b>Div</b> is the record against division rivals, <b>Strk</b> the current streak, <b>PF Rk</b> the league rank by points for (equal totals share a rank).
      </p>
    </>
  );

  return (
    <div>
      <PageHeader
        title={PAGE.title}
        shortTitle={PAGE.short}
        kicker={data.lastFinalWeek ? `Through Week ${data.lastFinalWeek}` : "No games played yet"}
        nav={<StandingsTabs active="breakdown" showPower={ctx.settings.standings.showPowerRankings} />}
      />

      {data.rows.length === 0 ? (
        <EmptyState title="No Teams Yet">The breakdown fills in once the commissioner adds teams and the schedule is set.</EmptyState>
      ) : (
        <>
          {views.length > 1 && <SegmentedLinks variant="switch" options={views} active={view} ariaLabel="Breakdown view" full className="mb-4 md:max-w-md" scroll={false} />}
          {summary.length > 0 && <SummaryStrip items={summary} className="mb-4" />}
          <div className="space-y-6">
            {view === "conferences" &&
              data.conferences.map((c, i) => (
                <section key={c.id} className="space-y-4">
                  <GroupTable group={c} myId={myId} names={names} decimals={decimals} gbLabel="Conf GB" title={`${c.name} Conference`} info={i === 0 ? groupInfo : undefined} />
                  <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
                    {c.divisions.map((d) => (
                      <GroupTable key={d.id} group={d} myId={myId} names={names} decimals={decimals} gbLabel="GB" />
                    ))}
                  </div>
                </section>
              ))}
            {view === "grid" && <ScheduleGrid data={data} myId={myId} names={names} decimals={decimals} />}
          </div>
        </>
      )}
    </div>
  );
}

/** The team link; its ::after stretches the tap target over the whole 40px table row (not into the next row). */
function TeamCell({ r, mine, place, names }: { r: BreakdownTeamRow; mine: boolean; place?: number; names: Names }) {
  return (
    <Link
      href={mine ? "/team" : `/teams/${r.team.id}`}
      className="relative flex min-h-6 min-w-0 items-center gap-2 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
      title={teamLabel(r.team.name, names[r.team.id])}
    >
      {place !== undefined && <span className="numeral min-w-4 shrink-0 text-right text-muted">{place}</span>}
      <span className="hidden sm:inline-flex">
        <TeamLogo team={r.team} size={24} />
      </span>
      <span className="truncate text-ink">
        {/* phones: the abbreviation keeps the frozen column narrow */}
        <span className="sm:hidden">{r.team.abbrev}</span>
        <TeamName team={r.team} className="hidden sm:inline-flex" />
        {mine && <span className="sr-only">, your team</span>}
      </span>
    </Link>
  );
}

/** A table that scrolls sideways inside its own box (full-bleed on phones), never the page. */
function Box({ children }: { children: React.ReactNode }) {
  return <div className="scroll-thin relative -mx-4 overflow-x-auto md:mx-0">{children}</div>;
}

function GroupTable({
  group,
  myId,
  names,
  decimals,
  gbLabel,
  title,
  info,
}: {
  group: BreakdownGroup<BreakdownTeamRow>;
  myId: string | null;
  names: Names;
  decimals: number;
  gbLabel: string;
  title?: string;
  info?: React.ReactNode;
}) {
  const name = title ?? group.name;
  return (
    <SectionBar title={name} value={<BarTotal label="Teams" value={group.rows.length} />} info={info} infoTitle="Reading the Breakdown" sticky={false}>
      <Box>
        <table className="tbl [&_td]:whitespace-nowrap">
          <caption className="sr-only">{name}</caption>
          <thead>
            <tr>
              <th className="tbl-sticky sm:min-w-[220px]">Team</th>
              <th className="num" title="Wins–losses(–ties)">
                W–L–T
              </th>
              <th className="num">Pct</th>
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
                PF Rk
              </th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map(({ row: r, place, gb: back, pfRank }) => {
              const mine = r.teamId === myId;
              return (
                <tr key={r.teamId} className={cn(mine && "row-mine")}>
                  <td className="tbl-sticky">
                    <TeamCell r={r} mine={mine} place={place} names={names} />
                  </td>
                  <td className="num">{record(r.wins, r.losses, r.ties)}</td>
                  <td className="num">{pct(r.pct)}</td>
                  <td className="num text-muted">{gb(back)}</td>
                  <td className={cn("num", r.streak.startsWith("W") && "text-win", r.streak.startsWith("L") && "text-loss")}>{r.streak || "–"}</td>
                  <td className="num">{record(r.divWins, r.divLosses, r.divTies)}</td>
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
      </Box>
    </SectionBar>
  );
}

function GridCellView({ cell, decimals }: { cell: GridCell | undefined; decimals: number }) {
  if (!cell || !cell.games.length) return <span className="text-muted">·</span>;
  return (
    <div className="space-y-0.5">
      {cell.games.map((g) => (
        <div
          key={g.week}
          className="whitespace-nowrap"
          title={`Week ${g.week}${g.status === "FINAL" ? ` · ${g.result === "W" ? "won" : g.result === "L" ? "lost" : "tied"} ${fmtPts(g.pf, decimals)}–${fmtPts(g.pa, decimals)}` : ""}`}
        >
          <span className="mr-1 font-voice text-label uppercase text-muted">Wk {g.week}</span>
          {g.status === "FINAL" ? (
            <>
              <b className={cn("font-bold", g.result === "W" ? "text-win" : g.result === "L" ? "text-loss" : "text-muted")}>{g.result}</b>{" "}
              <span className="numeral text-ink">
                {fmtPts(g.pf, decimals)}–{fmtPts(g.pa, decimals)}
              </span>
            </>
          ) : g.status === "LIVE" ? (
            <span className="font-semibold text-live">
              Live {fmtPts(g.pf, decimals)}–{fmtPts(g.pa, decimals)}
            </span>
          ) : (
            <span className="text-muted">Upcoming</span>
          )}
        </div>
      ))}
    </div>
  );
}

function ScheduleGrid({ data, myId, names, decimals }: { data: Awaited<ReturnType<typeof loadBreakdown>>; myId: string | null; names: Names; decimals: number }) {
  const rowOf = new Map(data.rows.map((r) => [r.teamId, r]));
  const remaining = [...data.grid.values()].reduce((n, row) => n + [...row.values()].reduce((m, c) => m + c.games.filter((g) => g.status !== "FINAL").length, 0), 0) / 2;
  return (
    <SectionBar
      id="grid"
      title="Head-to-Head Grid"
      value={remaining ? <BarTotal label="Meetings Left" value={remaining} /> : undefined}
      infoTitle="Reading the Grid"
      info={
        <p>
          Read across: each cell is the row team&apos;s result against the column team, with the score and week. Meetings still to come show their week. <b>Total</b> is the row team&apos;s record in
          those head-to-head games (median or bonus games are not counted). Regular-season games only.
        </p>
      }
      sticky={false}
    >
      {/* the grid scrolls sideways only inside this box, with the Team column frozen */}
      <div data-grid-box className="scroll-thin relative -mx-4 overflow-x-auto md:mx-0">
        <table className="tbl tbl-compact text-footnote">
          <caption className="sr-only">Head-to-head results: row team against column team</caption>
          <thead>
            <tr>
              <th className="tbl-sticky min-w-[72px] sm:min-w-[96px]">Team</th>
              {data.teams.map((t) => (
                <th key={t.id} className="min-w-[92px] text-center" title={teamLabel(t.name, names[t.id])}>
                  <span className="inline-flex flex-col items-center gap-0.5">
                    <TeamLogo team={t} size={20} />
                    <span className={cn(t.id === myId ? "text-ink" : undefined)}>{t.abbrev}</span>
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
                    <TeamCell r={r} mine={mine} names={names} />
                  </td>
                  {data.teams.map((o) => (
                    <td key={o.id} className={cn("!align-top", o.id === t.id && "bg-sunken")}>
                      {o.id === t.id ? <span className="text-muted">–</span> : <GridCellView cell={row?.get(o.id)} decimals={decimals} />}
                    </td>
                  ))}
                  <td className="num !align-top">{record(tot.w, tot.l, tot.t)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionBar>
  );
}
