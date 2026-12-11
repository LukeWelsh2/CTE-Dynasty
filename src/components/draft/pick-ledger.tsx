// Pick ownership ledger: original team × season-round, showing who owns each pick now (server component).
// Quiet by default: a grey dot where the original team still owns the pick, the new owner's logo + abbrev (blue) where
// it was traded. Sticky team column; scrolls sideways on phones. Legend lives in the panel's ⓘ.
// The team column shows the abbrev on phones and "First - Team name" from sm (`managers`: loadManagerFirstNames).
import type { DraftPick, Team } from "@prisma/client";
import { TeamLogo, TeamName } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { cn, ordinal } from "@/lib/utils";
import { roundPickLabel } from "@/lib/draft/logic";

export function PickLedger({
  teams,
  picks,
  seasons,
  rounds,
  myTeamId,
  managers,
}: {
  teams: Team[];
  picks: DraftPick[];
  seasons: number[];
  rounds: number;
  myTeamId: string | null;
  /** teamId → manager first name */
  managers: Readonly<Record<string, string>>;
}) {
  const teamTitle = (t: Team) => teamLabel(t.name, managers[t.id]);
  const byKey = new Map(picks.map((p) => [`${p.originalTeamId}|${p.season}|${p.round}`, p]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const owned = new Map<string, number>();
  for (const p of picks) if (!p.playerId) owned.set(p.ownerTeamId, (owned.get(p.ownerTeamId) ?? 0) + 1);
  const cols = seasons.flatMap((s) => Array.from({ length: rounds }, (_, i) => ({ season: s, round: i + 1 })));
  return (
    <div className="scroll-thin overflow-x-auto border-t border-line/70">
      <table className="tbl tbl-compact" style={{ minWidth: 96 + cols.length * 64 + 56 }}>
        <thead>
          <tr>
            <th className="tbl-sticky !z-20" rowSpan={2}>
              Team
            </th>
            {seasons.map((s) => (
              <th key={s} colSpan={rounds} className="border-l border-line/70 !text-center">
                {s}
              </th>
            ))}
            <th className="num border-l border-line/70" rowSpan={2} title="Unused picks currently owned in this window">
              Owns
            </th>
          </tr>
          <tr>
            {cols.map((c) => (
              <th key={`${c.season}-${c.round}`} className={cn("!text-center", c.round === 1 && "border-l border-line/70")}>
                {ordinal(c.round)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className={cn(t.id === myTeamId && "row-mine")}>
              <td className="tbl-sticky">
                <span className="flex min-w-0 items-center gap-2" title={teamTitle(t)}>
                  <TeamLogo team={t} size={22} />
                  <span className={cn("font-semibold sm:hidden", t.id === myTeamId && "text-brand-600 dark:text-brand-400")}>{t.abbrev}</span>
                  <TeamName
                    team={t}
                    manager={managers[t.id] ?? null}
                    className={cn("hidden max-w-[200px] font-semibold sm:inline-flex", t.id === myTeamId && "text-brand-600 dark:text-brand-400")}
                  />
                </span>
              </td>
              {cols.map((c) => {
                const p = byKey.get(`${t.id}|${c.season}|${c.round}`);
                const first = c.round === 1 && "border-l border-line/70";
                if (!p)
                  return (
                    <td key={`${c.season}-${c.round}`} className={cn("text-center text-muted", first)}>
                      —
                    </td>
                  );
                const owner = teamById.get(p.ownerTeamId);
                const traded = p.ownerTeamId !== p.originalTeamId;
                const label = p.playerId ? "Used" : p.pickInRound ? roundPickLabel(p.round, p.pickInRound) : null;
                return (
                  <td key={`${c.season}-${c.round}`} className={cn("text-center", first)}>
                    <div className="flex min-h-9 flex-col items-center justify-center leading-tight">
                      {traded && owner ? (
                        <span className="inline-flex items-center gap-1 text-footnote font-semibold text-brand-600 dark:text-brand-400" title={`Owned by ${teamTitle(owner)} (via ${teamTitle(t)})`}>
                          <TeamLogo team={owner} size={16} /> {owner.abbrev}
                        </span>
                      ) : (
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink/25 dark:bg-white/30" title={`Still owned by ${teamTitle(t)}`} aria-label="Own" />
                      )}
                      {label && <span className="numeral mt-0.5 text-footnote text-muted">{label}</span>}
                    </div>
                  </td>
                );
              })}
              <td className="num border-l border-line/70 font-semibold">{owned.get(t.id) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
