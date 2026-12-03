// Ruled out & questionable — "Which starters won't play this week?" This week's injury designations grouped by NFL
// game (kickoff order) or by team, each with its fantasy owner and whether he is in a starting lineup (lineup risk).
// Named honestly: these are injury-report designations, not the official game-day inactive lists (which no feed the
// app syncs provides) — the ⓘ says what the page uses.
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Badge, Chip, EmptyState, InfoButton, NflLogo, PageHeader, Panel, SegmentedLinks, SummaryStrip } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { OwnerTag } from "@/components/players/tags";
import { PlayerCell, ResearchTabs } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { fmtDateTime, fmtKickoff } from "@/lib/players/format";
import { positionFilterOptions } from "@/lib/players/logic";
import { inactivesHref, loadInactives, parseInactiveFilters, type InactiveFilters, type InactiveRow, type InactiveSection } from "@/lib/players/inactives";
import { cn, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Ruled Out & Questionable" };

function RiskBadge({ r, week }: { r: InactiveRow; week: number }) {
  if (!r.starter) return null;
  const tone = r.risk === "out" ? "red" : r.risk === "doubtful" ? "amber" : "amber";
  const who = r.starter.isMine ? "My starter" : `${r.starter.abbrev} starter`;
  return (
    <Badge tone={tone} title={`${r.starter.name} starts him at ${r.starter.slot} in week ${week}${r.starter.carried ? " (lineup carried over from an earlier week)" : ""}`}>
      {who} · {r.starter.slot}
    </Badge>
  );
}

function gameLine(s: InactiveSection, tz: string): string | null {
  const g = s.game;
  if (!g) return null;
  if (g.state === "post") return `Final · ${g.awayTeam} ${g.awayScore} – ${g.homeTeam} ${g.homeScore}`;
  if (g.state === "in") return `Live · ${g.statusDetail ?? ""} · ${g.awayScore}-${g.homeScore}`;
  return `Kickoff ${fmtKickoff(g.startTime, tz)}`;
}

export default async function InactivesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parseInactiveFilters(await searchParams, ctx.settings);
  const data = await loadInactives(ctx, f);
  const tz = ctx.settings.general.timezone;
  const s = data.summary;
  const scopes: { key: InactiveFilters["scope"]; label: string }[] = [
    { key: "rostered", label: "Rostered" },
    { key: "starters", label: "Starters" },
    { key: "all", label: "All" },
  ];
  const myRisk = data.mine;
  const positions = positionFilterOptions(ctx.settings).filter((p) => p !== "DEF");

  return (
    <div>
      <ResearchTabs active="inactives" />
      <PageHeader
        kicker={`Week ${ctx.week}`}
        title={
          <span className="inline-flex items-center gap-1.5">
            Ruled out &amp; questionable
            <InfoButton title="What this list uses" size={18}>
              <p>
                Every player with an injury designation this week — out, injured reserve / PUP, doubtful, suspended, questionable — from the NFL
                injury report (via ESPN, synced every 10 minutes) and Sleeper&apos;s player feed
                {data.reportAt ? `; the latest report entry is from ${fmtDateTime(data.reportAt, tz)}` : ""}.
              </p>
              <p>
                It is <b>not</b> the official game-day inactive list. Teams announce those about 90 minutes before kickoff and none of the feeds the
                app syncs carries them, so a questionable player can still be inactive. Check your lineup again close to kickoff.
              </p>
              <p>
                &quot;Starter&quot; means the player is in that fantasy team&apos;s starting lineup for week {ctx.week}
                {data.carried ? `; ${data.carried} team${data.carried === 1 ? " hasn't" : "s haven't"} saved a week ${ctx.week} lineup yet, so their last lineup is used` : ""}.
              </p>
            </InfoButton>
          </span>
        }
        subtitle={data.reportAt ? `Injury report · updated ${timeAgo(data.reportAt)}` : "Injury report"}
      />

      <div className="space-y-3">
        <SummaryStrip
          className="max-[379px]:grid-cols-2"
          items={[
            ...(ctx.myTeam ? [{ label: "Mine", value: s.myAtRisk, sub: s.myOut ? `${s.myOut} ruled out` : "none out", tone: s.myOut ? ("bad" as const) : s.myAtRisk ? undefined : ("good" as const), title: "My starters with a designation" }] : []),
            { label: "Out", value: s.startersOut, sub: "starters", tone: s.startersOut ? ("bad" as const) : undefined, title: "Starters ruled out league-wide" },
            { label: "Q / D", value: s.startersQuestionable, sub: "starters", title: "Questionable or doubtful starters league-wide" },
            { label: "Listed", value: s.listed, sub: "rostered", title: "Rostered players with a designation" },
          ]}
        />

        {myRisk.length > 0 && (
          <Link href="/team" className="flex min-h-12 items-start gap-2 rounded-card bg-red-500/[0.07] px-4 py-3 text-callout text-ink transition-colors hover:bg-red-500/10 dark:bg-red-400/10 sm:text-sm">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-loss" aria-hidden />
            <span className="min-w-0">
              <b className="text-loss">Check your lineup:</b> {myRisk.map((r) => `${r.player.fullName} (${r.injury.status})`).join(", ")}{" "}
              <span className="font-semibold text-brand-600 dark:text-brand-400">Edit lineup ›</span>
            </span>
          </Link>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedLinks options={scopes.map((o) => ({ key: o.key, label: o.label, href: inactivesHref(f, { scope: o.key }) }))} active={f.scope} ariaLabel="Players" scroll={false} />
          <SegmentedLinks
            options={[
              { key: "game", label: "By game", href: inactivesHref(f, { by: "game" }) },
              { key: "team", label: "By team", href: inactivesHref(f, { by: "team" }) },
            ]}
            active={f.by}
            ariaLabel="Group by"
            scroll={false}
          />
        </div>
        <ScrollRow aria-label="Filters" className="-mx-4 scroll-px-4 gap-2 px-4 sm:mx-0 sm:scroll-px-0 sm:px-0">
          <Chip href={inactivesHref(f, { level: f.level === "out" ? "all" : "out" })} active={f.level === "out"} scroll={false}>
            Out &amp; doubtful only
          </Chip>
          {positions.map((p) => (
            <Chip key={p} href={inactivesHref(f, { pos: p })} active={f.pos === p} scroll={false} className="min-w-[48px]">
              {p === "ALL" ? "All" : p}
            </Chip>
          ))}
        </ScrollRow>

        {data.sections.length === 0 ? (
          <EmptyState title={f.scope === "starters" ? "No starters are listed" : "Nobody is listed"}>
            {f.scope === "starters" ? `No starting-lineup player has an injury designation for week ${ctx.week}.` : "No player matching these filters has an injury designation."}
          </EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {data.sections.map((sec) => (
              <Panel
                key={sec.key}
                noPad
                title={
                  <span className="inline-flex items-center gap-1.5">
                    {f.by === "game" && sec.game ? (
                      <>
                        <NflLogo abbr={sec.game.awayTeam} size={20} />
                        {sec.title}
                        <NflLogo abbr={sec.game.homeTeam} size={20} />
                      </>
                    ) : (
                      <>
                        {f.by === "team" && <NflLogo abbr={sec.key} size={20} />}
                        {sec.title}
                      </>
                    )}
                  </span>
                }
                subtitle={[gameLine(sec, tz) ?? (f.by === "team" ? "Bye week" : null), `${sec.rows.length} listed`].filter(Boolean).join(" · ")}
              >
                <ul className="divide-y divide-line/70 border-t border-line/70">
                  {sec.rows.map((r) => (
                    <li key={r.player.id} className={cn("flex items-start gap-3 px-4 py-2.5", r.starter?.isMine && "bg-red-500/[0.05] shadow-[inset_3px_0_0_rgb(208_31_43)] dark:bg-red-400/10")}>
                      <PlayerCell
                        player={r.player}
                        injury={r.injury.status}
                        size={36}
                        className="flex-1 items-start"
                        mine={r.owner?.isMine}
                        sub={
                          <span className="min-w-0">
                            <span className={cn("font-semibold", r.severity >= 2 ? "text-loss" : "text-ink")}>{r.injury.status}</span>
                            {r.injury.bodyPart && <span> · {r.injury.bodyPart}</span>}
                            {r.injury.note && <span className="mt-0.5 line-clamp-2 text-footnote leading-4">{r.injury.note}</span>}
                          </span>
                        }
                      />
                      <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                        <span className="flex items-center gap-1">
                          <OwnerTag owner={r.owner} />
                          {r.rosterStatus && <span className="text-badge font-bold text-muted">{r.rosterStatus}</span>}
                        </span>
                        <RiskBadge r={r} week={ctx.week} />
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
