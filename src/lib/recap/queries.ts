// Read models for the recap pages: the archive (every completed week, generated or not) and a single
// week's recap (generated on demand when the week is complete but has no recap yet).
import type { WeeklyRecap } from "@prisma/client";
import { db } from "@/lib/db";
import { playoffGameContexts } from "@/lib/playoffs/bracket";
import { completedWeeks, fmtNum } from "./compute";
import { buildWeeklyRecap, recapGameOf, RecapError } from "./generate";
import { isRecapContent, recapTeamManager, withLiveLogos, type RecapAward, type RecapContent, type RecapTeam } from "./types";
import { managerFirstName, TEAM_MANAGER_SELECT } from "@/lib/manager-label";

export interface ArchiveCard {
  week: number;
  status: "READY" | "PENDING";
  recapId: string | null;
  headline: string | null;
  intro: string | null;
  weekLabel: string;
  generatedAt: string | null;
  sentAt: string | null;
  awards: RecapAward[];
  /** high scorer of the week (from matchups, works for pending weeks too) */
  high: { teamId: string; score: number } | null;
  /** low scorer of the week (from matchups, works for pending weeks too) */
  low: { teamId: string; score: number } | null;
  /** the league's average team score of the week (from matchups) */
  average: number | null;
  /**
   * final scores of the week (winner first), from the matchup rows. A week of a multi-week playoff game shows the
   * game's combined score through that week: `leading` = the game wasn't over yet (winner = the team ahead), `weeks`
   * = the game's length once it ended that week.
   */
  results: { id: string; winnerId: string; loserId: string; winnerScore: number; loserScore: number; tie: boolean; leading?: { leg: number; legs: number }; weeks?: number }[];
  matchupOfWeek: { reasonLabel: string; homeId: string; awayId: string; homeScore: number; awayScore: number; winnerTeamId: string | null } | null;
  teams: Record<string, RecapTeam>;
}

export interface RecapArchive {
  season: number;
  seasons: number[];
  cards: ArchiveCard[];
  /** a week that has started but isn't final yet */
  inProgressWeek: number | null;
  decimals: number;
}

/** Every completed week of a season (newest first), with its stored recap summary when one exists. */
export async function loadRecapArchive(leagueId: string, season: number, currentSeason = season): Promise<RecapArchive> {
  const [recaps, matchups, recapSeasons, matchupSeasons, teams] = await Promise.all([
    db.weeklyRecap.findMany({ where: { leagueId, season }, orderBy: { week: "desc" } }),
    db.matchup.findMany({ where: { leagueId, season } }),
    db.weeklyRecap.findMany({ where: { leagueId }, distinct: ["season"], select: { season: true } }),
    db.matchup.findMany({ where: { leagueId, status: "FINAL" }, distinct: ["season"], select: { season: true } }),
    db.team.findMany({ where: { leagueId }, select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true, ...TEAM_MANAGER_SELECT } }),
  ]);
  // today's teams, for weeks without a stored recap (and teams a recap doesn't list): today's manager
  const liveTeams: Record<string, RecapTeam> = Object.fromEntries(
    teams.map((t) => [
      t.id,
      {
        id: t.id,
        name: t.name,
        abbrev: t.abbrev,
        logoUrl: t.logoUrl,
        primaryColor: t.primaryColor,
        secondaryColor: t.secondaryColor,
        owner: t.owner?.name ?? null,
        manager: managerFirstName(t),
        record: null,
        rank: null,
      },
    ]),
  );
  const liveLogos = new Map(teams.map((t) => [t.id, t.logoUrl]));
  const done = completedWeeks(matchups);
  const games = playoffGameContexts(matchups.filter((m) => m.isPlayoff));
  const byWeek = new Map<number, WeeklyRecap>(recaps.map((r) => [r.week, r]));
  const weeks = [...new Set([...done, ...recaps.map((r) => r.week)])].sort((a, b) => b - a);
  let decimals = 2;
  const cards: ArchiveCard[] = weeks.map((week) => {
    const r = byWeek.get(week);
    const content = r && isRecapContent(r.content) ? (r.content as unknown as RecapContent) : null;
    if (content) decimals = content.decimals;
    const wm = matchups.filter((m) => m.week === week && m.homeTeamId && m.awayTeamId);
    const sides = wm.flatMap((m) => [
      { teamId: m.homeTeamId!, score: m.homeScore },
      { teamId: m.awayTeamId!, score: m.awayScore },
    ]);
    const high = sides.length ? sides.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const low = sides.length ? sides.reduce((a, b) => (b.score < a.score ? b : a)) : null;
    const average = sides.length ? sides.reduce((a, b) => a + b.score, 0) / sides.length : null;
    const results = wm
      .map((m) => {
        const g = recapGameOf(games.get(m.id));
        if (g) {
          // the game's combined score through this week; no winner before its last week
          const homeAhead = g.decided && g.winnerTeamId ? g.winnerTeamId === m.homeTeamId : g.homeTotal >= g.awayTotal;
          return {
            id: m.id,
            winnerId: homeAhead ? m.homeTeamId! : m.awayTeamId!,
            loserId: homeAhead ? m.awayTeamId! : m.homeTeamId!,
            winnerScore: homeAhead ? g.homeTotal : g.awayTotal,
            loserScore: homeAhead ? g.awayTotal : g.homeTotal,
            tie: !g.decided && g.homeTotal === g.awayTotal,
            ...(g.decided ? { weeks: g.legs } : { leading: { leg: g.leg, legs: g.legs } }),
          };
        }
        const homeWon = m.winnerTeamId ? m.winnerTeamId === m.homeTeamId : m.homeScore >= m.awayScore;
        return {
          id: m.id,
          winnerId: homeWon ? m.homeTeamId! : m.awayTeamId!,
          loserId: homeWon ? m.awayTeamId! : m.homeTeamId!,
          winnerScore: homeWon ? m.homeScore : m.awayScore,
          loserScore: homeWon ? m.awayScore : m.homeScore,
          tie: !m.winnerTeamId && m.homeScore === m.awayScore,
        };
      })
      .sort((a, b) => b.winnerScore - a.winnerScore);
    const motwM = content?.matchupOfWeek ? content.matchups.find((m) => m.id === content.matchupOfWeek!.matchupId) : null;
    return {
      week,
      status: content ? "READY" : "PENDING",
      recapId: r?.id ?? null,
      headline: content?.headline ?? r?.title ?? null,
      intro: content?.intro ?? null,
      weekLabel: content?.weekLabel ?? `Week ${week}`,
      generatedAt: content?.generatedAt ?? r?.createdAt.toISOString() ?? null,
      sentAt: r?.sentAt?.toISOString() ?? null,
      awards: content?.awards ?? [],
      high,
      low,
      average,
      results,
      matchupOfWeek:
        content?.matchupOfWeek && motwM
          ? { reasonLabel: content.matchupOfWeek.reasonLabel, homeId: motwM.home.teamId, awayId: motwM.away.teamId, homeScore: motwM.home.score, awayScore: motwM.away.score, winnerTeamId: motwM.winnerTeamId }
          : null,
      // the recap's snapshot of each team, with today's logo (a replaced image is deleted)
      teams: content ? withLiveLogos({ ...liveTeams, ...content.teams }, liveLogos) : liveTeams,
    };
  });
  const weeksWithGames = [...new Set(matchups.map((m) => m.week))].sort((a, b) => a - b);
  const inProgressWeek = weeksWithGames.find((w) => !done.includes(w) && matchups.some((m) => m.week === w && m.status !== "UPCOMING")) ?? null;
  const seasons = [...new Set([currentSeason, ...recapSeasons.map((s) => s.season), ...matchupSeasons.map((s) => s.season)])].sort((a, b) => b - a);
  return { season, seasons, cards, inProgressWeek, decimals };
}

export type RecapView =
  | { state: "READY"; recap: { id: string; sentAt: Date | null; createdAt: Date }; content: RecapContent; generatedNow: boolean; weeks: number[] }
  | { state: "NOT_FINAL"; started: boolean; weeks: number[] }
  | { state: "NO_MATCHUPS"; weeks: number[] }
  | { state: "ERROR"; message: string; weeks: number[] };

/** One week's recap for the web page. Builds it on demand when the week is complete and no recap exists. */
export async function loadRecapView(leagueId: string, season: number, week: number): Promise<RecapView> {
  const [recap, matchups, logos] = await Promise.all([
    db.weeklyRecap.findUnique({ where: { leagueId_season_week: { leagueId, season, week } } }),
    db.matchup.findMany({ where: { leagueId, season }, select: { week: true, status: true } }),
    db.team.findMany({ where: { leagueId }, select: { id: true, logoUrl: true } }),
  ]);
  const weeks = completedWeeks(matchups).sort((a, b) => a - b);
  if (recap && isRecapContent(recap.content)) {
    const stored = recap.content as unknown as RecapContent;
    // today's team logos: the images a stored recap names may have been replaced (and deleted) since
    const content: RecapContent = { ...stored, teams: withLiveLogos(stored.teams, new Map(logos.map((t) => [t.id, t.logoUrl]))) };
    return { state: "READY", recap: { id: recap.id, sentAt: recap.sentAt, createdAt: recap.createdAt }, content, generatedNow: false, weeks };
  }
  const wm = matchups.filter((m) => m.week === week);
  if (!wm.length) return { state: "NO_MATCHUPS", weeks };
  if (wm.some((m) => m.status !== "FINAL")) return { state: "NOT_FINAL", started: wm.some((m) => m.status !== "UPCOMING"), weeks };
  try {
    const built = await buildWeeklyRecap(leagueId, season, week);
    const row = await db.weeklyRecap.findUniqueOrThrow({ where: { id: built.id }, select: { id: true, sentAt: true, createdAt: true } });
    return { state: "READY", recap: row, content: built.content, generatedNow: true, weeks };
  } catch (e) {
    if (e instanceof RecapError) return { state: "ERROR", message: e.message, weeks };
    throw e;
  }
}

/** Latest recap summary (for other modules, e.g. the league home page). */
export async function latestRecapSummary(leagueId: string, season: number): Promise<{ week: number; headline: string; sentAt: Date | null; url: string } | null> {
  const r = await db.weeklyRecap.findFirst({ where: { leagueId, season }, orderBy: { week: "desc" }, select: { week: true, title: true, sentAt: true } });
  return r ? { week: r.week, headline: r.title, sentAt: r.sentAt, url: `/recaps/${r.week}` } : null;
}

// ───────── The latest recap as a news block (the League hub's "Latest Recap", the League Journalist's top) ─────────
//
// FROZEN CONTRACT (S3-E → S3-A):
//   loadRecapTeaser(leagueId: string, season: number): Promise<RecapTeaserData | null>
//     the newest completed week of `season` (written or not; opening a pending week writes it), null before Week 1 is final
//   recapTeaserData(card: ArchiveCard, opts: { season: number; currentSeason: number; decimals: number }): RecapTeaserData
//     the same shape from a card of loadRecapArchive (pure)
//   RecapTeaserData = {
//     week: 11, season: 2026, status: "READY" | "PENDING",
//     headline: "0.98 points: Team A edges Team B…",      // "Week 11 is final" while no recap is written
//     intro: "Lineups are locked in the history books…",  // the story (the block clamps it to four lines)
//     high: { teamId, name: "Team A", abbrev: "TA", score: 175.06 } | null,
//     average: 133.04 | null, low: { teamId, name, abbrev, score } | null,
//     decimals: 2, href: "/recaps/11" (or "/recaps/11?season=2025" for an older season)
//   }
// Render it with <RecapTeaser teaser={…} /> from "@/app/(league)/recaps/_components/teaser" (server-safe).

export interface RecapTeaserData {
  week: number;
  season: number;
  status: "READY" | "PENDING";
  headline: string;
  intro: string;
  high: { teamId: string; name: string; abbrev: string; score: number; manager: string | null } | null;
  low: { teamId: string; name: string; abbrev: string; score: number; manager: string | null } | null;
  /** the team the generated intro names (a week whose recap isn't written yet): set it as a TeamName (<TeamMentions>) */
  introTeam: { id: string; name: string; manager: string | null } | null;
  average: number | null;
  decimals: number;
  href: string;
}

/** The recap page of a week ("/recaps/11", "/recaps/11?season=2025" for another season). */
export function recapHref(week: number, season: number, currentSeason: number): string {
  return season === currentSeason ? `/recaps/${week}` : `/recaps/${week}?season=${season}`;
}

export function recapTeaserData(card: ArchiveCard, opts: { season: number; currentSeason: number; decimals: number }): RecapTeaserData {
  const who = (x: { teamId: string; score: number } | null) => {
    if (!x) return null;
    const t = card.teams[x.teamId];
    return { teamId: x.teamId, name: t?.name ?? "Unknown team", abbrev: t?.abbrev ?? "?", score: x.score, manager: t ? recapTeamManager(t) : null };
  };
  const high = who(card.high);
  const fmt = (n: number) => fmtNum(n, opts.decimals);
  const intro =
    card.intro ??
    `Every Week ${card.week} game is final.${high ? ` ${high.name} led the league with ${fmt(high.score)}.` : ""} The recap is written when you open it.`;
  return {
    week: card.week,
    season: opts.season,
    status: card.status,
    headline: card.headline ?? `Week ${card.week} is final`,
    intro,
    // a stored intro is the recap's own prose (kept as written); the generated one names the high scorer
    introTeam: card.intro == null && high ? { id: high.teamId, name: high.name, manager: high.manager } : null,
    high,
    low: who(card.low),
    average: card.average,
    decimals: opts.decimals,
    href: recapHref(card.week, opts.season, opts.currentSeason),
  };
}

export async function loadRecapTeaser(leagueId: string, season: number): Promise<RecapTeaserData | null> {
  const archive = await loadRecapArchive(leagueId, season, season);
  const latest = archive.cards[0];
  return latest ? recapTeaserData(latest, { season, currentSeason: season, decimals: archive.decimals }) : null;
}
