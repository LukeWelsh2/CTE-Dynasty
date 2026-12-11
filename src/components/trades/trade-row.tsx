// ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ TradeRow — the compact trade row (v4; the League hub's Recent Trades and /transactions' League Trades).          │
// │ FROZEN PROPS (Stage 3; the hub imports this):                                                                     │
// │   <TradeRow trade={TradeRowData} myTeamId?={string | null} as?={"li" | "div"} className?={string} />              │
// │   TradeRowData (from "@/lib/waivers/tx-logic", re-exported here):                                                 │
// │     { id, status: "COMPLETED" | "REVERSED" | "ACCEPTED" | …, date: "Oct 8" (league tz), at: ISO string,           │
// │       season, week: number | null,                                                                               │
// │       sides: [{ team: { id, name, abbrev, logoUrl?, primaryColor?, secondaryColor?, manager? },                  │
// │                 receives: [{ kind: "PLAYER" | "PICK" | "BUDGET", label: "D. Example" | "2027 2nd" | "$10 budget",  │
// │                              salary?, player?: { id, fullName, position, team, espnId? } }] }] }                │
// │   Data: `loadTradeRows(leagueId, tz, { season?, teamId?, week?, q?, take? })` in "@/lib/waivers/transactions"     │
// │   returns { rows: TradeRowData[], kpis: { completed, reversed, players, picks }, total }.                        │
// │ Pure props: no data fetching. A row is one 64px+ link to /trades/[id].                                             │
// └──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
// Anatomy: lead = the cut-out photo of the highest-salary player moved (two overlapping team discs when no player
// moved) · line 1 = the team names with their managers' first names ("Avery - Team A · Blake - Team B", docs/DESIGN.md
// §4.4), the viewer's side first as its abbreviation with the YOU tag ("AAA YOU · Blake - Team B"; the full name stays
// in the title and the aria-label); short of room, each name gets a fair share and ends in "…" (never a first name)
// · line 2 = the status pill when not Completed, then
// "Oct 8 · Week 7 · AAA gets D. Example · BBB gets E. Sample + 2027 2nd + $10 budget" (each item kept whole) · a chevron.
import { Fragment } from "react";
import Link from "next/link";
import { Badge, TeamLogo, TeamName, YouTag, statusTone } from "@/components/ui/core";
import { HeadshotBadge } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { teamLabel } from "@/lib/manager-label";
import { cn } from "@/lib/utils";
import { orderTradeSides, tradeGetsText, tradeLeadAsset, type TradeRowData, type TradeRowTeam } from "@/lib/waivers/tx-logic";

export type { TradeRowAsset, TradeRowData, TradeRowTeam } from "@/lib/waivers/tx-logic";

/** Trade states in words (v4 words list; the pill shows them in the label face). */
const STATUS_WORDS: Record<string, string> = {
  PROPOSED: "Pending",
  COUNTERED: "Countered",
  ACCEPTED: "In Review",
  COMPLETED: "Completed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  VETOED: "Vetoed",
  EXPIRED: "Expired",
  REVERSED: "Reversed",
};

export function tradeStatusWord(status: string): string {
  return STATUS_WORDS[status] ?? status.charAt(0) + status.slice(1).toLowerCase();
}

const KIND_ORDER = ["PLAYER", "PICK", "BUDGET"];

/** "Avery - Gridiron Gang" as plain text (title attributes) */
const teamTitle = (t: TradeRowTeam) => teamLabel(t.name, t.manager);
/** line 1: each team name takes an equal share of the room, up to its own width (a short name gives the rest away) */
const SHARE = "min-w-0 max-w-max flex-1";

/** Keep each item on one line: "D.&nbsp;Example", "2027&nbsp;2nd". */
const nb = (s: string) => s.replace(/ /g, " ");

export function TradeRow({ trade, myTeamId = null, as: Tag = "li", className }: { trade: TradeRowData; myTeamId?: string | null; as?: "li" | "div"; className?: string }) {
  const sides = orderTradeSides(trade.sides, myTeamId);
  const lead = tradeLeadAsset(sides);
  const [a, ...rest] = sides;
  const mine = !!myTeamId && a?.team.id === myTeamId;
  const status = tradeStatusWord(trade.status);
  const gets = sides.map((s) => tradeGetsText(s));
  const when = [trade.date, trade.week ? `Week ${trade.week}` : null].filter(Boolean).join(" · ");
  const label = `${sides.map((s) => s.team.name).join(" and ")} trade, ${status}. ${when}. ${gets.join(". ")}. Open trade`;
  return (
    <Tag className={cn("border-b border-line last:border-b-0", className)}>
      <Link
        href={`/trades/${trade.id}`}
        aria-label={label}
        className="flex min-h-16 items-center gap-3 py-1.5 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken/60"
      >
        <span className="flex w-14 shrink-0 items-center justify-center" aria-hidden>
          {lead?.player ? (
            <HeadshotBadge player={lead.player} nflTeam={lead.player.team} size={48} variant="cutout" />
          ) : (
            <span className="relative block h-[46px] w-14">
              {sides[0] && <TeamLogo team={sides[0].team} size={32} className="absolute left-0.5 top-0" />}
              {sides[1] && <TeamLogo team={sides[1].team} size={32} className="absolute bottom-0 right-0.5 ring-2 ring-surface" />}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline whitespace-nowrap text-headline text-ink">
            {/* each name: a fair share of the line (flex 1 1 0, never wider than itself); the team name takes the "…" */}
            {mine ? (
              <span className="shrink-0 truncate" title={teamTitle(a.team)}>
                {a.team.abbrev}
              </span>
            ) : (
              a && <TeamName team={a.team} manager={a.team.manager} title={teamTitle(a.team)} className={SHARE} />
            )}
            {mine && <YouTag />}
            {rest.map((s) => (
              <Fragment key={s.team.id}>
                <span className="shrink-0">&nbsp;·&nbsp;</span>
                <TeamName team={s.team} manager={s.team.manager} title={teamTitle(s.team)} className={SHARE} />
              </Fragment>
            ))}
          </span>
          <span className="mt-0.5 block text-footnote text-muted">
            {trade.status !== "COMPLETED" && (
              <>
                <Badge variant="status" tone={statusTone(trade.status)} className="mr-1 align-[1px]">
                  {status}
                </Badge>{" "}
              </>
            )}
            {nb(trade.date)}
            {trade.week ? <> · {nb(`Week ${trade.week}`)}</> : null}
            {sides.map((s) => (
              <span key={s.team.id}>
                {" · "}
                {nb(`${s.team.abbrev} gets`)}{" "}
                {s.receives.length
                  ? [...s.receives]
                      .sort((x, y) => KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind))
                      .map((r, j) => (
                        <span key={j}>
                          {j > 0 && " + "}
                          {nb(r.label)}
                        </span>
                      ))
                  : "nothing"}
              </span>
            ))}
          </span>
        </span>
        <Icon name="chevronRight" size={13} className="-mr-0.5 shrink-0 text-faint" />
      </Link>
    </Tag>
  );
}
