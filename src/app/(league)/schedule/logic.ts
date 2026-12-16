// Pure helpers for /schedule (no db, no server-only: unit-tested in tests/league-subpages.test.ts).
// - myGameState: the right column of a My Games row (Final W/L + score, Live score, pre-game odds + projections, or
//   Upcoming) for one team in one schedule row.
// - strengthOfSchedule / sosRanks: the average win % of a team's played and remaining regular-season opponents, and
//   where its remaining schedule ranks in the league (1 = hardest).
// - playoffOutlook: round 1 "if the season ended today" from a seed list and the round-1 pairings.
// - livePartId: the matchup whose live events move a row's score column this week (LiveGameRight).

export interface SchedSide {
  team: { id: string };
  score: number;
  projected: number | null;
}

export interface SchedGame {
  id: string;
  week: number;
  status: string;
  isPlayoff: boolean;
  winnerTeamId: string | null;
  homeWinProb: number | null;
  home: SchedSide | null;
  away: SchedSide | null;
}

export type MyGameState =
  | { kind: "final"; result: "W" | "L" | "T"; mine: number; theirs: number }
  | { kind: "live"; mine: number; theirs: number; winProb: number | null }
  | { kind: "pre"; winProb: number | null; mine: number; theirs: number }
  | { kind: "upcoming" }
  | { kind: "bye" };

/** This team's side, the opponent's, and whether it is the home side (null when the team is not in the game). */
export function sidesFor<G extends SchedGame>(g: G, teamId: string): { home: boolean; me: NonNullable<G["home"]> | null; opp: NonNullable<G["home"]> | null } | null {
  if (g.home?.team.id === teamId) return { home: true, me: g.home as NonNullable<G["home"]>, opp: (g.away ?? null) as NonNullable<G["home"]> | null };
  if (g.away?.team.id === teamId) return { home: false, me: g.away as NonNullable<G["home"]>, opp: (g.home ?? null) as NonNullable<G["home"]> | null };
  return null;
}

/** The right column of a My Games row for one team (a stored winner — a decided playoff tiebreak — beats the scores). */
export function myGameState(g: SchedGame, teamId: string): MyGameState {
  const s = sidesFor(g, teamId);
  if (!s || !s.me || !s.opp) return { kind: "bye" };
  const { me, opp, home } = s;
  const wp = g.homeWinProb === null ? null : home ? g.homeWinProb : 1 - g.homeWinProb;
  if (g.status === "FINAL") {
    const result = g.winnerTeamId ? (g.winnerTeamId === teamId ? "W" : "L") : me.score > opp.score ? "W" : me.score < opp.score ? "L" : "T";
    return { kind: "final", result, mine: me.score, theirs: opp.score };
  }
  if (g.status === "LIVE") return { kind: "live", mine: me.score, theirs: opp.score, winProb: wp };
  if (me.projected !== null && opp.projected !== null) return { kind: "pre", winProb: wp, mine: me.projected, theirs: opp.projected };
  return { kind: "upcoming" };
}

export interface SosPart {
  /** average win % of these opponents (0–1), null when there are none */
  avg: number | null;
  games: number;
}

/** Played and remaining regular-season opponents' average win % for one team (playoff games are left out). */
export function strengthOfSchedule(games: readonly SchedGame[], teamId: string, pctOf: (teamId: string) => number | undefined): { played: SosPart; remaining: SosPart } {
  const played: number[] = [];
  const remaining: number[] = [];
  for (const g of games) {
    if (g.isPlayoff) continue;
    const s = sidesFor(g, teamId);
    if (!s?.opp) continue;
    const pct = pctOf(s.opp.team.id) ?? 0;
    (g.status === "FINAL" ? played : remaining).push(pct);
  }
  const part = (xs: number[]): SosPart => ({ avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null, games: xs.length });
  return { played: part(played), remaining: part(remaining) };
}

/** Rank of each team's remaining schedule (1 = hardest; teams with no games left are not ranked). Ties share a rank. */
export function sosRanks(games: readonly SchedGame[], teamIds: readonly string[], pctOf: (teamId: string) => number | undefined): Map<string, number> {
  const rows = teamIds
    .map((id) => ({ id, avg: strengthOfSchedule(games, id, pctOf).remaining.avg }))
    .filter((r): r is { id: string; avg: number } => r.avg !== null)
    .sort((a, b) => b.avg - a.avg);
  const out = new Map<string, number>();
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    out.set(r.id, prev && Math.abs(prev.avg - r.avg) < 1e-9 ? out.get(prev.id)! : i + 1);
  });
  return out;
}

/** ".512" — a win % the way standings print it (1.000 stays "1.000"). */
export function pctText(p: number | null): string {
  if (p === null) return "–";
  return p >= 1 ? "1.000" : p.toFixed(3).replace(/^0/, "");
}

export interface SeedEntry {
  teamId: string;
  seed: number;
  displaySeed: number;
}

export type PlayoffOutlook =
  | { kind: "game"; seed: number; home: boolean; oppTeamId: string; oppSeed: number }
  | { kind: "bye"; seed: number }
  | { kind: "out" };

/**
 * Round 1 for one team from a seed list and the round-1 pairings (local seeds; null = an empty bye slot): its
 * opponent (the better seed is the home side), a bye, or out of the field. Display seeds are what the page prints.
 */
export function playoffOutlook(seeds: readonly SeedEntry[], teamId: string, pairings: readonly { home: number | null; away: number | null }[]): PlayoffOutlook {
  const mine = seeds.find((s) => s.teamId === teamId);
  if (!mine) return { kind: "out" };
  const p = pairings.find((x) => x.home === mine.seed || x.away === mine.seed);
  if (!p) return { kind: "out" };
  const oppSeed = p.home === mine.seed ? p.away : p.home;
  if (oppSeed === null) return { kind: "bye", seed: mine.displaySeed };
  const opp = seeds.find((s) => s.seed === oppSeed);
  if (!opp) return { kind: "bye", seed: mine.displaySeed };
  return { kind: "game", seed: mine.displaySeed, home: mine.seed < opp.seed, oppTeamId: opp.teamId, oppSeed: opp.displaySeed };
}

/**
 * The matchup whose live events move a My Games row's score column in `week` (the current week): the row's own game
 * in its own week, or, for a week of a multi-week playoff game, the game's week played in `week` (every week's row
 * shows the game's combined score). null when the row has nothing in that week.
 */
export function livePartId(g: { id: string; week: number; game?: { parts: readonly { id: string; week: number }[] } | null }, week: number): string | null {
  if (g.week === week) return g.id;
  return g.game?.parts.find((p) => p.week === week)?.id ?? null;
}
