// After a sync-news run: tell every league's open pages that stories arrived (the "news.new" live event).
// Research › News shows "↑ n New Stories" and loads them on a tap (src/components/research/news-feed.tsx).
//
// The event bus is in-process (src/lib/realtime/bus.ts): only browsers connected to the server process that ran the job
// receive it. The dev server's schedule and Commissioner › Emails & Jobs run the job in that process; a CLI run
// (`npm run job -- sync-news`) stores the stories but no open page hears about it.
import type { NewsNewEvent } from "@/lib/realtime/events";

export interface NewsNewMessage {
  topic: string;
  type: "news.new";
  data: NewsNewEvent;
}

/** The events one run publishes: one "news.new" per league, none when the run stored nothing. Pure (tests). */
export function newsNewMessages(stored: number, newestId: string | null, leagueIds: readonly string[]): NewsNewMessage[] {
  const count = Math.max(0, Math.floor(Number(stored) || 0));
  if (count === 0) return [];
  return [...new Set(leagueIds)].map((id) => ({ topic: `league:${id}`, type: "news.new", data: { count, newestId } }));
}

export interface NewsArrivalDeps {
  publish: (topic: string, type: string, data: NewsNewEvent) => void;
  /** the newest stored story's id */
  newestId: () => Promise<string | null>;
  leagueIds: () => Promise<string[]>;
}

async function defaultDeps(): Promise<NewsArrivalDeps> {
  const [{ publish }, { db }] = await Promise.all([import("@/lib/realtime/bus"), import("@/lib/db")]);
  return {
    publish,
    newestId: async () => (await db.newsItem.findFirst({ orderBy: [{ createdAt: "desc" }, { publishedAt: "desc" }], select: { id: true } }))?.id ?? null,
    leagueIds: async () => (await db.league.findMany({ select: { id: true } })).map((l) => l.id),
  };
}

/**
 * Publish "news.new" { count, newestId } on league:<id> for every league when the run stored stories (`result.news`
 * > 0); nothing otherwise. `deps` replaces the bus and the database (tests). Returns the number of events published.
 */
export async function publishNewsArrivals(result: { news: number }, deps?: Partial<NewsArrivalDeps>): Promise<number> {
  if (!(Number(result?.news) > 0)) return 0;
  const d: NewsArrivalDeps = deps?.publish && deps.newestId && deps.leagueIds ? (deps as NewsArrivalDeps) : { ...(await defaultDeps()), ...deps };
  const [newestId, leagueIds] = await Promise.all([d.newestId(), d.leagueIds()]);
  const messages = newsNewMessages(result.news, newestId, leagueIds);
  for (const m of messages) d.publish(m.topic, m.type, m.data);
  return messages.length;
}
