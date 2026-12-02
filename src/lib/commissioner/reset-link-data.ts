// Server-side lookups for resetLinkBlocker (./reset-link.ts): the actor's and each target's role in every league on
// the site. The Members page uses it to show which rows can get a reset link; createResetLink uses it to refuse the rest;
// resetPasswordAction uses resetTokenBlocker to check a commissioner's link again when it is used.
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { hasFullPowers } from "@/lib/commissioner/server";
import { resetLinkBlocker, type ResetLinkActor, type ResetLinkTarget, type Role } from "@/lib/commissioner/reset-link";
import { effectiveSiteAdmin, isDemoEmail } from "@/lib/site";
import { resolveSettings } from "@/lib/settings/schema";

const targetSelect = { id: true, name: true, email: true, isSiteAdmin: true, memberships: { select: { leagueId: true, role: true } } } as const;

function toTarget(t: { id: string; name: string; email: string; isSiteAdmin: boolean; memberships: { leagueId: string; role: string }[] }): ResetLinkTarget {
  return {
    userId: t.id,
    name: t.name,
    isSiteAdmin: t.isSiteAdmin, // the stored flag (stricter than effectiveSiteAdmin): a flagged account is never reset by a commissioner
    demo: isDemoEmail(t.email),
    roles: t.memberships.map((r) => ({ leagueId: r.leagueId, role: r.role as Role })),
  };
}

/** userId → why the signed-in commissioner can't create a reset link for them (null = they can). */
export async function resetLinkBlockers(ctx: LeagueContext, userIds: string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(userIds)];
  const [targets, actorRoles] = await Promise.all([
    ids.length ? db.user.findMany({ where: { id: { in: ids } }, select: targetSelect }) : Promise.resolve([]),
    db.leagueMember.findMany({ where: { userId: ctx.user.id }, select: { leagueId: true, role: true } }),
  ]);
  const actor: ResetLinkActor = {
    userId: ctx.user.id,
    isSiteAdmin: ctx.user.isSiteAdmin,
    demo: isDemoEmail(ctx.user.email),
    fullPowers: hasFullPowers(ctx),
    roles: actorRoles.map((r) => ({ leagueId: r.leagueId, role: r.role as Role })),
  };
  const byId = new Map(targets.map((t) => [t.id, t]));
  const out = new Map<string, string | null>();
  for (const id of ids) {
    const t = byId.get(id);
    out.set(id, t ? resetLinkBlocker(actor, toTarget(t), ctx.league.id) : "That member has no account.");
  }
  return out;
}

/**
 * For a reset link being used: null when it may still be used, else why not. A link the user asked for themselves
 * ("Forgot password", no creator) always may. A commissioner's link is checked again with both accounts as they are
 * now (resetLinkBlocker): the creator must still have full powers in that league and the account must not have
 * gained a role or a league the creator doesn't run since the link was made.
 */
export async function resetTokenBlocker(row: { userId: string; createdById: string | null; leagueId: string | null }): Promise<string | null> {
  if (!row.createdById || row.createdById === row.userId) return null;
  if (!row.leagueId) return "no league";
  const [creator, target, league] = await Promise.all([
    db.user.findUnique({ where: { id: row.createdById }, select: targetSelect }),
    db.user.findUnique({ where: { id: row.userId }, select: targetSelect }),
    db.league.findUnique({ where: { id: row.leagueId }, select: { id: true, settings: true } }),
  ]);
  if (!creator || !target || !league) return "creator, account or league gone";
  const siteAdmin = effectiveSiteAdmin(creator);
  const role = creator.memberships.find((m) => m.leagueId === league.id)?.role;
  if (!role && !siteAdmin) return "creator left the league";
  const fullPowers = siteAdmin || role === "COMMISSIONER" || (role === "CO_COMMISSIONER" && resolveSettings(league.settings).commissioner.coCommissionerFullPowers);
  const actor: ResetLinkActor = {
    userId: creator.id,
    isSiteAdmin: siteAdmin,
    demo: isDemoEmail(creator.email),
    fullPowers,
    roles: creator.memberships.map((r) => ({ leagueId: r.leagueId, role: r.role as Role })),
  };
  return resetLinkBlocker(actor, toTarget(target), league.id);
}
