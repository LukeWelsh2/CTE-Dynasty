// Research › Trends: who everyone is adding or dropping (across all leagues of the feed, last 24 hours, captured hourly
// by sync-trending; the capture time is stated, the provider is named in the ⓘ: I-163) and who is hot or cold in this
// league's scoring (his last games against his season average). Pills Trend · Position · Players; rows with the add /
// owner lead. Phones: rows; md+: a table whose short columns stay together after the player (I-169), Add / Claim in
// the Owner column (I-168) and the whole player cell a link (I-164).
import type { Metadata } from "next";
import { PlayerDataRow } from "@/components/players/player-row";
import { OwnerActionCell } from "@/components/players/players-table";
import { PlayerCell } from "@/components/players/research-bits";
import { ListCount, MetaLine, NoMatchRow, ResearchBar, ResearchBody } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { LoadFailed } from "@/components/research/load-failed";
import { choicePill, positionPill, whoPill } from "@/components/research/pill-defs";
import { Delta } from "@/components/ui/core";
import { getLeagueContext } from "@/lib/league";
import { fmtDateTime, fmtWeekdayTime } from "@/lib/players/format";
import type { PlayerRowData } from "@/lib/players/logic";
import { HOT_COLD_MIN_GAMES, HOT_COLD_MIN_RECENT, HOT_COLD_WINDOW, availabilityOptions, compactCount, noneSentence, type HotCold } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { HOT_COLD_LIMIT, loadTrends, parseTrendFilters, trendsHref, type TrendFilters, type TrendRow } from "@/lib/players/trends";
import { cn, fmtPts } from "@/lib/utils";

export const metadata: Metadata = { title: "Trends · Research" };

const BAR: Record<TrendFilters["view"], string> = { added: "Most Added", dropped: "Most Dropped", hot: "Hot", cold: "Cold" };

/** "+91%" / "−31%": his recent average against his season average */
function vsAvg(hc: HotCold): { text: string; pct: number } | null {
  if (!(hc.seasonAvg > 0)) return null;
  const pct = Math.round(((hc.recentAvg - hc.seasonAvg) / hc.seasonAvg) * 100);
  return { text: `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`, pct };
}

export default async function ResearchTrendsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseTrendFilters(await searchParams, ctx.settings, !!ctx.myTeam);
  const tz = ctx.settings.general.timezone;
  const hasTeam = !!ctx.myTeam;
  const sleeper = f.view === "added" || f.view === "dropped";

  const pills = [
    choicePill("list", "Trend", f.view, [
      { value: "added", label: "Added", sub: "Most added across all leagues, last 24 hours", href: trendsHref(f, { view: "added" }) },
      { value: "dropped", label: "Dropped", sub: "Most dropped across all leagues, last 24 hours", href: trendsHref(f, { view: "dropped" }) },
      { value: "hot", label: "Hot", sub: "Last games well above his season average", href: trendsHref(f, { view: "hot" }) },
      { value: "cold", label: "Cold", sub: "Last games well below his season average", href: trendsHref(f, { view: "cold" }) },
    ]),
    positionPill(ctx.settings, f.pos, (p) => trendsHref(f, { pos: p })),
    whoPill(availabilityOptions({ hasTeam, team: ctx.myTeam && { id: ctx.myTeam.id, name: ctx.myTeam.name } }), f.avail, (v) => trendsHref(f, { avail: v as TrendFilters["avail"] })),
  ];

  let res: Awaited<ReturnType<typeof loadTrends>> | null = null;
  let rows: PlayerRowData[] = [];
  try {
    res = await loadTrends(ctx, f);
    rows = await playerRowsFor(ctx, res.rows.map((r) => r.player.id), await loadRowDeps(ctx));
  } catch (e) {
    console.error("[research/trends]", e);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const from = res ? Math.max(1, res.throughWeek - HOT_COLD_WINDOW + 1) : 1;
  const countLabel = f.view === "added" ? "Adds" : "Drops";
  // what and when; the provider is named in the ⓘ (I-163)
  const meta = !res
    ? ""
    : sleeper
      ? res.capturedAt
        ? `${countLabel} across all leagues · last ${res.lookbackHours} hours, to ${fmtWeekdayTime(res.capturedAt, tz)}`
        : `${countLabel} across all leagues · not captured yet`
      : res.throughWeek >= 1
        ? `League scoring · Weeks ${from}–${res.throughWeek} vs season`
        : "League scoring · no games yet";
  const universe = !res ? "" : sleeper ? `the ${res.listSize} most ${f.view}` : `the ${HOT_COLD_LIMIT} ${f.view} players`;

  const info = sleeper ? (
    <p>
      Adds and drops across <b className="text-ink">every Sleeper league</b>, not just ours, in the {res?.lookbackHours ?? 24} hours before the capture
      {res?.capturedAt ? ` (${fmtDateTime(res.capturedAt, tz)})` : ""}. The lists refresh every hour. Ownership and the ⊕ are for this league.
    </p>
  ) : (
    <p>
      <b className="text-ink">LAST {HOT_COLD_WINDOW}</b> is his average over the games in the last {HOT_COLD_WINDOW} completed weeks; <b className="text-ink">VS AVG</b> compares it
      with his average for every game this season, in league scoring. A player needs {HOT_COLD_MIN_GAMES} games and {HOT_COLD_MIN_RECENT} in that window; weeks he was inactive
      or on IR are left out. The top {HOT_COLD_LIMIT} risers or fallers show.
    </p>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="Trends" />
      <MetaLine info={info} infoTitle="Trends">
        {meta}
      </MetaLine>
      <ResearchBody sub="trends">
        {!res ? (
          <LoadFailed what="Trends" />
        ) : (
          <section>
            <ResearchBar title={BAR[f.view]} value={res.rows.length > 0 ? <ListCount shown={res.rows.length} total={res.rows.length} label="Players" /> : null} />
            {sleeper && !res.capturedAt ? (
              <NoMatchRow title="Not Captured Yet" sub="The add and drop lists are captured every hour; the first capture has just started." clearHref="/research/trends" />
            ) : res.rows.length === 0 ? (
              <NoMatchRow
                sub={!sleeper && res.throughWeek < HOT_COLD_MIN_GAMES ? `Hot and cold need at least ${HOT_COLD_MIN_GAMES} games played.` : noneSentence(universe, f.avail, f.pos)}
                clearHref={trendsHref(f, { pos: "ALL", avail: "all" })}
              />
            ) : (
              <>
                <div className="md:hidden">
                  {res.rows.map((r) => {
                    const row = byId.get(r.player.id);
                    if (!row) return null;
                    const v = r.hc ? vsAvg(r.hc) : null;
                    const cols = r.hc
                      ? [
                          { label: `Last ${HOT_COLD_WINDOW}`, value: fmtPts(r.hc.recentAvg, 1), title: `Average of his games in Weeks ${from}–${res.throughWeek}` },
                          {
                            label: "Vs Avg",
                            value: v?.text ?? "–",
                            tone: !v ? ("muted" as const) : v.pct > 0 ? ("good" as const) : v.pct < 0 ? ("bad" as const) : undefined,
                            title: v ? `${Math.abs(v.pct)} percent ${v.pct >= 0 ? "above" : "below"} his season average (${fmtPts(r.hc.seasonAvg, 1)})` : undefined,
                          },
                        ]
                      : [
                          { label: countLabel, value: compactCount(r.count ?? 0), title: `${(r.count ?? 0).toLocaleString("en-US")} ${countLabel.toLowerCase()}` },
                          { label: "Proj", value: row.proj == null ? "–" : row.proj.toFixed(1), tone: row.proj == null ? ("muted" as const) : undefined, title: "This week's projection" },
                        ];
                    return <PlayerDataRow key={r.player.id} row={row} lead="acquire" cols={cols} bleed compactGame="narrow" />;
                  })}
                </div>
                <div className="mt-2 hidden overflow-x-auto md:block">
                  <table className="tbl text-footnote">
                    <thead>
                      <tr>
                        <th className="num w-10">#</th>
                        <th className="min-w-[230px]">Player</th>
                        <th>Owner</th>
                        {sleeper ? (
                          <th className="num" title={`Across all leagues, last ${res.lookbackHours} hours`}>
                            {countLabel} ({res.lookbackHours}h)
                          </th>
                        ) : (
                          <>
                            <th className="num" title={`Average of his games in Weeks ${from}–${res.throughWeek}`}>
                              Last {HOT_COLD_WINDOW}
                            </th>
                            <th className="num" title="Average of every game this season">
                              Season Avg
                            </th>
                            <th className="num">Vs Avg</th>
                            <th className="num" title="Games played this season (in the recent window)">
                              G
                            </th>
                          </>
                        )}
                        {/* the spare width (I-169): the columns stay together after the player */}
                        <th aria-hidden className="w-full" />
                      </tr>
                    </thead>
                    <tbody>
                      {res.rows.map((r) => (
                        <DesktopRow key={r.player.id} r={r} sleeper={sleeper} hasTeam={hasTeam} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}
      </ResearchBody>
    </>
  );
}

function DesktopRow({ r, sleeper, hasTeam }: { r: TrendRow; sleeper: boolean; hasTeam: boolean }) {
  const v = r.hc ? vsAvg(r.hc) : null;
  return (
    <tr className={cn(r.owner?.isMine && "row-mine")}>
      <td className="num font-bold text-muted">{r.rank}</td>
      <td className="relative">
        <PlayerCell player={r.player} injury={r.injury} size={28} mine={r.owner?.isMine} />
      </td>
      <td className="whitespace-nowrap">
        {/* the Owner cell holds the row's action (I-168): add / claim, the "…" menu on your own player, a trade shortcut on another team's */}
        <OwnerActionCell
          owner={r.owner}
          action={hasTeam ? r.action : null}
          playerId={r.player.id}
          playerName={r.player.fullName}
          blockedReason={r.blockedReason}
          pendingClaim={r.pendingClaim}
        />
      </td>
      {sleeper ? (
        <td className="num font-bold">{(r.count ?? 0).toLocaleString("en-US")}</td>
      ) : r.hc ? (
        <>
          <td className="num font-bold">{fmtPts(r.hc.recentAvg, 1)}</td>
          <td className="num">{fmtPts(r.hc.seasonAvg, 1)}</td>
          <td className="num">{v ? <span className={cn(v.pct > 0 && "text-win", v.pct < 0 && "text-loss")}>{v.text}</span> : <Delta value={r.hc.delta} decimals={1} />}</td>
          <td className="num">
            {r.hc.games} <span className="text-muted">({r.hc.recentGames})</span>
          </td>
        </>
      ) : (
        <td colSpan={4} />
      )}
      <td aria-hidden />
    </tr>
  );
}
