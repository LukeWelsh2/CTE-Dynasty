// NFL depth charts — "Who starts for each NFL team, and who is behind him?" One position at a time (QB RB WR TE K):
// a row per NFL team (with its bye) and Starter · Backup · 3rd · Deeper columns; receivers merge Sleeper's left / right /
// slot spots into tiers. Every name is marked mine / another team's / free agent (legend in the ⓘ) with its injury
// letter. On phones the table scrolls sideways inside its card with the team column frozen.
import type { Metadata } from "next";
import Link from "next/link";
import { Chip, EmptyState, InfoButton, NflLogo, PageHeader } from "@/components/ui/core";
import { InjuryLetter } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { ResearchTabs, shortName } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { loadDepthCharts, type DepthName } from "@/lib/players/depth-charts";
import { fmtDateTime } from "@/lib/players/format";
import { DEPTH_POSITIONS, parseDepthPosition } from "@/lib/players/research";
import { cn, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Depth Charts" };

export default async function DepthChartsPage({ searchParams }: { searchParams: Promise<{ pos?: string }> }) {
  const ctx = await getLeagueContext();
  const pos = parseDepthPosition((await searchParams).pos);
  const data = await loadDepthCharts(ctx, pos);
  const tz = ctx.settings.general.timezone;
  const headers = pos === "WR" ? ["Starters", "2nd", "3rd", "Deeper"] : ["Starter", "Backup", "3rd", "Deeper"];
  const any = data.teams.some((t) => t.columns.some((c) => c.length));

  return (
    <div>
      <ResearchTabs active="depth" />
      <PageHeader
        kicker="NFL"
        title={
          <span className="inline-flex items-center gap-1.5">
            Depth charts
            <InfoButton title="Reading the depth charts" size={18}>
              <p>
                <b className="text-brand-600 dark:text-brand-400">Blue name</b> — on your team. A team abbreviation under a name — rostered by that
                team in this league. <b className="text-win">FA</b> — not on any roster in this league. IR / TAXI — on that fantasy team&apos;s
                IR or taxi squad.
              </p>
              <p>A red letter after a name is the injury designation: Q questionable, D doubtful, O out, IR injured reserve.</p>
              <p>
                Receivers: Sleeper lists left, right and slot receivers separately. &quot;Starters&quot; holds the first receiver at each spot,
                &quot;2nd&quot; the next one at each spot, and so on, each ordered by depth-chart order.
              </p>
              <p>
                Source: Sleeper&apos;s NFL player feed, refreshed daily
                {data.updatedAt ? ` (last update ${fmtDateTime(data.updatedAt, tz)})` : ""}. Teams change depth charts during the week, so a
                late change can take a day to show.
              </p>
            </InfoButton>
          </span>
        }
        subtitle={data.updatedAt ? `Updated ${timeAgo(data.updatedAt)} · Sleeper` : "Not synced yet"}
      />

      <div className="space-y-3">
        <ScrollRow aria-label="Position" className="-mx-4 scroll-px-4 gap-2 px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
          {DEPTH_POSITIONS.map((p) => (
            <Chip key={p} href={p === "QB" ? "/players/depth-charts" : `/players/depth-charts?pos=${p}`} active={pos === p} scroll={false} className="min-w-[52px]">
              {p}
            </Chip>
          ))}
        </ScrollRow>
        {ctx.myTeam && any && (
          <p className="px-1 text-footnote text-muted">
            <b className="font-semibold text-brand-600 dark:text-brand-400">{data.counts.mine}</b> yours · {data.counts.rostered} on other teams ·{" "}
            <b className="font-semibold text-win">{data.counts.free}</b> free agents
          </p>
        )}

        {!any ? (
          <EmptyState title="No depth chart data">The player sync hasn&apos;t loaded depth charts yet. They refresh daily from Sleeper.</EmptyState>
        ) : (
          <div className="card scroll-thin -mx-4 overflow-x-auto rounded-none sm:mx-0 sm:rounded-card">
            <table className="tbl text-footnote leading-5">
              <thead>
                <tr>
                  <th className="tbl-sticky min-w-[84px]">Team</th>
                  {headers.map((h) => (
                    <th key={h} className={cn(pos === "WR" ? "min-w-[150px]" : "min-w-[140px]")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.teams.map((t) => {
                  const mine = [...t.columns.flat(), ...t.rest].some((n) => n.owner?.isMine);
                  return (
                    <tr key={t.abbr} className={cn(mine && "row-mine")}>
                      <td className="tbl-sticky !align-top">
                        <div className="flex items-center gap-1.5 py-0.5" title={t.name}>
                          <NflLogo abbr={t.abbr} size={20} />
                          <span className="font-bold text-ink">{t.abbr}</span>
                        </div>
                        <div className="text-footnote text-muted">{t.bye ? `Bye ${t.bye}` : "No bye"}</div>
                      </td>
                      {t.columns.map((c, i) => (
                        <td key={i} className="!align-top">
                          {c.length ? (
                            <div className="space-y-1">
                              {c.map((n) => (
                                <DepthItem key={n.id} n={n} />
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      ))}
                      <td className="!align-top">
                        {t.rest.length ? (
                          <div className="space-y-1">
                            {t.rest.map((n) => (
                              <DepthItem key={n.id} n={n} />
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function DepthItem({ n }: { n: DepthName }) {
  const mine = n.owner?.isMine;
  return (
    <div className="min-w-0 max-w-[190px]">
      <div className="flex min-w-0 items-center gap-1">
        <Link href={`/players/${n.id}`} title={n.fullName} className={cn("truncate font-semibold hover:underline", mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>
          {shortName(n.fullName)}
        </Link>
        <InjuryLetter status={n.injury} className="text-footnote" />
      </div>
      <div className="text-footnote leading-4">
        {n.owner ? (
          <span className={mine ? "font-semibold text-brand-600 dark:text-brand-400" : "text-muted"} title={n.owner.name}>
            {mine ? "Mine" : n.owner.abbrev}
          </span>
        ) : (
          <span className="font-semibold text-win">FA</span>
        )}
        {n.rosterStatus && <span className="text-muted"> · {n.rosterStatus}</span>}
      </div>
    </div>
  );
}
