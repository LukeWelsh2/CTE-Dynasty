// Read models for /draft/results: rookie draft picks and auction sales (AuctionLot rows, or — for imported
// auctions without lots, like the startup auction — the AUCTION transactions of that draft).
import type { Draft, Player, Team } from "@prisma/client";
import { db } from "@/lib/db";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { roundPickLabel } from "@/lib/draft/logic";

type P = Pick<Player, "id" | "fullName" | "position" | "team" | "college" | "injuryStatus" | "espnId">;
const PLAYER = { id: true, fullName: true, position: true, team: true, college: true, injuryStatus: true, espnId: true } as const;

export interface RookieResultRow {
  overall: number;
  round: number;
  pickInRound: number;
  team: Team;
  via: Team | null;
  player: P;
  salary: number;
  contractYears: number;
  isAutopick: boolean;
  madeAt: Date;
  nowWith: Team | null;
}

export async function rookieResults(draft: Draft): Promise<RookieResultRow[]> {
  const sels = await db.draftSelection.findMany({
    where: { draftId: draft.id },
    orderBy: { overall: "asc" },
    include: { team: true, player: { select: PLAYER }, pick: { include: { originalTeam: true } } },
  });
  const spots = await db.rosterSpot.findMany({ where: { leagueId: draft.leagueId, playerId: { in: sels.map((s) => s.playerId) } }, include: { team: true } });
  const spotBy = new Map(spots.map((s) => [s.playerId, s.team]));
  return sels.map((s) => ({
    overall: s.overall,
    round: s.round,
    pickInRound: s.pickInRound,
    team: s.team,
    via: s.pick && s.pick.originalTeamId !== s.teamId ? s.pick.originalTeam : null,
    player: s.player,
    salary: s.salary,
    contractYears: s.contractYears,
    isAutopick: s.isAutopick,
    madeAt: s.madeAt,
    nowWith: spotBy.get(s.playerId) ?? null,
  }));
}

export interface AuctionResultRow {
  key: string;
  sequence: number | null;
  player: P;
  position: string;
  team: Team;
  nominatedBy: Team | null;
  price: number;
  years: number | null;
  bids: { team: string; amount: number }[];
  at: Date;
}

export async function auctionResults(draft: Draft, leagueSeason: number): Promise<{ rows: AuctionResultRow[]; source: "LOTS" | "TRANSACTIONS"; passed: number }> {
  const lots = await db.auctionLot.findMany({
    where: { draftId: draft.id, status: { in: ["SOLD", "PASSED"] } },
    include: { player: { select: PLAYER }, winner: true, nominatedBy: true, bids: { orderBy: { createdAt: "asc" }, include: { team: { select: { abbrev: true } } } } },
    orderBy: { sequence: "asc" },
  });
  if (lots.length) {
    const rows = lots
      .filter((l) => l.status === "SOLD" && l.winner)
      .map((l) => ({
        key: l.id,
        sequence: l.sequence,
        player: l.player,
        position: normalizePosition(l.player.position),
        team: l.winner!,
        nominatedBy: l.nominatedBy,
        price: l.currentBid,
        years: l.contractYears,
        bids: l.bids.map((b) => ({ team: b.team.abbrev, amount: b.amount })),
        at: l.soldAt ?? l.createdAt,
      }));
    return { rows, source: "LOTS", passed: lots.filter((l) => l.status === "PASSED").length };
  }
  // imported / offline auction: derive from the AUCTION transactions recorded for that season
  const until = draft.completedAt ? new Date(draft.completedAt.getTime() + 36 * 3600_000) : undefined;
  const from = draft.startTime ? new Date(draft.startTime.getTime() - 36 * 3600_000) : undefined;
  const txs = await db.transaction.findMany({
    where: { leagueId: draft.leagueId, season: draft.season, type: "AUCTION", playerId: { not: null }, teamId: { not: null }, createdAt: { ...(until ? { lte: until } : {}), ...(from ? { gte: from } : {}) } },
    include: { player: { select: PLAYER }, team: true },
    orderBy: { createdAt: "asc" },
  });
  const spots = await db.rosterSpot.findMany({ where: { leagueId: draft.leagueId, playerId: { in: txs.map((t) => t.playerId!) } }, select: { playerId: true, contractYears: true, contractStart: true, acquiredVia: true } });
  const spotBy = new Map(spots.map((s) => [s.playerId, s]));
  const rows = txs
    .filter((t) => t.player && t.team && !(t.details as Record<string, unknown>)?.lotId)
    .map((t) => {
      const s = spotBy.get(t.playerId!);
      const years = s && s.contractStart === draft.season ? s.contractYears + Math.max(0, leagueSeason - draft.season) : null;
      return {
        key: t.id,
        sequence: null,
        player: t.player!,
        position: normalizePosition(t.player!.position),
        team: t.team!,
        nominatedBy: null,
        price: t.salary ?? 0,
        years,
        bids: [],
        at: t.createdAt,
      };
    });
  return { rows, source: "TRANSACTIONS", passed: 0 };
}

export const POSITION_ORDER = ["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB"];

/** Per-team spending by position: { teamId: { pos: { amount, count } } } */
export function spendingByPosition(rows: { team: Team; position: string; price: number }[]) {
  const out = new Map<string, { team: Team; byPos: Record<string, { amount: number; count: number }>; total: number; count: number }>();
  for (const r of rows) {
    const e = out.get(r.team.id) ?? { team: r.team, byPos: {}, total: 0, count: 0 };
    const p = (e.byPos[r.position] ??= { amount: 0, count: 0 });
    p.amount += r.price;
    p.count += 1;
    e.total += r.price;
    e.count += 1;
    out.set(r.team.id, e);
  }
  return [...out.values()].sort((a, b) => b.total - a.total);
}

// ───────── Which drafts have results; the hub's teaser ─────────

/** Drafts with something to show (complete, or a pick made / a lot sold), newest season first. */
export async function resultDrafts(leagueId: string): Promise<Draft[]> {
  return db.draft.findMany({
    where: { leagueId, OR: [{ status: "COMPLETE" }, { selections: { some: {} } }, { lots: { some: { status: "SOLD" } } }] },
    orderBy: [{ season: "desc" }, { createdAt: "desc" }],
  });
}

export type DraftResults = { kind: "AUCTION"; draft: Draft; rows: AuctionResultRow[] } | { kind: "ROOKIE"; draft: Draft; rows: RookieResultRow[] };

/** The results /draft/results opens on (the newest draft with results), or null when there are none. */
export async function latestDraftResults(leagueId: string, leagueSeason: number): Promise<DraftResults | null> {
  const [draft] = await resultDrafts(leagueId);
  if (!draft) return null;
  return draft.type === "AUCTION" ? { kind: "AUCTION", draft, rows: (await auctionResults(draft, leagueSeason)).rows } : { kind: "ROOKIE", draft, rows: await rookieResults(draft) };
}

/** One row of a draft-results teaser: what /draft/results' rows show (photo, name, position, teams, price, years). */
export interface DraftTeaserRow {
  key: string;
  player: { id: string; fullName: string; position: string; team: string | null; espnId: string | null; injuryStatus: string | null };
  /** the drafted position (auction rows normalise feed codes) */
  position: string;
  team: Team;
  /** auction: the winning price; rookie draft: the rookie salary */
  price: number;
  years: number | null;
  /** rookie draft: "1.01"; auction: null */
  pick: string | null;
}

export interface DraftTeaser {
  kind: "AUCTION" | "ROOKIE";
  /** "Most Expensive" (auction, by price) · "First Picks" (rookie draft, by pick) */
  title: string;
  /** sales or picks in the whole draft */
  total: number;
  rows: DraftTeaserRow[];
}

/**
 * The top `n` of a draft for a teaser (the League hub): an auction's most expensive sales (price, then name), a rookie
 * draft's first picks. Pure: pass `latestDraftResults()` (or any `{ kind, rows }`).
 */
export function draftResultsTeaser(results: Pick<DraftResults, "kind" | "rows"> | { kind: "AUCTION"; rows: AuctionResultRow[] } | { kind: "ROOKIE"; rows: RookieResultRow[] }, n = 5): DraftTeaser {
  if (results.kind === "AUCTION") {
    const rows = [...(results.rows as AuctionResultRow[])].sort((a, b) => b.price - a.price || a.player.fullName.localeCompare(b.player.fullName));
    return {
      kind: "AUCTION",
      title: "Most Expensive",
      total: rows.length,
      rows: rows.slice(0, n).map((r) => ({ key: r.key, player: teaserPlayer(r.player), position: r.position, team: r.team, price: r.price, years: r.years, pick: null })),
    };
  }
  const rows = [...(results.rows as RookieResultRow[])].sort((a, b) => a.overall - b.overall);
  return {
    kind: "ROOKIE",
    title: "First Picks",
    total: rows.length,
    rows: rows.slice(0, n).map((r) => ({
      key: String(r.overall),
      player: teaserPlayer(r.player),
      position: normalizePosition(r.player.position),
      team: r.team,
      price: r.salary,
      years: r.contractYears,
      pick: roundPickLabel(r.round, r.pickInRound),
    })),
  };
}

function teaserPlayer(p: P): DraftTeaserRow["player"] {
  return { id: p.id, fullName: p.fullName, position: p.position, team: p.team, espnId: p.espnId ?? null, injuryStatus: p.injuryStatus ?? null };
}
