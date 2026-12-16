// Commissioner › Trade Review — "Pending Review: trades waiting for the commissioner to approve or veto". Kicker +
// title + sub-line + CommishNav → the trade rules strip → one count line (every count the season has: pending,
// open, completed, reversed, vetoed, rejected, expired) → Pending Review (bar value: the waiting count; the review mode
// is in the Rules sheet and the empty line, not a bar value — V11) → Open Offers →
// Completed Trades (hairline rows with Reverse) · Trade Log (compact rows: action, actor and note, each linking to
// its trade). No TradesNav here: the commissioner strip is the page's one navigation.
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Badge, BarTotal, ButtonLink, MoreLink, PageHeader, Panel, TeamName } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { TradeRulesStrip } from "@/components/trades/trade-nav";
import { StatusBadge, TradeCard } from "@/components/trades/trade-card";
import { CommishTradeButton, TradeLiveRefresh } from "@/components/trades/trade-actions";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { loadTradeViews, tradeViewInclude } from "@/lib/trades/views";
import { rulesSummary, tradeLocksFor, withViewerLocks } from "@/lib/trades/assets";
import { draftHeldSeasons, rookieDraftsText } from "@/lib/trades/execute";
import { fmtWhen, timeLeft } from "@/lib/trades/format";
import { fmtBudget } from "@/lib/ui/words";
import { cn } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/trades"];
export const metadata: Metadata = { title: PAGE.title };

const ACTION_LABEL: Record<string, string> = {
  "trade.approve": "Approved trade",
  "trade.veto": "Vetoed trade",
  "trade.force_complete": "Force-completed trade",
  "trade.reverse": "Reversed trade",
  "trade.cancel": "Cancelled trade",
  "trade.block_remove": "Removed trade block entry",
};

export default async function CommissionerTradesPage() {
  const ctx = await requireCommissioner();
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  // league-wide locks only (no viewer team: this is the commissioner's view): pick seasons whose rookie draft is under way
  const rules = withViewerLocks(rulesSummary(settings, league.phase, ctx.week, ctx.season), await tradeLocksFor({ id: league.id, season: ctx.season, phase: league.phase }, settings, null, []));
  const lockedSeasons = (rules.lockedPickSeasons ?? []).map((l) => l.season);
  const now = Date.now();
  const [reviewRows, openRows, completedRows, audit, counts] = await Promise.all([
    db.trade.findMany({ where: { leagueId: league.id, status: "ACCEPTED" }, include: tradeViewInclude, orderBy: { acceptedAt: "asc" } }),
    db.trade.findMany({ where: { leagueId: league.id, status: "PROPOSED" }, include: tradeViewInclude, orderBy: { createdAt: "desc" } }),
    db.trade.findMany({ where: { leagueId: league.id, status: { in: ["COMPLETED", "REVERSED"] } }, include: tradeViewInclude, orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }], take: 25 }),
    db.auditLog.findMany({ where: { leagueId: league.id, action: { startsWith: "trade." } }, include: { actor: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.trade.groupBy({ by: ["status"], where: { leagueId: league.id, season: ctx.season }, _count: true }),
  ]);
  const [review, open, completed] = await Promise.all([
    loadTradeViews(league.id, reviewRows, { settings, season: ctx.season, viewerTeamId: myTeam?.id }),
    loadTradeViews(league.id, openRows, { settings, season: ctx.season, viewerTeamId: myTeam?.id }),
    loadTradeViews(league.id, completedRows, { settings, season: ctx.season, viewerTeamId: myTeam?.id }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const reviewType = settings.trades.reviewType;
  // accepted trades with a pick of a rookie draft that is under way wait for the draft (approval is refused until then)
  const draftNote = (t: (typeof review)[number]) => {
    const held = draftHeldSeasons(t.assets, lockedSeasons);
    if (!held.length) return null;
    const inReview = !!t.reviewEndsAt && t.reviewEndsAt.getTime() > now;
    return (
      <span className="text-footnote font-semibold text-warn">
        {inReview ? `Includes ${held.join(" and ")} picks, locked while ${rookieDraftsText(held)} ${held.length === 1 ? "is" : "are"} under way` : `Waiting for ${rookieDraftsText(held)} to finish`}
      </span>
    );
  };

  // the page's one count line: every count the season has (the lists below carry no counts of their own)
  const tally: [number, string][] = [
    [review.length, "pending review"],
    [open.length, open.length === 1 ? "open offer" : "open offers"],
    [count("COMPLETED"), "completed"],
    [count("REVERSED"), "reversed"],
    [count("VETOED"), "vetoed"],
    [count("REJECTED"), "rejected"],
    [count("EXPIRED"), "expired"],
  ];

  return (
    <div>
      <TradeLiveRefresh leagueId={league.id} />
      <PageHeader
        kicker="Commissioner"
        title={PAGE.title}
        shortTitle={PAGE.short}
        subtitle="Every action is logged"
        actions={<MoreLink href="/commissioner/settings?tab=trades">Trade Settings</MoreLink>}
        nav={<CommishNav active="/commissioner/trades" />}
      />
      <TradeRulesStrip rules={rules} />
      <p className="mb-6 text-footnote text-muted" title={`Pending review and open offers right now; the rest for the ${ctx.season} season`}>
        {tally.map(([n, word], i) => (
          <Fragment key={word}>
            {i > 0 && " · "}
            <span className="whitespace-nowrap">
              <b className="font-semibold text-ink">{n}</b> {word}
            </span>
          </Fragment>
        ))}
      </p>

      <div className="space-y-8">
        <Panel variant="bar" id="review" title="Pending Review" actions={review.length ? <BarTotal label="Waiting" value={review.length} /> : undefined}>
          {review.length ? (
            <div className="space-y-3 pt-3">
              {review.map((t) => (
                <TradeCard
                  key={t.id}
                  trade={t}
                  tz={tz}
                  viewerTeamId={myTeam?.id}
                  actions={
                    <>
                      {t.reviewEndsAt && (
                        <span className="text-footnote text-muted">
                          League vote: <b className="text-ink">{t.votes.veto}</b>/{t.votes.required} vetoes, {t.votes.approve} approvals · {timeLeft(t.reviewEndsAt)}
                        </span>
                      )}
                      {myTeam && t.teams.some((x) => x.teamId === myTeam.id) && (
                        <Badge variant="status" tone="warn">
                          Your Own Trade
                        </Badge>
                      )}
                      {draftNote(t)}
                      <span className="ml-auto flex flex-wrap gap-2">
                        <CommishTradeButton tradeId={t.id} kind="approve" />
                        <CommishTradeButton tradeId={t.id} kind="veto" />
                        <CommishTradeButton tradeId={t.id} kind="cancel" />
                      </span>
                    </>
                  }
                />
              ))}
            </div>
          ) : (
            <p className="py-3 text-callout text-muted">
              No trades waiting for review. Accepted trades show up here {reviewType === "COMMISSIONER" ? "for your approval" : reviewType === "LEAGUE_VOTE" ? "while the league vote runs" : "only when the league turns on a review step"}.
            </p>
          )}
        </Panel>

        <Panel variant="bar" id="open" title="Open Offers" actions={open.length ? <BarTotal label="Open" value={open.length} /> : undefined}>
          {open.length ? (
            <div className="space-y-3 pt-3">
              {open.map((t) => (
                <TradeCard
                  key={t.id}
                  trade={t}
                  tz={tz}
                  viewerTeamId={myTeam?.id}
                  actions={
                    <span className="ml-auto flex flex-wrap gap-2">
                      <CommishTradeButton tradeId={t.id} kind="force" />
                      <CommishTradeButton tradeId={t.id} kind="veto" />
                      <CommishTradeButton tradeId={t.id} kind="cancel" />
                    </span>
                  }
                />
              ))}
            </div>
          ) : (
            <p className="py-3 text-callout text-muted">No open offers. Offers between managers show up here until they&apos;re accepted, rejected or expire.</p>
          )}
        </Panel>

        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start">
          <Panel
            variant="bar"
            id="completed"
            title="Completed Trades"
            actions={completed.length ? <BarTotal label="Trades" value={completed.length} /> : undefined}
            info={<p>Reverse moves every player, pick and waiver budget dollar back. A trade can&apos;t be reversed while the rookie draft for one of its picks is under way. The list shows the latest 25.</p>}
          >
            {completed.length ? (
              <ShowMore as="ul" initial={5} className="divide-y divide-line">
                {completed.map((t) => {
                  // a completed trade can't be reversed while its picks' rookie draft is under way (reverseTrade)
                  const held = t.status === "COMPLETED" ? draftHeldSeasons(t.assets, lockedSeasons) : [];
                  return (
                    <li key={t.id} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote text-muted">
                        <StatusBadge status={t.status} />
                        <span>
                          {fmtWhen(t.completedAt, tz)} · Week {t.week}
                        </span>
                        {t.evaluation && (
                          <span className={cn("ml-auto font-semibold", t.evaluation.verdictTone === "lopsided" ? "text-loss" : t.evaluation.verdictTone === "slight" ? "text-warn" : "text-win")}>
                            Fairness {Math.round(t.evaluation.fairness * 100)}%
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1 text-callout">
                        {t.teams.map((tm) => {
                          const got = t.assets.filter((x) => x.toTeamId === tm.teamId);
                          return (
                            <li key={tm.teamId}>
                              <b className="text-ink">
                                <TeamName team={{ id: tm.teamId, name: tm.name }} wrap />
                              </b>{" "}
                              <span className="text-muted">gets</span>{" "}
                              <span className="text-ink">
                                {got.length
                                  ? got.map((x, i) => (
                                      <Fragment key={x.id}>
                                        {i > 0 && ", "}
                                        <AssetLabel asset={x} />
                                      </Fragment>
                                    ))
                                  : "nothing"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      <div className="flex flex-wrap items-center gap-2">
                        <ButtonLink href={`/trades/${t.id}`} variant="secondary" size="sm">
                          Details
                        </ButtonLink>
                        {held.length ? (
                          <span className="text-footnote font-semibold text-warn">
                            Can&apos;t be reversed while {rookieDraftsText(held)} {held.length === 1 ? "is" : "are"} under way
                          </span>
                        ) : t.status === "COMPLETED" ? (
                          <CommishTradeButton tradeId={t.id} kind="reverse" size="sm" />
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ShowMore>
            ) : (
              <p className="py-3 text-callout text-muted">No completed trades yet.</p>
            )}
          </Panel>

          <Panel variant="bar" title="Trade Log" info={<p>Every commissioner trade action, newest first. Each row opens its trade.</p>}>
            {audit.length ? (
              <ShowMore as="ul" initial={5} className="divide-y divide-line">
                {audit.map((a) => {
                  const d = (a.details ?? {}) as { note?: string | null; headline?: string };
                  const href = a.targetType === "trade" && a.targetId && a.action !== "trade.block_remove" ? `/trades/${a.targetId}` : null;
                  const body = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-callout font-semibold text-ink">{ACTION_LABEL[a.action] ?? a.action}</span>
                          <span className="shrink-0 text-footnote text-muted">{fmtWhen(a.createdAt, tz)}</span>
                        </span>
                        <span className="block text-footnote text-muted">by {a.actor?.name ?? "the system"}</span>
                        {d.note && <span className="mt-0.5 block text-footnote text-muted">“{d.note}”</span>}
                      </span>
                      {href && <ChevronRight size={14} className="mt-1 shrink-0 text-muted" aria-hidden />}
                    </>
                  );
                  return (
                    <li key={a.id}>
                      {href ? (
                        <Link href={href} title={d.headline} className="flex items-start gap-2 py-2.5 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken">
                          {body}
                        </Link>
                      ) : (
                        <div title={d.headline} className="flex items-start gap-2 py-2.5">
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ShowMore>
            ) : (
              <p className="py-3 text-callout text-muted">No commissioner trade actions yet.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** An asset's words. A budget asset is written from its amount ("$10 Waiver Budget"; labels stored by older trades say
 *  "FAB"). A pick's "(Team)" gets the manager's first name in front when it still names the pick's original team;
 *  otherwise (a renamed team, any other asset) the label as stored. */
function AssetLabel({ asset }: { asset: { type: string; label: string; faabAmount?: number; pick?: { originalTeamId: string; originalTeamName: string } } }) {
  if (asset.type === "FAAB") return <>{fmtBudget(asset.faabAmount ?? 0)}</>;
  const { label, pick } = asset;
  const name = pick?.originalTeamName;
  const tail = name ? `(${name})` : "";
  if (!pick || !name || !label.endsWith(tail)) return <>{label}</>;
  return (
    <>
      {label.slice(0, label.length - tail.length)}(<TeamName team={{ id: pick.originalTeamId, name }} wrap />)
    </>
  );
}
