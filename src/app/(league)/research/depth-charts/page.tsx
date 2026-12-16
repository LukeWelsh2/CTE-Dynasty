// Research › Depth Charts: "Who starts for each NFL team, and who is behind him?" One position at a time (QB RB WR TE
// K, a switch): a row per NFL team with its bye, then Starter · Backup · 3rd (RB 4th; receivers WR1–WR6 merged across
// the left / right / slot spots; K Starter · Backup) and the deeper names. Every name carries his injury letter and
// whose he is in this league (YOU, a team code, FA, Waivers, Locked). Phones: a list with Starter · Backup and the rest
// behind the team's row expander (I-167); md+: the table. The meta line says when and how many are yours / free, in the
// warn tint once the feed is over a week old; the provider is in the ⓘ (I-163).
import type { Metadata } from "next";
import { DepthList, DepthTable } from "@/components/research/depth-table";
import { ListCount, MetaLine, NoMatchRow, ResearchBar, ResearchBody } from "@/components/research/bits";
import { LoadFailed } from "@/components/research/load-failed";
import { SegmentedLinks, YouTag } from "@/components/ui/core";
import { getLeagueContext } from "@/lib/league";
import { loadDepthCharts } from "@/lib/players/depth-charts";
import { fmtDateTime } from "@/lib/players/format";
import type { OwnerWord } from "@/lib/players/logic";
import { DEPTH_POSITIONS, parseDepthPosition, type DepthPosition } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Depth Charts · Research" };

const BAR: Record<DepthPosition, string> = { QB: "Quarterbacks", RB: "Running Backs", WR: "Wide Receivers", TE: "Tight Ends", K: "Kickers" };

/** A feed older than this reads in the warn tint. */
const STALE_MS = 7 * 24 * 60 * 60 * 1000;

export default async function ResearchDepthChartsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const raw = (await searchParams).pos;
  const pos = parseDepthPosition(Array.isArray(raw) ? raw[0] : raw);
  const tz = ctx.settings.general.timezone;
  let data: Awaited<ReturnType<typeof loadDepthCharts>> | null = null;
  const words: Record<string, OwnerWord> = {};
  try {
    data = await loadDepthCharts(ctx, pos);
    const ids = data.teams.flatMap((t) => [...t.columns.flat(), ...t.rest].map((n) => n.id));
    for (const r of await playerRowsFor(ctx, ids, await loadRowDeps(ctx))) words[r.id] = r.owner;
  } catch (e) {
    console.error("[research/depth-charts]", e);
  }
  const any = !!data?.teams.some((t) => t.columns.some((c) => c.length));
  const stale = !!data?.updatedAt && Date.now() - data.updatedAt.getTime() > STALE_MS;
  const meta = [
    data?.updatedAt ? `Updated ${timeAgo(data.updatedAt, tz)}` : "Not synced yet",
    ...(ctx.myTeam && data && any ? [`${data.counts.mine} yours`, `${data.counts.free} free`] : []),
  ].join(" · ");

  return (
    <>
      <SegmentedLinks
        options={DEPTH_POSITIONS.map((p) => ({ key: p, label: p, href: p === "QB" ? "/research/depth-charts" : `/research/depth-charts?pos=${p}` }))}
        active={pos}
        full
        variant="switch"
        ariaLabel="Position"
        scroll={false}
        className="mt-4 md:max-w-[420px]"
      />
      <MetaLine
        tone={stale ? "warn" : undefined}
        infoTitle="Depth Charts"
        info={
          <>
            <p>
              Each team&apos;s order from Sleeper&apos;s player feed{data?.updatedAt ? `, synced ${fmtDateTime(data.updatedAt, tz)}` : ""}
              {stale ? " — over a week ago, so recent changes may be missing" : ""}. <YouTag className="ml-0" /> marks your players, a team code another team&apos;s,{" "}
              <b className="text-ink">FA</b> a free agent you can add, <b className="text-ink">Waivers</b> a dropped player you can claim until he clears,{" "}
              <b className="text-ink">Locked</b> a free agent whose game has started (a claim that runs with waivers).
            </p>
            <p className="mt-2">
              Receivers are one list across the left, right and slot spots (LWR, RWR, SWR). Injured players keep their place with their letter. Teams change depth charts during the
              week, so a late change can take a day to show. On a phone, tap a team for the rest of its chart.
            </p>
          </>
        }
      >
        {meta}
      </MetaLine>
      <ResearchBody sub="depth">
        {!data ? (
          <LoadFailed what="Depth charts" />
        ) : !any ? (
          <NoMatchRow title="No Depth Charts Yet" sub="The player sync hasn't loaded depth charts yet. They refresh daily." clearHref="/research/depth-charts" />
        ) : (
          <section>
            <ResearchBar title={BAR[pos]} value={<ListCount shown={data.teams.length} total={data.teams.length} label="Teams" />} />
            <div className="md:hidden">
              <DepthList pos={pos} teams={data.teams} words={words} />
            </div>
            <div className="mt-2 hidden md:block">
              <DepthTable pos={pos} teams={data.teams} words={words} />
            </div>
          </section>
        )}
      </ResearchBody>
    </>
  );
}
