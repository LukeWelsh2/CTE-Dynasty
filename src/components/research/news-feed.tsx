"use client";
// Research › News: "Your Roster" then "Around the League" (src/app/(league)/research/page.tsx loads them).
//
// Back-to-back stories about one player share one head (the player's row: photo, name "· 3 stories", badge · team ·
// injury · owner word, his game once; tap = his player card) over each story's button (headline in up to 3 lines,
// "2h ago · Injury · Video"; tap = the player's card on its News tab, or for a team or league story the story sheet:
// the team's full name or "NFL", the time in league tz and NewsArticle). Another feed's copy of a story (within 15
// minutes, a very similar headline) folds under it as "+1 More Source" (groupStories, @/lib/players/news-text: I-091).
// Team and league stories have a static head (logo and game).
//
// Live: the "news.new" event (a sync-news run stored stories; src/lib/players/news-live.ts) shows "↑ n New Stories" in
// a sticky holder under the strip; nothing on screen moves until the pill is tapped, which reloads the lists
// (router.refresh), scrolls the first list under the strip and flashes the stories that arrived.
// Unread dots: stories newer than the newest one this browser saw on its last visit (localStorage), until opened.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlayerCardButton, PlayerCardModal } from "@/components/players/player-card";
import { NewsArticle } from "@/components/players/news-article";
import { OwnerWordText } from "@/components/players/owner-word";
import { PlayerGameLine } from "@/components/players/player-row";
import { Modal } from "@/components/ui/client";
import { EmptyState, NflLogo, buttonClass } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import type { ResearchStory } from "@/lib/players/news";
import type { PlayerRowData } from "@/lib/players/logic";
import { groupStories, stripOutletCredit, type StoryGroup, type StoryGroupItem } from "@/lib/players/news-text";
import { useLiveEvents, type LiveEvent } from "@/lib/realtime/client";
import type { NewsNewEvent } from "@/lib/realtime/events";
import { cn, dashRecords } from "@/lib/utils";
import { ListCount, NoMatchRow, ResearchBar, ShowMoreLink } from "./bits";
import { settleResearchScroll } from "./research-tabs";

export interface NewsFeedList {
  key: "roster" | "league";
  title: string;
  total: number;
  stories: ResearchStory[];
  /** Your Roster shows `step` at a time in the page (0: all loaded stories show) */
  step: number;
  /** the main list's next page ("Show 20 More") */
  moreHref: string | null;
  moreCount: number;
  empty: { title: string; sub: string };
}

export interface NewsTeamHead {
  name: string;
  game: PlayerRowData["game"] | null;
}

const SEEN_KEY = "cte:research:news-seen";

function readSeen(): number | null {
  try {
    const v = window.localStorage.getItem(SEEN_KEY);
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeSeen(at: number) {
  try {
    const prev = readSeen();
    if (prev == null || at > prev) window.localStorage.setItem(SEEN_KEY, String(at));
  } catch {
    // private mode / blocked storage: no unread dots
  }
}

function when(at: string, tz: string): string {
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz }).format(new Date(at));
  } catch {
    return new Intl.DateTimeFormat("en-US", opts).format(new Date(at));
  }
}

export function NewsFeed({
  leagueId,
  tz,
  lists,
  rows,
  teams,
  clearHref,
  newestId,
}: {
  leagueId: string;
  tz: string;
  lists: NewsFeedList[];
  rows: Record<string, PlayerRowData>;
  teams: Record<string, NewsTeamHead>;
  clearHref: string;
  newestId: string | null;
}) {
  const router = useRouter();
  const [since, setSince] = useState<number | null>(null);
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState(0);
  const [flash, setFlash] = useState<Set<string>>(() => new Set());
  const [announce, setAnnounce] = useState("");
  const [story, setStory] = useState<ResearchStory | null>(null);
  const [cardFor, setCardFor] = useState<{ playerId: string; storyId: string } | null>(null);
  const before = useRef<Set<string> | null>(null);
  const onScreen = useMemo(() => new Set(lists.flatMap((l) => l.stories.map((s) => s.id))), [lists]);
  const newestAt = useMemo(() => Math.max(0, ...lists.flatMap((l) => l.stories.map((s) => Date.parse(s.publishedAt) || 0))), [lists]);

  // unread baseline: the newest story this browser saw last time; then remember this visit's newest
  useEffect(() => {
    setSince(readSeen());
    if (newestAt > 0) writeSeen(newestAt);
  }, [newestAt]);

  // after "↑ n New Stories": flash the stories that arrived with the refresh
  useEffect(() => {
    const prev = before.current;
    if (!prev) return;
    const fresh = [...onScreen].filter((id) => !prev.has(id));
    before.current = null;
    setFlash(new Set(fresh));
    setAnnounce(fresh.length === 1 ? "1 new story added at the top" : `${fresh.length} new stories added at the top`);
    const t = setTimeout(() => setFlash(new Set()), 1600);
    return () => clearTimeout(t);
  }, [onScreen]);

  useLiveEvents([`league:${leagueId}`], (e: LiveEvent) => {
    if (e.type !== "news.new") return;
    const d = e.data as NewsNewEvent;
    if (!d || !(d.count > 0) || (d.newestId && onScreen.has(d.newestId) && d.newestId === newestId)) return;
    setPending((n) => n + d.count);
    setAnnounce(d.count === 1 ? "1 new story" : `${d.count} new stories`);
  });

  function showNew() {
    before.current = new Set(onScreen);
    setPending(0);
    router.refresh();
    settleResearchScroll();
  }

  const unread = (s: ResearchStory) => {
    if (flash.has(s.id)) return !opened.has(s.id);
    return since != null && Date.parse(s.publishedAt) > since && !opened.has(s.id);
  };
  // A player's story opens his card on its News tab; a team or league story (no player) opens the story sheet.
  function openStory(s: ResearchStory) {
    setOpened((o) => new Set(o).add(s.id));
    if (s.playerId && rows[s.playerId]) setCardFor({ playerId: s.playerId, storyId: s.id });
    else setStory(s);
  }

  const allEmpty = lists.every((l) => l.stories.length === 0);

  return (
    <>
      {/* under the top bar and the strip (--subnav-h) on phones */}
      <div className="sticky top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px)+var(--subnav-h,2.5rem)+0.375rem)] z-[12] flex h-0 justify-center md:top-1.5">
        {pending > 0 && (
          <button
            type="button"
            data-new-stories=""
            onClick={showNew}
            className={buttonClass("primary", "sm", "relative mt-1.5 animate-[cte-pop-in_160ms_ease-out] gap-1 shadow-pop after:absolute after:inset-x-0 after:-inset-y-1.5 motion-reduce:animate-none")}
          >
            <Icon name="arrowDown" size={16} className="rotate-180" />
            {pending === 1 ? "1 New Story" : `${pending} New Stories`}
          </button>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      {allEmpty ? (
        <EmptyState title="No Stories Match" icon={<Icon name="newsDoc" size={32} />}>
          <p>Try another team, position or player group.</p>
          <Link href={clearHref} scroll={false} className={buttonClass("tinted", "sm", "mt-3")}>
            Show All
          </Link>
        </EmptyState>
      ) : (
        lists.map((l, i) => <NewsSection key={l.key} list={l} first={i === 0} rows={rows} teams={teams} clearHref={clearHref} unread={unread} flash={flash} onStory={openStory} />)
      )}
      {story && (
        <Modal
          open
          onClose={() => setStory(null)}
          title={story.team ? (teams[story.team]?.name ?? story.team) : "NFL"}
          subtitle={when(story.publishedAt, tz)}
        >
          <NewsArticle headline={story.headline} body={story.body} analysis={story.analysis} publishedAt={story.publishedAt} tz={tz} url={story.url} players={story.players} />
        </Modal>
      )}
      {cardFor && <PlayerCardModal playerId={cardFor.playerId} tab="news" story={cardFor.storyId} onClose={() => setCardFor(null)} />}
    </>
  );
}

function NewsSection({
  list,
  first,
  rows,
  teams,
  clearHref,
  unread,
  flash,
  onStory,
}: {
  list: NewsFeedList;
  first: boolean;
  rows: Record<string, PlayerRowData>;
  teams: Record<string, NewsTeamHead>;
  clearHref: string;
  unread: (s: ResearchStory) => boolean;
  flash: Set<string>;
  onStory: (s: ResearchStory) => void;
}) {
  const [shown, setShown] = useState(list.step > 0 ? list.step : list.stories.length);
  const count = Math.min(shown, list.stories.length);
  const hiddenLoaded = list.stories.length - count;
  // back-to-back stories about one player share his head; another feed's copy folds into its story (I-091)
  const groups = useMemo(() => groupStories(list.stories.slice(0, count)), [list.stories, count]);
  return (
    <section id={`news-${list.key}`} data-news-list={list.key} className={cn(!first && "mt-6")}>
      <ResearchBar title={list.title} value={list.total > 0 ? <ListCount shown={count} total={list.total} label="Stories" /> : null} />
      {count === 0 ? (
        <NoMatchRow title={list.empty.title} sub={list.empty.sub} clearHref={clearHref} icon={<Icon name="newsDoc" size={20} />} />
      ) : (
        <div>
          {groups.map((g) => (
            <NewsGroup
              key={`${g.key}-${g.items[0]!.story.id}`}
              group={g}
              row={g.playerId ? (rows[g.playerId] ?? null) : null}
              team={g.team ? (teams[g.team] ?? null) : null}
              unread={unread}
              flash={flash}
              onStory={onStory}
            />
          ))}
        </div>
      )}
      {hiddenLoaded > 0 ? (
        <button
          type="button"
          data-show-more=""
          onClick={() => setShown((n) => n + list.step)}
          className="flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-callout text-accent transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
        >
          Show {Math.min(list.step, hiddenLoaded)} More
          <Icon name="chevronDown" size={12} />
        </button>
      ) : list.moreHref ? (
        <ShowMoreLink href={list.moreHref} count={list.moreCount} />
      ) : null}
    </section>
  );
}

/** "2h ago · Injury · Video" */
function storyMeta(s: ResearchStory): string {
  return [s.ago, s.category === "INJURY" ? "Injury" : null, s.video ? "Video" : null].filter(Boolean).join(" · ");
}

/**
 * One head (the player's row, or a team / the league) over its stories: each headline its own button (the player's
 * card on its News tab, or the story sheet), with "+1 More Source" holding another feed's copy. The head carries the
 * game line once and, for several stories, "· 3 stories". No Profile pill and no news mark here (I-165): the head is
 * the tap target and every row is news.
 */
function NewsGroup({
  group,
  row,
  team,
  unread,
  flash,
  onStory,
}: {
  group: StoryGroup<ResearchStory>;
  row: PlayerRowData | null;
  team: NewsTeamHead | null;
  unread: (s: ResearchStory) => boolean;
  flash: Set<string>;
  onStory: (s: ResearchStory) => void;
}) {
  const stories = group.items.map((it) => it.story);
  const anyUnread = group.items.some((it) => unread(it.story) || it.more.some(unread));
  const dot = anyUnread ? <span aria-hidden data-unread="" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-panel" /> : null;
  const several = stories.length > 1 ? <span className="shrink-0 text-footnote text-muted">· {stories.length} stories</span> : null;
  const def = row?.position === "DEF";
  const first = stories[0]!;
  const headInner = row ? (
    <>
      <span className="relative mt-px shrink-0">
        <HeadshotBadge variant="cutout" player={{ id: row.id, fullName: row.name, position: row.position, espnId: row.espnId }} nflTeam={row.nflTeam} size={48} />
        {dot}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="flex h-[18px] min-w-0 items-center gap-1">
          <span className="truncate text-headline text-ink" title={row.name}>
            {row.short}
          </span>
          {several}
        </span>
        <span className="flex h-[15px] min-w-0 items-center gap-1 text-footnote text-muted">
          <PosPill pos={row.position} />
          {!def && <span className="shrink-0">{row.nflTeam ?? "FA"}</span>}
          {def && row.nflTeam && <span className="shrink-0">{row.nflTeam}</span>}
          <InjuryLetter status={row.injury} />
          <OwnerWordText word={row.owner} className="min-w-0" />
        </span>
        <span className="mt-0.5 flex h-4 min-w-0 items-center text-footnote">
          <PlayerGameLine game={row.game} oprkTone={row.oprk?.tone ?? null} compact="narrow" />
        </span>
      </span>
    </>
  ) : (
    <>
      <span className="relative grid h-[46px] w-14 shrink-0 place-items-center">
        {first.team ? (
          <NflLogo abbr={first.team} size={36} />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-muted">
            <Icon name="newsDoc" size={20} />
          </span>
        )}
        {dot}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-headline text-ink">{first.team ? (team?.name ?? first.team) : "NFL"}</span>
          {several}
        </span>
        <span className="block truncate text-footnote text-muted">{first.team ?? "League news"}</span>
        {team?.game && (
          <span className="mt-0.5 flex h-4 min-w-0 items-center text-footnote">
            <PlayerGameLine game={team.game} />
          </span>
        )}
      </span>
    </>
  );
  return (
    <div data-story-group={group.key} className="relative pb-2 pt-3 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-line">
      {row ? (
        <PlayerCardButton
          playerId={row.id}
          playerName={row.name}
          className="-mx-4 flex w-[calc(100%+2rem)] items-start gap-2 rounded-none px-4 text-left transition-colors duration-press focus-visible:ring-inset active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
        >
          {headInner}
        </PlayerCardButton>
      ) : (
        <div className="flex items-start gap-2">{headInner}</div>
      )}
      <div className="mt-1">
        {group.items.map((it) => (
          <StoryEntry key={it.story.id} item={it} unread={unread} flash={flash} onStory={onStory} />
        ))}
      </div>
    </div>
  );
}

function StoryEntry({ item, unread, flash, onStory }: { item: StoryGroupItem<ResearchStory>; unread: (s: ResearchStory) => boolean; flash: Set<string>; onStory: (s: ResearchStory) => void }) {
  const s = item.story;
  // scores read with an en dash, as in the game line above it ("10–9")
  const headline = dashRecords(stripOutletCredit(s.headline) || s.headline);
  const isUnread = unread(s);
  const n = item.more.length;
  return (
    <article data-story={s.id} className={cn("relative", flash.has(s.id) && "animate-flash")}>
      <button
        type="button"
        data-story-open={s.id}
        onClick={() => onStory(s)}
        className="group/ns -mx-4 block min-h-11 w-[calc(100%+2rem)] px-4 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <span className="line-clamp-3 text-headline-lg text-ink [text-wrap:pretty] group-active/ns:text-muted">{headline}</span>
        <span className="mt-1 flex items-center gap-1.5 text-footnote text-muted">
          {isUnread && (
            <>
              <span aria-hidden title="New" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span className="sr-only">New story,</span>
            </>
          )}
          {storyMeta(s)}
        </span>
      </button>
      {n > 0 && (
        <details className="group/ms -mt-1 mb-1">
          <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 text-footnote text-accent [&::-webkit-details-marker]:hidden">
            +{n} More {n === 1 ? "Source" : "Sources"}
            <Icon name="chevronDown" size={10} className="transition-transform duration-200 group-open/ms:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="mb-1 rounded-xl bg-sunken px-3">
            {item.more.map((m, i) => (
              <button
                key={m.id}
                type="button"
                data-story-open={m.id}
                onClick={() => onStory(m)}
                className={cn("block min-h-11 w-full py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent", i > 0 && "border-t border-line")}
              >
                <span className="line-clamp-3 text-callout text-ink">{dashRecords(stripOutletCredit(m.headline) || m.headline)}</span>
                <span className="mt-0.5 block text-footnote text-muted">{storyMeta(m)}</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}
