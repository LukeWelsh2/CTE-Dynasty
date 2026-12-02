// Pure helpers for /standings/breakdown: conference and division tables (games back, points rank) and the
// head-to-head schedule grid. No database access: safe for unit tests (tests/breakdown.test.ts).

export interface ConferenceDef {
  id: string;
  name: string;
  divisionIds: string[];
}

/**
 * `settings.general.conferences` read defensively: the setting is optional (older leagues don't have it), so any
 * malformed entry is ignored and division ids that don't exist are dropped. Conferences left without a known
 * division are skipped; a division claimed by two conferences stays with the first.
 */
export function readConferences(general: unknown, divisionIds: readonly string[]): ConferenceDef[] {
  if (!general || typeof general !== "object") return [];
  const raw = (general as { conferences?: unknown }).conferences;
  if (!Array.isArray(raw)) return [];
  const known = new Set(divisionIds);
  const taken = new Set<string>();
  const out: ConferenceDef[] = [];
  for (const c of raw) {
    if (!isConference(c)) continue;
    const ids = c.divisionIds.filter((d) => known.has(d) && !taken.has(d));
    if (!ids.length) continue;
    ids.forEach((d) => taken.add(d));
    out.push({ id: c.id, name: c.name.trim() || c.id, divisionIds: ids });
  }
  return out;
}

function isConference(v: unknown): v is ConferenceDef {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === "string" && !!o.id && typeof o.name === "string" && Array.isArray(o.divisionIds) && o.divisionIds.every((d) => typeof d === "string");
}

// ───────────────────────────── Tables ─────────────────────────────

export interface BreakdownInput {
  teamId: string;
  division: string | null;
  /** overall league rank (tiebreakers applied) */
  rank: number;
  /** rank inside the division (division tiebreakers applied) */
  divisionRank: number;
  /**
   * rank inside the conference (standings conferenceRank: the tiebreakers applied among the conference's teams only,
   * the order /standings, the playoff seeds and the payouts use); 0 / absent = no conferences
   */
  conferenceRank?: number;
  wins: number;
  losses: number;
  ties: number;
  pct: number;
  pointsFor: number;
  pointsAgainst: number;
  divWins: number;
  divLosses: number;
  divTies: number;
  streak: string;
}

export interface BreakdownRow<T extends BreakdownInput = BreakdownInput> {
  row: T;
  /** 1-based place inside the group */
  place: number;
  /** games behind the group leader */
  gb: number;
  /** league-wide points-for rank (ties share a rank) */
  pfRank: number;
}

export interface BreakdownGroup<T extends BreakdownInput = BreakdownInput> {
  id: string;
  name: string;
  rows: BreakdownRow<T>[];
}

/** Games behind: ((leader W − W) + (L − leader L)) / 2 — ties count for neither side */
export function gamesBehind(leader: Pick<BreakdownInput, "wins" | "losses">, r: Pick<BreakdownInput, "wins" | "losses">): number {
  return (leader.wins - r.wins + (r.losses - leader.losses)) / 2;
}

/** League-wide points-for ranks, highest first; equal totals share a rank (1, 2, 2, 4). */
export function pointsRanks(rows: Pick<BreakdownInput, "teamId" | "pointsFor">[]): Map<string, number> {
  const sorted = [...rows].sort((a, b) => b.pointsFor - a.pointsFor);
  const out = new Map<string, number>();
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    out.set(r.teamId, prev && Math.abs(prev.pointsFor - r.pointsFor) < 0.005 ? out.get(prev.teamId)! : i + 1);
  });
  return out;
}

/** Division order: the standings' division rank (division tiebreakers), then the overall rank. */
export function sortDivision<T extends BreakdownInput>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.divisionRank || 99) - (b.divisionRank || 99) || a.rank - b.rank);
}

function group<T extends BreakdownInput>(id: string, name: string, members: T[], pf: Map<string, number>): BreakdownGroup<T> {
  const leader = members[0];
  return {
    id,
    name,
    rows: members.map((row, i) => ({ row, place: i + 1, gb: leader ? Math.max(0, gamesBehind(leader, row)) : 0, pfRank: pf.get(row.teamId) ?? 0 })),
  };
}

/**
 * One table per division (settings order). Teams whose division isn't in the settings land in "No division";
 * a league without divisions gets one "League" table in overall order.
 */
export function divisionTables<T extends BreakdownInput>(rows: T[], divisions: readonly { id: string; name: string }[]): BreakdownGroup<T>[] {
  const pf = pointsRanks(rows);
  if (!divisions.length) return [group("league", "League", [...rows].sort((a, b) => a.rank - b.rank), pf)];
  const known = new Set(divisions.map((d) => d.id));
  const out = divisions.map((d) => group(d.id, d.name, sortDivision(rows.filter((r) => r.division === d.id)), pf)).filter((g) => g.rows.length > 0);
  const orphans = rows.filter((r) => !r.division || !known.has(r.division));
  if (orphans.length) out.push(group("none", "No division", [...orphans].sort((a, b) => a.rank - b.rank), pf));
  return out;
}

/** Conference order: the standings' conference rank (conference tiebreakers), then the overall rank. */
export function sortConference<T extends BreakdownInput>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.conferenceRank || 99) - (b.conferenceRank || 99) || a.rank - b.rank);
}

/**
 * Conference tables: every team of the conference's divisions in conference-rank order (ties broken among the
 * conference's teams, like the seeds and payouts), games back from the conference leader, and the conference's own
 * division tables.
 */
export function conferenceTables<T extends BreakdownInput>(
  rows: T[],
  conferences: readonly ConferenceDef[],
  divisions: readonly { id: string; name: string }[],
): (BreakdownGroup<T> & { divisions: BreakdownGroup<T>[] })[] {
  const pf = pointsRanks(rows);
  const divTables = divisionTables(rows, divisions);
  return conferences
    .map((c) => {
      const members = sortConference(rows.filter((r) => r.division && c.divisionIds.includes(r.division)));
      return { ...group(c.id, c.name, members, pf), divisions: c.divisionIds.map((id) => divTables.find((d) => d.id === id)).filter((d): d is BreakdownGroup<T> => !!d) };
    })
    .filter((c) => c.rows.length > 0);
}

// ───────────────────────────── Schedule grid ─────────────────────────────

export interface GridMatchup {
  week: number;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number;
  awayScore: number;
  status: string;
  winnerTeamId: string | null;
}

export type GridStatus = "FINAL" | "LIVE" | "UPCOMING";

export interface GridGame {
  week: number;
  status: GridStatus;
  /** from the row team's side; null until final */
  result: "W" | "L" | "T" | null;
  /** row team's points / opponent's points */
  pf: number;
  pa: number;
}

export interface GridCell {
  games: GridGame[];
  w: number;
  l: number;
  t: number;
}

const gridStatus = (s: string): GridStatus => (s === "FINAL" ? "FINAL" : s === "LIVE" ? "LIVE" : "UPCOMING");

/**
 * Team × team matrix of regular-season meetings. `grid.get(a).get(b)` lists every game between a and b in week
 * order from a's side, with a's W-L-T against b. Final results follow the standings: the stored winner first,
 * else the higher score (equal scores = tie).
 */
export function scheduleGrid(teamIds: readonly string[], matchups: readonly GridMatchup[]): Map<string, Map<string, GridCell>> {
  const grid = new Map<string, Map<string, GridCell>>();
  const ids = new Set(teamIds);
  for (const a of teamIds) {
    const row = new Map<string, GridCell>();
    for (const b of teamIds) if (a !== b) row.set(b, { games: [], w: 0, l: 0, t: 0 });
    grid.set(a, row);
  }
  for (const m of [...matchups].sort((x, y) => x.week - y.week)) {
    const h = m.homeTeamId;
    const a = m.awayTeamId;
    if (!h || !a || h === a || !ids.has(h) || !ids.has(a)) continue;
    const status = gridStatus(m.status);
    let hr: GridGame["result"] = null;
    if (status === "FINAL") {
      if (m.winnerTeamId === h) hr = "W";
      else if (m.winnerTeamId === a) hr = "L";
      else hr = m.homeScore > m.awayScore ? "W" : m.homeScore < m.awayScore ? "L" : "T";
    }
    const ar: GridGame["result"] = hr === "W" ? "L" : hr === "L" ? "W" : hr;
    for (const [me, opp, res, pf, pa] of [
      [h, a, hr, m.homeScore, m.awayScore],
      [a, h, ar, m.awayScore, m.homeScore],
    ] as const) {
      const cell = grid.get(me)!.get(opp)!;
      cell.games.push({ week: m.week, status, result: res, pf, pa });
      if (res === "W") cell.w++;
      else if (res === "L") cell.l++;
      else if (res === "T") cell.t++;
    }
  }
  return grid;
}

/** A team's combined record across a grid row (head-to-head games only) */
export function gridRowRecord(row: Map<string, GridCell> | undefined): { w: number; l: number; t: number } {
  let w = 0;
  let l = 0;
  let t = 0;
  for (const c of row?.values() ?? []) {
    w += c.w;
    l += c.l;
    t += c.t;
  }
  return { w, l, t };
}
