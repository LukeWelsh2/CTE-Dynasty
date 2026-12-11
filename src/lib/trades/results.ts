// "How it's going": fantasy points each received player has produced for his new team since the trade,
// and what became of traded picks. Batched for lists of trades (history page).
import { db } from "@/lib/db";
import type { LeagueSettings } from "@/lib/settings/schema";
import { calcPoints, type StatMap } from "@/lib/scoring/engine";
import { pointsSinceTrade } from "@/lib/trades/rules";

export interface PlayerResult {
  playerId: string;
  toTeamId: string;
  started: number;
  total: number;
  startedWeeks: number;
  weeks: number;
  /** current fantasy team (null = free agent) */
  currentTeamId: string | null;
}

export interface PickResult {
  pickId: string;
  used: boolean;
  player: { id: string; fullName: string; position: string; team: string | null } | null;
  slot: string | null;
}

export interface TradeResults {
  players: Map<string, PlayerResult>; // key `${tradeId}:${playerId}`
  picks: Map<string, PickResult>; // key pickId
  /** total started points received per team per trade: key `${tradeId}:${teamId}` */
  teamTotals: Map<string, number>;
}

export async function tradeResults(
  leagueId: string,
  trades: { id: string; season: number; week: number; assets: { type: string; playerId: string | null; pickId: string | null; toTeamId: string }[] }[],
  settings: LeagueSettings,
): Promise<TradeResults> {
  const out: TradeResults = { players: new Map(), picks: new Map(), teamTotals: new Map() };
  if (!trades.length) return out;
  const playerAssets = trades.flatMap((t) => t.assets.filter((a) => a.type === "PLAYER" && a.playerId).map((a) => ({ trade: t, playerId: a.playerId!, toTeamId: a.toTeamId })));
  const pickIds = [...new Set(trades.flatMap((t) => t.assets.filter((a) => a.type === "PICK" && a.pickId).map((a) => a.pickId!)))];
  const playerIds = [...new Set(playerAssets.map((p) => p.playerId))];
  const minSeason = Math.min(...trades.map((t) => t.season));
  const [players, stats, slots, spots, picks] = await Promise.all([
    playerIds.length ? db.player.findMany({ where: { id: { in: playerIds } }, select: { id: true, position: true } }) : Promise.resolve([]),
    playerIds.length ? db.playerWeekStat.findMany({ where: { playerId: { in: playerIds }, seasonType: "REG", season: { gte: minSeason } }, select: { playerId: true, season: true, week: true, stats: true } }) : Promise.resolve([]),
    playerIds.length
      ? db.lineupSlot.findMany({ where: { leagueId, playerId: { in: playerIds }, season: { gte: minSeason } }, select: { teamId: true, playerId: true, season: true, week: true } })
      : Promise.resolve([]),
    playerIds.length ? db.rosterSpot.findMany({ where: { leagueId, playerId: { in: playerIds } }, select: { playerId: true, teamId: true } }) : Promise.resolve([]),
    pickIds.length ? db.draftPick.findMany({ where: { id: { in: pickIds } }, include: { player: { select: { id: true, fullName: true, position: true, team: true } } } }) : Promise.resolve([]),
  ]);
  const pos = new Map(players.map((p) => [p.id, p.position]));
  const ptsBy = new Map<string, { season: number; week: number; points: number }[]>();
  for (const s of stats) {
    const pts = calcPoints(s.stats as StatMap, pos.get(s.playerId) ?? "WR", settings.scoring).points;
    ptsBy.set(s.playerId, [...(ptsBy.get(s.playerId) ?? []), { season: s.season, week: s.week, points: pts }]);
  }
  const started = new Set(slots.map((s) => `${s.teamId}|${s.playerId}|${s.season}|${s.week}`));
  const currentTeam = new Map(spots.map((s) => [s.playerId, s.teamId]));
  for (const pa of playerAssets) {
    const weeks = (ptsBy.get(pa.playerId) ?? []).map((w) => ({ ...w, startedForTeam: started.has(`${pa.toTeamId}|${pa.playerId}|${w.season}|${w.week}`) }));
    const r = pointsSinceTrade(weeks, pa.trade);
    out.players.set(`${pa.trade.id}:${pa.playerId}`, { playerId: pa.playerId, toTeamId: pa.toTeamId, ...r, currentTeamId: currentTeam.get(pa.playerId) ?? null });
    const k = `${pa.trade.id}:${pa.toTeamId}`;
    out.teamTotals.set(k, Math.round(((out.teamTotals.get(k) ?? 0) + r.started) * 100) / 100);
  }
  for (const p of picks) {
    out.picks.set(p.id, {
      pickId: p.id,
      used: !!(p.playerId || p.usedAt),
      player: p.player,
      slot: p.pickInRound ? `${p.round}.${String(p.pickInRound).padStart(2, "0")}` : null,
    });
  }
  return out;
}

// ───────────────────────────── How It's Going (pure) ─────────────────────────────

export interface SideGoing {
  teamId: string;
  /** players this team received in the trade */
  players: number;
  /** fantasy points the received players have scored since the trade (started or not) */
  total: number;
  /** of those, points scored while in this team's lineup */
  started: number;
  /** weeks played / weeks started for this team, summed over the received players */
  weeks: number;
  startedWeeks: number;
  /** this side's share of both sides' total points (0–1; 0.5 each before anyone scores) */
  share: number;
}

/**
 * "How It's Going" per side: points since the trade from the players each team received
 * (from tradeResults). Teams that received no players still get a row with zeros.
 */
export function howItsGoing(
  trade: { id: string; teams: { teamId: string }[]; assets: { type: string; playerId: string | null; toTeamId: string }[] },
  results: Pick<TradeResults, "players">,
): SideGoing[] {
  const round = (n: number) => Math.round(n * 100) / 100;
  const sides = trade.teams.map((t) => {
    const got = trade.assets.filter((a) => a.type === "PLAYER" && a.playerId && a.toTeamId === t.teamId);
    let total = 0, started = 0, weeks = 0, startedWeeks = 0, players = 0;
    for (const a of got) {
      players++;
      const r = results.players.get(`${trade.id}:${a.playerId}`);
      if (!r) continue;
      total += r.total;
      started += r.started;
      weeks += r.weeks;
      startedWeeks += r.startedWeeks;
    }
    return { teamId: t.teamId, players, total: round(total), started: round(started), weeks, startedWeeks, share: 0 };
  });
  const sum = sides.reduce((s, x) => s + Math.max(0, x.total), 0);
  for (const s of sides) s.share = sum > 0 ? Math.max(0, s.total) / sum : 1 / Math.max(1, sides.length);
  return sides;
}
