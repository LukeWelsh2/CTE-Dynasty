// ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ TradesSegment — Moves › Trades (v4). Server component; /moves?seg=trades renders it under the Moves header.       │
// │ FROZEN PROPS (Stage 4; S4-C builds on these, add optional props only):                                            │
// │   <TradesSegment                                                                                                  │
// │     ctx={LeagueContext}            from getLeagueContext() (league, settings, myTeam, isCommish, season, week)      │
// │     tab?={string | null}           the ?tab= param: "received" | "sent" | "review" pick the Offers chip,           │
// │                                    "recent" (= League) highlights the League chip; anything else = the default     │
// │                                    (Received if any, else In Review, else Sent)                                   │
// │     basePath?={string}             the segment's URL the chips link to (default "/moves?seg=trades"; chips append  │
// │                                    "&tab=…")                                                                      │
// │   />                                                                                                              │
// │ Renders, top to bottom: the tile row (Propose · Calculator · Block · Rules · Review; the 560px column of the     │
// │ Moves header, I-159), Offers (ⓘ; Received · Sent · In Review · League chips over offer cards with Accept /       │
// │ Counter / Decline, Withdraw Offer, votes and the commissioner pills), League Trades (THIS SEASON: n, the three   │
// │ newest as compact TradeRows, Every League Trade → /trades/history, the one full list, I-082; anchor              │
// │ #league-trades), Trade Block (Your Block + Shop Your Bench, 5 shown then Show More, I-157), and                  │
// │ TradeLiveRefresh (trade.update / transaction). The Moves header's window fact comes from                         │
// │ loadTradeWindowInfo(ctx) (@/lib/trades/views).                                                                    │
// └──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
import { Fragment } from "react";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { Alert, Chip, EmptyRow, TeamName, buttonClass } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { BarTotal, SectionBar, SectionHeader, SeeAll } from "@/components/ui/viz";
import { Icon } from "@/components/ui/icons";
import { PlayerRow } from "@/components/players/player-row";
import { PickIcon, TradeAssetShell, TradeCard, pickOriginPhrase } from "@/components/trades/trade-card";
import { TradeRow } from "@/components/trades/trade-row";
import { CancelOfferButton, CommishTradeButton, RespondButtons, TradeLiveRefresh, VoteButtons } from "@/components/trades/trade-actions";
import { tradeRulesSheetData, tradingClosedData } from "@/components/trades/trade-nav";
import { TradeTiles } from "@/components/trades/trading-closed-sheet";
import { loadMyBlock, loadShopBench, loadTradeViews, loadTradeWindowInfo, tradeViewInclude, type ShopPlayer, type TradeView } from "@/lib/trades/views";
import { acceptInfoFor, type AcceptInfo } from "@/lib/trades/respond";
import { rulesSummary, tradeLocksFor, withViewerLocks } from "@/lib/trades/assets";
import { draftHeldSeasons, rookieDraftsText } from "@/lib/trades/execute";
import { contractEndLine, money, pickTitle, timeLeft } from "@/lib/trades/format";
import { canVoteOnTrade } from "@/lib/trades/rules";
import { shortName } from "@/lib/team/format";
import { HISTORY_TRADE_STATUSES, loadRecentTradeRows } from "@/lib/waivers/transactions";
import Link from "next/link";

export interface TradesSegmentProps {
  ctx: LeagueContext;
  tab?: string | null;
  basePath?: string;
}

type OfferTab = "received" | "sent" | "review";

const SHOP_COUNT = 5;
/** League Trades on Moves: the newest few as compact rows; /trades/history holds the full list (I-082) */
const LEAGUE_SHOWN = 3;

function withTab(basePath: string, tab: string, hash = "") {
  return `${basePath}${basePath.includes("?") ? "&" : "?"}tab=${tab}${hash}`;
}

function ShopRow({ p, season, note }: { p: ShopPlayer; season: number; note?: string | null }) {
  return (
    <PlayerRow
      bleed
      player={{ id: p.id, name: p.fullName, short: shortName(p.fullName, p.position), position: p.position, nflTeam: p.team, injury: p.injuryStatus, espnId: p.espnId }}
      line3={<span className="truncate text-muted">{note || contractEndLine(p, season)}</span>}
      cols={[
        { label: "Salary", value: money(p.salary) },
        { label: "Yrs", value: p.contractYears },
      ]}
    />
  );
}

export async function TradesSegment({ ctx, tab: tabParam, basePath = "/moves?seg=trades" }: TradesSegmentProps) {
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const myId = myTeam?.id ?? null;
  const [rules, win, receivedRows, sentRows, reviewRows, leagueTrades, block, bench] = await Promise.all([
    // league-state locks (my team out of the playoffs, pick seasons whose rookie draft is under way) applied to the rules
    db.team
      .findMany({ where: { leagueId: league.id }, select: { id: true, name: true } })
      .then((teams) => tradeLocksFor({ id: league.id, season: ctx.season, phase: league.phase }, settings, myId, teams))
      .then((locks) => withViewerLocks(rulesSummary(settings, league.phase, ctx.week, ctx.season), locks)),
    loadTradeWindowInfo(ctx),
    myId
      ? db.trade.findMany({ where: { leagueId: league.id, status: "PROPOSED", proposerTeamId: { not: myId }, teams: { some: { teamId: myId } } }, include: tradeViewInclude, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    myId ? db.trade.findMany({ where: { leagueId: league.id, status: "PROPOSED", proposerTeamId: myId }, include: tradeViewInclude, orderBy: { createdAt: "desc" } }) : Promise.resolve([]),
    db.trade.findMany({ where: { leagueId: league.id, status: "ACCEPTED" }, include: tradeViewInclude, orderBy: { acceptedAt: "asc" } }),
    // this season's done, vetoed and undone trades (the states /trades/history lists), newest first
    loadRecentTradeRows(league.id, tz, LEAGUE_SHOWN, { season: ctx.season, statuses: HISTORY_TRADE_STATUSES }),
    myId && settings.trades.showTradeBlock ? loadMyBlock(league.id, myId) : Promise.resolve([]),
    myId ? loadShopBench(league.id, myId, ctx.season, ctx.week) : Promise.resolve(null),
  ]);
  const counts = { received: receivedRows.length, sent: sentRows.length, review: reviewRows.length };
  const anyOffers = counts.received + counts.sent + counts.review > 0;
  const picked = (["received", "sent", "review"] as const).includes(tabParam as OfferTab) ? (tabParam as OfferTab) : null;
  const tab: OfferTab = picked ?? (counts.received ? "received" : counts.review ? "review" : "sent");
  const offerRows = tab === "received" ? receivedRows : tab === "sent" ? sentRows : reviewRows;
  const offerViews = await loadTradeViews(league.id, offerRows, { settings, season: ctx.season, viewerTeamId: myId });

  const lockedSeasons = (rules.lockedPickSeasons ?? []).map((l) => l.season);
  const now = Date.now();
  const acceptInfo = new Map<string, AcceptInfo>();
  if (tab === "received" && myId) {
    const state = { leagueId: league.id, season: ctx.season, phase: league.phase, week: ctx.week, settings };
    await Promise.all(offerViews.map(async (v) => acceptInfo.set(v.id, await acceptInfoFor(v, myId, state))));
  }

  const actionsFor = (t: TradeView) => {
    if (tab === "received") {
      const me = t.teams.find((x) => x.teamId === myId);
      const info = acceptInfo.get(t.id);
      if (me?.accepted)
        return (
          <span className="text-footnote font-semibold text-win">
            You accepted. Waiting on{" "}
            {t.teams
              .filter((x) => !x.accepted)
              .map((x, i) => (
                <Fragment key={x.teamId}>
                  {i > 0 && ", "}
                  <TeamName team={{ id: x.teamId, name: x.name }} manager={x.manager} wrap />
                </Fragment>
              ))}
            .
          </span>
        );
      return (
        <>
          {info?.errors.length ? (
            <Alert tone="error" className="w-full">
              {info.errors.join(" ")}
            </Alert>
          ) : null}
          {rules.windowOpen ? (
            <RespondButtons
              size="sm"
              tradeId={t.id}
              dropsNeeded={info?.dropsNeeded ?? 0}
              capOverBy={info?.capOverBy ?? 0}
              capLimit={info?.capLimit ?? null}
              capLimitLabel={info?.capLimitLabel}
              capBefore={info?.capBefore}
              capAfter={info?.capAfter}
              candidates={info?.candidates ?? []}
            />
          ) : (
            <span className="text-footnote text-muted">{rules.windowReason ?? "Trading is closed."}</span>
          )}
        </>
      );
    }
    if (tab === "sent") return <CancelOfferButton tradeId={t.id} size="sm" />;
    const involved = !!myId && t.teams.some((x) => x.teamId === myId);
    const canVote = canVoteOnTrade(settings, t.teams.map((x) => x.teamId), myId);
    const held = draftHeldSeasons(t.assets, lockedSeasons);
    const voteOpen = !!t.reviewEndsAt && t.reviewEndsAt.getTime() > now;
    const waiting = held.length > 0 && !voteOpen;
    return (
      <>
        {waiting && <span className="text-footnote font-semibold text-warn">Waiting for {rookieDraftsText(held)} to finish.</span>}
        {!!t.reviewEndsAt && !voteOpen && !held.length && <span className="text-footnote text-muted">League review ended.</span>}
        {voteOpen && canVote && (
          <VoteButtons size="sm" tradeId={t.id} mine={t.votes.mine} approve={t.votes.approve} veto={t.votes.veto} required={t.votes.required} showCounts={settings.commissioner.publicTradeVotes || ctx.isCommish} />
        )}
        {voteOpen && involved && !canVote && (
          <span className="text-footnote text-muted">
            League review in progress · {t.votes.veto}/{t.votes.required} vetoes · {timeLeft(t.reviewEndsAt)}
          </span>
        )}
        {!t.reviewEndsAt && !ctx.isCommish && <span className="text-footnote text-muted">Waiting for commissioner approval.</span>}
        {ctx.isCommish && (
          <span className="ml-auto flex flex-wrap gap-2">
            <CommishTradeButton tradeId={t.id} kind="approve" size="sm" />
            <CommishTradeButton tradeId={t.id} kind="veto" size="sm" />
          </span>
        )}
      </>
    );
  };

  const empty: Record<OfferTab, { title: string; sub: string }> = {
    received: { title: "No Offers for You", sub: "Offers other managers send you show up here." },
    sent: { title: "No Offers Sent", sub: "Offers you send wait here until the other team answers." },
    review: {
      title: "Nothing in Review",
      sub:
        settings.trades.reviewType === "NONE"
          ? "Trades process as soon as every team accepts."
          : settings.trades.reviewType === "COMMISSIONER"
            ? "Accepted trades wait here for commissioner approval."
            : "Accepted trades wait here for the league vote.",
    },
  };
  const offersInfo = (
    <>
      Offers sent to you (Received), offers you sent (Sent) and accepted trades waiting on {settings.trades.reviewType === "COMMISSIONER" ? "commissioner approval" : settings.trades.reviewType === "LEAGUE_VOTE" ? "the league vote" : "processing"} (In Review). Offers expire after{" "}
      {rules.offerExpirationHours} hours. League jumps to this season&apos;s completed trades.
    </>
  );
  // the bar value: "RECEIVED: 1 · SENT: 2" (whichever are not zero)
  const offerPairs = [counts.received ? { label: "Received", value: counts.received } : null, counts.sent ? { label: "Sent", value: counts.sent } : null].filter(
    (x): x is { label: string; value: number } => !!x,
  );
  const offersValue = offerPairs.length ? <BarTotal label={offerPairs[0].label} value={offerPairs[0].value} second={offerPairs[1] ?? null} /> : undefined;

  // tile row + sheets
  const rulesData = tradeRulesSheetData(rules, win, settings, ctx.week);
  const closedData = win.open ? null : tradingClosedData(win, settings, league.phase);
  const viewerBlocked = win.open && !rules.windowOpen;
  const canPropose = !!myTeam && rules.windowOpen;
  const proposeReason = !myTeam ? "You don't manage a team in this league." : viewerBlocked ? rules.windowReason : null;

  const chips: { key: string; label: string; count: number | null; href: string; active: boolean }[] = [
    { key: "received", label: "Received", count: counts.received || null, href: withTab(basePath, "received"), active: tabParam !== "recent" && tab === "received" },
    { key: "sent", label: "Sent", count: counts.sent || null, href: withTab(basePath, "sent"), active: tabParam !== "recent" && tab === "sent" },
    { key: "review", label: "In Review", count: counts.review || null, href: withTab(basePath, "review"), active: tabParam !== "recent" && tab === "review" },
    { key: "recent", label: "League", count: null, href: withTab(basePath, "recent", "#league-trades"), active: tabParam === "recent" },
  ];

  return (
    <div className="space-y-6">
      <TradeLiveRefresh leagueId={league.id} />
      <TradeTiles
        canPropose={canPropose}
        proposeReason={proposeReason}
        closed={closedData ?? (viewerBlocked ? { tiles: [], sentence: rules.windowReason ?? "Your team can't trade right now." } : null)}
        rules={rulesData}
        showBlock={settings.trades.showTradeBlock}
        isCommish={ctx.isCommish}
        reviewCount={ctx.isCommish && settings.trades.reviewType === "COMMISSIONER" ? counts.review : 0}
        className="sm:max-w-[560px]"
      />
      {!myTeam && <Alert tone="info">You don&apos;t manage a team here, so you can follow trades but not make them.</Alert>}

      <SectionBar title="Offers" info={offersInfo} value={offersValue} id="offers">
        {anyOffers || picked ? (
          <>
            <nav aria-label="Offer lists" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
              {chips.map((c) => (
                <Chip key={c.key} href={c.href} active={c.active} count={c.count} scroll={false}>
                  {c.label}
                </Chip>
              ))}
            </nav>
            {offerViews.length ? (
              <div className="space-y-3">
                {offerViews.map((t) => (
                  <TradeCard key={t.id} trade={t} tz={tz} viewerTeamId={myId} actions={actionsFor(t)} />
                ))}
              </div>
            ) : (
              <EmptyRow icon={<Icon name="moves" size={20} />} title={empty[tab].title} sub={empty[tab].sub} />
            )}
          </>
        ) : (
          <EmptyRow icon={<Icon name="moves" size={20} />} title="No Open Offers" sub="Trade offers show up here." />
        )}
      </SectionBar>

      <SectionBar title="League Trades" value={<BarTotal label="This Season" value={leagueTrades.total} />} id="league-trades">
        {leagueTrades.rows.length ? (
          <ul>
            {leagueTrades.rows.map((t) => (
              <TradeRow key={t.id} trade={t} myTeamId={myId} />
            ))}
          </ul>
        ) : (
          <EmptyRow icon={<Icon name="moves" size={20} />} title="No Trades Yet" sub={`Completed league trades from ${ctx.season} show up here.`} />
        )}
        <SeeAll href="/trades/history">Every League Trade</SeeAll>
      </SectionBar>

      {myTeam && (
        <section aria-labelledby="trade-block-title" className="space-y-4">
          <SectionHeader title="Trade Block" id="trade-block-title" className="mb-0" />
          {settings.trades.showTradeBlock && (
            <SectionBar title="Your Block" value={block.length ? <BarTotal label="Listed" value={block.length} /> : undefined} id="your-block">
              {block.length ? (
                <>
                  <div>
                    {block.map((b) =>
                      b.kind === "player" ? (
                        <ShopRow key={b.id} p={b.player} season={ctx.season} note={b.note} />
                      ) : b.kind === "pick" ? (
                        <TradeAssetShell key={b.id} lead={<PickIcon round={b.pick.round} size={48} />} title={pickTitle(b.pick)} sub={b.note || pickOriginPhrase(b.pick, myTeam.id, myTeam.name)} />
                      ) : (
                        <TradeAssetShell
                          key={b.id}
                          lead={
                            <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-sunken text-muted">
                              <Icon name="magnifier" size={20} />
                            </span>
                          }
                          title={b.position ? `Looking for a ${b.position}` : "Looking for help"}
                          sub={b.note}
                        />
                      ),
                    )}
                  </div>
                  <SeeAll href="/trades/block">Manage Your Block</SeeAll>
                </>
              ) : (
                <EmptyRow
                  icon={<Icon name="plus" size={20} />}
                  title="Nobody on Your Block"
                  sub="Other managers see who you're shopping."
                  action={
                    <Link href="/trades/block" className={buttonClass("tinted", "sm")}>
                      List
                    </Link>
                  }
                />
              )}
            </SectionBar>
          )}
          {bench && bench.players.length > 0 && (
            <SectionBar
              title={bench.lineupKnown ? "Shop Your Bench" : "Shop Your Roster"}
              info={bench.lineupKnown ? "Your bench players, highest salary first: the contracts other teams might take on in a trade." : "Your players, highest salary first (no lineup is set yet this season)."}
              value={<BarTotal label="Players" value={bench.players.length} />}
              id="shop-bench"
            >
              <ShowMore initial={SHOP_COUNT} moreLabel={bench.players.length > SHOP_COUNT ? `Show ${bench.players.length - SHOP_COUNT} More` : undefined}>
                {bench.players.map((p) => (
                  <ShopRow key={p.id} p={p} season={ctx.season} />
                ))}
              </ShowMore>
            </SectionBar>
          )}
        </section>
      )}
    </div>
  );
}
