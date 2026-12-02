// Password reset links (the "Forgot password" email and the commissioner's "Copy password reset link").
// The token is random; only its sha256 is stored. A link works once (resetPasswordAction marks it used) and
// expires after RESET_TOKEN_TTL_MS. Creating a link never reads or changes the password.
// A commissioner's link records who made it and in which league (createdById / leagueId): resetPasswordAction checks
// again when it is used that the creator may still hand out a link for that account (resetLinkBlocker).
import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/session";
import { resetUrl } from "@/lib/site";

export const RESET_TOKEN_TTL_MS = 3600_000;

/** Store a new reset token for the user and return the link to send them. `by`: a commissioner's link. */
export async function createPasswordResetLink(userId: string, by?: { createdById: string; leagueId: string }): Promise<{ url: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await db.passwordResetToken.create({ data: { userId, tokenHash: hashToken(token), expiresAt, createdById: by?.createdById ?? null, leagueId: by?.leagueId ?? null } });
  return { url: resetUrl(token), expiresAt };
}

/**
 * Cancel every unused reset link for the user. Called when an account gains a league or a role (a league import, a
 * join, a role change): a link made before that must not sign anyone in with the new powers.
 */
export async function revokeResetLinks(client: Prisma.TransactionClient | typeof db, userId: string): Promise<number> {
  const r = await client.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
  return r.count;
}
