// League import bundle (format "cte-league-bundle", version 1): a whole league exported from another site (CBS)
// as one JSON file. Pure + client-safe: the zod schema, the parsed types and small helpers. The importer
// (@/lib/import/plan, @/lib/import/server) turns a bundle into a dry-run report and then into a new league.
//
// Shape (every name below is a placeholder):
//   league   { name, season, currentWeek, teamCount, conferences[{id,name,divisionIds}], divisions[{id,name,conference}],
//              commissioners[ownerKey], primaryCommissioner }
//   teams[]  { key, ownerFirstName, teamName, division, conference, cbsStandings{w,l,t,pf,pa,…} }
//   rosters  { [teamKey]: [{ cbsName, pos, nflTeam, section ACTIVE|BENCH|IR, slot, salary, contractYears, extended }] }
//   schedule [{ week, from, to, playoff, games[{ away, home, score?: [awayScore, homeScore] }] }]
//   picks[]  { season, round, originalTeam, owner, status own|confirmed|conditional|from-trade-log, note }
//   picksUnresolved[] text, tradeHistory[] { section, text }, fab { budget, remaining{key:n}, waiverPriority{key:n}, note }
import { z } from "zod";

export const BUNDLE_FORMAT = "cte-league-bundle";
/** Matchup.source of a game whose final score was imported (CBS shows one decimal per score). */
export const IMPORT_SOURCE = "CBS_IMPORT";

/**
 * Size limits for an uploaded file (untrusted input: one upload must not be able to stall or crash the server).
 * Generous for any real league: the planner's work is bounded by teams × pick seasons × rounds.
 */
export const BUNDLE_LIMITS = {
  teams: 32,
  rosterRows: 100,
  weeks: 18,
  picks: 2000,
  tradeHistory: 2000,
  unresolved: 200,
  /** pick seasons from the league's season to this many seasons after it */
  pickSeasonsAhead: 10,
  rounds: 10,
  /** a name, key, label or code */
  text: 200,
  /** a trade-history line, a pick note or an unresolved-pick note */
  longText: 500,
} as const;

const L = BUNDLE_LIMITS;
const str = z.string().trim().max(L.text);
const longStr = z.string().trim().max(L.longText);
const num = z.coerce.number();
const money = z.coerce.number().min(-100_000).max(100_000);
/** a record keyed by team key, at most one entry per possible team (and a little slack) */
const teamRecord = <T extends z.ZodTypeAny>(v: T) =>
  z.record(z.string().max(L.text), v).refine((o) => Object.keys(o).length <= L.teams * 2, `At most ${L.teams * 2} entries.`);

/**
 * Page chrome the old site's export can leave at the end of a trade note (its footer: "Refer to the Terms of Use for
 * more information", copyright lines). Removed from the end of the text, repeatedly; the rest is kept as written.
 */
const TRAILING_BOILERPLATE = [
  /\s*refer to the terms of use for more information\.?\s*$/i,
  /\s*(©|\(c\)|copyright)\s*\d{4}\b.{0,160}$/i,
  /\s*all rights reserved\.?\s*$/i,
];

export function stripTradeBoilerplate(text: string): string {
  let out = text.trim();
  for (let changed = true; changed; ) {
    changed = false;
    for (const re of TRAILING_BOILERPLATE) {
      const next = out.replace(re, "").trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
  }
  return out;
}

const SECTION_ALIASES: Record<string, "ACTIVE" | "BENCH" | "IR"> = {
  ACTIVE: "ACTIVE",
  STARTER: "ACTIVE",
  STARTERS: "ACTIVE",
  BENCH: "BENCH",
  RESERVES: "BENCH",
  RESERVE: "BENCH",
  BN: "BENCH",
  IR: "IR",
  INJURED: "IR",
  "INJURED RESERVE": "IR",
};

const sectionSchema = z.preprocess(
  (v) => (typeof v === "string" ? (SECTION_ALIASES[v.trim().toUpperCase()] ?? v.trim().toUpperCase()) : v),
  z.enum(["ACTIVE", "BENCH", "IR"], { error: "Roster section must be ACTIVE, BENCH or IR" }),
);

export const bundleRosterRowSchema = z.object({
  cbsName: str.min(1, "A roster row has no player name"),
  pos: str.min(1),
  nflTeam: str.nullish().transform((v) => v ?? null),
  section: sectionSchema,
  slot: str.nullish().transform((v) => v ?? null),
  salary: z.coerce.number().min(0).max(100_000).default(0),
  contractYears: z.coerce.number().int().min(0).max(50).nullish().transform((v) => v ?? null),
  extended: z.coerce.boolean().default(false),
});

const standingsSchema = z.object({
  w: z.coerce.number().int().min(0).max(100),
  l: z.coerce.number().int().min(0).max(100),
  t: z.coerce.number().int().min(0).max(100).default(0),
  pct: num.nullish(),
  gb: z.union([z.string().max(L.text), z.number()]).nullish(),
  streak: z.string().max(L.text).nullish(),
  div: z.string().max(L.text).nullish(),
  pf: z.coerce.number().min(0).max(100_000),
  pa: z.coerce.number().min(0).max(100_000),
});

export const bundleTeamSchema = z.object({
  key: str.min(1),
  ownerFirstName: str.min(1),
  teamName: str.min(1),
  division: str.nullish().transform((v) => v ?? null),
  conference: str.nullish().transform((v) => v ?? null),
  cbsStandings: standingsSchema.nullish().transform((v) => v ?? null),
});

const score = z.coerce.number().min(-1000).max(1000);
const gameSchema = z.object({
  away: str.min(1),
  home: str.min(1),
  score: z.tuple([score, score]).nullish().transform((v) => v ?? null),
});

const weekSchema = z.object({
  week: z.coerce.number().int().min(1).max(18),
  from: z.string().max(L.text).nullish(),
  to: z.string().max(L.text).nullish(),
  playoff: z.coerce.boolean().default(false),
  games: z.array(gameSchema).max(L.teams).default([]),
});

export const PICK_STATUSES = ["own", "confirmed", "conditional", "from-trade-log"] as const;
export type BundlePickStatus = (typeof PICK_STATUSES)[number];

const pickSchema = z.object({
  // the range is checked against the league's season below
  season: z.coerce.number().int().min(2000).max(2200),
  round: z.coerce.number().int().min(1).max(L.rounds),
  originalTeam: str.min(1),
  owner: str.min(1),
  status: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.enum(PICK_STATUSES)).default("own"),
  note: z.string().max(L.longText).nullish().transform((v) => (v ?? "").trim()),
});

export const bundleSchema = z
  .object({
    format: z.literal(BUNDLE_FORMAT, { error: `Not a league bundle (format must be "${BUNDLE_FORMAT}")` }),
    version: z.literal(1, { error: "Unsupported bundle version (this importer reads version 1)" }),
    source: z.string().max(L.longText).nullish(),
    league: z.object({
      name: str.min(1).max(80),
      season: z.coerce.number().int().min(2000).max(2100),
      currentWeek: z.coerce.number().int().min(1).max(18),
      teamCount: z.coerce.number().int().min(2).max(L.teams).nullish(),
      conferences: z
        .array(z.object({ id: str.min(1), name: str.min(1), divisionIds: z.array(str).max(L.teams).default([]) }))
        .max(L.teams)
        .default([]),
      divisions: z.array(z.object({ id: str.min(1), name: str.min(1), conference: str.nullish() })).max(L.teams).default([]),
      commissioners: z.array(str).max(L.teams).default([]),
      primaryCommissioner: str.nullish(),
    }),
    teams: z.array(bundleTeamSchema).min(2, "A bundle needs at least 2 teams").max(L.teams, `A bundle can have at most ${L.teams} teams`),
    rosters: teamRecord(z.array(bundleRosterRowSchema).max(L.rosterRows, `A roster can have at most ${L.rosterRows} players`)).default({}),
    schedule: z.array(weekSchema).max(L.weeks).default([]),
    picks: z.array(pickSchema).max(L.picks).default([]),
    picksUnresolved: z.array(longStr).max(L.unresolved).default([]),
    tradeHistory: z
      .array(z.object({ section: z.string().max(L.text).default(""), text: longStr.min(1).transform(stripTradeBoilerplate) }))
      .max(L.tradeHistory)
      .default([])
      .transform((rows) => rows.filter((r) => r.text.length > 0)),
    fab: z
      .object({
        budget: money.nullish(),
        remaining: teamRecord(money).default({}),
        waiverPriority: teamRecord(z.coerce.number().int().min(-1000).max(1000)).default({}),
        note: z.string().max(L.longText).nullish(),
      })
      .default({ remaining: {}, waiverPriority: {} }),
  })
  .superRefine((b, ctx) => {
    // rookie picks: this season through BUNDLE_LIMITS.pickSeasonsAhead seasons ahead (the planner fills every
    // team × season × round between the first and last pick season)
    const lo = b.league.season;
    const hi = b.league.season + L.pickSeasonsAhead;
    const bad = b.picks.findIndex((p) => p.season < lo || p.season > hi);
    if (bad >= 0) ctx.addIssue({ code: "custom", path: ["picks", bad, "season"], message: `Pick seasons must be from ${lo} to ${hi}.` });
  });

export type LeagueBundle = z.infer<typeof bundleSchema>;
export type BundleTeam = LeagueBundle["teams"][number];
export type BundleRosterRow = LeagueBundle["rosters"][string][number];
export type BundleWeek = LeagueBundle["schedule"][number];
export type BundlePick = LeagueBundle["picks"][number];

export type ParseResult = { ok: true; bundle: LeagueBundle; problems: string[] } | { ok: false; errors: string[] };

/**
 * Parse + validate a bundle (an object or JSON text). Structural errors fail; cross-reference problems (a roster or
 * game naming an unknown team, a duplicate key, a division without a conference) are returned as `problems` that
 * block the import until the file is fixed.
 */
export function parseBundle(input: unknown): ParseResult {
  let raw = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input.replace(/^﻿/, ""));
    } catch {
      return { ok: false, errors: ["The file is not valid JSON."] };
    }
  }
  const parsed = bundleSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.slice(0, 8).map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)),
    };
  }
  return { ok: true, bundle: parsed.data, problems: bundleProblems(parsed.data) };
}

/** Cross-reference checks (team keys, divisions, games, picks). Empty = consistent. */
export function bundleProblems(b: LeagueBundle): string[] {
  const out: string[] = [];
  const keys = new Set<string>();
  for (const t of b.teams) {
    if (keys.has(t.key)) out.push(`Two teams use the key "${t.key}".`);
    keys.add(t.key);
  }
  const divIds = new Set(b.league.divisions.map((d) => d.id));
  for (const t of b.teams) if (t.division && divIds.size && !divIds.has(t.division)) out.push(`${t.teamName} is in an unknown division "${t.division}".`);
  for (const c of b.league.conferences) for (const d of c.divisionIds) if (!divIds.has(d)) out.push(`Conference ${c.name} lists an unknown division "${d}".`);
  for (const key of Object.keys(b.rosters)) if (!keys.has(key)) out.push(`A roster belongs to an unknown team "${key}".`);
  for (const w of b.schedule) {
    const seen = new Set<string>();
    for (const g of w.games) {
      for (const side of [g.away, g.home]) {
        if (!keys.has(side)) out.push(`Week ${w.week} has a game for an unknown team "${side}".`);
        if (seen.has(side)) out.push(`Week ${w.week} has two games for the same team.`);
        seen.add(side);
      }
      if (g.away === g.home) out.push(`Week ${w.week} has a team playing itself.`);
    }
  }
  const pickKeys = new Set<string>();
  for (const p of b.picks) {
    if (!keys.has(p.originalTeam)) out.push(`A ${p.season} pick names an unknown original team.`);
    if (!keys.has(p.owner)) out.push(`A ${p.season} pick names an unknown owner.`);
    const k = `${p.season}:${p.round}:${p.originalTeam}`;
    if (pickKeys.has(k)) out.push(`The ${p.season} round ${p.round} pick of one team is listed twice.`);
    pickKeys.add(k);
  }
  for (const c of b.league.commissioners) if (!keys.has(c)) out.push(`A commissioner "${c}" is not a team key.`);
  if (b.league.primaryCommissioner && !keys.has(b.league.primaryCommissioner)) out.push("The primary commissioner is not a team key.");
  if (b.league.teamCount && b.league.teamCount !== b.teams.length) out.push(`The bundle says ${b.league.teamCount} teams but lists ${b.teams.length}.`);
  return [...new Set(out)];
}

/** Stable short hash of a bundle's content (to block importing the same file twice). FNV-1a over the JSON text. */
export function bundleFingerprint(b: LeagueBundle): string {
  const text = JSON.stringify(b);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/**
 * What a closed import run keeps of its uploaded file (a discarded draft, a deleted import): the format, the league's
 * name and season, and row counts. Names, rosters, trade text and pick notes are dropped.
 */
export function closedBundleStub(raw: unknown): {
  format: string | null;
  version: number | null;
  league: { name: string | null; season: number | null };
  removed: { teams: number; rosterRows: number; weeks: number; picks: number; tradeHistory: number };
} {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const league = (b.league && typeof b.league === "object" ? b.league : {}) as Record<string, unknown>;
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const rosters = b.rosters && typeof b.rosters === "object" ? Object.values(b.rosters as Record<string, unknown>) : [];
  return {
    format: typeof b.format === "string" ? b.format : null,
    version: typeof b.version === "number" ? b.version : null,
    league: { name: typeof league.name === "string" ? league.name : null, season: typeof league.season === "number" ? league.season : null },
    removed: { teams: len(b.teams), rosterRows: rosters.reduce((a: number, r) => a + len(r), 0), weeks: len(b.schedule), picks: len(b.picks), tradeHistory: len(b.tradeHistory) },
  };
}
