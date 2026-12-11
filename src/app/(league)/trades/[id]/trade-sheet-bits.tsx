// Pieces of the trade page in the v4 trade-sheet anatomy (server-safe):
//   TradeScoreboard: two discs with records, "$27 ⇄ $8" salary in, and PLAYERS / PICKS / BUDGET counts per side
//                    (three-team trades: one row per team).
//   HowItsGoing:     points since the trade per side (howItsGoing from @/lib/trades/results) as two rows over a split bar.
//   SideCounts:      what one team received, counted.
import { TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { Icon } from "@/components/ui/icons";
import { NumCol } from "@/components/community/bits";
import { sideColor } from "@/components/trades/value-display";
import { salaryIn } from "@/components/trades/trade-card";
import type { SideGoing } from "@/lib/trades/results";
import type { TradeView } from "@/lib/trades/views";
import { money } from "@/lib/trades/format";
import { cn, fmtPts } from "@/lib/utils";

const dash = (s: string | null) => (s ? s.replace(/(\d)-(\d)/g, "$1–$2") : "");

export function sideCounts(trade: Pick<TradeView, "assets">, teamId: string) {
  const got = trade.assets.filter((a) => a.toTeamId === teamId);
  return {
    players: got.filter((a) => a.type === "PLAYER").length,
    picks: got.filter((a) => a.type === "PICK").length,
    budget: got.filter((a) => a.type === "FAAB").reduce((s, a) => s + (a.faabAmount ?? 0), 0),
  };
}

export function TradeScoreboard({ trade, viewerTeamId }: { trade: TradeView; viewerTeamId: string | null }) {
  if (trade.teams.length === 2) {
    const [a, b] = trade.teams as [TradeView["teams"][number], TradeView["teams"][number]];
    const ca = sideCounts(trade, a.teamId);
    const cb = sideCounts(trade, b.teamId);
    const rows: [string, string | number, string | number][] = [
      ["Players", ca.players, cb.players],
      ["Picks", ca.picks, cb.picks],
      ["Budget", money(ca.budget), money(cb.budget)],
    ];
    const team = (t: typeof a) => (
      <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
        <TeamLogo team={t} size={48} />
        <span className="max-w-full truncate text-footnote text-muted" title={teamLabel(t.name, t.manager)}>
          <span className="sr-only">{t.name} </span>
          {dash(t.record) || t.abbrev}
        </span>
        {t.teamId === viewerTeamId && <YouTag />}
      </div>
    );
    return (
      <section aria-label="Trade summary" className="grid grid-cols-[64px_minmax(0,1fr)_64px] items-start gap-2 py-2">
        {team(a)}
        <div className="min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <div className="text-right">
              <div className="numeral font-score text-score text-ink">{money(salaryIn(trade, a.teamId))}</div>
              <div className="font-label text-label uppercase text-muted">Salary In</div>
            </div>
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-brand-deep text-white">
              <Icon name="moves" size={18} />
            </span>
            <div className="text-left">
              <div className="numeral font-score text-score text-ink">{money(salaryIn(trade, b.teamId))}</div>
              <div className="font-label text-label uppercase text-muted">Salary In</div>
            </div>
          </div>
          <dl className="mt-3 space-y-0.5">
            {rows.map(([label, l, r]) => (
              <div key={label} className="grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] items-center gap-2">
                <dd className="numeral text-right text-callout text-ink">{l}</dd>
                <dt className="text-center font-label text-label uppercase text-muted">{label}</dt>
                <dd className="numeral text-left text-callout text-ink">{r}</dd>
              </div>
            ))}
          </dl>
        </div>
        {team(b)}
      </section>
    );
  }
  return (
    <section aria-label="Trade summary">
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {trade.teams.map((t) => {
          const c = sideCounts(trade, t.teamId);
          return (
            <li key={t.teamId} className="flex min-h-16 items-center gap-3 py-2">
              <TeamLogo team={t} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <TeamName team={{ id: t.teamId, name: t.name }} manager={t.manager} title={teamLabel(t.name, t.manager)} className="text-headline text-ink" />
                  {t.teamId === viewerTeamId && <YouTag />}
                </span>
                <span className="block truncate text-footnote text-muted">
                  {[dash(t.record), `${c.players} player${c.players === 1 ? "" : "s"}`, `${c.picks} pick${c.picks === 1 ? "" : "s"}`, c.budget ? `${money(c.budget)} budget` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <NumCol label="Salary In" value={money(salaryIn(trade, t.teamId))} wide />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function HowItsGoing({ trade, sides, viewerTeamId }: { trade: TradeView; sides: SideGoing[]; viewerTeamId: string | null }) {
  const byId = new Map(trade.teams.map((t) => [t.teamId, t]));
  const lead = Math.max(...sides.map((s) => s.total));
  const anyPoints = sides.some((s) => s.total > 0);
  return (
    <div>
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {sides.map((s, i) => {
          const t = byId.get(s.teamId)!;
          return (
            <li key={s.teamId} className="flex min-h-16 items-center gap-3 py-2">
              <span className="relative">
                <TeamLogo team={t} size={40} />
                <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-surface" style={{ background: sideColor(i) }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <TeamName team={{ id: t.teamId, name: t.name }} manager={t.manager} title={teamLabel(t.name, t.manager)} className="text-headline text-ink" />
                  {t.teamId === viewerTeamId && <YouTag />}
                </span>
                <span className="block truncate text-footnote text-muted">
                  {s.players
                    ? [`${s.players} player${s.players === 1 ? "" : "s"}`, `${s.startedWeeks} start${s.startedWeeks === 1 ? "" : "s"}`, s.started > 0 ? `${fmtPts(s.started, 1)} in the lineup` : null].filter(Boolean).join(" · ")
                    : "No players received"}
                </span>
              </span>
              <NumCol label="Pts Since" value={fmtPts(s.total, 1)} wide className={cn(anyPoints && s.total === lead ? "" : "[&>span:last-child]:text-muted")} />
            </li>
          );
        })}
      </ul>
      <div
        className="mt-2 flex h-1.5 w-full gap-[3px]"
        role="img"
        aria-label={sides.map((s) => `${byId.get(s.teamId)?.name}: ${Math.round(s.share * 100)}% of the points`).join(", ")}
      >
        {anyPoints ? (
          sides.map((s, i) => <span key={s.teamId} className="h-full min-w-[3px] rounded-full" style={{ width: `${s.share * 100}%`, background: sideColor(i) }} />)
        ) : (
          <span className="h-full w-full rounded-full bg-meter" />
        )}
      </div>
    </div>
  );
}
