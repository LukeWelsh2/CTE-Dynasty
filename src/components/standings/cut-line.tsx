/**
 * The playoff line (REF 51; lt-spec §4.5): a caps grey label ("Playoff Line") at the left and a strong rule running to
 * the right edge, 20 tall, between the last seed and the first team out. Also the bye line inside the standings lists.
 *
 * Exports (props frozen for the League hub, S3-A):
 *   CutLine({ label?: string = "Playoff Line", tone?: "playoff" | "bye" = "playoff", as?: "li" | "div" | "tr", colSpan?, className? })
 *     - as="li" inside a <ul>/<ol> of rows (aria-hidden: the section bars and the YOU / seed words carry the meaning)
 *     - as="tr" inside a table body (pass colSpan)
 *   cutLineIndex({ order, seedOf, playoffTeams, byes }) → { playoffAfter, byeAfter }   (pure)
 *     where the lines fall in a list in standings order: playoffAfter = index of the first team below the playoff line
 *     (null when the seeded teams are not simply the top N, e.g. division winners or conference playoffs), byeAfter =
 *     index of the first team below the bye line (null without byes, or when the bye seeds are not the top rows).
 */
import { cn } from "@/lib/utils";

export interface CutLineInput {
  /** team ids in standings (rank) order */
  order: readonly string[];
  /** seed by team id (only seeded teams) */
  seedOf: ReadonlyMap<string, number>;
  /** playoff teams (from settings.playoffs through playoffSchedule: view.schedule.plan.teams) */
  playoffTeams: number;
  /** first-round byes (view.schedule.plan.byes) */
  byes: number;
}

/** Where the playoff and bye lines fall in a list in standings order (see the header). */
export function cutLineIndex({ order, seedOf, playoffTeams: N, byes: B }: CutLineInput): { playoffAfter: number | null; byeAfter: number | null } {
  const top = order.slice(0, N);
  const seedsAreTop = N > 0 && top.length === N && top.every((id) => seedOf.has(id));
  const byesAreTop = B > 0 && order.slice(0, B).every((id) => (seedOf.get(id) ?? Infinity) <= B);
  return {
    playoffAfter: seedsAreTop && N < order.length ? N : null,
    byeAfter: byesAreTop && B < N && B < order.length ? B : null,
  };
}

export function CutLine({
  label = "Playoff Line",
  tone = "playoff",
  as = "div",
  colSpan,
  className,
}: {
  label?: string;
  tone?: "playoff" | "bye";
  as?: "li" | "div" | "tr";
  colSpan?: number;
  className?: string;
}) {
  const line = (
    <span className={cn("flex h-5 items-center gap-2", className)}>
      <span className="shrink-0 whitespace-nowrap font-label text-label uppercase text-muted">{label}</span>
      <span className={cn("h-0 flex-1 border-t", tone === "playoff" ? "border-rule" : "border-dashed border-line")} />
    </span>
  );
  if (as === "tr")
    return (
      <tr aria-hidden className="pointer-events-none">
        <td colSpan={colSpan} className="!h-auto !border-0 !p-0">
          <span className="relative flex h-5 items-center">
            <span className={cn("absolute inset-x-0 top-1/2 border-t", tone === "playoff" ? "border-rule" : "border-dashed border-line")} />
            {/* sticky so the label stays in view while a wide table scrolls sideways */}
            <span className="sticky left-4 z-[1] ml-4 whitespace-nowrap bg-surface pr-2 font-label text-label uppercase text-muted">{label}</span>
          </span>
        </td>
      </tr>
    );
  if (as === "li")
    return (
      <li aria-hidden className="list-none">
        {line}
      </li>
    );
  return <div aria-hidden>{line}</div>;
}
