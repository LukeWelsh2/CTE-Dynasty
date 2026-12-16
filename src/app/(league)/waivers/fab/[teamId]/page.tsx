// Waiver Budget ledger (Press Box) — "How much waiver budget does this team have, and where did it go?"
// Kicker: the team on one line (+ YOU; from md led by the "‹ Waivers & Budget" back link, phones use the top-bar back)
// → "Waiver Budget" as the large title (the privacy note as a sub-line when bids are private) → KPI strip (balance,
// the one place it is shown · spent on waivers · net from trades · waiver priority) → every credit and debit by
// season as flat rows under a ruled season bar (the type as a caps eyebrow over what · when on the left, the amount +
// running balance on the right) → one pointer to this team's Transaction Log (TxNav before, I-030).
// The address keeps its old /waivers/fab/[teamId] path; stored "FAB" words are shown as "waiver budget".
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { PlayerCardButton } from "@/components/players/player-card";
import { BarTotal, ButtonCard, EmptyState, PageFrame, PageHeader, SectionBar, SummaryStrip, TeamName, YouTag } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { loadFabLedger } from "@/lib/waivers/data";
import { fmtDateTime } from "@/lib/waivers/format";
import { cn, fmtMoney, ordinal } from "@/lib/utils";

export const metadata: Metadata = { title: "Waiver Budget" };

/** each ledger reason's Title Case eyebrow (I-181: the type is a caps label over the row, not a Badge) */
const REASON: Record<string, string> = {
  SEASON_START: "Season Budget",
  WAIVER: "Waiver Claim",
  TRADE: "Trade",
  COMMISSIONER: "Commissioner",
  ALLOWANCE: "Weekly Allowance",
};

/** an unknown stored reason ("FAB_REFUND") in Title Case words, never the raw enum */
const reasonWords = (reason: string) =>
  REASON[reason] ??
  reason
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => (w === "fab" || w === "faab" ? "Waiver Budget" : w[0].toUpperCase() + w.slice(1)))
    .join(" ");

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
  const drift = current != null && current.balance !== team.faabBalance;

  // one centred reading column for the header, the KPI strip, the seasons and the log card (V3)
  return (
    <PageFrame width="reading">
      <PageHeader
        kicker={
          <span className="flex min-w-0 items-center">
            <Link href="/waivers#budget" className="-my-2 hidden min-h-11 shrink-0 items-center gap-1 text-accent hover:underline md:inline-flex">
              <Icon name="chevronLeft" size={13} /> Waivers &amp; Budget
            </Link>
            <span aria-hidden className="mx-1.5 hidden md:inline">
              ·
            </span>
            <TeamName team={team} className="min-w-0" />
            {mine && <YouTag />}
          </span>
        }
        title="Waiver Budget"
        shortTitle="Budget"
        subtitle={privateBids ? "Individual bids are private in this league" : undefined}
      />
      <SummaryStrip
        items={[
          {
            label: "Balance",
            value: fmtMoney(balance),
            sub: drift ? `stored ${fmtMoney(team.faabBalance)}` : credited > 0 ? `of ${fmtMoney(Math.max(credited, balance))}` : `${ctx.season}`,
            title: drift ? "The stored balance differs from the ledger" : `${ctx.season} waiver budget left`,
            tone: balance <= 0 ? "bad" : undefined,
          },
          { label: "Spent", value: `$${spent}`, sub: "on waivers" },
          { label: "Trades", value: signedMoney(traded), sub: "net", tone: traded > 0 ? "good" : traded < 0 ? "bad" : undefined },
          { label: "Priority", value: ordinal(team.waiverPriority), sub: "waivers", href: "/waivers#order" },
        ]}
      />
      {seasons.length ? (
        <div className="mt-6 space-y-6">
          {seasons.map((s) => (
            <SectionBar
              key={s.season}
              id={`season-${s.season}`}
              title={`${s.season} Season`}
              // the current season's balance is the Balance figure above: only past seasons show where they ended
              value={s.season === ctx.season ? <BarTotal label="Entries" value={s.entries.length} /> : <BarTotal label="Ending" value={fmtMoney(s.balance)} />}
            >
              <ul aria-label={`${s.season} budget entries`}>
                {s.entries.map((e) => {
                  const hideAmount = privateBids && e.reason === "WAIVER";
                  return (
                    <li key={e.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2.5 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <div className="eyebrow">{e.carryover ? "Carryover" : reasonWords(e.reason)}</div>
                        <div className="mt-0.5 truncate text-callout">
                          {e.player ? (
                            <PlayerCardButton playerId={e.player.id} playerName={e.player.fullName} className="min-h-6 max-w-full shrink rounded-md text-left">
                              <span className="block truncate font-bold text-ink">{e.player.fullName}</span>
                            </PlayerCardButton>
                          ) : e.trade ? (
                            <Link href={`/trades/${e.trade.id}`} className="font-bold text-accent hover:underline">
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
                      <div className="flex shrink-0 flex-col items-end">
                        {hideAmount ? (
                          <span className="text-footnote text-muted" title="Bids are private in this league">
                            Private
                          </span>
                        ) : (
                          <span className={cn("t-figure text-figure", e.amount > 0 ? "text-win" : e.amount < 0 ? "text-loss" : "text-ink")}>{signedMoney(e.amount)}</span>
                        )}
                        {!privateBids && (
                          <span className={cn("mt-0.5 whitespace-nowrap text-footnote", e.balance < 0 ? "text-loss" : "text-muted")}>
                            <span className="t-label">Bal</span> <span className="numeral">{e.balance < 0 ? `−$${Math.abs(e.balance)}` : `$${e.balance}`}</span>
                          </span>
                        )}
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
      {/* the sibling page, one row: this team's moves in the Transaction Log */}
      <ButtonCard
        href={`/transactions?team=${team.id}`}
        icon={<Icon name="newsDoc" size={20} />}
        title="Transaction Log"
        subtitle="This team's adds, drops, claims and trades"
        className="mt-8"
      />
    </PageFrame>
  );
}
