// ESPN public scoreboard: NFL schedule, live game state and betting lines (spread / over-under / moneyline).
import { SeasonType } from "@prisma/client";
import { db } from "@/lib/db";
import { fetchJson } from "@/lib/sync/http";
import { fromEspnAbbr } from "@/lib/nfl/teams";
import { gameRowWriteNeeded } from "@/lib/live/game-freshness";
import { LIVE_FETCH_BUDGETS } from "@/lib/live/cadence";

type EspnCompetitor = { homeAway: "home" | "away"; score?: string; team: { abbreviation: string } };
type EspnEvent = {
  id: string;
  date: string;
  status: { period?: number; displayClock?: string; type: { state: string; detail?: string; shortDetail?: string; completed?: boolean } };
  competitions: {
    venue?: { fullName?: string };
    broadcast?: string;
    broadcasts?: { names?: string[] }[];
    competitors: EspnCompetitor[];
    situation?: { possession?: string; isRedZone?: boolean };
    odds?: {
      details?: string;
      overUnder?: number;
      spread?: number;
      homeTeamOdds?: { moneyLine?: number };
      awayTeamOdds?: { moneyLine?: number };
      moneyline?: { home?: { close?: { odds?: string } }; away?: { close?: { odds?: string } } };
    }[];
  }[];
};

type Scoreboard = { events: EspnEvent[] };

function espnSeasonType(t: SeasonType) {
  return t === "PRE" ? 1 : t === "POST" ? 3 : 2;
}

function parseMoneyline(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string" && /^[+-]?\d+$/.test(v)) return Number(v);
  return null;
}

/** One game's columns from a scoreboard event (null when the event has no home / away competitor). */
function gameData(e: EspnEvent, season: number, week: number, seasonType: SeasonType) {
  const c = e.competitions?.[0];
  if (!c) return null;
  const home = c.competitors.find((x) => x.homeAway === "home");
  const away = c.competitors.find((x) => x.homeAway === "away");
  if (!home || !away) return null;
  const odds = c.odds?.[0];
  return {
    season,
    week,
    seasonType,
    homeTeam: fromEspnAbbr(home.team.abbreviation),
    awayTeam: fromEspnAbbr(away.team.abbreviation),
    startTime: new Date(e.date),
    state: e.status?.type?.state ?? "pre",
    statusDetail: e.status?.type?.shortDetail ?? e.status?.type?.detail ?? null,
    homeScore: Number(home.score ?? 0) || 0,
    awayScore: Number(away.score ?? 0) || 0,
    period: e.status?.period ?? null,
    clock: e.status?.displayClock ?? null,
    possession: c.situation?.possession ?? null,
    redZone: !!c.situation?.isRedZone,
    spread: typeof odds?.spread === "number" ? odds.spread : null,
    overUnder: typeof odds?.overUnder === "number" ? odds.overUnder : null,
    oddsDetails: odds?.details ?? null,
    homeMoneyline: parseMoneyline(odds?.homeTeamOdds?.moneyLine ?? odds?.moneyline?.home?.close?.odds),
    awayMoneyline: parseMoneyline(odds?.awayTeamOdds?.moneyLine ?? odds?.moneyline?.away?.close?.odds),
    venue: c.venue?.fullName ?? null,
    broadcast: c.broadcast ?? c.broadcasts?.[0]?.names?.[0] ?? null,
  };
}

/**
 * Fetch one week of games and upsert them. Returns the games as stored, in the scoreboard's order.
 *
 * `live`: the live-scoring tick. The request gets the tick's budget (`timeoutMs` per try and `retries`; by default one
 * short try, LIVE_FETCH_BUDGETS, since the next tick is seconds away; longer after a failed tick, liveFetchBudgets), and
 * a game whose stored row already holds ESPN's data is not rewritten, except an "in" or "pre" row last written over a
 * minute ago (gameRowWriteNeeded, so the stale-row rules still see it watched); such a game comes back as stored. Every
 * other caller (the sync-games job, the stale-row self-heal, the season schedule) uses fetchJson's defaults and writes
 * every row.
 */
export async function syncWeekGames(season: number, week: number, seasonType: SeasonType = "REG", opts: { live?: boolean; timeoutMs?: number; retries?: number } = {}) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=${week}&seasontype=${espnSeasonType(seasonType)}&dates=${season}`;
  const sb = await fetchJson<Scoreboard>(url, opts.live ? { timeoutMs: opts.timeoutMs ?? LIVE_FETCH_BUDGETS.espnTimeoutMs, retries: opts.retries ?? LIVE_FETCH_BUDGETS.espnRetries } : {});
  const parsed = (sb.events ?? []).flatMap((e) => {
    const data = gameData(e, season, week, seasonType);
    return data ? [{ id: e.id, data }] : [];
  });
  if (!parsed.length) return [];
  // the stored rows in one read: odds ESPN drops after kickoff are kept, and the live tick compares against them
  const stored = new Map((await db.nflGame.findMany({ where: { id: { in: parsed.map((p) => p.id) } } })).map((g) => [g.id, g]));
  const now = new Date();
  const games = [];
  for (const { id, data } of parsed) {
    // Keep previously known odds when ESPN drops them after kickoff
    const existing = stored.get(id);
    const merged = existing
      ? {
          ...data,
          spread: data.spread ?? existing.spread,
          overUnder: data.overUnder ?? existing.overUnder,
          oddsDetails: data.oddsDetails ?? existing.oddsDetails,
          homeMoneyline: data.homeMoneyline ?? existing.homeMoneyline,
          awayMoneyline: data.awayMoneyline ?? existing.awayMoneyline,
        }
      : data;
    if (opts.live && existing && !gameRowWriteNeeded(existing, merged, now)) {
      games.push(existing);
      continue;
    }
    games.push(await db.nflGame.upsert({ where: { id }, create: { id, ...merged }, update: merged }));
  }
  return games;
}

/** Full season schedule (regular season weeks 1-18). */
export async function syncSeasonSchedule(season: number) {
  let n = 0;
  for (let w = 1; w <= 18; w++) n += (await syncWeekGames(season, w, "REG")).length;
  return n;
}
