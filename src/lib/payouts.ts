// Prize payouts (settings.general.payouts): the pot, and who leads or has won each prize. Pure + client-safe.
//
// A payout row with an `award` is tied to a result the site can compute:
//   FINISH_1..4                     final place (the champion is 1) — known once the playoff games decide it
//   BEST_RECORD                     the regular-season #1 (standings order: win %, then the tiebreakers)
//   BEST_RECORD_OTHER_CONFERENCE    the best team in a conference other than the #1's (needs general.conferences):
//                                   that conference's own #1 (conferenceRank 1: the tiebreakers applied among its
//                                   teams only), not its first team in the league-wide order
//   MOST_POINTS                     the most regular-season points for
// Rows without an award (or CUSTOM) are display only.
import type { LeagueSettings, PayoutAward, PayoutRow } from "@/lib/settings/schema";
import { record } from "@/lib/utils";

export interface PayoutStandingRow {
  team: { id: string; name: string };
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  /** rank inside the team's conference (standings conferenceRank; 0 / absent = not ranked by conference) */
  conferenceRank?: number;
}

export interface PayoutStatus {
  place: string;
  amount: number;
  award: PayoutAward | null;
  /** the team that has won the prize (WON) or would win it if the season ended now (LEADS) */
  teamId: string | null;
  state: "WON" | "LEADS" | "OPEN" | "MANUAL";
  /** short explanation: "9-3 · best record", "Decided in the playoffs", … */
  note: string;
}

export const PAYOUT_AWARD_LABELS: Record<PayoutAward, string> = {
  FINISH_1: "1st place (champion)",
  FINISH_2: "2nd place",
  FINISH_3: "3rd place",
  FINISH_4: "4th place",
  BEST_RECORD: "Best regular-season record",
  BEST_RECORD_OTHER_CONFERENCE: "Best record in the other conference",
  MOST_POINTS: "Most regular-season points",
  CUSTOM: "Other (set by the commissioner)",
};

/** Prize pot: dues minus the platform's share, times the number of teams. */
export function prizePot(general: Pick<LeagueSettings["general"], "leagueDues" | "platformFeePerTeam">, teamCount: number): number {
  return Math.max(0, general.leagueDues - Math.max(0, general.platformFeePerTeam ?? 0)) * teamCount;
}

const rec = (r: PayoutStandingRow) => record(r.wins, r.losses, r.ties);

/**
 * Status of every payout row. `standings` must be in standings order (best first). `placings` holds final places
 * 1-4 that are already decided (team ids); `conferenceOf` gives a team's conference id (null = none).
 */
export function payoutStatuses(
  settings: Pick<LeagueSettings, "general">,
  input: {
    standings: readonly PayoutStandingRow[];
    regularSeasonComplete: boolean;
    placings: ReadonlyMap<number, string>;
    conferenceOf: (teamId: string) => string | null;
  },
): PayoutStatus[] {
  const { standings, regularSeasonComplete, placings } = input;
  const anyGames = standings.some((r) => r.wins + r.losses + r.ties > 0);
  const confName = new Map((settings.general.conferences ?? []).map((c) => [c.id, c.name]));
  return (settings.general.payouts ?? []).map((p: PayoutRow): PayoutStatus => {
    const award = p.award && p.award !== "CUSTOM" ? p.award : null;
    const base = { place: p.place, amount: p.amount, award: p.award ?? null };
    if (!award) return { ...base, teamId: null, state: "MANUAL", note: "Awarded by the commissioner" };
    const seasonState = regularSeasonComplete ? "WON" : "LEADS";
    switch (award) {
      case "FINISH_1":
      case "FINISH_2":
      case "FINISH_3":
      case "FINISH_4": {
        const place = Number(award.slice(-1));
        const id = placings.get(place) ?? null;
        return id ? { ...base, teamId: id, state: "WON", note: place === 1 ? "Champion" : `Finished ${place === 2 ? "2nd" : place === 3 ? "3rd" : "4th"}` } : { ...base, teamId: null, state: "OPEN", note: "Decided in the playoffs" };
      }
      case "BEST_RECORD": {
        const top = anyGames ? standings[0] : undefined;
        return top ? { ...base, teamId: top.team.id, state: seasonState, note: `${rec(top)} · best record` } : { ...base, teamId: null, state: "OPEN", note: "No games played yet" };
      }
      case "BEST_RECORD_OTHER_CONFERENCE": {
        const top = anyGames ? standings[0] : undefined;
        if (!top) return { ...base, teamId: null, state: "OPEN", note: "No games played yet" };
        const topConf = input.conferenceOf(top.team.id);
        if (!topConf) return { ...base, teamId: null, state: "OPEN", note: "Needs conferences (League settings › General)" };
        const others = standings.filter((r) => {
          const c = input.conferenceOf(r.team.id);
          return c !== null && c !== topConf;
        });
        // the other conference's #1 by its own ranking (a league-wide tie group can mix in teams of the #1's
        // conference, which changes how head-to-head applies); standings order picks between several other
        // conferences, and is the fallback when conference ranks aren't known
        const other = others.find((r) => r.conferenceRank === 1) ?? others[0];
        if (!other) return { ...base, teamId: null, state: "OPEN", note: "No team in another conference" };
        const c = input.conferenceOf(other.team.id);
        return { ...base, teamId: other.team.id, state: seasonState, note: `${rec(other)} · best in the ${confName.get(c ?? "") ?? "other"} conference` };
      }
      case "MOST_POINTS": {
        if (!anyGames) return { ...base, teamId: null, state: "OPEN", note: "No games played yet" };
        const top = [...standings].sort((a, b) => b.pointsFor - a.pointsFor || a.rank - b.rank)[0]!;
        return { ...base, teamId: top.team.id, state: seasonState, note: `${top.pointsFor.toFixed(2)} points` };
      }
    }
  });
}
