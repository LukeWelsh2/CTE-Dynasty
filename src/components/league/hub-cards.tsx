// The League hub's one directory (REF/50, 50b; system.md §7 button cards; I-052): one entry per destination, the
// one with live data, each button card with its value at the right —
//   Schedule (this week's opponent) · Standings (league-level: clinched spots or the leader) · Playoff Bracket (once a
//   bracket exists) · Playoff Odds (only while neither the race nor the bracket preview shows the odds) · Waiver Order
//   · Message Board (from md: phones have the top bar's chat circle; live unread + the last post) · Rules (League Info
//   behind its ⓘ) · Rule Suggestions · Weekly Recaps (only for weeks without a Latest Recap) · Transactions (only when
//   Recent Trades can't show) · Managers (avatars) · Power Rankings (when the league shows them) · Draft (only while
//   there are no Draft Results, or a draft is live) · History · Commissioner, Members & Invites and (an imported
//   league) Team Invite Links (commissioners only). The Invite Code is content, not a destination: a bordered card
//   after the stack, outside the <nav> (S20).
// Notifications live on the bell; scores on the Matchup tab and This Week; my place on the race's YOU row (I-095).
// One column on phones, two from md (I-170), one again in the desktop rail. Server component; the Message Board card
// is a client island (live-card.tsx), the copy buttons and the ⓘ too.
import Link from "next/link";
import { Avatar, ButtonCard, ButtonStack, LiveDot, SectionHeader, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { InfoButton } from "@/components/ui/info-button";
import { CopyButton } from "@/components/community/copy-button";
import { BracketHubValueText } from "@/components/standings/bracket-preview";
import { MessageBoardCard } from "@/components/league/live-card";
import { Fit } from "@/components/league/hub-header";
import { previewText } from "@/components/home/logic";
import { countWords } from "@/lib/hub/values";
import { cn } from "@/lib/utils";
import type { HubMore, HubNav } from "@/lib/hub/load";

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

/**
 * The commissioner's invite code (a bordered card: content, not a link): copy the code or the sign-up link. An imported
 * league has per-team links instead, so the card says so; the destinations (Members & Invites, Team Invite Links) are
 * button cards in the stack above it (S20).
 */
function InviteCard({ invite, className }: { invite: NonNullable<HubMore["invite"]>; className?: string }) {
  if (invite.imported)
    return (
      <div className={cn("card px-4 py-3", className)}>
        <p className="text-subhead font-bold text-ink">Invite Managers</p>
        <p className="mt-0.5 text-footnote text-muted">This league was imported: each team has its own invite link (Team Invite Links above), so every manager claims the right team.</p>
      </div>
    );
  return (
    <div className={cn("card px-4 py-3", className)}>
      <div className="flex min-h-9 items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-subhead font-bold text-ink">Invite Code</span>
          <code className="block truncate font-mono text-footnote tracking-wider text-muted">{invite.code}</code>
        </span>
        <CopyButton value={invite.code} label="Copy" size="sm" className="shrink-0" />
      </div>
      <div className="-mb-2 mt-1 flex flex-wrap items-center gap-x-4">
        <CopyButton value={`/signup?code=${encodeURIComponent(invite.code)}`} absolute label="Copy Sign-Up Link" size="sm" />
      </div>
    </div>
  );
}

/**
 * The Rules card with League Info behind its ⓘ (I-052): a button card whose link is stretched over the box, so the ⓘ
 * beside the title stays its own button. The tip opens in place under the card (the whole grid's width).
 */
function RulesCard({ value, info }: { value: string; info: React.ReactNode }) {
  return (
    <div
      data-info-anchor
      className="relative flex min-h-12 w-full items-center gap-2 rounded-bcard bg-raised px-4 py-2 shadow-bcard transition-colors duration-press has-[>a:active]:bg-pressed has-[>a:active]:duration-0 has-[>a:focus-visible]:ring-2 has-[>a:focus-visible]:ring-accent [@media(hover:hover)]:has-[>a:hover]:bg-sunken"
    >
      <Link href="/rules" aria-label={`Rules · ${value}`} className="absolute inset-0 rounded-bcard focus:outline-none" />
      <span className="pointer-events-none relative min-w-0 truncate text-button text-ink">Rules</span>
      <InfoButton title="League Info" className="relative z-10">
        {info}
      </InfoButton>
      <span className="pointer-events-none relative ml-auto min-w-0 max-w-[50%] shrink truncate text-callout text-muted numeral">{value}</span>
      <Icon name="chevronRight" size={13} className="pointer-events-none relative shrink-0 text-faint" />
    </div>
  );
}

export interface HubDirectoryShow {
  /** the league-level Standings value (standingsLeagueValue), or null */
  standings: string | null;
  /** the Playoff Odds card: only while neither the race nor the bracket preview shows the odds */
  odds: boolean;
  /** the Weekly Recaps card: only for weeks without a Latest Recap */
  recaps: boolean;
  /** the Transactions card: only when Recent Trades (and its See All) can't show */
  transactions: boolean;
  /** the Draft card: only while there are no Draft Results (or a draft is live) */
  draft: boolean;
}

export function HubDirectory({
  nav,
  more,
  show,
  showPower,
  userId,
  leagueInfo,
  className,
}: {
  /** the live-valued cards (null: they failed to load; the plain links still show) */
  nav: HubNav | null;
  more: HubMore | null;
  show: HubDirectoryShow;
  showPower: boolean;
  userId: string;
  /** League Info, behind the Rules card's ⓘ */
  leagueInfo: React.ReactNode;
  className?: string;
}) {
  const last = nav?.chat.last ? `${nav.chat.last.author}: ${previewText(nav.chat.last.body, 90)}` : null;
  const allTrades = more ? more.trades + more.importedTrades : 0;
  const commishTodo = more?.commish
    ? [more.commish.approvals ? countWords(more.commish.approvals, "trade to approve", "trades to approve") : null, more.commish.openTeams ? countWords(more.commish.openTeams, "open team") : null]
        .filter(Boolean)
        .join(" · ")
    : "";
  const draft = more?.draft ?? null;
  return (
    // the wrapper carries the page's placement (className: the phone order); the invite card sits after the <nav>
    <div className={className}>
      <nav aria-labelledby="league-pages-title">
        <SectionHeader id="league-pages-title" title="League Pages" />
        <ButtonStack className="md:grid-cols-2 lg:grid-cols-1">
          <ButtonCard href="/schedule" title="Schedule" detail={nav?.schedule.text ? <Fit text={nav.schedule.text} short={nav.schedule.short} /> : undefined} />
          <ButtonCard href="/standings" title="Standings" detail={show.standings ?? undefined} />
          {nav?.bracket.shown && <ButtonCard href="/playoffs" title="Playoff Bracket" detail={nav.bracket.hub ? <BracketHubValueText value={nav.bracket.hub} /> : undefined} />}
          {show.odds && <ButtonCard href="/playoffs?view=odds" title="Playoff Odds" />}
          {nav && <ButtonCard href={nav.waiver.href} title={nav.waiver.title} detail={nav.waiver.text ? <Fit text={nav.waiver.text} short={nav.waiver.short} /> : undefined} />}
          {nav && (
            // phones reach the board from the top bar's chat circle; the desktop bar has none (I-052)
            <MessageBoardCard
              className="max-md:hidden"
              userId={userId}
              initialUnread={nav.chat.unread}
              channelIds={nav.chat.channelIds}
              generalId={nav.chat.generalId}
              names={nav.chat.names}
              last={last}
              asOf={nav.chat.asOf}
            />
          )}
          {more ? <RulesCard value={more.rules} info={leagueInfo} /> : <ButtonCard href="/rules" title="Rules" />}
          <ButtonCard
            href="/rules/suggestions"
            title="Rule Suggestions"
            subtitle={more?.votes.first ? `Vote: ${more.votes.first}` : undefined}
            detail={more?.votes.voting ? countWords(more.votes.voting, "open vote") : more?.votes.open ? `${more.votes.open} in talks` : undefined}
          />
          {show.recaps && (
            <ButtonCard
              href="/recaps"
              title="Weekly Recaps"
              subtitle={nav?.journalist.count ? undefined : "The League Journalist writes one after each week's games are final"}
              detail={nav?.journalist.week ? `Week ${nav.journalist.week}` : undefined}
            />
          )}
          {show.transactions && (
            <ButtonCard
              href="/transactions"
              title="Transactions"
              detail={
                more ? (
                  <Fit text={more.importedTrades ? `${countWords(allTrades, "trade")} · ${more.importedTrades} imported` : countWords(allTrades, "trade")} short={countWords(allTrades, "trade")} />
                ) : undefined
              }
            />
          )}
          <ButtonCard
            href="/managers"
            title="Managers"
            subtitle={more?.members.length ? <AvatarStrip members={more.members} /> : undefined}
            detail={more ? countWords(more.teams, "team") : undefined}
          />
          {showPower && (
            <ButtonCard
              href="/standings/power"
              title="Power Rankings"
              subtitle={
                more?.power
                  ? more.power.map((p, i) =>
                      // after the first team, each team is one unit: one that doesn't fit is replaced by the "…" as a
                      // whole, so the line never ends inside a manager's first name
                      i ? (
                        <span key={p.id} className="inline-block">
                          {" · "}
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
              detail={more && !more.power ? `After Week ${more.firstWeek}` : undefined}
            />
          )}
          {(show.draft || draft?.live) && (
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
          )}
          <ButtonCard href="/history" title="History" detail={more ? countWords(more.seasons, "season") : undefined} />
          {more?.commish && <ButtonCard href="/commissioner" title="Commissioner" detail={commishTodo || undefined} />}
          {more?.invite && <ButtonCard href="/commissioner/members" title="Members & Invites" />}
          {more?.invite?.imported && <ButtonCard href="/commissioner/import/accuracy#invites" title="Team Invite Links" />}
        </ButtonStack>
      </nav>
      {more?.invite && <InviteCard invite={more.invite} className="mt-2" />}
    </div>
  );
}

/** A card stack's placeholder while the page streams (the loading shape's cards). */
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
