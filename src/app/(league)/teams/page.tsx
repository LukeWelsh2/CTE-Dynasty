// All Teams — "How do the league's teams compare?" (Press Box sub-page): the large title under the season kicker, the
// My Team chips, a switch (Record · Cap Room · Waiver Budget, only the ones the league uses), then one ranked list
// under a "12 Teams" ruled head (its value: the cap or the budget the view measures against), closed by a link to the
// full standings. Each row (rank, disc, name + YOU, manager line) taps open in place to the details the row doesn't
// show (I-125): below lg the row carries the view's number with a bar to scale, and the expander drops whatever the row
// already says (the Record view's rank, record and PF; the Budget view's budget). From lg the row spreads Record, PF,
// Cap Room and Waiver Budget into columns under one caption row, so the page uses its width. Either way the expander
// keeps the cap meter, roster counts, the top salaries and the links. A row's name has no manager first name in
// front: its sub-line is the manager (docs/DESIGN.md §4.4).
import type { Metadata } from "next";
import Link from "next/link";
import { BarTotal, ButtonLink, EmptyState, KeyChips, PageHeader, SectionBar, SeeAll, SegmentedLinks, StatGrid, TeamLogo, YouTag } from "@/components/ui/core";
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

// the lg columns: one width per column, shared by the caption row and every team row
const COL = "hidden w-24 shrink-0 text-right lg:block";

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
  // the standings sort is named for what its rows show (the record); /standings is the full table
  const views = teamsViewOptions(opts).map((v) => (v.key === "standings" ? { ...v, label: "Record" } : v));
  const canTrade = settings.trades.enabled && !!ctx.myTeam;
  const barValue = view === "cap" ? <BarTotal label="Cap" value={fmtMoney(settings.salaryCap.cap)} /> : view === "budget" ? <BarTotal label="Budget" value={fmtMoney(settings.waivers.faabBudget)} /> : undefined;

  return (
    <div>
      <PageHeader title="All Teams" subtitle={`${ctx.season} Season`} />
      {ctx.myTeam && <TeamTabs active="teams" keepers={settings.keepers.enabled} />}
      {teams.length === 0 ? (
        <EmptyState title="No Teams Yet">The commissioner hasn&apos;t created any teams.</EmptyState>
      ) : (
        <div>
          {views.length > 1 && (
            <div className="sm:max-w-md">
              <SegmentedLinks variant="switch" options={views} active={view} ariaLabel="Rank teams by" scroll={false} full />
            </div>
          )}
          <SectionBar title={`${teams.length} Teams`} value={barValue} className="mt-4">
            {/* lg: one caption row for the columns */}
            <div aria-hidden className="hidden min-h-8 items-center gap-3 border-b border-line lg:flex">
              <span className="w-6 shrink-0" />
              <span className="w-9 shrink-0" />
              <span className="min-w-0 flex-1 t-label text-muted">Team</span>
              <span className={cn(COL, "t-label text-muted")}>Record</span>
              <span className={cn(COL, "t-label text-muted")}>PF</span>
              {opts.capOn && <span className={cn(COL, "t-label text-muted")}>Cap Room</span>}
              {opts.budgetOn && <span className={cn(COL, "t-label text-muted")}>Budget</span>}
              <span className="w-3 shrink-0" />
            </div>
            <ul>
              {sorted.map((t, i) => {
                const mine = t.team.id === ctx.myTeam?.id;
                const href = mine ? "/team" : `/teams/${t.team.id}`;
                const division = t.team.division ? divisions.get(t.team.division) : null;
                const budget = t.faab !== null && !t.faabUnknown ? fmtMoney(t.faab) : "—";
                const capBad = (t.capSpace ?? 0) < 0;
                const value =
                  view === "cap"
                    ? { main: fmtMoney(t.capSpace ?? 0), sub: capBad ? "over the cap" : "cap room", pct: ((t.capSpace ?? 0) / maxOf("capSpace")) * 100, bad: capBad }
                    : view === "budget"
                      ? { main: budget, sub: t.faabUnknown ? "not set" : "budget left", pct: t.faabUnknown ? 0 : ((t.faab ?? 0) / maxOf("faab")) * 100, bad: false }
                      : { main: t.record, sub: `${fmtPts(t.pointsFor, 0)} PF`, pct: null, bad: false };
                // the expander states only what the row doesn't (I-125)
                const phoneStats = [
                  ...(view !== "standings"
                    ? [
                        { label: "Rank", value: t.rank ? ordinal(t.rank) : "—" },
                        { label: "Record", value: t.record },
                        { label: "PF", value: fmtPts(t.pointsFor, 1) },
                      ]
                    : []),
                  ...(view !== "budget" && opts.budgetOn ? [{ label: "Budget", value: budget }] : []),
                ];
                const lgStats = view !== "standings" ? [{ label: "Rank", value: t.rank ? ordinal(t.rank) : "—" }] : [];
                const extra = (
                  <>
                    {t.streak ? ` · ${t.streak}` : ""}
                    {division ? ` · ${division}` : ""}
                  </>
                );
                return (
                  <li key={t.team.id} className="border-b border-line last:border-b-0">
                    <details className="group">
                      <summary
                        aria-label={`${t.team.name}${mine ? " (your team)" : ""}: details`}
                        className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press active:bg-pressed-fill [&::-webkit-details-marker]:hidden"
                      >
                        <span className="w-6 shrink-0 text-center t-figure text-rank text-ink">{view === "standings" ? (t.rank ?? "—") : i + 1}</span>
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
                            {view === "standings" ? (
                              extra
                            ) : (
                              <>
                                <span className="lg:hidden"> · {t.record}</span>
                                <span className="hidden lg:inline">{extra}</span>
                              </>
                            )}
                          </span>
                          {value.pct !== null && (
                            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-meter lg:max-w-60" aria-hidden>
                              <span className={cn("block h-full rounded-full", value.bad ? "bg-loss" : mine ? "bg-accent" : "bg-muted/60")} style={{ width: `${Math.max(2, Math.min(100, value.pct))}%` }} />
                            </span>
                          )}
                        </span>
                        {/* below lg: the view's number */}
                        <span className="shrink-0 text-right lg:hidden">
                          <span className={cn("block t-figure text-figure", value.bad ? "text-loss" : "text-ink")}>{value.main}</span>
                          <span className="numeral block text-footnote text-muted">{value.sub}</span>
                        </span>
                        {/* lg: every number in its column */}
                        <span className={cn(COL, "t-figure text-figure text-ink")}>{t.record}</span>
                        <span className={cn(COL, "t-figure text-figure text-ink")}>{fmtPts(t.pointsFor, 1)}</span>
                        {opts.capOn && <span className={cn(COL, "t-figure text-figure", capBad ? "text-loss" : "text-ink")}>{t.capSpace !== null ? fmtMoney(t.capSpace) : "—"}</span>}
                        {opts.budgetOn && <span className={cn(COL, "t-figure text-figure text-ink")}>{budget}</span>}
                        <Icon name="chevronDown" size={12} strokeWidth={2} className="w-3 shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" />
                      </summary>
                      <div className="-mx-4 space-y-3 bg-sunken px-4 pb-4 pt-3 sm:mx-0 sm:rounded-md">
                        {phoneStats.length > 0 && <StatGrid cols={phoneStats.length >= 4 ? 4 : phoneStats.length === 3 ? 3 : 2} size="sm" items={phoneStats} className="lg:hidden" />}
                        {lgStats.length > 0 && <StatGrid cols={4} size="sm" items={lgStats} className="hidden lg:grid" />}
                        {t.capSpace !== null && (
                          <div>
                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-footnote">
                              <span className="text-muted">
                                Cap used{t.deadMoney > 0 && <span className="text-loss"> · {fmtMoney(t.deadMoney)} dead</span>}
                              </span>
                              <span className="numeral shrink-0 text-ink">
                                <b className="font-bold">{fmtMoney(t.committed)}</b> / {fmtMoney(settings.salaryCap.cap)}
                                {/* the room is the row's number in the Cap Room view and a column from lg */}
                                <span className={view === "cap" ? "hidden" : "lg:hidden"}>
                                  {" · "}
                                  <b className={cn("font-bold", capBad ? "text-loss" : "text-win")}>{capBad ? `${fmtMoney(-(t.capSpace ?? 0))} over` : `${fmtMoney(t.capSpace ?? 0)} room`}</b>
                                </span>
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
                            <h3 className="t-label text-muted">Top Salaries</h3>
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
            <SeeAll href="/standings">Full Standings</SeeAll>
          </SectionBar>
        </div>
      )}
    </div>
  );
}
