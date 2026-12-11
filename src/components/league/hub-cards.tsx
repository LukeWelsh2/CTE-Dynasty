// The League hub's button-card stacks (REF/50, 50b; proto renderLeague nav + "More"; system.md §7 button cards).
//   HubNavStack: Schedule · Standings · Playoff Bracket (once a bracket exists) · Waiver Order · Message Board (live
//     unread + the last post) · Notifications (live unread) · League Journalist — each with its value at the right.
//   HubMoreStack: Rules · Rule Suggestions · Transactions · Managers (avatars) · Power Rankings (when the league shows
//     them; the top three) · Draft · History · Commissioner and Invite Code (commissioners only).
// Server components; the two live cards are client islands (live-card.tsx), the copy buttons too.
import Link from "next/link";
import { Avatar, ButtonCard, ButtonStack, LiveDot, SectionHeader, TeamName } from "@/components/ui/core";
import { CopyButton } from "@/components/community/copy-button";
import { BracketHubValueText } from "@/components/standings/bracket-preview";
import { MessageBoardCard, NotificationsCard } from "@/components/league/live-card";
import { Fit } from "@/components/league/hub-header";
import { previewText } from "@/components/home/logic";
import { countWords } from "@/lib/hub/values";
import { cn } from "@/lib/utils";
import type { HubMore, HubNav } from "@/lib/hub/load";

export function HubNavStack({ data, userId, className }: { data: HubNav; userId: string; className?: string }) {
  const { schedule, standings, bracket, waiver, chat, notifications, journalist } = data;
  const last = chat.last ? `${chat.last.author}: ${previewText(chat.last.body, 90)}` : null;
  return (
    <nav aria-label="League pages" className={className}>
      <ButtonStack>
        <ButtonCard href="/schedule" title="Schedule" detail={<Fit text={schedule.text} short={schedule.short} />} />
        <ButtonCard href="/standings" title="Standings" detail={standings ?? undefined} />
        {bracket.shown && (
          <ButtonCard
            href="/playoffs"
            title="Playoff Bracket"
            detail={
              bracket.hub ? (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <BracketHubValueText value={bracket.hub} />
                  {bracket.seed && bracket.hub.kind !== "champion" ? <span className="shrink-0 max-[374px]:hidden">· You: {bracket.seed} seed</span> : null}
                </span>
              ) : undefined
            }
          />
        )}
        <ButtonCard href={waiver.href} title={waiver.title} detail={waiver.text ? <Fit text={waiver.text} short={waiver.short} /> : undefined} />
        <MessageBoardCard userId={userId} initialUnread={chat.unread} channelIds={chat.channelIds} generalId={chat.generalId} names={chat.names} last={last} />
        <NotificationsCard userId={userId} initialUnread={notifications} />
        <ButtonCard href="/recaps" title="League Journalist" detail={journalist.week ? `Week ${journalist.week}` : undefined} />
      </ButtonStack>
    </nav>
  );
}

/** Up to five 20px discs (one initial each, so a disc never hides the next one's letters) and "+N" for the rest. */
function AvatarStrip({ members }: { members: HubMore["members"] }) {
  const shown = members.slice(0, 5);
  const rest = members.length - shown.length;
  return (
    <span className="flex min-w-0 items-center py-px" aria-hidden>
      <span className="flex -space-x-1">
        {shown.map((m) => (
          <Avatar key={m.userId} name={m.name.trim().split(/\s+/)[0] || m.name} src={m.avatarUrl} size={20} className="shrink-0 ring-2 ring-raised" />
        ))}
      </span>
      {rest > 0 && <span className="numeral ml-1.5 text-footnote text-muted">+{rest}</span>}
    </span>
  );
}

/** The commissioner's invite code: copy the code or the sign-up link (an imported league: its per-team links). */
function InviteCard({ invite }: { invite: NonNullable<HubMore["invite"]> }) {
  // 44px tap targets (the text keeps its size; the box grows)
  const link = "inline-flex min-h-11 shrink-0 items-center text-callout text-brand-600 hover:underline dark:text-brand-400";
  if (invite.imported)
    return (
      <div className="rounded-bcard bg-raised px-4 py-3 shadow-bcard">
        <p className="text-subhead font-bold text-ink">Invite Managers</p>
        <p className="mt-0.5 text-footnote text-muted">This league was imported: each team has its own invite link, so every manager claims the right team.</p>
        <div className="-mb-3 flex flex-wrap gap-x-4">
          <Link href="/commissioner/import/accuracy#invites" className={link}>
            Team Invite Links
          </Link>
          <Link href="/commissioner/members" className={link}>
            Members &amp; Invites
          </Link>
        </div>
      </div>
    );
  return (
    <div className="rounded-bcard bg-raised px-4 py-3 shadow-bcard">
      <div className="flex min-h-9 items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-subhead font-bold text-ink">Invite Code</span>
          <code className="block truncate font-mono text-footnote tracking-wider text-muted">{invite.code}</code>
        </span>
        <CopyButton value={invite.code} label="Copy" size="sm" className="shrink-0" />
      </div>
      <div className="-mb-2 mt-1 flex flex-wrap items-center gap-x-4">
        <CopyButton value={`/signup?code=${encodeURIComponent(invite.code)}`} absolute label="Copy Sign-Up Link" size="sm" />
        <Link href="/commissioner/members" className={link}>
          Members &amp; Invites
        </Link>
      </div>
    </div>
  );
}

export function HubMoreStack({ data, showPower, className }: { data: HubMore; showPower: boolean; className?: string }) {
  const { rules, votes, trades, importedTrades, teams, members, power, firstWeek, draft, seasons, commish, invite } = data;
  const allTrades = trades + importedTrades;
  const commishTodo = commish ? [commish.approvals ? countWords(commish.approvals, "trade to approve", "trades to approve") : null, commish.openTeams ? countWords(commish.openTeams, "open team") : null].filter(Boolean).join(" · ") : "";
  return (
    <section aria-labelledby="more-title" className={className}>
      <SectionHeader id="more-title" title="More" />
      <ButtonStack>
        <ButtonCard href="/rules" title="Rules" detail={rules} />
        <ButtonCard
          href="/rules/suggestions"
          title="Rule Suggestions"
          subtitle={votes.first ? `Vote: ${votes.first}` : undefined}
          detail={votes.voting ? countWords(votes.voting, "open vote") : votes.open ? `${votes.open} in talks` : undefined}
        />
        <ButtonCard
          href="/transactions"
          title="Transactions"
          detail={<Fit text={importedTrades ? `${countWords(allTrades, "trade")} · ${importedTrades} imported` : countWords(allTrades, "trade")} short={countWords(allTrades, "trade")} />}
        />
        <ButtonCard href="/managers" title="Managers" subtitle={members.length ? <AvatarStrip members={members} /> : undefined} detail={countWords(teams, "team")} />
        {showPower && (
          <ButtonCard
            href="/standings/power"
            title="Power Rankings"
            subtitle={
              power
                ? power.map((p, i) =>
                    // after the first team, each team is one unit: one that doesn't fit is replaced by the "…" as a
                    // whole, so the line never ends inside a manager's first name
                    i ? (
                      <span key={p.id} className="inline-block">
                        {"\u00a0·\u00a0"}
                        {i + 1} <TeamName team={p} wrap className="font-medium" />
                      </span>
                    ) : (
                      <span key={p.id}>
                        {i + 1} <TeamName team={p} wrap className="font-medium" />
                      </span>
                    ),
                  )
                : undefined
            }
            detail={power ? undefined : `After Week ${firstWeek}`}
          />
        )}
        <ButtonCard
          href="/draft"
          title="Draft"
          detail={
            draft?.live ? (
              <span className="inline-flex items-center gap-1.5">
                <LiveDot className="shrink-0" />
                Live
              </span>
            ) : draft && draft.total ? (
              countWords(draft.total, "player")
            ) : undefined
          }
        />
        <ButtonCard href="/history" title="History" detail={countWords(seasons, "season")} />
        {commish && <ButtonCard href="/commissioner" title="Commissioner" detail={commishTodo || undefined} />}
        {invite && <InviteCard invite={invite} />}
      </ButtonStack>
    </section>
  );
}

/** The two stacks' placeholders while the page streams (also the loading.tsx shape). */
export function CardStackSkeleton({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn("grid gap-2", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-12 rounded-bcard bg-raised shadow-bcard">
          <div className="skeleton m-4 h-4 w-28 rounded" />
        </div>
      ))}
    </div>
  );
}
