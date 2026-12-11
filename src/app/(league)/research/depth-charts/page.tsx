// Research › Depth Charts: "Who starts for each NFL team, and who is behind him?" One position at a time (QB RB WR TE
// K, a segmented control): a row per NFL team with its bye, then Starter · Backup · 3rd (RB 4th; receivers WR1–WR6
// merged across Sleeper's left / right / slot spots; K Starter · Backup) and the deeper names. Every name carries his
// injury letter and whose he is in this league (YOU, a team code, Free agent, On waivers, Locked).
import type { Metadata } from "next";
import { DepthTable } from "@/components/research/depth-table";
import { MetaLine, NoMatchRow, ResearchBody } from "@/components/research/bits";
import { LoadFailed } from "@/components/research/load-failed";
import { SegmentedLinks } from "@/components/ui/core";
import { getLeagueContext } from "@/lib/league";
import { loadDepthCharts } from "@/lib/players/depth-charts";
import { fmtDateTime } from "@/lib/players/format";
import type { OwnerWord } from "@/lib/players/logic";
import { DEPTH_POSITIONS, parseDepthPosition } from "@/lib/players/research";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Depth Charts · Research" };

export default async function ResearchDepthChartsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const raw = (await searchParams).pos;
  const pos = parseDepthPosition(Array.isArray(raw) ? raw[0] : raw);
  const tz = ctx.settings.general.timezone;
  let data: Awaited<ReturnType<typeof loadDepthCharts>> | null = null;
  const words = new Map<string, OwnerWord>();
  try {
    data = await loadDepthCharts(ctx, pos);
    const ids = data.teams.flatMap((t) => [...t.columns.flat(), ...t.rest].map((n) => n.id));
    for (const r of await playerRowsFor(ctx, ids, await loadRowDeps(ctx))) words.set(r.id, r.owner);
  } catch (e) {
    console.error("[research/depth-charts]", e);
  }
  const any = !!data?.teams.some((t) => t.columns.some((c) => c.length));

  return (
    <>
      <SegmentedLinks
        options={DEPTH_POSITIONS.map((p) => ({ key: p, label: p, href: p === "QB" ? "/research/depth-charts" : `/research/depth-charts?pos=${p}` }))}
        active={pos}
        full
        ariaLabel="Position"
        scroll={false}
        className="mt-4"
      />
      <MetaLine
        infoTitle="About Depth Charts"
        info={
          <>
            <p>
              Each team&apos;s order from Sleeper&apos;s player feed{data?.updatedAt ? `, synced ${fmtDateTime(data.updatedAt, tz)}` : ""}. <b className="text-ink">YOU</b> marks your
              players, a team code another team&apos;s, <b className="text-ink">Free agent</b> a player you can add, <b className="text-ink">On waivers</b> a dropped player you can
              claim until he clears, <b className="text-ink">Locked</b> a free agent whose game has started (a claim that runs with waivers).
            </p>
            <p className="mt-2">
              Receivers are one list across the left, right and slot spots (LWR, RWR, SWR). Injured players keep their place with their letter. Teams change depth charts during the
              week, so a late change can take a day to show.
            </p>
          </>
        }
      >
        Sleeper depth charts
        {/* below 390px the "updated" clause gives way so the yours/free counts stay whole (the ⓘ keeps the source note) */}
        {data?.updatedAt ? <span className="max-[389px]:hidden">{` · updated ${timeAgo(data.updatedAt)}`}</span> : null}
        {ctx.myTeam && data && any ? ` · ${data.counts.mine} yours · ${data.counts.free} free` : ""}
      </MetaLine>
      <ResearchBody sub="depth">
        {!data ? (
          <LoadFailed what="Depth charts" />
        ) : !any ? (
          <NoMatchRow title="No Depth Charts Yet" sub="The player sync hasn't loaded depth charts yet. They refresh daily from Sleeper." clearHref="/research/depth-charts" />
        ) : (
          <DepthTable pos={pos} teams={data.teams} words={words} />
        )}
      </ResearchBody>
    </>
  );
}
