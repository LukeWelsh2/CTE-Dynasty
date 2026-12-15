// /rules/suggestions — the league's rule suggestion board: propose, discuss, vote, adopt.
// Main question: "What's up for a vote, and have I voted?" The KPI trio is the page's one count summary (I-099):
// Voting Now · Awaiting Decision · Adopted; the votes to pass are the kicker, the threshold sentence sits behind the
// title's ⓘ. Controls: status chips (no counts; a closed vote waiting for the commissioner has its own) + category /
// sort. Primary: proposals as flat rows under a section bar (vote buttons, status pill, title, 2-line excerpt, support
// bar, meta). Secondary: recently adopted; "How It Works" collapsed. Tallies count current members only (I-041).
import type { Metadata } from "next";
import Link from "next/link";
import { Scale } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { plainText } from "@/lib/chat/format";
import { fmtDateTime } from "@/lib/commissioner/time";
import {
  PROPOSAL_CATEGORIES,
  STATUS_META,
  matchesStatus,
  sortProposals,
  splitMemberVotes,
  tallyVotes,
  voteOutcome,
  votingEnded,
  votingOpen,
  type ProposalSort,
  type ProposalStatus,
  type StatusFilter,
} from "@/lib/proposals/logic";
import { Avatar, ButtonLink, Chip, Collapsible, EmptyState, PageFrame, PageHeader, SectionBar, SummaryStrip } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ScrollRow } from "@/components/ui/scroll-row";
import { DiscRow, GlyphDisc } from "@/components/community/bits";
import { CategoryBadge, StatusBadge, VoteBar, categoryTitle } from "@/components/community/proposal-bits";
import { ProposalEditorButton, ProposalLiveRefresh, UrlSelect, VoteButtons } from "@/components/community/proposals";
import { cn, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Rule Suggestions" };
export const dynamic = "force-dynamic";

const FILTERS: { key: StatusFilter; label: string; title: string }[] = [
  { key: "active", label: "Active", title: "Active Proposals" },
  { key: "VOTING", label: "Voting", title: "Up for a Vote" },
  { key: "AWAITING", label: "Awaiting Decision", title: "Awaiting a Decision" },
  { key: "OPEN", label: "Discussion", title: "In Discussion" },
  { key: "ADOPTED", label: "Adopted", title: "Adopted" },
  { key: "REJECTED", label: "Rejected", title: "Rejected" },
  { key: "TABLED", label: "Tabled", title: "Tabled" },
  { key: "WITHDRAWN", label: "Withdrawn", title: "Withdrawn" },
  { key: "all", label: "All", title: "Every Proposal" },
];
const SORTS: { value: ProposalSort; label: string }[] = [
  { value: "ending", label: "Ending Soon" },
  { value: "top", label: "Top Votes" },
  { value: "newest", label: "Newest" },
];

function countdown(to: Date, now: Date): string {
  const ms = to.getTime() - now.getTime();
  if (ms <= 0) return "closed";
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)} days left`;
  if (h >= 1) return `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

export default async function SuggestionsPage({ searchParams }: { searchParams: Promise<{ status?: string; category?: string; sort?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const now = new Date();
  const tz = ctx.settings.general.timezone;
  const threshold = ctx.settings.commissioner.voteThresholdPercent;

  const [rows, members] = await Promise.all([
    db.ruleProposal.findMany({
      where: { leagueId: ctx.league.id },
      include: { votes: { select: { userId: true, value: true } }, _count: { select: { comments: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.leagueMember.findMany({ where: { leagueId: ctx.league.id }, select: { userId: true, team: { select: { name: true } } } }),
  ]);
  const authorIds = [...new Set(rows.map((r) => r.authorId))];
  const authors = await db.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, name: true, avatarUrl: true, profile: { select: { displayName: true } } } });
  const authorBy = new Map(authors.map((a) => [a.id, a]));
  const teamBy = new Map(members.map((m) => [m.userId, m.team?.name ?? null]));
  const managers = members.length;
  const memberIds = new Set(members.map((m) => m.userId));

  const list = rows.map((r) => {
    // a manager who left keeps the vote on record, uncounted (the proposal page shows it apart)
    const tally = tallyVotes(splitMemberVotes(r.votes, memberIds).counted.map((v) => v.value), managers);
    return { ...r, tally, support: tally.support, oppose: tally.oppose, myVote: r.votes.find((v) => v.userId === ctx.user.id)?.value ?? null, outcome: voteOutcome(tally, threshold) };
  });

  const status = (FILTERS.some((f) => f.key === sp.status) ? sp.status : "active") as StatusFilter;
  const category = PROPOSAL_CATEGORIES.some((c) => c.value === sp.category) ? sp.category! : "";
  const sort = (SORTS.some((s) => s.value === sp.sort) ? sp.sort : "ending") as ProposalSort;
  const shown = sortProposals(
    list.filter((p) => matchesStatus(p, status, now) && (!category || p.category === category)),
    sort,
    now,
  );
  const adopted = list.filter((p) => p.status === "ADOPTED");
  const recentAdopted = [...adopted].sort((a, b) => (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0)).slice(0, 5);
  const needVotes = list.filter((p) => p.status === "VOTING" && votingOpen(p, now) && p.myVote === null).length;
  const needed = voteOutcome(tallyVotes([], managers), threshold).needed;
  const votingNow = list.filter((p) => p.status === "VOTING" && votingOpen(p, now)).length;
  const awaiting = list.filter((p) => votingEnded(p, now)).length;
  const filterHref = (key: StatusFilter) => {
    const q = new URLSearchParams();
    if (key !== "active") q.set("status", key);
    if (category) q.set("category", category);
    if (sort !== "ending") q.set("sort", sort);
    const s = q.toString();
    return s ? `/rules/suggestions?${s}` : "/rules/suggestions";
  };

  return (
    <PageFrame>
      <ProposalLiveRefresh leagueId={ctx.league.id} />
      <PageHeader
        title="Rule Suggestions"
        shortTitle="Suggestions"
        kicker={`${needed} of ${managers} Votes to Pass`}
        info={
          <p>
            {needed} of the league&apos;s {managers} managers ({threshold}%) must support a rule for it to pass. Votes count only while their manager is in the
            league.
          </p>
        }
        infoTitle="About Votes to Pass"
        actions={
          <>
            <ButtonLink href="/rules" variant="secondary" size="sm">
              Rulebook
            </ButtonLink>
            <ProposalEditorButton isCommish={ctx.isCommish} season={ctx.season} size="sm" />
          </>
        }
      />

      {/* the page's one count summary (I-099): the chips below carry no counts */}
      <SummaryStrip
        className="lg:max-w-2xl"
        items={[
          { label: "Voting Now", value: String(votingNow), sub: needVotes ? `${needVotes} need your vote` : "open votes", tone: needVotes ? "brand" : undefined, href: "/rules/suggestions?status=VOTING" },
          { label: "Awaiting", value: String(awaiting), sub: "a decision", title: "Vote closed, awaiting the commissioner's decision", href: "/rules/suggestions?status=AWAITING" },
          { label: "Adopted", value: String(adopted.length), sub: "all time", href: "/rules/suggestions?status=ADOPTED" },
        ]}
      />

      <div className="mt-6 grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="mb-2 space-y-2">
            <ScrollRow as="nav" aria-label="Filter by status" snap={false} className="-mx-4 gap-1 px-4 sm:mx-0 sm:px-0">
              {FILTERS.map((f) => (
                <Chip key={f.key} href={filterHref(f.key)} active={f.key === status} scroll={false}>
                  {f.label}
                </Chip>
              ))}
            </ScrollRow>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-4">
              <UrlSelect param="category" label="Category" value={category} options={[{ value: "", label: "All" }, ...PROPOSAL_CATEGORIES.map((c) => ({ value: c.value, label: categoryTitle(c.value) }))]} />
              <UrlSelect param="sort" label="Sort" value={sort} options={SORTS} />
            </div>
          </div>

          <SectionBar title={FILTERS.find((f) => f.key === status)?.title ?? "Proposals"}>
            {shown.length === 0 ? (
              <EmptyState variant="row" title={list.length ? "No Proposals Match" : "No Rule Suggestions Yet"} icon={<Scale />}>
                {list.length ? (
                  <>
                    Try another status or category.{" "}
                    <Link href="/rules/suggestions?status=all" className="link">
                      Show every proposal
                    </Link>
                  </>
                ) : (
                  "Think the taxi squad is too small or the TE premium too big? Post the first proposal and the league can vote right away."
                )}
              </EmptyState>
            ) : (
              <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                {shown.map((p) => {
                  const a = authorBy.get(p.authorId);
                  const name = a?.profile?.displayName?.trim() || a?.name || "Former manager";
                  const open = votingOpen(p, now);
                  const ended = votingEnded(p, now);
                  return (
                    <li key={p.id} className="flex gap-3 py-3">
                      <div className="shrink-0 pt-0.5">
                        <VoteButtons id={p.id} myVote={p.myVote} support={p.support} oppose={p.oppose} open={open} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <StatusBadge status={p.status} ended={ended} />
                          <CategoryBadge category={p.category} />
                          {p.settingsPatch ? <span className="whitespace-nowrap text-footnote text-muted" title="Includes a settings change">· Settings change</span> : null}
                          {p.effectiveSeason ? <span className="whitespace-nowrap text-footnote text-muted">· From {p.effectiveSeason}</span> : null}
                        </div>
                        <Link href={`/rules/suggestions/${p.id}`} className="mt-1 block text-headline-lg text-ink [text-wrap:pretty] [@media(hover:hover)]:hover:underline">
                          {p.title}
                        </Link>
                        {p.status === "VOTING" && p.votingEndsAt && (
                          <div className={cn("mt-0.5 inline-flex items-center gap-1 text-footnote font-bold", open ? "text-brand-600 dark:text-brand-400" : "text-muted")} title={fmtDateTime(p.votingEndsAt, tz)}>
                            <Icon name="clock" size={13} /> {open ? countdown(p.votingEndsAt, now) : "Awaiting decision"}
                          </div>
                        )}
                        <p className="mt-0.5 line-clamp-2 max-w-[70ch] text-callout text-muted">{plainText(p.body, 260)}</p>
                        <VoteBar tally={p.tally} thresholdPercent={threshold} className="mt-2 max-w-md" />
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-footnote text-muted">
                          <Link href={`/managers/${p.authorId}`} className="inline-flex min-h-8 min-w-0 items-center gap-1.5 [@media(hover:hover)]:hover:text-ink">
                            <Avatar name={name} src={a?.avatarUrl} size={20} />
                            <span className="truncate font-bold text-ink">{name}</span>
                            {teamBy.get(p.authorId) && <span className="hidden sm:inline">· {teamBy.get(p.authorId)}</span>}
                          </Link>
                          <span title={fmtDateTime(p.createdAt, tz)}>{timeAgo(p.createdAt, tz)}</span>
                          <Link href={`/rules/suggestions/${p.id}#comments`} className="inline-flex min-h-8 items-center gap-1 [@media(hover:hover)]:hover:text-ink">
                            <Icon name="chatBubble" size={13} /> {p._count.comments}
                            <span className="sr-only"> comment{p._count.comments === 1 ? "" : "s"}</span>
                          </Link>
                          {isOpenAndPassing(p) && (
                            <span className="inline-flex items-center gap-1 font-bold text-win">
                              <Icon name="check" size={13} /> Has the votes
                            </span>
                          )}
                          {p.resolvedAt && !["OPEN", "VOTING"].includes(p.status) && (
                            <span>
                              {STATUS_META[p.status as ProposalStatus]?.label ?? p.status} {timeAgo(p.resolvedAt, tz)}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionBar>
          {shown.length === 0 && (
            <div className="mt-3 flex justify-center">
              <ProposalEditorButton isCommish={ctx.isCommish} season={ctx.season} />
            </div>
          )}
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-4">
          <SectionBar title="Recently Adopted" sticky={false}>
            {recentAdopted.length ? (
              <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                {recentAdopted.map((p) => (
                  <li key={p.id}>
                    <DiscRow
                      href={`/rules/suggestions/${p.id}`}
                      lead={
                        <GlyphDisc>
                          <Icon name="check" className="text-win" />
                        </GlyphDisc>
                      }
                      title={p.title}
                      sub={`${p.support}–${p.oppose}${p.resolvedAt ? ` · ${fmtDateTime(p.resolvedAt, tz, { dateOnly: true, withYear: true })}` : ""}${p.effectiveSeason ? ` · from ${p.effectiveSeason}` : ""}`}
                      chevron
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-callout text-muted">No adopted proposals yet.</p>
            )}
          </SectionBar>
          <section>
            <Collapsible summary="How It Works" meta="4 steps" className="border-y border-line">
              <ol className="space-y-2.5 text-callout">
                {[
                  ["Propose", "Anyone can post an idea. You automatically support your own proposal."],
                  ["Discuss", "Comment and show early support or opposition with the thumbs."],
                  ["Vote", `The commissioner opens a formal vote with a deadline. ${threshold}% of the league must support it.`],
                  ["Decide", "Adopted rules go into the rulebook; settings changes can be applied in one click."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="numeral flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sunken text-footnote font-bold text-ink">{i + 1}</span>
                    <span>
                      <b>{t}.</b> <span className="text-muted">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Collapsible>
          </section>
        </aside>
      </div>
    </PageFrame>
  );
}

function isOpenAndPassing(p: { status: string; outcome: { passes: boolean } }) {
  return (p.status === "OPEN" || p.status === "VOTING") && p.outcome.passes;
}
