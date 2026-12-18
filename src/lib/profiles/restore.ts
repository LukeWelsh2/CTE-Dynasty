// Giving back uploaded images the server lost. Before uploads moved into the database (UploadedImage) they were saved
// on the server's disk, which every deploy wipes, so an image uploaded then is gone while the league's pages still
// point at it: a device that never saw it shows the team letters or initials instead. GET /api/upload/<name> serves an
// upload with a year-long immutable cache, so a browser that showed one before it was lost usually still has it, and
// keeps showing it, which hides the loss on that device. UploadRestorer (the app shell) asks GET /api/upload/restore
// which of the league's images this user may restore are lost, reads each from its own HTTP cache and sends it to
// POST /api/upload/restore/<name>, which stores it under the same name: every page that points at it works again.
//
// Who may restore what: every row that points at the name, in any column and any league, must be one the user may fill
// in (canRestoreRef: their own images; other people's only with full commissioner powers), so a restore never puts an
// image anywhere they couldn't; and the profile, logo and feedback actions refuse a new pointer to a lost image
// (uploadIsStored), so nobody can make a lost name "theirs". Both routes take the league the page was rendered for
// (?league=) and answer 409 when the session's active league is another (restoreForOtherLeague).
import "server-only";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { hasFullPowers } from "@/lib/commissioner/server";
import { referencedUploadNames, restorableUploads, type RestoreScope, type UploadRef } from "@/lib/profiles/images";
import { missingUploads, uploadRefs } from "@/lib/profiles/upload-store";

export type RestoreCheck = {
  /** the names this user may give back, stored or not (restorableUploads) */
  restorable: string[];
  /** every row pointing at each candidate name, for the audit log */
  refs: Map<string, UploadRef[]>;
};

/**
 * The names this user may give back in the active league. Candidates are the images their own rows point at (their
 * photo, cover and team logo; with full commissioner powers every team logo, team manager's photo and the league logo);
 * a candidate stays only when every row pointing at it, anywhere, is one they may fill in (restorableUploads).
 */
export async function restoreCheck(ctx: LeagueContext): Promise<RestoreCheck> {
  const [teams, me, profile, league] = await Promise.all([
    db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, logoUrl: true, ownerId: true, owner: { select: { avatarUrl: true } } } }),
    db.user.findUnique({ where: { id: ctx.user.id }, select: { avatarUrl: true } }),
    db.managerProfile.findUnique({ where: { userId: ctx.user.id }, select: { coverUrl: true } }),
    db.league.findUnique({ where: { id: ctx.league.id }, select: { logoUrl: true } }),
  ]);
  const scope: RestoreScope = {
    userId: ctx.user.id,
    leagueId: ctx.league.id,
    myTeamIds: new Set(ctx.memberships.flatMap((m) => (m.teamId ? [m.teamId] : []))),
    fullPowers: hasFullPowers(ctx),
    ownerIds: new Set(teams.flatMap((t) => (t.ownerId ? [t.ownerId] : []))),
  };
  const candidates = referencedUploadNames([
    me?.avatarUrl,
    profile?.coverUrl,
    ...(scope.fullPowers ? [league?.logoUrl] : []),
    ...teams.flatMap((t) => (scope.fullPowers ? [t.logoUrl, t.owner?.avatarUrl] : t.id === ctx.myTeam?.id ? [t.logoUrl] : [])),
  ]);
  const refs = await uploadRefs([...candidates]);
  return { restorable: restorableUploads(refs, scope), refs };
}

/** The images this user may give back that the server no longer has (stored nowhere), sorted. */
export async function lostUploads(ctx: LeagueContext): Promise<string[]> {
  return missingUploads((await restoreCheck(ctx)).restorable);
}
