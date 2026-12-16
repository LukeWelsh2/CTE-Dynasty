// Waivers & Budget (Press Box) — "When do waivers run, how did the last runs go, who has budget left, and who's first
// in line?" Large title (+ Free Agents and the commissioner's Process Now; no kicker: the KPI trio carries the next run
// and the priority, I-148) → KPI trio (next run countdown · my waiver budget · my priority) → one pointer to Moves ›
// Waivers, where my pending claims and the players on waivers now live (I-079) → Recent Results (#results; bids shown
// per settings.waivers.revealBids) → Waiver Order (#order; with a budget each row also carries the team's budget, so
// the #budget anchor lands here too, I-083) or, when the order decides nothing, Waiver Budget (#budget) → the rules
// behind a bar → one pointer to the Transaction Log (I-030). From lg the lists sit in two columns. Stored "FAB" words
// are shown as "waiver budget" (budgetWords); nothing stored changes.
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Gavel, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import { PlayerCardButton } from "@/components/players/player-card";
import { ActionButton, ShowMore } from "@/components/ui/client";
import { Badge, BarTotal, ButtonCard, ButtonLink, Collapsible, EmptyRow, PageHeader, RankBar, SectionBar, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { Countdown, LiveRefresh } from "@/components/waivers/countdown";
import { MoneyChip, RuleLine } from "@/components/waivers/bits";
import { loadFabTable, loadPlayersOnWaivers, loadRecentResults, type FabRow, type RecentRun } from "@/lib/waivers/data";
import { getLastRun } from "@/lib/waivers/process";
import { processWaiversNowAction } from "@/lib/waivers/actions";
import { TIEBREAKER_LABEL, bidVisible, waiverContractYears, waiverMinBid, waiverOrderRelevant } from "@/lib/waivers/logic";
import { budgetSpentLine, daysLabel, fmtDateTime, hourLabel, relative, runShort, tzAbbrev } from "@/lib/waivers/format";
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
  const [fabRows, onWaivers, pending, runs, lastRun, firstNames] = await Promise.all([
    loadFabTable(league.id, season),
    loadPlayersOnWaivers(league.id, now),
    // my pending claims: edited on Moves › Waivers (Your Claims), counted in the pointer here
    myTeam ? db.waiverClaim.count({ where: { teamId: myTeam.id, status: "PENDING" } }) : Promise.resolve(0),
    loadRecentResults(league.id, { runs: RECENT_RUNS }),
    getLastRun(league.id),
    loadManagerFirstNames(league.id),
  ]);
  const teamCount = fabRows.length;
  const orderRelevant = waiverOrderRelevant(settings);
  const myRow = myTeam ? fabRows.find((r) => r.team.id === myTeam.id) : undefined;
  const priority = myRow?.waiverPriority ?? null;
  const wire = onWaivers.length;
  const wireWords = wire ? `${wire} player${wire === 1 ? "" : "s"} on waivers now` : "nobody on waivers now";
  const tradable = w.faabTradable && settings.trades.allowFaabTrading;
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
        kicker={`${season} Season`}
        title={fab ? "Waivers & Budget" : "Waivers"}
        shortTitle="Waivers"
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

      <SummaryStrip
        items={[
          {
            label: "Next Run",
            value: nextRun ? <Countdown to={nextRun.toISOString()} initialNow={now.getTime()} doneText="processing…" /> : "—",
            sub: nextRun ? (runShort(nextRun, tz) ?? "") : "No days set",
            title: nextRun ? `Waivers run ${daysLabel(w.processDays)} at ${hourLabel(w.processHour)} ${tzAbbrev(tz)}` : undefined,
            // a live duration ("4d 10h 3m") the strip can't measure: step the figures down on phones so it fits
            size: "fit",
          },
          fab
            ? {
                label: "Waiver Budget",
                value: myRow && !myRow.unknown ? fmtMoney(myRow.cached) : "—",
                // the season budget is the Waiver Order bar's value: the sub-line says what is spent (FF-17)
                sub: myRow?.unknown ? "not set yet" : myRow ? `${fmtMoney(myRow.spent)} spent` : `of ${fmtMoney(w.faabBudget)}`,
                tone: myRow && !myRow.unknown && myRow.cached <= 0 ? "bad" : undefined,
                href: myTeam ? `/waivers/fab/${myTeam.id}` : undefined,
                title:
                  myRow && !myRow.unknown
                    ? `Left of ${fmtMoney(myRow.budget + myRow.tradeIn - myRow.tradeOut + myRow.adjustments)}${w.faabRollover ? "; unused budget rolls over" : ""}`
                    : w.faabRollover
                      ? "Unused budget rolls over"
                      : undefined,
              }
            : w.type === "PRIORITY"
              ? { label: "Type", value: "Priority", sub: w.priorityType === "ROLLING" ? "rolling" : "resets weekly" }
              : { label: "Type", value: "Open", sub: "first come, first served" },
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
        <div className="min-w-0 space-y-6">
          {/* Your Claims and On Waivers Now live on Moves › Waivers (I-079): one pointer row here */}
          {myTeam ? (
            <ButtonCard
              href={pending > 0 || wire === 0 ? "/moves" : "/moves#on-waivers"}
              icon={<ClipboardList aria-hidden />}
              title="Your Claims"
              subtitle={`${pending > 0 ? `${pending} pending` : "None pending"} · ${wireWords}`}
            />
          ) : (
            <ButtonCard href="/moves#on-waivers" icon={<Icon name="clock" size={20} />} title="On Waivers Now" subtitle={wire ? `${wire} player${wire === 1 ? "" : "s"}, soonest to clear first` : "Nobody right now"} />
          )}
          <ResultsSection ctx={ctx} runs={runs} lastLine={lastLine} nextRun={nextRun} firstNames={firstNames} />
        </div>

        <div className="min-w-0 space-y-6">
          {orderRelevant ? (
            // with a budget, each order row carries the team's budget too, so #budget lands on this section (I-083)
            <div id={fab ? "budget" : undefined} className="scroll-mt-3">
              <OrderSection rows={fabRows} myTeamId={myTeam?.id ?? null} fab={fab} budget={w.faabBudget} season={season} tradable={tradable} rolling={w.priorityType === "ROLLING"} />
            </div>
          ) : (
            fab && <BudgetSection rows={fabRows} myTeamId={myTeam?.id ?? null} season={season} budget={w.faabBudget} tradable={tradable} firstNames={firstNames} />
          )}

          <section>
            <Collapsible variant="bar" summary="How Waivers Work" meta={<BarTotal label="Type" value={fab ? "Budget" : TYPE_LABEL[w.type]} />}>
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
                <ShieldCheck size={15} className="mt-px shrink-0 text-accent" aria-hidden />
                <span>
                  {fab ? "Highest valid bid wins each player." : "Highest waiver priority wins each player."} Each claim is re-checked when it runs: {fab ? "waiver budget, " : ""}roster room after the drop, cap
                  space and limits. The full rulebook is on{" "}
                  <Link href="/rules" className="text-accent hover:underline">
                    Rules
                  </Link>
                  .
                </span>
              </p>
            </Collapsible>
          </section>

          {/* the sibling page, one row (TxNav before, I-030) */}
          <ButtonCard href="/transactions" icon={<Icon name="newsDoc" size={20} />} title="Transaction Log" subtitle="Every add, drop, claim and trade in the league" />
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
                              <TeamLogo team={p.winner.team} size={24} />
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
      value={<BarTotal label={`${season} Budget`} value={fmtMoney(budget)} />}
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
                leading={<TeamLogo team={r.team} size={32} />}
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

/** The waiver order. With a waiver budget it is also every team's budget (I-083): Left (an asterisk when the stored
 *  balance differs from the ledger), the spent / trade / adjustment line and claims won, with the season budget once in
 *  the bar value. */
function OrderSection({
  rows,
  myTeamId,
  fab,
  budget,
  season,
  tradable,
  rolling,
  className,
}: {
  rows: FabRow[];
  myTeamId: string | null;
  fab: boolean;
  budget: number;
  season: number;
  tradable: boolean;
  rolling: boolean;
  className?: string;
}) {
  const sorted = [...rows].sort((a, b) => a.waiverPriority - b.waiverPriority || a.team.name.localeCompare(b.team.name));
  return (
    <SectionBar
      id="order"
      className={className}
      title="Waiver Order"
      value={fab ? <BarTotal label={`${season} Budget`} value={fmtMoney(budget)} /> : null}
      info={
        <>
          <p>
            {rolling
              ? fab
                ? "Rolling: the order breaks tied bids, and a team that wins a tie moves to the back."
                : "Rolling: the team highest in the order wins a claim, then moves to the back."
              : "Resets after every run, worst record first."}{" "}
            Tap a team for its budget ledger.
          </p>
          {fab && (
            <p className="mt-2">
              Left is what each team has to bid this season{tradable ? " (budget can be traded)" : ""}; the line under the name shows what it spent and any trade or commissioner changes. Balances
              come from the budget ledger; an asterisk means the stored balance differs from it.
            </p>
          )}
        </>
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
                <span className="t-figure w-6 shrink-0 text-right text-rank text-ink">{r.waiverPriority}</span>
                <TeamLogo team={r.team} size={32} />
                <span className="flex min-h-16 min-w-0 flex-1 items-center gap-1 border-b border-line">
                  <span className="min-w-0 flex-1 py-2">
                    <span className="flex min-w-0 items-center">
                      <TeamName team={r.team} className={cn("text-headline text-ink", mine && "font-bold")} />
                      {mine && <YouTag />}
                    </span>
                    <span className="block truncate text-footnote text-muted" title={fab ? budgetSpentLine(r) : undefined}>
                      {/* the season budget is the bar's value: "of $X" only on a team whose total differs */}
                      {fab ? budgetSpentLine(r, budget) : `${r.claimsWon} claim${r.claimsWon === 1 ? "" : "s"} won this season`}
                    </span>
                  </span>
                  {fab && (
                    <RosterStat
                      label="Left"
                      value={
                        r.unknown ? (
                          "—"
                        ) : (
                          <>
                            {fmtMoney(r.remaining)}
                            {r.remaining !== r.cached && <span className="text-warn">*</span>}
                          </>
                        )
                      }
                      title={r.unknown ? "Remaining budget not set since the league moved here" : r.remaining !== r.cached ? `Stored balance $${r.cached} differs from the ledger` : undefined}
                      tone={!r.unknown && r.remaining <= 0 ? "bad" : undefined}
                    />
                  )}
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
