// Research › ADP: where dynasty startup drafts take each player (the median of the season's weekly dynasty PPR ADP
// captures, with its low–high range) next to where our talent-only value ranks him among the same players, so a big
// gap reads as a buy or a sell. Pills Position (QB–TE) · Players (+ Rookies); 50 rows, then Show 50 More.
// The Rankings layout (I-093): phones lead with the ADP rank, the owner word on line 2, "Age 24 · Range 2–22" on line
// 3, then ADP and VAL RK with the gap under it (▲ value ranks him higher than drafts do, ▼ lower); md+ the table
// RK · Player · Owner · ADP · Range · Val Rk · Gap · Age. The meta line says what and when; the provider is in the ⓘ.
import type { Metadata } from "next";
import { PlayerDataRow } from "@/components/players/player-row";
import { OwnerWordCell } from "@/components/players/players-table";
import { PlayerCell } from "@/components/players/research-bits";
import { ListCount, MetaLine, NoMatchRow, ResearchBar, ResearchBody, ShowMoreLink } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { LoadFailed } from "@/components/research/load-failed";
import { positionPill, whoPill } from "@/components/research/pill-defs";
import { getLeagueContext } from "@/lib/league";
import { fmtWeekdayTime } from "@/lib/players/format";
import type { PlayerRowData } from "@/lib/players/logic";
import { lastJobFinished } from "@/lib/players/news";
import { RANK_PER_PAGE, adpHref, loadAdpBoard, parseAdpFilters, type AdpFilters, type AdpRow } from "@/lib/players/rankings";
import { ADP_POSITIONS, availabilityOptions, noneSentence } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { cn, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "ADP · Research" };

/** Half picks as drafted: "112.5", "4". */
function fmtAdp(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** The weekly low–high range, "98–140", only when the captures moved. */
function adpRange(r: AdpRow): string | null {
  return Math.round(r.lo) !== Math.round(r.hi) ? `${Math.round(r.lo)}–${Math.round(r.hi)}` : null;
}

/** ADP RK − VAL RK: above 0 the value ranks him higher than drafts do (a buy), below 0 lower (a sell). */
function gapOf(r: AdpRow): number | null {
  return r.valueRank == null ? null : r.adpRank - r.valueRank;
}

function gapTitle(gap: number): string {
  if (gap === 0) return "Value and drafts rank him the same";
  const n = Math.abs(gap);
  return `Our value ranks him ${n} ${n === 1 ? "spot" : "spots"} ${gap > 0 ? "higher" : "lower"} than drafts do`;
}

/** "▲19" (win tint) / "▼7" (loss tint) / "0". */
function GapMark({ gap, className }: { gap: number; className?: string }) {
  return (
    <span title={gapTitle(gap)} className={cn("t-figure whitespace-nowrap", gap > 0 ? "text-win" : gap < 0 ? "text-loss" : "text-muted", className)}>
      {gap > 0 ? "▲" : gap < 0 ? "▼" : ""}
      {Math.abs(gap)}
    </span>
  );
}

/** Line 3, "Age 23 · Range 98–140" (false when there is neither, so the row keeps two lines). */
function adpLine(r: AdpRow) {
  const range = adpRange(r);
  const text = [r.age != null ? `Age ${r.age}` : null, range ? `Range ${range}` : null].filter(Boolean).join(" · ");
  return text ? (
    <span className="block min-w-0 truncate text-footnote text-muted" title={`ADP ${fmtAdp(r.adp)}${range ? `, low–high ${range}` : ""}`}>
      {text}
    </span>
  ) : (
    false
  );
}

export default async function ResearchAdpPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseAdpFilters(await searchParams, ctx.settings, !!ctx.myTeam);
  const tz = ctx.settings.general.timezone;
  const hasTeam = !!ctx.myTeam;

  const pills = [
    positionPill(ctx.settings, f.pos, (p) => adpHref(f, { pos: p as AdpFilters["pos"] }), ADP_POSITIONS),
    whoPill(availabilityOptions({ hasTeam, team: ctx.myTeam && { id: ctx.myTeam.id, name: ctx.myTeam.name }, rookies: true }), f.avail, (v) => adpHref(f, { avail: v as AdpFilters["avail"] })),
  ];

  let res: Awaited<ReturnType<typeof loadAdpBoard>> | null = null;
  let rows: PlayerRowData[] = [];
  try {
    const deps = await loadRowDeps(ctx);
    res = await loadAdpBoard(ctx, f, deps.fc);
    rows = await playerRowsFor(
      ctx,
      res.rows.map((r) => r.id),
      deps,
    );
  } catch (e) {
    console.error("[research/adp]", e);
  }
  const updated = await lastJobFinished("sync-projections").catch(() => null);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const info = (
    <>
      <p>
        <b className="text-ink">ADP</b> is the average pick in dynasty startup drafts (PPR) across Sleeper, the median of this season&apos;s weekly captures;{" "}
        <b className="text-ink">Range</b> is its low and high. The rank on the left orders the board by it (ties share the better rank).
        {updated ? ` Last updated ${fmtWeekdayTime(updated, tz)}.` : ""}
      </p>
      <p className="mt-2">
        <b className="text-ink">VAL RK</b> ranks the same players by our talent-only dynasty value in this league&apos;s scoring (the Rankings tab&apos;s Talent Only board).{" "}
        <b className="text-ink">Gap</b> is the difference: <span className="text-win">▲</span> when the value ranks him higher than drafts do (drafts are lower on him), and{" "}
        <span className="text-loss">▼</span> when it ranks him lower.
      </p>
      <p className="mt-2">Only QB, RB, WR and TE have a dynasty ADP. With a Players filter, each player keeps his ranks on the whole board.</p>
    </>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="ADP" />
      <MetaLine info={info} infoTitle="ADP">
        {updated ? `Dynasty PPR drafts · updated ${timeAgo(updated, tz)}` : `Dynasty PPR drafts · ${ctx.season}`}
      </MetaLine>
      <ResearchBody sub="adp">
        {!res ? (
          <LoadFailed what="ADP" />
        ) : (
          <section>
            <ResearchBar title="Dynasty ADP" value={res.total > 0 ? <ListCount shown={res.rows.length} total={res.total} label="Players" /> : null} />
            {res.rows.length === 0 ? (
              res.board === 0 ? (
                <NoMatchRow title="No ADP Yet" sub="Draft positions arrive with the weekly projections sync." clearHref="/research/adp" />
              ) : (
                <NoMatchRow sub={noneSentence(`the ${res.board.toLocaleString("en-US")} players with an ADP`, f.avail, f.pos)} clearHref="/research/adp" />
              )
            ) : (
              <>
                <div className="md:hidden">
                  {res.rows.map((r) => {
                    const row = byId.get(r.id);
                    if (!row) return null;
                    const gap = gapOf(r);
                    return (
                      <PlayerDataRow
                        key={r.id}
                        row={row}
                        lead="rank"
                        rank={r.adpRank}
                        bleed
                        line3={adpLine(r)}
                        cols={[
                          { label: "ADP", value: fmtAdp(r.adp), title: `Average draft pick ${fmtAdp(r.adp)} (rank ${r.adpRank})` },
                          {
                            label: "Val Rk",
                            value:
                              r.valueRank == null ? (
                                "–"
                              ) : (
                                <span className="relative">
                                  {r.valueRank}
                                  {/* under the number, out of the flow so the two columns' labels stay level */}
                                  {gap != null && gap !== 0 && <GapMark gap={gap} className="absolute right-0 top-full -mt-0.5 text-figure-sm" />}
                                </span>
                              ),
                            tone: r.valueRank == null ? "muted" : undefined,
                            title: r.valueRank == null ? "No dynasty value" : `Rank by talent-only dynasty value among these players. ${gapTitle(gap ?? 0)}.`,
                          },
                        ]}
                      />
                    );
                  })}
                </div>
                <div className="mt-2 hidden overflow-x-auto md:block">
                  <AdpTable rows={res.rows} byId={byId} hasTeam={hasTeam} />
                </div>
                {res.rows.length < res.total && <ShowMoreLink href={adpHref(f, { page: res.page + 1 })} count={Math.min(RANK_PER_PAGE, res.total - res.rows.length)} />}
              </>
            )}
          </section>
        )}
      </ResearchBody>
    </>
  );
}

function AdpTable({ rows, byId, hasTeam }: { rows: AdpRow[]; byId: Map<string, PlayerRowData>; hasTeam: boolean }) {
  return (
    <table className="tbl text-footnote">
      <thead>
        <tr>
          <th className="num w-10" title="Rank by ADP">
            Rk
          </th>
          <th className="min-w-[230px]">Player</th>
          <th>Owner</th>
          <th className="num" title="Average draft pick">
            ADP
          </th>
          <th className="num" title="Low–high of the weekly captures">
            Range
          </th>
          <th className="num" title="Rank by talent-only dynasty value among these players">
            Val Rk
          </th>
          <th className="num" title="ADP rank minus value rank: ▲ the value ranks him higher than drafts do">
            Gap
          </th>
          <th className="num">Age</th>
          {/* the spare width: the columns stay together after the player (I-169) */}
          <th aria-hidden className="w-full" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const row = byId.get(r.id);
          if (!row) return null;
          const gap = gapOf(r);
          return (
            <tr key={r.id} className={cn(row.owner.you && "row-mine")}>
              <td className="num font-bold text-muted">{r.adpRank}</td>
              <td className="relative">
                <PlayerCell player={{ id: row.id, fullName: row.name, position: row.position, team: row.nflTeam }} injury={row.injury} size={28} mine={row.owner.you} />
              </td>
              <td className="whitespace-nowrap">
                <OwnerWordCell
                  word={row.owner}
                  action={hasTeam ? row.action : null}
                  playerId={row.id}
                  playerName={row.name}
                  blockedReason={row.blockedReason}
                  pendingClaim={row.pendingClaim}
                />
              </td>
              <td className="num font-bold">{fmtAdp(r.adp)}</td>
              <td className="num whitespace-nowrap">{adpRange(r) ?? "–"}</td>
              <td className="num">{r.valueRank ?? "–"}</td>
              <td className="num">{gap == null ? "–" : <GapMark gap={gap} />}</td>
              <td className="num">{r.age ?? "–"}</td>
              <td aria-hidden />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
