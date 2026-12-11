// Trade page (v4 trade-sheet anatomy) — "What is in this deal, how is it going, and what do I need to do?"
// Title + date line → scoreboard (discs, records, salary in, player / pick / budget counts) → the commissioner's
// reversal reason → Your Move (accept with drops, counter, decline, withdraw, votes, commissioner tools) → each side as
// a section (what it received; tap a player for his card; value breakdown behind a tap) → How It's Going (points
// since the trade) → message. Desktop adds a side column: Value (fairness verdict + bar, raw / adjusted / net), Cap &
// Roster, League Vote and the Timeline (with counter-offer links).
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Alert, ButtonLink, GreyBox, ListRow, Meter, PageHeader, TeamName, YouTag } from "@/components/ui/core";
import { BarTotal, SectionBar } from "@/components/ui/viz";
import { Icon } from "@/components/ui/icons";
import { StatusBadge, TeamPhrase, TradeAssetRow, TradeTimeline, salaryIn, shortDay, subLine, tradeCardDate, type TeamRef } from "@/components/trades/trade-card";
import { tradeStatusWord } from "@/components/trades/trade-row";
import { CancelOfferButton, CommishTradeButton, RespondButtons, TradeLiveRefresh, VoteButtons } from "@/components/trades/trade-actions";
import { CapLine, ComponentList, FairnessMeter, TeamText } from "@/components/trades/value-display";
import { canViewTrade, loadTradeViews, tradeViewInclude } from "@/lib/trades/views";
import { acceptInfoFor } from "@/lib/trades/respond";
import { howItsGoing, tradeResults } from "@/lib/trades/results";
import { canVoteOnTrade, tradeWindow } from "@/lib/trades/rules";
import { draftHeldSeasons, rookieDraftsText } from "@/lib/trades/execute";
import { lockedPickSeasons } from "@/lib/draft/trading";
import { fmtWhen, money, pickTitle, timeLeft } from "@/lib/trades/format";
import { OUTLOOK_LABEL, fmtValue } from "@/lib/value/model";
import { cn, fmtPts } from "@/lib/utils";
import { teamLabel } from "@/lib/manager-label";
import { HowItsGoing, TradeScoreboard } from "./trade-sheet-bits";

export const metadata = { title: "Trade" };

const TITLE: Record<string, string> = {
  PROPOSED: "Trade Offer",
  COUNTERED: "Countered Offer",
  ACCEPTED: "Trade in Review",
  COMPLETED: "Completed Trade",
  REJECTED: "Declined Offer",
  CANCELLED: "Cancelled Offer",
  VETOED: "Vetoed Trade",
  EXPIRED: "Expired Offer",
  REVERSED: "Reversed Trade",
};

export default async function TradeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getLeagueContext();
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const row = await db.trade.findUnique({ where: { id }, include: tradeViewInclude });
  if (!row || row.leagueId !== league.id) notFound();
  if (!canViewTrade(row, { teamId: myTeam?.id ?? null, isCommish: ctx.isCommish })) notFound();
  const [trade] = await loadTradeViews(league.id, [row], { settings, season: ctx.season, viewerTeamId: myTeam?.id });
  const ev = trade.evaluation;
  const myId = myTeam?.id ?? null;
  const involved = !!myId && trade.teams.some((t) => t.teamId === myId);
  const meInTrade = trade.teams.find((t) => t.teamId === myId);
  const settled = trade.status === "COMPLETED" || trade.status === "REVERSED";
  const window = tradeWindow(settings, league.phase, ctx.week);

  const [results, acceptInfo, resolver, parent] = await Promise.all([
    trade.status === "COMPLETED" ? tradeResults(league.id, [{ id: trade.id, season: trade.season, week: trade.week, assets: row.assets }], settings) : Promise.resolve(null),
    trade.status === "PROPOSED" && meInTrade && !meInTrade.accepted && myId !== trade.proposerTeamId
      ? acceptInfoFor(trade, myId!, { leagueId: league.id, season: ctx.season, phase: league.phase, week: ctx.week, settings })
      : Promise.resolve(null),
    trade.resolvedById ? db.user.findUnique({ where: { id: trade.resolvedById }, select: { name: true } }) : Promise.resolve(null),
    trade.parentTradeId ? db.trade.findUnique({ where: { id: trade.parentTradeId }, select: { id: true, status: true, createdAt: true, teams: { select: { teamId: true } } } }) : Promise.resolve(null),
  ]);
  // picks of a rookie draft that is under way (draft.rookie.tradingDuringDraft off) can't change hands: an accepted
  // trade waits for the draft (trades/jobs.ts settleReviewedTrade, DRAFT_LOCKED; approval is refused) and a completed
  // one can't be reversed until it's over (execute.ts reverseTrade)
  const checkHolds = (trade.status === "ACCEPTED" || (trade.status === "COMPLETED" && ctx.isCommish)) && trade.assets.some((a) => a.type === "PICK");
  const heldSeasons = checkHolds ? draftHeldSeasons(trade.assets, await lockedPickSeasons(league.id, settings)) : [];
  const reverseHold = trade.status === "COMPLETED" && heldSeasons.length ? `Can't be reversed while ${rookieDraftsText(heldSeasons)} ${heldSeasons.length === 1 ? "is" : "are"} under way` : null;
  const reviewOver = !!trade.reviewEndsAt && trade.reviewEndsAt.getTime() <= Date.now();
  const draftWait = trade.status === "ACCEPTED" && heldSeasons.length ? `Waiting for ${rookieDraftsText(heldSeasons)} to finish` : null;
  const heldPicks = `${heldSeasons.join(" and ")} picks can't change hands while ${rookieDraftsText(heldSeasons)} ${heldSeasons.length === 1 ? "is" : "are"} under way`;
  const viewer = { teamId: myId, isCommish: ctx.isCommish };
  // linked offers are only shown when this viewer could open them (private offers stay private)
  const parentVisible = parent && canViewTrade(parent, viewer) ? parent : null;
  const counters = trade.counters.filter((c) => canViewTrade({ status: c.status, teams: trade.teams }, viewer));
  const multi = trade.teams.length > 2;
  const teamById = new Map(trade.teams.map((t) => [t.teamId, t]));
  const teamOf = (tid: string): TeamRef => {
    const t = teamById.get(tid);
    return t ? { id: t.teamId, name: t.name } : { name: "another team" };
  };
  // a trade team in a sentence ("Proposed by Avery - Gridiron Gang")
  const nameIn = (t: { teamId: string; name: string; manager: string | null }) => <TeamName team={{ id: t.teamId, name: t.name }} manager={t.manager} wrap />;
  const labelOf = (tid: string, name: string) => teamLabel(name, teamById.get(tid)?.manager);
  const going = results ? howItsGoing({ id: trade.id, teams: trade.teams, assets: row.assets }, results) : null;

  // status-specific actions for this viewer
  const actions: React.ReactNode[] = [];
  if (trade.status === "PROPOSED") {
    if (meInTrade && !meInTrade.accepted && myId !== trade.proposerTeamId && window.open)
      actions.push(
        <RespondButtons
          key="respond"
          tradeId={trade.id}
          dropsNeeded={acceptInfo?.dropsNeeded ?? 0}
          capOverBy={acceptInfo?.capOverBy ?? 0}
          capLimit={acceptInfo?.capLimit ?? null}
          capLimitLabel={acceptInfo?.capLimitLabel}
          capBefore={acceptInfo?.capBefore}
          capAfter={acceptInfo?.capAfter}
          candidates={acceptInfo?.candidates ?? []}
        />,
      );
    if (myId === trade.proposerTeamId) actions.push(<CancelOfferButton key="cancel" tradeId={trade.id} />);
  }
  // voting closes when the review ends (voteTradeAction), even if the trade then waits for a rookie draft
  if (trade.status === "ACCEPTED" && trade.reviewEndsAt && !reviewOver && canVoteOnTrade(settings, trade.teams.map((t) => t.teamId), myId))
    actions.push(<VoteButtons key="vote" tradeId={trade.id} mine={trade.votes.mine} approve={trade.votes.approve} veto={trade.votes.veto} required={trade.votes.required} showCounts={settings.commissioner.publicTradeVotes || ctx.isCommish} />);
  if (ctx.isCommish) {
    if (trade.status === "ACCEPTED")
      actions.push(<CommishTradeButton key="ap" tradeId={trade.id} kind="approve" />, <CommishTradeButton key="ve" tradeId={trade.id} kind="veto" />, <CommishTradeButton key="cn" tradeId={trade.id} kind="cancel" />);
    if (trade.status === "PROPOSED")
      actions.push(<CommishTradeButton key="fc" tradeId={trade.id} kind="force" />, <CommishTradeButton key="ve" tradeId={trade.id} kind="veto" />, <CommishTradeButton key="cn" tradeId={trade.id} kind="cancel" />);
    if (trade.status === "COMPLETED")
      actions.push(
        reverseHold ? (
          <span key="rv" className="self-center text-footnote font-semibold text-warn">
            {reverseHold}.
          </span>
        ) : (
          <CommishTradeButton key="rv" tradeId={trade.id} kind="reverse" />
        ),
      );
  }

  // label: what the step shows (a team in the §4.4 form); text: the same words as a string (to skip a note that repeats it)
  const proposerTeam = teamById.get(trade.proposerTeamId);
  const events: { label: React.ReactNode; text: string; at: Date | null; tone: "good" | "bad" | "pending"; note?: string | null }[] = [
    { label: <>Proposed by {proposerTeam ? nameIn(proposerTeam) : "another team"}</>, text: `Proposed by ${proposerTeam?.name ?? "another team"}`, at: trade.createdAt, tone: "good" },
    ...trade.teams
      .filter((t) => t.teamId !== trade.proposerTeamId)
      .map((t) => ({
        label: t.accepted ? <>{nameIn(t)} accepted</> : t.respondedAt ? <>{nameIn(t)} responded</> : <>Waiting on {nameIn(t)}</>,
        text: t.accepted ? `${t.name} accepted` : t.respondedAt ? `${t.name} responded` : `Waiting on ${t.name}`,
        at: t.respondedAt,
        tone: (t.accepted ? "good" : t.respondedAt ? "bad" : "pending") as "good" | "bad" | "pending",
      })),
  ];
  if (trade.status === "ACCEPTED") {
    const review = trade.reviewEndsAt ? (reviewOver ? "League review ended" : `League review ends (${timeLeft(trade.reviewEndsAt)})`) : "Awaiting commissioner approval";
    events.push({ label: review, text: review, at: trade.reviewEndsAt, tone: reviewOver ? "good" : "pending" });
    if (draftWait && (reviewOver || !trade.reviewEndsAt)) events.push({ label: draftWait, text: draftWait, at: null, tone: "pending" });
  }
  if (trade.completedAt) events.push({ label: "Trade processed", text: "Trade processed", at: trade.completedAt, tone: "good", note: trade.status === "COMPLETED" ? trade.resolutionNote : null });
  if (["REJECTED", "CANCELLED", "VETOED", "EXPIRED", "COUNTERED", "REVERSED"].includes(trade.status)) {
    const ended = tradeStatusWord(trade.status) + (resolver ? ` by ${resolver.name}` : "");
    events.push({ label: ended, text: ended, at: trade.updatedAt, tone: "bad", note: trade.status === "REVERSED" ? null : trade.resolutionNote });
  }

  const showVotes = settings.commissioner.publicTradeVotes || ctx.isCommish;
  const canCounter = involved && trade.status === "PROPOSED" && myId !== trade.proposerTeamId;
  const when = `${shortDay(tradeCardDate(trade), tz)} · Week ${trade.week}`;
  const left = trade.status === "PROPOSED" ? timeLeft(trade.expiresAt) : trade.status === "ACCEPTED" ? timeLeft(trade.reviewEndsAt) : null;

  const yourMove = actions.length > 0 && (
    <SectionBar title="Your Move" sticky={false} value={left && left !== "ended" ? <BarTotal label={trade.status === "ACCEPTED" ? "Review" : "Expires"} value={left} /> : undefined}>
      <div className="flex flex-wrap gap-2 py-3">{actions}</div>
      {trade.status === "PROPOSED" && trade.expiresAt && (
        <p className="pb-2 text-footnote text-muted">
          Offer expires {fmtWhen(trade.expiresAt, tz)} · {timeLeft(trade.expiresAt)}
        </p>
      )}
    </SectionBar>
  );

  const valueBlock = ev && (
    <SectionBar
      title="Value"
      sticky={false}
      info={
        <p>
          Each side&apos;s total uses a consolidation adjustment: one stud is worth more than two mid-level pieces with the same raw sum. Net = what a team gets minus what it sends.{" "}
          {trade.evaluationSource === "snapshot" ? "Values are from the time of the trade." : "Values are live, for the team receiving."}
        </p>
      }
      value={<span className="font-label text-label uppercase text-muted">{trade.evaluationSource === "snapshot" ? "At the trade" : "Live"}</span>}
    >
      <FairnessMeter
        className="py-3"
        compact
        teams={ev.teams.map((t) => ({ teamId: t.teamId, name: t.name, label: labelOf(t.teamId, t.name), received: t.received, net: t.net, outlook: t.outlook }))}
        fairness={ev.fairness}
        verdict={ev.verdict}
        tone={ev.verdictTone}
      />
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {ev.teams.map((t) => (
          <ListRow
            key={t.teamId}
            className="px-0"
            title={<TeamName team={{ id: t.teamId, name: t.name }} />}
            titleText={labelOf(t.teamId, t.name)}
            subtitle={`${OUTLOOK_LABEL[t.outlook]} · raw ${fmtValue(t.receivedRaw)} · adj. ${t.consolidation >= 0 ? "+" : ""}${fmtValue(t.consolidation)} · gets ${fmtValue(t.received)}`}
            value={`${t.net >= 0 ? "+" : "−"}${fmtValue(Math.abs(t.net))}`}
            valueSub="net"
            valueTone={t.net >= 0 ? "good" : "bad"}
            mine={t.teamId === myId}
          />
        ))}
      </ul>
      {ev.warnings.length > 0 && (
        <ul className="space-y-1 border-t border-line py-3">
          {ev.warnings.map((w) => (
            <li key={w} className="text-footnote text-warn">
              <TeamText text={w} teams={ev.teams.map((t) => ({ id: t.teamId, name: t.name }))} wrap nameClassName="font-medium" />
            </li>
          ))}
        </ul>
      )}
    </SectionBar>
  );

  const capBlock = ev && ev.teams.some((t) => (t.cap && settings.salaryCap.enabled) || t.roster) && (
    <SectionBar title={settings.salaryCap.enabled ? "Cap & Roster" : "Roster"} sticky={false} value={<span className="font-label text-label uppercase text-muted">{settled ? "At the trade" : "If processed now"}</span>}>
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {ev.teams.map((t) => (
          <li key={t.teamId} className="py-2.5">
            <div className="flex min-w-0 text-headline text-ink">
              <TeamName team={{ id: t.teamId, name: t.name }} title={labelOf(t.teamId, t.name)} />
            </div>
            {t.cap && settings.salaryCap.enabled && (
              <div>
                <CapLine before={t.cap.before} after={t.cap.after} cap={t.cap.cap} label={`${trade.season}`} />
              </div>
            )}
            {t.cap && settings.salaryCap.enabled && t.cap.nextBefore !== t.cap.nextAfter && (
              <div>
                <CapLine before={t.cap.nextBefore} after={t.cap.nextAfter} cap={t.cap.nextCap} label={`${trade.season + 1}`} />
              </div>
            )}
            {t.roster && (
              <div className="numeral text-footnote text-muted">
                Active roster {t.roster.activeBefore} → <b className={cn("text-ink", t.roster.overflow > 0 && t.roster.activeAfter > t.roster.activeBefore && "text-loss")}>{t.roster.activeAfter}</b> / {t.roster.max}
              </div>
            )}
          </li>
        ))}
      </ul>
    </SectionBar>
  );

  const voteBlock = trade.reviewEndsAt && (
    <SectionBar title="League Vote" sticky={false} value={<span className="font-label text-label uppercase text-muted">{trade.status === "ACCEPTED" ? `Review ${timeLeft(trade.reviewEndsAt)}` : "Review ended"}</span>}>
      <div className="py-3">
        <Meter value={trade.votes.veto} max={Math.max(1, trade.votes.required)} tone={trade.votes.veto >= trade.votes.required ? "bad" : "neutral"} caption="Vetoes to block" valueText={`${trade.votes.veto} / ${trade.votes.required}`} />
        {trade.status !== "ACCEPTED" && <p className="mt-1 text-footnote text-muted">Review ended {fmtWhen(trade.reviewEndsAt, tz)}</p>}
        {showVotes && <p className="mt-2 text-footnote text-muted">{trade.votes.approve} approve</p>}
      </div>
      {showVotes && trade.votes.list.length > 0 && (
        <ul className="text-callout [&>li+li]:border-t [&>li+li]:border-line">
          {trade.votes.list.map((v) => (
            <li key={v.teamId} className="flex min-h-11 items-center justify-between gap-2">
              <TeamName team={{ id: v.teamId, name: v.teamName }} title={labelOf(v.teamId, v.teamName)} />
              <span className={v.vote === "VETO" ? "font-semibold text-loss" : "font-semibold text-win"}>{v.vote === "VETO" ? "Veto" : "Approve"}</span>
            </li>
          ))}
        </ul>
      )}
    </SectionBar>
  );

  const timelineBlock = (
    <SectionBar title="Timeline" sticky={false}>
      {(trade.status === "PROPOSED" || trade.status === "ACCEPTED") && (
        <div className="border-b border-line py-3">
          <TradeTimeline trade={trade} tz={tz} />
        </div>
      )}
      <ol className="space-y-3 py-3">
        {events.map((e, i) => (
          <li key={i} className="flex items-start gap-2.5 text-callout">
            <span className={cn("mt-0.5 shrink-0", e.tone === "good" ? "text-win" : e.tone === "bad" ? "text-loss" : "text-warn")}>
              <Icon name={e.tone === "good" ? "checkCircle" : e.tone === "bad" ? "warn" : "clock"} size={16} />
            </span>
            <div className="min-w-0">
              <div className="font-semibold text-ink">{e.label}</div>
              {e.at && <div className="text-footnote text-muted">{fmtWhen(e.at, tz, { withYear: true })}</div>}
              {e.note && e.note !== e.text && <div className="text-footnote text-muted">{e.note}</div>}
            </div>
          </li>
        ))}
      </ol>
      {(parentVisible || counters.length > 0) && (
        <div className="space-y-1 border-t border-line py-2 text-footnote">
          {parentVisible && (
            <div>
              Counter to{" "}
              <Link href={`/trades/${parentVisible.id}`} className="link">
                the original offer
              </Link>{" "}
              ({tradeStatusWord(parentVisible.status)})
            </div>
          )}
          {counters.map((c) => (
            <div key={c.id}>
              Countered with{" "}
              <Link href={`/trades/${c.id}`} className="link">
                a new offer
              </Link>{" "}
              ({tradeStatusWord(c.status)}) · {fmtWhen(c.createdAt, tz)}
            </div>
          ))}
        </div>
      )}
    </SectionBar>
  );

  return (
    <div>
      <TradeLiveRefresh leagueId={league.id} />
      <PageHeader
        kicker={
          <Link href="/moves?seg=trades" className="-my-2 inline-flex min-h-8 items-center gap-1 hover:underline max-md:hidden">
            <Icon name="chevronLeft" size={13} /> Trades
          </Link>
        }
        title={TITLE[trade.status] ?? "Trade"}
        shortTitle="Trade"
        subtitle={
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {trade.status !== "REVERSED" && trade.status !== "COMPLETED" && <StatusBadge status={trade.status} />}
            <span>{when}</span>
          </span>
        }
        actions={
          canCounter ? (
            <ButtonLink href={`/trades/new?counter=${trade.id}`} variant="secondary" className="max-md:hidden">
              Counter Offer
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <TradeScoreboard trade={trade} viewerTeamId={myId} />

          {trade.status === "REVERSED" && (
            <GreyBox title="Reversed by the Commissioner" icon={<Icon name="warn" size={20} className="text-warn" />}>
              <p className="[text-wrap:pretty]">{trade.resolutionNote ? `“${trade.resolutionNote}”` : "The commissioner undid this trade: every player and pick went back."}</p>
              {resolver && <p className="mt-1 text-footnote text-muted">{resolver.name} · {fmtWhen(trade.updatedAt, tz, { withYear: true })}</p>}
            </GreyBox>
          )}
          {trade.message && (
            <GreyBox title="Message" icon={<Icon name="chatBubble" size={20} />}>
              <p className="italic [text-wrap:pretty]">“{trade.message}”</p>
            </GreyBox>
          )}

          {acceptInfo?.errors.length ? (
            <Alert tone="error">
              {acceptInfo.errors.map((e, i) => (
                <span key={e}>
                  {i > 0 && " "}
                  <TeamText text={e} teams={trade.teams.map((t) => ({ id: t.teamId, name: t.name, manager: t.manager }))} wrap />
                </span>
              ))}
            </Alert>
          ) : null}
          {trade.status === "PROPOSED" && meInTrade && !meInTrade.accepted && !window.open && <Alert tone="warn">{window.reason}</Alert>}
          {draftWait && (
            <Alert tone="info">
              {reviewOver || !trade.reviewEndsAt ? (
                <>
                  <b>{draftWait}.</b> {reviewOver ? `The league review is over, but ${heldPicks}: the trade goes through once it's complete.` : `${heldPicks}, so the commissioner can approve this trade once it's complete.`}
                </>
              ) : (
                `${heldPicks}. If it's still going when the review ends, the trade waits for it to finish.`
              )}
            </Alert>
          )}
          {ctx.isCommish && involved && trade.status === "ACCEPTED" && settings.trades.reviewType === "COMMISSIONER" && (
            <Alert tone="info">You&apos;re a party to this trade. If you approve it yourself, the approval is recorded in the commissioner audit log for the league to see.</Alert>
          )}

          {/* phones: the actions come first (the desktop copy sits in the side column) */}
          {yourMove && <div className="lg:hidden">{yourMove}</div>}

          {trade.teams.map((t) => {
            const incoming = trade.assets.filter((a) => a.toTeamId === t.teamId);
            const withValue = incoming.filter((a) => a.components.length > 0);
            return (
              <SectionBar
                key={t.teamId}
                sticky={false}
                title={
                  <span className="flex min-w-0 items-center gap-1.5">
                    {/* an open offer names the manager on the line under the bar, so the bar shows the team name alone */}
                    <TeamName team={{ id: t.teamId, name: t.name }} manager={trade.status === "PROPOSED" && t.managerName ? null : t.manager} />
                    {t.teamId === myId && <YouTag />}
                  </span>
                }
                value={<BarTotal label="Salary In" value={money(salaryIn(trade, t.teamId))} />}
              >
                {trade.status === "PROPOSED" && (
                  <p className="pt-2 text-footnote text-muted">
                    {t.managerName ? `${t.managerName} · ` : ""}
                    <span className={t.accepted ? "font-semibold text-win" : "font-semibold"}>{t.accepted ? "Accepted" : t.teamId === trade.proposerTeamId ? "Proposed" : "Hasn't answered yet"}</span>
                  </p>
                )}
                {incoming.length ? (
                  <div>
                    {incoming.map((a) => {
                      const res = a.player ? results?.players.get(`${trade.id}:${a.player.id}`) : undefined;
                      let extra: React.ReactNode = undefined;
                      if (a.type === "PLAYER" && res) {
                        const h = a.holder;
                        const moved = res.currentTeamId === t.teamId ? null : !h ? "Not on a roster now" : h.teamId === myId ? "Now with your team" : <TeamPhrase before="Now with" team={{ id: h.teamId, name: h.name }} />;
                        extra = subLine(
                          [
                            <span key="pts" className="min-w-0 truncate">
                              <b className="numeral font-bold text-ink">{fmtPts(res.total, 1)}</b> pts since · {res.startedWeeks} start{res.startedWeeks === 1 ? "" : "s"}
                            </span>,
                            moved,
                          ],
                          { className: "text-muted" },
                        );
                      } else if (a.type === "PLAYER" && a.rosPoints !== undefined && !settled) {
                        extra = <span className="truncate text-muted">{`${fmtPts(a.rosPoints, 1)} proj pts rest of season${a.retainPercent ? ` · ${a.retainPercent}% salary retained` : ""}`}</span>;
                      }
                      return <TradeAssetRow key={a.id} trade={trade} asset={a} viewerTeamId={myId} teamOf={teamOf} multi={multi} extra={extra} />;
                    })}
                  </div>
                ) : (
                  <p className="py-3 text-footnote text-muted">Nothing: roster relief only.</p>
                )}
                {t.drops.length > 0 && (
                  <p className="border-t border-line py-2 text-footnote text-muted">
                    Drops to make room: <b className="text-ink">{t.drops.map((d) => `${d.fullName} (${d.position})`).join(", ")}</b>
                  </p>
                )}
                {withValue.length > 0 && (
                  <details className="group border-t border-line">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-callout text-brand-600 dark:text-brand-400 [&::-webkit-details-marker]:hidden">
                      Value Breakdown
                      <Icon name="chevronDown" size={14} className="transition-transform group-open:rotate-180" />
                    </summary>
                    <ul className="space-y-3 pb-3">
                      {withValue.map((a) => (
                        <li key={a.id}>
                          <div className="flex items-baseline justify-between gap-3 text-callout">
                            <span className="min-w-0 truncate font-semibold text-ink">{a.player?.fullName ?? (a.pick ? pickTitle(a.pick) : a.type === "FAAB" ? `${money(a.faabAmount ?? 0)} Waiver Budget` : a.label)}</span>
                            <span className="numeral shrink-0 font-bold text-ink">{fmtValue(a.value)}</span>
                          </div>
                          <ComponentList components={a.components} className="mt-1 rounded-tile bg-sunken px-3 py-2" />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </SectionBar>
            );
          })}

          {going && (
            <SectionBar
              title="How It's Going"
              sticky={false}
              info={<p>Fantasy points the players each team received have scored since the trade (for any team), with the points scored in that team&apos;s lineup and the number of starts. The bar splits the points between the sides.</p>}
              value={<span className="font-label text-label uppercase text-muted">Since Week {trade.week}</span>}
            >
              <HowItsGoing trade={trade} sides={going} viewerTeamId={myId} />
            </SectionBar>
          )}

          {canCounter && (
            <ButtonLink href={`/trades/new?counter=${trade.id}`} variant="secondary" size="lg" className="w-full md:hidden">
              Counter Offer
            </ButtonLink>
          )}

          {/* phones: the reference blocks follow the sides */}
          <div className="space-y-6 lg:hidden">
            {valueBlock}
            {capBlock}
            {voteBlock}
            {timelineBlock}
          </div>
        </div>

        <aside className="hidden min-w-0 space-y-6 lg:block">
          {yourMove}
          {valueBlock}
          {capBlock}
          {voteBlock}
          {timelineBlock}
        </aside>
      </div>
    </div>
  );
}
