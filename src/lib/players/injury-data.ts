// Injury report lookups shared by the news sync and the players pages, and the overlay that gives pages reading
// Player.injuryStatus directly (rosters, lineup warnings) the same resolved status as the players pages.
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { effectiveInjury } from "@/lib/players/logic";

export interface LatestInjuryReport {
  id: string;
  playerId: string;
  externalId: string | null;
  status: string;
  bodyPart: string | null;
  shortComment: string | null;
  longComment: string | null;
  returnDate: Date | null;
  reportedAt: Date;
  source: string;
  /** when the player record's status last changed (its newest SLEEPER row), or null when never recorded */
  sleeperAt: Date | null;
}

/** Latest injury report per player, any source (DISTINCT ON), optionally limited to some players. */
export async function latestInjuryReports(playerIds?: string[]): Promise<Map<string, LatestInjuryReport>> {
  if (playerIds && !playerIds.length) return new Map();
  const where = playerIds ? Prisma.sql`WHERE "playerId" IN (${Prisma.join(playerIds)})` : Prisma.empty;
  const rows = await db.$queryRaw<LatestInjuryReport[]>`
    SELECT DISTINCT ON ("playerId") "id", "playerId", "externalId", "status", "bodyPart", "shortComment", "longComment", "returnDate", "reportedAt", "source",
      MAX(CASE WHEN "source" = 'SLEEPER' THEN "reportedAt" END) OVER (PARTITION BY "playerId") AS "sleeperAt"
    FROM "InjuryReport"
    ${where}
    ORDER BY "playerId", "reportedAt" DESC, "createdAt" DESC`;
  return new Map(rows.map((r) => [r.playerId, r]));
}

type InjuryFields = { id: string; injuryStatus: string | null; injuryBodyPart?: string | null; injuryNotes?: string | null };

/**
 * Give these players the resolved injury status (effectiveInjury: the newer of the injury feed and the player record)
 * in place, for pages that read player.injuryStatus directly, so /team, rosters and lineup warnings agree with
 * Research › Injuries (both views) and the roster grid. The same object may appear more than once.
 */
export async function applyResolvedInjuries<T extends InjuryFields>(players: readonly (T | null | undefined)[], now: Date = new Date()): Promise<void> {
  const list = players.filter((p): p is T => !!p);
  if (!list.length) return;
  const latest = await latestInjuryReports([...new Set(list.map((p) => p.id))]);
  const resolved = new Map<string, ReturnType<typeof effectiveInjury>>();
  for (const p of list) {
    let r = resolved.get(p.id);
    if (!r) {
      r = effectiveInjury(p, latest.get(p.id), now);
      resolved.set(p.id, r);
    }
    p.injuryStatus = r.status;
    if ("injuryBodyPart" in p) p.injuryBodyPart = r.status ? r.bodyPart : null;
  }
}
