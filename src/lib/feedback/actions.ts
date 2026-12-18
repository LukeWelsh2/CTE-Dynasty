"use server";
// "Send feedback" (any league member) and the commissioner's status changes (/commissioner/feedback).
// New reports notify the commissioner and co-commissioners; marking one Fixed notifies the sender. Status
// changes write an AuditLog row.
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertLeagueMember } from "@/lib/league";
import { notify } from "@/lib/notify";
import { RateLimiter, sharedLimiter } from "@/lib/chat/rate-limit";
import { uploadIsStored } from "@/lib/profiles/upload-store";
import { audit, fail, requireCommish, type ActionResult } from "@/lib/commissioner/server";
import {
  FEEDBACK_STATUS_LABEL,
  feedbackHref,
  feedbackSchema,
  feedbackStatusSchema,
  fixedNotice,
  isFeedbackStatus,
  newFeedbackNotice,
  safeAppPath,
  type FeedbackInput,
} from "@/lib/feedback/logic";

// 10s between reports, at most 10 per 30 minutes per person
const limiter = () => sharedLimiter("feedback", () => new RateLimiter(10_000, { count: 10, windowMs: 30 * 60_000 }));

function revalidateInbox() {
  revalidatePath("/commissioner/feedback");
  revalidatePath("/commissioner");
}

export async function sendFeedback(raw: FeedbackInput): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await assertLeagueMember();
    const input = feedbackSchema.parse(raw);
    // a screenshot must be stored: a report pointing at a lost image would keep its owner from restoring it
    // (@/lib/profiles/restore). Checked before the rate limit, so a refused report doesn't count against it.
    if (input.screenshotUrl && !(await uploadIsStored(input.screenshotUrl))) return { ok: false, error: "That screenshot didn't upload. Attach it again." };
    const rl = limiter().check(ctx.user.id);
    if (!rl.ok) return { ok: false, error: `You just sent feedback. Try again in ${Math.max(1, Math.ceil(rl.retryAfterMs / 1000))}s.` };
    const ua = (await headers()).get("user-agent")?.trim().slice(0, 400) || input.userAgent || null;
    const row = await db.feedback.create({
      data: {
        leagueId: ctx.league.id,
        userId: ctx.user.id,
        trying: input.trying,
        happened: input.happened,
        path: input.path ?? null,
        viewport: input.viewport ?? null,
        userAgent: ua,
        screenshotUrl: input.screenshotUrl ?? null,
        context: input.context as Prisma.InputJsonValue,
      },
    });
    const commish = await db.leagueMember.findMany({ where: { leagueId: ctx.league.id, role: { in: ["COMMISSIONER", "CO_COMMISSIONER"] } }, select: { userId: true } });
    const to = commish.map((m) => m.userId).filter((id) => id !== ctx.user.id);
    if (to.length) {
      const n = newFeedbackNotice(ctx.user.name, input.trying);
      await notify({ userIds: to, leagueId: ctx.league.id, type: "FEEDBACK", title: n.title, body: n.body, url: feedbackHref(row.id) }).catch(() => {});
    }
    revalidateInbox();
    return { ok: true, message: "Thanks! Your feedback went to the commissioners.", data: { id: row.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function setFeedbackStatus(raw: { id: string; status: string; note?: string }): Promise<ActionResult> {
  try {
    const ctx = await requireCommish();
    const input = feedbackStatusSchema.parse(raw);
    const row = await db.feedback.findUnique({ where: { id: input.id }, include: { user: { select: { name: true } } } });
    if (!row || row.leagueId !== ctx.league.id) return { ok: false, error: "That feedback report wasn't found." };
    const note = input.note ?? null;
    const statusChanged = row.status !== input.status;
    if (!statusChanged && (!note || note === row.statusNote)) return { ok: true, message: "No change." };
    const from = isFeedbackStatus(row.status) ? FEEDBACK_STATUS_LABEL[row.status] : row.status;
    const to = FEEDBACK_STATUS_LABEL[input.status];
    const sender = row.user?.name ?? "Former member";
    await db.$transaction(async (tx) => {
      await tx.feedback.update({
        where: { id: row.id },
        // a new status starts with its own note (or none), so an old "next week" never sits under "Fixed";
        // with the status unchanged, only the note is replaced
        data: { status: input.status, statusNote: note, statusChangedAt: new Date(), statusChangedById: ctx.user.id },
      });
      await audit(tx, ctx, "feedback.status", {
        targetType: "feedback",
        targetId: row.id,
        details: { summary: statusChanged ? `${sender}'s report: ${from} → ${to}` : `${sender}'s report: note on ${to}`, ...(note ? { note } : {}) },
      });
    });
    const tellSender = input.status === "FIXED" && statusChanged && !!row.userId && row.userId !== ctx.user.id;
    if (tellSender) {
      const n = fixedNotice(row.trying, note);
      // re-checked here too: only a page on this site, never a stored value that a browser could read as another host
      await notify({ userIds: [row.userId!], leagueId: ctx.league.id, type: "FEEDBACK", title: n.title, body: n.body, url: safeAppPath(row.path) ?? "/" }).catch(() => {});
    }
    revalidateInbox();
    return { ok: true, message: tellSender ? `Marked ${to}. ${sender} was notified.` : statusChanged ? `Marked ${to}.` : "Note saved." };
  } catch (e) {
    return fail(e);
  }
}
