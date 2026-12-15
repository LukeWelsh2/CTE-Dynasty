// League import planning (pure + client-safe): everything the dry run shows and the import writes, computed from a
// parsed bundle and our player index — teams and divisions, roster rows with their player matches and lineup slots
// (FLEX resolution), the standings check, the pick ledger, trade history, FAB and waiver order, the settings.
// @/lib/import/server turns a plan + the commissioner's resolutions into database rows.
import { ctePresetSettings } from "@/lib/settings/presets/cte-cbs";
import { expandSlots, type LeagueSettings } from "@/lib/settings/schema";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { BUNDLE_LIMITS, type BundlePick, type BundleRosterRow, type LeagueBundle } from "@/lib/import/bundle";
import { canonicalFirst, nameWords, normalizeImportPosition, normalizeNflTeam, teamAbbrev } from "@/lib/import/names";
import { matchPlayer, playsPosition, type MatchablePlayer, type PlayerIndex, type PlayerMatch } from "@/lib/import/match";

// ───────── settings ─────────

/** League settings for an imported league: the CTE (CBS rules) preset + the bundle's name, teams, divisions, FAB. */
export function importSettings(b: LeagueBundle): LeagueSettings {
  const s = ctePresetSettings();
  s.general.leagueName = b.league.name;
  s.general.teamCount = b.teams.length;
  const divs = b.league.divisions.length ? b.league.divisions : [...new Set(b.teams.map((t) => t.division).filter((d): d is string => !!d))].map((id) => ({ id, name: id, conference: null }));
  s.general.divisions = divs.map((d) => ({ id: d.id, name: d.name }));
  const confs = b.league.conferences.length
    ? b.league.conferences.map((c) => ({ id: c.id, name: c.name, divisionIds: c.divisionIds.length ? c.divisionIds : divs.filter((d) => d.conference === c.id).map((d) => d.id) }))
    : [];
  s.general.conferences = confs;
  // conference playoffs need conferences: a league without them seeds by record
  if (confs.length < 2 && s.playoffs.seeding === "CONFERENCE") s.playoffs.seeding = "RECORD";
  if (b.fab.budget != null && b.fab.budget >= 0) s.waivers.faabBudget = Math.round(b.fab.budget);
  // the file's other commissioners join as co-commissioners with full powers
  if (b.league.commissioners.length > 1) s.commissioner.coCommissionerFullPowers = true;
  // a smaller league than the preset's playoff field (e.g. a test league)
  if (b.teams.length < s.playoffs.teams) s.playoffs.teams = Math.max(2, b.teams.length - (b.teams.length % 2));
  return s;
}

/** Plain-language lines for the review's "Settings" section. */
export function settingsSummary(s: LeagueSettings): { label: string; value: string }[] {
  const slots = s.roster.slots.map((x) => (x.count > 1 ? `${x.count} ${x.label}` : x.label)).join(", ");
  const scoring = s.scoring.rules.rec ? `${s.scoring.rules.rec} per reception` : "no points per reception";
  return [
    { label: "Rules Preset", value: "CTE rules" },
    { label: "Teams", value: `${s.general.teamCount} · ${s.general.divisions.length} divisions${s.general.conferences.length ? ` in ${s.general.conferences.length} conferences` : ""}` },
    { label: "Starters", value: `${slots} · bench ${s.roster.benchSize} · IR ${s.roster.irSlots}` },
    { label: "Scoring", value: `${scoring}, ${s.scoring.rules.pass_td ?? 0}-point passing touchdowns` },
    { label: "Salary Cap", value: `$${s.salaryCap.cap}${s.salaryCap.enforceInSeason ? "" : " (soft in season: trades and pickups may go over)"}` },
    { label: "Waiver Budget", value: `$${s.waivers.faabBudget} per team, ${s.waivers.priorityType === "RESET_WEEKLY_BY_RECORD" ? "priority by reverse standings" : "rolling priority"}` },
    { label: "Regular Season", value: `Weeks ${s.general.firstWeek}–${s.general.regularSeasonWeeks}, trade deadline Week ${s.trades.deadlineWeek ?? "—"}` },
    {
      label: "Playoffs",
      value: `${s.playoffs.teams} teams from Week ${s.playoffs.startWeek}${s.playoffs.seeding === "CONFERENCE" ? `, ${Math.floor(s.playoffs.teams / Math.max(1, s.general.conferences.length))} per conference` : ""}${s.playoffs.thirdPlaceGame ? ", 3rd-place game" : ""}`,
    },
    { label: "Rookie Draft", value: `${s.draft.rookie.rounds} rounds, picks tradable ${s.trades.futurePickYears} years ahead` },
  ];
}

// ───────── teams ─────────

export interface TeamPlan {
  key: string;
  ownerFirstName: string;
  teamName: string;
  abbrev: string;
  division: string | null;
  divisionName: string | null;
  conference: string | null;
  conferenceName: string | null;
  commissioner: boolean;
  primary: boolean;
}

export function planTeams(b: LeagueBundle): TeamPlan[] {
  const taken = new Set<string>();
  const divName = new Map(b.league.divisions.map((d) => [d.id, d.name]));
  const confOfDiv = new Map<string, string>();
  for (const c of b.league.conferences) for (const d of c.divisionIds) confOfDiv.set(d, c.id);
  for (const d of b.league.divisions) if (d.conference && !confOfDiv.has(d.id)) confOfDiv.set(d.id, d.conference);
  const confName = new Map(b.league.conferences.map((c) => [c.id, c.name]));
  const commish = new Set(b.league.commissioners);
  return b.teams.map((t) => {
    const conference = (t.division ? confOfDiv.get(t.division) : null) ?? t.conference ?? null;
    return {
      key: t.key,
      ownerFirstName: t.ownerFirstName,
      teamName: t.teamName,
      abbrev: teamAbbrev(t.teamName, taken),
      division: t.division,
      divisionName: t.division ? (divName.get(t.division) ?? t.division) : null,
      conference,
      conferenceName: conference ? (confName.get(conference) ?? conference) : null,
      commissioner: commish.has(t.key),
      primary: b.league.primaryCommissioner === t.key,
    };
  });
}

// ───────── rosters + lineups ─────────

export interface RosterRowPlan {
  /** stable id for resolutions: "<teamKey>#<index in the bundle roster>" */
  id: string;
  teamKey: string;
  cbsName: string;
  pos: string;
  nflTeam: string | null;
  section: "ACTIVE" | "BENCH" | "IR";
  cbsSlot: string | null;
  salary: number;
  contractYears: number | null;
  extended: boolean;
  match: PlayerMatch;
}

export function planRosterRows(b: LeagueBundle, idx: PlayerIndex): RosterRowPlan[] {
  const out: RosterRowPlan[] = [];
  for (const t of b.teams) {
    (b.rosters[t.key] ?? []).forEach((r: BundleRosterRow, i: number) => {
      out.push({
        id: `${t.key}#${i}`,
        teamKey: t.key,
        cbsName: r.cbsName,
        pos: normalizeImportPosition(r.pos),
        nflTeam: normalizeNflTeam(r.nflTeam),
        section: r.section,
        cbsSlot: r.slot,
        salary: r.salary,
        contractYears: r.contractYears,
        extended: r.extended,
        match: matchPlayer({ name: r.cbsName, pos: r.pos, nflTeam: r.nflTeam }, idx),
      });
    });
  }
  return out;
}

export interface LineupInputRow {
  id: string;
  pos: string;
  /** the other site's slot label (e.g. "WR"); used to keep players in their listed slot where possible */
  cbsSlot?: string | null;
}

export interface LineupResult {
  assignments: { rowId: string; slot: string; slotIndex: number }[];
  /** active rows that found no starting slot (they go to the bench) */
  benched: string[];
  /** starting slots left empty */
  empty: { slot: string; slotIndex: number; label: string }[];
}

/**
 * Starting lineup from a team's ACTIVE rows: the most restrictive slots fill first (QB, RB, WR, TE, K, DEF), in the
 * file's order, so the extra RB / WR / TE the other site lists among its starters lands in FLEX.
 */
export function resolveLineup(active: readonly LineupInputRow[], settings: Pick<LeagueSettings, "roster">): LineupResult {
  const slots = expandSlots(settings as LeagueSettings);
  const order = slots.map((s, i) => ({ ...s, i })).sort((a, b) => a.eligible.length - b.eligible.length || a.i - b.i);
  const used = new Set<string>();
  const assignments: LineupResult["assignments"] = [];
  const empty: LineupResult["empty"] = [];
  const pos = (r: LineupInputRow) => normalizePosition(normalizeImportPosition(r.pos));
  for (const s of order) {
    const pick = active.find((r) => !used.has(r.id) && s.eligible.includes(pos(r)));
    if (pick) {
      used.add(pick.id);
      assignments.push({ rowId: pick.id, slot: s.key, slotIndex: s.index });
    } else empty.push({ slot: s.key, slotIndex: s.index, label: s.label });
  }
  assignments.sort((a, b) => slots.findIndex((s) => s.key === a.slot && s.index === a.slotIndex) - slots.findIndex((s) => s.key === b.slot && s.index === b.slotIndex));
  return { assignments, benched: active.filter((r) => !used.has(r.id)).map((r) => r.id), empty };
}

// ───────── standings check ─────────

export interface StandingsCheckRow {
  key: string;
  computed: { w: number; l: number; t: number; pf: number; pa: number };
  bundle: { w: number; l: number; t: number; pf: number; pa: number } | null;
  recordOk: boolean;
  pointsOk: boolean;
}

export const POINTS_TOLERANCE = 0.6;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** W-L-T / PF / PA from the bundle's final scores vs each team's standings on the other site. */
export function standingsCheck(b: LeagueBundle): StandingsCheckRow[] {
  const rec = new Map(b.teams.map((t) => [t.key, { w: 0, l: 0, t: 0, pf: 0, pa: 0 }]));
  for (const w of b.schedule) {
    if (w.playoff) continue;
    for (const g of w.games) {
      if (!g.score) continue;
      const [as, hs] = g.score;
      const a = rec.get(g.away);
      const h = rec.get(g.home);
      if (!a || !h) continue;
      a.pf += as;
      a.pa += hs;
      h.pf += hs;
      h.pa += as;
      if (as > hs) (a.w++, h.l++);
      else if (hs > as) (h.w++, a.l++);
      else (a.t++, h.t++);
    }
  }
  return b.teams.map((t) => {
    const c = rec.get(t.key)!;
    const computed = { ...c, pf: r2(c.pf), pa: r2(c.pa) };
    const s = t.cbsStandings;
    const bundle = s ? { w: s.w, l: s.l, t: s.t ?? 0, pf: s.pf, pa: s.pa } : null;
    return {
      key: t.key,
      computed,
      bundle,
      recordOk: !bundle || (bundle.w === computed.w && bundle.l === computed.l && bundle.t === computed.t),
      pointsOk: !bundle || (Math.abs(bundle.pf - computed.pf) <= POINTS_TOLERANCE && Math.abs(bundle.pa - computed.pa) <= POINTS_TOLERANCE),
    };
  });
}

// ───────── schedule ─────────

export interface ScheduleSummary {
  weeks: number;
  finalWeeks: number[];
  finalGames: number;
  upcomingWeeks: number[];
  upcomingGames: number;
  playoffWeeks: number[];
  /** weeks with games but only some scores (blocked: a week must be all final or all upcoming) */
  partialWeeks: number[];
}

export function scheduleSummary(b: LeagueBundle): ScheduleSummary {
  const out: ScheduleSummary = { weeks: b.schedule.length, finalWeeks: [], finalGames: 0, upcomingWeeks: [], upcomingGames: 0, playoffWeeks: [], partialWeeks: [] };
  for (const w of b.schedule) {
    if (w.playoff) {
      out.playoffWeeks.push(w.week);
      continue;
    }
    const scored = w.games.filter((g) => g.score).length;
    if (!w.games.length) continue;
    if (scored === w.games.length) {
      out.finalWeeks.push(w.week);
      out.finalGames += scored;
    } else if (scored === 0) {
      out.upcomingWeeks.push(w.week);
      out.upcomingGames += w.games.length;
    } else out.partialWeeks.push(w.week);
  }
  return out;
}

// ───────── picks ─────────

export interface PickPlan {
  season: number;
  round: number;
  originalTeam: string;
  owner: string;
  status: BundlePick["status"];
  note: string;
  /** owner depends on a condition */
  conditional: boolean;
  /** a commissioner should confirm the owner (conditional, or taken from the trade log only) */
  needsReview: boolean;
  /** the pick wasn't in the file: it stays with its own team */
  missing: boolean;
}

/** Every team × season × round pick: the bundle's rows, with any missing ones defaulting to their own team. */
export function planPicks(b: LeagueBundle, settings: Pick<LeagueSettings, "draft" | "trades">): PickPlan[] {
  const seasons = [...new Set(b.picks.map((p) => p.season))].sort((a, c) => a - c);
  const from = seasons[0] ?? b.league.season + 1;
  // bounded whatever the input (the bundle schema already limits pick seasons and rounds): at most
  // BUNDLE_LIMITS.pickSeasonsAhead + 1 seasons × BUNDLE_LIMITS.rounds rounds × the teams
  const years = Math.min(BUNDLE_LIMITS.pickSeasonsAhead + 1, Math.max(settings.trades.futurePickYears, seasons.length ? seasons[seasons.length - 1]! - from + 1 : 0));
  const rounds = Math.min(BUNDLE_LIMITS.rounds, Math.max(settings.draft.rookie.rounds, ...b.picks.map((p) => p.round)));
  const byKey = new Map(b.picks.map((p) => [`${p.season}:${p.round}:${p.originalTeam}`, p]));
  const out: PickPlan[] = [];
  for (let y = 0; y < years; y++)
    for (let r = 1; r <= rounds; r++)
      for (const t of b.teams) {
        const season = from + y;
        const p = byKey.get(`${season}:${r}:${t.key}`);
        const status = p?.status ?? "own";
        out.push({
          season,
          round: r,
          originalTeam: t.key,
          owner: p?.owner ?? t.key,
          status,
          note: p?.note ?? "",
          conditional: status === "conditional",
          needsReview: status === "conditional" || status === "from-trade-log",
          missing: !p,
        });
      }
  return out;
}

// ───────── trade history ─────────

export interface TradeHistoryPlan {
  section: string;
  text: string;
  /** ISO date (noon UTC) or null when the line has no readable date */
  date: string | null;
  season: number;
  fromKey: string | null;
  toKey: string | null;
}

/** Resolve a first name / team key used in free text to a team key (exact, case-insensitive, then nickname). */
export function resolveOwnerName(word: string, teams: readonly { key: string; ownerFirstName: string }[]): string | null {
  const w = nameWords(word)[0];
  if (!w) return null;
  const exact = teams.filter((t) => nameWords(t.key)[0] === w || nameWords(t.ownerFirstName)[0] === w);
  if (exact.length === 1) return exact[0]!.key;
  const canon = canonicalFirst(w);
  const nick = teams.filter((t) => canonicalFirst(nameWords(t.ownerFirstName)[0] ?? "") === canon);
  return nick.length === 1 ? nick[0]!.key : null;
}

export function planTradeHistory(b: LeagueBundle): TradeHistoryPlan[] {
  return b.tradeHistory.map((h) => {
    const yearM = /(20\d\d)/.exec(h.section);
    const season = yearM ? Number(yearM[1]) : b.league.season;
    const m = /^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*[-–—:]?\s*/.exec(h.text);
    let date: string | null = null;
    if (m) {
      const month = Number(m[1]);
      const day = Number(m[2]);
      let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : season;
      // an in-season section runs into January of the next year
      if (!m[3] && /in-season/i.test(h.section) && month <= 2) year = season + 1;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) date = new Date(Date.UTC(year, month - 1, day, 17)).toISOString();
    }
    const body = m ? h.text.slice(m[0].length) : h.text;
    const tm = /^\s*([A-Za-z.'’-]+)\s+trades?\b[\s\S]*?\bto\s+([A-Za-z.'’-]+)\b/i.exec(body);
    return {
      section: h.section,
      text: h.text,
      date,
      season,
      fromKey: tm ? resolveOwnerName(tm[1]!, b.teams) : null,
      toKey: tm ? resolveOwnerName(tm[2]!, b.teams) : null,
    };
  });
}

// ───────── FAB + waiver order ─────────

/**
 * Waiver priority for every team: known values from the file stay; the rest follow reverse standings (worst record
 * first, then fewer points) into the numbers that are left.
 */
export function defaultWaiverOrder(rows: readonly StandingsCheckRow[], known: Record<string, number>): Record<string, number> {
  const n = rows.length;
  const out: Record<string, number> = {};
  const usedNums = new Set<number>();
  for (const [k, v] of Object.entries(known)) {
    if (!rows.some((r) => r.key === k) || !Number.isInteger(v) || v < 1 || v > n || usedNums.has(v)) continue;
    out[k] = v;
    usedNums.add(v);
  }
  const pct = (r: StandingsCheckRow) => {
    const g = r.computed.w + r.computed.l + r.computed.t;
    return g ? (r.computed.w + r.computed.t / 2) / g : 0;
  };
  const rest = rows.filter((r) => out[r.key] === undefined).sort((a, b) => pct(a) - pct(b) || a.computed.pf - b.computed.pf || a.key.localeCompare(b.key));
  let next = 1;
  for (const r of rest) {
    while (usedNums.has(next)) next++;
    out[r.key] = next;
    usedNums.add(next);
  }
  return out;
}

/** Problems with a waiver order (must be 1..n, each once). */
export function waiverOrderProblems(order: Record<string, number>, keys: readonly string[]): string[] {
  const nums = keys.map((k) => order[k]);
  if (nums.some((v) => v === undefined || !Number.isInteger(v) || v! < 1 || v! > keys.length)) return [`Waiver priority must be a number from 1 to ${keys.length} for every team.`];
  if (new Set(nums).size !== nums.length) return ["Two teams have the same waiver priority."];
  return [];
}

// ───────── resolutions + the full plan ─────────

/** The commissioner's choices on the review screen. */
export interface ImportResolutions {
  /** roster row id → Player id, or "SKIP" to leave the player off (overrides the automatic match) */
  players: Record<string, string>;
  /** team key the importing user manages */
  myTeamKey: string | null;
  /** remaining FAB per team key; null / missing = unknown */
  fab: Record<string, number | null>;
  /** waiver priority per team key */
  waiver: Record<string, number>;
  /** the commissioner confirmed the standings differences */
  acceptStandings?: boolean;
}

export const SKIP = "SKIP";

export interface ImportPlan {
  league: LeagueBundle["league"] & { teamCount: number };
  settings: LeagueSettings;
  settingsLines: { label: string; value: string }[];
  teams: TeamPlan[];
  rows: RosterRowPlan[];
  standings: StandingsCheckRow[];
  schedule: ScheduleSummary;
  picks: PickPlan[];
  picksUnresolved: string[];
  trades: TradeHistoryPlan[];
  fab: { budget: number; known: Record<string, number>; note: string | null };
  waiverDefault: Record<string, number>;
  myTeamDefault: string | null;
  matchCounts: { sure: number; probably: number; needsYou: number; dst: number };
  problems: string[];
}

export function buildImportPlan(b: LeagueBundle, idx: PlayerIndex, problems: string[] = []): ImportPlan {
  const settings = importSettings(b);
  const teams = planTeams(b);
  const rows = planRosterRows(b, idx);
  const standings = standingsCheck(b);
  const schedule = scheduleSummary(b);
  const sched = [...problems];
  if (schedule.partialWeeks.length) sched.push(`Week ${schedule.partialWeeks.join(", ")} has some games with scores and some without.`);
  const matchCounts = { sure: 0, probably: 0, needsYou: 0, dst: 0 };
  for (const r of rows) {
    if (r.pos === "DEF" && r.match.grade === "SURE") matchCounts.dst++;
    else if (r.match.grade === "SURE") matchCounts.sure++;
    else if (r.match.grade === "PROBABLY") matchCounts.probably++;
    else matchCounts.needsYou++;
  }
  const primary = b.league.primaryCommissioner ?? b.league.commissioners[0] ?? null;
  return {
    league: { ...b.league, teamCount: b.teams.length },
    settings,
    settingsLines: settingsSummary(settings),
    teams,
    rows,
    standings,
    schedule,
    picks: planPicks(b, settings),
    picksUnresolved: b.picksUnresolved,
    trades: planTradeHistory(b),
    fab: { budget: settings.waivers.faabBudget, known: Object.fromEntries(Object.entries(b.fab.remaining).map(([k, v]) => [k, Math.round(v)])), note: b.fab.note ?? null },
    waiverDefault: defaultWaiverOrder(standings, b.fab.waiverPriority),
    myTeamDefault: primary && teams.some((t) => t.key === primary) ? primary : null,
    matchCounts,
    problems: sched,
  };
}

export interface ResolvedRow extends RosterRowPlan {
  playerId: string | null;
  skipped: boolean;
}

/** The player each roster row imports as (resolution, else the automatic Sure / Probably match). */
export function resolveRows(plan: Pick<ImportPlan, "rows">, res: Pick<ImportResolutions, "players">): ResolvedRow[] {
  return plan.rows.map((r) => {
    const choice = res.players[r.id];
    if (choice === SKIP) return { ...r, playerId: null, skipped: true };
    if (choice) return { ...r, playerId: choice, skipped: false };
    return { ...r, playerId: r.match.grade === "NEEDS_YOU" ? null : r.match.playerId, skipped: false };
  });
}

/** Default resolutions for a fresh review. */
export function defaultResolutions(plan: ImportPlan): ImportResolutions {
  return {
    players: {},
    myTeamKey: plan.myTeamDefault,
    fab: Object.fromEntries(plan.teams.map((t) => [t.key, plan.fab.known[t.key] ?? null])),
    waiver: { ...plan.waiverDefault },
    acceptStandings: false,
  };
}

export interface TeamRosterSummary {
  key: string;
  counts: { active: number; bench: number; ir: number; total: number };
  bundleSalary: number;
  importSalary: number;
  skipped: number;
  unresolved: number;
  lineup: LineupResult;
  warnings: string[];
}

/** Per-team roster counts, salary totals and lineup for the review (after resolutions). */
export function rosterSummaries(plan: ImportPlan, resolved: ResolvedRow[], players?: Map<string, Pick<MatchablePlayer, "position" | "fantasyPositions" | "fullName">>): TeamRosterSummary[] {
  return plan.teams.map((t) => {
    const rows = resolved.filter((r) => r.teamKey === t.key);
    const kept = rows.filter((r) => r.playerId);
    const lineup = resolveLineup(kept.filter((r) => r.section === "ACTIVE").map((r) => ({ id: r.id, pos: r.pos, cbsSlot: r.cbsSlot })), plan.settings);
    const warnings: string[] = [];
    if (lineup.benched.length) warnings.push(`${lineup.benched.length} listed starter${lineup.benched.length === 1 ? "" : "s"} didn't fit a lineup slot and will be on the bench.`);
    if (lineup.empty.length) warnings.push(`Empty starting slot${lineup.empty.length === 1 ? "" : "s"}: ${lineup.empty.map((e) => e.label).join(", ")}.`);
    if (players) {
      for (const a of lineup.assignments) {
        const row = rows.find((r) => r.id === a.rowId);
        const p = row?.playerId ? players.get(row.playerId) : undefined;
        const slot = expandSlots(plan.settings).find((s) => s.key === a.slot && s.index === a.slotIndex);
        if (p && slot && !slot.eligible.some((e) => playsPosition(p, e) || normalizePosition(p.position) === e))
          warnings.push(`${p.fullName} is listed as ${row!.pos} but we list him as ${p.position}: check his ${slot.label} slot.`);
      }
    }
    return {
      key: t.key,
      counts: {
        active: kept.filter((r) => r.section === "ACTIVE").length,
        bench: kept.filter((r) => r.section === "BENCH").length,
        ir: kept.filter((r) => r.section === "IR").length,
        total: kept.length,
      },
      bundleSalary: rows.reduce((a, r) => a + r.salary, 0),
      importSalary: kept.reduce((a, r) => a + Math.round(r.salary), 0),
      skipped: rows.filter((r) => r.skipped).length,
      unresolved: rows.filter((r) => !r.playerId && !r.skipped).length,
      lineup,
      warnings,
    };
  });
}

/** Everything that still blocks the import (empty = ready). */
export function importBlockers(plan: ImportPlan, res: ImportResolutions, resolved: ResolvedRow[]): string[] {
  const out = [...plan.problems];
  const unresolved = resolved.filter((r) => !r.playerId && !r.skipped);
  if (unresolved.length) out.push(`${unresolved.length} player${unresolved.length === 1 ? " needs" : "s need"} you: choose a match or leave ${unresolved.length === 1 ? "him" : "them"} off.`);
  const seen = new Map<string, ResolvedRow>();
  for (const r of resolved) {
    if (!r.playerId) continue;
    const prev = seen.get(r.playerId);
    if (prev) out.push(`${r.cbsName} and ${prev.cbsName} both match the same player: fix one of them.`);
    else seen.set(r.playerId, r);
  }
  if (!res.myTeamKey || !plan.teams.some((t) => t.key === res.myTeamKey)) out.push("Choose which team is yours.");
  out.push(...waiverOrderProblems(res.waiver, plan.teams.map((t) => t.key)));
  for (const [k, v] of Object.entries(res.fab)) if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 0 || v > 100000)) out.push(`Remaining waiver budget for ${plan.teams.find((t) => t.key === k)?.teamName ?? k} must be a whole number of dollars.`);
  const badRecords = plan.standings.filter((s) => !s.recordOk || !s.pointsOk);
  if (badRecords.length && !res.acceptStandings) out.push(`${badRecords.length} team${badRecords.length === 1 ? "'s" : "s'"} standings don't match the file: check them, then confirm.`);
  return out;
}
