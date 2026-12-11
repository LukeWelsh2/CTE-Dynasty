// Draft Center building blocks (server-safe, no hooks): the rookie order as phone rows (tap for the details), the
// drafts list and the live-draft banner. docs/DESIGN.md §4–5: list rows on phones, the dense table from md.
import Link from "next/link";
import { ChevronDown, ChevronRight, Gavel, ListOrdered } from "lucide-react";
import { Badge, StatGrid, TeamLogo, TeamName } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { cn } from "@/lib/utils";

/** `manager` = the manager's first name (loadManagerFirstNames), shown before the team name ("Avery - Gridiron Gang"). */
type TeamLite = { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string; manager: string | null };

const teamTitle = (t: TeamLite) => teamLabel(t.name, t.manager);

export interface OrderPickCell {
  round: number;
  label: string;
  /** current owner when the pick was traded */
  owner: TeamLite | null;
  missing: boolean;
  used: boolean;
}

export interface OrderListRow {
  team: TeamLite;
  slot: number;
  record: string | null;
  pointsFor: string | null;
  potential: string | null;
  basis: string | null;
  group: "LOTTERY" | "PLAYOFF" | "BONUS" | string | null;
  picks: OrderPickCell[];
}

const GROUP_LABEL: Record<string, string> = { LOTTERY: "Lottery", PLAYOFF: "Playoffs", BONUS: "Consolation champ" };

/** The pick label with the new owner under it ("2.01" / "→ LO"). */
function PickCell({ c, compact }: { c: OrderPickCell; compact?: boolean }) {
  if (c.missing) return <span className="text-footnote text-muted">—</span>;
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className={cn("numeral text-headline sm:text-sm", c.owner ? "text-muted line-through decoration-1" : "text-ink", c.used && "text-muted")}>{c.label}</span>
      {c.owner && (
        <span className="mt-0.5 inline-flex items-center gap-1 text-footnote font-semibold text-brand-600 dark:text-brand-400" title={`Owned by ${teamTitle(c.owner)}`}>
          <TeamLogo team={c.owner} size={14} />
          {!compact && c.owner.abbrev}
        </span>
      )}
    </span>
  );
}

/** Phone list of the rookie order: slot · team · up to 3 round picks; tap a row for record, points and every pick. */
export function DraftOrderList({ rows, myTeamId, rounds }: { rows: OrderListRow[]; myTeamId: string | null; rounds: number }) {
  const shown = Math.min(rounds, 3);
  return (
    <div>
      <div className="flex items-center gap-2.5 border-y border-line/70 bg-sunken/60 px-3 py-1.5 text-footnote font-semibold uppercase tracking-[0.04em] text-muted sm:px-4">
        <span className="w-6 text-center">#</span>
        <span className="w-[30px]" aria-hidden />
        <span className="flex-1">Team</span>
        {/* under 390px only R1 has a column (the team name keeps its room); every round is in the row's expander */}
        {Array.from({ length: shown }, (_, i) => (
          <span key={i} className={cn("w-11 text-right", i > 0 && "max-[389px]:hidden")}>
            R{i + 1}
          </span>
        ))}
        <span className="w-4" aria-hidden />
      </div>
      <ul className="divide-y divide-line/70">
        {rows.map((r) => {
          const mine = r.team.id === myTeamId;
          const sub = [r.record, r.group ? GROUP_LABEL[r.group] ?? null : null].filter(Boolean).join(" · ");
          return (
            <li key={r.team.id}>
              <details className={cn("group", mine && "shadow-[inset_3px_0_0_rgb(var(--c-accent))]")}>
                <summary className={cn("flex min-h-[60px] cursor-pointer list-none items-center gap-2.5 px-3 py-2 sm:px-4 [&::-webkit-details-marker]:hidden", mine && "bg-brand-600/[0.05] dark:bg-brand-400/[0.08]")}>
                  <span className="numeral w-6 shrink-0 text-center text-title-2 font-semibold text-ink">{r.slot}</span>
                  <TeamLogo team={r.team} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("flex min-w-0 text-headline leading-5", mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>
                      <TeamName team={r.team} manager={r.team.manager} title={teamTitle(r.team)} />
                    </span>
                    {sub && <span className="block truncate text-footnote leading-[18px] text-muted">{sub}</span>}
                  </span>
                  {r.picks.slice(0, shown).map((c, i) => (
                    <span key={c.round} className={cn("flex w-11 shrink-0 justify-end", i > 0 && "max-[389px]:hidden")}>
                      <PickCell c={c} compact />
                    </span>
                  ))}
                  <ChevronDown size={16} className="w-4 shrink-0 text-faint transition-transform duration-200 group-open:rotate-180" aria-hidden />
                </summary>
                <div className="space-y-3 border-t border-line/70 bg-sunken px-4 py-3">
                  <StatGrid
                    cols={3}
                    items={[
                      { label: "Record", value: r.record ?? "—" },
                      { label: "PF", value: r.pointsFor ?? "—" },
                      { label: "Max PF", value: r.potential ?? "—" },
                    ]}
                  />
                  {r.basis && <p className="text-footnote text-muted">{r.basis}</p>}
                  <ul className="divide-y divide-line/70 rounded-lg bg-panel px-3">
                    {r.picks.map((c) => (
                      <li key={c.round} className="flex min-h-10 items-center justify-between gap-3 text-callout">
                        <span className="shrink-0 text-muted">Round {c.round}</span>
                        <span className="flex min-w-0 items-center font-semibold text-ink">
                          <span className="numeral shrink-0">{c.missing ? "No pick" : c.label}</span>
                          {c.owner && (
                            <span className="ml-2 flex min-w-0 items-center gap-1 text-brand-600 dark:text-brand-400">
                              <TeamLogo team={c.owner} size={16} />
                              <TeamName team={c.owner} manager={c.owner.manager} title={`Owned by ${teamTitle(c.owner)}`} />
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Desktop order table (md+): every column at once. */
export function DraftOrderTable({ rows, myTeamId, rounds }: { rows: OrderListRow[]; myTeamId: string | null; rounds: number }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="tbl tbl-compact">
        <thead>
          <tr>
            <th className="num w-12">Slot</th>
            <th>Team</th>
            <th className="num">Record</th>
            <th className="num">PF</th>
            <th className="num" title="Sum of each week's best possible lineup">
              Max PF
            </th>
            <th className="hidden xl:table-cell">Basis</th>
            {Array.from({ length: rounds }, (_, i) => (
              <th key={i} className="num">
                R{i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.team.id} className={cn(r.team.id === myTeamId && "row-mine")}>
              <td className="num text-headline">{r.slot}</td>
              <td className="max-w-[240px]">
                <span className="flex min-w-0 items-center gap-2">
                  <TeamLogo team={r.team} size={24} />
                  <TeamName team={r.team} manager={r.team.manager} title={teamTitle(r.team)} className={cn("font-semibold", r.team.id === myTeamId && "text-brand-600 dark:text-brand-400")} />
                  {r.group && GROUP_LABEL[r.group] && (
                    <Badge tone={r.group === "PLAYOFF" ? "brand" : r.group === "BONUS" ? "green" : "neutral"} className="shrink-0">
                      {GROUP_LABEL[r.group]}
                    </Badge>
                  )}
                </span>
              </td>
              <td className="num">{r.record ?? "—"}</td>
              <td className="num">{r.pointsFor ?? "—"}</td>
              <td className="num">{r.potential ?? "—"}</td>
              <td className="hidden max-w-[260px] truncate text-muted xl:table-cell" title={r.basis ?? undefined}>
                {r.basis ?? "—"}
              </td>
              {r.picks.map((c) => (
                <td key={c.round} className="num">
                  <span className="flex justify-end">
                    <PickCell c={c} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "2026 Salary Auction is live — Enter room" banner (white card, red live edge). */
export function LiveDraftBanner({ href, name, status, sub }: { href: string; name: string; status: string; sub: string }) {
  const live = status === "LIVE";
  return (
    <Link
      href={href}
      className={cn(
        "card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken/70",
        live ? "shadow-[inset_3px_0_0_rgb(var(--c-live)),var(--shadow-card)]" : "shadow-[inset_3px_0_0_theme(colors.amber.500),var(--shadow-card)]",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("eyebrow flex items-center gap-1.5", live ? "text-live" : "text-amber-700 dark:text-amber-300")}>
          {live && <span aria-hidden className="live-dot h-2 w-2 bg-live" />}
          {live ? "Live now" : "Paused"}
        </span>
        <span className="block truncate text-title-2 font-bold leading-6 text-ink">{name}</span>
        <span className="block truncate text-footnote text-muted">{sub}</span>
      </span>
      <span className="inline-flex h-10 shrink-0 items-center gap-1 rounded-control bg-brand-600 px-4 text-sm font-semibold text-white">
        Enter room <ChevronRight size={16} />
      </span>
    </Link>
  );
}

export function DraftKindIcon({ type, label }: { type: string; label: string }) {
  const Icon = type === "AUCTION" ? Gavel : ListOrdered;
  return (
    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-brand-600 dark:text-brand-400" role="img" aria-label={label} title={label}>
      <Icon size={18} />
    </span>
  );
}
