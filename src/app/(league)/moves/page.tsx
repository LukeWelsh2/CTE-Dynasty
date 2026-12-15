// Moves (phone tab; spec-moves §2, plan §6.4 S4-C) — "What can I do to improve my team right now?"
// The team title with one fact line that follows the segment (MovesHeader) → [Waivers · Trades] (?seg=, default
// waivers; each segment keeps its own scroll) → Waivers: search + position over Your Claims (while pending), Free
// Agents, Watching, On Waivers Now and Rostered Players (WaiversSegment) · Trades: the TradesSegment (?tab=).
// The header and the segmented control keep a 560px column on wide screens (I-159); the Trades tiles share it.
import type { Metadata } from "next";
import { MovesHeader, type MovesTradeFacts } from "@/components/moves/moves-header";
import { MovesSegments } from "@/components/moves/moves-segments";
import { WaiversSegment, movesHref } from "@/components/moves/waivers-segment";
import { TradesSegment } from "@/components/trades/trades-segment";
import { PageHeader } from "@/components/ui/core";
import { LiveRefresh } from "@/components/waivers/countdown";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { capSummary } from "@/lib/roster";
import { activeRosterLimit } from "@/lib/roster-rules";
import { loadTradeWindowInfo } from "@/lib/trades/views";
import { ordinal } from "@/lib/utils";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import { runShort, waiverHeaderLine } from "@/lib/waivers/format";
import { waiverOrderRelevant } from "@/lib/waivers/logic";

export const metadata: Metadata = { title: "Moves" };

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function MovesPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const seg = first(sp.seg) === "trades" ? "trades" : "waivers";
  const tab = first(sp.tab) ?? null;
  const { settings, myTeam, league } = ctx;
  const fab = settings.waivers.type === "FAB";
  const tz = settings.general.timezone;

  const [team, cap, trade, active] = await Promise.all([
    myTeam
      ? db.team.findUnique({
          where: { id: myTeam.id },
          select: { id: true, name: true, faabBalance: true, faabUnknown: true, waiverPriority: true },
        })
      : Promise.resolve(null),
    myTeam && seg === "trades" && settings.salaryCap.enabled ? capSummary(league.id, myTeam.id, ctx.season, settings) : Promise.resolve(null),
    seg === "trades" ? loadTradeWindowInfo(ctx) : Promise.resolve(null),
    // the active roster (IR and taxi players don't count against the limit)
    myTeam && seg === "trades" ? db.rosterSpot.count({ where: { teamId: myTeam.id, status: { notIn: ["IR", "TAXI"] } } }) : Promise.resolve(null),
  ]);
  const nextRun = nextWaiverRun(settings);
  const relevant = waiverOrderRelevant(settings);

  const waiversHref = movesHref(sp, { seg: null, tab: null });
  const tradesBase = movesHref(sp, { seg: "trades", tab: null });
  const viewKey = seg === "trades" ? `tab=${tab ?? ""}` : waiversHref;

  const tradeFacts: MovesTradeFacts | null = trade
    ? {
        open: trade.open,
        enabled: settings.trades.enabled,
        deadlineWeek: trade.open && league.phase === "REGULAR" ? trade.deadlineWeek : null,
        reopen: trade.reopen?.short ?? null,
        line: trade.line,
        cap: cap ? cap.space : null,
        roster: active != null ? { active, max: activeRosterLimit(settings, { phase: league.phase }) } : null,
      }
    : null;

  return (
    <div data-moves="" data-seg={seg}>
      {seg === "waivers" && <LiveRefresh leagueId={league.id} types={["waivers.processed", "transaction"]} />}
      <div className="sm:max-w-[560px]">
        {team ? (
          <MovesHeader
            team={team}
            seg={seg}
            waivers={{
              priority: relevant && team.waiverPriority > 0 ? ordinal(team.waiverPriority) : null,
              run: runShort(nextRun, tz),
              budget: fab ? team.faabBalance : null,
              budgetUnknown: fab && team.faabUnknown,
            }}
            trades={tradeFacts}
          />
        ) : (
          <PageHeader title="Moves" kicker={seg === "trades" ? (trade?.line ?? undefined) : waiverHeaderLine({ priority: null, relevant, nextRun, tz }).full} />
        )}
        <MovesSegments seg={seg} viewKey={viewKey} hrefs={{ waivers: waiversHref, trades: tradesBase }} />
      </div>
      {seg === "trades" ? <TradesSegment ctx={ctx} tab={tab} basePath={tradesBase} /> : <WaiversSegment ctx={ctx} sp={sp} />}
    </div>
  );
}
