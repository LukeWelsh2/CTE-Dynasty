"use client";
// Live salary auction room — "What's on the block, what's the high bid, and what can I spend?"
// Phone order: title (one line of facts, the auction rules in ⓘ) → commissioner bar → THE BLOCK (player, countdown +
// time bar, high bid, three big +$ buttons, custom bid, my max bid / spots / budget, bid history) or the nomination card
// → who nominates next → [Players | Targets | Teams | Sales] (best available rows, my targets with max bids, team
// budgets as rows that expand, recent sales). A compact bar with the lot + high bid + clock pins to the top once the
// block scrolls away. lg+: everything at once (targets + sales in the rail, budgets as a table).
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Clock, Gavel, Search, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, Badge, Button, ButtonLink, EmptyState, Meter, Panel, StatGrid, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { useTeamLabel } from "@/components/ui/manager-names";
import { HeadshotBadge, PosPill } from "@/components/ui/fantasy";
import { cn, fmtMoney } from "@/lib/utils";
import { fmtCountdown, fmtDateTime } from "@/lib/draft/time";
import { bidAction, nominateAction, queueAddAction, queueRemoveAction, setMaxBidAction } from "@/lib/draft/actions";
import type { AuctionLotView, AuctionRoomState, RoomPlayer, RoomTeam } from "@/lib/draft/types";
import { useNow, useRoomAction, useRoomState } from "./use-room";
import { DraftControls } from "./draft-controls";
import { PlayerCell, shortName } from "./bits";
import { FixedClockBar, PosChips, RoomHeader, RoomTabs, useScrolledPast } from "./room-bits";

type Tab = "players" | "targets" | "teams" | "sales";

/** A budget figure: fmtMoney ("$1,234", pinned to en-US so the server and every browser print the same text), a muted
 *  dash when there is none and the loss tone below zero. */
function Dollars({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-muted">—</span>;
  return <span className={cn("tabular-nums", value < 0 && "text-loss")}>{fmtMoney(value)}</span>;
}

/** `nav`: the page's switch to the other auctions (rendered under the room's title). */
export function AuctionRoom({ initial, timezone, nav }: { initial: AuctionRoomState; timezone: string; nav?: React.ReactNode }) {
  const teamLabel = useTeamLabel();
  const { state, refetch, offset, connected, markActed } = useRoomState(initial, {
    onEvent: (type, data, mine) => {
      // sales are always announced (they happen on the clock); undo/status only to the other managers
      if ((type === "auction.sold" || (!mine && (type === "draft.undo" || type === "draft.status"))) && typeof data.message === "string") toast(data.message);
    },
  });
  const { pending, run } = useRoomAction(refetch, markActed);
  const [actAs, setActAs] = useState<string | null>(initial.myTeamId ?? initial.teams[0]?.id ?? null);
  const [nominee, setNominee] = useState<RoomPlayer | null>(null);
  const [tab, setTab] = useState<Tab>("players");
  const d = state.draft;
  const teamsById = useMemo(() => new Map(state.teams.map((t) => [t.id, t])), [state.teams]);
  const budgetsById = useMemo(() => new Map(state.budgets.map((b) => [b.teamId, b])), [state.budgets]);
  const acting = state.isCommish ? actAs : state.myTeamId;
  const myBudget = acting ? budgetsById.get(acting) : undefined;
  const lot = state.openLot;
  const myTurn = d.status === "LIVE" && !lot && !!state.nominatorTeamId && (state.nominatorTeamId === state.myTeamId || state.isCommish);
  const targetIds = useMemo(() => new Set(state.targets.map((t) => t.player.id)), [state.targets]);
  const nominator = state.nominatorTeamId ? teamsById.get(state.nominatorTeamId) : null;

  const pickNominee = (p: RoomPlayer) => {
    setNominee(p);
    document.getElementById("auction-block")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const toggleTarget = (p: RoomPlayer) =>
    targetIds.has(p.id)
      ? run(`t-${p.id}`, () => queueRemoveAction({ draftId: d.id, playerId: p.id }), { quiet: true })
      : run(`t-${p.id}`, () => queueAddAction({ draftId: d.id, playerId: p.id }));

  const kindLabel = d.auctionKind === "FREE_AGENT" ? "Free-Agent Auction" : "Salary Auction";
  const rules = (
    <div className="space-y-3">
      <StatGrid
        cols={3}
        items={[
          { label: "Budget", value: `$${d.budget}`, sub: d.capEnabled ? "or cap space" : undefined },
          { label: "Min bid", value: `$${d.minBid}`, sub: `+$${d.bidIncrement} steps` },
          { label: "Spots", value: d.rosterSpotsToFill, sub: "to fill" },
          { label: "Bid clock", value: `${d.bidSeconds}s`, sub: `resets to ${d.resetSecondsOnBid}s` },
          { label: "Nominate", value: `${d.nominationSeconds}s`, sub: d.autoNominateOnTimeout ? "then auto" : "then skipped" },
          { label: "Contracts", value: d.contractYearsMode === "WINNER_CHOOSES" ? "Winner" : `${d.yearOptions[0]} yr`, sub: d.contractYearsMode === "WINNER_CHOOSES" ? "picks years" : "fixed" },
        ]}
      />
      <p>
        Left = {d.capEnabled ? "the lesser of budget left and cap space" : "budget left"}.{" "}
        {d.maxBidRule === "BUDGET_MINUS_OPEN_SLOTS" ? `Your max bid keeps $${d.minBid} for each other open roster spot.` : "Your max bid is your remaining budget."}
      </p>
      {d.proxyBidding && <p>Proxy bidding is on: a max bid on a target bids for you, one step at a time, even while you&apos;re away.</p>}
      <p>Nomination order: {d.nominationOrder === "RANDOM" ? "random" : d.nominationOrder === "REVERSE_STANDINGS" ? "reverse standings" : "set by the commissioner"}.</p>
    </div>
  );

  const tabs: { key: Tab; label: React.ReactNode }[] = [
    { key: "players", label: "Players" },
    ...(state.myTeamId ? [{ key: "targets" as Tab, label: <span>Targets{state.targets.length ? <span className="numeral ml-1 text-muted">{state.targets.length}</span> : null}</span> }] : []),
    { key: "teams", label: "Teams" },
    { key: "sales", label: <span>Sales{state.soldCount ? <span className="numeral ml-1 text-muted">{state.soldCount}</span> : null}</span> },
  ];
  // phones show one section at a time; lg shows them all
  const show = (k: Tab) => cn(tab !== k && "hidden lg:block");

  return (
    <div className="space-y-4">
      <RoomHeader
        eyebrow={`${kindLabel} · ${d.season}`}
        name={d.name}
        shortTitle="Auction"
        status={d.status}
        facts={`${state.soldCount} sold · $${d.budget} budget · min $${d.minBid} · ${d.bidSeconds}s clock`}
        info={rules}
        connected={connected}
        nav={nav}
        actions={
          <ButtonLink href={`/draft/results?id=${d.id}`} variant="secondary" size="sm">
            Results
          </ButtonLink>
        }
      />

      {state.isCommish && (
        <section className="card space-y-2 px-4 py-3" aria-label="Commissioner controls">
          <div className="eyebrow">Commissioner</div>
          <DraftControls draftId={d.id} status={d.status} type="AUCTION" hasActivity={state.soldCount > 0 || state.recent.length > 0 || !!lot} onChanged={refetch} onBeforeAction={markActed} compact />
          <label className="flex items-center gap-2">
            <span className="shrink-0 t-label text-muted" title="Bid and nominate on behalf of">
              Act As
            </span>
            <select className="input h-10 min-w-0 flex-1 py-0 sm:max-w-xs" value={actAs ?? ""} onChange={(e) => setActAs(e.target.value || null)}>
              {/* a native option can't hold the YOU tag: your team leads under its own group (I-150) */}
              {state.myTeamId && state.teams.some((t) => t.id === state.myTeamId) ? (
                <>
                  <optgroup label="Your Team">
                    {state.teams
                      .filter((t) => t.id === state.myTeamId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {teamLabel(t)}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Other Teams">
                    {state.teams
                      .filter((t) => t.id !== state.myTeamId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {teamLabel(t)}
                        </option>
                      ))}
                  </optgroup>
                </>
              ) : (
                state.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {teamLabel(t)}
                  </option>
                ))
              )}
            </select>
          </label>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div id="auction-block" className="scroll-mt-16">
            {lot ? (
              <Block lot={lot} state={state} offset={offset} acting={acting} teamsById={teamsById} budget={myBudget} pending={pending} run={run} />
            ) : (
              <NominationBlock
                state={state}
                offset={offset}
                nominator={nominator ?? null}
                myTurn={myTurn}
                actingNominator={state.isCommish ? state.nominatorTeamId : state.myTeamId}
                budget={state.nominatorTeamId ? budgetsById.get(state.nominatorTeamId) : undefined}
                nominee={nominee}
                setNominee={setNominee}
                pending={pending}
                run={run}
                timezone={timezone}
              />
            )}
          </div>
          <NominationStrip state={state} teamsById={teamsById} />
          <div className="lg:hidden">
            <RoomTabs tabs={tabs} value={tab} onChange={setTab} />
          </div>
          <div className={show("teams")}>
            <BudgetsTable state={state} teamsById={teamsById} />
          </div>
        </div>
        <aside className="space-y-4 lg:row-span-2">
          <div className={show("targets")}>
            <TargetsPanel state={state} myTurn={myTurn} onNominate={pickNominee} run={run} pending={pending} />
          </div>
          <div className={show("sales")}>
            <RecentSales state={state} teamsById={teamsById} />
          </div>
        </aside>
        <div className={cn("min-w-0 lg:col-start-1", show("players"))}>
          <BestAvailable state={state} myTurn={myTurn} targetIds={targetIds} onTarget={toggleTarget} onNominate={pickNominee} pending={pending} />
        </div>
      </div>
    </div>
  );
}

type Run = (key: string, fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, opts?: { quiet?: boolean }) => Promise<boolean>;

function Block({
  lot,
  state,
  offset,
  acting,
  teamsById,
  budget,
  pending,
  run,
}: {
  lot: AuctionLotView;
  state: AuctionRoomState;
  offset: number;
  acting: string | null;
  teamsById: Map<string, RoomTeam>;
  budget: AuctionRoomState["budgets"][number] | undefined;
  pending: string | null;
  run: Run;
}) {
  const now = useNow(offset, 200, state.serverNow);
  const teamLabel = useTeamLabel();
  const { ref, past } = useScrolledPast<HTMLElement>();
  const d = state.draft;
  const minNext = lot.currentBid + Math.max(1, d.bidIncrement);
  const [amount, setAmount] = useState(minNext);
  const [showBids, setShowBids] = useState(false);
  const yearChoices = d.yearOptions.filter((y) => y <= (budget?.maxYears ?? Infinity));
  const yearOptions = yearChoices.length ? yearChoices : d.yearOptions.slice(0, 1);
  const defaultYears = Math.min(d.defaultYears, yearOptions[yearOptions.length - 1]);
  const [years, setYears] = useState(defaultYears);
  useEffect(() => setAmount((a) => (a < minNext ? minNext : a)), [minNext]);
  useEffect(() => setYears(defaultYears), [lot.id, defaultYears]);
  const endsAt = lot.endsAt ? new Date(lot.endsAt).getTime() : null;
  const left = endsAt ? Math.max(0, endsAt - now) : null;
  const leader = lot.currentBidTeamId ? teamsById.get(lot.currentBidTeamId) : null;
  const iLead = !!acting && lot.currentBidTeamId === acting;
  const maxBid = budget?.maxBid ?? 0;
  const canBid = d.status === "LIVE" && !!acting && !iLead && (budget?.openSpots ?? 0) > 0 && maxBid >= minNext && (left ?? 1) > 0;
  const bid = (value: number) => run("bid", () => bidAction({ draftId: d.id, lotId: lot.id, amount: value, years: d.contractYearsMode === "WINNER_CHOOSES" ? years : null, teamId: state.isCommish ? acting : null }));
  const clockMax = Math.max(d.bidSeconds, d.resetSecondsOnBid) * 1000;
  const urgent = left !== null && left < 5000;
  const quick = [Math.max(1, d.bidIncrement), 5, 10].filter((v, i, a) => a.indexOf(v) === i);
  const nominatedBy = teamsById.get(lot.nominatedByTeamId);
  const actingTeam = acting ? teamsById.get(acting) : null;
  const blocked = !acting
    ? null
    : iLead
      ? null
      : (budget?.openSpots ?? 0) === 0
        ? "Roster full — no open spots"
        : maxBid < minNext
          ? `Max bid $${maxBid} — can't reach $${minNext}`
          : null;
  const bids = showBids ? lot.bids : lot.bids.slice(0, 3);
  return (
    <>
      <section ref={ref} className="card overflow-hidden" aria-live="polite" aria-label="On the block">
        <div className="px-4 pb-3 pt-3.5">
          <div className="flex items-start gap-3">
            <HeadshotBadge player={lot.player} nflTeam={lot.player.team} size={60} />
            <div className="min-w-0 flex-1">
              <div className="eyebrow flex items-center gap-1.5 text-live">
                {d.status === "LIVE" && <span aria-hidden className="live-dot h-2 w-2 bg-live" />}
                On the Block
              </div>
              <div title={lot.player.fullName} className="truncate text-title-2 text-ink">
                {lot.player.fullName}
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-1.5 text-footnote leading-4 text-muted">
                <PosPill pos={lot.player.position} />
                <span className="shrink-0 font-medium text-ink">{lot.player.team ?? "FA"}</span>
                <span className="truncate">
                  {[lot.player.age ? `Age ${lot.player.age}` : null, lot.player.adp ? `ADP ${Math.round(lot.player.adp)}` : null, `lot ${lot.sequence}`].filter(Boolean).join(" · ")}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div className={cn("shrink-0 t-figure text-display-sm sm:text-display", urgent ? "text-live" : "text-ink")}>{left !== null ? fmtCountdown(left) : "—"}</div>
            <div className="min-w-0 flex-1">
              {left !== null && d.status === "LIVE" && <Meter value={left} max={clockMax} tone={urgent ? "bad" : "brand"} label="Time left on the bid clock" />}
              <div className="mt-1.5 text-footnote font-medium text-muted">{d.status === "PAUSED" ? "Clock stopped · paused" : left === 0 ? "Closing…" : `Sold at 0:00 · resets to ${d.resetSecondsOnBid}s on a bid`}</div>
            </div>
          </div>
        </div>

        {/* high bid */}
        <div className="flex items-center gap-3 border-t border-line bg-sunken px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="eyebrow">High Bid</div>
            <div className="mt-0.5 flex min-w-0 items-center gap-2 text-callout">
              {leader && <TeamLogo team={leader} size={24} />}
              {leader && !iLead ? (
                <TeamName team={leader} title={teamLabel(leader)} className="font-semibold text-ink" />
              ) : (
                <span className={cn("truncate font-semibold", iLead ? "text-win" : "text-ink")} title={leader ? teamLabel(leader) : undefined}>
                  {iLead ? "You're winning" : "No bids"}
                </span>
              )}
              {iLead && <Check size={16} className="shrink-0 text-win" aria-hidden />}
            </div>
            <div className="mt-0.5 truncate text-footnote text-muted">
              {d.contractYearsMode === "WINNER_CHOOSES" ? `${lot.contractYears} yr${lot.contractYears === 1 ? "" : "s"} · ` : ""}nominated by {nominatedBy?.abbrev ?? "?"}
            </div>
          </div>
          <div className={cn("shrink-0 t-figure text-display sm:text-display-lg", iLead ? "text-win" : "text-ink")}>${lot.currentBid}</div>
        </div>

        {/* bidding */}
        <div className="space-y-3 border-t border-line px-4 py-3">
          {acting ? (
            <>
              {state.isCommish && actingTeam && acting !== state.myTeamId && (
                <p className="text-footnote text-muted">
                  Bidding as{" "}
                  <strong className="text-ink">
                    <TeamName team={actingTeam} wrap />
                  </strong>
                </p>
              )}
              <div className="grid max-w-xl grid-cols-3 gap-2">
                {quick.map((inc) => {
                  const v = lot.currentBid + inc;
                  return (
                    <Button key={inc} size="lg" className="h-14 flex-col gap-0 px-1 leading-tight" disabled={!canBid || v > maxBid || pending === "bid"} onClick={() => bid(v)} aria-label={`Bid $${v} (+$${inc})`}>
                      <span className="t-figure text-figure-lg">${v}</span>
                      <span className="text-footnote font-medium opacity-80">+${inc}</span>
                    </Button>
                  );
                })}
              </div>
              <form
                className="flex max-w-xl items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (canBid) void bid(amount);
                }}
              >
                <label className="min-w-0 flex-1">
                  <span className="label">Custom bid</span>
                  <span className="relative block">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-callout text-muted">$</span>
                    <input id="bid-amount" type="number" inputMode="numeric" className="input h-11 pl-7" min={minNext} max={maxBid} value={amount} onChange={(e) => setAmount(Math.round(Number(e.target.value) || 0))} />
                  </span>
                </label>
                {d.contractYearsMode === "WINNER_CHOOSES" && (
                  <label className="w-[84px] shrink-0">
                    <span className="label">Years</span>
                    <select className="input h-11 py-0" value={years} onChange={(e) => setYears(Number(e.target.value))}>
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Button type="submit" size="lg" className="shrink-0" disabled={!canBid || amount < minNext || amount > maxBid || pending === "bid"}>
                  <Gavel size={16} /> Bid ${amount}
                </Button>
              </form>
              {blocked && <p className="text-footnote font-semibold text-loss">{blocked}</p>}
              <div className="max-w-xl rounded-lg bg-sunken px-3 py-2.5">
                <StatGrid
                  cols={3}
                  items={[
                    { label: "Max bid", value: `$${maxBid}`, tone: maxBid < minNext ? "bad" : undefined },
                    { label: "Spots", value: budget?.openSpots ?? 0, sub: "open" },
                    { label: "Left", value: `$${budget?.remaining ?? 0}`, sub: d.contractYearsMode === "WINNER_CHOOSES" && budget && budget.maxYears < d.yearOptions[d.yearOptions.length - 1] ? `≤ ${budget.maxYears} yrs` : undefined },
                  ]}
                />
              </div>
            </>
          ) : (
            <p className="text-footnote text-muted">You don&apos;t manage a team in this league, so you can watch but not bid.</p>
          )}
          {lot.bids.length > 0 && (
            <div>
              <div className="eyebrow mb-1">Bids</div>
              <ol className="divide-y divide-line" aria-label="Bid history">
                {bids.map((b, i) => {
                  const t = teamsById.get(b.teamId);
                  return (
                    <li key={`${b.at}-${i}`} className="flex min-h-9 items-center gap-2 text-callout">
                      <span className={cn("numeral w-12 font-semibold", i === 0 ? "text-ink" : "text-muted")}>${b.amount}</span>
                      {t && <TeamLogo team={t} size={24} />}
                      {t ? <TeamName team={t} className={i === 0 ? "font-semibold text-ink" : "text-muted"} /> : <span className="text-muted">?</span>}
                    </li>
                  );
                })}
              </ol>
              {lot.bids.length > 3 && (
                <button type="button" onClick={() => setShowBids((v) => !v)} className="mt-1 inline-flex min-h-9 items-center gap-1 text-footnote font-semibold text-accent" aria-expanded={showBids}>
                  {showBids ? "Fewer Bids" : `All ${lot.bids.length} Bids`} <ChevronDown size={14} className={cn("transition-transform", showBids && "rotate-180")} />
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <FixedClockBar show={past} tone={iLead ? "mine" : urgent ? "urgent" : undefined} label="Back to the block" onTap={() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
        <HeadshotBadge player={lot.player} nflTeam={null} size={30} />
        <span className="min-w-0 flex-1">
          <span className="block truncate t-label text-muted">Lot {lot.sequence} · {shortName(lot.player.fullName, lot.player.position)}</span>
          <span className={cn("flex min-w-0 items-center truncate text-headline leading-5", iLead ? "text-win" : "text-ink")}>
            <span className="numeral">${lot.currentBid}</span>&nbsp;{iLead ? <YouTag className="ml-0" /> : leader?.abbrev ?? ""}
          </span>
        </span>
        <span className={cn("t-figure text-figure-lg", urgent ? "text-live" : "text-ink")}>{left !== null ? fmtCountdown(left) : "—"}</span>
      </FixedClockBar>
    </>
  );
}

function NominationBlock({
  state,
  offset,
  nominator,
  myTurn,
  actingNominator,
  budget,
  nominee,
  setNominee,
  pending,
  run,
  timezone,
}: {
  state: AuctionRoomState;
  offset: number;
  nominator: RoomTeam | null;
  myTurn: boolean;
  actingNominator: string | null;
  budget: AuctionRoomState["budgets"][number] | undefined;
  nominee: RoomPlayer | null;
  setNominee: (p: RoomPlayer | null) => void;
  pending: string | null;
  run: Run;
  timezone: string;
}) {
  const now = useNow(offset, 250, state.serverNow);
  const teamLabel = useTeamLabel();
  const d = state.draft;
  const fixedOpening = d.nominatorOpeningBid === "MIN_BID";
  const [opening, setOpening] = useState(d.minBid);
  const yearChoices = d.yearOptions.filter((y) => y <= (budget?.maxYears ?? Infinity));
  const yearOptions = yearChoices.length ? yearChoices : d.yearOptions.slice(0, 1);
  const [years, setYears] = useState(Math.min(d.defaultYears, yearOptions[yearOptions.length - 1]));
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<RoomPlayer[] | null>(null);
  const term = q.trim().toLowerCase();
  const matches = useMemo(() => (term.length < 2 ? [] : state.bestAvailable.filter((p) => p.fullName.toLowerCase().includes(term)).slice(0, 8)), [term, state.bestAvailable]);
  useEffect(() => {
    if (term.length < 2 || matches.length) {
      setRemote(null);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/draft/${d.id}/players?q=${encodeURIComponent(term)}`);
      const json = (await res.json().catch(() => ({}))) as { players?: RoomPlayer[] };
      setRemote(json.players ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [term, matches.length, d.id]);
  const left = d.pickDeadline ? Math.max(0, new Date(d.pickDeadline).getTime() - now) : null;

  if (d.status === "COMPLETE") {
    return (
      <div className="card flex flex-wrap items-center gap-3 px-4 py-4">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-win" aria-hidden>
          <Check size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="t-head text-ink">Auction Complete</h2>
          <div className="text-footnote text-muted">
            {state.soldCount} players sold{d.completedAt ? ` · finished ${fmtDateTime(d.completedAt, timezone)}` : ""}
          </div>
        </div>
        <ButtonLink href={`/draft/results?id=${d.id}`} size="md">
          View Results
        </ButtonLink>
      </div>
    );
  }
  if (d.status === "SCHEDULED") {
    const startsIn = d.startTime ? new Date(d.startTime).getTime() - now : null;
    return (
      <div className="card px-4 py-4">
        <div className="eyebrow">Not Started</div>
        {startsIn !== null && startsIn > 0 ? (
          <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
            <div className="t-figure text-display-sm text-ink sm:text-display">{fmtCountdown(startsIn)}</div>
            <div className="text-footnote text-muted">Starts {fmtDateTime(d.startTime, timezone)}</div>
          </div>
        ) : (
          <div className="mt-1 text-title-2 text-ink">Waiting for the commissioner to open bidding</div>
        )}
        <p className="mt-2 text-footnote text-muted">
          First to nominate: <strong className="text-ink">{nominator ? <TeamName team={nominator} wrap /> : "—"}</strong>. {d.proxyBidding ? "Set targets and max bids below — auto-bids work while you're away." : "Star your targets — if your nomination clock runs out, your top target is nominated for you."}
        </p>
      </div>
    );
  }
  const nominate = (p: RoomPlayer) =>
    run("nominate", () => nominateAction({ draftId: d.id, playerId: p.id, openingBid: fixedOpening ? d.minBid : opening, years: d.contractYearsMode === "WINNER_CHOOSES" ? years : null })).then((ok) => {
      if (ok) {
        setNominee(null);
        setQ("");
        setOpening(d.minBid);
      }
    });
  const list = remote ?? matches;
  const mine = !!nominator && nominator.id === state.myTeamId;
  const total = d.nominationSeconds * 1000;
  return (
    <section className={cn("card px-4 pb-4 pt-3.5", mine && d.status === "LIVE" && "mine")} aria-label="Nomination">
      <div className="flex items-start gap-3">
        {nominator ? <TeamLogo team={nominator} size={48} /> : <Clock size={40} className="text-faint" />}
        <div className="min-w-0 flex-1">
          <div className={cn("eyebrow", mine ? "text-accent" : undefined)}>{d.status === "PAUSED" ? "Paused" : mine ? "Your Turn to Nominate" : "Now Nominating"}</div>
          <div className="flex min-w-0 items-center text-title-2 text-ink">
            {nominator ? <TeamName team={nominator} title={teamLabel(nominator)} /> : <span className="truncate">No team can nominate</span>}
            {mine && <YouTag />}
          </div>
          {budget && (
            <div className="mt-0.5 text-footnote text-muted">
              Max bid <span className="numeral font-semibold text-ink">${budget.maxBid}</span> · {budget.openSpots} spots
            </div>
          )}
        </div>
      </div>
      {d.status === "LIVE" && left !== null && (
        <div className="mt-3 flex items-center gap-3">
          <div className={cn("shrink-0 t-figure text-display-sm sm:text-display", left < 10_000 ? "text-live" : "text-ink")}>{fmtCountdown(left)}</div>
          <div className="min-w-0 flex-1">
            {total > 0 && <Meter value={left} max={total} tone={left < 10_000 ? "bad" : "brand"} label="Time left to nominate" />}
            <div className="mt-1.5 text-footnote font-medium text-muted">to nominate · {d.autoNominateOnTimeout ? "then auto-nominated" : "then the turn is skipped"}</div>
          </div>
        </div>
      )}
      {myTurn && actingNominator && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          {nominee ? (
            <div className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-2">
              <span className="min-w-0 flex-1">
                <PlayerCell player={nominee} size={40} sub={nominee.adp ? <span className="text-muted">· ADP {Math.round(nominee.adp)}</span> : null} />
              </span>
              <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel" aria-label="Choose a different player" onClick={() => setNominee(null)}>
                <X size={18} />
              </button>
            </div>
          ) : (
            <div>
              <label className="relative block">
                <span className="sr-only">Find a player to nominate</span>
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input className="input h-11 rounded-full pl-9" type="search" placeholder="Search any free agent" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              {list.length > 0 && (
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg ring-1 ring-inset ring-line">
                  {list.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left hover:bg-sunken" onClick={() => setNominee(p)}>
                        <PosPill pos={p.position} />
                        <span className="min-w-0 flex-1 truncate text-headline">{p.fullName}</span>
                        <span className="shrink-0 text-footnote text-muted">
                          {p.team ?? "FA"}
                          {p.adp ? ` · ADP ${Math.round(p.adp)}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {term.length >= 2 && remote && remote.length === 0 && <p className="mt-2 text-footnote text-muted">No un-rostered player matches “{q}”.</p>}
              {term.length < 2 && <p className="mt-2 text-footnote text-muted">Or tap Nominate on a player below.</p>}
            </div>
          )}
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="label">{fixedOpening ? "Opening bid (min)" : "Opening bid"}</span>
              <span className="relative block">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-callout text-muted">$</span>
                <input
                  type="number"
                  inputMode="numeric"
                  className="input h-11 pl-7"
                  min={d.minBid}
                  max={budget?.maxBid}
                  value={fixedOpening ? d.minBid : opening}
                  disabled={fixedOpening}
                  onChange={(e) => setOpening(Math.round(Number(e.target.value) || 0))}
                />
              </span>
            </label>
            {d.contractYearsMode === "WINNER_CHOOSES" && (
              <label className="w-[96px] shrink-0">
                <span className="label">Years</span>
                <select className="input h-11 py-0" value={years} onChange={(e) => setYears(Number(e.target.value))}>
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y} yr{y === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button size="lg" className="shrink-0" disabled={!nominee || pending === "nominate" || (!fixedOpening && (opening < d.minBid || (budget ? opening > budget.maxBid : false)))} onClick={() => nominee && nominate(nominee)}>
              <Gavel size={16} /> {pending === "nominate" ? "…" : "Nominate"}
            </Button>
          </div>
          {state.isCommish && nominator && nominator.id !== state.myTeamId && (
            <Alert tone="warn" className="text-footnote">
              Commissioner nomination for{" "}
              <strong>
                <TeamName team={nominator} wrap />
              </strong>
              .
            </Alert>
          )}
        </div>
      )}
    </section>
  );
}

function NominationStrip({ state, teamsById }: { state: AuctionRoomState; teamsById: Map<string, RoomTeam> }) {
  const teamLabel = useTeamLabel();
  if (!state.nominatorTeamId) return null;
  const ids = [state.nominatorTeamId, ...state.upNext];
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="eyebrow shrink-0" title={state.draft.nominationOrder === "RANDOM" ? "Random order" : state.draft.nominationOrder === "REVERSE_STANDINGS" ? "Reverse standings" : "Custom order"}>
        {state.openLot ? "Next Up" : "Nominating"}
      </span>
      <div className="scroll-thin scroll-fade -mr-3 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pr-3 sm:mr-0 sm:pr-0" aria-label="Nomination order">
        {ids.map((id, i) => {
          const t = teamsById.get(id);
          if (!t) return null;
          const mine = id === state.myTeamId;
          return (
            <span
              key={`${id}-${i}`}
              title={teamLabel(t)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-footnote font-semibold",
                i === 0 ? "bg-ink text-panel" : "bg-panel text-ink shadow-[inset_0_0_0_1px_rgb(var(--c-line))]",
              )}
            >
              <TeamLogo team={t} size={24} className="-ml-1.5" /> {t.abbrev}
              {mine && <YouTag className={cn("ml-0", i === 0 && "text-panel")} />}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function BudgetsTable({ state, teamsById }: { state: AuctionRoomState; teamsById: Map<string, RoomTeam> }) {
  const teamLabel = useTeamLabel();
  const rows = [...state.budgets].sort((a, b) => b.maxBid - a.maxBid);
  const top = Math.max(1, ...rows.map((r) => r.maxBid));
  const d = state.draft;
  const info = (
    <div className="space-y-2">
      <p>Left = {d.capEnabled ? "the lesser of budget left and cap space" : "budget left"}.</p>
      {d.maxBidRule === "BUDGET_MINUS_OPEN_SLOTS" && <p>Max bid keeps ${d.minBid} for each other open roster spot.</p>}
      {d.capEnabled && <p>Cap space is for the {d.season} season.</p>}
    </div>
  );
  return (
    <Panel title="Team Budgets" subtitle="By max bid" info={info} noPad>
      {/* phones: ranked rows (max bid bar), tap for spent, cap space and players won */}
      <ul className="divide-y divide-line border-t border-line md:hidden">
        {rows.map((b) => {
          const t = teamsById.get(b.teamId);
          const mine = b.teamId === state.myTeamId;
          const won = state.positions.filter((p) => b.wonByPosition[p]);
          return (
            <li key={b.teamId}>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                  {t && <TeamLogo team={t} size={32} />}
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center text-headline leading-5 text-ink">
                      {t ? <TeamName team={t} title={teamLabel(t)} /> : "?"}
                      {mine && <YouTag />}
                    </span>
                    <span className="mt-1 flex items-center gap-2">
                      <Meter value={b.maxBid} max={top} tone={mine ? "brand" : "neutral"} className="max-w-[140px]" label={`Max bid $${b.maxBid}`} />
                      <span className="shrink-0 text-footnote text-muted">
                        {b.openSpots} spot{b.openSpots === 1 ? "" : "s"}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block t-figure text-figure-lg text-ink">${b.maxBid}</span>
                    <span className="block text-footnote text-muted">max bid</span>
                  </span>
                  <ChevronDown size={16} className="shrink-0 text-faint transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="space-y-3 border-t border-line bg-sunken px-4 py-3">
                  <StatGrid
                    cols={3}
                    items={[
                      { label: "Spent", value: <Dollars value={b.spent} /> },
                      { label: "Left", value: <Dollars value={b.remaining} />, sub: d.capEnabled && b.capSpace !== null && b.capSpace < d.budget - b.spent ? "cap-limited" : undefined },
                      d.capEnabled ? { label: "Cap Space", value: <Dollars value={b.capSpace} /> } : { label: "Won", value: b.won },
                    ]}
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-footnote text-muted">
                    <span className="eyebrow">Won</span>
                    {won.length ? (
                      won.map((p) => (
                        <span key={p} className="inline-flex items-center gap-1 text-ink">
                          <PosPill pos={p} /> {b.wonByPosition[p]}
                        </span>
                      ))
                    ) : (
                      <span>nobody yet</span>
                    )}
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {/* md+: the table */}
      <div className="scroll-thin hidden overflow-x-auto md:block">
        <table className="tbl tbl-compact">
          <thead>
            <tr>
              <th>Team</th>
              <th className="num">Spent</th>
              <th className="num">Left</th>
              <th className="num">Max Bid</th>
              <th className="num">Spots</th>
              {d.capEnabled && (
                <th className="num" title={`Cap space for the ${d.season} season`}>
                  Cap Space
                </th>
              )}
              <th>Won</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const t = teamsById.get(b.teamId);
              return (
                <tr key={b.teamId} className={cn(b.teamId === state.myTeamId && "row-mine")}>
                  <td className="max-w-[200px]">
                    <span className="flex min-w-0 items-center gap-2">
                      {t && <TeamLogo team={t} size={24} />}
                      {t && <TeamName team={t} title={teamLabel(t)} className="font-semibold" />}
                      {b.teamId === state.myTeamId && <YouTag className="ml-0" />}
                    </span>
                  </td>
                  <td className="num">
                    <Dollars value={b.spent} />
                  </td>
                  <td className="num" title={d.capEnabled && b.capSpace !== null && b.capSpace < d.budget - b.spent ? "Limited by cap space" : undefined}>
                    <Dollars value={b.remaining} />
                  </td>
                  <td className="num font-semibold">
                    <Dollars value={b.maxBid} />
                  </td>
                  <td className="num">{b.openSpots}</td>
                  {d.capEnabled && (
                    <td className="num">
                      <Dollars value={b.capSpace} />
                    </td>
                  )}
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {state.positions.filter((p) => b.wonByPosition[p]).map((p) => (
                        <span key={p} className="inline-flex items-center gap-1 text-footnote">
                          <PosPill pos={p} />
                          {b.wonByPosition[p]}
                        </span>
                      ))}
                      {b.won === 0 && <span className="text-muted">—</span>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function RecentSales({ state, teamsById }: { state: AuctionRoomState; teamsById: Map<string, RoomTeam> }) {
  const [all, setAll] = useState(false);
  const teamLabel = useTeamLabel();
  const rows = all ? state.recent : state.recent.slice(0, 5);
  return (
    <Panel title="Recent Sales" subtitle={state.soldCount ? `${state.soldCount} sold` : undefined} noPad>
      {state.recent.length === 0 ? (
        <p className="border-t border-line px-4 py-4 text-footnote text-muted">No players sold yet.</p>
      ) : (
        <>
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((l) => {
              const t = l.winnerTeamId ? teamsById.get(l.winnerTeamId) : null;
              return (
                <li key={l.id} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-headline text-ink" title={l.player.fullName}>
                      {l.player.fullName}
                    </span>
                    <span className="flex items-center gap-1.5 text-footnote text-muted">
                      <PosPill pos={l.player.position} /> {l.player.team ?? "FA"}
                    </span>
                  </span>
                  {l.status === "SOLD" ? (
                    <>
                      {t && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-footnote font-semibold text-ink" title={teamLabel(t)}>
                          <TeamLogo team={t} size={24} /> {t.abbrev}
                        </span>
                      )}
                      <span className="w-12 shrink-0 text-right">
                        <span className="numeral block text-headline text-ink">${l.currentBid}</span>
                        <span className="block text-footnote text-muted">{l.contractYears} yr</span>
                      </span>
                    </>
                  ) : (
                    <Badge>Passed</Badge>
                  )}
                </li>
              );
            })}
          </ul>
          {state.recent.length > 5 && (
            <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="flex min-h-12 w-full items-center justify-center gap-1 border-t border-line text-callout font-semibold text-accent">
              {all ? "Show Less" : `Show ${state.recent.length - 5} More`} <ChevronDown size={15} className={cn("transition-transform", all && "rotate-180")} />
            </button>
          )}
        </>
      )}
    </Panel>
  );
}

function TargetsPanel({ state, myTurn, onNominate, run, pending }: { state: AuctionRoomState; myTurn: boolean; onNominate: (p: RoomPlayer) => void; run: Run; pending: string | null }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!state.myTeamId) return null;
  const save = (playerId: string) => {
    const raw = drafts[playerId];
    if (raw === undefined) return;
    const v = raw.trim() === "" ? null : Math.max(0, Math.round(Number(raw)));
    void run(`m-${playerId}`, () => setMaxBidAction({ draftId: state.draft.id, playerId, maxBid: v })).then(() =>
      setDrafts((d) => {
        const n = { ...d };
        delete n[playerId];
        return n;
      }),
    );
  };
  return (
    <Panel
      title="My Targets"
      subtitle={state.draft.proxyBidding ? "Max bids auto-bid for you" : "Your private wish list"}
      info={
        <div className="space-y-2">
          <p>Star players in the list to track them here. Only you see your targets.</p>
          {state.draft.proxyBidding && <p>A max bid turns on proxy bidding for that player: the room bids for you, one step at a time, up to your max.</p>}
          {state.draft.autoNominateOnTimeout && <p>If your nomination clock runs out, your top available target is nominated for you.</p>}
        </div>
      }
      noPad
    >
      {state.targets.length === 0 ? (
        <p className="border-t border-line px-4 py-4 text-footnote text-muted">
          Tap <Star size={13} className="inline align-[-2px]" aria-label="star" /> on a player to target him.
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {state.targets.map((t) => (
            <li key={t.player.id} className={cn("flex min-h-[60px] items-center gap-2 py-2 pl-4 pr-2", t.status === "GONE" && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <PlayerCell
                  player={t.player}
                  size={36}
                  short
                  sub={t.status === "ON_BLOCK" ? <Badge tone="live">On Block</Badge> : t.status === "GONE" ? <Badge>Gone</Badge> : null}
                />
              </div>
              {t.status !== "GONE" && state.draft.proxyBidding && (
                <label className="relative w-[72px] shrink-0">
                  <span className="sr-only">Max bid for {t.player.fullName}</span>
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-callout text-muted">$</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder="max"
                    className="input h-10 px-2 pl-6"
                    value={drafts[t.player.id] ?? (t.maxBid ?? "")}
                    onChange={(e) => setDrafts((d) => ({ ...d, [t.player.id]: e.target.value }))}
                    onBlur={() => save(t.player.id)}
                    onKeyDown={(e) => e.key === "Enter" && save(t.player.id)}
                    disabled={pending === `m-${t.player.id}`}
                  />
                </label>
              )}
              {myTurn && t.status === "AVAILABLE" && (
                <Button size="sm" className="h-10 w-10 shrink-0 px-0" onClick={() => onNominate(t.player)} title="Nominate" aria-label={`Nominate ${t.player.fullName}`}>
                  <Gavel size={16} />
                </Button>
              )}
              <button
                type="button"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-loss"
                aria-label={`Remove ${t.player.fullName} from targets`}
                onClick={() => run(`t-${t.player.id}`, () => queueRemoveAction({ draftId: state.draft.id, playerId: t.player.id }), { quiet: true })}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function BestAvailable({
  state,
  myTurn,
  targetIds,
  onTarget,
  onNominate,
  pending,
}: {
  state: AuctionRoomState;
  myTurn: boolean;
  targetIds: Set<string>;
  onTarget: (p: RoomPlayer) => void;
  onNominate: (p: RoomPlayer) => void;
  pending: string | null;
}) {
  const [pos, setPos] = useState("ALL");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(40);
  const term = q.trim().toLowerCase();
  const list = state.bestAvailable.filter((p) => (pos === "ALL" || p.position === pos) && (!term || p.fullName.toLowerCase().includes(term)));
  const shown = list.slice(0, Math.min(limit, 200));
  const star = (p: RoomPlayer) =>
    state.myTeamId ? (
      <button
        type="button"
        onClick={() => onTarget(p)}
        disabled={pending === `t-${p.id}`}
        aria-pressed={targetIds.has(p.id)}
        className={cn("inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-sunken disabled:opacity-50 sm:h-8 sm:w-8", targetIds.has(p.id) ? "text-accent" : "text-muted")}
        aria-label={targetIds.has(p.id) ? `Remove ${p.fullName} from targets` : `Add ${p.fullName} to targets`}
        title={targetIds.has(p.id) ? "Targeted" : "Add to targets"}
      >
        <Star size={18} fill={targetIds.has(p.id) ? "currentColor" : "none"} />
      </button>
    ) : null;
  return (
    <section aria-label="Best available" className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="t-head text-ink">Best Available</h2>
          <p className="text-footnote text-muted">Free agents by dynasty ADP</p>
        </div>
      </div>
      <PosChips positions={state.positions} value={pos} onChange={setPos} />
      <label className="relative block">
        <span className="sr-only">Search best available</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input h-10 rounded-full pl-9" type="search" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {list.length === 0 ? (
        <EmptyState title="Nobody Matches">Use the nomination search to find any un-rostered player.</EmptyState>
      ) : (
        <>
          <ul className="md:hidden">
            {shown.map((p) => (
              <li key={p.id} className="flex min-h-[68px] items-center gap-2 border-b border-line py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <PlayerCell player={p} size={40} short sub={p.age ? <span className="text-muted">· {p.age}</span> : null} />
                </span>
                <span className="w-10 shrink-0 text-right leading-tight" title="Dynasty ADP">
                  <span className="block t-label text-muted">ADP</span>
                  <span className="numeral block text-headline text-ink">{p.adp ? Math.round(p.adp) : "—"}</span>
                </span>
                {star(p)}
                {myTurn && (
                  <Button size="md" className="shrink-0 px-3" onClick={() => onNominate(p)} aria-label={`Nominate ${p.fullName}`}>
                    <Gavel size={15} />
                  </Button>
                )}
              </li>
            ))}
            {list.length > shown.length && shown.length < 200 && (
              <li>
                <button type="button" onClick={() => setLimit((n) => n + 40)} className="flex min-h-12 w-full items-center justify-center text-callout font-semibold text-accent">
                  Show {Math.min(40, list.length - shown.length)} More
                </button>
              </li>
            )}
          </ul>
          <div className="card hidden md:block">
            <div className="scroll-thin max-h-[60vh] overflow-auto">
              <table className="tbl tbl-compact">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th>Player</th>
                    <th className="num">ADP</th>
                    <th className="num">Age</th>
                    <th className="text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.slice(0, 200).map((p) => (
                    <tr key={p.id}>
                      <td className="max-w-[280px]">
                        <PlayerCell player={p} size={32} />
                      </td>
                      <td className="num">{p.adp ? Math.round(p.adp) : "—"}</td>
                      <td className="num">{p.age ?? "—"}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {star(p)}
                          {myTurn && (
                            <Button size="sm" onClick={() => onNominate(p)}>
                              <Gavel size={13} /> Nominate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
