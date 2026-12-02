// "Who's in line for each prize": settings.general.payouts with the team that has won or currently leads each one.
import { Badge, Panel, TeamLogo } from "@/components/ui/core";
import type { PayoutStatus } from "@/lib/payouts";
import { cn, fmtMoney } from "@/lib/utils";

type TeamLite = { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string | null; secondaryColor: string | null };

export function PayoutRace({
  payouts,
  teams,
  myTeamId,
  title = "Prize race",
  pot,
  bare,
}: {
  payouts: PayoutStatus[];
  teams: ReadonlyMap<string, TeamLite>;
  myTeamId: string | null;
  title?: string;
  /** prize pot, shown in the subtitle */
  pot?: number;
  /** render only the list (inside another panel) */
  bare?: boolean;
}) {
  if (!payouts.length) return null;
  const list = (
    <ul className="divide-y divide-line/70" aria-label="Payouts">
      {payouts.map((p, i) => {
        const team = p.teamId ? teams.get(p.teamId) : undefined;
        const mine = !!team && team.id === myTeamId;
        return (
          <li key={`${p.place}-${i}`} className="flex min-h-11 items-center gap-2.5 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold leading-5 text-ink sm:text-sm">{p.place}</span>
              {team && (
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px]">
                  <TeamLogo team={team} size={16} />
                  <span className={cn("truncate font-medium", mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>{team.name}</span>
                </span>
              )}
              <span className="block truncate text-[13px] leading-[18px] text-muted" title={p.note}>
                {p.note}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="numeral text-[15px] font-semibold text-ink sm:text-sm">{fmtMoney(p.amount)}</span>
              {p.state === "WON" ? <Badge tone="green">Won</Badge> : p.state === "LEADS" ? <Badge tone="brand">Leads</Badge> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
  if (bare) return list;
  return (
    <Panel
      title={title}
      subtitle={pot ? `${fmtMoney(pot)} pot` : undefined}
      info={<p>Who has won each prize, or would win it if the season ended today. Record prizes follow the standings order (win %, then the tiebreakers); place prizes are decided in the playoffs.</p>}
    >
      {list}
    </Panel>
  );
}
