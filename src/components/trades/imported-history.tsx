// Trade history imported from another site (league import, Transaction.type TRADE_HISTORY): the original sentence and
// date of every trade, grouped by section ("2026 In-Season", …), newest section first. Read-only — these trades were
// never executed here (rosters and picks were imported as they stand).
import { db } from "@/lib/db";
import { Badge, Panel } from "@/components/ui/core";
import { Collapsible } from "@/components/ui/viz";
import { fmtDateTime } from "@/lib/commissioner/time";

export const TRADE_HISTORY_TYPE = "TRADE_HISTORY";

export async function ImportedTradeHistory({ leagueId, teamId, tz, season }: { leagueId: string; teamId?: string | null; tz: string; season?: number | null }) {
  const rows = await db.transaction.findMany({
    where: {
      leagueId,
      type: TRADE_HISTORY_TYPE,
      ...(teamId ? { OR: [{ teamId }, { relatedTeamId: teamId }] } : {}),
      ...(season ? { season } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, description: true, createdAt: true, details: true, season: true },
  });
  if (!rows.length) return null;
  const sectionOf = (d: unknown) => ((d && typeof d === "object" && "section" in d ? String((d as { section?: unknown }).section ?? "") : "") || "Earlier trades");
  const sections: { name: string; rows: typeof rows }[] = [];
  for (const r of rows) {
    const name = sectionOf(r.details);
    const s = sections.find((x) => x.name === name);
    if (s) s.rows.push(r);
    else sections.push({ name, rows: [r] });
  }
  const dated = (d: unknown) => !(d && typeof d === "object" && "dated" in d && (d as { dated?: unknown }).dated === false);
  return (
    <Panel
      title="Earlier trades"
      subtitle={`${rows.length} imported · read-only`}
      info={<p>Trades made on the old site before the league moved here, as the commissioners recorded them. Rosters and picks were imported as they stand, so these are history only.</p>}
      noPad
    >
      <div className="border-t border-line/70 px-4">
        {sections.map((s, i) => (
          <Collapsible key={s.name} summary={s.name} meta={`${s.rows.length}`} defaultOpen={i === 0 && rows.length <= 25}>
            <ul className="space-y-2 pb-3">
              {s.rows.map((r) => (
                <li key={r.id} className="text-footnote leading-[18px] text-ink/90">
                  <span className="mr-1.5 inline-flex items-center gap-1 align-middle">
                    <Badge tone="neutral">Imported</Badge>
                  </span>
                  {r.description}
                  {dated(r.details) && <span className="ml-1 text-muted">· {fmtDateTime(r.createdAt, tz, { dateOnly: true, withYear: true })}</span>}
                </li>
              ))}
            </ul>
          </Collapsible>
        ))}
      </div>
    </Panel>
  );
}
