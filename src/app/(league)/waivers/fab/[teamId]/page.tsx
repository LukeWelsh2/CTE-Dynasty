// Waiver Budget ledger (v4) — "How much waiver budget does this team have, and where did it go?"
// Back to Waivers & Budget → the team as the large title → Transactions | Waivers & Budget → KPI strip (balance ·
// spent on waivers · net from trades · waiver priority) + a budget-left meter, then every credit and debit by season
// as flat rows under a grey season bar (what · when on the left, amount + running balance on the right).
// The address keeps its old /waivers/fab/[teamId] path; stored "FAB" words are shown as "waiver budget".
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { PlayerCardButton } from "@/components/players/player-card";
import { Badge, BarTotal, EmptyState, Meter, PageHeader, SectionBar, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { TxNav } from "@/components/waivers/bits";
import { loadFabLedger } from "@/lib/waivers/data";
import { fmtDateTime } from "@/lib/waivers/format";
import { cn, fmtMoney, ordinal } from "@/lib/utils";

export const metadata: Metadata = { title: "Waiver Budget Ledger" };

const REASON: Record<string, { label: string; tone: "green" | "red" | "brand" | "amber" | "neutral" }> = {
  SEASON_START: { label: "Season Budget", tone: "green" },
  WAIVER: { label: "Waiver Claim", tone: "red" },
  TRADE: { label: "Trade", tone: "brand" },
  COMMISSIONER: { label: "Commissioner", tone: "amber" },
  ALLOWANCE: { label: "Weekly Allowance", tone: "green" },
};

const signedMoney = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(n)}`;

export default async function FabLedgerPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const ctx = await getLeagueContext();
  const team = await db.team.findFirst({ where: { id: teamId, leagueId: ctx.league.id } });
  if (!team) notFound();
  const tz = ctx.settings.general.timezone;
  const seasons = await loadFabLedger(ctx.league.id, team.id);
  const current = seasons.find((s) => s.season === ctx.season);
  const spent = current ? -current.entries.filter((e) => e.reason === "WAIVER").reduce((a, e) => a + e.amount, 0) : 0;
  const traded = current ? current.entries.filter((e) => e.reason === "TRADE").reduce((a, e) => a + e.amount, 0) : 0;
  const credited = current ? current.entries.filter((e) => (e.reason === "SEASON_START" || e.reason === "ALLOWANCE") && e.amount > 0).reduce((a, e) => a + e.amount, 0) : 0;
  // settings.waivers.revealBids NONE: other managers see season totals, never individual winning bids
  const privateBids = (ctx.settings.waivers.revealBids ?? "ALL_BIDS") === "NONE" && !ctx.isCommish && ctx.myTeam?.id !== team.id;
  const balance = current?.balance ?? 0;
  const mine = ctx.myTeam?.id === team.id;

  return (
    <div>
      <PageHeader
        kicker={
          <Link href="/waivers#budget" className="-my-2 inline-flex min-h-11 items-center gap-1 text-brand-600 hover:underline dark:text-brand-400">
            <Icon name="chevronLeft" size={13} /> Waivers &amp; Budget
          </Link>
        }
        title={
          <span className="flex min-w-0 items-center gap-3">
            <TeamLogo team={team} size={40} />
            <TeamName team={team} wrap className="min-w-0 break-words" />
            {mine && <YouTag />}
          </span>
        }
        shortTitle={<TeamName team={team} />}
        subtitle={privateBids ? "Waiver budget ledger · individual bids are private in this league" : "Waiver budget ledger"}
      />
      <TxNav active="waivers" />
      <SummaryStrip
        items={[
          { label: "Balance", value: fmtMoney(balance), sub: current?.balance !== team.faabBalance ? `stored ${fmtMoney(team.faabBalance)}` : `${ctx.season}`, tone: balance <= 0 ? "bad" : undefined },
          { label: "Spent", value: `$${spent}`, sub: "on waivers" },
          { label: "Trades", value: signedMoney(traded), sub: "net", tone: traded > 0 ? "good" : traded < 0 ? "bad" : undefined },
          { label: "Priority", value: ordinal(team.waiverPriority), sub: "waivers", href: "/waivers#order" },
        ]}
      />
      {credited > 0 && (
        <div className="mt-4 sm:max-w-[560px]">
          <Meter
            value={Math.max(0, balance)}
            max={Math.max(credited, balance)}
            tone={balance <= 0 ? "bad" : "good"}
            caption={`${ctx.season} budget left`}
            valueText={`${fmtMoney(balance)} / ${fmtMoney(Math.max(credited, balance))}`}
            label="Waiver budget left"
          />
        </div>
      )}
      {seasons.length ? (
        <div className="mt-6 space-y-6 lg:max-w-[760px]">
          {seasons.map((s) => (
            <SectionBar key={s.season} id={`season-${s.season}`} title={`${s.season} Season`} value={<BarTotal label="Ending" value={fmtMoney(s.balance)} />}>
              <ul aria-label={`${s.season} budget entries`}>
                {s.entries.map((e) => {
                  const r = REASON[e.reason] ?? { label: e.reason, tone: "neutral" as const };
                  const hideAmount = privateBids && e.reason === "WAIVER";
                  return (
                    <li key={e.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2.5 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <Badge tone={r.tone}>{e.carryover ? "Carryover" : r.label}</Badge>
                        <div className="mt-1 truncate text-callout">
                          {e.player ? (
                            <PlayerCardButton playerId={e.player.id} playerName={e.player.fullName} className="min-h-6 max-w-full shrink rounded-md text-left">
                              <span className="block truncate font-bold text-ink">{e.player.fullName}</span>
                            </PlayerCardButton>
                          ) : e.trade ? (
                            <Link href={`/trades/${e.trade.id}`} className="font-bold text-brand-600 hover:underline dark:text-brand-400">
                              {e.trade.reversal ? "Reversed trade with " : "Trade with "}
                              {e.trade.partners.length
                                ? e.trade.partners.map((t, i) => (
                                    <Fragment key={t.id}>
                                      {i > 0 && ", "}
                                      <TeamName team={t} wrap />
                                    </Fragment>
                                  ))
                                : "another team"}
                            </Link>
                          ) : e.reason === "SEASON_START" ? (
                            <span className="text-ink">{e.carryover ? "Unused budget carried over" : `${s.season} budget credited`}</span>
                          ) : e.reason === "ALLOWANCE" && e.refType === "week" ? (
                            <span className="text-ink">Weekly budget allowance</span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </div>
                        <div className="numeral mt-0.5 text-footnote text-muted">{fmtDateTime(e.at, tz, { year: true })}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        {hideAmount ? (
                          <span className="block text-footnote text-muted" title="Bids are private in this league">
                            Private
                          </span>
                        ) : (
                          <span className={cn("numeral block text-title-2", e.amount > 0 ? "text-win" : e.amount < 0 ? "text-loss" : "text-ink")}>{signedMoney(e.amount)}</span>
                        )}
                        {!privateBids && <span className={cn("numeral block text-footnote", e.balance < 0 ? "text-loss" : "text-muted")}>bal {e.balance < 0 ? `−$${Math.abs(e.balance)}` : `$${e.balance}`}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </SectionBar>
          ))}
        </div>
      ) : (
        <EmptyState title="No Budget Activity Yet" className="mt-6">
          Budgets are credited at the start of each season.
        </EmptyState>
      )}
    </div>
  );
}
