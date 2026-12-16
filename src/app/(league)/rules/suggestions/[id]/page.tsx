// /rules/suggestions/[id] — one rule proposal: the case for it, the league vote, the settings change it
// would make, the discussion thread and the commissioner workflow. The page name is 'Rule Suggestion' and the
// proposal's own title is the first block (OQ6). The vote block states turnout once (the League Vote bar), labels the
// pass line on the meter and keeps the counts on the vote buttons (I-171); tallies count current members only, and a
// former manager's vote shows apart, outside the counts (I-041).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { fmtDateTime } from "@/lib/commissioner/time";
import { hasFullPowers } from "@/lib/commissioner/server";
import { allowedTransitions, patchPaths, splitMemberVotes, tallyVotes, voteOutcome, votingEnded, votingOpen, type ProposalStatus } from "@/lib/proposals/logic";
import { firstNameOf } from "@/lib/manager-label";
import { appliedPatches, previewPatch } from "@/lib/proposals/server";
import { deleteCommentAction } from "@/lib/proposals/actions";
import { Avatar, BarTotal, GreyBox, MoreLink, PageFrame, PageHeader, SectionBar, TeamLogo, TeamMentions } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { ActionButton } from "@/components/ui/client";
import { RichText } from "@/components/community/rich-text";
import { CategoryBadge, StatusBadge, VoteBar } from "@/components/community/proposal-bits";
import { CommentForm, ProposalEditorButton, ProposalLiveRefresh, ProposalWorkflow, VoteButtons } from "@/components/community/proposals";
import { cn, timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const ctx = await getLeagueContext();
  const p = await db.ruleProposal.findUnique({ where: { id }, select: { title: true, leagueId: true } });
  return { title: p && p.leagueId === ctx.league.id ? `${p.title} · Rule Suggestion` : "Rule Suggestion" };
}

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getLeagueContext();
  const p = await db.ruleProposal.findUnique({
    where: { id },
    include: {
      votes: { select: { userId: true, value: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      comments: { orderBy: { createdAt: "asc" }, select: { id: true, userId: true, body: true, createdAt: true } },
    },
  });
  if (!p || p.leagueId !== ctx.league.id) notFound();

  const now = new Date();
  const tz = ctx.settings.general.timezone;
  const threshold = ctx.settings.commissioner.voteThresholdPercent;
  const members = await db.leagueMember.findMany({
    where: { leagueId: ctx.league.id },
    select: { userId: true, role: true, user: { select: { name: true, avatarUrl: true, profile: { select: { displayName: true } } } }, team: { select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true } } },
  });
  // authors / commenters / voters who have since left the league
  const known = new Set(members.map((m) => m.userId));
  const missing = [...new Set([p.authorId, ...p.comments.map((c) => c.userId), ...p.votes.map((v) => v.userId)])].filter((u) => !known.has(u));
  const former = missing.length ? await db.user.findMany({ where: { id: { in: missing } }, select: { id: true, name: true, avatarUrl: true, profile: { select: { displayName: true } } } }) : [];
  const person = new Map<string, { name: string; avatarUrl: string | null; team: (typeof members)[number]["team"]; member: boolean; commish: boolean }>();
  for (const m of members) person.set(m.userId, { name: m.user.profile?.displayName?.trim() || m.user.name, avatarUrl: m.user.avatarUrl, team: m.team, member: true, commish: m.role !== "MANAGER" });
  for (const u of former) person.set(u.id, { name: u.profile?.displayName?.trim() || u.name, avatarUrl: u.avatarUrl, team: null, member: false, commish: false });
  const who = (uid: string) => person.get(uid) ?? { name: "Former manager", avatarUrl: null, team: null, member: false, commish: false };

  // only current members' votes count; a former manager's vote stays on record, shown apart (I-041)
  const { counted, former: formerVotes } = splitMemberVotes(p.votes, known);
  const tally = tallyVotes(counted.map((v) => v.value), members.length);
  const outcome = voteOutcome(tally, threshold);
  const myVote = p.votes.find((v) => v.userId === ctx.user.id)?.value ?? null;
  const open = votingOpen(p, now);
  const ended = votingEnded(p, now);
  const status = p.status as ProposalStatus;
  const author = who(p.authorId);
  const isAuthor = p.authorId === ctx.user.id;

  const patch = p.settingsPatch && typeof p.settingsPatch === "object" && !Array.isArray(p.settingsPatch) ? (p.settingsPatch as Record<string, unknown>) : null;
  const applied = patch ? (await appliedPatches(ctx.league.id, [p.id])).get(p.id) ?? null : null;
  const preview = patch && !applied ? await previewPatch(ctx, patch) : null;
  const canApply = hasFullPowers(ctx);
  const patchBlockedReason = !patch
    ? null
    : preview && !preview.ok
      ? `The settings patch no longer validates: ${preview.errors[0]}`
      : preview && !preview.changes.length
        ? "The league settings already match this proposal."
        : preview?.locked.length
          ? `${preview.locked.join(", ")} settings are locked during the season — apply this after the season.`
          : p.effectiveSeason && p.effectiveSeason > ctx.season
            ? `Takes effect in ${p.effectiveSeason} — apply it once the league rolls over to that season.`
            : null;
  const allowed = allowedTransitions(p, { userId: ctx.user.id, isCommish: ctx.isCommish });
  const othersEngaged = p.votes.some((v) => v.userId !== ctx.user.id) || p.comments.length > 0;
  const canDelete = !applied && (ctx.isCommish || (isAuthor && !othersEngaged));
  const canEdit = (isAuthor || ctx.isCommish) && (status === "OPEN" || (ctx.isCommish && status === "TABLED"));

  const voters = (value: number) => counted.filter((v) => (value > 0 ? v.value > 0 : value < 0 ? v.value < 0 : v.value === 0)).map((v) => ({ ...who(v.userId), userId: v.userId, at: v.createdAt }));
  const formerVoters = formerVotes.map((v) => ({ ...who(v.userId), userId: v.userId, at: v.createdAt, value: v.value }));
  const voted = new Set(p.votes.map((v) => v.userId));
  const notVoted = members.filter((m) => !voted.has(m.userId)).map((m) => ({ ...who(m.userId), userId: m.userId }));
  const appliedBy = applied?.actorId ? who(applied.actorId).name : null;

  const statusLine =
    status === "VOTING"
      ? open
        ? "Formal league vote · open now"
        : p.votingEndsAt
          ? `Voting closed ${fmtDateTime(p.votingEndsAt, tz)} — awaiting the commissioner's decision`
          : "League vote open"
      : status === "OPEN"
        ? "In discussion · early support votes"
        : `${status === "ADOPTED" ? "Adopted" : status === "REJECTED" ? "Rejected" : status === "TABLED" ? "Tabled" : "Withdrawn"}${p.resolvedAt ? ` ${fmtDateTime(p.resolvedAt, tz, { withYear: true })}` : ""} · votes are final`;

  const resolvedWord = status === "ADOPTED" ? "Adopted" : status === "REJECTED" ? "Rejected" : status === "TABLED" ? "Tabled" : "Withdrawn";
  // the page kicker: where the suggestion stands, in a few words (S2)
  const kicker =
    status === "VOTING" ? (open || !p.votingEndsAt ? "League Vote Open" : "Vote Closed · Awaiting Decision") : status === "OPEN" ? "In Discussion" : resolvedWord;
  const showWorkflow = allowed.length > 0 || canDelete || (ctx.isCommish && status === "ADOPTED" && !!patch && !applied);

  return (
    <PageFrame>
      <ProposalLiveRefresh leagueId={ctx.league.id} id={p.id} />
      <MoreLink href="/rules/suggestions" className="mb-2 max-md:hidden">
        All Suggestions
      </MoreLink>
      <PageHeader kicker={kicker} title="Rule Suggestion" shortTitle="Suggestion" />
      {/* the proposal comes first (OQ6): its own title, state, author, then the case for it */}
      <header className="mb-6">
        <h2 className="text-title-2 text-ink [text-wrap:pretty] md:text-large-title">{p.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge status={p.status} ended={ended} />
          <CategoryBadge category={p.category} />
          {patch && <span className="whitespace-nowrap text-footnote text-muted">· Settings change</span>}
          {p.effectiveSeason && <span className="whitespace-nowrap text-footnote text-muted">· Effective {p.effectiveSeason}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote text-muted">
          <Link href={`/managers/${p.authorId}`} className="inline-flex min-h-8 min-w-0 items-center gap-2 [@media(hover:hover)]:hover:text-ink">
            <Avatar name={author.name} src={author.avatarUrl} size={24} />
            <span className="text-subhead font-bold text-ink">{author.name}</span>
            {author.team && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <TeamLogo team={author.team} size={16} className="shrink-0" /> <span className="truncate">{author.team.name}</span>
              </span>
            )}
          </Link>
          <span title={fmtDateTime(p.createdAt, tz, { withYear: true })}>Proposed {timeAgo(p.createdAt, tz)}</span>
          {p.updatedAt.getTime() - p.createdAt.getTime() > 60_000 && status === "OPEN" && <span>· edited {timeAgo(p.updatedAt, tz)}</span>}
        </div>
      </header>

      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          {p.resolutionNote && (status === "ADOPTED" || status === "REJECTED" || status === "TABLED" || status === "WITHDRAWN") && (
            <GreyBox title={resolvedWord} icon={<Icon name={status === "ADOPTED" ? "check" : status === "REJECTED" ? "warn" : "info"} />}>
              <p className="mt-1 whitespace-pre-line">{p.resolutionNote}</p>
            </GreyBox>
          )}

          <SectionBar
            title="The Proposal"
            value={canEdit ? <ProposalEditorButton isCommish={ctx.isCommish} season={ctx.season} variant="plain" size="xs" draft={{ id: p.id, title: p.title, body: p.body, category: p.category, settingsPatch: patch ? JSON.stringify(patch, null, 2) : "", effectiveSeason: p.effectiveSeason }} /> : undefined}
            sticky={false}
          >
            <RichText text={p.body} meId={ctx.user.id} className="block max-w-[70ch] py-3 text-body text-article" />
          </SectionBar>

          {patch && (
            <SectionBar title="Settings Change" value={applied ? <BarTotal label="Status" value="Applied" /> : <BarTotal label="If" value="Adopted" />} sticky={false}>
              {applied ? (
                <div className="flex items-start gap-2 py-3 text-callout">
                  <Icon name="check" size={18} className="mt-0.5 shrink-0 text-win" />
                  <div className="min-w-0">
                    <p>
                      Applied{appliedBy ? ` by ${appliedBy}` : ""} {fmtDateTime(applied.at, tz, { withYear: true })}
                      {applied.version ? ` · settings version ${applied.version}` : ""}. This change is now part of the league settings.{" "}
                      <Link href="/rules" className="link">
                        See the rulebook
                      </Link>
                      {ctx.isCommish && (
                        <>
                          {" "}or the{" "}
                          <Link href="/commissioner/settings" className="link">
                            settings history
                          </Link>
                        </>
                      )}
                      .
                    </p>
                    <ul className="mt-2 space-y-0.5 break-all font-mono text-footnote text-muted">
                      {patchPaths(patch).map((x) => (
                        <li key={x.path}>
                          {x.path} = {JSON.stringify(x.value)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : preview ? (
                <div>
                  <p className="pt-3 text-callout text-muted">What adopting this proposal would change in the league settings.</p>
                  {(preview.errors.length > 0 || preview.locked.length > 0 || preview.warnings.length > 0) && (
                    <div className="space-y-1 py-2 text-footnote">
                      {preview.errors.map((e) => (
                        <div key={e} className="text-loss">
                          {e}
                        </div>
                      ))}
                      {preview.locked.length > 0 && <div className="text-warn">{preview.locked.join(", ")} settings are locked in season.</div>}
                      {preview.warnings.map((w) => (
                        <div key={w} className="text-warn">
                          {w}
                        </div>
                      ))}
                    </div>
                  )}
                  {preview.changes.length > 0 && (
                    <div className="mt-2 overflow-x-auto">
                      <table className="tbl w-full">
                        <thead>
                          <tr>
                            <th className="text-left">Setting</th>
                            <th className="text-left">Current</th>
                            <th className="text-left">If Adopted</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.changes.map((c) => (
                            <tr key={c.path}>
                              <td className="font-bold">{budgetWords(c.label)}</td>
                              <td className="text-muted">
                                <TeamMentions text={c.from} teams={preview.teams} />
                              </td>
                              <td className="font-bold text-win">
                                <TeamMentions text={c.to} teams={preview.teams} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : null}
            </SectionBar>
          )}
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {/* turnout is stated here once; the counts live on the vote buttons (I-171) */}
          <SectionBar title="League Vote" value={<BarTotal label="Voted" value={`${tally.cast} of ${tally.managers}`} />} sticky={false}>
            <p className="pb-2 pt-3 text-callout text-muted">{statusLine}</p>
            <VoteButtons id={p.id} myVote={myVote} support={tally.support} oppose={tally.oppose} abstain={tally.abstain} open={open} layout="row" allowAbstain={status === "VOTING"} />
            {!open && myVote !== null && <p className="mt-1 text-footnote text-muted">You voted {myVote > 0 ? "to support" : myVote < 0 ? "to oppose" : "to abstain"}.</p>}
            <VoteBar tally={tally} thresholdPercent={threshold} passVotes={outcome.needed} className="mt-3" />
            {(outcome.passes || status === "OPEN" || status === "VOTING") && (
              <div className="mt-3 flex items-start gap-2 rounded-bcard bg-sunken px-3 py-2 text-footnote text-ink" title={`${outcome.needed} of ${tally.managers} managers (${threshold}%) must support it to pass`}>
                <Icon name={outcome.passes ? "check" : "info"} size={14} className={cn("mt-0.5 shrink-0", outcome.passes ? "text-win" : "text-muted")} />
                <span>
                  {outcome.passes ? (
                    <b className="text-win">{status === "ADOPTED" ? "Passed." : "Has the votes to pass."}</b>
                  ) : (
                    <>
                      {outcome.short} more support vote{outcome.short === 1 ? "" : "s"} needed to pass.
                    </>
                  )}
                </span>
              </div>
            )}
            {status === "VOTING" && p.votingEndsAt && open && (
              <p className="mt-2 flex items-center gap-1.5 text-footnote font-bold text-warn">
                <Icon name="clock" size={14} /> Closes {fmtDateTime(p.votingEndsAt, tz)}
              </p>
            )}

            <div className="mt-3 space-y-3 border-t border-line pt-3">
              {[
                { key: "support", label: "Support", list: voters(1), tone: "text-win" },
                { key: "oppose", label: "Oppose", list: voters(-1), tone: "text-loss" },
                { key: "abstain", label: "Abstain", list: voters(0), tone: "text-muted" },
              ]
                .filter((g) => g.list.length || g.key !== "abstain")
                .map((g) => (
                  <div key={g.key}>
                    <div className={cn("mb-1.5 t-label", g.tone)}>{g.label}</div>
                    {g.list.length ? (
                      // 32px chips, 44px hit areas (rows 12px apart)
                      <div className="flex flex-wrap gap-x-1 gap-y-3">
                        {g.list.map((v) => (
                          <Link
                            key={v.userId}
                            href={`/managers/${v.userId}`}
                            className="relative inline-flex min-h-8 items-center gap-1.5 rounded-full bg-sunken py-1 pl-1 pr-2.5 text-footnote text-ink after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:bg-pressed-fill [@media(hover:hover)]:hover:bg-pressed-fill"
                            title={`${v.name} · ${timeAgo(v.at, tz)}`}
                          >
                            <Avatar name={v.name} src={v.avatarUrl} size={22} />
                            <span className="max-w-[120px] truncate">{v.name}</span>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="text-footnote text-muted">Nobody yet.</p>
                    )}
                  </div>
                ))}
              {notVoted.length > 0 && (status === "OPEN" || status === "VOTING") && (
                <div>
                  <div className="mb-1.5 t-label text-muted">Not Voted</div>
                  {/* a small avatar and the first name (I-171); the full name in the tooltip */}
                  <div className="flex flex-wrap gap-x-1 gap-y-3">
                    {notVoted.map((v) => (
                      <Link
                        key={v.userId}
                        href={`/managers/${v.userId}`}
                        title={v.name}
                        className="relative inline-flex min-h-8 items-center gap-1.5 rounded-full bg-sunken py-1 pl-1 pr-2.5 text-footnote text-muted after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:bg-pressed-fill [@media(hover:hover)]:hover:bg-pressed-fill [@media(hover:hover)]:hover:text-ink"
                      >
                        <Avatar name={v.name} src={v.avatarUrl} size={20} className="opacity-dim" />
                        <span className="max-w-[120px] truncate">{firstNameOf(v.name) ?? v.name}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {formerVoters.length > 0 && (
                <div>
                  <div className="mb-1.5 t-label text-muted">Former Managers</div>
                  {/* votes cast before these managers left: on record, not counted */}
                  <div className="flex flex-wrap gap-x-1 gap-y-3">
                    {formerVoters.map((v) => (
                      <span
                        key={v.userId}
                        title={`${v.name} · former manager · voted to ${v.value > 0 ? "support" : v.value < 0 ? "oppose" : "abstain"} ${timeAgo(v.at, tz)} · not counted`}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-sunken py-1 pl-1 pr-2.5 text-footnote text-muted"
                      >
                        <Avatar name={v.name} src={v.avatarUrl} size={20} className="opacity-dim" />
                        <span className="max-w-[120px] truncate">{v.name}</span>
                        <span>· {v.value > 0 ? "Support" : v.value < 0 ? "Oppose" : "Abstain"}</span>
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-footnote text-muted">Former managers&apos; votes stay on record but don&apos;t count.</p>
                </div>
              )}
            </div>
          </SectionBar>

          {showWorkflow && (
            <SectionBar
              title={ctx.isCommish ? "Commissioner Actions" : "Your Proposal"}
              info={ctx.isCommish ? "Status changes notify the league, post in #general and are recorded in the commissioner audit log." : undefined}
              infoTitle="About Commissioner Actions"
              sticky={false}
            >
              <div className="pt-3">
                <ProposalWorkflow
                  id={p.id}
                  status={status}
                  allowed={allowed}
                  isCommish={ctx.isCommish}
                  canApply={canApply}
                  hasPatch={!!patch}
                  patchApplied={!!applied}
                  patchBlockedReason={patchBlockedReason}
                  effectiveSeason={p.effectiveSeason}
                  season={ctx.season}
                  tz={tz}
                  canDelete={canDelete}
                  passing={outcome.passes}
                />
              </div>
            </SectionBar>
          )}
        </aside>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <SectionBar id="comments" title="Discussion" value={<BarTotal label="Comments" value={p.comments.length} />} sticky={false}>
            {p.comments.length === 0 ? (
              <p className="py-3 text-callout text-muted">No comments yet. Start the debate.</p>
            ) : (
              <ul className="mb-2 [&>li+li]:border-t [&>li+li]:border-line">
                {p.comments.map((c) => {
                  const u = who(c.userId);
                  const mine = c.userId === ctx.user.id;
                  return (
                    <li key={c.id} className="flex gap-3 py-3">
                      <Link href={`/managers/${c.userId}`} className="shrink-0">
                        <Avatar name={u.name} src={u.avatarUrl} size={32} />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-footnote">
                          <Link href={`/managers/${c.userId}`} className="text-subhead font-bold text-ink [@media(hover:hover)]:hover:underline">
                            {u.name}
                          </Link>
                          {mine && <YouTag className="ml-0" />}
                          {u.team && <span className="text-muted">{u.team.name}</span>}
                          {c.userId === p.authorId && <span className="t-label text-ink">Author</span>}
                          {u.commish && <span className="t-label text-muted">Commish</span>}
                          <span className="text-muted" title={fmtDateTime(c.createdAt, tz, { withYear: true })}>
                            {timeAgo(c.createdAt, tz)}
                          </span>
                          {(mine || ctx.isCommish) && (
                            <ActionButton action={deleteCommentAction.bind(null, c.id)} confirm="Delete this comment?" variant="ghost" size="xs" className="ml-auto text-muted" title="Delete comment">
                              <Trash2 size={14} />
                              <span className="sr-only">Delete comment</span>
                            </ActionButton>
                          )}
                        </div>
                        <div className="mt-1 max-w-[70ch] text-body text-article">
                          <RichText text={c.body} meId={ctx.user.id} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="border-t border-line pt-3">
              <CommentForm id={p.id} />
            </div>
          </SectionBar>
        </div>
      </div>
    </PageFrame>
  );
}
