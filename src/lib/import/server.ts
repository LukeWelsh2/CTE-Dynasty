// League import: database side. Loads the player index, stores a draft (the uploaded bundle), builds the review,
// creates the new league from a reviewed draft, deletes an imported league, and reads the accuracy report.
// Used by the commissioner pages (@/lib/import/actions) and the CLI (scripts/import-league.ts) — no request context.
import crypto from "node:crypto";
import type { ImportRun, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { expandSlots, resolveSettings, withTombstones, type LeagueSettings } from "@/lib/settings/schema";
import { slugify } from "@/lib/utils";
import { getNflState } from "@/lib/nfl/state";
import { isDemoEmail } from "@/lib/site";
import { WAIVER_ORDER_KEY, type WaiverOrderMark } from "@/lib/waivers/logic";
import { ensureDefaultChannels, postSystemMessage } from "@/lib/chat-system";
import { refreshWeekMatchups } from "@/lib/scoreboard";
import { computeStandings } from "@/lib/standings";
import { bundleFingerprint, closedBundleStub, IMPORT_SOURCE, parseBundle, type LeagueBundle } from "@/lib/import/bundle";
import { buildPlayerIndex, type MatchablePlayer, type PlayerIndex } from "@/lib/import/match";
import {
  buildImportPlan,
  defaultResolutions,
  importBlockers,
  resolveLineup,
  resolveRows,
  rosterSummaries,
  SKIP,
  type ImportPlan,
  type ImportResolutions,
  type ResolvedRow,
  type TeamRosterSummary,
} from "@/lib/import/plan";

export { IMPORT_SOURCE };
/** Transaction.type of an imported trade-history line (read-only text, never executed). */
export const TRADE_HISTORY_TYPE = "TRADE_HISTORY";

type Tx = Prisma.TransactionClient;

// ───────── players ─────────

export type IndexedPlayer = MatchablePlayer & { injuryStatus: string | null; status: string | null };

let cache: { at: number; idx: PlayerIndex; players: Map<string, IndexedPlayer> } | null = null;

/** Every player (Sleeper ids) as a match index; cached for a minute. */
export async function loadPlayerIndex(force = false): Promise<{ idx: PlayerIndex; players: Map<string, IndexedPlayer> }> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache;
  const rows = await db.player.findMany({
    select: { id: true, fullName: true, position: true, fantasyPositions: true, team: true, active: true, searchRank: true, injuryStatus: true, status: true },
  });
  const players = new Map(rows.map((r) => [r.id, r]));
  cache = { at: Date.now(), idx: buildPlayerIndex(rows), players };
  return cache;
}

// ───────── drafts ─────────

/** Who is acting on an import run. Being a site admin gives no extra reach (see canAccessRun). */
export interface RunAccess {
  userId: string;
}

export const DEMO_IMPORT_ERROR =
  "Demo accounts can't import a league: their password is public, so anyone could open the import and its invite links. Sign in with your own account and import again.";

/** Why this user may not upload or run an import (a demo account), or null. */
export async function importActorProblem(userId: string): Promise<string | null> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!u) return "Your account no longer exists.";
  return isDemoEmail(u.email) ? DEMO_IMPORT_ERROR : null;
}

/** Store an uploaded bundle as a DRAFT import (validated). */
export async function createImportDraft(raw: unknown, actor: RunAccess & { fromLeagueId: string | null }): Promise<{ ok: true; run: ImportRun } | { ok: false; error: string }> {
  const who = await importActorProblem(actor.userId);
  if (who) return { ok: false, error: who };
  const parsed = parseBundle(raw);
  if (!parsed.ok) return { ok: false, error: parsed.errors.join(" ") };
  const b = parsed.bundle;
  const fingerprint = bundleFingerprint(b);
  // re-uploading the same file reuses its open draft
  const existing = await db.importRun.findFirst({ where: { fingerprint, status: "DRAFT", createdById: actor.userId }, orderBy: { createdAt: "desc" } });
  if (existing) return { ok: true, run: existing };
  const run = await db.importRun.create({
    data: {
      kind: "CBS_BUNDLE",
      status: "DRAFT",
      createdById: actor.userId,
      fromLeagueId: actor.fromLeagueId,
      leagueName: b.league.name,
      season: b.league.season,
      fingerprint,
      bundle: b as unknown as Prisma.InputJsonValue,
    },
  });
  return { ok: true, run };
}

/**
 * Can this user open an import run? A run holds the uploaded file (real names, rosters, trade notes) and, once
 * imported, the league's open invite links (co-commissioner links carry full powers), so access is narrow:
 *  - a run whose league still exists belongs to that league: only its commissioner and co-commissioners;
 *  - any other run (a draft, a discarded draft, a deleted import): only the account that uploaded it.
 * Site admins get no extra reach.
 */
export async function canAccessRun(run: Pick<ImportRun, "createdById" | "leagueId">, actor: RunAccess): Promise<boolean> {
  if (run.leagueId && (await db.league.findUnique({ where: { id: run.leagueId }, select: { id: true } }))) {
    const m = await db.leagueMember.findUnique({ where: { leagueId_userId: { leagueId: run.leagueId, userId: actor.userId } }, select: { role: true } });
    return m?.role === "COMMISSIONER" || m?.role === "CO_COMMISSIONER";
  }
  return run.createdById === actor.userId;
}

/** Can this user delete the league a run created? Only that league's commissioner (not a co-commissioner). */
export async function canDeleteRunLeague(run: Pick<ImportRun, "leagueId" | "status">, actor: RunAccess): Promise<boolean> {
  if (run.status !== "IMPORTED" || !run.leagueId) return false;
  const m = await db.leagueMember.findUnique({ where: { leagueId_userId: { leagueId: run.leagueId, userId: actor.userId } }, select: { role: true } });
  return m?.role === "COMMISSIONER";
}

/** What a closed run (discarded draft, deleted import) keeps of its file: see closedBundleStub. */
export function closedRunBundle(raw: unknown): Prisma.InputJsonValue {
  return closedBundleStub(raw) as unknown as Prisma.InputJsonValue;
}

/** An imported league that still exists for the same file or the same league name + season (blocks a duplicate). */
export async function duplicateOf(run: Pick<ImportRun, "id" | "fingerprint" | "leagueName" | "season">): Promise<ImportRun | null> {
  const others = await db.importRun.findMany({
    where: { id: { not: run.id }, status: "IMPORTED", OR: [{ fingerprint: run.fingerprint }, { leagueName: run.leagueName, season: run.season }] },
    orderBy: { importedAt: "desc" },
  });
  for (const o of others) {
    if (o.leagueId && (await db.league.findUnique({ where: { id: o.leagueId }, select: { id: true } }))) return o;
  }
  return null;
}

export function runBundle(run: Pick<ImportRun, "bundle">): LeagueBundle {
  const parsed = parseBundle(run.bundle);
  if (!parsed.ok) throw new Error(`The stored bundle is no longer valid: ${parsed.errors.join(" ")}`);
  return parsed.bundle;
}

/** Saved resolutions merged over the defaults (unknown keys dropped). */
export function runResolutions(run: Pick<ImportRun, "resolutions">, plan: ImportPlan): ImportResolutions {
  const def = defaultResolutions(plan);
  const saved = (run.resolutions ?? {}) as Partial<ImportResolutions>;
  const keys = new Set(plan.teams.map((t) => t.key));
  const rowIds = new Set(plan.rows.map((r) => r.id));
  return {
    players: Object.fromEntries(Object.entries(saved.players ?? {}).filter(([k, v]) => rowIds.has(k) && typeof v === "string" && v)),
    myTeamKey: saved.myTeamKey && keys.has(saved.myTeamKey) ? saved.myTeamKey : def.myTeamKey,
    fab: { ...def.fab, ...Object.fromEntries(Object.entries(saved.fab ?? {}).filter(([k]) => keys.has(k))) },
    waiver: { ...def.waiver, ...Object.fromEntries(Object.entries(saved.waiver ?? {}).filter(([k]) => keys.has(k))) },
    acceptStandings: !!saved.acceptStandings,
  };
}

export interface ImportReview {
  run: ImportRun;
  bundle: LeagueBundle;
  plan: ImportPlan;
  resolutions: ImportResolutions;
  resolved: ResolvedRow[];
  summaries: TeamRosterSummary[];
  blockers: string[];
  /** players chosen by the commissioner that aren't in the automatic candidates (for display) */
  chosen: Record<string, { id: string; fullName: string; position: string; team: string | null }>;
  /** NFL week now vs the file's current week (the league is pinned to the file's week when they differ) */
  nflWeek: { season: number; week: number };
  duplicate: ImportRun | null;
  /** warnings that don't block (IR players we don't list as injured, …) */
  warnings: string[];
}

/** The full review for a run (with any resolutions passed in, else the saved ones). */
export async function buildReview(run: ImportRun, override?: ImportResolutions): Promise<ImportReview> {
  const bundle = runBundle(run);
  const { idx, players } = await loadPlayerIndex();
  const parsed = parseBundle(bundle);
  const plan = buildImportPlan(bundle, idx, parsed.ok ? parsed.problems : []);
  const resolutions = override ?? runResolutions(run, plan);
  const resolved = resolveRows(plan, resolutions);
  const blockers = importBlockers(plan, resolutions, resolved);
  for (const r of resolved) if (r.playerId && !players.has(r.playerId)) blockers.push(`${r.cbsName}: player id "${r.playerId}" doesn't exist.`);
  const summaries = rosterSummaries(plan, resolved, players);
  const chosen: ImportReview["chosen"] = {};
  for (const r of resolved) {
    const p = r.playerId ? players.get(r.playerId) : null;
    if (p) chosen[r.id] = { id: p.id, fullName: p.fullName, position: p.position, team: p.team };
  }
  const warnings: string[] = [];
  const irNotInjured = resolved.filter((r) => r.section === "IR" && r.playerId && !players.get(r.playerId)?.injuryStatus).length;
  if (irNotInjured) warnings.push(`${irNotInjured} player${irNotInjured === 1 ? " is" : "s are"} on IR in the file but not listed as injured here. They import on IR; the IR rules may ask their managers to activate them.`);
  const nfl = await getNflState();
  const duplicate = run.status === "DRAFT" ? await duplicateOf(run) : null;
  if (duplicate) blockers.unshift(`This league is already imported (${duplicate.leagueName}, ${duplicate.importedAt ? duplicate.importedAt.toISOString().slice(0, 10) : "earlier"}). Delete that import first to import again.`);
  return { run, bundle, plan, resolutions, resolved, summaries, blockers, chosen, nflWeek: { season: nfl.season, week: nfl.week }, duplicate, warnings };
}

// ───────── import ─────────

const COLORS: [string, string][] = [
  ["#1d4ed8", "#f59e0b"],
  ["#b91c1c", "#fbbf24"],
  ["#0f766e", "#facc15"],
  ["#7c3aed", "#f472b6"],
  ["#ca8a04", "#111827"],
  ["#be123c", "#1e293b"],
  ["#15803d", "#f8fafc"],
  ["#9333ea", "#fde047"],
  ["#ea580c", "#1f2937"],
  ["#0369a1", "#f59e0b"],
  ["#4338ca", "#facc15"],
  ["#334155", "#22d3ee"],
  ["#047857", "#fcd34d"],
  ["#a21caf", "#e2e8f0"],
  ["#c2410c", "#0f172a"],
  ["#0e7490", "#fde68a"],
];

/** Team and league codes: 48 random bits, like owner links (a team code claims that team). */
const inviteCode = () => `CTE-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

function parseShortDate(s: string | null | undefined): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec((s ?? "").trim());
  if (!m) return null;
  const y = Number(m[3]!.length === 2 ? `20${m[3]}` : m[3]);
  return new Date(Date.UTC(y, Number(m[1]) - 1, Number(m[2])));
}

/** The bundle week a date falls in (by the schedule's from/to), else 0 (preseason / another season). */
function weekOfDate(bundle: LeagueBundle, iso: string | null): number {
  if (!iso) return 0;
  const d = new Date(iso).getTime();
  for (const w of bundle.schedule) {
    const from = parseShortDate(w.from);
    const to = parseShortDate(w.to);
    if (from && to && d >= from.getTime() && d < to.getTime() + 864e5) return w.week;
  }
  return 0;
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name) || "league";
  let slug = base;
  for (let i = 2; await db.league.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  return slug;
}

async function uniqueLeagueCode(): Promise<string> {
  for (;;) {
    const code = inviteCode();
    if (!(await db.league.findUnique({ where: { inviteCode: code }, select: { id: true } }))) return code;
  }
}

export interface ImportCounts {
  teams: number;
  invites: number;
  rosterSpots: number;
  skipped: number;
  lineupSlots: number;
  matchupsFinal: number;
  matchupsUpcoming: number;
  picks: number;
  picksMoved: number;
  picksToReview: number;
  tradeHistory: number;
  fabKnown: number;
  fabUnknown: number;
  extended: number;
  weekPinned: number | null;
}

export type ImportOutcome = { ok: true; leagueId: string; counts: ImportCounts } | { ok: false; error: string; blockers?: string[] };

/**
 * Create the new league from a reviewed draft. Never touches another league. Writes the ImportRun (counts) and an
 * AuditLog row in the new league (and in the league the import ran from).
 */
export async function executeImport(runId: string, actor: RunAccess & { fromLeagueId: string | null; name?: string }, override?: ImportResolutions): Promise<ImportOutcome> {
  const run = await db.importRun.findUnique({ where: { id: runId } });
  if (!run) return { ok: false, error: "Import not found." };
  if (!(await canAccessRun(run, actor))) return { ok: false, error: "You can't run this import." };
  const who = await importActorProblem(actor.userId);
  if (who) return { ok: false, error: who };
  if (run.status !== "DRAFT") return { ok: false, error: run.status === "IMPORTED" ? "This file was already imported." : "This import was closed. Upload the file again." };
  const review = await buildReview(run, override);
  if (review.blockers.length) return { ok: false, error: review.blockers[0]!, blockers: review.blockers };
  const { bundle, plan, resolutions: res, resolved } = review;
  const settings: LeagueSettings = plan.settings;
  const season = bundle.league.season;
  const week = bundle.league.currentWeek;
  // a fresh NFL week (the stored one can be hours old); when it still differs from the file, the league is pinned to
  // the file's week and the import result says so
  const nfl = await getNflState(true);
  const weekPinned = nfl.season === season && nfl.week === week ? null : week;
  const phase = week > settings.general.regularSeasonWeeks ? "PLAYOFFS" : "REGULAR";
  const slug = await uniqueSlug(bundle.league.name);
  const leagueCode = await uniqueLeagueCode();
  const slots = expandSlots(settings);
  const now = new Date();

  // claim the draft first so a double-submit can't import twice
  const claimed = await db.importRun.updateMany({ where: { id: run.id, status: "DRAFT" }, data: { status: "IMPORTING", resolutions: res as unknown as Prisma.InputJsonValue } });
  if (claimed.count !== 1) return { ok: false, error: "This import is already running." };

  let leagueId: string;
  let counts: ImportCounts;
  try {
    ({ leagueId, counts } = await db.$transaction(
      async (tx) => {
        const league = await tx.league.create({
          data: { slug, name: bundle.league.name, season, phase, weekOverride: weekPinned, settings: withTombstones(settings) as Prisma.InputJsonValue, inviteCode: leagueCode },
        });
        await tx.leagueSettingsHistory.create({
          data: { leagueId: league.id, version: 1, changedById: actor.userId, changes: [] as Prisma.InputJsonValue, snapshot: withTombstones(settings) as Prisma.InputJsonValue, note: "Imported from a league file with the CTE rules preset" },
        });

        // teams
        const teamId = new Map<string, string>();
        for (const [i, t] of plan.teams.entries()) {
          const mine = t.key === res.myTeamKey;
          const fab = res.fab[t.key];
          const known = fab !== null && fab !== undefined;
          const [c1, c2] = COLORS[i % COLORS.length]!;
          const row = await tx.team.create({
            data: {
              leagueId: league.id,
              ownerId: mine ? actor.userId : null,
              name: t.teamName,
              abbrev: t.abbrev,
              division: t.division,
              primaryColor: c1,
              secondaryColor: c2,
              waiverPriority: res.waiver[t.key] ?? i + 1,
              faabBalance: known ? fab! : 0,
              faabUnknown: !known,
              placeholderManager: mine ? null : t.ownerFirstName,
            },
          });
          teamId.set(t.key, row.id);
        }
        const tid = (key: string) => {
          const id = teamId.get(key);
          if (!id) throw new Error(`Unknown team "${key}"`);
          return id;
        };

        // the importing user: manager of their team and commissioner
        await tx.leagueMember.create({ data: { leagueId: league.id, userId: actor.userId, role: "COMMISSIONER", teamId: tid(res.myTeamKey!) } });
        // cancel the importer's unused password reset links: one made before the import (e.g. by a demo league's
        // commissioner) must never sign anyone in as this league's commissioner (same as revokeResetLinks in
        // @/lib/auth/reset, which the CLI can't import)
        await tx.passwordResetToken.deleteMany({ where: { userId: actor.userId, usedAt: null } });

        // one invite per other team (the file's other commissioners join as co-commissioners)
        let invites = 0;
        for (const t of plan.teams) {
          if (t.key === res.myTeamKey) continue;
          await tx.invite.create({ data: { leagueId: league.id, code: inviteCode(), teamId: tid(t.key), role: t.commissioner ? "CO_COMMISSIONER" : "MANAGER", createdById: actor.userId } });
          invites++;
        }

        // rosters (IR → IR, everyone else active), contracts and the extended flag
        const kept = resolved.filter((r) => r.playerId);
        await tx.rosterSpot.createMany({
          data: kept.map((r) => ({
            leagueId: league.id,
            teamId: tid(r.teamKey),
            playerId: r.playerId!,
            status: r.section === "IR" ? "IR" : "ACTIVE",
            salary: Math.max(0, Math.round(r.salary)),
            contractYears: Math.max(1, r.contractYears ?? 1),
            acquiredVia: "COMMISSIONER" as const,
            acquiredAt: now,
            notes: r.extended ? "Imported from the old site · Extended" : "Imported from the old site",
          })),
        });
        const extended = kept.filter((r) => r.extended);
        if (extended.length) {
          await tx.transaction.createMany({
            data: extended.map((r) => ({
              leagueId: league.id,
              season,
              week: 0,
              type: "CONTRACT",
              teamId: tid(r.teamKey),
              playerId: r.playerId!,
              salary: Math.round(r.salary),
              description: `Contract extended before the move (imported): $${Math.round(r.salary)}, ${r.contractYears ?? 1} year${(r.contractYears ?? 1) === 1 ? "" : "s"} left`,
              details: { kind: "EXTENSION", imported: "CBS" } as Prisma.InputJsonValue,
              createdById: actor.userId,
              createdAt: new Date(Date.UTC(season, 7, 1, 16)),
            })),
          });
        }

        // this week's lineups: ACTIVE → starters (the extra RB / WR / TE → FLEX)
        let lineupSlots = 0;
        for (const t of plan.teams) {
          const rows = kept.filter((r) => r.teamKey === t.key && r.section === "ACTIVE");
          const lu = resolveLineup(rows.map((r) => ({ id: r.id, pos: r.pos, cbsSlot: r.cbsSlot })), settings);
          const byRow = new Map(rows.map((r) => [r.id, r.playerId!]));
          const data = slots.map((s) => {
            const a = lu.assignments.find((x) => x.slot === s.key && x.slotIndex === s.index);
            return { leagueId: league.id, teamId: tid(t.key), season, week, slot: s.key, slotIndex: s.index, playerId: a ? (byRow.get(a.rowId) ?? null) : null };
          });
          await tx.lineupSlot.createMany({ data });
          lineupSlots += data.filter((d) => d.playerId).length;
        }

        // schedule: final weeks locked with the stored scores, upcoming weeks scheduled
        let matchupsFinal = 0;
        let matchupsUpcoming = 0;
        for (const w of bundle.schedule) {
          if (w.playoff || !w.games.length) continue;
          const final = w.games.every((g) => g.score);
          await tx.matchup.createMany({
            data: w.games.map((g) => {
              const home = tid(g.home);
              const away = tid(g.away);
              if (!final) return { leagueId: league.id, season, week: w.week, homeTeamId: home, awayTeamId: away, status: "UPCOMING" };
              const [as, hs] = g.score!;
              return {
                leagueId: league.id,
                season,
                week: w.week,
                homeTeamId: home,
                awayTeamId: away,
                homeScore: hs,
                awayScore: as,
                homeProjected: hs,
                awayProjected: as,
                homeWinProb: hs > as ? 1 : hs < as ? 0 : 0.5,
                status: "FINAL",
                winnerTeamId: hs > as ? home : hs < as ? away : null,
                locked: true,
                source: IMPORT_SOURCE,
              };
            }),
          });
          if (final) matchupsFinal += w.games.length;
          else matchupsUpcoming += w.games.length;
        }

        // rookie picks with owners, conditions and notes
        await tx.draftPick.createMany({
          data: plan.picks.map((p) => ({
            leagueId: league.id,
            season: p.season,
            round: p.round,
            originalTeamId: tid(p.originalTeam),
            ownerTeamId: tid(p.owner),
            note: p.note || null,
            conditional: p.conditional,
            needsReview: p.needsReview,
          })),
        });

        // trade history: read-only text entries
        const trades = plan.trades;
        if (trades.length) {
          await tx.transaction.createMany({
            data: trades.map((h, i) => ({
              leagueId: league.id,
              season: h.season,
              week: h.season === season ? weekOfDate(bundle, h.date) : 0,
              type: TRADE_HISTORY_TYPE,
              teamId: h.fromKey ? tid(h.fromKey) : null,
              relatedTeamId: h.toKey ? tid(h.toKey) : null,
              description: h.text,
              details: { source: "CBS", section: h.section, imported: true, order: i, dated: !!h.date } as Prisma.InputJsonValue,
              createdById: actor.userId,
              // undated lines sort after the dated ones of their season; equal dates keep the file's order
              createdAt: new Date((h.date ? new Date(h.date).getTime() : Date.UTC(h.season, 11, 31)) + i * 1000),
            })),
          });
        }

        // FAB: the season budget, then what was spent at CBS (unknown = held at $0 until a commissioner sets it)
        let fabKnown = 0;
        let fabUnknown = 0;
        for (const t of plan.teams) {
          const id = tid(t.key);
          const fab = res.fab[t.key];
          const known = fab !== null && fab !== undefined;
          const rows: Prisma.FaabLedgerCreateManyInput[] = [{ leagueId: league.id, teamId: id, season, amount: plan.fab.budget, reason: "SEASON_START", createdAt: new Date(Date.UTC(season, 7, 1, 16)) }];
          const adj = known ? fab! - plan.fab.budget : -plan.fab.budget;
          if (adj !== 0) rows.push({ leagueId: league.id, teamId: id, season, amount: adj, reason: "IMPORT", refType: known ? "cbs-spent" : "cbs-unknown" });
          await tx.faabLedger.createMany({ data: rows });
          if (known) fabKnown++;
          else fabUnknown++;
        }

        // the waiver order from the file holds for the rest of the imported week: the weekly reset (record, then
        // points) starts with the next league week instead of overwriting CBS's order at the first run
        const keep: WaiverOrderMark = { season, week, source: "import" };
        await tx.keyValue.upsert({ where: { key: WAIVER_ORDER_KEY(league.id) }, create: { key: WAIVER_ORDER_KEY(league.id), value: keep as unknown as Prisma.InputJsonValue }, update: { value: keep as unknown as Prisma.InputJsonValue } });

        const counts: ImportCounts = {
          teams: plan.teams.length,
          invites,
          rosterSpots: kept.length,
          skipped: resolved.filter((r) => r.skipped).length,
          lineupSlots,
          matchupsFinal,
          matchupsUpcoming,
          picks: plan.picks.length,
          picksMoved: plan.picks.filter((p) => p.owner !== p.originalTeam).length,
          picksToReview: plan.picks.filter((p) => p.needsReview).length,
          tradeHistory: trades.length,
          fabKnown,
          fabUnknown,
          extended: extended.length,
          weekPinned,
        };
        await tx.importRun.update({
          where: { id: run.id },
          data: { status: "IMPORTED", leagueId: league.id, counts: { ...counts, teamIds: Object.fromEntries(teamId) } as unknown as Prisma.InputJsonValue, importedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            leagueId: league.id,
            actorId: actor.userId,
            action: "league.import",
            targetType: "import",
            targetId: run.id,
            details: { summary: `Imported ${bundle.league.name} from a league file`, ...counts } as unknown as Prisma.InputJsonValue,
          },
        });
        if (actor.fromLeagueId) {
          // the league the importer was in (often the demo league, whose members may read its action log): no name
          await tx.auditLog.create({
            data: {
              leagueId: actor.fromLeagueId,
              actorId: actor.userId,
              action: "league.import",
              targetType: "import",
              targetId: run.id,
              details: { summary: "Imported a league file into a new league" } as Prisma.InputJsonValue,
            },
          });
        }
        return { leagueId: league.id, counts };
      },
      { timeout: 120_000, maxWait: 20_000 },
    ));
  } catch (e) {
    await db.importRun.updateMany({ where: { id: run.id, status: "IMPORTING" }, data: { status: "DRAFT" } });
    return { ok: false, error: `The import failed and nothing was saved: ${(e as Error).message}` };
  }

  // after the commit: chat channels, this week's projections and the playoff odds (failures here don't undo the import)
  await ensureDefaultChannels(leagueId).catch(() => null);
  const s = resolveSettings((await db.league.findUniqueOrThrow({ where: { id: leagueId } })).settings);
  for (const w of [week, week + 1]) await refreshWeekMatchups(leagueId, season, w, s).catch((e) => console.error("[import] refresh week", w, e));
  await postSystemMessage(leagueId, `${bundle.league.name} moved to CTE Dynasty: standings, rosters, contracts, the schedule, rookie picks and trade history were imported from the old site.`, { channel: "general" }).catch(() => null);
  await leaveDemoLeagues(actor.userId).catch((e) => console.error("[import] leave demo league", e));
  return { ok: true, leagueId, counts };
}

/**
 * After an import the importer leaves any demo league they joined through an owner sign-up link (a co-commissioner
 * without a team in a league whose commissioner is a demo account). Demo passwords are shared with testers, so the
 * new commissioner's account keeps no ties to that league. Returns how many memberships were removed.
 */
export async function leaveDemoLeagues(userId: string): Promise<number> {
  const rows = await db.leagueMember.findMany({ where: { userId, role: "CO_COMMISSIONER", teamId: null }, select: { id: true, leagueId: true } });
  if (!rows.length) return 0;
  const heads = await db.leagueMember.findMany({ where: { leagueId: { in: rows.map((r) => r.leagueId) }, role: "COMMISSIONER" }, select: { leagueId: true, user: { select: { email: true } } } });
  const demoLeagues = new Set(heads.filter((h) => isDemoEmail(h.user.email)).map((h) => h.leagueId));
  const leave = rows.filter((r) => demoLeagues.has(r.leagueId));
  for (const r of leave) {
    await db.$transaction([
      db.leagueMember.delete({ where: { id: r.id } }),
      db.auditLog.create({ data: { leagueId: r.leagueId, actorId: userId, action: "league.import_left_demo", targetType: "member", targetId: r.id, details: { summary: "Left this league after importing their own league" } } }),
      db.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
    ]);
  }
  return leave.length;
}

/** Compute the imported league's playoff odds (with the week-by-week history). Slow-ish: run after the import. */
export async function warmImportedLeague(leagueId: string): Promise<void> {
  const { computePlayoffOdds } = await import("@/lib/sim/playoff-odds");
  await computePlayoffOdds(leagueId, { backfill: true, notify: false }).catch((e) => console.error("[import] playoff odds", e));
}

// ───────── delete ─────────

export interface DeleteScope {
  teams: number;
  members: number;
  invites: number;
  rosterSpots: number;
  matchups: number;
  picks: number;
  transactions: number;
  trades: number;
  chatMessages: number;
}

export async function deleteScope(leagueId: string): Promise<DeleteScope> {
  const [teams, members, invites, rosterSpots, matchups, picks, transactions, trades, chatMessages] = await Promise.all([
    db.team.count({ where: { leagueId } }),
    db.leagueMember.count({ where: { leagueId } }),
    db.invite.count({ where: { leagueId } }),
    db.rosterSpot.count({ where: { leagueId } }),
    db.matchup.count({ where: { leagueId } }),
    db.draftPick.count({ where: { leagueId } }),
    db.transaction.count({ where: { leagueId } }),
    db.trade.count({ where: { leagueId } }),
    db.chatMessage.count({ where: { channel: { leagueId } } }),
  ]);
  return { teams, members, invites, rosterSpots, matchups, picks, transactions, trades, chatMessages };
}

/**
 * Delete a league created by an import, with everything in it (accounts are kept: members only lose access).
 * Only the league named by an IMPORTED run can be deleted this way.
 */
export async function deleteImportedLeague(runId: string, actor: RunAccess & { auditLeagueId: string | null }): Promise<{ ok: true; scope: DeleteScope; name: string } | { ok: false; error: string }> {
  const run = await db.importRun.findUnique({ where: { id: runId } });
  if (!run || run.status !== "IMPORTED" || !run.leagueId) return { ok: false, error: "That import has no league to delete." };
  const leagueId = run.leagueId;
  if (!(await canDeleteRunLeague(run, actor))) return { ok: false, error: "Only the imported league's commissioner can delete it." };
  const league = await db.league.findUnique({ where: { id: leagueId }, select: { id: true, name: true } });
  const scope = await deleteScope(leagueId);
  await db.$transaction(
    async (tx: Tx) => {
      // rows that hold the league id without a foreign key
      await tx.tradeBlockEntry.deleteMany({ where: { leagueId } });
      await tx.watchlistEntry.deleteMany({ where: { leagueId } });
      // the league's sent emails (addresses, invite links, recaps): deleted, not kept with the league link cleared
      await tx.emailLog.deleteMany({ where: { leagueId } });
      // league-keyed settings rows (waivers:order-reset:<id>, waivers:last:<id>, playoff-bracket:<id>:<season>, …)
      await tx.keyValue.deleteMany({ where: { OR: [{ key: WAIVER_ORDER_KEY(leagueId) }, { key: { contains: `:${leagueId}` } }] } });
      if (league) await tx.league.delete({ where: { id: leagueId } });
      // the uploaded file goes too (real names, rosters, trade text): the run keeps only its counts
      const kept = { ...((run.counts ?? {}) as Record<string, unknown>) };
      delete kept.teamIds;
      await tx.importRun.update({
        where: { id: run.id },
        data: { status: "DELETED", deletedAt: new Date(), deletedById: actor.userId, bundle: closedRunBundle(run.bundle), resolutions: {}, counts: { ...kept, deleted: scope } as unknown as Prisma.InputJsonValue },
      });
      if (actor.auditLeagueId && actor.auditLeagueId !== leagueId) {
        await tx.auditLog.create({
          data: { leagueId: actor.auditLeagueId, actorId: actor.userId, action: "league.import_delete", targetType: "import", targetId: run.id, details: { summary: "Deleted an imported league", ...scope } as unknown as Prisma.InputJsonValue },
        });
      }
    },
    { timeout: 60_000 },
  );
  return { ok: true, scope, name: league?.name ?? run.leagueName };
}

// ───────── accuracy report ─────────

export interface AccuracyReport {
  run: ImportRun;
  bundle: LeagueBundle;
  standings: {
    teamId: string;
    key: string;
    name: string;
    app: { w: number; l: number; t: number; pf: number; pa: number };
    cbs: { w: number; l: number; t: number; pf: number; pa: number } | null;
    recordOk: boolean;
    pointsOk: boolean;
  }[];
  rosters: { teamId: string; key: string; name: string; app: { active: number; ir: number; total: number; salary: number }; cbs: { active: number; ir: number; total: number; salary: number }; ok: boolean }[];
  picks: { id: string; season: number; round: number; originalTeam: string; owner: string; note: string | null; conditional: boolean }[];
  picksUnresolved: string[];
  fabUnknown: { teamId: string; name: string }[];
}

/** The imported league's numbers against the file it came from. Null when the league wasn't imported. */
export async function accuracyReport(leagueId: string, settings: LeagueSettings): Promise<AccuracyReport | null> {
  const run = await db.importRun.findFirst({ where: { leagueId, status: "IMPORTED" }, orderBy: { importedAt: "desc" } });
  if (!run) return null;
  const bundle = runBundle(run);
  const league = await db.league.findUniqueOrThrow({ where: { id: leagueId } });
  const plan = buildImportPlan(bundle, (await loadPlayerIndex()).idx);
  const [teams, spots, picks, standings] = await Promise.all([
    db.team.findMany({ where: { leagueId } }),
    db.rosterSpot.findMany({ where: { leagueId }, select: { teamId: true, status: true, salary: true } }),
    db.draftPick.findMany({ where: { leagueId, needsReview: true, playerId: null }, orderBy: [{ season: "asc" }, { round: "asc" }] }),
    computeStandings(leagueId, league.season, settings, { throughWeek: Math.max(...bundle.schedule.filter((w) => w.games.length && w.games.every((g) => g.score)).map((w) => w.week), 0) || undefined }),
  ]);
  // file team key → team id, as saved by the import (older runs: by team name)
  const saved = ((run.counts ?? {}) as { teamIds?: Record<string, string> }).teamIds ?? {};
  const byName = new Map(teams.map((t) => [t.name, t]));
  const keyOf = new Map<string, string>();
  for (const t of plan.teams) {
    const id = saved[t.key] ?? byName.get(t.teamName)?.id;
    if (id && teams.some((x) => x.id === id)) keyOf.set(id, t.key);
  }
  const teamOfKey = new Map([...keyOf.entries()].map(([id, k]) => [k, id]));
  const nameOf = new Map(teams.map((t) => [t.id, t.name]));
  const check = new Map(plan.standings.map((s) => [s.key, s]));
  const out: AccuracyReport["standings"] = standings.map((r) => {
    const key = keyOf.get(r.team.id) ?? "";
    const cbs = check.get(key)?.bundle ?? null;
    const app = { w: r.wins, l: r.losses, t: r.ties, pf: Math.round(r.pointsFor * 100) / 100, pa: Math.round(r.pointsAgainst * 100) / 100 };
    return {
      teamId: r.team.id,
      key,
      name: r.team.name,
      app,
      cbs,
      recordOk: !!cbs && cbs.w === app.w && cbs.l === app.l && cbs.t === app.t,
      pointsOk: !!cbs && Math.abs(cbs.pf - app.pf) <= 0.6 && Math.abs(cbs.pa - app.pa) <= 0.6,
    };
  });
  const rosters: AccuracyReport["rosters"] = plan.teams.map((t) => {
    const id = teamOfKey.get(t.key) ?? "";
    const rows = bundle.rosters[t.key] ?? [];
    const mine = spots.filter((s) => s.teamId === id);
    const cbs = { active: rows.filter((r) => r.section !== "IR").length, ir: rows.filter((r) => r.section === "IR").length, total: rows.length, salary: Math.round(rows.reduce((a, r) => a + r.salary, 0)) };
    const app = { active: mine.filter((s) => s.status !== "IR").length, ir: mine.filter((s) => s.status === "IR").length, total: mine.length, salary: mine.reduce((a, s) => a + s.salary, 0) };
    return { teamId: id, key: t.key, name: nameOf.get(id) ?? t.teamName, app, cbs, ok: app.total === cbs.total && app.ir === cbs.ir && app.salary === cbs.salary };
  });
  return {
    run,
    bundle,
    standings: out,
    rosters,
    picks: picks.map((p) => ({ id: p.id, season: p.season, round: p.round, originalTeam: nameOf.get(p.originalTeamId) ?? "?", owner: nameOf.get(p.ownerTeamId) ?? "?", note: p.note, conditional: p.conditional })),
    picksUnresolved: bundle.picksUnresolved,
    fabUnknown: teams.filter((t) => t.faabUnknown).map((t) => ({ teamId: t.id, name: t.name })),
  };
}

/** The import that created a league (for the league's own pages), or null. */
export async function importRunForLeague(leagueId: string): Promise<ImportRun | null> {
  return db.importRun.findFirst({ where: { leagueId, status: "IMPORTED" }, orderBy: { importedAt: "desc" } });
}

/** Skip marker for resolutions (re-exported for the client form). */
export { SKIP };
