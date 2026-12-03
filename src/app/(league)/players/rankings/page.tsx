// Player rankings — "Who are the best players, and who can I get?" Three views scored with this league's settings:
// Dynasty (the trade calculator's value engine), Rest of season (projected points left) and This week (projection +
// the opponent's rank against the position). Position chips and an availability switch; ranks never change with the
// availability filter. Phones: Roster-pattern rows with two numbers; md+: the full table.
import type { Metadata } from "next";
import Link from "next/link";
import { Chip, EmptyState, InfoButton, PageHeader, SegmentedLinks } from "@/components/ui/core";
import { OppLine, RosterStat } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { PlayerActionButton } from "@/components/players/player-actions";
import { OwnerTag, shortKickoff } from "@/components/players/tags";
import { Pagination } from "@/components/players/pagination";
import { PlayerCell, ResearchTabs } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { fmtKickoff } from "@/lib/players/format";
import { positionFilterOptions } from "@/lib/players/logic";
import { loadRankings, parseRankFilters, RANK_PER_PAGE, rankingsHref, type RankFilters, type RankRow } from "@/lib/players/rankings";
import type { Avail } from "@/lib/players/research";
import { fmtValue } from "@/lib/value/model";
import { cn, fmtMoney, fmtPts } from "@/lib/utils";

export const metadata: Metadata = { title: "Player Rankings" };

const VIEW_LABEL: Record<RankFilters["view"], string> = { dynasty: "Dynasty", ros: "Rest of season", week: "This week" };

export default async function RankingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseRankFilters(await searchParams, ctx.settings, !!ctx.myTeam);
  const res = await loadRankings(ctx, f);
  const tz = ctx.settings.general.timezone;
  const hasTeam = !!ctx.myTeam;
  const preset = ctx.settings.scoring.preset === "HALF_PPR" ? "Half-PPR" : ctx.settings.scoring.preset === "CUSTOM" ? "Custom" : ctx.settings.scoring.preset;
  const subtitle =
    f.view === "dynasty"
      ? "Trade-calculator value · 100 = top rostered player"
      : f.view === "ros"
        ? res.rosFrom <= res.rosTo
          ? `Projected points · weeks ${res.rosFrom}–${res.rosTo}`
          : "The fantasy season is over"
        : `Week ${ctx.week} projections · ${preset} scoring`;
  const avail: { key: Avail; label: string }[] = [
    { key: "all", label: "All" },
    { key: "fa", label: "Free agents" },
    { key: "rostered", label: "Rostered" },
    ...(hasTeam ? [{ key: "mine" as const, label: "My team" }] : []),
  ];

  return (
    <div>
      <ResearchTabs active="rankings" />
      <PageHeader
        kicker={`${ctx.season} · Week ${ctx.week}`}
        title={
          <span className="inline-flex items-center gap-1.5">
            Rankings
            <InfoButton title="How rankings work" size={18}>
              <p>
                <b>Dynasty</b> is the trade calculator&apos;s value: production above a replacement player at the position in your
                league&apos;s scoring, adjusted for age, contract, injury and superflex, on a scale where the most valuable rostered
                player is 100. It uses the neutral (balanced) outlook.
              </p>
              <p>
                <b>Rest of season</b> adds up each player&apos;s weekly projections for the weeks still to play through the fantasy
                championship (week {res.rosTo}), fantasy playoff weeks included, scored with this league&apos;s settings. G is the number of
                NFL games his team has left in that window.
              </p>
              <p>
                <b>This week</b> is the week {ctx.week} projection. OPRK is the opponent&apos;s rank against the position by fantasy
                points allowed through week {res.dvpThrough} (1 = toughest); green is an easy matchup, red a hard one.
              </p>
              <p>Ranks are over every player at the selected position, so a free agent keeps his true rank when you filter.</p>
            </InfoButton>
          </span>
        }
        subtitle={subtitle}
      />

      <div className="space-y-3">
        <SegmentedLinks options={(["dynasty", "ros", "week"] as const).map((v) => ({ key: v, label: VIEW_LABEL[v], href: rankingsHref(f, { view: v }) }))} active={f.view} full ariaLabel="Ranking" scroll={false} />
        <ScrollRow aria-label="Position" className="-mx-4 scroll-px-4 gap-2 px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
          {positionFilterOptions(ctx.settings).map((p) => (
            <Chip key={p} href={rankingsHref(f, { pos: p })} active={f.pos === p} scroll={false} className="min-w-[48px]">
              {p === "ALL" ? "All" : p}
            </Chip>
          ))}
        </ScrollRow>
        <SegmentedLinks options={avail.map((a) => ({ key: a.key, label: a.label, href: rankingsHref(f, { avail: a.key }) }))} active={f.avail} ariaLabel="Availability" scroll={false} />

        {res.rows.length === 0 ? (
          <EmptyState title={f.avail === "mine" ? "None of your players are ranked here" : "No players to rank"}>
            {f.view === "ros" && res.rosFrom > res.rosTo ? (
              "There are no regular-season weeks left to project."
            ) : (
              <>
                Try another position or availability.{" "}
                <Link href="/players/rankings" className="link">
                  Reset filters
                </Link>
              </>
            )}
          </EmptyState>
        ) : (
          <>
            <PhoneList rows={res.rows} f={f} tz={tz} hasTeam={hasTeam} />
            <div className="hidden md:block">
              <DesktopTable rows={res.rows} f={f} tz={tz} hasTeam={hasTeam} capOn={ctx.settings.salaryCap.enabled} />
            </div>
            <Pagination page={res.page} pages={res.pages} total={res.total} perPage={RANK_PER_PAGE} href={(p) => rankingsHref(f, { page: p })} />
          </>
        )}
      </div>
    </div>
  );
}

function whenLabel(r: RankRow, tz: string): React.ReactNode {
  const g = r.game;
  if (!g) return null;
  if (g.state === "post") return g.result ?? "Final";
  if (g.state === "in") return <span className="font-semibold text-live">{g.statusDetail ?? "Live"}</span>;
  return shortKickoff(fmtKickoff(g.startTime, tz));
}

function oppTone(r: RankRow): "easy" | "hard" | null {
  return r.oprk?.tone === "easy" ? "easy" : r.oprk?.tone === "tough" ? "hard" : null;
}

/** The two numbers a phone row shows for each view */
function phoneStats(r: RankRow, f: RankFilters): [string, React.ReactNode, string, React.ReactNode] {
  if (f.view === "dynasty") return ["Value", r.value === null ? "—" : fmtValue(r.value), "PPG", r.ppg === null ? "—" : fmtPts(r.ppg, 1)];
  if (f.view === "ros") return ["ROS", r.ros === null ? "—" : fmtPts(r.ros, 1), "G", r.rosGames ?? "—"];
  return r.pts !== null ? ["Pts", fmtPts(r.pts, 1), "Proj", fmtPts(r.proj, 1)] : ["Proj", fmtPts(r.proj, 1), "OPRK", r.oprk ? r.oprk.rank : "—"];
}

function PhoneList({ rows, f, tz, hasTeam }: { rows: RankRow[]; f: RankFilters; tz: string; hasTeam: boolean }) {
  return (
    <ul className="-mx-4 bg-panel px-4 sm:mx-0 sm:rounded-card sm:shadow-card md:hidden">
      {rows.map((r) => {
        const [l1, v1, l2, v2] = phoneStats(r, f);
        const mine = r.owner?.isMine;
        return (
          <li key={r.player.id} className={cn("flex min-h-[76px] items-center gap-2 border-b border-line/70 py-2.5 last:border-b-0", mine && "-mx-4 bg-brand-600/[0.04] px-4 shadow-[inset_3px_0_0_rgb(var(--c-accent))] dark:bg-brand-400/[0.07]")}>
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
              sub={
                f.view === "week" ? (
                  r.game ? (
                    <OppLine opp={r.game.label} when={whenLabel(r, tz)} difficulty={oppTone(r)} className="min-w-0" />
                  ) : (
                    <OppLine opp="BYE" />
                  )
                ) : (
                  <span className="truncate">
                    {r.pos}
                    {r.posRank}
                    {f.view === "dynasty" && r.player.age ? ` · Age ${r.player.age}` : ""}
                    {f.view === "ros" && r.rosGames ? ` · ${fmtPts((r.ros ?? 0) / r.rosGames, 1)}/g` : ""}
                    {r.contract ? ` · ${fmtMoney(r.contract.salary)} ${r.contract.years}y` : ""}
                  </span>
                )
              }
            />
            <div className="flex shrink-0 items-center gap-1">
              <RosterStat label={l1} value={v1} className="w-11" />
              <RosterStat label={l2} value={v2} className="w-10" tone={f.view === "week" && r.pts === null && r.oprk ? (r.oprk.tone === "easy" ? "good" : r.oprk.tone === "tough" ? "bad" : undefined) : undefined} />
            </div>
            {hasTeam && (
              <span className="flex w-10 shrink-0 justify-end">
                {r.action && <PlayerActionButton playerId={r.player.id} playerName={r.player.fullName} action={r.action} blockedReason={r.blockedReason} pendingClaim={r.pendingClaim} size="sm" compact />}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function DesktopTable({ rows, f, tz, hasTeam, capOn }: { rows: RankRow[]; f: RankFilters; tz: string; hasTeam: boolean; capOn: boolean }) {
  return (
    <div className="card scroll-thin overflow-x-auto">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <th className="num w-10">Rk</th>
            <th className="min-w-[230px]">Player</th>
            <th className="num" title="Rank at his position">Pos</th>
            <th>Owner</th>
            {f.view === "dynasty" && (
              <>
                <th className="num" title="Trade-calculator value (100 = most valuable rostered player)">Value</th>
                <th className="num" title="Points per game the value is built on (projection blended with this season)">PPG</th>
                <th className="num">Age</th>
              </>
            )}
            {f.view === "ros" && (
              <>
                <th className="num" title="Projected points for the rest of the regular season">ROS</th>
                <th className="num" title="NFL games left in the window">G</th>
                <th className="num" title="Projected points per game left">Per G</th>
              </>
            )}
            {f.view === "week" && (
              <>
                <th>Opp</th>
                <th className="num" title="Opponent's rank vs the position (1 = toughest)">OPRK</th>
                <th className="num">Proj</th>
                <th className="num" title="Points scored once his game kicks off">Pts</th>
              </>
            )}
            <th className="num">Bye</th>
            {capOn && <th className="num" title="Salary · contract years left">Contract</th>}
            {hasTeam && <th>Add</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player.id} className={cn(r.owner?.isMine && "row-mine")}>
              <td className="num font-semibold text-muted">{r.rank}</td>
              <td>
                <PlayerCell player={r.player} injury={r.injury} size={28} mine={r.owner?.isMine} />
              </td>
              <td className="num whitespace-nowrap text-muted">
                {r.pos}
                {r.posRank}
              </td>
              <td className="whitespace-nowrap">
                <OwnerTag owner={r.owner} />
              </td>
              {f.view === "dynasty" && (
                <>
                  <td className="num font-semibold">{r.value === null ? "—" : fmtValue(r.value)}</td>
                  <td className="num">{r.ppg === null ? "—" : fmtPts(r.ppg, 1)}</td>
                  <td className="num">{r.player.age ?? "—"}</td>
                </>
              )}
              {f.view === "ros" && (
                <>
                  <td className="num font-semibold">{r.ros === null ? "—" : fmtPts(r.ros, 1)}</td>
                  <td className="num">{r.rosGames ?? "—"}</td>
                  <td className="num">{r.rosGames ? fmtPts((r.ros ?? 0) / r.rosGames, 1) : "—"}</td>
                </>
              )}
              {f.view === "week" && (
                <>
                  <td className="whitespace-nowrap">{r.game ? <OppLine opp={r.game.label} when={whenLabel(r, tz)} difficulty={oppTone(r)} /> : <OppLine opp="BYE" />}</td>
                  <td
                    className={cn("num", r.oprk?.tone === "easy" && "text-win", r.oprk?.tone === "tough" && "text-loss")}
                    title={r.oprk ? `${r.oprk.rank} of ${r.oprk.of} · ${r.oprk.perGame.toFixed(1)} pts allowed per game` : undefined}
                  >
                    {r.oprk ? r.oprk.rank : "—"}
                  </td>
                  <td className="num font-semibold">{fmtPts(r.proj, 1)}</td>
                  <td className="num">{r.pts === null ? "—" : fmtPts(r.pts, 1)}</td>
                </>
              )}
              <td className="num">{r.bye ?? "—"}</td>
              {capOn && <td className="num whitespace-nowrap">{r.contract ? `${fmtMoney(r.contract.salary)} · ${r.contract.years}y` : "—"}</td>}
              {hasTeam && (
                <td>{r.action && <PlayerActionButton playerId={r.player.id} playerName={r.player.fullName} action={r.action} blockedReason={r.blockedReason} pendingClaim={r.pendingClaim} />}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
