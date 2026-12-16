/**
 * "Who's in line for each prize" (v4): one flat row per payout place (settings.general.payouts) — the place and its
 * amount, then the team that has won it or leads it (disc · "Avery - Gridiron Gang" · YOU) and the rule's note; a WON /
 * LEADS status pill.
 *
 * Props are frozen (the League hub uses it): PayoutRace({ payouts, teams, myTeamId, title?, pot?, bare?, id? })
 *   bare: the list only (inside another section); otherwise a grey SectionBar ("Prize Race", value "$600 pot", ⓘ).
 */
import { Badge, BarTotal, TeamLogo, TeamName } from "@/components/ui/core";
import { SectionBar, YouTag } from "@/components/ui/fantasy";
import type { PayoutStatus } from "@/lib/payouts";
import { fmtMoney } from "@/lib/utils";

type TeamLite = { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string | null; secondaryColor: string | null };

export function PayoutRace({
  payouts,
  teams,
  myTeamId,
  title = "Prize Race",
  pot,
  bare,
  id = "prizes",
}: {
  payouts: PayoutStatus[];
  teams: ReadonlyMap<string, TeamLite>;
  myTeamId: string | null;
  title?: string;
  /** prize pot, shown as the bar's value */
  pot?: number;
  /** render only the list (inside another section) */
  bare?: boolean;
  id?: string;
}) {
  if (!payouts.length) return null;
  const list = (
    <ul className="[&>li+li]:border-t [&>li+li]:border-line" aria-label="Payouts">
      {payouts.map((p, i) => {
        const team = p.teamId ? teams.get(p.teamId) : undefined;
        const mine = !!team && team.id === myTeamId;
        return (
          <li key={`${p.place}-${i}`} className="flex min-h-16 items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-headline text-ink">{p.place}</span>
              {team && (
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote">
                  <TeamLogo team={team} size={16} />
                  <TeamName team={team} className="font-medium text-ink" />
                  {mine && <YouTag className="ml-0" />}
                </span>
              )}
              {p.note && (
                <span className="mt-0.5 block truncate text-footnote text-muted" title={p.note}>
                  {p.note}
                </span>
              )}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="numeral text-headline text-ink">{fmtMoney(p.amount)}</span>
              {p.state === "WON" ? (
                <Badge variant="status" tone="win">
                  Won
                </Badge>
              ) : p.state === "LEADS" ? (
                <Badge variant="status" tone="brand">
                  Leads
                </Badge>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
  if (bare) return list;
  return (
    <SectionBar
      id={id}
      title={title}
      value={pot ? <BarTotal label="Pot" value={fmtMoney(pot)} /> : undefined}
      info={<p>Who has won each prize, or would win it if the season ended today. Record prizes follow the standings order (win %, then the tiebreakers); place prizes are decided in the playoffs.</p>}
      infoTitle="About the Prizes"
      sticky={false}
    >
      {list}
    </SectionBar>
  );
}
