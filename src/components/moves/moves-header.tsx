"use client";
// The Moves page head (spec-moves §2.2): the Roster-family team header — 64 disc, the team name in the h1 with a hidden
// "Moves: " prefix and its manager's first name in front ("Avery - Gridiron Gang", docs/DESIGN.md §4.4) — and two grey
// lines. Line 2 follows the segment: Waivers "3rd waiver priority · claims run Wed 3 AM"
// (the priority only when the waiver order decides claims; shorter forms below 390 / 340px), Trades "🔒 Trading closed ·
// reopens after Week 17". Line 3: "$4 cap room · $73 waiver budget" (CapBudgetLine, the Roster header's own). Once the
// header scrolls under the phone top bar, the bar shows the segment's name ("Waivers" / "Trades").
import { CapBudgetLine } from "@/components/team/roster-header";
import { TeamLogo, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { usePublishContext } from "@/components/ui/shell-context";
import type { WaiverHeaderLine } from "@/lib/waivers/format";

export interface MovesHeaderTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

/** "Trading closed · reopens after Week 17" → head "Trading closed", rest " · reopens after Week 17", short "Closed · reopens Wk 17" */
export function tradeLineParts(line: string): { head: string; rest: string; short: string } {
  const i = line.indexOf(" · ");
  const head = i >= 0 ? line.slice(0, i) : line;
  const rest = i >= 0 ? line.slice(i) : "";
  const shortHead = head.replace(/^Trading (open|closed)$/i, (_m, w: string) => (w.toLowerCase() === "open" ? "Open" : "Closed"));
  const shortRest = rest.replace(/end of Week (\d+)/, "Wk $1").replace(/after Week (\d+)/, "Wk $1").replace(/in Week (\d+)/, "Wk $1");
  return { head, rest, short: `${shortHead}${shortRest}` };
}

function Lead({ lead, text }: { lead: string | null; text: string }) {
  if (!lead || !text.startsWith(lead)) return <>{text}</>;
  return (
    <>
      <b className="font-bold text-ink">{lead}</b>
      {text.slice(lead.length)}
    </>
  );
}

export function MovesHeader({
  team,
  seg,
  waiverLine,
  trade,
  cap,
  budget,
  budgetUnknown,
}: {
  team: MovesHeaderTeam;
  seg: "waivers" | "trades";
  waiverLine: WaiverHeaderLine;
  trade: { open: boolean; line: string } | null;
  cap: number | null;
  budget: number | null;
  budgetUnknown?: boolean;
}) {
  const titleRef = usePublishContext({ title: seg === "trades" ? "Trades" : "Waivers" });
  const t = trade ? tradeLineParts(trade.line) : null;
  return (
    <header data-moves-header="" className="flex items-center gap-3">
      <TeamLogo team={team} size={64} />
      <div className="min-w-0 flex-1">
        <h1 ref={titleRef} className="truncate text-title-2 text-ink">
          <span className="sr-only">Moves: </span>
          <TeamName team={team} />
        </h1>
        {seg === "trades" && t ? (
          <p data-moves-line2="trades" className="flex min-w-0 items-center gap-1 text-callout font-normal text-muted">
            {!trade?.open && <Icon name="lock" size={13} className="shrink-0 text-muted" />}
            <span className="truncate max-[389px]:hidden">
              <b className="font-bold text-ink">{t.head}</b>
              {t.rest}
            </span>
            <span className="hidden truncate max-[389px]:inline" title={trade?.line}>
              <Lead lead={t.short.split(" · ")[0]} text={t.short} />
            </span>
          </p>
        ) : (
          <p data-moves-line2="waivers" className="truncate text-callout font-normal text-muted" title={waiverLine.full}>
            <span className="max-[389px]:hidden">
              <Lead lead={waiverLine.lead} text={waiverLine.full} />
            </span>
            <span className="hidden max-[389px]:inline max-[339px]:hidden">
              <Lead lead={waiverLine.lead} text={waiverLine.short} />
            </span>
            <span className="hidden max-[339px]:inline">
              <Lead lead={waiverLine.lead} text={waiverLine.short2} />
            </span>
          </p>
        )}
        {(cap != null || budget != null || budgetUnknown) && (
          <p className="numeral truncate text-callout font-normal text-muted">
            <CapBudgetLine cap={cap} budget={budget} budgetUnknown={budgetUnknown} />
          </p>
        )}
      </div>
    </header>
  );
}
