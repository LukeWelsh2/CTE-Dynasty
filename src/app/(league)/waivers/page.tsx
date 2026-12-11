// Waivers & Budget (v4) — "When do waivers run, what am I claiming, who has budget left, and who's first in line?"
// Large title (+ the commissioner's Process Now) → Transactions | Waivers & Budget → KPI trio (next run countdown ·
// my waiver budget · my priority) → Your Claims (re-rank, bid, drop, cancel) → On Waivers Now → Recent Results
// (#results; bids shown per settings.waivers.revealBids) → Waiver Budget per team (#budget) → Waiver Order (#order,
// only when the order decides claims) → the rules behind a bar. Phones read top to bottom in that order; from lg the
// lists sit in two columns. Stored "FAB" words are shown as "waiver budget" (budgetWords); nothing stored changes.
import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, ShieldCheck } from "lucide-react";
import { getLeagueContext } from "@/lib/league";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import { ClaimsSection } from "@/components/moves/claims-section";
import { PlayerDataRow } from "@/components/players/player-row";
import { PlayerCardButton } from "@/components/players/player-card";
import { ActionButton, ShowMore } from "@/components/ui/client";
import { Badge, BarTotal, ButtonLink, Collapsible, EmptyRow, PageHeader, RankBar, SectionBar, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { Countdown, LiveRefresh } from "@/components/waivers/countdown";
import { MoneyChip, RuleLine, TxNav } from "@/components/waivers/bits";
import { loadClaimsPanel, loadFabTable, loadPlayersOnWaivers, loadRecentResults, type FabRow, type RecentRun } from "@/lib/waivers/data";
import { getLastRun } from "@/lib/waivers/process";
import { playerRowsFor } from "@/lib/players/search";
import { processWaiversNowAction } from "@/lib/waivers/actions";
import { TIEBREAKER_LABEL, bidVisible, sortSoonestToClear, waiverContractYears, waiverMinBid, waiverOrderRelevant } from "@/lib/waivers/logic";
import { budgetSpentLine, daysLabel, fmtDateTime, hourLabel, relative, runShort, tzAbbrev, waiverHeaderLine } from "@/lib/waivers/format";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { cn, fmtMoney, ordinal } from "@/lib/utils";

export const metadata: Metadata = { title: "Waivers & Budget" };

const TYPE_LABEL = { FAB: "Blind bidding with a waiver budget", PRIORITY: "Waiver priority", FREE_FOR_ALL: "Free for all" } as const;
const REVEAL_NOTE = {
  ALL_BIDS: "Every bid is revealed once a run is processed",
  WINNING_ONLY: "Winning bids are revealed after each run; losing bids stay private",
  NONE: "Bids stay private: you only see your own",
} as const;

type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;
/** teamId → the manager's first name (loadManagerFirstNames): the plain "Avery - Gridiron Gang" of a title attribute */
type FirstNames = Record<string, string>;
/** how many waiver runs Recent Results shows */
const RECENT_RUNS = 6;

export default async function WaiversPage() {
  const ctx = await getLeagueContext();
  const { league, settings, myTeam, season } = ctx;
  const w = settings.waivers;
  const tz = settings.general.timezone;
  const fab = w.type === "FAB";
  const now = new Date();
  const nextRun = nextWaiverRun(settings, now);
  const [panel, fabRows, onWaivers, runs, lastRun, firstNames] = await Promise.all([
    loadClaimsPanel(ctx),
    loadFabTable(league.id, season),
    loadPlayersOnWaivers(league.id, now),
    loadRecentResults(league.id, { runs: RECENT_RUNS }),
    getLastRun(league.id),
    loadManagerFirstNames(league.id),
  ]);
  const wire = sortSoonestToClear(onWaivers, (o) => o.clearsAt, (o) => o.player.fullName);
  const wireRows = wire.length ? await playerRowsFor(ctx, wire.map((o) => o.player.id)) : [];
  const wireBy = new Map(wire.map((o) => [o.player.id, o]));
  const teamCount = fabRows.length;
  const orderRelevant = waiverOrderRelevant(settings);
  const myRow = myTeam ? fabRows.find((r) => r.team.id === myTeam.id) : undefined;
  const priority = panel?.waiverPriority ?? myRow?.waiverPriority ?? null;
  const headLine = waiverHeaderLine({ priority, relevant: orderRelevant, nextRun, tz });
  const lastAt = lastRun?.at ?? runs[0]?.at ?? null;
  const lastLine = lastRun
    ? `Last run ${relative(lastRun.at, now.getTime())} · ${lastRun.awarded} won · ${lastRun.lost} lost · ${lastRun.invalid} invalid${lastRun.manual ? " · by commissioner" : ""}`
    : lastAt
      ? `Last run ${relative(lastAt, now.getTime())}`
      : "No runs yet";

  return (
    <div>
      <LiveRefresh leagueId={league.id} types={["waivers.processed", "transaction"]} />
      <PageHeader
        title={fab ? "Waivers & Budget" : "Waivers"}
        subtitle={headLine.full}
        actions={
          <>
            <ButtonLink href="/moves?seg=waivers" variant="secondary" size="sm">
              Free Agents
            </ButtonLink>
            {ctx.isCommish && (
              <ActionButton action={processWaiversNowAction} variant="primary" size="sm" confirm="Process every pending claim that is due by the next scheduled run now?">
                <Gavel size={15} aria-hidden /> Process Now
              </ActionButton>
            )}
          </>
        }
      />
      <TxNav active="waivers" />

      <SummaryStrip
        items={[
          {
            label: "Next Run",
            value: nextRun ? <Countdown to={nextRun.toISOString()} initialNow={now.getTime()} doneText="processing…" /> : "—",
            sub: nextRun ? (runShort(nextRun, tz) ?? "") : "No days set",
            title: nextRun ? `Waivers run ${daysLabel(w.processDays)} at ${hourLabel(w.processHour)} ${tzAbbrev(tz)}` : undefined,
          },
          fab
            ? {
                label: "Waiver Budget",
                value: myTeam && panel && !panel.budgetUnknown ? fmtMoney(panel.balance) : "—",
                sub: panel?.budgetUnknown ? "not set yet" : `of ${fmtMoney(myRow ? myRow.budget + myRow.tradeIn - myRow.tradeOut + myRow.adjustments : w.faabBudget)}`,
                tone: myTeam && panel && !panel.budgetUnknown && panel.balance <= 0 ? "bad" : undefined,
                href: myTeam ? `/waivers/fab/${myTeam.id}` : undefined,
                title: w.faabRollover ? "Unused budget rolls over" : undefined,
              }
            : { label: "Type", value: w.type === "PRIORITY" ? "Priority" : "FFA", sub: w.priorityType === "ROLLING" ? "rolling" : "resets weekly" },
          {
            label: "Priority",
            value: priority ? ordinal(priority) : "—",
            sub: orderRelevant ? `of ${teamCount}` : TIEBREAKER_LABEL[w.tiebreaker],
            title: orderRelevant && fab ? "Breaks tied bids" : undefined,
            href: orderRelevant ? "#order" : undefined,
          },
        ]}
      />

      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        <div className="contents lg:block lg:min-w-0 lg:space-y-6">
          {panel && <ClaimsSection data={panel} season={season} className="order-1 lg:order-none" />}
          <ResultsSection ctx={ctx} runs={runs} lastLine={lastLine} nextRun={nextRun} firstNames={firstNames} className="order-3 lg:order-none" />
        </div>

        <div className="contents lg:block lg:min-w-0 lg:space-y-6">
          <SectionBar
            id="on-waivers"
            className="order-2 lg:order-none"
            title="On Waivers Now"
            value={wire.length ? <BarTotal label="Players" value={wire.length} /> : null}
            info={<p>Players dropped in the last {w.waiverPeriodHours} hours, soonest to clear first. Tap the ⊕ to claim one{fab ? " with a bid" : ""}; the claim runs with the next waiver run.</p>}
            infoTitle="On Waivers Now"
          >
            {wireRows.length ? (
              <ShowMore initial={5} moreLabel={wireRows.length > 5 ? `Show ${wireRows.length - 5} More` : undefined}>
                {wireRows.map((r) => {
                  const o = wireBy.get(r.id);
                  return (
                    <PlayerDataRow
                      key={r.id}
                      row={r}
                      lead="acquire"
                      bleed
                      rowKey={`ow-${r.id}`}
                      cols={[]}
                      line3={
                        <span className="truncate text-muted">
                          {o?.droppedBy ? `Dropped by ${o.droppedBy.abbrev} · ` : ""}clears {o ? fmtDateTime(o.clearsAt, tz) : "soon"}
                        </span>
                      }
                    />
                  );
                })}
              </ShowMore>
            ) : (
              <EmptyRow icon={<Icon name="clock" size={20} />} title="Nobody on Waivers" sub={`Dropped players wait here for ${w.waiverPeriodHours} hours.`} />
            )}
          </SectionBar>

          {fab && (
            <BudgetSection
              rows={fabRows}
              myTeamId={myTeam?.id ?? null}
              season={season}
              budget={w.faabBudget}
              tradable={w.faabTradable && settings.trades.allowFaabTrading}
              firstNames={firstNames}
              className="order-4 lg:order-none"
            />
          )}

          {orderRelevant && <OrderSection rows={fabRows} myTeamId={myTeam?.id ?? null} fab={fab} budget={w.faabBudget} rolling={w.priorityType === "ROLLING"} className="order-5 lg:order-none" />}

          <section className="order-6 lg:order-none">
            <Collapsible variant="bar" summary="How Waivers Work" meta={fab ? "Budget" : TYPE_LABEL[w.type]}>
              <dl>
                <RuleLine label="Type">{TYPE_LABEL[w.type]}</RuleLine>
                <RuleLine label="Processing">
                  {daysLabel(w.processDays)} · {hourLabel(w.processHour)} {tzAbbrev(tz)}
                </RuleLine>
                <RuleLine label="Waiver period">{w.waiverPeriodHours} hours after a drop</RuleLine>
                {w.lockPlayersAfterGameStart && <RuleLine label="Game lock">Free agents lock at kickoff until the next run</RuleLine>}
                {fab && (
                  <>
                    <RuleLine label="Minimum bid">${waiverMinBid(settings)}</RuleLine>
                    <RuleLine label="Tied bids">{TIEBREAKER_LABEL[w.tiebreaker]}</RuleLine>
                    {w.faabRollover && <RuleLine label="Rollover">Unused budget rolls over</RuleLine>}
                  </>
                )}
                <RuleLine label="Signing salary">
                  {w.salaryEqualsBid && fab ? `Winning bid${w.salaryMultiplier !== 1 ? ` × ${w.salaryMultiplier}` : ""} (min $${settings.salaryCap.minSalary})` : `$${settings.salaryCap.minSalary} (league minimum)`}
                </RuleLine>
                <RuleLine label="Contract">
                  {waiverContractYears(settings)} year{waiverContractYears(settings) === 1 ? "" : "s"}
                </RuleLine>
                {(w.maxAcquisitionsPerWeek !== null || w.maxAcquisitionsPerSeason !== null) && (
                  <RuleLine label="Acquisition limits">
                    {[w.maxAcquisitionsPerWeek !== null ? `${w.maxAcquisitionsPerWeek}/week` : null, w.maxAcquisitionsPerSeason !== null ? `${w.maxAcquisitionsPerSeason}/season` : null].filter(Boolean).join(" · ")}
                  </RuleLine>
                )}
                <RuleLine label="After waivers">{w.continuousFreeAgency ? "Free agent (first come, first served)" : "Claims only"}</RuleLine>
              </dl>
              <p className="mt-2 flex items-start gap-2 pb-2 text-footnote text-muted">
                <ShieldCheck size={15} className="mt-px shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />
                <span>
                  {fab ? "Highest valid bid wins each player." : "Highest waiver priority wins each player."} Each claim is re-checked when it runs: {fab ? "waiver budget, " : ""}roster room after the drop, cap
                  space and limits. The full rulebook is on{" "}
                  <Link href="/rules" className="text-brand-600 hover:underline dark:text-brand-400">
                    Rules
                  </Link>
                  .
                </span>
              </p>
            </Collapsible>
          </section>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── Recent Results (#results) ─────────────────────────────

function ResultsSection({ ctx, runs, lastLine, nextRun, firstNames, className }: { ctx: Ctx; runs: RecentRun[]; lastLine: string; nextRun: Date | null; firstNames: FirstNames; className?: string }) {
  const { settings, myTeam } = ctx;
  const w = settings.waivers;
  const fab = w.type === "FAB";
  const tz = settings.general.timezone;
  const canSee = (teamId: string, won: boolean) => bidVisible(settings, { teamId, won }, { teamId: myTeam?.id ?? null, isCommish: ctx.isCommish });
  return (
    <SectionBar
      id="results"
      className={className}
      title="Recent Results"
      value={runs.length ? <BarTotal label={runs.length >= RECENT_RUNS ? "Latest Runs" : "Runs"} value={runs.length} /> : null}
      info={<p>{!fab ? "Claims are decided by waiver priority." : `${REVEAL_NOTE[w.revealBids ?? "ALL_BIDS"]}.`} The newest run is first.</p>}
      infoTitle="Recent Results"
    >
      <p className="border-b border-line py-2 text-footnote text-muted">{lastLine}</p>
      {runs.length ? (
        <ShowMore initial={3} moreLabel={runs.length > 3 ? "Show Older Runs" : undefined}>
          {runs.map((run) => (
            <section key={run.at.toISOString()} aria-label={`Waiver run ${fmtDateTime(run.at, tz)}`} className="border-b border-line last:border-b-0">
              <h3 className="flex min-h-9 items-center justify-between gap-2 border-b border-line pt-3 pb-1.5">
                <span className="truncate text-footnote font-bold text-ink">{fmtDateTime(run.at, tz)}</span>
                <span className="shrink-0 text-footnote text-muted">
                  {run.players.filter((p) => p.winner).length} awarded · {run.total} claim{run.total === 1 ? "" : "s"}
                </span>
              </h3>
              <ul>
                {run.players.map((p) => {
                  const player = p.winner?.addPlayer ?? p.others[0]?.addPlayer;
                  if (!player) return null;
                  return (
                    <li key={p.playerId} data-row={`result-${p.playerId}`} className="border-b border-line py-2.5 last:border-b-0">
                      <div className="flex min-h-10 items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <PlayerCardButton playerId={player.id} playerName={player.fullName} className="min-h-6 min-w-0 shrink rounded-md text-left">
                              <span title={player.fullName} className="block truncate text-headline text-ink">
                                {player.fullName}
                              </span>
                            </PlayerCardButton>
                            <InjuryLetter status={player.injuryStatus} />
                          </div>
                          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                            <PosPill pos={player.position} />
                            <span className="min-w-0 truncate">
                              {player.team ?? "FA"}
                              {p.winner?.dropPlayer ? ` · dropped ${p.winner.dropPlayer.fullName}` : ""}
                            </span>
                          </div>
                        </div>
                        {p.winner ? (
                          <span className="flex shrink-0 flex-col items-end gap-0.5">
                            <span className="flex max-w-[11.5rem] items-center gap-1.5 sm:max-w-[16rem]">
                              <TeamLogo team={p.winner.team} size={20} />
                              <TeamName
                                team={p.winner.team}
                                className={cn("text-callout", p.winner.teamId === myTeam?.id ? "font-bold text-ink" : "text-ink")}
                                title={teamLabel(p.winner.team.name, firstNames[p.winner.team.id])}
                              />
                              {p.winner.teamId === myTeam?.id && <YouTag className="ml-0" />}
                            </span>
                            {fab && canSee(p.winner.teamId, true) && <MoneyChip amount={p.winner.bidAmount} kind="fab" />}
                          </span>
                        ) : (
                          <Badge tone="neutral">Not Awarded</Badge>
                        )}
                      </div>
                      {p.others.length > 0 && (
                        <ul className="mt-1.5 space-y-1 text-footnote">
                          {p.others.map((o) => (
                            <li key={o.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <Badge tone={o.status === "LOST" ? "neutral" : "amber"}>{o.status === "LOST" ? "Lost" : "Invalid"}</Badge>
                              <TeamName team={o.team} className={cn(o.teamId === myTeam?.id ? "font-bold text-ink" : "text-muted")} />
                              {fab && canSee(o.teamId, false) && <span className="numeral text-ink">${o.bidAmount}</span>}
                              {o.resultNote && <span className="text-muted">— {budgetWords(o.resultNote)}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </ShowMore>
      ) : (
        <EmptyRow icon={<Icon name="clock" size={20} />} title="No Waiver Runs Yet" sub={nextRun ? `Next run ${fmtDateTime(nextRun, tz)}.` : "Results show here after each run."} />
      )}
    </SectionBar>
  );
}

// ───────────────────────────── Waiver Budget per team (#budget) ─────────────────────────────

function BudgetSection({
  rows,
  myTeamId,
  season,
  budget,
  tradable,
  firstNames,
  className,
}: {
  rows: FabRow[];
  myTeamId: string | null;
  season: number;
  budget: number;
  tradable: boolean;
  firstNames: FirstNames;
  className?: string;
}) {
  const maxBudget = Math.max(1, ...rows.map((r) => Math.max(r.budget, r.remaining)));
  const sorted = [...rows].sort((a, b) => Number(a.unknown) - Number(b.unknown) || b.remaining - a.remaining || a.team.name.localeCompare(b.team.name));
  return (
    <SectionBar
      id="budget"
      className={className}
      title="Waiver Budget"
      value={<BarTotal label={`${season}`} value={`${fmtMoney(budget)} each`} />}
      info={
        <p>
          What each team has left to bid this season{tradable ? " (budget can be traded)" : ""}. Balances come from the budget ledger: the season budget, waiver wins, trades and commissioner changes. Tap a
          team for its full ledger. An asterisk means the stored balance differs from the ledger.
        </p>
      }
      infoTitle="Waiver Budget"
    >
      <ShowMore as="ul" initial={5} moreLabel={sorted.length > 5 ? `Show All ${sorted.length} Teams` : undefined} className="divide-y divide-line">
          {sorted.map((r, i) => {
            const net = r.tradeIn - r.tradeOut;
            const bits = [r.spent ? `$${r.spent} spent` : null, r.claimsWon ? `${r.claimsWon} won` : null, net ? `trades ${net > 0 ? "+" : "−"}$${Math.abs(net)}` : null, r.adjustments ? `adjusted ${r.adjustments > 0 ? "+" : "−"}$${Math.abs(r.adjustments)}` : null].filter(Boolean);
            const label = teamLabel(r.team.name, firstNames[r.team.id]);
            return (
              <RankBar
                key={r.team.id}
                className="px-0"
                rank={i + 1}
                leading={<TeamLogo team={r.team} size={28} />}
                title={<TeamName team={r.team} />}
                titleText={bits.length ? `${label} · ${bits.join(" · ")}` : label}
                value={r.unknown ? 0 : Math.max(0, r.remaining)}
                max={maxBudget}
                display={
                  r.unknown ? (
                    <span title="Remaining budget not set since the league moved here">—</span>
                  ) : (
                    <span className={r.remaining <= 0 ? "text-loss" : undefined} title={r.remaining !== r.cached ? `Stored balance $${r.cached} differs from the ledger` : undefined}>
                      ${r.remaining}
                      {r.remaining !== r.cached && <span className="text-warn">*</span>}
                    </span>
                  )
                }
                valueSub={r.unknown ? "not set" : r.spent ? `$${r.spent} spent` : `of $${r.budget}`}
                mine={r.team.id === myTeamId}
                href={`/waivers/fab/${r.team.id}`}
              />
            );
          })}
      </ShowMore>
    </SectionBar>
  );
}

// ───────────────────────────── Waiver Order (#order) ─────────────────────────────

function OrderSection({ rows, myTeamId, fab, budget, rolling, className }: { rows: FabRow[]; myTeamId: string | null; fab: boolean; budget: number; rolling: boolean; className?: string }) {
  const sorted = [...rows].sort((a, b) => a.waiverPriority - b.waiverPriority || a.team.name.localeCompare(b.team.name));
  return (
    <SectionBar
      id="order"
      className={className}
      title="Waiver Order"
      value={fab ? <BarTotal label="Start" value={fmtMoney(budget)} /> : null}
      info={
        <p>
          {rolling
            ? fab
              ? "Rolling: the order breaks tied bids, and a team that wins a tie moves to the back."
              : "Rolling: the team highest in the order wins a claim, then moves to the back."
            : "Resets after every run, worst record first."}{" "}
          Tap a team for its budget ledger.
        </p>
      }
      infoTitle="Waiver Order"
    >
      <ol aria-label="Waiver order">
        {sorted.map((r) => {
          const mine = r.team.id === myTeamId;
          return (
            <li key={r.team.id} data-row={`order-${r.team.id}`}>
              <Link
                href={`/waivers/fab/${r.team.id}`}
                className="-mx-4 flex min-h-16 items-center gap-2.5 px-4 transition-colors duration-press active:bg-pressed active:duration-0 sm:mx-0 sm:px-0 [@media(hover:hover)]:hover:bg-sunken"
              >
                <span className="numeral w-5 shrink-0 text-right text-headline text-muted">{r.waiverPriority}</span>
                <TeamLogo team={r.team} size={32} />
                <span className="flex min-h-16 min-w-0 flex-1 items-center gap-1 border-b border-line">
                  <span className="min-w-0 flex-1 py-2">
                    <span className="flex min-w-0 items-center">
                      <TeamName team={r.team} className={cn("text-headline text-ink", mine && "font-bold")} />
                      {mine && <YouTag />}
                    </span>
                    <span className="block truncate text-footnote text-muted" title={fab ? budgetSpentLine(r) : undefined}>
                      {fab ? budgetSpentLine(r) : `${r.claimsWon} claim${r.claimsWon === 1 ? "" : "s"} won this season`}
                    </span>
                  </span>
                  {fab && <RosterStat label="Left" value={r.unknown ? "—" : fmtMoney(r.remaining)} tone={!r.unknown && r.remaining <= 0 ? "bad" : undefined} />}
                  <RosterStat label="Won" value={r.claimsWon} />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </SectionBar>
  );
}
