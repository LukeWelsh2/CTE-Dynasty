// Moves (phone tab; spec-moves §2, plan §6.4 S4-C) — "What can I do to improve my team right now?"
// The team header (line 2 follows the segment, line 3 cap room + waiver budget) → [Waivers · Trades] (?seg=, default
// waivers; each segment keeps its own scroll) → Waivers: search + position over Free Agents, Your Claims, Watching,
// On Waivers Now and Rostered Players (WaiversSegment) · Trades: S4-D's TradesSegment (?tab=).
import type { Metadata } from "next";
import { MovesHeader } from "@/components/moves/moves-header";
import { MovesSegments } from "@/components/moves/moves-segments";
import { WaiversSegment, movesHref } from "@/components/moves/waivers-segment";
import { TradesSegment } from "@/components/trades/trades-segment";
import { PageHeader } from "@/components/ui/core";
import { LiveRefresh } from "@/components/waivers/countdown";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { capSummary } from "@/lib/roster";
import { loadTradeWindowInfo } from "@/lib/trades/views";
import { nextWaiverRun } from "@/lib/waiver-schedule";
import { waiverHeaderLine } from "@/lib/waivers/format";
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

  const [team, cap, trade] = await Promise.all([
    myTeam
      ? db.team.findUnique({
          where: { id: myTeam.id },
          select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true, faabBalance: true, faabUnknown: true, waiverPriority: true },
        })
      : Promise.resolve(null),
    myTeam && settings.salaryCap.enabled ? capSummary(league.id, myTeam.id, ctx.season, settings) : Promise.resolve(null),
    seg === "trades" ? loadTradeWindowInfo(ctx) : Promise.resolve(null),
  ]);
  const waiverLine = waiverHeaderLine({ priority: team?.waiverPriority ?? null, relevant: waiverOrderRelevant(settings), nextRun: nextWaiverRun(settings), tz });

  const waiversHref = movesHref(sp, { seg: null, tab: null });
  const tradesBase = movesHref(sp, { seg: "trades", tab: null });
  const viewKey = seg === "trades" ? `tab=${tab ?? ""}` : waiversHref;

  return (
    <div data-moves="" data-seg={seg}>
      {seg === "waivers" && <LiveRefresh leagueId={league.id} types={["waivers.processed", "transaction"]} />}
      <div className="sm:max-w-[560px]">
        {team ? (
          <MovesHeader
            team={team}
            seg={seg}
            waiverLine={waiverLine}
            trade={trade ? { open: trade.open, line: trade.line } : null}
            cap={cap ? cap.space : null}
            budget={fab ? team.faabBalance : null}
            budgetUnknown={fab && team.faabUnknown}
          />
        ) : (
          <PageHeader title="Moves" subtitle={seg === "trades" ? (trade?.line ?? undefined) : waiverLine.full} />
        )}
        <MovesSegments seg={seg} viewKey={viewKey} hrefs={{ waivers: waiversHref, trades: tradesBase }} />
      </div>
      {seg === "trades" ? <TradesSegment ctx={ctx} tab={tab} basePath={tradesBase} /> : <WaiversSegment ctx={ctx} sp={sp} />}
    </div>
  );
}
