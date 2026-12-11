"use client";
// Player card (S4-F) News tab: story cards (About him, then Mentions); a tap opens the story inside the card with
// "‹ News" (the article body is S4-A's NewsArticle: no outlet names, one neutral link out). Betting stories are left
// out by the loader. The injury report history sits at the end.
import { Collapsible, GreyBox, SectionHeader } from "@/components/ui/core";
import { Back } from "@/components/ui/icons";
import { NewsArticle } from "@/components/players/news-article";
import { chipClass } from "@/components/ui/core";
import { InjuryHistoryList } from "./overview";
import type { CardHead, CardNews, NewsLite } from "./types";

function StoryCard({ n, onOpen }: { n: NewsLite; onOpen: () => void }) {
  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <button type="button" onClick={onOpen} className="block w-full text-left active:opacity-70">
        <p className="text-headline-lg text-ink [text-wrap:pretty]">{n.headline}</p>
        {(n.analysis || n.summary) && (
          <GreyBox className="mt-2" title={n.analysis ? "Analysis" : undefined}>
            <p className="line-clamp-3">{n.analysis ?? n.summary}</p>
          </GreyBox>
        )}
        <p className="mt-1.5 text-footnote text-muted">
          {n.ago} · <span className="font-semibold text-brand-600 dark:text-brand-400">Read</span>
        </p>
      </button>
    </li>
  );
}

export function NewsTab({
  head,
  data,
  story,
  onStory,
  onPlayer,
}: {
  head: CardHead;
  data: CardNews;
  story: string | null;
  onStory: (id: string | null) => void;
  /** open another player's card on top of this one (‹ Back returns) */
  onPlayer: (id: string, name: string) => void;
}) {
  const all = [...data.about, ...data.mentions];
  const open = story ? all.find((n) => n.id === story) : undefined;
  if (open) {
    const others = open.players.filter((p) => p.id !== head.player.id);
    return (
      <div className="px-4 pb-8 pt-2">
        <button type="button" onClick={() => onStory(null)} className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-button text-brand-600 active:opacity-50 dark:text-brand-400">
          <Back size={19} />
          News
        </button>
        <NewsArticle headline={open.headline} body={open.body ?? open.summary} analysis={open.analysis} publishedAt={open.publishedAt} tz={head.tz} url={open.url} className="mt-1" />
        {others.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 font-label text-label uppercase text-muted">Also in This Story</p>
            <div className="flex flex-wrap gap-2" data-also="">
              {others.map((p) => (
                <button key={p.id} type="button" onClick={() => onPlayer(p.id, p.name)} className={chipClass(false, "md")}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
  const subject = head.player.isDef ? head.player.fullName : head.player.lastName;
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      <section aria-label={`About ${subject}`}>
        <SectionHeader title={`About ${subject}`} action={<span className="text-footnote text-muted">{data.about.length} stor{data.about.length === 1 ? "y" : "ies"}</span>} />
        {data.about.length ? (
          <ul>
            {data.about.map((n) => (
              <StoryCard key={n.id} n={n} onOpen={() => onStory(n.id)} />
            ))}
          </ul>
        ) : (
          <p className="text-subhead text-muted">No stories about him yet.</p>
        )}
      </section>
      {data.mentions.length > 0 && (
        <section aria-label="Mentions">
          <SectionHeader title="Mentions" action={<span className="text-footnote text-muted">{data.mentions.length}</span>} />
          <ul>
            {data.mentions.map((n) => (
              <StoryCard key={n.id} n={n} onOpen={() => onStory(n.id)} />
            ))}
          </ul>
        </section>
      )}
      {!head.player.isDef && (
        <section aria-label="Injury history">
          <SectionHeader title="Injury History" />
          {data.injuryHistory.length ? (
            <Collapsible summary="Injury Reports" meta={`${data.injuryHistory.length}`} defaultOpen={data.injuryHistory.length <= 4}>
              <InjuryHistoryList rows={data.injuryHistory} tz={head.tz} />
            </Collapsible>
          ) : (
            <p className="text-subhead text-muted">No injury reports on file.</p>
          )}
        </section>
      )}
    </div>
  );
}
