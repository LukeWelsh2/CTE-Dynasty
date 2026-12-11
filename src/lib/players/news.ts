// Player news feed queries (league-aware: fantasy owners on player chips, "my players" highlighting) and Research ›
// News (/research: "Your Roster" then "Around the League").
import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { managerFirstName, TEAM_MANAGER_INCLUDE } from "@/lib/manager-label";
import type { NewsCardItem, NewsCardPlayer } from "@/components/players/news-card";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { BETTING_SQL, effectiveInjury, newsAgo, parsePositionFilter, rawPositionsFor, type PositionFilter } from "@/lib/players/logic";
import { isVideoUrl, parseNewsScope, storyHeadPlayer, type NewsScope } from "@/lib/players/research";

export const NEWS_PER_PAGE = 25;

export interface NewsFilters {
  scope: NewsScope;
  pos: PositionFilter;
  nfl: string | null;
  category: "NEWS" | "INJURY" | null;
  page: number;
}

type RawParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseNewsFilters(sp: RawParams, ctx: Pick<LeagueContext, "settings">): NewsFilters {
  const cat = (first(sp.category) ?? "").toUpperCase();
  const nfl = (first(sp.nfl) ?? "").toUpperCase();
  return {
    scope: parseNewsScope(first(sp.scope)),
    pos: parsePositionFilter(first(sp.pos), ctx.settings),
    nfl: /^[A-Z]{2,3}$/.test(nfl) ? nfl : null,
    category: cat === "NEWS" || cat === "INJURY" ? cat : null,
    page: z.coerce.number().int().min(1).max(1000).catch(1).parse(first(sp.page) ?? 1),
  };
}

/** Research › News with some filters changed (the page resets unless set) */
export function newsHref(f: NewsFilters, patch: Partial<NewsFilters>): string {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (n.scope !== "all") p.set("scope", n.scope);
  if (n.pos !== "ALL") p.set("pos", n.pos);
  if (n.nfl) p.set("nfl", n.nfl);
  if (n.category) p.set("category", n.category);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return `/research${s ? `?${s}` : ""}`;
}

export interface FeedEntry {
  item: NewsCardItem;
  players: NewsCardPlayer[];
  highlight: boolean;
}

/** Attach league owners + current injury tags to news items' linked players */
export async function decorateNews(
  ctx: LeagueContext,
  items: (NewsCardItem & { players: { player: { id: string; fullName: string; position: string; team: string | null; injuryStatus: string | null; injuryBodyPart: string | null; injuryNotes: string | null } }[] })[],
): Promise<FeedEntry[]> {
  const ids = [...new Set(items.flatMap((i) => i.players.map((p) => p.player.id)))];
  const [spots, latest] = await Promise.all([
    ids.length ? db.rosterSpot.findMany({ where: { leagueId: ctx.league.id, playerId: { in: ids } }, include: { team: { include: TEAM_MANAGER_INCLUDE } } }) : Promise.resolve([]),
    latestInjuryReports(ids),
  ]);
  const owner = new Map(spots.map((s) => [s.playerId, s]));
  const rosterable = new Set(rawPositionsFor("ALL", ctx.settings));
  return items.map(({ players, ...item }) => {
    const chips: NewsCardPlayer[] = players.filter(({ player: p }) => rosterable.has(p.position)).map(({ player: p }) => {
      const s = owner.get(p.id);
      return {
        id: p.id,
        fullName: p.fullName,
        position: p.position,
        team: p.team,
        injuryStatus: effectiveInjury(p, latest.get(p.id)).status,
        owner: s
          ? {
              teamId: s.teamId,
              name: s.team.name,
              manager: managerFirstName(s.team),
              abbrev: s.team.abbrev,
              logoUrl: s.team.logoUrl,
              primaryColor: s.team.primaryColor,
              secondaryColor: s.team.secondaryColor,
              isMine: s.teamId === ctx.myTeam?.id,
            }
          : null,
      };
    });
    // my players first on the chip row
    chips.sort((a, b) => Number(!!b.owner?.isMine) - Number(!!a.owner?.isMine));
    return { item, players: chips, highlight: chips.some((c) => c.owner?.isMine) };
  });
}

const PLAYER_SELECT = { id: true, fullName: true, position: true, team: true, injuryStatus: true, injuryBodyPart: true, injuryNotes: true } as const;
const ITEM_SELECT = {
  id: true,
  headline: true,
  summary: true,
  analysis: true,
  url: true,
  imageUrl: true,
  source: true,
  category: true,
  publishedAt: true,
  players: { select: { player: { select: PLAYER_SELECT } } },
} as const;

/**
 * The ids of sportsbook and betting stories (isBettingStory's rule, run in Postgres): every news list leaves them out
 * in the query, so its totals and paging stay right.
 */
export async function bettingStoryIds(): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "NewsItem" WHERE "url" ~* ${BETTING_SQL.url} OR "headline" ~* ${BETTING_SQL.headline}`;
  return rows.map((r) => r.id);
}

/** The filters' conditions on NewsItem (`mineIds`: my roster's player ids, `myTeams`: their NFL teams, `betting`: ids never shown). */
function newsWhere(ctx: LeagueContext, f: NewsFilters, mineIds: string[], myTeams: string[], betting: string[]): Prisma.NewsItemWhereInput[] {
  const and: Prisma.NewsItemWhereInput[] = [];
  if (betting.length) and.push({ id: { notIn: betting } });
  const leagueId = ctx.league.id;
  const rosterable = rawPositionsFor("ALL", ctx.settings);
  if (f.scope === "mine") and.push({ players: { some: { playerId: { in: mineIds } } } });
  else if (f.scope === "myteams") and.push({ OR: [{ team: { in: myTeams } }, { players: { some: { player: { team: { in: myTeams } } } } }] });
  else if (f.scope === "fa") and.push({ players: { some: { player: { position: { in: rosterable }, rosterSpots: { none: { leagueId } } } } } });
  else if (f.scope === "rostered") and.push({ players: { some: { player: { rosterSpots: { some: { leagueId } } } } } });
  // positions the league can roster (e.g. no defensive-player notes unless IDP is enabled); team/league stories always show
  const positions = f.pos !== "ALL" ? rawPositionsFor(f.pos, ctx.settings) : null;
  if (positions && f.nfl) {
    // both filters on the same tagged player (a QB of that team), or a story filed under the team that tags a player there
    and.push({
      OR: [
        { players: { some: { player: { position: { in: positions }, team: f.nfl } } } },
        { team: f.nfl, players: { some: { player: { position: { in: positions } } } } },
      ],
    });
  } else {
    if (positions) and.push({ players: { some: { player: { position: { in: positions } } } } });
    else and.push({ OR: [{ players: { none: {} } }, { players: { some: { player: { position: { in: rosterable } } } } }] });
    if (f.nfl) and.push({ OR: [{ team: f.nfl }, { players: { some: { player: { team: f.nfl } } } }] });
  }
  if (f.category) and.push({ category: f.category });
  return and;
}

async function myRoster(ctx: LeagueContext): Promise<{ mineIds: string[]; myTeams: string[] }> {
  const mine = ctx.myTeam ? await db.rosterSpot.findMany({ where: { teamId: ctx.myTeam.id }, select: { playerId: true, player: { select: { team: true } } } }) : [];
  return { mineIds: mine.map((m) => m.playerId), myTeams: [...new Set(mine.map((m) => m.player.team).filter((t): t is string => !!t))] };
}

export async function loadNewsFeed(ctx: LeagueContext, f: NewsFilters) {
  const [{ mineIds, myTeams }, betting] = await Promise.all([f.scope === "all" ? { mineIds: [], myTeams: [] } : myRoster(ctx), bettingStoryIds()]);
  const and = newsWhere(ctx, f, mineIds, myTeams, betting);
  const where: Prisma.NewsItemWhereInput = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([
    db.newsItem.count({ where }),
    db.newsItem.findMany({ where, orderBy: { publishedAt: "desc" }, skip: (f.page - 1) * NEWS_PER_PAGE, take: NEWS_PER_PAGE, select: ITEM_SELECT }),
  ]);
  return { entries: await decorateNews(ctx, rows), total, pages: Math.max(1, Math.ceil(total / NEWS_PER_PAGE)), myTeams };
}

// ───────────────────────────── Research › News ─────────────────────────────

/** Your Roster shows 10 at a time (up to ROSTER_NEWS_MAX on the page); the main list 20 a page (`page` adds 20). */
export const ROSTER_NEWS_STEP = 10;
export const ROSTER_NEWS_MAX = 50;
export const LEAGUE_NEWS_STEP = 20;

/** One story in Research › News (serializable: the feed is a client component). */
export interface ResearchStory {
  id: string;
  headline: string;
  body: string | null;
  analysis: string | null;
  url: string | null;
  category: string;
  publishedAt: string;
  /** "2h ago", written on the server (so the client's first render matches) */
  ago: string;
  /** an outlet's video page: "• Video" in the meta line */
  video: boolean;
  /** the story's NFL team (team and league stories) */
  team: string | null;
  /** the head's player (mine first, then one at the chosen position); null = a team or league story */
  playerId: string | null;
  /** every tagged player the league can roster ("In This Story") */
  players: { id: string; name: string }[];
  /** about a player on my roster */
  mine: boolean;
}

export interface ResearchNewsList {
  key: "roster" | "league";
  title: string;
  total: number;
  stories: ResearchStory[];
}

const STORY_SELECT = {
  id: true,
  headline: true,
  summary: true,
  body: true,
  analysis: true,
  url: true,
  category: true,
  team: true,
  publishedAt: true,
  players: { select: { player: { select: { id: true, fullName: true, position: true, team: true } } } },
} as const;

/**
 * Research › News: "Your Roster" (stories about a player on my roster now) and "Around the League" (every other story),
 * newest first, under the filters. `scope` = mine draws only Your Roster (20 a page), fa only the league list; the
 * main list takes 20 × `page`, Your Roster up to ROSTER_NEWS_MAX (the page shows 10 at a time).
 */
export async function loadResearchNews(ctx: LeagueContext, f: NewsFilters, now = Date.now()): Promise<{ lists: ResearchNewsList[]; mineIds: string[] }> {
  const [{ mineIds, myTeams }, betting] = await Promise.all([myRoster(ctx), bettingStoryIds()]);
  const base = newsWhere(ctx, f, mineIds, myTeams, betting);
  const aboutMine: Prisma.NewsItemWhereInput = { players: { some: { playerId: { in: mineIds } } } };
  const hasTeam = !!ctx.myTeam;
  const plan: { key: "roster" | "league"; title: string; where: Prisma.NewsItemWhereInput; take: number }[] = [];
  const mainTake = LEAGUE_NEWS_STEP * f.page;
  if (f.scope === "mine") plan.push({ key: "roster", title: "Your Roster", where: { AND: [...base, aboutMine] }, take: mainTake });
  else if (f.scope === "fa" || !hasTeam) plan.push({ key: "league", title: hasTeam ? "Around the League" : "Stories", where: { AND: base }, take: mainTake });
  else {
    plan.push({ key: "roster", title: "Your Roster", where: { AND: [...base, aboutMine] }, take: ROSTER_NEWS_MAX });
    plan.push({ key: "league", title: "Around the League", where: { AND: [...base, { NOT: aboutMine }] }, take: mainTake });
  }
  const loaded = await Promise.all(
    plan.map(async (p) => {
      const [total, rows] = await Promise.all([
        db.newsItem.count({ where: p.where }),
        db.newsItem.findMany({ where: p.where, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: p.take, select: STORY_SELECT }),
      ]);
      return { ...p, total, rows };
    }),
  );
  const mine = new Set(mineIds);
  const rosterable = new Set(rawPositionsFor("ALL", ctx.settings));
  const want = f.pos === "ALL" ? null : rawPositionsFor(f.pos, ctx.settings);
  const lists = loaded.map(
    (l): ResearchNewsList => ({
      key: l.key,
      title: l.title,
      total: l.total,
      stories: l.rows.map((r) => {
        const tagged = r.players.map((x) => x.player).filter((p) => rosterable.has(p.position));
        const head = storyHeadPlayer(tagged, mine, want, f.nfl);
        return {
          id: r.id,
          headline: r.headline,
          body: r.body ?? r.summary ?? null,
          analysis: r.analysis,
          url: r.url,
          category: r.category,
          publishedAt: r.publishedAt.toISOString(),
          ago: newsAgo(r.publishedAt, now, ctx.settings.general.timezone),
          video: isVideoUrl(r.url),
          team: r.team,
          playerId: head?.id ?? null,
          players: tagged.map((p) => ({ id: p.id, name: p.fullName })),
          mine: tagged.some((p) => mine.has(p.id)),
        };
      }),
    }),
  );
  return { lists, mineIds };
}

/** When a sync job last finished successfully (Research's "Updated" lines); null when it never ran here. */
export async function lastJobFinished(name: string): Promise<Date | null> {
  const run = await db.jobRun.findFirst({ where: { name, status: "OK", finishedAt: { not: null } }, orderBy: { finishedAt: "desc" }, select: { finishedAt: true } });
  return run?.finishedAt ?? null;
}

/** When the feed last synced: the last successful sync-news run (it advances even when nothing new was stored). */
export async function lastNewsSync(): Promise<Date | null> {
  const at = await lastJobFinished("sync-news");
  if (at) return at;
  const newest = await db.newsItem.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return newest?.createdAt ?? null;
}

/** All news linked to one player (profile News tab / overview). Team defenses also get their NFL team's news. */
export async function playerNews(ctx: LeagueContext, playerId: string, take: number, skip = 0, opts: { teamNews?: string | null } = {}) {
  const linked: Prisma.NewsItemWhereInput = { players: { some: { playerId } } };
  const betting = await bettingStoryIds();
  const about: Prisma.NewsItemWhereInput = opts.teamNews ? { OR: [linked, { team: opts.teamNews }] } : linked;
  const where: Prisma.NewsItemWhereInput = betting.length ? { AND: [about, { id: { notIn: betting } }] } : about;
  const [total, rows] = await Promise.all([
    db.newsItem.count({ where }),
    db.newsItem.findMany({ where, orderBy: { publishedAt: "desc" }, take, skip, select: ITEM_SELECT }),
  ]);
  return { total, entries: await decorateNews(ctx, rows) };
}
