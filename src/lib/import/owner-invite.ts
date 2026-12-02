// "Create your own account to import with" (/commissioner/import, signed in as a demo commissioner). The importer
// refuses demo accounts (their password is public) and every demo team already has a manager, so on a fresh site the
// owner has no way to get a real account. A demo commissioner with full powers makes a one-use co-commissioner invite
// to the current league with no team, valid OWNER_INVITE_HOURS: signing up with it gives the owner their own account
// as a co-commissioner without a team (joinTeamPlan "no-team"), and that account can import. Used by
// createOwnerSignupLinkAction and the import page.
import "server-only";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { appBaseUrl } from "@/lib/site";

export const OWNER_INVITE_HOURS = 24;
/** New links one account can make per rolling day (an open link is shown again instead of making another). */
export const OWNER_INVITES_PER_DAY = 3;

const HOUR = 36e5;

/** The invites this feature makes: co-commissioner, no team, no email, made by this account in this league. */
const ownerInviteWhere = (leagueId: string, userId: string) => ({ leagueId, createdById: userId, role: "CO_COMMISSIONER" as const, teamId: null, email: null });

/** This account's open owner link (unused, not expired, made with the 24-hour expiry), or null. */
export function openOwnerInvite(leagueId: string, userId: string, now: Date = new Date()) {
  return db.invite.findFirst({
    where: { ...ownerInviteWhere(leagueId, userId), usedAt: null, expiresAt: { gt: now, lte: new Date(now.getTime() + OWNER_INVITE_HOURS * HOUR + 60_000) } },
    orderBy: { createdAt: "desc" },
  });
}

/** How many owner links this account made in the last 24 hours (the rate limit). */
export function ownerInvitesLastDay(leagueId: string, userId: string, now: Date = new Date()): Promise<number> {
  return db.invite.count({ where: { ...ownerInviteWhere(leagueId, userId), createdAt: { gt: new Date(now.getTime() - 24 * HOUR) } } });
}

/** A long one-use code (12 hex characters after the prefix): it grants co-commissioner rights. */
export const ownerInviteCode = () => `CTE-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

export const ownerSignupLink = (code: string, base: string = appBaseUrl()) => `${base.replace(/\/+$/, "")}/signup?code=${encodeURIComponent(code)}`;
