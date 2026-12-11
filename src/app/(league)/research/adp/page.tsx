// Research › ADP: where dynasty startup drafts take each player (Sleeper's dynasty PPR ADP, the median of the season's
// weekly captures, with its low–high range) next to where our talent-only value ranks him among the same players, so
// a big gap reads as a buy or a sell. Pills Position (QB–TE) · Players (+ Rookies); 50 rows, then Show 50 More.
import type { Metadata } from "next";
import { PlayerDataRow } from "@/components/players/player-row";
import { BarCount, MetaLine, NoMatchRow, ResearchBar, ResearchBody, ShowMoreLink } from "@/components/research/bits";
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
import { timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "ADP · Research" };

/** Half picks as drafted: "112.5", "4". */
function fmtAdp(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** The weekly low–high range, " (98–140)", only when the captures moved. */
function adpRange(r: AdpRow): string {
  return Math.round(r.lo) !== Math.round(r.hi) ? ` (${Math.round(r.lo)}–${Math.round(r.hi)})` : "";
}

/**
 * Line 3, "Age 23 · ADP 112.5 (98–140)". The range sits in its own box that wraps out of sight (the line is one 16px
 * line, overflow hidden) when the width can't hold it, leaving the short form "Age 23 · ADP 112.5".
 */
function AdpLine({ r }: { r: AdpRow }) {
  const main = [r.age != null ? `Age ${r.age}` : null, `ADP ${fmtAdp(r.adp)}`].filter(Boolean).join(" · ");
  const range = adpRange(r);
  return (
    <span className="flex h-4 min-w-0 flex-wrap overflow-hidden text-muted" title={main + range}>
      <span className="truncate">{main}</span>
      {range && <span className="whitespace-pre">{range}</span>}
    </span>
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
        <b className="text-ink">ADP</b> is the average pick in dynasty startup drafts (PPR) across Sleeper, the median of this season&apos;s weekly captures; the brackets show
        its low and high. <b className="text-ink">ADP RK</b> orders the board by it (ties share the better rank).
      </p>
      <p className="mt-2">
        <b className="text-ink">VAL RK</b> ranks the same players by our talent-only dynasty value in this league&apos;s scoring (the Rankings tab&apos;s Talent Only board). A VAL
        RK well ahead of the ADP RK means drafts are lower on him than the value is.
      </p>
      <p className="mt-2">Only QB, RB, WR and TE have a dynasty ADP. With a Players filter, each player keeps his ranks on the whole board.</p>
    </>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="ADP" />
      <MetaLine info={info} infoTitle="About ADP">
        {updated ? `Sleeper dynasty PPR · updated ${timeAgo(updated)} · ${fmtWeekdayTime(updated, tz)}` : `Sleeper dynasty PPR · ${ctx.season}`}
      </MetaLine>
      <ResearchBody sub="adp">
        {!res ? (
          <LoadFailed what="ADP" />
        ) : (
          <section>
            <ResearchBar title="Dynasty ADP" value={res.total > 0 ? <BarCount shown={res.rows.length} total={res.total} label="Players" /> : null} />
            {res.rows.length === 0 ? (
              res.board === 0 ? (
                <NoMatchRow title="No ADP Yet" sub="Draft positions arrive with the weekly projections sync." clearHref="/research/adp" />
              ) : (
                <NoMatchRow sub={noneSentence(`the ${res.board.toLocaleString("en-US")} players with an ADP`, f.avail, f.pos)} clearHref="/research/adp" />
              )
            ) : (
              <>
                <div className="md:max-w-[720px]">
                  {res.rows.map((r) => {
                    const row = byId.get(r.id);
                    return row ? (
                      <PlayerDataRow
                        key={r.id}
                        row={row}
                        lead="acquire"
                        bleed
                        line3={<AdpLine r={r} />}
                        cols={[
                          { label: "ADP RK", value: r.adpRank, title: `ADP ${fmtAdp(r.adp)}` },
                          {
                            label: "VAL RK",
                            value: r.valueRank ?? "–",
                            tone: r.valueRank == null ? "muted" : undefined,
                            title: r.valueRank == null ? "No dynasty value" : "Rank by talent-only dynasty value among these players",
                          },
                        ]}
                      />
                    ) : null;
                  })}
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
