// Background work for the rule suggestion board: when a formal league vote's deadline passes, announce
// the result in #general, tell the league and remind the commissioner to make it official.
// Idempotent: each closed vote (proposal + deadline) is marked with one "proposal.vote_closed" AuditLog row,
// so re-running is a no-op and a re-opened vote with a new deadline gets its own notice. Runs are serialized (I-040):
// the markers are read and written inside one transaction that holds pg_advisory_xact_lock(hashtext('proposal-
// deadlines')), so a run that overlaps another (the schedule, Commissioner › System, a CLI run) waits, re-reads the
// markers the first one committed and announces nothing twice. The status stays VOTING: the commissioner decides.
import { db } from "@/lib/db";
import { resolveSettings } from "@/lib/settings/schema";
import { notify } from "@/lib/notify";
import { postSystemMessage } from "@/lib/chat-system";
import { publish, topics } from "@/lib/realtime/bus";
import { closedVoteNotice, splitMemberVotes, tallyVotes, voteOutcome } from "@/lib/proposals/logic";

type Claimed = { id: string; leagueId: string; title: string; notice: ReturnType<typeof closedVoteNotice>; commishIds: string[]; others: string[] };

export async function processProposalDeadlines(now: Date = new Date()): Promise<string> {
  const run = await db.$transaction(
    async (tx): Promise<{ due: number; claimed: Claimed[] }> => {
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${"proposal-deadlines"}))) AS l`;
      const due = await tx.ruleProposal.findMany({
        where: { status: "VOTING", votingEndsAt: { lte: now } },
        select: { id: true, leagueId: true, title: true, votingEndsAt: true, votes: { select: { userId: true, value: true } } },
      });
      if (!due.length) return { due: 0, claimed: [] };

      // read under the lock: a run that waited sees the markers the run before it committed
      const markers = await tx.auditLog.findMany({
        where: { action: "proposal.vote_closed", targetType: "rule_proposal", targetId: { in: due.map((p) => p.id) } },
        select: { targetId: true, details: true },
      });
      const seen = new Set(markers.map((m) => `${m.targetId}:${(m.details as Record<string, unknown> | null)?.votingEndsAt ?? ""}`));
      const todo = due.filter((p) => !seen.has(`${p.id}:${p.votingEndsAt!.toISOString()}`));
      if (!todo.length) return { due: due.length, claimed: [] };

      const leagueIds = [...new Set(todo.map((p) => p.leagueId))];
      const [leagues, members] = await Promise.all([
        tx.league.findMany({ where: { id: { in: leagueIds } }, select: { id: true, settings: true } }),
        tx.leagueMember.findMany({ where: { leagueId: { in: leagueIds } }, select: { leagueId: true, userId: true, role: true } }),
      ]);
      const settingsBy = new Map(leagues.map((l) => [l.id, resolveSettings(l.settings)]));

      const claimed: Claimed[] = [];
      for (const p of todo) {
        const settings = settingsBy.get(p.leagueId);
        if (!settings) continue;
        const leagueMembers = members.filter((m) => m.leagueId === p.leagueId);
        // only current members' votes count (a manager who left keeps the vote on record, uncounted)
        const { counted } = splitMemberVotes(
          p.votes,
          leagueMembers.map((m) => m.userId),
        );
        const tally = tallyVotes(
          counted.map((v) => v.value),
          leagueMembers.length,
        );
        const outcome = voteOutcome(tally, settings.commissioner.voteThresholdPercent);
        // the claim: committed with the lock released, before anything is posted
        await tx.auditLog.create({
          data: {
            leagueId: p.leagueId,
            actorId: null,
            action: "proposal.vote_closed",
            targetType: "rule_proposal",
            targetId: p.id,
            details: { title: p.title, votingEndsAt: p.votingEndsAt!.toISOString(), support: tally.support, oppose: tally.oppose, abstain: tally.abstain, needed: outcome.needed, passes: outcome.passes },
          },
        });
        const commishIds = leagueMembers.filter((m) => m.role === "COMMISSIONER" || m.role === "CO_COMMISSIONER").map((m) => m.userId);
        claimed.push({
          id: p.id,
          leagueId: p.leagueId,
          title: p.title,
          notice: closedVoteNotice(p.title, tally, outcome),
          commishIds,
          others: leagueMembers.map((m) => m.userId).filter((id) => !commishIds.includes(id)),
        });
      }
      return { due: due.length, claimed };
    },
    // a run that waits for the lock spends that wait inside its transaction
    { maxWait: 15_000, timeout: 60_000 },
  );
  if (!run.due) return "no closed votes";
  if (!run.claimed.length) return `no new closed votes (${run.due} awaiting a decision)`;

  // announce outside the transaction: each claimed vote exactly once
  for (const c of run.claimed) {
    const url = `/rules/suggestions/${c.id}`;
    await postSystemMessage(c.leagueId, c.notice.chat, { channel: "general", kind: "SYSTEM", data: { proposalId: c.id, url } }).catch(() => null);
    if (c.commishIds.length)
      await notify({ userIds: c.commishIds, leagueId: c.leagueId, type: "RULE_PROPOSAL", title: c.notice.commishTitle, body: c.notice.commishBody, url }).catch(() => null);
    if (c.others.length) await notify({ userIds: c.others, leagueId: c.leagueId, type: "RULE_PROPOSAL", title: c.notice.title, body: c.notice.body, url }).catch(() => null);
    publish(topics.league(c.leagueId), "proposal.update", { id: c.id, kind: "status" });
  }
  return `closed votes announced: ${run.claimed.length}`;
}
