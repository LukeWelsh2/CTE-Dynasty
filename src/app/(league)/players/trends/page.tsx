// Roster trends — "Who is everyone adding or dropping, and who is heating up?" Most added / most dropped come from
// Sleeper (every Sleeper league, last 24 hours, captured hourly — the capture time is stated); Hot / Cold compare a
// player's last three weeks with his season average in this league's scoring. Free agents get the app's add / claim
// button. Phones: Roster-pattern rows; md+: a table.
import type { Metadata } from "next";
import Link from "next/link";
import { Chip, Delta, EmptyState, InfoButton, PageHeader, SegmentedLinks } from "@/components/ui/core";
import { RosterStat } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { PlayerActionButton } from "@/components/players/player-actions";
import { OwnerTag } from "@/components/players/tags";
import { PlayerCell, ResearchTabs } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { fmtDateTime } from "@/lib/players/format";
import { positionFilterOptions } from "@/lib/players/logic";
import { HOT_COLD_MIN_GAMES, HOT_COLD_MIN_RECENT, HOT_COLD_WINDOW, type Avail } from "@/lib/players/research";
import { HOT_COLD_LIMIT, loadTrends, parseTrendFilters, trendsHref, type TrendFilters, type TrendRow } from "@/lib/players/trends";
import { cn, fmtPts, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Roster Trends" };

const VIEWS: { key: TrendFilters["view"]; label: string }[] = [
  { key: "added", label: "Most added" },
  { key: "dropped", label: "Most dropped" },
  { key: "hot", label: "Hot" },
  { key: "cold", label: "Cold" },
];

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

export default async function TrendsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseTrendFilters(await searchParams, ctx.settings, !!ctx.myTeam);
  const res = await loadTrends(ctx, f);
  const tz = ctx.settings.general.timezone;
  const hasTeam = !!ctx.myTeam;
  const sleeper = f.view === "added" || f.view === "dropped";
  const from = Math.max(1, res.throughWeek - HOT_COLD_WINDOW + 1);
  const subtitle = sleeper
    ? res.capturedAt
      ? `Sleeper · last ${res.lookbackHours}h · captured ${timeAgo(res.capturedAt)}`
      : "Sleeper · not captured yet"
    : res.throughWeek >= 1
      ? `League scoring · weeks ${from}–${res.throughWeek} vs season`
      : "League scoring · no games yet";
  const avail: { key: Avail; label: string }[] = [
    { key: "all", label: "All" },
    { key: "fa", label: "Free agents" },
    { key: "rostered", label: "Rostered" },
    ...(hasTeam ? [{ key: "mine" as const, label: "My team" }] : []),
  ];
  const countLabel = f.view === "added" ? "Adds" : "Drops";

  return (
    <div>
      <ResearchTabs active="trends" />
      <PageHeader
        kicker={`${ctx.season} · Week ${ctx.week}`}
        title={
          <span className="inline-flex items-center gap-1.5">
            Roster trends
            <InfoButton title="Where trends come from" size={18}>
              <p>
                <b>Most added / Most dropped</b> are Sleeper&apos;s public trending lists: how many times each player was added or dropped across
                every Sleeper league in the last {res.lookbackHours} hours (the top 50 each way). They are not moves in this league. The app
                captures them every hour
                {res.capturedAt ? `; this list was captured ${fmtDateTime(res.capturedAt, tz)}` : ""}.
              </p>
              <p>
                <b>Hot / Cold</b> use this league&apos;s scoring: the average of a player&apos;s games in the last {HOT_COLD_WINDOW} completed weeks
                (weeks {from}–{Math.max(from, res.throughWeek)}) against his average for every game this season. A player needs at least{" "}
                {HOT_COLD_MIN_GAMES} games played and {HOT_COLD_MIN_RECENT} in that window. A game counts only when he took the field (a snap, a stat or
                fantasy points); weeks he was inactive or on IR are left out of both averages. The top {HOT_COLD_LIMIT} risers or fallers are shown.
              </p>
              <p>Ownership and the add / claim buttons are for this league.</p>
            </InfoButton>
          </span>
        }
        subtitle={subtitle}
      />

      <div className="space-y-3">
        <SegmentedLinks options={VIEWS.map((v) => ({ key: v.key, label: v.label, href: trendsHref(f, { view: v.key }) }))} active={f.view} full ariaLabel="Trend" scroll={false} />
        <ScrollRow aria-label="Position" className="-mx-4 scroll-px-4 gap-2 px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
          {positionFilterOptions(ctx.settings).map((p) => (
            <Chip key={p} href={trendsHref(f, { pos: p })} active={f.pos === p} scroll={false} className="min-w-[48px]">
              {p === "ALL" ? "All" : p}
            </Chip>
          ))}
        </ScrollRow>
        <SegmentedLinks options={avail.map((a) => ({ key: a.key, label: a.label, href: trendsHref(f, { avail: a.key }) }))} active={f.avail} ariaLabel="Availability" scroll={false} />

        {sleeper && !res.capturedAt ? (
          <EmptyState title="Trends haven't been captured yet">Sleeper&apos;s lists are captured every hour, and a first capture has just started; refresh in a minute.</EmptyState>
        ) : res.rows.length === 0 ? (
          <EmptyState title="No players match">
            {sleeper ? `None of Sleeper's ${res.listSize} most ${f.view} players match these filters.` : res.throughWeek < HOT_COLD_MIN_GAMES ? `Hot and cold need at least ${HOT_COLD_MIN_GAMES} games played.` : "Nobody matching these filters qualifies."}{" "}
            <Link href={trendsHref(f, { pos: "ALL", avail: "all" })} className="link">
              Reset filters
            </Link>
          </EmptyState>
        ) : (
          <>
            <ul className="-mx-4 bg-panel px-4 sm:mx-0 sm:rounded-card sm:shadow-card md:hidden">
              {res.rows.map((r) => (
                <li
                  key={r.player.id}
                  className={cn("flex min-h-[76px] items-center gap-2 border-b border-line/70 py-2.5 last:border-b-0", r.owner?.isMine && "-mx-4 bg-brand-600/[0.04] px-4 shadow-[inset_3px_0_0_rgb(var(--c-accent))] dark:bg-brand-400/[0.07]")}
                >
                  <span className="numeral w-6 shrink-0 text-center text-footnote font-semibold text-muted">{r.rank}</span>
                  <PlayerCell
                    player={r.player}
                    injury={r.injury}
                    badge
                    size={44}
                    short
                    className="flex-1"
                    extra={
                      <span className="min-w-0 truncate">
                        <OwnerTag owner={r.owner} className="align-middle" compact />
                      </span>
                    }
                    sub={r.hc ? <span className="truncate">{`Season ${fmtPts(r.hc.seasonAvg, 1)} · ${r.hc.games} games`}</span> : undefined}
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    {r.hc ? (
                      <>
                        <RosterStat label="Recent" value={fmtPts(r.hc.recentAvg, 1)} className="w-12" />
                        <RosterStat label="Diff" value={<Delta value={r.hc.delta} decimals={1} />} className="w-12" />
                      </>
                    ) : (
                      <RosterStat label={countLabel} value={compact(r.count ?? 0)} className="w-14" />
                    )}
                  </div>
                  {hasTeam && (
                    <span className="flex w-10 shrink-0 justify-end">
                      {r.action && <PlayerActionButton playerId={r.player.id} playerName={r.player.fullName} action={r.action} blockedReason={r.blockedReason} pendingClaim={r.pendingClaim} size="sm" compact />}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="card scroll-thin hidden overflow-x-auto md:block">
              <table className="tbl text-footnote">
                <thead>
                  <tr>
                    <th className="num w-10">#</th>
                    <th className="min-w-[230px]">Player</th>
                    <th>Owner</th>
                    {sleeper ? (
                      <th className="num" title={`Sleeper-wide, last ${res.lookbackHours} hours`}>
                        {countLabel} ({res.lookbackHours}h)
                      </th>
                    ) : (
                      <>
                        <th className="num" title={`Average of his games in weeks ${from}–${res.throughWeek}`}>
                          Last {HOT_COLD_WINDOW} wks
                        </th>
                        <th className="num" title="Average of every game this season">
                          Season avg
                        </th>
                        <th className="num">Diff</th>
                        <th className="num" title="Games played this season (in the recent window)">
                          G
                        </th>
                      </>
                    )}
                    {hasTeam && <th>Add</th>}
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
      </div>
    </div>
  );
}

function DesktopRow({ r, sleeper, hasTeam }: { r: TrendRow; sleeper: boolean; hasTeam: boolean }) {
  return (
    <tr className={cn(r.owner?.isMine && "row-mine")}>
      <td className="num font-semibold text-muted">{r.rank}</td>
      <td>
        <PlayerCell player={r.player} injury={r.injury} size={28} mine={r.owner?.isMine} />
      </td>
      <td className="whitespace-nowrap">
        <OwnerTag owner={r.owner} />
      </td>
      {sleeper ? (
        <td className="num font-semibold">{(r.count ?? 0).toLocaleString()}</td>
      ) : r.hc ? (
        <>
          <td className="num font-semibold">{fmtPts(r.hc.recentAvg, 1)}</td>
          <td className="num">{fmtPts(r.hc.seasonAvg, 1)}</td>
          <td className="num">
            <Delta value={r.hc.delta} decimals={1} />
          </td>
          <td className="num">
            {r.hc.games} <span className="text-muted">({r.hc.recentGames})</span>
          </td>
        </>
      ) : (
        <td colSpan={4} />
      )}
      {hasTeam && <td>{r.action && <PlayerActionButton playerId={r.player.id} playerName={r.player.fullName} action={r.action} blockedReason={r.blockedReason} pendingClaim={r.pendingClaim} />}</td>}
    </tr>
  );
}
