// Matching imported player names to our Player table (Sleeper ids). Pure + client-safe.
//
// Order (first unique hit wins):
//   1. team defense: NFL team code → the DEF player whose id is the team abbreviation           → Sure
//   2. normalized name + position + NFL team                                                     → Sure
//   3. nickname alias (Kenny ↔ Kenneth …) + position + NFL team                                  → Sure
//   4. normalized/alias name + position, unique league-wide (player changed teams since export)  → Probably
//   5. last name + position + NFL team (unique)                                                  → Probably
//   6. normalized/alias name + NFL team, any position, unique (two-way players)                  → Probably
//   otherwise                                                                                    → Needs you (with candidates)
import { aliasKey, lastNameKey, nameWords, normalizeImportPosition, normalizeName, normalizeNflTeam } from "@/lib/import/names";

export interface MatchablePlayer {
  id: string;
  fullName: string;
  position: string;
  fantasyPositions?: string[] | null;
  team: string | null;
  active?: boolean | null;
  searchRank?: number | null;
}

export type MatchGrade = "SURE" | "PROBABLY" | "NEEDS_YOU";

export interface MatchCandidate {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
}

export interface PlayerMatch {
  grade: MatchGrade;
  playerId: string | null;
  /** how the match was made (shown in the review) */
  method: string;
  candidates: MatchCandidate[];
}

export interface PlayerIndex {
  byName: Map<string, MatchablePlayer[]>;
  byAlias: Map<string, MatchablePlayer[]>;
  byLast: Map<string, MatchablePlayer[]>;
  byFirstLast: Map<string, MatchablePlayer[]>;
  byId: Map<string, MatchablePlayer>;
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export function buildPlayerIndex(players: readonly MatchablePlayer[]): PlayerIndex {
  const idx: PlayerIndex = { byName: new Map(), byAlias: new Map(), byLast: new Map(), byFirstLast: new Map(), byId: new Map() };
  for (const p of players) {
    idx.byId.set(p.id, p);
    if (p.position === "DEF") continue;
    push(idx.byName, normalizeName(p.fullName), p);
    push(idx.byAlias, aliasKey(p.fullName), p);
    push(idx.byLast, lastNameKey(p.fullName), p);
    const w = nameWords(p.fullName);
    if (w.length >= 2) push(idx.byFirstLast, `${w[0]![0]}:${w[w.length - 1]}`, p);
  }
  return idx;
}

/** A player can fill a position (his position or one of his fantasy positions). */
export function playsPosition(p: Pick<MatchablePlayer, "position" | "fantasyPositions">, pos: string): boolean {
  return p.position === pos || (p.fantasyPositions ?? []).includes(pos);
}

const toCandidate = (p: MatchablePlayer): MatchCandidate => ({ id: p.id, fullName: p.fullName, position: p.position, team: p.team });

/** Keep only active players when that leaves at least one (retired namesakes drop out). */
function preferActive(list: MatchablePlayer[]): MatchablePlayer[] {
  const act = list.filter((p) => p.active !== false);
  return act.length ? act : list;
}

function uniq(list: MatchablePlayer[]): MatchablePlayer[] {
  const seen = new Set<string>();
  return list.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

/** Rank candidates for the review: same team, same position, active, then search rank. */
function rankCandidates(list: MatchablePlayer[], pos: string, team: string | null): MatchCandidate[] {
  return uniq(list)
    .map((p) => ({ p, s: (team && p.team === team ? 4 : 0) + (playsPosition(p, pos) ? 2 : 0) + (p.active !== false ? 1 : 0) }))
    .sort((a, b) => b.s - a.s || (a.p.searchRank ?? 1e9) - (b.p.searchRank ?? 1e9) || a.p.fullName.localeCompare(b.p.fullName))
    .slice(0, 8)
    .map((x) => toCandidate(x.p));
}

export function matchPlayer(input: { name: string; pos: string; nflTeam: string | null }, idx: PlayerIndex): PlayerMatch {
  const pos = normalizeImportPosition(input.pos);
  const team = normalizeNflTeam(input.nflTeam);

  if (pos === "DEF") {
    const def = team ? idx.byId.get(team) : undefined;
    if (def && def.position === "DEF") return { grade: "SURE", playerId: def.id, method: "Team defense", candidates: [toCandidate(def)] };
    const all = [...idx.byId.values()].filter((p) => p.position === "DEF");
    const word = nameWords(input.name)[0] ?? "";
    const byName = all.filter((p) => word && normalizeName(p.fullName).includes(word));
    return { grade: "NEEDS_YOU", playerId: null, method: "No team defense for that NFL team", candidates: rankCandidates(byName.length ? byName : all, pos, team) };
  }

  const nameKey = normalizeName(input.name);
  const alias = aliasKey(input.name);
  const exact = idx.byName.get(nameKey) ?? [];
  const aliased = uniq([...exact, ...(idx.byAlias.get(alias) ?? [])]);

  // 2. exact name + position + team
  const exactPosTeam = exact.filter((p) => playsPosition(p, pos) && team && p.team === team);
  if (exactPosTeam.length === 1) return { grade: "SURE", playerId: exactPosTeam[0]!.id, method: "Name, position and team", candidates: [toCandidate(exactPosTeam[0]!)] };
  // 3. nickname alias + position + team
  const aliasPosTeam = aliased.filter((p) => playsPosition(p, pos) && team && p.team === team);
  if (exactPosTeam.length === 0 && aliasPosTeam.length === 1)
    return { grade: "SURE", playerId: aliasPosTeam[0]!.id, method: `Nickname (${aliasPosTeam[0]!.fullName}), position and team`, candidates: [toCandidate(aliasPosTeam[0]!)] };
  if (exactPosTeam.length > 1 || aliasPosTeam.length > 1) {
    const act = preferActive(exactPosTeam.length > 1 ? exactPosTeam : aliasPosTeam);
    if (act.length === 1) return { grade: "PROBABLY", playerId: act[0]!.id, method: "Name, position and team (the other namesake is inactive)", candidates: rankCandidates(aliased, pos, team) };
    return { grade: "NEEDS_YOU", playerId: null, method: "Two players share this name, position and team", candidates: rankCandidates(aliased, pos, team) };
  }

  // 4. name + position anywhere (team changed since the export, or a free agent now)
  const namePos = preferActive(aliased.filter((p) => playsPosition(p, pos)));
  if (namePos.length === 1) {
    const p = namePos[0]!;
    return {
      grade: "PROBABLY",
      playerId: p.id,
      method: team ? `Name and position; we list him on ${p.team ?? "no team"}, the file says ${team}` : "Name and position",
      candidates: rankCandidates(aliased, pos, team),
    };
  }

  // 5. last name + position + team
  const last = lastNameKey(input.name);
  const lastPosTeam = preferActive((idx.byLast.get(last) ?? []).filter((p) => playsPosition(p, pos) && team && p.team === team));
  if (lastPosTeam.length === 1 && namePos.length === 0) {
    const p = lastPosTeam[0]!;
    return { grade: "PROBABLY", playerId: p.id, method: `Last name, position and team (we list "${p.fullName}")`, candidates: rankCandidates([p, ...aliased], pos, team) };
  }

  // 6. name + team, any position (two-way players)
  const nameTeam = preferActive(aliased.filter((p) => team && p.team === team));
  if (nameTeam.length === 1 && namePos.length === 0) {
    const p = nameTeam[0]!;
    return { grade: "PROBABLY", playerId: p.id, method: `Name and team; we list him as ${p.position}`, candidates: rankCandidates(aliased, pos, team) };
  }

  // needs a person: gather candidates from every key
  const w = nameWords(input.name);
  const fl = w.length >= 2 ? (idx.byFirstLast.get(`${w[0]![0]}:${w[w.length - 1]}`) ?? []) : [];
  const lastAny = (idx.byLast.get(last) ?? []).filter((p) => playsPosition(p, pos));
  const pool = [...aliased, ...fl, ...lastAny];
  return {
    grade: "NEEDS_YOU",
    playerId: null,
    method: pool.length ? (namePos.length > 1 ? "Several players match this name and position" : "No exact match; closest players below") : "No player found with this name",
    candidates: rankCandidates(pool, pos, team),
  };
}
