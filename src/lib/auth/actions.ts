"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, hashPassword, hashToken, verifyPassword, getCurrentUser } from "@/lib/auth/session";
import { LEAGUE_COOKIE } from "@/lib/league";
import { sendEmail, emailLayout } from "@/lib/email";
import { createPasswordResetLink, revokeResetLinks } from "@/lib/auth/reset";
import { resetTokenBlocker } from "@/lib/commissioner/reset-link-data";
import { safeAppPath } from "@/lib/feedback/logic";
import { DEMO_PASSWORD_LOCKED, DEMO_SIGN_IN_REFUSED, demoAccountLocked, demoSignInRefused } from "@/lib/site";
import { joinTeamPlan } from "@/lib/auth/join-plan";
import { RateLimiter, sharedLimiter } from "@/lib/chat/rate-limit";
import { clientIpFrom } from "@/lib/auth/client-ip";

export type FormState = { error?: string; ok?: boolean; message?: string } | undefined;

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email");
const passwordSchema = z.string().min(8, "Password must be at least 8 characters");

// Brute-force throttles (in-process, like the chat limiter): sign-in attempts per address and per email, sign-ups and
// joins per address.
const loginIpLimiter = () => sharedLimiter("auth.login.ip", () => new RateLimiter(0, { count: 60, windowMs: 10 * 60_000 }));
// per email from one address: a hard limit; per email from anywhere: only a slow-down, so nobody can lock a known
// member out by failing their sign-in on purpose
const loginEmailLimiter = () => sharedLimiter("auth.login.email-ip", () => new RateLimiter(0, { count: 10, windowMs: 10 * 60_000 }));
const loginEmailSlowdown = () => sharedLimiter("auth.login.email", () => new RateLimiter(0, { count: 20, windowMs: 10 * 60_000 }));
const signupIpLimiter = () => sharedLimiter("auth.signup.ip", () => new RateLimiter(0, { count: 10, windowMs: 30 * 60_000 }));
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";

/** The client's address as the hosting platform's proxy saw it (the right of X-Forwarded-For, not the client's own claim). */
async function clientIp(): Promise<string> {
  const h = await headers();
  return clientIpFrom(h.get("x-forwarded-for"), h.get("x-real-ip"));
}

// A fixed hash compared against when the email has no account, so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | null = null;
const dummyPasswordHash = () => (dummyHash ??= hashPassword("not-a-real-password-just-for-timing"));

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(form.get("email"));
  const password = String(form.get("password") ?? "");
  if (!email.success) return { error: "Enter a valid email" };
  const ip = await clientIp();
  if (!loginIpLimiter().check(ip).ok || !loginEmailLimiter().check(`${email.data}|${ip}`).ok) return { error: TOO_MANY };
  if (!loginEmailSlowdown().check(email.data).ok) await new Promise((r) => setTimeout(r, 2000));
  // a hosted site: the demo accounts' published password never opens them (public information, so no leak to say so)
  if (demoSignInRefused(email.data, password)) return { error: DEMO_SIGN_IN_REFUSED };
  const user = await db.user.findUnique({ where: { email: email.data } });
  if (!user) {
    await verifyPassword(password, await dummyPasswordHash());
    return { error: "Incorrect email or password" };
  }
  if (!(await verifyPassword(password, user.passwordHash))) return { error: "Incorrect email or password" };
  await createSession(user.id);
  // only a page on this site: backslash, encoded-slash, tab or dot-segment tricks that browsers read as another
  // host fall back to "/"
  redirect(safeAppPath(form.get("next")) ?? "/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

/**
 * The team someone joining with the league-wide code claims: the first team (creation order) with no owner and no
 * member that has no open team-specific invite (unused, not expired). A team with its own link (an imported league's
 * teams wait for their real managers) is only claimed with that link.
 */
async function openTeamForLeagueCode(leagueId: string): Promise<string | null> {
  const held = await db.invite.findMany({
    where: { leagueId, teamId: { not: null }, usedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    select: { teamId: true },
  });
  const team = await db.team.findFirst({
    where: { leagueId, ownerId: null, member: null, id: { notIn: held.map((i) => i.teamId!) } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return team?.id ?? null;
}

/** The team a new member takes (joinTeamPlan), null for a co-commissioner invite without a team, or why none can be. */
async function teamToClaim(leagueId: string, invite: { teamId: string | null; role: string } | null): Promise<{ teamId: string | null } | { error: string }> {
  const plan = joinTeamPlan(invite);
  if (plan.kind === "no-team") return { teamId: null };
  if (plan.kind === "invite-team") {
    // the invite's team must still be open (no owner, no member holding it)
    const [team, holder] = await Promise.all([db.team.findUnique({ where: { id: plan.teamId }, select: { ownerId: true, leagueId: true } }), db.leagueMember.findUnique({ where: { teamId: plan.teamId }, select: { id: true } })]);
    if (!team || team.leagueId !== leagueId || team.ownerId || holder) return { error: "That team already has a manager. Ask the commissioner for a new invite." };
    return { teamId: plan.teamId };
  }
  const teamId = await openTeamForLeagueCode(leagueId);
  if (!teamId) return { error: "No team is open for the league code. Ask the commissioner for your team's invite link." };
  return { teamId };
}

/**
 * Sign up using a league invite code. Creates the account, joins the league and claims a team (joinTeamPlan): the
 * invite's team, or with the league code / a manager invite without a team the first open one. A co-commissioner
 * invite without a team joins without one.
 */
export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter your name").max(60),
      email: emailSchema,
      password: passwordSchema,
      code: z.string().trim().min(4, "Enter your league invite code"),
      teamName: z.string().trim().max(40).optional(),
    })
    .safeParse({
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      code: form.get("code"),
      teamName: form.get("teamName") || undefined,
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { name, email, password, code, teamName } = parsed.data;
  if (!signupIpLimiter().check(await clientIp()).ok) return { error: TOO_MANY };

  // the code first: a made-up code learns nothing about which emails have accounts
  const invite = await db.invite.findUnique({ where: { code } });
  const league = invite ? await db.league.findUnique({ where: { id: invite.leagueId } }) : await db.league.findUnique({ where: { inviteCode: code } });
  if (!league) return { error: "That invite code is not valid." };
  if (invite && (invite.usedAt || (invite.expiresAt && invite.expiresAt < new Date()))) return { error: "That invite has already been used or expired." };
  if (invite?.email && invite.email.toLowerCase() !== email) return { error: "This invite was sent to a different email address." };

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) return { error: "Couldn't create the account. Check your details, or if you already have an account, sign in and join with this code." };

  const picked = await teamToClaim(league.id, invite);
  if ("error" in picked) return { error: picked.error };
  const { teamId } = picked;

  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await db.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { name, email, passwordHash } });
      // consume the invite first and only if it's still open: two sign-ups racing on one link can't both use it
      if (invite) await consumeInvite(tx, invite.id, u.id);
      await tx.managerProfile.create({ data: { userId: u.id, displayName: name } });
      if (teamId) await tx.team.update({ where: { id: teamId }, data: { ownerId: u.id, placeholderManager: null, ...(teamName ? { name: teamName } : {}) } });
      await tx.leagueMember.create({ data: { leagueId: league.id, userId: u.id, role: invite?.role ?? "MANAGER", teamId } });
      return u;
    });
  } catch (e) {
    if (e instanceof InviteTakenError) return { error: "That invite has already been used or expired." };
    throw e;
  }
  await createSession(user.id);
  (await cookies()).set(LEAGUE_COOKIE, league.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 365 * 864e2 });
  redirect("/settings/profile?welcome=1");
}

class InviteTakenError extends Error {}
class ResetTakenError extends Error {}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** Marks the invite used inside the transaction, only while it's unused and unexpired; throws InviteTakenError otherwise. */
async function consumeInvite(tx: Tx, inviteId: string, userId: string) {
  const now = new Date();
  const r = await tx.invite.updateMany({
    where: { id: inviteId, usedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    data: { usedAt: now, usedById: userId },
  });
  if (r.count !== 1) throw new InviteTakenError("invite taken");
}

/** Join another league with an invite code while signed in */
export async function joinLeagueAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!signupIpLimiter().check(await clientIp()).ok) return { error: TOO_MANY };
  const code = String(form.get("code") ?? "").trim();
  const invite = await db.invite.findUnique({ where: { code } });
  const league = invite ? await db.league.findUnique({ where: { id: invite.leagueId } }) : await db.league.findUnique({ where: { inviteCode: code } });
  if (!league) return { error: "Invalid invite code" };
  const already = await db.leagueMember.findUnique({ where: { leagueId_userId: { leagueId: league.id, userId: user.id } } });
  if (!already) {
    if (invite && (invite.usedAt || (invite.expiresAt && invite.expiresAt < new Date()))) return { error: "That invite has already been used or expired." };
    if (invite?.email && invite.email.toLowerCase() !== user.email.toLowerCase()) return { error: "This invite was sent to a different email address." };
    const picked = await teamToClaim(league.id, invite);
    if ("error" in picked) return { error: picked.error };
    const { teamId } = picked;
    try {
      await db.$transaction(async (tx) => {
        if (invite) await consumeInvite(tx, invite.id, user.id);
        if (teamId) await tx.team.update({ where: { id: teamId }, data: { ownerId: user.id, placeholderManager: null } });
        await tx.leagueMember.create({ data: { leagueId: league.id, userId: user.id, role: invite?.role ?? "MANAGER", teamId } });
        // a reset link made before this join must not reach the new league
        await revokeResetLinks(tx, user.id);
      });
    } catch (e) {
      if (e instanceof InviteTakenError) return { error: "That invite has already been used or expired." };
      throw e;
    }
  }
  (await cookies()).set(LEAGUE_COOKIE, league.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 365 * 864e2 });
  redirect("/");
}

export async function switchLeagueAction(form: FormData) {
  const id = String(form.get("leagueId") ?? "");
  (await cookies()).set(LEAGUE_COOKIE, id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 365 * 864e2 });
  redirect("/");
}

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email" };
  const user = await db.user.findUnique({ where: { email: email.data } });
  if (user) {
    const { url } = await createPasswordResetLink(user.id);
    await sendEmail({
      to: user.email,
      subject: "Reset your CTE Dynasty password",
      type: "PASSWORD_RESET",
      html: emailLayout(
        "Reset your password",
        `<p>Hi ${user.name},</p><p>Click below to choose a new password. This link expires in 1 hour.</p><p><a href="${url}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Reset password</a></p><p style="color:#64748b;font-size:12px">If you didn't request this you can ignore this email.</p>`,
      ),
    });
  }
  return { ok: true, message: "If that email has an account, a reset link is on its way." };
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const pw = passwordSchema.safeParse(form.get("password"));
  if (!pw.success) return { error: pw.error.issues[0]?.message };
  if (form.get("password") !== form.get("confirm")) return { error: "Passwords don't match" };
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { select: { email: true } } } });
  if (!row || row.usedAt || row.expiresAt < new Date()) return { error: "This reset link is invalid or expired." };
  if (demoAccountLocked(row.user.email)) return { error: DEMO_PASSWORD_LOCKED };
  // a commissioner's link: checked again now, with both accounts as they are (the account may have become a
  // commissioner, e.g. by importing a league, or joined another league since the link was made)
  const blocked = await resetTokenBlocker(row);
  if (blocked) {
    await db.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return { error: "This reset link no longer works. Use “Forgot password” on the sign-in page to get a new one." };
  }
  const passwordHash = await hashPassword(pw.data);
  try {
    await db.$transaction(async (tx) => {
      // use the link only while it is still unused: two submits racing on one link can't both reset
      const used = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (used.count !== 1) throw new ResetTakenError("reset link used");
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.session.deleteMany({ where: { userId: row.userId } });
    });
  } catch (e) {
    if (e instanceof ResetTakenError) return { error: "This reset link is invalid or expired." };
    throw e;
  }
  await createSession(row.userId);
  redirect("/");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not signed in" };
  const current = String(form.get("current") ?? "");
  const pw = passwordSchema.safeParse(form.get("password"));
  if (!pw.success) return { error: pw.error.issues[0]?.message };
  if (demoAccountLocked(user.email)) return { error: DEMO_PASSWORD_LOCKED };
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(current, u.passwordHash))) return { error: "Current password is incorrect" };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(pw.data) } });
  return { ok: true, message: "Password updated" };
}
