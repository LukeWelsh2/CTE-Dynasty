// Keepers — "Who do I keep, and what does next season's cap look like?" (Press Box sub-page): the large title under
// the team kicker (the commissioner's team switcher at the right), the My Team chips, the Keeper Window card (the
// status said once by its pill + the deadline countdown), the KPI strip (expiring · keeping · next-season payroll ·
// cap space — the one home for those numbers, I-061), then ruled sections: Expiring Contracts as 44px keep rows (now →
// keeper salary, Clear All), Under Contract (what rolls over), the next season's cap (payroll meter + the lines that
// make it up; collapsed below xl), the Keeper Rules collapsed, and every team's keepers (#league, revealed after the
// deadline; the commissioner sees them early).
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Lock } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Alert, Badge, BarCount, BarTotal, Collapsible, EmptyState, Note, PageHeader, SectionBar, StatRow, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { BarCountWord, CommishMode, ContractBadges, TeamSubtitle } from "@/components/team/bits";
import { TeamTabs } from "@/components/team/team-tabs";
import { TeamSwitcher } from "@/components/team/team-switcher";
import { Countdown } from "@/components/waivers/countdown";
import { PayrollMeter } from "@/components/waivers/bits";
import { ClearKeepersButton, HashSectionOnLoad, KeeperToggle } from "@/components/waivers/keeper-toggle";
import { loadKeeperWindow, loadLeagueKeepers, loadTeamKeepers, type KeeperRow } from "@/lib/keepers/data";
import { keeperCapEnforcement, type CapProjection } from "@/lib/keepers/logic";
import { capLimitLabel } from "@/lib/roster-rules";
import type { LeagueSettings } from "@/lib/settings/schema";
import { fmtDateTime } from "@/lib/waivers/format";
import { cn, fmtMoney } from "@/lib/utils";

export const metadata: Metadata = { title: "Keepers" };

const STATUS_TONE = { OPEN: "win", NOT_OPEN: "neutral", LOCKED: "loss", DISABLED: "neutral" } as const;
const STATUS_LABEL = { OPEN: "Window Open", NOT_OPEN: "Not Open Yet", LOCKED: "Locked", DISABLED: "Off" } as const;

/**
 * How keepers.mustBeCapCompliant applies to next season's payroll: measured against its ceiling (capLimit: the cap, or
 * cap + softCapMaxOverage for a soft cap), blocking or only warning as keeperCapEnforcement (the offseason cap rule) says.
 */
function keeperCapRule(p: Pick<CapProjection, "limit">, settings: LeagueSettings, now: Date): { short: string; rule: string } {
  const label = capLimitLabel(settings);
  if (!settings.keepers.mustBeCapCompliant) return { short: "cap compliance not required", rule: "Not required" };
  if (p.limit === null) return { short: `no ${label} to stay under`, rule: `Required (no ${label} is set)` };
  const ceiling = `${fmtMoney(p.limit)} ${label}`;
  if (keeperCapEnforcement(settings, now) === "WARN") return { short: `over the ${ceiling} is only a warning`, rule: `Required (${ceiling}) — only a warning right now` };
  return { short: `must stay under the ${ceiling}`, rule: `Required (${ceiling})` };
}

function escalationText(e: { type: string; value: number; minIncrease: number }) {
  if (e.type === "PERCENT") return `+${e.value}% (rounded up${e.minIncrease ? `, at least +$${e.minIncrease}` : ""})`;
  if (e.type === "FLAT") return `+$${e.value} per year kept`;
  return "No raise";
}

export default async function KeepersPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { league, settings, myTeam, isCommish } = ctx;
  const tz = settings.general.timezone;
  const k = settings.keepers;
  const nextSeason = league.season + 1;
  const now = new Date();

  const teams = await db.team.findMany({ where: { leagueId: league.id }, select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true }, orderBy: { name: "asc" } });
  const requested = sp.team && isCommish ? teams.find((t) => t.id === sp.team) : undefined;
  const team = requested ?? (myTeam ? teams.find((t) => t.id === myTeam.id) : undefined);
  const window = await loadKeeperWindow(league, settings, now);
  const managing = !!team && (team.id === myTeam?.id || isCommish);
  const commishSelects = (k.selectionBy ?? "OWNERS") === "COMMISSIONER";
  const canEdit = managing && k.enabled && (isCommish || (window.status === "OPEN" && !commishSelects));
  const commishOverride = isCommish && window.status !== "OPEN";
  const showLeague = isCommish || window.status === "LOCKED";
  // a commissioner managing another team keeps ?team= on every chip
  const otherTeamId = team && team.id !== myTeam?.id ? team.id : null;

  const [view, leagueKeepers] = await Promise.all([
    team ? loadTeamKeepers(league.id, team.id, settings, league.season) : Promise.resolve(null),
    showLeague ? loadLeagueKeepers(league.id, nextSeason, settings) : Promise.resolve([]),
  ]);

  const header = (
    <>
      <PageHeader
        title="Keepers"
        kicker={team ? <TeamSubtitle team={team} parts={[`${nextSeason} Keepers`]} /> : `${nextSeason} Keepers`}
        // commissioner mode on another team (OQ24): the status badge under the title, as on the other sub-pages; while
        // the window isn't open the override note below already says changes are logged
        subtitle={otherTeamId ? <CommishMode logged={!(commishOverride && managing)} /> : undefined}
        actions={isCommish && teams.length > 0 ? <TeamSwitcher teams={teams} current={team?.id ?? null} myTeamId={myTeam?.id ?? null} /> : undefined}
      />
      <TeamTabs active="keepers" teamId={otherTeamId} keepers={k.enabled} />
    </>
  );

  if (!k.enabled) {
    return (
      <div>
        {header}
        <EmptyState title="Keepers Are Turned Off">Every contract follows the league&apos;s contract rules at the rollover.</EmptyState>
      </div>
    );
  }

  const expiring = view?.rows.filter((r) => r.expiring) ?? [];
  const rolling = view?.rows.filter((r) => !r.expiring) ?? [];
  const designated = expiring.filter((r) => r.designated);
  const capOn = settings.salaryCap.enabled;
  const p = view?.projection;
  const byTeam = new Map<string, typeof leagueKeepers>();
  for (const d of leagueKeepers) byTeam.set(d.teamId, [...(byTeam.get(d.teamId) ?? []), d]);
  const hasLimit = k.maxKeepers !== null || (k.minKeepers ?? 0) > 0;
  const windowLine =
    window.status === "OPEN"
      ? window.deadline
        ? `Locks ${fmtDateTime(window.deadline, tz)}`
        : "No deadline set yet"
      : window.status === "NOT_OPEN"
        ? window.opensAt
          ? `Opens ${fmtDateTime(window.opensAt, tz)}${window.deadline ? ` · deadline ${fmtDateTime(window.deadline, tz)}` : ""}`
          : "Opens after the season"
        : window.status === "LOCKED"
          ? window.deadline && window.deadline <= now
            ? `Final · deadline was ${fmtDateTime(window.deadline, tz)}`
            : `Final · locked ${window.deadline ? "early " : ""}by the commissioner`
          : "";

  return (
    <div>
      <HashSectionOnLoad />
      {header}

      {/* the window: its state said once (the pill), the when in the sub-line, the deadline countdown at the right */}
      <section aria-label="Keeper window" className="card mb-4 flex items-center gap-3 px-4 py-3">
        {window.status === "LOCKED" ? <Lock className="shrink-0 text-loss" size={20} aria-hidden /> : <CalendarClock className="shrink-0 text-accent" size={20} aria-hidden />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-headline text-ink" title={window.label}>
            Keeper Window
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <Badge variant="status" tone={STATUS_TONE[window.status]}>
              {STATUS_LABEL[window.status]}
            </Badge>
            <span className="min-w-0 truncate text-footnote text-muted" title={windowLine}>
              {windowLine}
            </span>
          </div>
        </div>
        {window.deadline && window.status !== "LOCKED" && (
          <div className="shrink-0 text-right">
            <div className="t-label text-muted">Deadline</div>
            <Countdown to={window.deadline.toISOString()} initialNow={now.getTime()} className="t-figure text-figure-lg text-ink" doneText="now" />
          </div>
        )}
      </section>

      {commishSelects && !isCommish && (
        <Alert tone="info" className="mb-4">
          The commissioner designates keepers in this league — tell them who you want to keep before the deadline.
        </Alert>
      )}
      {commishOverride && managing && (
        <Alert tone="warn" className="mb-4">
          Commissioner override: the window is {window.status === "LOCKED" ? "locked" : "closed"}, changes are audit-logged.
        </Alert>
      )}

      {!team || !view || !p ? (
        <EmptyState title="No Team Selected">{isCommish ? "Pick a team with the selector above." : "You need a team in this league to designate keepers."}</EmptyState>
      ) : (
        <>
          <SummaryStrip
            items={[
              { label: "Expiring", value: expiring.length, sub: `${expiring.filter((r) => r.eligible).length} eligible` },
              {
                label: "Keeping",
                value: view.check.max !== null ? `${view.check.counted}/${view.check.max}` : view.check.counted,
                sub: view.check.min ? `min ${view.check.min}` : "designated",
                tone: view.check.counted ? "brand" : undefined,
                title: k.rookiesCountTowardLimit ? undefined : "Rookie deals don't count toward the limit",
              },
              ...(capOn
                ? [
                    { label: `${nextSeason} Pay`, value: fmtMoney(p.committed), sub: `of ${fmtMoney(p.cap)}`, title: p.deadMoney ? `${fmtMoney(p.deadMoney)} dead money included` : undefined },
                    // over the cap but under a soft-cap limit is allowed: only over the ceiling reads as bad
                    { label: "Space", value: fmtMoney(p.space), sub: p.overCap ? "over the limit" : `${nextSeason} cap`, tone: (p.overCap ? "bad" : p.space < 0 ? undefined : "good") as "bad" | "good" | undefined, title: keeperCapRule(p, settings, now).short },
                  ]
                : []),
            ]}
          />

          {(view.check.errors.length > 0 || view.check.warnings.length > 0) && (
            <div className="mt-4 space-y-2">
              {view.check.errors.map((e) => (
                <Alert key={e} tone="error">
                  {e}
                </Alert>
              ))}
              {view.check.warnings.map((w) => (
                <Alert key={w} tone="warn">
                  {w}
                </Alert>
              ))}
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-6">
              <SectionBar
                id="expiring"
                title="Expiring Contracts"
                value={view.check.max !== null ? <BarCount shown={designated.length} total={view.check.max} /> : undefined}
                info={
                  <p>
                    Tap the circle to keep a player at his keeper salary ({escalationText(k.escalation)}). Undesignated expiring players are released at the rollover
                    {k.releasedPlayersReturnTo === "AUCTION_POOL" ? " and return to the auction pool" : " and become free agents"}.
                    {hasLimit && !k.rookiesCountTowardLimit ? " Rookie deals don't count toward the keeper limit." : ""}
                  </p>
                }
                infoTitle="Keeping Players"
              >
                <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line">
                  <span className="min-w-0 text-footnote text-muted">{settings.contracts.enabled ? `Kept players sign a ${nextSeason} keeper deal.` : "Designate a player to keep him."}</span>
                  {canEdit && designated.length > 0 && <ClearKeepersButton teamId={team.id} />}
                </div>
                {expiring.length ? (
                  <ul>
                    {expiring.map((r) => (
                      <ExpiringRow key={r.playerId} r={r} teamId={team.id} canEdit={canEdit} commish={isCommish} maxYearsKept={k.maxYearsKept} hasLimit={hasLimit} />
                    ))}
                  </ul>
                ) : (
                  <EmptyState variant="row" title="No Expiring Contracts">
                    Every player is under contract for {nextSeason} and rolls over.
                  </EmptyState>
                )}
              </SectionBar>

              {rolling.length > 0 && (
                <SectionBar
                  id="under-contract"
                  title="Under Contract"
                  value={<BarCountWord n={rolling.length} word="Roll Over" />}
                  info={<p>These contracts run past this season, so they carry over{settings.contracts.annualRaisePercent ? ` with a ${settings.contracts.annualRaisePercent}% raise` : ""}. They aren&apos;t keepers.</p>}
                >
                  <ShowMore as="ul" initial={5} moreLabel={`Show All ${rolling.length}`} buttonClassName="border-t-0 border-b">
                    {rolling.map((r) => (
                      <li key={r.playerId} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2">
                        <HeadshotBadge player={{ id: r.player.id, fullName: r.player.fullName, position: r.player.position }} nflTeam={r.player.team} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Link href={`/players/${r.player.id}`} title={r.player.fullName} className="truncate text-headline text-ink hover:underline">
                              {r.player.fullName}
                            </Link>
                            <InjuryLetter status={r.player.injuryStatus} />
                          </span>
                          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                            <PosPill pos={r.player.position} />
                            <span className="shrink-0">{r.player.position === "DEF" ? "" : (r.player.team ?? "FA")}</span>
                            <ContractBadges isRookie={r.isRookieContract} isTagged={r.isFranchiseTagged} years={null} className="shrink-0" />
                            {r.status !== r.statusNext && (
                              <span className="truncate text-warn">
                                {r.status} → {r.statusNext}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="numeral block text-headline text-ink">
                            {r.salaryNext !== r.salary && <span className="font-normal text-muted">${r.salary} → </span>}${r.salaryNext}
                          </span>
                          <span className="numeral block text-footnote text-muted">
                            {r.contractYears - 1} yr{r.contractYears - 1 === 1 ? "" : "s"} left
                          </span>
                        </span>
                      </li>
                    ))}
                  </ShowMore>
                </SectionBar>
              )}
            </div>

            <aside className="min-w-0 space-y-6">
              {capOn && (
                // payroll and space are the KPI strip's: the bar has no value and the meter no caption (I-061)
                <SectionBar id="cap" title={`${nextSeason} Cap`}>
                  <div className="pb-1 pt-3">
                    <PayrollMeter committed={p.committed} cap={p.cap} dead={p.deadMoney} />
                  </div>
                  {/* the lines that make up the payroll: open beside the list (xl), one tap away when stacked */}
                  <div className="mt-2 hidden xl:block">
                    <CapLines p={p} kept={designated.length} settings={settings} />
                  </div>
                  <Collapsible summary={`How ${nextSeason} Pay Adds Up`} className="mt-1 border-b border-line xl:hidden">
                    <CapLines p={p} kept={designated.length} settings={settings} />
                  </Collapsible>
                </SectionBar>
              )}
              <Collapsible variant="bar" summary="Keeper Rules" meta={k.maxKeepers !== null ? <BarTotal label="Max" value={k.maxKeepers} /> : <BarTotal label="Limit" value="None" />} bodyClassName="pt-0">
                <div className="[&>div]:border-b [&>div]:border-line [&>div:last-child]:border-b-0">
                  <StatRow label="Selected by" value={commishSelects ? "The commissioner" : "Each manager"} />
                  <StatRow label="Keeper salary" value={escalationText(k.escalation)} />
                  <StatRow label="Keeper limit" value={`${k.maxKeepers !== null ? `${k.maxKeepers} max` : "No limit"}${k.minKeepers ? ` · ${k.minKeepers} min` : ""}`} />
                  <StatRow label="Rookie contracts" value={k.rookiesCountTowardLimit ? "Count toward the limit" : "Don't count"} />
                  <StatRow label="Times kept" value={k.maxYearsKept !== null ? k.maxYearsKept : "Unlimited"} />
                  <StatRow label="Players on IR" value={k.allowKeepingIR ? "Can be kept" : "Can't be kept"} />
                  {capOn && <StatRow label="Cap compliance" value={<span className="whitespace-normal">{keeperCapRule(p, settings, now).rule}</span>} />}
                  <StatRow label="Released players" value={k.releasedPlayersReturnTo === "AUCTION_POOL" ? "Return to the auction pool" : "Become free agents"} />
                  <StatRow label="Deadline" value={window.deadline ? fmtDateTime(window.deadline, tz, { year: true }) : "Not set"} />
                </div>
              </Collapsible>
            </aside>
          </div>
        </>
      )}

      <SectionBar
        id="league"
        className="mt-6"
        title={`League Keepers ${nextSeason}`}
        value={<BarTotal label="Status" value={showLeague ? (window.status === "LOCKED" ? "Final" : "Commissioner View") : "Hidden"} />}
      >
        {!showLeague ? (
          <p className="flex min-h-12 items-center gap-2 border-b border-line text-callout text-muted">
            <Lock size={15} className="shrink-0" aria-hidden /> Revealed when the deadline passes{window.deadline ? ` (${fmtDateTime(window.deadline, tz)})` : ""}.
          </p>
        ) : (
          <>
            <Note className="border-b border-line">{window.status === "LOCKED" ? "Designations are locked." : "Revealed to everyone at the deadline."}</Note>
            {leagueKeepers.length === 0 ? (
              <Note>No keepers designated yet.</Note>
            ) : (
              <div className="grid sm:grid-cols-2 sm:gap-x-6 xl:grid-cols-3">
                {teams.map((t) => {
                  const list = byTeam.get(t.id) ?? [];
                  const total = list.reduce((a, d) => a + d.keeperSalary, 0);
                  return (
                    <div key={t.id} className="border-b border-line py-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <Link href={t.id === myTeam?.id ? "/team" : `/teams/${t.id}`} className="flex min-h-8 min-w-0 items-center gap-2 hover:underline">
                          <TeamLogo team={t} size={24} />
                          <TeamName team={t} className="text-headline text-ink" />
                          {t.id === myTeam?.id && <YouTag className="ml-0" />}
                        </Link>
                        <span className="numeral shrink-0 text-footnote text-muted">
                          {list.length} · {fmtMoney(total)}
                        </span>
                      </div>
                      {list.length ? (
                        <ul className="text-callout">
                          {list.map((d) => (
                            <li key={d.id} className="flex min-h-8 items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <PosPill pos={d.player.position} />
                                <Link href={`/players/${d.player.id}`} title={d.player.fullName} className="truncate text-ink hover:underline">
                                  {d.player.fullName}
                                </Link>
                                <InjuryLetter status={d.player.injuryStatus} />
                              </span>
                              <span className="numeral shrink-0 text-footnote text-muted">
                                ${d.currentSalary} → <b className="font-bold text-ink">${d.keeperSalary}</b>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-footnote text-muted">No keepers</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </SectionBar>
    </div>
  );
}

/** The lines that make up next season's payroll (under contract, keepers, dead money, cap, soft-cap limit, space). */
function CapLines({ p, kept, settings }: { p: CapProjection; kept: number; settings: LeagueSettings }) {
  return (
    <div className="[&>div]:border-b [&>div]:border-line [&>div:last-child]:border-b-0">
      <StatRow label="Under contract" value={fmtMoney(p.rows.filter((r) => r.outcome === "ROLLS").reduce((a, r) => a + r.capHitNext, 0))} />
      <StatRow label={`Keepers (${kept})`} value={fmtMoney(p.rows.filter((r) => r.outcome === "KEPT").reduce((a, r) => a + r.capHitNext, 0))} />
      <StatRow label="Dead money" value={fmtMoney(p.deadMoney)} tone={p.deadMoney ? "bad" : undefined} />
      <StatRow label="Cap" value={fmtMoney(p.cap)} sub={settings.salaryCap.annualCapIncrease ? `+${fmtMoney(settings.salaryCap.annualCapIncrease)} a year` : undefined} />
      {p.limit !== null && p.limit !== p.cap && <StatRow label="Soft-cap limit" value={fmtMoney(p.limit)} tone={p.overCap ? "bad" : undefined} />}
      <StatRow label="Space" value={fmtMoney(p.space)} tone={p.overCap ? "bad" : p.space < 0 ? undefined : "good"} strong />
    </div>
  );
}

/** One expiring contract: 44px keep toggle · headshot · name / position + team + badges / note · now → keeper salary. */
function ExpiringRow({ r, teamId, canEdit, commish, maxYearsKept, hasLimit }: { r: KeeperRow; teamId: string; canEdit: boolean; commish: boolean; maxYearsKept: number | null; hasLimit: boolean }) {
  const inc = r.keeperSalary - r.salary;
  const disabled = !canEdit || (!r.eligible && !commish && !r.designated) || (r.designationStatus === "LOCKED" && !commish);
  const note = !r.eligible
    ? { text: r.reason ?? "Not eligible", cls: "text-loss" }
    : r.designated
      ? { text: `Kept at $${r.keeperSalary} for ${r.keeperYears} yr${r.keeperYears === 1 ? "" : "s"}`, cls: "text-win" }
      : !r.countsTowardLimit && hasLimit
        ? { text: "Rookie deal · doesn't count toward the limit", cls: "text-muted" }
        : null;
  return (
    <li className={cn("flex min-h-[68px] items-center gap-3 border-b border-line py-2.5", !r.eligible && !r.designated && "opacity-80")}>
      <span className="flex w-11 shrink-0 flex-col items-center">
        <KeeperToggle teamId={teamId} playerId={r.playerId} playerName={r.player.fullName} checked={r.designated} disabled={disabled} title={r.reason ?? undefined} />
        {r.designationStatus === "LOCKED" && (
          <span className="text-muted" title="Locked at the deadline">
            <Lock size={11} aria-label="Locked" />
          </span>
        )}
      </span>
      <HeadshotBadge player={{ id: r.player.id, fullName: r.player.fullName, position: r.player.position }} nflTeam={r.player.team} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link href={`/players/${r.player.id}`} title={r.player.fullName} className="truncate text-headline text-ink hover:underline">
            {r.player.fullName}
          </Link>
          <InjuryLetter status={r.player.injuryStatus} />
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
          <PosPill pos={r.player.position} />
          <span className="shrink-0">{r.player.position === "DEF" ? "" : (r.player.team ?? "FA")}</span>
          {r.status !== "ACTIVE" && (
            <Badge variant="status" tone={r.status === "IR" ? "loss" : "warn"}>
              {r.status === "TAXI" ? "Taxi" : r.status}
            </Badge>
          )}
          {/* the same contract tags as Contracts & Cap; EXP is the section's own title here */}
          <ContractBadges isRookie={r.isRookieContract} isTagged={r.isFranchiseTagged} years={null} className="shrink-0" />
          {r.keeperCount > 0 && (
            <span className="numeral truncate">
              kept {r.keeperCount}
              {maxYearsKept !== null ? `/${maxYearsKept}` : "×"}
            </span>
          )}
        </span>
        {note && (
          <span className={cn("mt-0.5 block truncate text-footnote", note.cls)} title={note.text}>
            {note.text}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="numeral block text-callout text-ink">
          <span className="text-muted">${r.salary} →</span> <b className="font-bold">${r.keeperSalary}</b>
        </span>
        <span className="numeral block text-footnote text-muted">
          {inc > 0 && <span className="text-loss">+{inc} · </span>}
          {r.keeperYears} yr{r.keeperYears === 1 ? "" : "s"}
        </span>
      </span>
    </li>
  );
}
