// Lineup Insights — "What can I do to score more this week (and beyond)?" (v4 sub-page; docs/DESIGN.md §4): the large
// title with the team and week (week picker at the right), the My Team chip row, the KPI four (projection, optimal,
// win chance, efficiency), then one grey section bar per module, each with its summary value and its top rows: Start /
// Sit swaps and Injury & Bye Alerts first (one tap to apply), then Waiver Targets, Matchup Difficulty, Lineup
// Efficiency, Bye Weeks, Roster Age and Expiring Contracts, and the full Defense vs Position table behind a bar.
// Explanations live behind ⓘ; long lists behind "Show More".
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge, BarTotal, Collapsible, EmptyState, MoreLink, Note, PageHeader, RankBar, RankList, SectionBar, SeeAll, StatGrid, SummaryStrip, TeamName, type SummaryItem } from "@/components/ui/core";
import { ShowMore, TrendChart } from "@/components/ui/client";
import { HeadshotBadge, InjuryLetter, OppLine, PosPill, SlotPill } from "@/components/ui/fantasy";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { loadInsights, type InsightsData, type PlayerBrief } from "@/lib/insights/data";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { resolveManagedTeam } from "@/lib/team/data";
import { clamp, cn, fmtMoney, fmtPct, fmtPts, ordinal } from "@/lib/utils";
import { ApplyLineupButton } from "@/components/team/apply-lineup-button";
import { DifficultyChip, TeamSubtitle } from "@/components/team/bits";
import { TeamTabs } from "@/components/team/team-tabs";
import { WeekPicker } from "@/components/team/week-picker";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Lineup Insights" };

const quiet = (s: React.ReactNode) => <span className="text-footnote text-muted">{s}</span>;

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ week?: string; team?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const resolved = await resolveManagedTeam(ctx, sp.team);
  if (resolved.kind === "redirect") redirect(resolved.to);
  if (resolved.kind === "none") {
    return (
      <div>
        <PageHeader title="Lineup Insights" shortTitle="Insights" />
        <TeamTabs active="insights" keepers={ctx.settings.keepers.enabled} />
        <EmptyState title="No Team to Analyze">Join a team to see start/sit help, waiver targets and more.</EmptyState>
      </div>
    );
  }
  const teamId = resolved.teamId;
  const maxWeek = lastFantasyWeek(ctx.settings);
  const requested = Number.parseInt(sp.week ?? "", 10);
  const week = clamp(Number.isFinite(requested) ? requested : ctx.week, 1, maxWeek);
  // the manager first names (the shell's map, cached per request) for the plain-text titles
  const [data, team, names] = await Promise.all([
    loadInsights(ctx, teamId, week),
    db.team.findUniqueOrThrow({ where: { id: teamId }, select: { id: true, name: true } }),
    loadManagerFirstNames(ctx.league.id),
  ]);
  const q = resolved.commishEdit ? `?team=${teamId}` : "";
  const ss = data.startSit;
  const e = data.efficiency;
  const summary: SummaryItem[] = [
    { label: "Proj", value: fmtPts(ss.currentProj, 1), sub: "lineup", title: "Your lineup's projected points" },
    {
      label: "Optimal",
      value: fmtPts(ss.optimalProj, 1),
      sub: ss.gain > 0.05 ? <span className="font-bold text-win">+{ss.gain.toFixed(1)}</span> : "no swaps",
      title: "Best lineup by projection (locked, injured and bye-week players excluded)",
    },
    {
      label: "Win",
      value: ss.winNow === null ? "—" : fmtPct(ss.winNow),
      sub: ss.winNow !== null && ss.winOptimal !== null && ss.winOptimal - ss.winNow > 0.001 ? <span className="text-win">→ {fmtPct(ss.winOptimal)}</span> : ss.opponent ? "this week" : "no game",
      title: ss.opponent
        ? `Win probability vs ${teamLabel(ss.opponent.name, names[ss.opponent.id])} (proj ${fmtPts(ss.opponent.projected, 1)})${ss.winOptimal !== null ? ` · ${fmtPct(ss.winOptimal)} with the optimal lineup` : ""}`
        : undefined,
    },
    e.mine
      ? { label: "Eff.", value: fmtPct(e.mine.pct), sub: `${ordinal(e.mine.rank)} of ${e.league.length}`, title: "Lineup efficiency: season starter points as a share of your best possible lineups" }
      : { label: "Alerts", value: data.alerts.length, sub: data.alerts.length ? "starters" : "all clear", tone: data.alerts.length ? "bad" : undefined },
  ];

  return (
    <div>
      <PageHeader
        title="Lineup Insights"
        shortTitle="Insights"
        subtitle={<TeamSubtitle team={team} parts={[`Week ${week}`, resolved.commishEdit ? "Commissioner mode" : null]} />}
        actions={<WeekPicker basePath="/team/insights" week={week} currentWeek={ctx.week} maxWeek={maxWeek} extraQuery={resolved.commishEdit ? { team: teamId } : {}} />}
      />
      <TeamTabs active="insights" teamId={resolved.commishEdit ? teamId : null} keepers={ctx.settings.keepers.enabled} />

      <SummaryStrip items={summary} />

      <div className="mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-6 lg:grid-cols-2">
        <StartSitSection data={data} teamId={teamId} rosterHref={`/team${q}${q ? "&" : "?"}week=${week}`} />
        <AlertsSection data={data} teamId={teamId} />
        <WaiverSection data={data} />
        <DifficultySection data={data} />
        <EfficiencySection data={data} myTeamId={teamId} names={names} />
        <ByeSection data={data} />
        <RosterAgeSection data={data} />
        <ExpiringSection data={data} contractsHref={`/team/contracts${q}`} />
      </div>
      {data.dvp && <DvpTableSection dvp={data.dvp} />}
    </div>
  );
}

function short(name: string) {
  const parts = name.split(" ");
  return parts.length > 1 ? `${parts[0]![0]}. ${parts.slice(1).join(" ")}` : name;
}

/** name (+ red injury letter) · grey "POS TEAM · proj" — the one-line player identity used in insight rows */
function Who({ p, proj, phoneShort, noMeta }: { p: PlayerBrief; proj?: number; /** "B. Robinson" on phones */ phoneShort?: boolean; noMeta?: boolean }) {
  return (
    <span className="block min-w-0">
      <span className="flex min-w-0 items-center gap-1.5">
        <Link href={`/players/${p.id}`} title={p.name} className="truncate text-headline text-ink hover:underline">
          {phoneShort ? (
            <>
              <span className="sm:hidden">{short(p.name)}</span>
              <span className="hidden sm:inline">{p.name}</span>
            </>
          ) : (
            p.name
          )}
        </Link>
        <InjuryLetter status={p.injuryStatus} />
      </span>
      {!noMeta && (
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
          <PosPill pos={p.pos} />
          <span className="truncate">
            {p.team ?? "FA"}
            {proj !== undefined && <> · proj {fmtPts(proj, 1)}</>}
          </span>
        </span>
      )}
    </span>
  );
}

/** A green "all good" line inside a section */
function AllClear({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex min-h-12 items-center gap-2 border-b border-line text-callout text-win">
      <CheckCircle2 size={17} aria-hidden className="shrink-0" /> {children}
    </p>
  );
}

// ───────── Start / Sit ─────────
function StartSitSection({ data, teamId, rosterHref }: { data: InsightsData; teamId: string; rosterHref: string }) {
  const ss = data.startSit;
  return (
    <SectionBar
      title="Start / Sit"
      value={ss.gain > 0.05 ? <BarTotal label="Gain" value={<span className="text-win">+{ss.gain.toFixed(1)}</span>} /> : quiet("Optimal")}
      info={
        <>
          <p>Swaps that raise your projected score, best first. Locked, injured (Out / IR) and bye-week players are left out.</p>
          <p>Win % comes from both lineups&apos; projections and their spread; &quot;Apply&quot; saves the lineup with that one swap.</p>
        </>
      }
      infoTitle="Start / Sit"
      className="min-w-0"
    >
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line py-1.5">
        <span className="min-w-0 truncate text-footnote text-muted">
          {ss.opponent ? (
            <>
              vs <TeamName team={ss.opponent} wrap className="font-medium" /> · proj {fmtPts(ss.opponent.projected, 1)}
            </>
          ) : (
            "No opponent this week"
          )}
        </span>
        {data.editable && ss.swaps.length > 1 && (
          <ApplyLineupButton teamId={teamId} week={data.week} lineup={ss.optimalLineup} label={`Apply All +${ss.gain.toFixed(1)}`} size="md" successMessage={`Optimal lineup saved (+${ss.gain.toFixed(1)} projected).`} className="shrink-0" />
        )}
      </div>
      {!data.editable ? (
        <Note className="border-b border-line">{data.readOnlyReason}</Note>
      ) : ss.swaps.length === 0 ? (
        <AllClear>Your lineup is the best by projection</AllClear>
      ) : (
        <ShowMore as="ul" initial={4} buttonClassName="border-t-0 border-b">
          {ss.swaps.map((s) => (
            <li key={s.in.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2">
              <HeadshotBadge player={{ id: s.in.id, fullName: s.in.name, position: s.in.position }} nflTeam={s.in.team} size={40} />
              <span className="min-w-0 flex-1">
                <Who p={s.in} phoneShort noMeta />
                <span className="mt-0.5 line-clamp-2 text-footnote text-muted">
                  {s.out ? (
                    <>
                      <span className="font-bold text-ink">{s.in.pos}</span> over {short(s.out.name)} · {s.slotLabel}
                    </>
                  ) : (
                    <span className="text-loss">empty {s.slotLabel}</span>
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="numeral block text-headline text-win">+{s.gain.toFixed(1)}</span>
                {s.winAfter !== null && <span className="numeral block text-footnote text-muted">{fmtPct(s.winAfter)} win</span>}
              </span>
              <ApplyLineupButton teamId={teamId} week={data.week} lineup={s.lineup} successMessage={`Started ${s.in.name}${s.out ? ` over ${s.out.name}` : ""}.`} />
            </li>
          ))}
        </ShowMore>
      )}
      <SeeAll href={rosterHref} className="border-t-0">
        Edit Lineup
      </SeeAll>
    </SectionBar>
  );
}

// ───────── Injury & bye alerts ─────────
function AlertsSection({ data, teamId }: { data: InsightsData; teamId: string }) {
  const label = { injury: "Out", doubtful: "Doubtful", bye: "Bye", empty: "Empty" } as const;
  const tone = { injury: "loss", doubtful: "warn", bye: "neutral", empty: "loss" } as const;
  const n = data.alerts.length;
  return (
    <SectionBar title="Injury & Bye Alerts" value={n ? <span className="text-footnote font-bold text-loss">{n} starter{n === 1 ? "" : "s"}</span> : quiet("All Clear")} className="min-w-0">
      {n === 0 ? (
        <AllClear>Every starter is healthy and playing</AllClear>
      ) : (
        <ul>
          {data.alerts.map((a, i) => (
            <li key={i} className="border-b border-line py-3">
              <div className="flex min-w-0 items-center gap-2">
                <Badge variant="status" tone={tone[a.kind]}>
                  {label[a.kind]}
                </Badge>
                <span className="shrink-0 font-label text-label uppercase text-muted">{a.slotLabel}</span>
                {a.player ? (
                  <span className="min-w-0 flex-1">
                    <Who p={a.player} proj={a.player.projected} />
                  </span>
                ) : (
                  <span className="text-headline text-loss">No One in This Slot</span>
                )}
              </div>
              <div className="mt-2 rounded-tile bg-sunken px-3">
                <div className="flex min-h-12 items-center gap-2 border-b border-line py-1.5">
                  <span className="w-14 shrink-0 font-label text-label uppercase text-muted">Bench</span>
                  {a.bench ? (
                    <>
                      <span className="min-w-0 flex-1">
                        <Who p={a.bench} proj={a.bench.projected} />
                      </span>
                      {data.editable && <ApplyLineupButton teamId={teamId} week={data.week} lineup={a.bench.lineup} label="Start" successMessage={`Started ${a.bench.name} at ${a.slotLabel}.`} />}
                    </>
                  ) : (
                    <span className="text-footnote text-muted">No healthy, eligible bench player</span>
                  )}
                </div>
                <div className="flex min-h-12 items-center gap-2 py-1.5">
                  <span className="w-14 shrink-0 font-label text-label uppercase text-muted" title="Free agent">
                    Free Agt
                  </span>
                  {a.freeAgent ? (
                    <>
                      <span className="min-w-0 flex-1">
                        <Who p={a.freeAgent} proj={a.freeAgent.projected} />
                      </span>
                      <MoreLink href={`/players/${a.freeAgent.id}`} className="min-h-10">
                        View
                      </MoreLink>
                    </>
                  ) : (
                    <span className="text-footnote text-muted">No free agent projects higher</span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionBar>
  );
}

// ───────── Matchup difficulty ─────────
function DifficultySection({ data }: { data: InsightsData }) {
  const through = data.dvp?.throughWeek ?? 0;
  return (
    <SectionBar
      title="Matchup Difficulty"
      value={quiet(through > 0 ? "Rank · 1 = Toughest" : "After Week 1")}
      info={<p>Fantasy points each defense has allowed per game to the position, Weeks 1–{through || 1}. Rank 1 of 32 is the toughest matchup; green is easy, red is hard.</p>}
      className="min-w-0"
    >
      {data.difficulty.length === 0 ? (
        <Note className="border-b border-line">No starters set.</Note>
      ) : (
        <ShowMore as="ul" initial={5} buttonClassName="border-t-0 border-b">
          {data.difficulty.map((d, i) => (
            <li key={i} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
              <SlotPill slot={d.slotLabel} />
              <span className="min-w-0 flex-1">
                <Link href={`/players/${d.player.id}`} title={d.player.name} className="block truncate text-headline text-ink hover:underline">
                  {d.player.name}
                </Link>
                <span className="mt-0.5 flex min-w-0 text-footnote">
                  <OppLine opp={d.opponent ? `${d.home ? "vs" : "@"} ${d.opponent}` : "BYE"} difficulty={d.tone === "easy" ? "easy" : d.tone === "tough" ? "hard" : null} />
                </span>
              </span>
              <span className="shrink-0 text-right">
                {d.rank !== null && d.tone ? <DifficultyChip rank={d.rank} of={d.of} tone={d.tone} perGame={d.perGame ?? undefined} showLabel /> : <span className="text-muted">—</span>}
                {d.perGame !== null && <span className="numeral mt-0.5 block text-footnote text-muted">{d.perGame.toFixed(1)}/g</span>}
              </span>
            </li>
          ))}
        </ShowMore>
      )}
    </SectionBar>
  );
}

// ───────── Waiver targets ─────────
function WaiverSection({ data }: { data: InsightsData }) {
  const w = data.waivers;
  const groups = w.targets.filter((t) => t.players.length > 0);
  return (
    <SectionBar
      title="Waiver Targets"
      value={quiet(`Weeks ${w.fromWeek}–${w.toWeek}`)}
      info={
        <p>
          Free agents where your starters rank lowest, by rest-of-season projections, Weeks {w.fromWeek}–{w.toWeek}. The chips rank your top players at each position against
          the league (1st = best); targets are the best free agents who beat a current starter.
        </p>
      }
      className="min-w-0"
    >
      {w.needs.length > 0 && (
        <div className="scroll-thin -mx-4 flex gap-1.5 overflow-x-auto border-b border-line px-4 py-2.5 lg:mx-0 lg:px-0" aria-label="Your rank by position">
          {w.needs.map((n) => {
            const weak = n.rank > Math.ceil((2 * n.of) / 3);
            const strong = n.rank <= Math.ceil(n.of / 3);
            return (
              <span
                key={n.pos}
                title={`Your top ${n.pos}s average ${n.mine.toFixed(1)} ROS pts (league avg ${n.leagueAvg.toFixed(1)})`}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-chip bg-sunken pl-1 pr-2.5 text-footnote"
              >
                <PosPill pos={n.pos} />
                <b className={cn("numeral font-bold", weak ? "text-loss" : strong ? "text-win" : "text-ink")}>{ordinal(n.rank)}</b>
              </span>
            );
          })}
        </div>
      )}
      {groups.length === 0 ? (
        <Note className="border-b border-line">No free agent beats your starters at your weakest positions.</Note>
      ) : (
        groups.map((t) => (
          <div key={t.pos}>
            <div className="flex min-h-10 items-center justify-between gap-2 border-b border-line">
              <h3 className="truncate font-label text-label uppercase text-muted">
                {t.pos} · You Rank {ordinal(t.rank)} of {t.of}
              </h3>
              <MoreLink href={`/moves?seg=waivers&pos=${t.pos}`}>More {t.pos}</MoreLink>
            </div>
            <ul>
              {t.players.slice(0, 3).map((p) => (
                <li key={p.player.id} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2">
                  <HeadshotBadge player={{ id: p.player.id, fullName: p.player.name, position: p.player.position }} nflTeam={p.player.team} size={40} />
                  <span className="min-w-0 flex-1">
                    <Who p={p.player} />
                    {p.replaces && <span className="block truncate text-footnote text-muted">over {p.replaces}</span>}
                  </span>
                  <span className="shrink-0 text-right" title={`ROS ${p.ros.toFixed(1)} · this week ${p.weekProj.toFixed(1)}`}>
                    <span className="numeral block text-headline text-win">+{p.upgrade.toFixed(1)}</span>
                    <span className="numeral block text-footnote text-muted">ROS {p.ros.toFixed(1)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <SeeAll href="/moves?seg=waivers" className="border-t-0">
        All Free Agents
      </SeeAll>
    </SectionBar>
  );
}

// ───────── Efficiency ─────────
function EfficiencySection({ data, myTeamId, names }: { data: InsightsData; myTeamId: string; names: Record<string, string> }) {
  const e = data.efficiency;
  const top = Math.max(0.01, ...e.league.map((r) => r.pct));
  return (
    <SectionBar
      title="Lineup Efficiency"
      value={e.mine ? <BarTotal label={ordinal(e.mine.rank)} value={fmtPct(e.mine.pct, 1)} /> : undefined}
      info={<p>Efficiency = points your starters scored ÷ points of the best lineup you could have set from your roster that week. &quot;On bench&quot; is the difference.</p>}
      className="min-w-0"
    >
      {!e.mine || e.weeks.length === 0 ? (
        <Note className="border-b border-line">Appears once a week is final.</Note>
      ) : (
        <>
          <StatGrid
            cols={3}
            className="pt-3"
            items={[
              { label: "Efficiency", value: fmtPct(e.mine.pct, 1), sub: `${ordinal(e.mine.rank)} of ${e.league.length}`, tone: e.mine.rank <= Math.ceil(e.league.length / 3) ? "good" : e.mine.rank > Math.ceil((2 * e.league.length) / 3) ? "bad" : undefined },
              { label: "On Bench", value: fmtPts(e.mine.left, 1), sub: "season pts" },
              { label: "Per Week", value: fmtPts(e.mine.left / e.weeks.length, 1), sub: "avg lost" },
            ]}
          />
          <div className="mt-4">
            <TrendChart
              ariaLabel="Weekly lineup efficiency"
              kind="bar"
              height={150}
              data={e.weeks.map((w) => ({ week: `W${w.week}`, pct: Math.round(w.pct * 1000) / 10 }))}
              x="week"
              series={[{ key: "pct", label: "Efficiency %" }]}
              yDomain={[0, 100]}
            />
          </div>
          <div className="mt-2 border-t border-line">
            <Collapsible summary="Week by Week" meta={`${e.weeks.length} weeks`} className="border-b border-line">
              <ul className="text-footnote">
                {e.weeks.map((w) => (
                  <li key={w.week} className="flex min-h-9 items-center justify-between gap-3 border-b border-line last:border-b-0">
                    <span className="font-bold text-muted">Week {w.week}</span>
                    <span className="numeral text-ink">
                      {fmtPts(w.actual, 1)} <span className="text-muted">of {fmtPts(w.optimal, 1)}</span> · <b className="font-bold">{fmtPct(w.pct)}</b>
                      <span className="text-loss"> −{w.left.toFixed(1)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Collapsible>
            <Collapsible summary="League Rankings" meta={`${ordinal(e.mine.rank)} of ${e.league.length}`} className="border-b border-line" bodyClassName="pb-1">
              <RankList>
                {e.league.map((r) => (
                  <RankBar
                    key={r.teamId}
                    rank={r.rank}
                    title={<TeamName team={{ id: r.teamId, name: r.name }} />}
                    sub={`Bench ${fmtPts(r.left, 0)}`}
                    titleText={`${teamLabel(r.name, names[r.teamId])} · ${fmtPts(r.left, 1)} season points left on the bench`}
                    value={r.pct}
                    max={top}
                    display={fmtPct(r.pct, 1)}
                    mine={r.teamId === myTeamId}
                    href={`/teams/${r.teamId}`}
                  />
                ))}
              </RankList>
            </Collapsible>
          </div>
        </>
      )}
    </SectionBar>
  );
}

// ───────── Bye planner ─────────
function ByeSection({ data }: { data: InsightsData }) {
  const weeks = data.byes.filter((b) => b.onBye.length > 0 || b.short.length > 0);
  const shortWeeks = weeks.filter((b) => b.short.length > 0).length;
  return (
    <SectionBar
      title="Bye Weeks"
      value={shortWeeks ? <span className="text-footnote font-bold text-loss">{shortWeeks} short</span> : quiet(weeks.length ? `${weeks.length} week${weeks.length === 1 ? "" : "s"}` : "None Ahead")}
      info={<p>Your active roster, rest of season: each week with players on a bye. Starters in this week&apos;s lineup are in bold; a red line means you won&apos;t have enough eligible players to fill those slots.</p>}
      className="min-w-0"
    >
      {weeks.length === 0 ? (
        <Note className="border-b border-line">No byes ahead for your active players.</Note>
      ) : (
        <ShowMore as="ul" initial={3} buttonClassName="border-t-0 border-b">
          {weeks.map((b) => (
            <li key={b.week} className="flex gap-3 border-b border-line py-3">
              <span className="w-11 shrink-0 text-center">
                <span className="block font-label text-label uppercase text-muted">Week</span>
                <span className="numeral block text-title-2 text-ink">{b.week}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap gap-1.5">
                  {b.onBye.map((p) => (
                    <span key={p.id} title={p.starter ? `${p.name} · starter` : p.name} className={cn("inline-flex h-7 max-w-full items-center gap-1.5 rounded-chip bg-sunken pl-1 pr-2.5 text-footnote", p.starter ? "font-bold text-ink" : "text-muted")}>
                      <PosPill pos={p.pos} />
                      <span className="truncate">{short(p.name)}</span>
                    </span>
                  ))}
                </span>
                {b.startersOnBye > 0 && (
                  <span className="mt-1 block text-footnote text-muted">
                    {b.startersOnBye} starter{b.startersOnBye === 1 ? "" : "s"} on bye
                  </span>
                )}
                {b.short.length > 0 && (
                  <span className="mt-1.5 flex items-start gap-1.5 text-footnote font-bold text-loss">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
                    <span>{b.short.map((s) => `${s.pos}: ${s.have} for ${s.need} slot${s.need === 1 ? "" : "s"}`).join(" · ")}</span>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ShowMore>
      )}
    </SectionBar>
  );
}

// ───────── Roster age ─────────
function RosterAgeSection({ data }: { data: InsightsData }) {
  const r = data.roster;
  return (
    <SectionBar
      title="Roster Age"
      value={r.avgAge !== null ? <BarTotal label="Avg" value={r.avgAge} /> : undefined}
      info={<p>Average age of your rostered players by position vs the league average. Red is more than 1.5 years older than the league, green more than 1.5 years younger.</p>}
      className="min-w-0"
    >
      <StatGrid
        cols={2}
        className="py-3"
        items={[
          { label: "Your Team", value: r.avgAge ?? "—", sub: "avg age" },
          { label: "League", value: r.leagueAvgAge ?? "—", sub: "avg age" },
        ]}
      />
      <div className="-mx-4 lg:mx-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>Pos</th>
              <th className="num">Players</th>
              <th className="num">Yours</th>
              <th className="num">League</th>
            </tr>
          </thead>
          <tbody>
            {r.ages.map((a) => (
              <tr key={a.pos}>
                <td>
                  <PosPill pos={a.pos} />
                </td>
                <td className="num">{a.count}</td>
                <td className={cn("num font-bold", a.mine !== null && a.league !== null && a.mine > a.league + 1.5 && "text-loss", a.mine !== null && a.league !== null && a.mine < a.league - 1.5 && "text-win")}>{a.mine ?? "—"}</td>
                <td className="num text-muted">{a.league ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionBar>
  );
}

// ───────── Expiring contracts ─────────
function ExpiringSection({ data, contractsHref }: { data: InsightsData; contractsHref: string }) {
  const r = data.roster;
  const maxHist = Math.max(1, ...r.histogram.map((h) => h.count));
  return (
    <SectionBar title="Expiring Contracts" value={r.expiring.length ? <BarTotal label={`${r.expiring.length} off`} value={fmtMoney(r.expiringTotal)} /> : quiet("None This Season")} className="min-w-0">
      {r.expiring.length > 0 && (
        <ShowMore as="ul" initial={3} buttonClassName="border-t-0 border-b">
          {r.expiring.map((x) => (
            <li key={x.player.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
              <span className="min-w-0 flex-1">
                <Who p={x.player} />
              </span>
              {x.isRookie && (
                <Badge variant="status" tone="brand">
                  Rookie
                </Badge>
              )}
              <span className="numeral shrink-0 text-headline text-ink">{fmtMoney(x.salary)}</span>
            </li>
          ))}
        </ShowMore>
      )}
      <Collapsible summary="Years Remaining" meta={`${r.rookieCount} rookie deal${r.rookieCount === 1 ? "" : "s"}`} className="border-b border-line">
        <ul className="space-y-2">
          {r.histogram.map((h, i) => (
            <li key={h.years} className="grid grid-cols-[52px_1fr_28px] items-center gap-2 text-footnote">
              <span className="text-muted">
                {h.years}
                {i === r.histogram.length - 1 ? "+" : ""} yr{h.years === 1 && i !== r.histogram.length - 1 ? "" : "s"}
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-meter">
                <span className="block h-full rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${(h.count / maxHist) * 100}%` }} />
              </span>
              <span className="numeral text-right font-bold">{h.count}</span>
            </li>
          ))}
        </ul>
      </Collapsible>
      <SeeAll href={contractsHref} className="border-t-0">
        See All Contracts
      </SeeAll>
    </SectionBar>
  );
}

// ───────── Full DvP table ─────────
function DvpTableSection({ dvp }: { dvp: NonNullable<InsightsData["dvp"]> }) {
  return (
    <section id="dvp" className="mt-6">
      <Collapsible variant="bar" summary="Defense vs Position" meta={`All ${dvp.teams.length} · Wk 1–${dvp.throughWeek}`} bodyClassName="pt-0">
        <Note>Fantasy points allowed per game to each position, Weeks 1–{dvp.throughWeek}. Rank 1 = toughest; green = easy matchup, red = hard.</Note>
        <div className="scroll-thin -mx-4 overflow-x-auto lg:mx-0">
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th className="tbl-sticky">Defense</th>
                {dvp.positions.map((p) => (
                  <th key={p} className="num">
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dvp.teams.map((t) => (
                <tr key={t.team}>
                  <td className="tbl-sticky font-bold">{t.team}</td>
                  {dvp.positions.map((p) => {
                    const c = t.cells[p];
                    return (
                      <td key={p} className="num whitespace-nowrap">
                        <span className="mr-1 text-muted">{c.perGame.toFixed(1)}</span>
                        <DifficultyChip rank={c.rank} of={dvp.teams.length} tone={c.tone} perGame={c.perGame} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </section>
  );
}
