"use server";
// Pending-claim management (own team only) and the commissioner's "Process waivers now".
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertCommissioner, assertLeagueMember, assertTeamManager, type LeagueContext } from "@/lib/league";
import { activeRosterLimit, capCheck, capHit, capLimitLabel, capWarningNote, deadMoneyFor } from "@/lib/roster";
import { currentSeasonDeadMoney, moveInOrder, waiverMinBid, waiverSigningSalary } from "@/lib/waivers/logic";
import { processLeagueWaivers, processNowThrough, waiversRunning } from "@/lib/waivers/process";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const id = z.string().trim().min(1).max(64);

function revalidate() {
  // Moves › Waivers (Stage 4) shows Your Claims and the waiver wire; Research lists who is on waivers
  for (const p of ["/waivers", "/moves", "/transactions", "/players", "/team", "/"]) revalidatePath(p);
  revalidatePath("/research", "layout");
}

async function ownPendingClaim(claimId: string) {
  const ctx = await assertLeagueMember();
  const claim = await db.waiverClaim.findUnique({ where: { id: claimId }, include: { addPlayer: { select: { fullName: true } } } });
  if (!claim || claim.leagueId !== ctx.league.id) throw new Error("Claim not found.");
  await assertTeamManager(claim.teamId, false);
  if (claim.status !== "PENDING") throw new Error("This claim has already been processed.");
  if (waiversRunning(ctx.league.id)) throw new Error("Waivers are processing right now — try again in a moment.");
  return { ctx, claim };
}

/** Serialize claim edits with the team's other roster moves (same advisory lock as @/lib/players/actions). */
async function lockTeam(tx: Prisma.TransactionClient, teamId: string) {
  await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${"players:team:" + teamId}))) AS l`;
}

const PROCESSED = "This claim has already been processed.";

/** Renumber a team's pending claims 1..n in their current order. */
async function renumber(tx: Prisma.TransactionClient, teamId: string, ordered?: string[]) {
  const rest = await tx.waiverClaim.findMany({ where: { teamId, status: "PENDING" }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }], select: { id: true, priority: true } });
  const ids = ordered ?? rest.map((c) => c.id);
  const current = new Map(rest.map((c) => [c.id, c.priority]));
  for (const [i, id] of ids.entries()) {
    if (current.has(id) && current.get(id) !== i + 1) await tx.waiverClaim.update({ where: { id }, data: { priority: i + 1 } });
  }
}

const updateSchema = z.object({
  claimId: id,
  bid: z.number().int("Bids are whole dollars.").min(0, "Bids can't be negative.").max(1_000_000).optional(),
  dropPlayerId: id.nullable().optional(),
});

export async function updateClaimAction(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  try {
    const { ctx, claim } = await ownPendingClaim(parsed.data.claimId);
    const s = ctx.settings;
    const data: { bidAmount?: number; salary?: number; dropPlayerId?: string | null } = {};
    const notes: string[] = [];
    if (parsed.data.bid !== undefined) {
      if (s.waivers.type !== "FAB") return { ok: false, error: "This league doesn't use waiver bids." };
      const team = await db.team.findUniqueOrThrow({ where: { id: claim.teamId }, select: { faabBalance: true, faabUnknown: true } });
      if (team.faabUnknown && parsed.data.bid > 0) return { ok: false, error: "Your remaining waiver budget hasn't been set since the league moved here, so only $0 bids work for now. Ask a commissioner to set it." };
      const min = waiverMinBid(s);
      if (parsed.data.bid < min) return { ok: false, error: `The minimum bid is $${min}.` };
      if (parsed.data.bid > team.faabBalance) return { ok: false, error: `You only have $${team.faabBalance} of waiver budget left.` };
      const step = Math.max(1, s.waivers.bidIncrement ?? 1);
      if (parsed.data.bid % step !== 0) return { ok: false, error: `Bids go up in $${step} increments.` };
      data.bidAmount = parsed.data.bid;
      data.salary = waiverSigningSalary(s, parsed.data.bid);
      const others = await db.waiverClaim.aggregate({ where: { teamId: claim.teamId, status: "PENDING", id: { not: claim.id } }, _sum: { bidAmount: true } });
      const total = (others._sum.bidAmount ?? 0) + parsed.data.bid;
      if (total > team.faabBalance) notes.push(`Your pending bids total $${total} — more than your $${team.faabBalance}; lower-ranked claims fail if earlier ones win.`);
    }
    if (parsed.data.dropPlayerId !== undefined) {
      const dropId = parsed.data.dropPlayerId;
      if (dropId) {
        if (dropId === claim.addPlayerId) return { ok: false, error: "You can't drop the player you're claiming." };
        const spot = await db.rosterSpot.findUnique({ where: { leagueId_playerId: { leagueId: ctx.league.id, playerId: dropId } } });
        if (!spot || spot.teamId !== claim.teamId) return { ok: false, error: "You can only drop players on your roster." };
        if ((s.waivers.undroppablePlayerIds ?? []).includes(dropId)) return { ok: false, error: "That player is on the league's undroppable list." };
      } else {
        // the waiver run's active-roster limit (activeRosterLimit: the offseason limit until the cutdown deadline)
        const max = activeRosterLimit(s, { phase: ctx.league.phase });
        const active = await db.rosterSpot.count({ where: { teamId: claim.teamId, status: "ACTIVE" } });
        if (active >= max) notes.push(`Your active roster is full (${active}/${max}) — this claim fails without a drop unless an earlier claim frees a spot.`);
      }
      data.dropPlayerId = dropId;
    }
    if (!Object.keys(data).length) return { ok: true, message: "No changes." };
    const capNote = await claimCapNote(ctx, claim.teamId, data.salary ?? claim.salary ?? waiverSigningSalary(s, claim.bidAmount), data.dropPlayerId !== undefined ? data.dropPlayerId : claim.dropPlayerId);
    if (capNote) notes.push(capNote);
    await db.$transaction(async (tx) => {
      await lockTeam(tx, claim.teamId);
      const res = await tx.waiverClaim.updateMany({ where: { id: claim.id, status: "PENDING" }, data });
      if (res.count !== 1) throw new Error(PROCESSED);
    });
    revalidate();
    return { ok: true, message: `Claim for ${claim.addPlayer.fullName} updated.${notes.length ? " " + notes.join(" ") : ""}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Cap note for an edited claim, judged the way the waiver run will (capCheck: capLimit ceiling, capEnforcement for the
 * league phase; the drop frees his cap hit minus the dead money he leaves). null when the signing fits or the cap
 * doesn't apply. Under BLOCK the claim fails unless an earlier claim frees room; under WARN it goes through.
 */
async function claimCapNote(ctx: LeagueContext, teamId: string, salary: number, dropPlayerId: string | null): Promise<string | null> {
  const s = ctx.settings;
  if (!s.salaryCap.enabled) return null;
  const [spots, dead] = await Promise.all([db.rosterSpot.findMany({ where: { teamId } }), deadMoneyFor(ctx.league.id, teamId, ctx.season)]);
  const committed = spots.reduce((a, sp) => a + capHit(sp, s), 0) + dead;
  const drop = dropPlayerId ? spots.find((sp) => sp.playerId === dropPlayerId) : undefined;
  const after = committed + salary - (drop ? capHit(drop, s) - currentSeasonDeadMoney(drop, s, ctx.week, ctx.league.phase) : 0);
  const chk = capCheck(after, s, { phase: ctx.league.phase, before: committed });
  if (!chk.over || chk.limit === null) return null;
  const msg = `Signing for $${salary} would put you at $${after}, over the $${chk.limit} ${capLimitLabel(s)}`;
  if (chk.blocked) return `${msg} — this claim fails unless an earlier claim frees cap room.`;
  return chk.warned ? `${msg}. ${capWarningNote(s)}` : null;
}

const moveSchema = z.object({ claimId: id, dir: z.enum(["up", "down"]) });

export async function moveClaimAction(input: z.input<typeof moveSchema>): Promise<ActionResult> {
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };
  try {
    const { claim } = await ownPendingClaim(parsed.data.claimId);
    await db.$transaction(async (tx) => {
      await lockTeam(tx, claim.teamId);
      const list = await tx.waiverClaim.findMany({ where: { teamId: claim.teamId, status: "PENDING" }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }], select: { id: true } });
      if (!list.some((c) => c.id === claim.id)) throw new Error(PROCESSED);
      await renumber(
        tx,
        claim.teamId,
        moveInOrder(
          list.map((c) => c.id),
          claim.id,
          parsed.data.dir,
        ),
      );
    });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const cancelSchema = z.object({ claimId: id });

export async function cancelWaiverClaimAction(input: z.input<typeof cancelSchema>): Promise<ActionResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request" };
  try {
    const { claim } = await ownPendingClaim(parsed.data.claimId);
    await db.$transaction(async (tx) => {
      await lockTeam(tx, claim.teamId);
      // only a still-pending claim can be cancelled (never overwrite a result written by a waiver run)
      const res = await tx.waiverClaim.updateMany({ where: { id: claim.id, status: "PENDING" }, data: { status: "CANCELLED", resultNote: "Cancelled by manager", processedAt: new Date() } });
      if (res.count !== 1) throw new Error(PROCESSED);
      // close the gap in the team's ordering
      await renumber(tx, claim.teamId);
    });
    revalidate();
    return { ok: true, message: `Claim for ${claim.addPlayer.fullName} cancelled.` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function processWaiversNowAction(): Promise<ActionResult> {
  try {
    const ctx = await assertCommissioner();
    const r = await processLeagueWaivers(ctx.league.id, { through: processNowThrough(ctx.settings), manual: true, actorId: ctx.user.id });
    revalidate();
    if (r.skipped) return { ok: false, error: `Waivers are ${r.skipped}.` };
    if (!r.processed) return { ok: true, message: "No pending claims were due — waiver order updated." };
    return { ok: true, message: `Processed ${r.processed} claim${r.processed === 1 ? "" : "s"}: ${r.awarded} won, ${r.lost} lost, ${r.invalid} invalid.` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
