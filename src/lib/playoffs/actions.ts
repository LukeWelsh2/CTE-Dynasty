"use server";
// Commissioner: advance the bracket, recompute playoff odds on demand, and set playoff seeds manually.
// League members: read one bracket game for the Playoff Bracket's game sheet (lineups via loadMatchupDetail, or the
// "if the season ended today" projection of a pairing).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertCommissioner, assertLeagueMember } from "@/lib/league";
import { loadMatchupDetail } from "@/lib/live/queries";
import type { GameLite, MatchupSide, PlayerCell } from "@/lib/live/types";
import { winProbability } from "@/lib/scoreboard";
import { teamWeeklyProjections } from "@/lib/sim/inputs";
import { computePlayoffOdds } from "@/lib/sim/playoff-odds";
import { advancePlayoffs, setManualSeeds } from "./bracket";

type Result = { ok: true; message: string } | { ok: false; error: string };

const PATHS = ["/playoffs", "/standings", "/standings/power"];

const schema = z.object({ simulations: z.number().int().min(1000).max(50_000).optional() }).optional();

export async function recomputePlayoffOddsAction(input?: { simulations?: number }): Promise<Result> {
  try {
    const ctx = await assertCommissioner();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    const t0 = Date.now();
    const bracket = await advancePlayoffs(ctx.league.id);
    const odds = await computePlayoffOdds(ctx.league.id, { simulations: parsed.data?.simulations, backfill: true });
    await db.auditLog.create({
      data: {
        leagueId: ctx.league.id,
        actorId: ctx.user.id,
        action: "playoffs.recompute",
        targetType: "League",
        targetId: ctx.league.id,
        details: { bracket, week: odds?.week ?? null, simulations: odds?.simulations ?? 0, ms: Date.now() - t0 },
      },
    });
    for (const p of PATHS) revalidatePath(p);
    if (!odds) return { ok: true, message: bracket === "bracket up to date" ? "The season is over — final results are locked in." : `Bracket: ${bracket}.` };
    const bracketNote = bracket.startsWith("created") || bracket.includes("started") || bracket.includes("complete") ? ` Bracket: ${bracket}.` : "";
    return { ok: true, message: `Odds updated: ${odds.simulations.toLocaleString()} simulated seasons in ${((Date.now() - t0) / 1000).toFixed(1)}s.${bracketNote}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const seedsSchema = z.object({
  /** team ids by seed (1 first); null = go back to seeding from the standings */
  teamIds: z.array(z.string().min(1).max(64)).min(2).max(32).nullable(),
});

export async function setPlayoffSeedsAction(input: { teamIds: string[] | null }): Promise<Result> {
  try {
    const ctx = await assertCommissioner();
    if (!ctx.settings.playoffs.manualSeedingAllowed) return { ok: false, error: "Manual seeding is turned off in league settings." };
    const parsed = seedsSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid seeds" };
    const { teamIds } = parsed.data;
    if (teamIds && new Set(teamIds).size !== teamIds.length) return { ok: false, error: "Each team can only hold one seed." };
    const res = await setManualSeeds(ctx.league.id, teamIds, ctx.user.id);
    if (!res.ok) return { ok: false, error: res.error };
    await db.auditLog.create({
      data: {
        leagueId: ctx.league.id,
        actorId: ctx.user.id,
        action: teamIds ? "playoffs.seeds.set" : "playoffs.seeds.reset",
        targetType: "League",
        targetId: ctx.league.id,
        details: { season: ctx.season, before: res.before, after: res.after },
      },
    });
    // bracket-mode odds follow the new seeds
    await computePlayoffOdds(ctx.league.id, { notify: false }).catch(() => null);
    for (const p of PATHS) revalidatePath(p);
    return { ok: true, message: teamIds ? "Seeds saved — the bracket has been rebuilt." : "Seeds reset to the standings — the bracket has been rebuilt." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Advance the bracket only (no odds run): creates the bracket after the regular season or seeds the next round. */
export async function advanceBracketAction(): Promise<Result> {
  try {
    const ctx = await assertCommissioner();
    const result = await advancePlayoffs(ctx.league.id);
    await db.auditLog.create({
      data: { leagueId: ctx.league.id, actorId: ctx.user.id, action: "playoffs.advance", targetType: "League", targetId: ctx.league.id, details: { season: ctx.season, result } },
    });
    for (const p of PATHS) revalidatePath(p);
    return { ok: true, message: result === "bracket up to date" ? "The bracket is up to date." : `Bracket: ${result}.` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ───────── Game sheet reads (any league member) ─────────

type Read<T> = { ok: true; data: T } | { ok: false; error: string };

/** A player row in the bracket game sheet (a trimmed PlayerCell: no scoring breakdown). */
export type BracketSheetCell = Pick<PlayerCell, "slot" | "slotLabel" | "player" | "points" | "projected" | "liveProjected" | "gameState" | "gameId" | "opp" | "oppTone">;

export interface BracketSheetSide {
  team: MatchupSide["team"];
  seed: number | null;
  score: number;
  projected: number;
  liveProjected: number;
  yetToPlay: number;
  inProgress: number;
  done: number;
  starters: BracketSheetCell[];
}

export interface BracketSheetData {
  matchup: { id: string; week: number; status: string; homeWinProb: number; locked: boolean };
  /** a multi-week game: this week's place in it and the combined score (oriented to this row's home / away) */
  game: { leg: number; legs: number; weeks: number[]; homeTotal: number; awayTotal: number; status: string; winnerTeamId: string | null; homeWinProb: number } | null;
  home: BracketSheetSide | null;
  away: BracketSheetSide | null;
  games: Record<string, GameLite>;
}

const trimSide = (s: MatchupSide | null): BracketSheetSide | null =>
  s && {
    team: s.team,
    seed: s.seed,
    score: s.score,
    projected: s.projected,
    liveProjected: s.liveProjected,
    yetToPlay: s.yetToPlay,
    inProgress: s.inProgress,
    done: s.done,
    starters: s.starters.map((c) => ({ slot: c.slot, slotLabel: c.slotLabel, player: c.player, points: c.points, projected: c.projected, liveProjected: c.liveProjected, gameState: c.gameState, gameId: c.gameId, opp: c.opp, oppTone: c.oppTone ?? null })),
  };

const gameSchema = z.object({ matchupId: z.string().min(1).max(64) });

/** One bracket game's week: both lineups with points and projections (the Matchup page's data, trimmed). */
export async function loadBracketGameAction(input: { matchupId: string }): Promise<Read<BracketSheetData>> {
  try {
    const ctx = await assertLeagueMember();
    const parsed = gameSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid game" };
    const d = await loadMatchupDetail(ctx, parsed.data.matchupId);
    if (!d) return { ok: false, error: "That game isn't in this league." };
    const used = new Set([...(d.home?.starters ?? []), ...(d.away?.starters ?? [])].map((c) => c.gameId).filter((x): x is string => !!x));
    const games: Record<string, GameLite> = {};
    for (const id of used) if (d.games[id]) games[id] = d.games[id]!;
    const g = d.matchup.game;
    return {
      ok: true,
      data: {
        matchup: { id: d.matchup.id, week: d.matchup.week, status: d.matchup.status, homeWinProb: d.matchup.homeWinProb, locked: d.matchup.locked },
        game: g ? { leg: g.leg, legs: g.legs, weeks: g.weeks, homeTotal: g.homeTotal, awayTotal: g.awayTotal, status: g.status, winnerTeamId: g.winnerTeamId, homeWinProb: g.homeWinProb } : null,
        home: trimSide(d.home),
        away: trimSide(d.away),
        games,
      },
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export interface ProjectedPair {
  /** projected points over the game's weeks, by team id */
  projected: Record<string, number | null>;
  /** chance to win, by team id (null without projections) */
  winProb: Record<string, number | null>;
}

const pairSchema = z.object({
  teamIds: z.array(z.string().min(1).max(64)).length(2),
  weeks: z.array(z.number().int().min(1).max(22)).min(1).max(4),
});

/**
 * "If the season ended today": each team's best-lineup projection for the game's weeks (the odds model's weekly
 * projection) and the chance to win from those projections.
 */
export async function projectBracketGameAction(input: { teamIds: string[]; weeks: number[] }): Promise<Read<ProjectedPair>> {
  try {
    const ctx = await assertLeagueMember();
    const parsed = pairSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid game" };
    const { teamIds, weeks } = parsed.data;
    const found = await db.team.count({ where: { leagueId: ctx.league.id, id: { in: teamIds } } });
    if (found !== new Set(teamIds).size) return { ok: false, error: "Those teams aren't in this league." };
    const proj = await teamWeeklyProjections(ctx.league.id, ctx.season, weeks, ctx.settings);
    const sum = (id: string) => {
      const m = proj.get(id);
      if (!m) return null;
      let mean = 0;
      let variance = 0;
      let n = 0;
      for (const w of weeks) {
        const p = m.get(w);
        if (!p) continue;
        mean += p.mean;
        variance += p.sd * p.sd;
        n++;
      }
      return n ? { mean, variance } : null;
    };
    const [a, b] = [sum(teamIds[0]!), sum(teamIds[1]!)];
    const pa = a && b ? winProbability({ liveProjected: a.mean, variance: a.variance }, { liveProjected: b.mean, variance: b.variance }) : null;
    return {
      ok: true,
      data: {
        projected: { [teamIds[0]!]: a ? Math.round(a.mean * 10) / 10 : null, [teamIds[1]!]: b ? Math.round(b.mean * 10) / 10 : null },
        winProb: { [teamIds[0]!]: pa, [teamIds[1]!]: pa === null ? null : 1 - pa },
      },
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
