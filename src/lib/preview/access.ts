// Who may open the new-design preview (/preview and its data files). A prototype bundle can be built from the real
// league (names, rosters), so being signed in isn't enough: the viewer must belong to THE real league, and never with a
// demo account, whose password is shared. The real league is PREVIEW_LEAGUE_ID when set, else the first league that
// was imported and still exists (a throwaway import made later doesn't open the preview).
import "server-only";
import { db } from "@/lib/db";
import { isDemoEmail } from "@/lib/site";

/** The league whose members may see the preview, or null when there is none yet. */
export async function previewLeagueId(env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const configured = (env.PREVIEW_LEAGUE_ID ?? "").trim();
  if (configured) return configured;
  // the oldest imported run whose league still exists (the run has no foreign key, so it can outlive its league)
  const runs = await db.importRun.findMany({ where: { status: "IMPORTED", leagueId: { not: null } }, orderBy: [{ importedAt: "asc" }, { createdAt: "asc" }], select: { leagueId: true }, take: 20 });
  const ids = runs.map((r) => r.leagueId!);
  if (!ids.length) return null;
  const alive = new Set((await db.league.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((l) => l.id));
  return ids.find((id) => alive.has(id)) ?? null;
}

export async function canViewPreview(user: { id: string; email: string } | null): Promise<boolean> {
  if (!user || isDemoEmail(user.email)) return false;
  const leagueId = await previewLeagueId();
  if (!leagueId) return false;
  const member = await db.leagueMember.findUnique({ where: { leagueId_userId: { leagueId, userId: user.id } }, select: { id: true } });
  return !!member;
}

export const PREVIEW_MEMBERS_ONLY = "The preview is for members of the league. Sign in with your own account.";
