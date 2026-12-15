"use server";
// League import: server actions for /commissioner/import (upload → review → import → invite links / delete) and the
// imported league's accuracy report (set a team's remaining FAB, confirm a pick's owner). Commissioners of the
// active league can upload and import with their own (non-demo) account; a run is then only reachable by its
// uploader, and once imported by the new league's commissioners (canAccessRun). Every action writes an AuditLog row.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { teamLabelOf } from "@/lib/manager-names";
import { assertCommissioner } from "@/lib/league";
import { assertNotOwnTeam, audit, fail, idSchema, leagueTeam, notifyTeam, requireFullPowers, type ActionResult } from "@/lib/commissioner/server";
import { adjustFaab, broadcastTransaction } from "@/lib/roster-ops";
import { createImportDraft, canAccessRun, closedRunBundle, deleteImportedLeague, executeImport, warmImportedLeague, runBundle } from "@/lib/import/server";
import { parseRosterCsv } from "@/lib/import/csv";
import type { ImportResolutions } from "@/lib/import/plan";
import type { LeagueBundle } from "@/lib/import/bundle";
import { OWNER_INVITE_HOURS, OWNER_INVITES_PER_DAY, openOwnerInvite, ownerInviteCode, ownerInvitesLastDay, ownerSignupLink } from "@/lib/import/owner-invite";
import { isDemoEmail } from "@/lib/site";
import { fmtDateTime } from "@/lib/commissioner/time";

const actorOf = (ctx: Awaited<ReturnType<typeof assertCommissioner>>) => ({ userId: ctx.user.id, fromLeagueId: ctx.league.id });

function revalidateImport(id?: string) {
  revalidatePath("/commissioner/import");
  if (id) revalidatePath(`/commissioner/import/${id}`);
  revalidatePath("/", "layout");
}

/** Upload a league bundle (JSON text) as a draft import. */
export async function uploadBundleAction(text: string): Promise<ActionResult<{ runId: string }>> {
  try {
    const ctx = await assertCommissioner();
    const body = z.string().min(2, "The file is empty.").max(3_000_000, "That file is too large for a league bundle.").parse(text);
    const res = await createImportDraft(body, actorOf(ctx));
    if (!res.ok) return { ok: false, error: res.error };
    await audit(db, ctx, "league.import_upload", { targetType: "import", targetId: res.run.id, details: { summary: `Uploaded a league file to import (${res.run.season})` } });
    revalidateImport(res.run.id);
    return { ok: true, message: "File checked. Review it below.", data: { runId: res.run.id } };
  } catch (e) {
    return fail(e);
  }
}

// Loose on purpose: an out-of-range waiver number or FAB amount reaches importBlockers, which names the team and the
// allowed range, instead of failing here with a bare validation message. Sizes stay bounded.
const resolutionsSchema = z.object({
  players: z.record(z.string().max(200), z.string().trim().min(1).max(64)).default({}),
  myTeamKey: z.string().max(200).nullable().default(null),
  fab: z.record(z.string().max(200), z.number().int().min(-1_000_000).max(1_000_000).nullable()).default({}),
  waiver: z.record(z.string().max(200), z.number().int().min(-1000).max(1000)).default({}),
  acceptStandings: z.boolean().default(false),
});

async function loadOwnRun(runId: string) {
  const ctx = await assertCommissioner();
  const run = await db.importRun.findUnique({ where: { id: idSchema.parse(runId) } });
  if (!run || !(await canAccessRun(run, actorOf(ctx)))) throw new Error("Import not found.");
  return { ctx, run };
}

/** Save the review's choices on a draft (so the commissioner can come back to it). */
export async function saveReviewAction(runId: string, raw: z.input<typeof resolutionsSchema>): Promise<ActionResult> {
  try {
    const { run } = await loadOwnRun(runId);
    if (run.status !== "DRAFT") return { ok: false, error: "This import is closed." };
    const res = resolutionsSchema.parse(raw);
    await db.importRun.update({ where: { id: run.id }, data: { resolutions: res as unknown as Prisma.InputJsonValue } });
    revalidateImport(run.id);
    return { ok: true, message: "Review saved." };
  } catch (e) {
    return fail(e);
  }
}

/** Import a reviewed draft: creates the new league. */
export async function runImportAction(runId: string, raw: z.input<typeof resolutionsSchema>): Promise<ActionResult<{ leagueId: string }>> {
  try {
    const { ctx, run } = await loadOwnRun(runId);
    const res = resolutionsSchema.parse(raw) as ImportResolutions;
    const out = await executeImport(run.id, { ...actorOf(ctx), name: ctx.user.name }, res);
    if (!out.ok) return { ok: false, error: out.error };
    // playoff odds with their week-by-week history (a few seconds; the league works without them)
    await warmImportedLeague(out.leagueId);
    revalidateImport(run.id);
    return { ok: true, message: `Imported ${run.leagueName}: ${out.counts.teams} teams, ${out.counts.rosterSpots} players, ${out.counts.matchupsFinal + out.counts.matchupsUpcoming} games.`, data: { leagueId: out.leagueId } };
  } catch (e) {
    return fail(e);
  }
}

/** Close a draft without importing it. */
export async function discardImportAction(runId: string): Promise<ActionResult> {
  try {
    const { ctx, run } = await loadOwnRun(runId);
    if (run.status !== "DRAFT") return { ok: false, error: "Only a draft can be discarded." };
    // the uploaded file (real names, rosters, trade text) isn't kept once the draft is closed
    await db.importRun.updateMany({ where: { id: run.id, status: "DRAFT" }, data: { status: "DISCARDED", bundle: closedRunBundle(run.bundle), resolutions: {} } });
    await audit(db, ctx, "league.import_discard", { targetType: "import", targetId: run.id, details: { summary: "Discarded a league import draft" } });
    revalidateImport(run.id);
    return { ok: true, message: "Draft discarded." };
  } catch (e) {
    return fail(e);
  }
}

/** Delete the league an import created (exact scope: that league and everything in it; accounts stay). */
export async function deleteImportedLeagueAction(runId: string, confirmName: string): Promise<ActionResult> {
  try {
    const { ctx, run } = await loadOwnRun(runId);
    if (z.string().trim().parse(confirmName).toLowerCase() !== run.leagueName.trim().toLowerCase()) return { ok: false, error: `Type the league name (${run.leagueName}) to confirm.` };
    const out = await deleteImportedLeague(run.id, { userId: ctx.user.id, auditLeagueId: ctx.league.id });
    if (!out.ok) return { ok: false, error: out.error };
    revalidateImport(run.id);
    return { ok: true, message: `Deleted ${out.name}: ${out.scope.teams} teams, ${out.scope.rosterSpots} roster spots, ${out.scope.matchups} games, ${out.scope.picks} picks.` };
  } catch (e) {
    return fail(e);
  }
}

/** Replace a draft's rosters with a CBS "Roster Overview, all teams" CSV export (before importing). */
export async function replaceRostersFromCsvAction(runId: string, csv: string): Promise<ActionResult<{ players: number }>> {
  try {
    const { ctx, run } = await loadOwnRun(runId);
    if (run.status !== "DRAFT") return { ok: false, error: "Rosters can only be replaced before the import." };
    const bundle: LeagueBundle = runBundle(run);
    // a real all-teams roster export is well under 200 KB
    const parsed = parseRosterCsv(z.string().min(10).max(1_000_000, "That CSV is too large for a roster export.").parse(csv), bundle.teams);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const next = { ...bundle, rosters: { ...bundle.rosters, ...parsed.rosters } };
    await db.importRun.update({ where: { id: run.id }, data: { bundle: next as unknown as Prisma.InputJsonValue, resolutions: { ...(run.resolutions as object), players: {} } as Prisma.InputJsonValue } });
    await audit(db, ctx, "league.import_rosters", { targetType: "import", targetId: run.id, details: { summary: `Replaced ${Object.keys(parsed.rosters).length} rosters from a roster CSV (${parsed.players} players)` } });
    revalidateImport(run.id);
    const warn = parsed.warnings.length ? ` ${parsed.warnings.join(" ")}` : "";
    return { ok: true, message: `Rosters replaced for ${Object.keys(parsed.rosters).length} teams (${parsed.players} players).${warn}`, data: { players: parsed.players } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Create your own account to import with" (see @/lib/import/owner-invite): a one-use co-commissioner sign-up link to
 * this league with no team, valid 24 hours. Demo commissioners with full powers only. While a link is open the same
 * link comes back (no new invite); at most OWNER_INVITES_PER_DAY new links a day. Writes an AuditLog row.
 */
export async function createOwnerSignupLinkAction(): Promise<ActionResult<{ link: string; expires: string }>> {
  try {
    const ctx = await requireFullPowers();
    if (!isDemoEmail(ctx.user.email)) return { ok: false, error: "You're signed in with your own account: import with it. Co-commissioner invites are in Members." };
    const tz = ctx.settings.general.timezone;
    const open = await openOwnerInvite(ctx.league.id, ctx.user.id);
    if (open) return { ok: true, message: "Your sign-up link is still open.", data: { link: ownerSignupLink(open.code), expires: fmtDateTime(open.expiresAt, tz) } };
    if ((await ownerInvitesLastDay(ctx.league.id, ctx.user.id)) >= OWNER_INVITES_PER_DAY)
      return { ok: false, error: `You made ${OWNER_INVITES_PER_DAY} sign-up links in the last 24 hours. Try again later, or make an invite in Members.` };
    const expiresAt = new Date(Date.now() + OWNER_INVITE_HOURS * 36e5);
    const invite = await db.$transaction(async (tx) => {
      const inv = await tx.invite.create({ data: { leagueId: ctx.league.id, code: ownerInviteCode(), role: "CO_COMMISSIONER", teamId: null, email: null, expiresAt, createdById: ctx.user.id } });
      await audit(tx, ctx, "league.owner_invite", {
        targetType: "invite",
        targetId: inv.id,
        details: { summary: `One-use co-commissioner sign-up link with no team, for the site owner's own account (expires ${fmtDateTime(expiresAt, tz)})`, role: "CO_COMMISSIONER" },
      });
      return inv;
    });
    revalidatePath("/commissioner/import");
    revalidatePath("/commissioner/members");
    return { ok: true, message: "Sign-up link created. It works once, for 24 hours.", data: { link: ownerSignupLink(invite.code), expires: fmtDateTime(expiresAt, tz) } };
  } catch (e) {
    return fail(e);
  }
}

/** Find players by name for the review's "another player" choice. */
export async function searchPlayersAction(q: string): Promise<{ id: string; fullName: string; position: string; team: string | null }[]> {
  await assertCommissioner();
  const term = z.string().trim().min(2).max(60).safeParse(q);
  if (!term.success) return [];
  const key = term.data.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!key) return [];
  return db.player.findMany({
    where: { OR: [{ searchName: { contains: key } }, { id: term.data }] },
    select: { id: true, fullName: true, position: true, team: true },
    orderBy: [{ active: "desc" }, { searchRank: "asc" }],
    take: 12,
  });
}

// ───────── accuracy report (inside the imported league) ─────────

/**
 * Set the remaining FAB of a team whose FAB came over from CBS unknown ("—"). Once only: after that the FAB is
 * changed like any other with Commissioner › Rosters (adjustTeamFaab). At most the season budget; the difference goes
 * through roster-ops adjustFaab with a visible commissioner Transaction, the team is told, and an AuditLog row is written.
 */
export async function setRemainingFabAction(raw: { teamId: string; amount: number }): Promise<ActionResult> {
  try {
    const ctx = await assertCommissioner();
    const budget = ctx.settings.waivers.faabBudget;
    const input = z
      .object({
        teamId: idSchema,
        amount: z.number().int("The waiver budget is whole dollars.").min(0, "The waiver budget can't be negative.").max(budget, `The remaining waiver budget can't be more than the $${budget} season budget.`),
      })
      .parse(raw);
    const team = await leagueTeam(ctx, input.teamId);
    // messages shown to the commissioner name the team with its manager's first name (stored texts keep the name)
    const label = await teamLabelOf(ctx.league.id, team);
    if (!team.faabUnknown) return { ok: false, error: `${label}'s remaining waiver budget is already set. Change it in Commissioner › Rosters.` };
    assertNotOwnTeam(ctx, team.id);
    const ledger = await db.faabLedger.aggregate({ where: { teamId: team.id, season: ctx.season }, _sum: { amount: true } });
    const current = ledger._sum.amount ?? 0;
    const delta = input.amount - current;
    const description = `Commissioner set ${team.name}'s remaining waiver budget to $${input.amount} (carried over from the old site)`;
    const tr = await db.$transaction(async (tx) => {
      // claim the "unknown" flag first so two commissioners can't both set it
      const claimed = await tx.team.updateMany({ where: { id: team.id, faabUnknown: true }, data: { faabUnknown: false } });
      if (claimed.count !== 1) throw new Error(`${label}'s remaining waiver budget was just set.`);
      const t = await tx.transaction.create({
        data: {
          leagueId: ctx.league.id,
          season: ctx.season,
          week: ctx.week,
          type: "COMMISSIONER",
          teamId: team.id,
          faabAmount: delta,
          description,
          details: { kind: "FAB_SET", from: "unknown", amount: input.amount } as Prisma.InputJsonValue,
          createdById: ctx.user.id,
        },
      });
      if (delta !== 0) await adjustFaab(tx, { leagueId: ctx.league.id, teamId: team.id, season: ctx.season, amount: delta, reason: "IMPORT", refType: "TRANSACTION", refId: t.id });
      // the cached balance matches the ledger exactly from here on
      await tx.team.update({ where: { id: team.id }, data: { faabBalance: input.amount } });
      await audit(tx, ctx, "faab.set_remaining", {
        targetType: "team",
        targetId: team.id,
        details: { summary: `Set ${team.name}'s remaining waiver budget to $${input.amount} (was unknown)`, team: team.name, amount: input.amount, ledgerBefore: current },
      });
      return t;
    });
    broadcastTransaction(ctx.league.id, tr);
    await notifyTeam(ctx, team.id, "Your Waiver Budget Is Set", `${description}. Bids above $0 work again.`, "/waivers");
    revalidatePath("/commissioner/import");
    revalidatePath("/commissioner/import/accuracy");
    revalidatePath("/waivers");
    revalidatePath("/transactions");
    revalidatePath("/", "layout");
    return { ok: true, message: `${label} has $${input.amount} of waiver budget left.` };
  } catch (e) {
    return fail(e);
  }
}

/** Confirm a pick's owner (clears "needs review"). */
export async function confirmPickAction(raw: { pickId: string }): Promise<ActionResult> {
  try {
    const ctx = await assertCommissioner();
    const { pickId } = z.object({ pickId: idSchema }).parse(raw);
    const pick = await db.draftPick.findUnique({ where: { id: pickId }, include: { ownerTeam: { select: { name: true } }, originalTeam: { select: { name: true } } } });
    if (!pick || pick.leagueId !== ctx.league.id) return { ok: false, error: "Pick not found." };
    await db.$transaction(async (tx) => {
      await tx.draftPick.update({ where: { id: pick.id }, data: { needsReview: false } });
      await audit(tx, ctx, "pick.confirm", { targetType: "pick", targetId: pick.id, details: { summary: `Confirmed ${pick.ownerTeam.name} owns the ${pick.season} round ${pick.round} pick of ${pick.originalTeam.name}` } });
    });
    revalidatePath("/commissioner/import");
    revalidatePath("/team/picks");
    return { ok: true, message: "Pick owner confirmed." };
  } catch (e) {
    return fail(e);
  }
}

/** Edit a pick's note / conditional flag (e.g. once a condition is settled). */
export async function updatePickNoteAction(raw: { pickId: string; note: string; conditional: boolean }): Promise<ActionResult> {
  try {
    const ctx = await assertCommissioner();
    const input = z.object({ pickId: idSchema, note: z.string().trim().max(500), conditional: z.boolean() }).parse(raw);
    const pick = await db.draftPick.findUnique({ where: { id: input.pickId } });
    if (!pick || pick.leagueId !== ctx.league.id) return { ok: false, error: "Pick not found." };
    await db.$transaction(async (tx) => {
      await tx.draftPick.update({ where: { id: pick.id }, data: { note: input.note || null, conditional: input.conditional } });
      await audit(tx, ctx, "pick.note", { targetType: "pick", targetId: pick.id, details: { summary: `Updated the note on a ${pick.season} round ${pick.round} pick${input.conditional ? " (conditional)" : ""}` } });
    });
    revalidatePath("/commissioner/import");
    revalidatePath("/team/picks");
    return { ok: true, message: "Pick note saved." };
  } catch (e) {
    return fail(e);
  }
}
