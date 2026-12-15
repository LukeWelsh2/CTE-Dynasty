// Draft Center building blocks (server-safe, no hooks): the rookie order as flat phone rows (tap for the details), the
// dense order table from md, the traded-picks list that stands in for the ownership grid on phones, the live-draft
// banner and the draft status pill. docs/DESIGN.md §0 (flat lists, my row bold + YOU), §5.2 (tables on phones).
import Link from "next/link";
import { ChevronDown, ChevronRight, Gavel, ListOrdered } from "lucide-react";
import { Badge, buttonClass, StatGrid, TeamLogo, TeamName, YouTag, type BadgeTone } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { cn } from "@/lib/utils";

/** `manager` = the manager's first name (loadManagerFirstNames), shown before the team name ("Avery - Gridiron Gang"). */
export type TeamLite = { id: string; name: string; abbrev: string; logoUrl: string | null; primaryColor: string; secondaryColor: string; manager: string | null };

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

// ───────── Draft status ─────────
const STATUS: Record<string, { word: string; tone: BadgeTone }> = {
  LIVE: { word: "Live", tone: "live" },
  PAUSED: { word: "Paused", tone: "warn" },
  COMPLETE: { word: "Complete", tone: "win" },
  SCHEDULED: { word: "Scheduled", tone: "accent" },
};

/** A draft's state as the status pill (a dot + the caps word in the voice; upright inside a leaning title). */
export function DraftStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = STATUS[status] ?? { word: status.charAt(0) + status.slice(1).toLowerCase(), tone: "faint" as BadgeTone };
  return (
    <Badge variant="status" tone={s.tone} className={className}>
      {s.word}
    </Badge>
  );
}

/** The pick label with the new owner's code under it ("2.01" struck through / "BLTZ"): the code is the owner's
 *  identity, so no sub-24px disc (I-007). */
function PickCell({ c }: { c: OrderPickCell }) {
  if (c.missing) return <span className="text-footnote text-muted">—</span>;
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className={cn("numeral text-headline", c.owner ? "text-muted line-through decoration-1" : c.used ? "text-muted" : "text-ink")}>{c.label}</span>
      {c.owner && (
        <span className="mt-0.5 t-label font-bold text-ink" title={`Owned by ${teamTitle(c.owner)}`}>
          {c.owner.abbrev}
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
      {/* the column header: a label row over the strong rule, like a .tbl head (no slash) */}
      <div className="flex items-center gap-2.5 border-b-2 border-rule bg-panel py-1.5 t-label text-muted">
        <span className="w-6 text-center">#</span>
        <span className="w-8" aria-hidden />
        <span className="flex-1">Team</span>
        {/* under 390px only R1 has a column (the team name keeps its room); every round is in the row's expander */}
        {Array.from({ length: shown }, (_, i) => (
          <span key={i} className={cn("w-11 text-right", i > 0 && "max-[389px]:hidden")}>
            R{i + 1}
          </span>
        ))}
        <span className="w-4" aria-hidden />
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => {
          const mine = r.team.id === myTeamId;
          const sub = [r.record, r.group ? GROUP_LABEL[r.group] ?? null : null].filter(Boolean).join(" · ");
          return (
            <li key={r.team.id}>
              <details className="group">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-2.5 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="w-6 shrink-0 text-center t-figure text-rank text-ink">{r.slot}</span>
                  <TeamLogo team={r.team} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center text-headline text-ink">
                      <TeamName team={r.team} manager={r.team.manager} title={teamTitle(r.team)} />
                      {mine && <YouTag />}
                    </span>
                    {sub && <span className="block truncate text-footnote text-muted">{sub}</span>}
                  </span>
                  {r.picks.slice(0, shown).map((c, i) => (
                    <span key={c.round} className={cn("flex w-11 shrink-0 justify-end", i > 0 && "max-[389px]:hidden")}>
                      <PickCell c={c} />
                    </span>
                  ))}
                  <ChevronDown size={16} className="w-4 shrink-0 text-faint transition-transform duration-200 group-open:rotate-180" aria-hidden />
                </summary>
                <div className="mb-3 space-y-3 rounded-tile bg-sunken px-4 py-3">
                  <StatGrid
                    cols={3}
                    items={[
                      { label: "Record", value: r.record ?? "—" },
                      { label: "PF", value: r.pointsFor ?? "—" },
                      { label: "Max PF", value: r.potential ?? "—" },
                    ]}
                  />
                  {r.basis && <p className="text-footnote text-muted">{r.basis}</p>}
                  <ul className="divide-y divide-line border-t border-line">
                    {r.picks.map((c) => (
                      <li key={c.round} className="flex min-h-10 items-center justify-between gap-3 text-callout">
                        <span className="shrink-0 text-muted">Round {c.round}</span>
                        <span className="flex min-w-0 items-center font-semibold text-ink">
                          <span className={cn("numeral shrink-0", c.owner && "text-muted line-through decoration-1")}>{c.missing ? "No pick" : c.label}</span>
                          {c.owner && (
                            <span className="ml-2 flex min-w-0 items-center gap-1.5">
                              <TeamLogo team={c.owner} size={24} />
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
          {rows.map((r) => {
            const mine = r.team.id === myTeamId;
            return (
              <tr key={r.team.id} className={cn(mine && "row-mine")}>
                <td className="num">
                  <span className="t-figure text-figure-md text-ink">{r.slot}</span>
                </td>
                <td className="max-w-[260px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <TeamLogo team={r.team} size={24} />
                    <TeamName team={r.team} manager={r.team.manager} title={teamTitle(r.team)} className="font-semibold" />
                    {mine && <YouTag className="ml-0" />}
                    {r.group && GROUP_LABEL[r.group] && (
                      // a grey tag (blue means "tap" on this site; the phone list says the same in its grey sub-line)
                      <Badge tone="neutral" className="shrink-0">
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
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ───────── Traded picks (phones: the ownership grid as a list) ─────────
export interface TradedPickRow {
  key: string;
  season: number;
  round: number;
  /** "1.04" once the season's order is set, else "Round 1" */
  label: string;
  from: TeamLite;
  to: TeamLite;
  used: boolean;
}

/**
 * Every traded pick in the ledger window, by season (phones; the grid shows the same from md): the pick, the team
 * that owns it now (bold, + YOU) and the team it came from.
 */
export function TradedPicksList({ rows, seasons, myTeamId }: { rows: TradedPickRow[]; seasons: number[]; myTeamId: string | null }) {
  if (!rows.length) return <p className="py-2 text-footnote text-muted">No pick in {seasons.length > 1 ? `${seasons[0]}–${seasons[seasons.length - 1]}` : seasons[0]} has changed hands.</p>;
  return (
    <div className="space-y-3">
      {seasons.map((s) => {
        const list = rows.filter((r) => r.season === s);
        if (!list.length) return null;
        return (
          <section key={s} aria-label={`${s} traded picks`}>
            <h3 className="border-b border-line pb-1 t-label text-muted">{s} Draft</h3>
            <ul className="divide-y divide-line">
              {list.map((r) => (
                <li key={r.key} className="flex min-h-14 items-center gap-3 py-2">
                  <span className={cn("w-14 shrink-0 t-figure text-figure-sm", r.used ? "text-muted" : "text-ink")}>{r.label}</span>
                  <TeamLogo team={r.to} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center text-headline text-ink">
                      <TeamName team={r.to} manager={r.to.manager} title={teamTitle(r.to)} />
                      {r.to.id === myTeamId && <YouTag />}
                    </span>
                    <span className="flex min-w-0 items-center gap-1 text-footnote text-muted">
                      <span className="shrink-0">From</span>
                      <TeamName team={r.from} manager={r.from.manager} title={teamTitle(r.from)} />
                      {r.from.id === myTeamId && <YouTag />}
                    </span>
                  </span>
                  {r.used && <Badge>Used</Badge>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Unused picks each team owns in the ledger window (the grid's Owns column on phones), most first. */
export function PicksOwnedList({ rows, myTeamId }: { rows: { team: TeamLite; owned: number }[]; myTeamId: string | null }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ team, owned }) => (
        <li key={team.id} className={cn("flex min-h-12 items-center gap-3 py-2", team.id === myTeamId && "row-mine")}>
          <TeamLogo team={team} size={24} />
          <span className="flex min-w-0 flex-1 items-center text-callout text-ink">
            <TeamName team={team} manager={team.manager} title={teamTitle(team)} />
            {team.id === myTeamId && <YouTag />}
          </span>
          <span className="shrink-0 t-figure text-figure text-ink">{owned}</span>
        </li>
      ))}
    </ul>
  );
}

/** "2026 Salary Auction is live — Enter Room": a bordered card with the room's status pill, its name and one line. */
export function LiveDraftBanner({ href, name, status, sub }: { href: string; name: string; status: string; sub: string }) {
  return (
    <Link href={href} className="card flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-press active:bg-pressed [@media(hover:hover)]:hover:bg-sunken">
      <span className="min-w-0 flex-1">
        <DraftStatusBadge status={status} />
        <span className="mt-1 block truncate t-head text-ink">{name}</span>
        <span className="block truncate text-footnote text-muted">{sub}</span>
      </span>
      <span className={buttonClass("primary", "sm", "pointer-events-none shrink-0")}>
        Enter Room <ChevronRight size={16} aria-hidden />
      </span>
    </Link>
  );
}

export function DraftKindIcon({ type, label }: { type: string; label: string }) {
  const Icon = type === "AUCTION" ? Gavel : ListOrdered;
  return (
    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-muted" role="img" aria-label={label} title={label}>
      <Icon size={18} />
    </span>
  );
}
