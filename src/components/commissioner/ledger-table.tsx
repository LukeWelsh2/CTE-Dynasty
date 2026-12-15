// League money table: dues (with the commissioner's paid toggle), empty-starter fines, add/drop fees and
// weekly high-score winnings. Used on /commissioner/members (editable) and the rulebook (read-only).
// Phones: one row per team (name, dues status, the charges that apply, what they owe); md+: the full table.
// `flush`: the rows sit on the page gutter under a section bar (the members page); without it they keep their own
// 16px sides (the rulebook bleeds the list to the screen edge on phones).
import type { LeagueSettings } from "@/lib/settings/schema";
import type { Ledger } from "@/lib/commissioner/ledger";
import { Badge, TeamName } from "@/components/ui/core";
import { cn, fmtMoney } from "@/lib/utils";
import { DuesToggle } from "./members-tools";

// whole dollars as fmtMoney writes them; a fee with cents keeps its cents
const money = (n: number) => (Number.isInteger(n) ? fmtMoney(n) : `$${n.toFixed(2)}`);
const weeksWord = (weeks: number[]) => `${weeks.length === 1 ? "Week" : "Weeks"} ${weeks.join(", ")}`;

export function LedgerTable({
  ledger,
  settings,
  editable = false,
  topRule = false,
  flush = false,
}: {
  ledger: Ledger;
  settings: LeagueSettings;
  editable?: boolean;
  /** hairline above the rows (inside a titled card) */
  topRule?: boolean;
  /** rows on the page gutter (no side padding of their own) */
  flush?: boolean;
}) {
  const { show, totals } = ledger;
  const pad = flush ? "px-0" : "px-4";
  const dues = (r: Ledger["rows"][number]) =>
    editable ? (
      <DuesToggle teamId={r.teamId} paid={r.duesPaid} teamName={r.team} />
    ) : (
      <Badge variant="status" tone={r.duesPaid ? "win" : "warn"}>
        {r.duesPaid ? "Paid" : "Unpaid"}
      </Badge>
    );
  return (
    <div>
      {/* phones */}
      <ul className={cn("divide-y divide-line md:hidden", topRule && "border-t border-line")}>
        {ledger.rows.map((r) => {
          const parts = [
            show.fines && r.fines ? `Fines ${money(r.fines)}${r.emptySlots ? ` (${r.emptySlots} empty)` : ""}` : null,
            show.fees && r.fees ? `Fees ${money(r.fees)}${r.acquisitions ? ` (${r.acquisitions} moves)` : ""}` : null,
            show.tax && r.luxuryTax ? `Tax ${money(r.luxuryTax)}` : null,
          ].filter(Boolean);
          return (
            <li key={r.teamId} className={cn("flex min-h-14 items-center gap-3 py-2.5", pad)}>
              <div className="min-w-0 flex-1">
                <TeamName team={{ id: r.teamId, name: r.team }} title={r.team} className="block truncate text-headline leading-5 text-ink" />
                {(parts.length > 0 || (show.winnings && r.winnings > 0)) && (
                  <div className="mt-0.5 text-footnote text-muted">
                    {parts.join(" · ")}
                    {show.winnings && r.winnings > 0 && (
                      <span className="text-win">
                        {parts.length ? " · " : ""}Won {money(r.winnings)}
                        {r.highScoreWeeks.length ? ` (${weeksWord(r.highScoreWeeks)})` : ""}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {show.dues && <div className="shrink-0">{dues(r)}</div>}
              <div className="shrink-0 text-right">
                <div className={cn("numeral text-headline leading-5", r.owed > 0 ? "text-loss" : "text-muted")}>{r.owed ? money(r.owed) : "—"}</div>
                <div className="text-footnote leading-4 text-muted">owes</div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* md+ */}
      <div className={cn("hidden overflow-x-auto md:block", topRule && "border-t border-line")}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Team</th>
              {show.dues && <th>Dues ({money(settings.general.leagueDues)})</th>}
              {show.fines && (
                <th className="num" title={`${money(settings.niche.emptyStarterFine)} per empty starting slot in a completed week`}>
                  Empty-Slot Fines
                </th>
              )}
              {show.fees && (
                <th className="num" title={`${money(settings.waivers.addDropFee)} per add or won waiver claim`}>
                  Add/Drop Fees
                </th>
              )}
              {show.winnings && (
                <th className="num" title={`${money(settings.niche.weeklyHighScorePrize)} for each week with the league's top score`}>
                  High-Score Wins
                </th>
              )}
              {show.tax && (
                <th className="num" title={`${settings.salaryCap.luxuryTaxRate}× every dollar of current payroll over the ${money(settings.salaryCap.cap)} soft cap`}>
                  Luxury Tax
                </th>
              )}
              <th className="num">Owes</th>
            </tr>
          </thead>
          <tbody>
            {ledger.rows.map((r) => (
              <tr key={r.teamId}>
                <td className="font-semibold">
                  <TeamName team={{ id: r.teamId, name: r.team }} wrap />
                </td>
                {show.dues && <td>{dues(r)}</td>}
                {show.fines && (
                  <td className="num">
                    {r.fines ? money(r.fines) : <span className="text-muted">—</span>}
                    {r.emptySlots > 0 && <span className="block text-footnote text-muted">{r.emptySlots} empty</span>}
                  </td>
                )}
                {show.fees && (
                  <td className="num">
                    {r.fees ? money(r.fees) : <span className="text-muted">—</span>}
                    {r.acquisitions > 0 && <span className="block text-footnote text-muted">{r.acquisitions} moves</span>}
                  </td>
                )}
                {show.winnings && (
                  <td className="num">
                    {r.winnings ? <span className="font-semibold text-win">{money(r.winnings)}</span> : <span className="text-muted">—</span>}
                    {r.highScoreWeeks.length > 0 && <span className="block text-footnote text-muted">{weeksWord(r.highScoreWeeks)}</span>}
                  </td>
                )}
                {show.tax && <td className="num">{r.luxuryTax ? money(r.luxuryTax) : <span className="text-muted">—</span>}</td>}
                <td className={cn("num font-bold", r.owed > 0 ? "text-loss" : "text-muted")}>{r.owed ? money(r.owed) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className={cn("flex flex-wrap gap-x-5 gap-y-1 border-t border-line py-2.5 text-footnote text-muted", pad)}>
        {show.dues && (
          <div>
            Dues in <b className="numeral text-ink">{money(totals.duesCollected)}</b> · out <b className="numeral text-ink">{money(totals.duesOutstanding)}</b>
          </div>
        )}
        {show.fines && (
          <div>
            Fines <b className="numeral text-ink">{money(totals.fines)}</b>
          </div>
        )}
        {show.fees && (
          <div>
            Fees <b className="numeral text-ink">{money(totals.fees)}</b>
          </div>
        )}
        {show.winnings && (
          <div>
            Prizes paid <b className="numeral text-ink">{money(totals.winnings)}</b>
          </div>
        )}
        {show.tax && (
          <div>
            Luxury tax <b className="numeral text-ink">{money(totals.tax)}</b>
          </div>
        )}
        <div title={`Pot = dues + fines + fees${show.tax ? " + tax" : ""}`}>
          Pot <b className="numeral text-ink">{money(totals.pot)}</b>
        </div>
      </dl>
    </div>
  );
}
