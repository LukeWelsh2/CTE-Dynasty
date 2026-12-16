// Trade History (Press Box) — "What has the league traded, and how has each side worked out?"
// Large title + the trade pages' tabs → a Trades · Players · Picks trio that counts what the list shows (I-087: every
// listed trade; the players, picks and budget its completed trades moved) → the Filters chip (team · season · result ·
// what moved, in a bottom sheet) with each set filter as a removable chip → one TradeCard per trade with each side's
// results so far → the imported trades → every team's trade activity (By Team: a flat ranked list, top five first).
// URL contract unchanged: team · season · asset · status · page.
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { BarTotal, ButtonLink, EmptyState, PageHeader, SectionBar, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { TradesNav } from "@/components/trades/trade-nav";
import { TradeCard } from "@/components/trades/trade-card";
import { FilterBar } from "@/components/waivers/tx-filters";
import { loadTradeViews, tradeViewInclude } from "@/lib/trades/views";
import { tradeResults } from "@/lib/trades/results";
import { pickTitle } from "@/lib/trades/format";
import { countHistoryTrades } from "@/lib/waivers/transactions";
import { cn, fmtPts } from "@/lib/utils";
import { ImportedTradeHistory } from "@/components/trades/imported-history";
import { managerFirstName, teamLabel, TEAM_MANAGER_SELECT } from "@/lib/manager-label";

export const metadata = { title: "Trade History" };

const PAGE_SIZE = 15;
type SP = { team?: string; season?: string; asset?: string; status?: string; page?: string };

export default async function TradeHistoryPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const teams = (
    await db.team.findMany({ where: { leagueId: league.id }, select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true, ...TEAM_MANAGER_SELECT }, orderBy: { name: "asc" } })
  ).map(({ owner, placeholderManager, ...t }) => ({ ...t, manager: managerFirstName({ owner, placeholderManager }) }));
  const teamFilter = teams.some((t) => t.id === sp.team) ? sp.team! : "";
  const seasonRows = await db.trade.findMany({ where: { leagueId: league.id, status: { in: ["COMPLETED", "VETOED", "REVERSED"] } }, distinct: ["season"], select: { season: true }, orderBy: { season: "desc" } });
  // the current season can always be asked for (Transactions links here with it), even before its first trade
  const seasons = [...new Set([league.season, ...seasonRows.map((s) => s.season)])].sort((a, b) => b - a);
  const seasonFilter = seasons.includes(Number(sp.season)) ? Number(sp.season) : null;
  const assetFilter = ["PLAYER", "PICK", "FAAB"].includes(sp.asset ?? "") ? sp.asset! : "";
  const statusFilter = ["COMPLETED", "VETOED", "REVERSED"].includes(sp.status ?? "") ? (sp.status as "COMPLETED" | "VETOED" | "REVERSED") : null;
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const anyFilter = !!(teamFilter || seasonFilter || assetFilter || statusFilter);

  const where: Prisma.TradeWhereInput = {
    leagueId: league.id,
    status: statusFilter ? statusFilter : { in: ["COMPLETED", "VETOED", "REVERSED"] },
    ...(teamFilter ? { teams: { some: { teamId: teamFilter } } } : {}),
    ...(seasonFilter ? { season: seasonFilter } : {}),
    ...(assetFilter ? { assets: { some: { type: assetFilter } } } : {}),
  };
  const [listed, rows, allCompleted, history, importedCount] = await Promise.all([
    // every listed trade, light: the trio counts what the list shows
    db.trade.findMany({ where, select: { status: true, assets: { select: { type: true, faabAmount: true } } } }),
    db.trade.findMany({ where, include: tradeViewInclude, orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.trade.findMany({ where: { leagueId: league.id, status: "COMPLETED", ...(seasonFilter ? { season: seasonFilter } : {}) }, select: { id: true, teams: { select: { teamId: true } }, assets: { select: { type: true, fromTeamId: true, toTeamId: true, faabAmount: true } } } }),
    // the imported trades listed under the cards (this team and season)
    countHistoryTrades(league.id, { season: seasonFilter, teamId: teamFilter || null }),
    db.transaction.count({ where: { leagueId: league.id, type: "TRADE_HISTORY", ...(seasonFilter ? { season: seasonFilter } : {}) } }),
  ]);
  const total = listed.length;
  const [views, results] = await Promise.all([
    loadTradeViews(league.id, rows, { settings, season: ctx.season, viewerTeamId: myTeam?.id }),
    tradeResults(league.id, rows.filter((r) => r.status === "COMPLETED").map((r) => ({ id: r.id, season: r.season, week: r.week, assets: r.assets })), settings),
  ]);

  // the trio: what the list shows (I-087). Vetoed and reversed trades moved nothing for good, so the players, picks and
  // budget count the completed ones; the imported trades count as trades (their assets were never moved here).
  const showImported = !assetFilter && (!statusFilter || statusFilter === "COMPLETED");
  const imported = showImported ? history.imported : 0;
  const done = listed.filter((t) => t.status === "COMPLETED");
  const reversed = listed.filter((t) => t.status === "REVERSED").length;
  const vetoed = listed.filter((t) => t.status === "VETOED").length;
  const moved = { players: 0, picks: 0, budget: 0 };
  for (const t of done)
    for (const a of t.assets) {
      if (a.type === "PLAYER") moved.players++;
      else if (a.type === "PICK") moved.picks++;
      else if (a.type === "FAAB") moved.budget += a.faabAmount ?? 0;
    }
  const breakdown = [`${done.length} completed`, reversed ? `${reversed} reversed` : null, vetoed ? `${vetoed} vetoed` : null, imported ? `${imported} imported` : null].filter(Boolean).join(" · ");
  // the kicker: the seasons the list covers ("2026 Season", or "Seasons 2024–2026" across seasons)
  const historyKicker = seasonFilter ? `${seasonFilter} Season` : seasons.length > 1 ? `Seasons ${seasons[seasons.length - 1]}–${seasons[0]}` : `${seasons[0] ?? ctx.season} Season`;
  const tradesSub = reversed || vetoed ? `${done.length} completed` : imported ? `${imported} imported` : seasonFilter ? `in ${seasonFilter}` : "all seasons";

  // team-level trade stats (completed trades of the season filter, every team)
  const stats = new Map<string, { trades: number; partners: Map<string, number>; playersIn: number; playersOut: number; picksIn: number; picksOut: number; budgetNet: number }>();
  for (const t of teams) stats.set(t.id, { trades: 0, partners: new Map(), playersIn: 0, playersOut: 0, picksIn: 0, picksOut: 0, budgetNet: 0 });
  for (const tr of allCompleted) {
    for (const tt of tr.teams) {
      const s = stats.get(tt.teamId);
      if (!s) continue;
      s.trades++;
      for (const o of tr.teams) if (o.teamId !== tt.teamId) s.partners.set(o.teamId, (s.partners.get(o.teamId) ?? 0) + 1);
    }
    for (const a of tr.assets) {
      const to = stats.get(a.toTeamId);
      const from = stats.get(a.fromTeamId);
      if (a.type === "PLAYER") {
        if (to) to.playersIn++;
        if (from) from.playersOut++;
      } else if (a.type === "PICK") {
        if (to) to.picksIn++;
        if (from) from.picksOut++;
      } else if (a.type === "FAAB") {
        if (to) to.budgetNet += a.faabAmount ?? 0;
        if (from) from.budgetNet -= a.faabAmount ?? 0;
      }
    }
  }
  const statRows = teams.map((t) => ({ team: t, ...stats.get(t.id)! })).sort((a, b) => b.trades - a.trades || a.team.name.localeCompare(b.team.name));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: number) => {
    const q = new URLSearchParams();
    if (teamFilter) q.set("team", teamFilter);
    if (seasonFilter) q.set("season", String(seasonFilter));
    if (assetFilter) q.set("asset", assetFilter);
    if (statusFilter) q.set("status", statusFilter);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/trades/history?${s}` : "/trades/history";
  };

  return (
    <div>
      <PageHeader kicker={historyKicker} title="Trade History" shortTitle="History" nav={<TradesNav active="history" showBlock={settings.trades.showTradeBlock} className="mb-0" />} />

      <SummaryStrip
        className="mb-4"
        items={[
          { label: "Trades", value: total + imported, sub: tradesSub, title: breakdown },
          { label: "Players", value: moved.players, sub: "moved", title: "Players moved in the completed trades listed" },
          {
            label: "Picks",
            value: moved.picks,
            sub: moved.budget > 0 ? `+ $${moved.budget} budget` : "moved",
            title: `Draft picks moved in the completed trades listed${moved.budget > 0 ? `, plus $${moved.budget} of waiver budget` : ""}`,
          },
        ]}
      />

      <div className="grid gap-x-8 gap-y-8 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="min-w-0 space-y-3">
          <FilterBar
            base="/trades/history"
            fields={[
              { name: "team", label: "Team", empty: "", team: true, options: [{ value: "", label: "All Teams" }, ...teams.map((t) => ({ value: t.id, label: t.name }))] },
              { name: "season", label: "Season", empty: "", half: true, options: [{ value: "", label: "All Seasons" }, ...seasons.map((s) => ({ value: String(s), label: String(s) }))] },
              {
                name: "status",
                label: "Result",
                empty: "",
                half: true,
                options: [
                  { value: "", label: "All Results" },
                  { value: "COMPLETED", label: "Completed" },
                  { value: "VETOED", label: "Vetoed" },
                  { value: "REVERSED", label: "Reversed" },
                ],
              },
              {
                name: "asset",
                label: "Includes",
                empty: "",
                options: [
                  { value: "", label: "Any Assets" },
                  { value: "PLAYER", label: "Players" },
                  { value: "PICK", label: "Draft Picks" },
                  { value: "FAAB", label: "Waiver Budget" },
                ],
              },
            ]}
            values={{ team: teamFilter, season: seasonFilter ? String(seasonFilter) : "", status: statusFilter ?? "", asset: assetFilter }}
            hint="Narrow the list by team, season, result or what moved."
            clearHref="/trades/history"
          />
          {views.length ? (
            views.map((t) => {
              const perTeam: Record<string, React.ReactNode> = {};
              // results only make sense for trades that stood (vetoed / reversed trades never changed hands for long)
              if (t.status === "COMPLETED") {
                for (const tm of t.teams) {
                  const incoming = t.assets.filter((a) => a.toTeamId === tm.teamId && a.type !== "FAAB");
                  if (!incoming.length) continue;
                  perTeam[tm.teamId] = (
                    <div className="mb-3 rounded-tile bg-sunken px-3 py-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="eyebrow">Results So Far</span>
                        <span className="text-footnote text-muted">
                          <b className="t-figure text-figure-sm text-ink">{fmtPts(results.teamTotals.get(`${t.id}:${tm.teamId}`) ?? 0, 1)}</b> starter pts
                        </span>
                      </div>
                      <ul className="mt-1 space-y-1 text-footnote">
                        {incoming.map((a) => {
                          if (a.type === "PLAYER" && a.player) {
                            const r = results.players.get(`${t.id}:${a.player.id}`);
                            return (
                              <li key={a.id} className="flex items-baseline justify-between gap-2">
                                <span className="min-w-0 truncate text-ink" title={a.player.fullName}>
                                  {a.player.fullName}
                                </span>
                                <span className="shrink-0 text-muted">
                                  <b className="t-figure text-figure-sm text-ink">{fmtPts(r?.started ?? 0, 1)}</b> · {r?.startedWeeks ?? 0} start{r?.startedWeeks === 1 ? "" : "s"} ·{" "}
                                  <span className="t-figure text-figure-sm">{fmtPts(r?.total ?? 0, 1)}</span> total
                                  {r && r.currentTeamId !== tm.teamId && <> · {r.currentTeamId ? `now ${teams.find((x) => x.id === r.currentTeamId)?.abbrev ?? "elsewhere"}` : "released"}</>}
                                </span>
                              </li>
                            );
                          }
                          const pk = a.pick ? results.picks.get(a.pick.id) : undefined;
                          return (
                            <li key={a.id} className="flex items-baseline justify-between gap-2">
                              {/* one name for a pick everywhere (pickTitle); the card above says whose pick it was */}
                              <span className="min-w-0 truncate text-ink" title={a.label}>
                                {a.pick ? pickTitle(a.pick) : a.label}
                              </span>
                              <span className="shrink-0 text-muted">
                                {pk?.used && pk.player ? (
                                  <>
                                    {pk.slot ? `${pk.slot} → ` : "→ "}
                                    <Link href={`/players/${pk.player.id}`} className="font-semibold text-accent hover:underline">
                                      {pk.player.fullName}
                                    </Link>
                                  </>
                                ) : (
                                  "not used yet"
                                )}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                }
              }
              return <TradeCard key={t.id} trade={t} tz={tz} viewerTeamId={myTeam?.id} results={perTeam} />;
            })
          ) : total === 0 && importedCount > 0 && !anyFilter ? null : (
            <EmptyState title="No Trades Match">{total === 0 && !anyFilter ? "No trades completed here yet." : "Try different filters."}</EmptyState>
          )}
          {showImported && page === 1 && <ImportedTradeHistory leagueId={league.id} teamId={teamFilter || null} tz={tz} season={seasonFilter} />}
          {pages > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Pages">
              {page > 1 && (
                <ButtonLink href={qs(page - 1)} variant="secondary">
                  Newer
                </ButtonLink>
              )}
              <span className="numeral text-footnote text-muted">
                Page {page} of {pages}
              </span>
              {page < pages && (
                <ButtonLink href={qs(page + 1)} variant="secondary">
                  Older
                </ButtonLink>
              )}
            </nav>
          )}
        </div>

        {/* only imported trades so far: every team would read 0 here, so the list waits for trades made on this site */}
        {allCompleted.length > 0 || !importedCount ? (
          <aside className="min-w-0" aria-label="Trades by team">
            <SectionBar
              title="By Team"
              value={<BarTotal label={seasonFilter ? String(seasonFilter) : "All Seasons"} value={allCompleted.length} />}
              info={
                <p>
                  Each team&rsquo;s completed trades{seasonFilter ? ` in ${seasonFilter}` : ""}: the players and picks it took in and sent out, the waiver budget it gained or gave, and
                  the team it traded with most. Tap a team to see its trades.
                </p>
              }
              infoTitle="By Team"
            >
              <ShowMore as="ul" initial={5} moreLabel={statRows.length > 5 ? `Show All ${statRows.length} Teams` : undefined}>
                {statRows.map((r, i) => {
                  const top = [...r.partners.entries()].sort((a, b) => b[1] - a[1])[0];
                  const topTeam = top ? teams.find((t) => t.id === top[0]) : undefined;
                  const mine = r.team.id === myTeam?.id;
                  const parts = [
                    `+${r.playersIn} / −${r.playersOut} players`,
                    `+${r.picksIn} / −${r.picksOut} picks`,
                    r.budgetNet > 0 ? `+$${r.budgetNet} budget` : r.budgetNet < 0 ? `−$${-r.budgetNet} budget` : null,
                    topTeam ? `most with ${topTeam.abbrev}` : null,
                  ].filter(Boolean);
                  return (
                    <li key={r.team.id} className="border-b border-line last:border-b-0">
                      <Link
                        href={`/trades/history?team=${r.team.id}`}
                        title={teamLabel(r.team.name, r.team.manager)}
                        className="flex min-h-16 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
                      >
                        <span className="t-figure w-6 shrink-0 text-right text-rank text-ink">{i + 1}</span>
                        <TeamLogo team={r.team} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-baseline">
                            <TeamName team={r.team} manager={r.team.manager} className={cn("text-subhead text-ink", mine && "font-bold")} />
                            {mine && <YouTag />}
                          </span>
                          <span className="mt-0.5 block text-footnote text-muted">{parts.join(" · ")}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="t-figure block text-figure text-ink">{r.trades}</span>
                          <span className="block t-label text-muted">{r.trades === 1 ? "Trade" : "Trades"}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ShowMore>
            </SectionBar>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
