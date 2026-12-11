// All Teams — "How do the league's teams compare?" (v4 sub-page): the large title, the My Team chip row, a segmented
// sort (Standings · Cap Room · Waiver Budget, only the ones the league uses), then one flat ranked list under a grey
// section bar. Each row (rank, disc, name + YOU, manager line, the view's number with a bar to scale) taps open in
// place to the details: rank, record, PF and waiver budget, the cap meter with dead money, roster counts, the top
// salaries, and links to the team page and to propose a trade. A row's name has no manager first name in front: its
// sub-line is the manager (docs/DESIGN.md §4.4).
import type { Metadata } from "next";
import Link from "next/link";
import { BarTotal, ButtonLink, EmptyState, KeyChips, PageHeader, SectionBar, SegmentedLinks, StatGrid, TeamLogo, YouTag } from "@/components/ui/core";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { loadLeagueTeams } from "@/lib/team/data";
import { sortTeams, teamsView, teamsViewOptions } from "@/lib/team/subpages";
import { cn, fmtMoney, fmtPts, ordinal } from "@/lib/utils";
import { CapMeter } from "@/components/team/bits";
import { TeamTabs } from "@/components/team/team-tabs";
import { managerLabel } from "@/lib/manager-label";

export const metadata: Metadata = { title: "All Teams" };

const dash = (s: string) => s.replace(/(\d)-(\d)/g, "$1–$2");

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { settings } = ctx;
  const teams = await loadLeagueTeams(ctx);
  const divisions = new Map(settings.general.divisions.map((d) => [d.id, d.name]));
  const opts = { capOn: teams.some((t) => t.capSpace !== null), budgetOn: teams.some((t) => t.faab !== null) };
  const view = teamsView(sp.view, opts);
  const sorted = sortTeams(teams, view);
  const maxOf = (k: "capSpace" | "faab") => Math.max(1, ...teams.map((t) => t[k] ?? 0));
  const views = teamsViewOptions(opts);
  const canTrade = settings.trades.enabled && !!ctx.myTeam;
  const barValue =
    view === "cap" ? <BarTotal label="Cap" value={fmtMoney(settings.salaryCap.cap)} /> : view === "budget" ? <BarTotal label="Budget" value={fmtMoney(settings.waivers.faabBudget)} /> : <span className="text-footnote text-muted">{teams.length} teams</span>;

  return (
    <div>
      <PageHeader title="All Teams" subtitle={`${ctx.season} season · tap a team for details`} />
      {ctx.myTeam && <TeamTabs active="teams" keepers={settings.keepers.enabled} />}
      {teams.length === 0 ? (
        <EmptyState title="No Teams Yet">The commissioner hasn&apos;t created any teams.</EmptyState>
      ) : (
        <div className="lg:max-w-3xl">
          {views.length > 1 && <SegmentedLinks options={views} active={view} ariaLabel="Rank teams by" scroll={false} full />}
          <SectionBar title={view === "cap" ? "By Cap Room" : view === "budget" ? "By Waiver Budget" : "Standings"} value={barValue} className="mt-4">
            <ul>
              {sorted.map((t, i) => {
                const mine = t.team.id === ctx.myTeam?.id;
                const href = mine ? "/team" : `/teams/${t.team.id}`;
                const division = t.team.division ? divisions.get(t.team.division) : null;
                const budget = t.faab !== null && !t.faabUnknown ? fmtMoney(t.faab) : "—";
                const value =
                  view === "cap"
                    ? { main: fmtMoney(t.capSpace ?? 0), sub: (t.capSpace ?? 0) < 0 ? "over the cap" : "cap room", pct: ((t.capSpace ?? 0) / maxOf("capSpace")) * 100, bad: (t.capSpace ?? 0) < 0 }
                    : view === "budget"
                      ? { main: budget, sub: t.faabUnknown ? "not set" : "budget left", pct: t.faabUnknown ? 0 : ((t.faab ?? 0) / maxOf("faab")) * 100, bad: false }
                      : { main: dash(t.record), sub: `${fmtPts(t.pointsFor, 0)} PF`, pct: null, bad: false };
                return (
                  <li key={t.team.id} className="border-b border-line last:border-b-0">
                    <details className="group">
                      <summary
                        aria-label={`${t.team.name}${mine ? " (your team)" : ""}: details`}
                        className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press active:bg-pressed-fill [&::-webkit-details-marker]:hidden"
                      >
                        <span className="numeral w-5 shrink-0 text-center text-headline text-muted">{view === "standings" ? (t.rank ?? "—") : i + 1}</span>
                        <TeamLogo team={t.team} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-baseline">
                            <span className="truncate text-headline text-ink" title={t.team.name}>
                              {t.team.name}
                            </span>
                            {mine && <YouTag />}
                          </span>
                          <span className="block truncate text-footnote text-muted">
                            {managerLabel(t.team, t.owner)}
                            {t.streak && view === "standings" ? ` · ${t.streak}` : ""}
                            {view !== "standings" ? ` · ${dash(t.record)}` : division ? ` · ${division}` : ""}
                          </span>
                          {value.pct !== null && (
                            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-meter" aria-hidden>
                              <span className={cn("block h-full rounded-full", value.bad ? "bg-loss" : mine ? "bg-brand-600 dark:bg-brand-400" : "bg-muted/60")} style={{ width: `${Math.max(2, Math.min(100, value.pct))}%` }} />
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn("numeral block text-headline", value.bad ? "text-loss" : "text-ink")}>{value.main}</span>
                          <span className="numeral block text-footnote text-muted">{value.sub}</span>
                        </span>
                        <Icon name="chevronDown" size={12} strokeWidth={2} className="shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" />
                      </summary>
                      <div className="-mx-4 space-y-3 bg-sunken px-4 pb-4 pt-3 sm:mx-0 sm:rounded-md">
                        <StatGrid
                          cols={4}
                          size="sm"
                          items={[
                            { label: "Rank", value: t.rank ? ordinal(t.rank) : "—" },
                            { label: "Record", value: dash(t.record) },
                            { label: "PF", value: fmtPts(t.pointsFor, 1) },
                            { label: "Budget", value: budget },
                          ]}
                        />
                        {t.capSpace !== null && (
                          <div>
                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-footnote">
                              <span className="text-muted">
                                Cap used{t.deadMoney > 0 && <span className="text-loss"> · {fmtMoney(t.deadMoney)} dead</span>}
                              </span>
                              <span className="numeral shrink-0 text-ink">
                                <b className="font-bold">{fmtMoney(t.committed)}</b> / {fmtMoney(settings.salaryCap.cap)} ·{" "}
                                <b className={cn("font-bold", t.capSpace < 0 ? "text-loss" : "text-win")}>{t.capSpace < 0 ? `${fmtMoney(-t.capSpace)} over` : `${fmtMoney(t.capSpace)} room`}</b>
                              </span>
                            </div>
                            <CapMeter committed={t.committed} deadMoney={t.deadMoney} cap={settings.salaryCap.cap} />
                          </div>
                        )}
                        <KeyChips
                          fit="content"
                          className="[&>div]:bg-surface"
                          items={[
                            { label: "Active", value: `${t.limits.active}/${t.limits.maxActive ?? "—"}`, tone: t.limits.maxActive !== null && t.limits.active > t.limits.maxActive ? "loss" : undefined },
                            ...(t.limits.irSlots > 0 ? [{ label: "IR", value: `${t.limits.ir}/${t.limits.irSlots}`, tone: t.limits.ir > t.limits.irSlots ? ("loss" as const) : undefined }] : []),
                            ...(t.limits.taxiSlots > 0 ? [{ label: "Taxi", value: `${t.limits.taxi}/${t.limits.taxiSlots}`, tone: t.limits.taxi > t.limits.taxiSlots ? ("loss" as const) : undefined }] : []),
                          ]}
                        />
                        {t.top.length > 0 && (
                          <div>
                            <h3 className="font-label text-label uppercase text-muted">Top Salaries</h3>
                            <ul>
                              {t.top.map((p) => (
                                <li key={p.id} className="flex min-h-10 items-center gap-2 border-b border-line text-callout last:border-b-0">
                                  <PosPill pos={p.position} />
                                  <Link href={`/players/${p.id}`} className="min-w-0 truncate font-medium text-ink hover:underline" title={p.name}>
                                    {p.name}
                                  </Link>
                                  <InjuryLetter status={p.injuryStatus} />
                                  <span className="numeral ml-auto shrink-0 text-footnote text-muted">
                                    <b className="font-bold text-ink">{fmtMoney(p.salary)}</b> · {p.contractYears} yr{p.contractYears === 1 ? "" : "s"}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="flex gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
                          <ButtonLink href={href} size="sm">
                            {mine ? "My Roster" : "Team Page"}
                          </ButtonLink>
                          {canTrade && !mine && (
                            <ButtonLink href={`/trades/new?team=${t.team.id}`} variant="secondary" size="sm" className="bg-surface">
                              Propose a Trade
                            </ButtonLink>
                          )}
                        </div>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </SectionBar>
        </div>
      )}
    </div>
  );
}
