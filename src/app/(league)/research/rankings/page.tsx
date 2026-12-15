// Research › Rankings: four boards scored with this league's settings: Dynasty (the trade calculator's value), Talent
// Only (the same value without the contract), Rest of Season (projected points left) and This Week (projection with
// the opponent's rank). Pills Ranking · Position · Players; ranks count the whole board (ties share) and a Players
// filter keeps each player's board rank. Phones: player rows (rank lead, owner word, two numbers); md+: the table, its
// short columns grouped after the player (the spare width at the row's end: I-169), Add / Claim in the Owner column
// (I-168) and the whole player cell a link (I-164).
import type { Metadata } from "next";
import { PlayerDataRow } from "@/components/players/player-row";
import { OwnerActionCell } from "@/components/players/players-table";
import { PlayerCell } from "@/components/players/research-bits";
import { shortKickoff } from "@/components/players/tags";
import { MetaLine, NoMatchRow, ResearchBar, ResearchBody, ListCount, ShowMoreLink } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { LoadFailed } from "@/components/research/load-failed";
import { choicePill, positionPill, whoPill } from "@/components/research/pill-defs";
import { OppLine } from "@/components/ui/fantasy";
import { getLeagueContext } from "@/lib/league";
import { fmtKickoff, fmtWeekdayTime } from "@/lib/players/format";
import type { PlayerRowData } from "@/lib/players/logic";
import { lastJobFinished } from "@/lib/players/news";
import { RANK_PER_PAGE, loadRankings, parseRankFilters, rankingsHref, type RankFilters, type RankRow } from "@/lib/players/rankings";
import { availabilityOptions, noneSentence } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { fmtValue } from "@/lib/value/model";
import { cn, fmtMoney, fmtPts, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Rankings · Research" };

export default async function ResearchRankingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseRankFilters(await searchParams, ctx.settings, !!ctx.myTeam);
  const tz = ctx.settings.general.timezone;
  const hasTeam = !!ctx.myTeam;
  const preset = ctx.settings.scoring.preset === "HALF_PPR" ? "Half-PPR" : ctx.settings.scoring.preset === "CUSTOM" ? "Custom" : ctx.settings.scoring.preset;
  const boardName: Record<RankFilters["view"], string> = { dynasty: "Dynasty Value", talent: "Talent Only", ros: "Rest of Season", week: `Week ${ctx.week} Projection` };

  const pills = [
    choicePill("board", "Ranking", f.view, [
      { value: "dynasty", label: "Dynasty", sub: "The trade calculator's value: talent, age and contract", href: rankingsHref(f, { view: "dynasty" }) },
      { value: "talent", label: "Talent Only", sub: "Dynasty value without the contract", href: rankingsHref(f, { view: "talent" }) },
      { value: "ros", label: "Rest of Season", sub: "Projected points through the fantasy final", href: rankingsHref(f, { view: "ros" }) },
      { value: "week", label: `Week ${ctx.week}`, sub: "This week's projection", href: rankingsHref(f, { view: "week" }) },
    ]),
    positionPill(ctx.settings, f.pos, (p) => rankingsHref(f, { pos: p })),
    whoPill(availabilityOptions({ hasTeam, team: ctx.myTeam && { id: ctx.myTeam.id, name: ctx.myTeam.name }, rookies: true }), f.avail, (v) => rankingsHref(f, { avail: v as RankFilters["avail"] })),
  ];

  let res: Awaited<ReturnType<typeof loadRankings>> | null = null;
  let rows: PlayerRowData[] = [];
  try {
    res = await loadRankings(ctx, f);
    rows = await playerRowsFor(ctx, res.rows.map((r) => r.player.id), await loadRowDeps(ctx));
  } catch (e) {
    console.error("[research/rankings]", e);
  }
  const updated = await lastJobFinished("sync-projections").catch(() => null);

  const info = (
    <>
      <p>
        <b className="text-ink">Dynasty</b> is the trade calculator&apos;s value (100 = the league&apos;s most valuable rostered player): production above a replacement player in your
        league&apos;s scoring, adjusted for age, contract, injury and superflex, so a big salary lowers it. <b className="text-ink">Talent Only</b> is the same value without the
        contract, so free agents and rostered players compare fairly.
      </p>
      <p className="mt-2">
        <b className="text-ink">Rest of Season</b> adds up each player&apos;s weekly projections through the fantasy final{res ? ` (Weeks ${res.rosFrom}–${res.rosTo})` : ""};{" "}
        <b className="text-ink">Week {ctx.week}</b> is this week&apos;s projection ({preset} scoring) with <b className="text-ink">OPRK</b>, the opponent&apos;s rank against the position
        {res ? ` through Week ${res.dvpThrough}` : ""} (1 = toughest).
      </p>
      <p className="mt-2">Ranks count every player on the board at the position; ties share the better rank. With a Players filter, each player keeps his rank on the whole board.</p>
    </>
  );

  const byId = new Map(rows.map((r) => [r.id, r]));
  return (
    <>
      <FilterPills pills={pills} subTab="Rankings" />
      <MetaLine info={info} infoTitle="Rankings">
        {updated ? `Updated ${timeAgo(updated, tz)} · ${fmtWeekdayTime(updated, tz)}` : `${ctx.season} · Week ${ctx.week}`}
      </MetaLine>
      <ResearchBody sub="rankings">
        {!res ? (
          <LoadFailed what="Rankings" />
        ) : (
          <section>
            <ResearchBar title={boardName[f.view]} value={res.total > 0 ? <ListCount shown={res.rows.length} total={res.total} label="Players" /> : null} />
            {res.rows.length === 0 ? (
              f.view === "ros" && res.rosFrom > res.rosTo ? (
                <NoMatchRow title="Season Over" sub="There are no fantasy weeks left to project." clearHref={rankingsHref(f, { view: "dynasty" })} />
              ) : (
                <NoMatchRow sub={noneSentence(`the ${res.ranked.toLocaleString("en-US")} players on this board`, f.avail, f.pos)} clearHref="/research/rankings" />
              )
            ) : (
              <>
                <div className="md:hidden">
                  {res.rows.map((r) => {
                    const row = byId.get(r.player.id);
                    return row ? <PlayerDataRow key={r.player.id} row={row} lead="rank" rank={r.rank} cols={boardCols(r, f)} bleed compactGame="narrow" /> : null;
                  })}
                </div>
                <div className="mt-2 hidden md:block">
                  <DesktopTable rows={res.rows} f={f} tz={tz} hasTeam={hasTeam} capOn={ctx.settings.salaryCap.enabled} />
                </div>
                {res.rows.length < res.total && <ShowMoreLink href={rankingsHref(f, { page: res.page + 1 })} count={Math.min(RANK_PER_PAGE, res.total - res.rows.length)} />}
              </>
            )}
          </section>
        )}
      </ResearchBody>
    </>
  );
}

/** A phone row's two numbers per board: VALUE · AGE, ROS · PTS/G, PROJ · OPRK. */
function boardCols(r: RankRow, f: RankFilters) {
  if (f.view === "dynasty" || f.view === "talent")
    return [
      { label: "Value", value: r.value === null ? "–" : fmtValue(r.value), title: f.view === "talent" ? "Dynasty value without the contract" : "Trade-calculator value" },
      { label: "Age", value: r.pos === "DEF" || r.player.age == null ? "–" : r.player.age, tone: r.player.age == null ? ("muted" as const) : undefined },
    ];
  if (f.view === "ros")
    return [
      { label: "Ros", value: r.ros === null ? "–" : fmtPts(r.ros, 1), title: "Projected points for the rest of the season" },
      { label: "Pts/G", value: r.rosGames ? fmtPts((r.ros ?? 0) / r.rosGames, 1) : "–", title: "Projected points per game left" },
    ];
  return [
    { label: "Proj", value: fmtPts(r.proj, 1), title: "This week's projection" },
    {
      label: "Oprk",
      value: r.oprk ? r.oprk.rank : "–",
      tone: !r.oprk ? ("muted" as const) : r.oprk.tone === "easy" ? ("good" as const) : r.oprk.tone === "tough" ? ("bad" as const) : undefined,
      title: r.oprk ? `Opponent rank against his position: ${r.oprk.rank} of ${r.oprk.of} (1 = toughest)` : "No game this week",
    },
  ];
}

function whenLabel(r: RankRow, tz: string): React.ReactNode {
  const g = r.game;
  if (!g) return null;
  if (g.state === "post") return g.result ?? "Final";
  if (g.state === "in") return <span className="font-bold text-live">{g.statusDetail ?? "Live"}</span>;
  return shortKickoff(fmtKickoff(g.startTime, tz));
}

function oppTone(r: RankRow): "easy" | "hard" | null {
  return r.oprk?.tone === "easy" ? "easy" : r.oprk?.tone === "tough" ? "hard" : null;
}

function DesktopTable({ rows, f, tz, hasTeam, capOn }: { rows: RankRow[]; f: RankFilters; tz: string; hasTeam: boolean; capOn: boolean }) {
  const value = f.view === "dynasty" || f.view === "talent";
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <th className="num w-10">Rk</th>
            <th className="min-w-[230px]">Player</th>
            <th className="num" title="Rank at his position">Pos</th>
            <th>Owner</th>
            {value && (
              <>
                <th className="num" title={f.view === "talent" ? "Dynasty value without the contract" : "Trade-calculator value (100 = most valuable rostered player)"}>
                  Value
                </th>
                <th className="num" title="Points per game the value is built on (projection blended with this season)">
                  PPG
                </th>
                <th className="num">Age</th>
              </>
            )}
            {f.view === "ros" && (
              <>
                <th className="num" title="Projected points for the rest of the season">
                  ROS
                </th>
                <th className="num" title="NFL games left in the window">
                  G
                </th>
                <th className="num" title="Projected points per game left">
                  Pts/G
                </th>
              </>
            )}
            {f.view === "week" && (
              <>
                <th>Opp</th>
                <th className="num" title="Opponent's rank vs the position (1 = toughest)">
                  OPRK
                </th>
                <th className="num">Proj</th>
                <th className="num" title="Points scored once his game kicks off">
                  Pts
                </th>
              </>
            )}
            <th className="num">Bye</th>
            {capOn && (
              <th className="num" title="Salary · contract years left">
                Contract
              </th>
            )}
            {/* the spare width (I-169): the columns stay together after the player */}
            <th aria-hidden className="w-full" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player.id} className={cn(r.owner?.isMine && "row-mine")}>
              <td className="num font-bold text-muted">{r.rank}</td>
              <td className="relative">
                <PlayerCell player={r.player} injury={r.injury} size={28} mine={r.owner?.isMine} />
              </td>
              <td className="num whitespace-nowrap text-muted">
                {r.pos}
                {r.posRank}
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
              {value && (
                <>
                  <td className="num font-bold">{r.value === null ? "–" : fmtValue(r.value)}</td>
                  <td className="num">{r.ppg === null ? "–" : fmtPts(r.ppg, 1)}</td>
                  <td className="num">{r.pos === "DEF" ? "–" : (r.player.age ?? "–")}</td>
                </>
              )}
              {f.view === "ros" && (
                <>
                  <td className="num font-bold">{r.ros === null ? "–" : fmtPts(r.ros, 1)}</td>
                  <td className="num">{r.rosGames ?? "–"}</td>
                  <td className="num">{r.rosGames ? fmtPts((r.ros ?? 0) / r.rosGames, 1) : "–"}</td>
                </>
              )}
              {f.view === "week" && (
                <>
                  <td className="whitespace-nowrap">{r.game ? <OppLine opp={r.game.label} when={whenLabel(r, tz)} difficulty={oppTone(r)} /> : <OppLine opp="BYE" />}</td>
                  <td
                    className={cn("num", r.oprk?.tone === "easy" && "text-win", r.oprk?.tone === "tough" && "text-loss")}
                    title={r.oprk ? `${r.oprk.rank} of ${r.oprk.of} · ${r.oprk.perGame.toFixed(1)} pts allowed per game` : undefined}
                  >
                    {r.oprk ? r.oprk.rank : "–"}
                  </td>
                  <td className="num font-bold">{fmtPts(r.proj, 1)}</td>
                  <td className="num">{r.pts === null ? "–" : fmtPts(r.pts, 1)}</td>
                </>
              )}
              <td className="num">{r.bye ?? "–"}</td>
              {capOn && <td className="num whitespace-nowrap">{r.contract ? `${fmtMoney(r.contract.salary)} · ${r.contract.years}y` : "–"}</td>}
              <td aria-hidden />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
