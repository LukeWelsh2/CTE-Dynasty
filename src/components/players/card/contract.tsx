"use client";
// Player card (S4-F) Contract tab: salary / years left / through chips, contract and acquisition rows, "If You Drop
// Him" (dead money by season, the total, cap room before → after; mine: the Drop capsule opens the dead-money confirm
// in place), a pending claim, and the player's League History (the old Transactions tab).
import Link from "next/link";
import { SectionHeader, TeamName } from "@/components/ui/core";
import { DropConfirm } from "@/components/players/player-actions";
import { cn } from "@/lib/utils";
import { KV } from "./bits";
import { ContractChips } from "./overview";
import type { CardContract, CardHead } from "./types";

const VIA: Record<string, string> = { AUCTION: "Auction", ROOKIE_DRAFT: "Rookie draft", FREE_AGENT: "Free agent", WAIVER: "Waiver claim", TRADE: "Trade", KEEPER: "Keeper", COMMISSIONER: "Commissioner" };

function fmtDay(iso: string, tz: string, year = true) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function ContractTab({
  head,
  data,
  dropOpen,
  onDrop,
  onDropDone,
  onDropCancel,
}: {
  head: CardHead;
  data: CardContract;
  dropOpen: boolean;
  onDrop: () => void;
  onDropDone: () => void;
  onDropCancel: () => void;
}) {
  const o = data.owner;
  const tz = head.tz;
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      <section aria-label="Salaries and contracts">
        <SectionHeader title="Salaries & Contracts" />
        {o && data.salary !== null && data.years !== null && data.endsAfter !== null ? (
          <>
            <ContractChips salary={data.salary} years={data.years} thru={data.endsAfter} />
            <dl className="mt-1">
              <KV label="Contract" value={o.isRookieContract ? "Rookie deal" : o.isFranchiseTagged ? "Franchise tag" : "Veteran deal"} />
              <KV label="Acquired" value={`${VIA[o.acquiredVia] ?? o.acquiredVia} · ${fmtDay(o.acquiredAt, tz)}`} />
              <KV label="Ends After" value={`${data.endsAfter} season`} />
              <KV
                label="Team"
                value={
                  <Link href={`/teams/${o.teamId}`} className="text-brand-600 hover:underline dark:text-brand-400">
                    <TeamName team={{ id: o.teamId, name: o.name }} manager={o.manager} wrap />
                  </Link>
                }
              />
            </dl>
            {data.chips.length > 2 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {data.chips.slice(2).map((c) => (
                  <span key={c} className="rounded-chip bg-sunken px-2 py-1 font-label text-label uppercase text-muted">
                    {c}
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-subhead text-muted [text-wrap:pretty]">He isn&apos;t on a roster in {data.leagueName}, so he has no contract. A team that adds him signs him under the league&apos;s free-agent rules.</p>
        )}
        {data.pendingClaim && (
          <p className="mt-3 rounded-box bg-sunken px-4 py-3 text-subhead text-ink">
            You have a pending claim on him (${data.pendingClaim.bid} of your Waiver Budget)
            {data.pendingClaim.processAt ? `, processing ${fmtDay(data.pendingClaim.processAt, tz, false)}` : ""}.{" "}
            <Link href="/waivers" className="font-semibold text-brand-600 dark:text-brand-400">
              Manage Claims
            </Link>
          </p>
        )}
      </section>

      {o && data.dead && (
        <section aria-label={o.isMine ? "If you drop him" : `If ${o.abbrev} drops him`}>
          <SectionHeader title={o.isMine ? "If You Drop Him" : `If ${o.abbrev} Drops Him`} />
          {data.dead.rows.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Season</th>
                  <th className="num">Dead Money</th>
                </tr>
              </thead>
              <tbody>
                {data.dead.rows.map((r) => (
                  <tr key={r.season}>
                    <td>{r.season} season</td>
                    <td className="num">${r.amount}</td>
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">Total</td>
                  <td className="num font-semibold text-loss">${data.dead.total}</td>
                </tr>
                {data.dead.capNow !== null && data.dead.capAfter !== null && (
                  <tr>
                    <td>Cap room now</td>
                    <td className="num">
                      <span className="text-muted">${data.dead.capNow}</span> → <b className="font-semibold">${data.dead.capAfter}</b>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <p className="text-subhead text-ink">{data.dead.words}</p>
          )}
          {o.isMine &&
            (dropOpen ? (
              <DropConfirm playerId={head.player.id} onCancel={onDropCancel} onDone={onDropDone} className="mt-4" />
            ) : (
              <button
                type="button"
                onClick={head.actions.drop.ok ? onDrop : undefined}
                aria-disabled={!head.actions.drop.ok || undefined}
                className={cn(
                  "mt-4 flex h-12 w-full items-center justify-center rounded-full text-button text-loss shadow-[inset_0_0_0_1px_rgb(var(--c-line))] active:bg-pressed-fill",
                  !head.actions.drop.ok && "opacity-dim",
                )}
              >
                Drop {head.player.shortName}
              </button>
            ))}
        </section>
      )}

      <section aria-label="League history">
        <SectionHeader title="League History" action={<span className="text-footnote text-muted">{data.history.length} move{data.history.length === 1 ? "" : "s"}</span>} />
        {data.history.length ? (
          <ol>
            {data.history.map((t) => (
              <li key={t.key} className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="text-headline text-ink">
                    {t.typeLabel}
                    {t.team && (
                      <>
                        {" · "}
                        <Link href={`/teams/${t.team.id}`} className="hover:underline">
                          <TeamName team={t.team} wrap />
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-subhead text-ink [text-wrap:pretty]">
                    {t.trade ? (
                      t.trade.reversed ? (
                        <>
                          Trade reversed by the commissioner — returned to <TeamName team={t.trade.from} wrap />
                        </>
                      ) : (
                        <>
                          Traded from <TeamName team={t.trade.from} wrap /> to <TeamName team={t.trade.to} wrap />
                        </>
                      )
                    ) : (
                      t.description
                    )}
                    {t.tradeId && (
                      <Link href={`/trades/${t.tradeId}`} className="ml-1.5 font-semibold text-brand-600 hover:underline dark:text-brand-400">
                        View Trade
                      </Link>
                    )}
                  </p>
                  <p className="mt-0.5 text-footnote text-muted">
                    {fmtDay(t.at, tz)} · {t.week > 0 ? `Week ${t.week}` : "Preseason"}
                  </p>
                </div>
                {(t.salary !== null || t.budget !== null) && (
                  <div className="shrink-0 text-right">
                    {t.salary !== null && <div className="numeral text-headline text-ink">${t.salary}</div>}
                    {t.budget !== null && <div className="numeral text-footnote text-muted">${t.budget} bid</div>}
                  </div>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-subhead text-muted">He has never been on a roster in {data.leagueName}.</p>
        )}
      </section>
    </div>
  );
}
