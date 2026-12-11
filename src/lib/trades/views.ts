// Display models for trades: teams, assets with player / pick details, votes, and the valuation
// (live for open trades, the stored snapshot for completed ones). Batched for lists.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueSettings } from "@/lib/settings/schema";
import { getLeagueValues } from "@/lib/value/context";
import type { ValueComponent } from "@/lib/value/model";
import { buildEvalPreload, evaluateTradeInput, type TradeAssetDetail, type TradePreview, type ValuationSnapshot } from "@/lib/trades/evaluate";
import { assetKey, tradeWindow, voteTally, type AssetRef } from "@/lib/trades/rules";
import { deadlineLabel, tradingReopens, type TradeReopen } from "@/lib/trades/format";
import { tradeTerms } from "@/lib/trades/execute";
import { record } from "@/lib/utils";
import { computeStandings } from "@/lib/standings";
import { managerFirstName, TEAM_MANAGER_SELECT } from "@/lib/manager-label";

export const tradeViewInclude = {
  teams: { include: { team: { select: { id: true, name: true, abbrev: true, logoUrl: true, primaryColor: true, secondaryColor: true, ...TEAM_MANAGER_SELECT } } } },
  assets: true,
  votes: { include: { team: { select: { name: true } } } },
  counters: { select: { id: true, status: true, createdAt: true } },
} satisfies Prisma.TradeInclude;

export type TradeRow = Prisma.TradeGetPayload<{ include: typeof tradeViewInclude }>;

export interface TradeTeamView {
  teamId: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  managerName: string | null;
  /** the manager's first name in front of the team name ("Avery - Gridiron Gang"; today's manager); null = none */
  manager: string | null;
  record: string | null;
  accepted: boolean;
  respondedAt: Date | null;
  drops: { id: string; fullName: string; position: string; team: string | null }[];
}

export interface TradeAssetView extends TradeAssetDetail {
  id: string;
  /** headshot id for the player row */
  espnId?: string | null;
  /** the player's fantasy team today (null = not on a roster) */
  holder?: { teamId: string; name: string } | null;
}

export interface TradeView {
  id: string;
  status: TradeRow["status"];
  season: number;
  week: number;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date | null;
  acceptedAt: Date | null;
  reviewEndsAt: Date | null;
  completedAt: Date | null;
  message: string | null;
  proposerTeamId: string;
  parentTradeId: string | null;
  counters: { id: string; status: string; createdAt: Date }[];
  resolutionNote: string | null;
  resolvedById: string | null;
  teams: TradeTeamView[];
  assets: TradeAssetView[];
  votes: { approve: number; veto: number; required: number; mine: string | null; list: { teamId: string; teamName: string; vote: string }[] };
  evaluation: TradePreview | null;
  evaluationSource: "live" | "snapshot" | null;
}

export async function loadTradeViews(
  leagueId: string,
  rows: TradeRow[],
  opts: { settings: LeagueSettings; season: number; viewerTeamId?: string | null; withEvaluation?: boolean },
): Promise<TradeView[]> {
  if (!rows.length) return [];
  const values = await getLeagueValues(leagueId);
  const pickIds = rows.flatMap((r) => r.assets.filter((a) => a.pickId).map((a) => a.pickId!));
  const dropIds = [...new Set(rows.flatMap((r) => r.teams.flatMap((t) => t.dropPlayerIds)))];
  const assetPlayerIds = [...new Set(rows.flatMap((r) => r.assets.filter((a) => a.playerId).map((a) => a.playerId!)))];
  const [pre, dropPlayers, standings, assetPlayers, holders, pickRows] = await Promise.all([
    buildEvalPreload(leagueId, values.season, pickIds),
    dropIds.length ? db.player.findMany({ where: { id: { in: dropIds } }, select: { id: true, fullName: true, position: true, team: true } }) : Promise.resolve([]),
    computeStandings(leagueId, opts.season, opts.settings),
    assetPlayerIds.length
      ? db.player.findMany({ where: { id: { in: assetPlayerIds } }, select: { id: true, fullName: true, position: true, team: true, injuryStatus: true, age: true, yearsExp: true, espnId: true } })
      : Promise.resolve([]),
    assetPlayerIds.length
      ? db.rosterSpot.findMany({ where: { leagueId, playerId: { in: assetPlayerIds } }, select: { playerId: true, teamId: true, team: { select: { name: true } } } })
      : Promise.resolve([]),
    pickIds.length
      ? db.draftPick.findMany({ where: { leagueId, id: { in: [...new Set(pickIds)] } }, select: { id: true, season: true, round: true, pickInRound: true, originalTeamId: true, originalTeam: { select: { name: true } }, player: { select: { id: true, fullName: true, position: true } } } })
      : Promise.resolve([]),
  ]);
  const dropBy = new Map(dropPlayers.map((p) => [p.id, p]));
  const playerBy = new Map(assetPlayers.map((p) => [p.id, p]));
  const holderBy = new Map(holders.map((h) => [h.playerId, { teamId: h.teamId, name: h.team.name }]));
  const pickBy = new Map(pickRows.map((p) => [p.id, p]));
  const recBy = new Map(standings.map((s) => [s.team.id, record(s.wins, s.losses, s.ties)]));

  const views: TradeView[] = [];
  for (const r of rows) {
    const retention = tradeTerms(r.valuation).retention ?? {};
    const refs = r.assets.map((a) => ({
      type: a.type as AssetRef["type"],
      playerId: a.playerId,
      pickId: a.pickId,
      faabAmount: a.faabAmount,
      fromTeamId: a.fromTeamId,
      toTeamId: a.toTeamId,
      salary: a.salary,
      contractYears: a.contractYears,
      label: a.label,
      retainPercent: a.playerId ? retention[a.playerId] ?? null : null,
    }));
    const settled = r.status === "COMPLETED" || r.status === "REVERSED";
    const snap = (r.valuation ?? null) as (ValuationSnapshot & { teams?: ValuationSnapshot["teams"] }) | null;
    let evaluation: TradePreview | null = null;
    let source: TradeView["evaluationSource"] = null;
    if (opts.withEvaluation !== false) {
      evaluation = await evaluateTradeInput(
        leagueId,
        { teamIds: r.teams.map((t) => t.teamId), assets: refs, drops: Object.fromEntries(r.teams.map((t) => [t.teamId, t.dropPlayerIds])), mode: "auto", useSnapshots: settled || r.status === "VETOED", withImpact: !settled },
        values,
        pre,
      );
      source = "live";
      if (settled && snap?.teams?.length) {
        const byKey = new Map(snap.assets.map((a) => [a.key, a]));
        for (const a of evaluation.assets) {
          const s = byKey.get(a.key);
          if (s) {
            a.value = s.value;
            a.components = s.components.map((c) => ({ key: c.key, label: c.label, value: c.value, note: c.note ?? undefined }) as ValueComponent);
          }
        }
        evaluation.teams = snap.teams.map((t) => ({ teamId: t.teamId, name: t.name, outlook: t.outlook, received: t.received, receivedRaw: t.receivedRaw, sent: t.sent, net: t.net, consolidation: t.consolidation, cap: t.cap ?? undefined, roster: t.roster ?? undefined }));
        evaluation.fairness = snap.fairness;
        evaluation.verdict = snap.verdict;
        evaluation.verdictTone = snap.verdictTone;
        evaluation.favoredTeamId = snap.favoredTeamId;
        evaluation.warnings = [];
        source = "snapshot";
      } else if (settled) evaluation.warnings = [];
      // closed offers: rule warnings (deadline, cap) no longer apply
      if (!["PROPOSED", "ACCEPTED"].includes(r.status)) evaluation.warnings = [];
    }
    const assetByKey = new Map((evaluation?.assets ?? []).map((a) => [a.key, a]));
    const assets: TradeAssetView[] = r.assets.map((a) => {
      const key = a.type === "FAAB" ? `F:${a.fromTeamId}>${a.toTeamId}` : assetKey({ type: a.type as AssetRef["type"], playerId: a.playerId, pickId: a.pickId, fromTeamId: a.fromTeamId });
      const d = assetByKey.get(key);
      const pl = a.playerId ? playerBy.get(a.playerId) : undefined;
      const pk = a.pickId ? pickBy.get(a.pickId) : undefined;
      return {
        id: a.id,
        key,
        type: a.type as AssetRef["type"],
        label: a.label ?? d?.label ?? "Asset",
        fromTeamId: a.fromTeamId,
        toTeamId: a.toTeamId,
        value: d?.value ?? 0,
        components: d?.components ?? [],
        notes: d?.notes ?? [],
        salary: a.salary ?? d?.salary ?? null,
        contractYears: a.contractYears ?? d?.contractYears ?? null,
        capHit: d?.capHit,
        player: d?.player ?? (pl ? { id: pl.id, fullName: pl.fullName, position: pl.position, team: pl.team, injuryStatus: pl.injuryStatus, age: pl.age, yearsExp: pl.yearsExp } : undefined),
        seasonPoints: d?.seasonPoints,
        ppg: d?.ppg,
        rosPoints: d?.rosPoints,
        isRookieContract: d?.isRookieContract,
        pick:
          d?.pick ??
          (pk
            ? {
                id: pk.id,
                season: pk.season,
                round: pk.round,
                pickInRound: pk.pickInRound,
                originalTeamId: pk.originalTeamId,
                originalTeamName: pk.originalTeam.name,
                slotLabel: pk.pickInRound ? `${pk.round}.${String(pk.pickInRound).padStart(2, "0")}` : `Round ${pk.round}`,
                usedBy: pk.player,
              }
            : undefined),
        faabAmount: a.faabAmount ?? undefined,
        retainPercent: a.playerId ? retention[a.playerId] || undefined : undefined,
        espnId: pl?.espnId ?? null,
        holder: a.playerId ? holderBy.get(a.playerId) ?? null : undefined,
      };
    });
    const tally = voteTally(r.votes, opts.settings.trades.vetoVotesRequired);
    views.push({
      id: r.id,
      status: r.status,
      season: r.season,
      week: r.week,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      expiresAt: r.expiresAt,
      acceptedAt: r.acceptedAt,
      reviewEndsAt: r.reviewEndsAt,
      completedAt: r.completedAt,
      message: r.message,
      proposerTeamId: r.proposerTeamId,
      parentTradeId: r.parentTradeId,
      counters: r.counters,
      resolutionNote: r.resolutionNote,
      resolvedById: r.resolvedById,
      teams: [...r.teams]
        .sort((a, b) => (a.teamId === r.proposerTeamId ? -1 : b.teamId === r.proposerTeamId ? 1 : 0))
        .map((t) => ({
          teamId: t.teamId,
          name: t.team.name,
          abbrev: t.team.abbrev,
          logoUrl: t.team.logoUrl,
          primaryColor: t.team.primaryColor,
          secondaryColor: t.team.secondaryColor,
          managerName: t.team.owner?.name ?? null,
          manager: managerFirstName(t.team),
          record: recBy.get(t.teamId) ?? null,
          accepted: t.accepted,
          respondedAt: t.respondedAt,
          drops: t.dropPlayerIds.map((id) => dropBy.get(id)).filter((p): p is NonNullable<typeof p> => !!p),
        })),
      assets,
      votes: {
        approve: tally.approve,
        veto: tally.veto,
        required: tally.required,
        mine: opts.viewerTeamId ? r.votes.find((v) => v.teamId === opts.viewerTeamId)?.vote ?? null : null,
        list: r.votes.map((v) => ({ teamId: v.teamId, teamName: v.team.name, vote: v.vote })),
      },
      evaluation,
      evaluationSource: source,
    });
  }
  return views;
}

/** Can this viewer see the trade? Private offers are visible to the teams involved and commissioners. */
export function canViewTrade(t: { status: string; teams: { teamId: string }[] }, viewer: { teamId: string | null; isCommish: boolean }): boolean {
  if (viewer.isCommish) return true;
  if (viewer.teamId && t.teams.some((x) => x.teamId === viewer.teamId)) return true;
  return ["ACCEPTED", "COMPLETED", "VETOED", "REVERSED"].includes(t.status);
}

// ───────────────────────────── Trade window (header line, tiles, sheets) ─────────────────────────────

export interface TradeWindowInfo {
  open: boolean;
  /** why it is closed (tradeWindow reason), null when open */
  reason: string | null;
  /** tradeWindow note while open ("Trade deadline: end of week 11 (2 weeks left).") */
  note: string | null;
  deadlineWeek: number | null;
  /** "End of Week 11" */
  deadlineLabel: string | null;
  /** kickoff of the deadline week's last game (the moment trading closes) */
  deadlineAt: Date | null;
  /** when trading opens again (null while open) */
  reopen: TradeReopen | null;
  /** the hub header's line 2: "Trading open · deadline end of Week 11" / "Trading closed · reopens after Week 17" */
  line: string;
}

/** Trade window facts for the Moves header, the Trades tiles and the rules / closed sheets (one small query). */
export async function loadTradeWindowInfo(ctx: { settings: LeagueSettings; season: number; week: number; league: { phase: string } }): Promise<TradeWindowInfo> {
  const s = ctx.settings;
  const w = tradeWindow(s, ctx.league.phase, ctx.week);
  const deadlineWeek = s.trades.enabled && s.trades.deadlineWeek ? s.trades.deadlineWeek : null;
  const game = deadlineWeek
    ? await db.nflGame.findFirst({ where: { season: ctx.season, week: deadlineWeek, seasonType: "REG" }, orderBy: { startTime: "desc" }, select: { startTime: true } })
    : null;
  const reopen = w.open ? null : tradingReopens(s, ctx.league.phase, ctx.week, ctx.season);
  const line = w.open
    ? deadlineWeek && ctx.league.phase === "REGULAR"
      ? `Trading open \u00b7 deadline end of Week ${deadlineWeek}`
      : "Trading open"
    : `Trading closed${reopen ? ` \u00b7 ${reopen.short}` : ""}`;
  return { open: w.open, reason: w.reason, note: w.note, deadlineWeek, deadlineLabel: deadlineWeek ? deadlineLabel(s) : null, deadlineAt: game?.startTime ?? null, reopen, line };
}

// ───────────────────────────── Trades segment: your block + shop your bench ─────────────────────────────

export interface ShopPlayer {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
  injuryStatus: string | null;
  espnId: string | null;
  salary: number;
  contractYears: number;
  isRookieContract: boolean;
}

/**
 * The team's bench (active players not in its lineup for the current week, or the latest earlier week that has a
 * lineup; read-only, it never builds a lineup), highest salary first. `lineupKnown` false = no lineup yet this season,
 * so every active player is listed.
 */
export async function loadShopBench(leagueId: string, teamId: string, season: number, week: number): Promise<{ players: ShopPlayer[]; lineupKnown: boolean }> {
  const [spots, last] = await Promise.all([
    db.rosterSpot.findMany({
      where: { leagueId, teamId, status: "ACTIVE" },
      select: { salary: true, contractYears: true, isRookieContract: true, player: { select: { id: true, fullName: true, position: true, team: true, injuryStatus: true, espnId: true } } },
    }),
    db.lineupSlot.findFirst({ where: { teamId, season, week: { lte: week } }, orderBy: { week: "desc" }, select: { week: true } }),
  ]);
  const starters = last
    ? new Set((await db.lineupSlot.findMany({ where: { teamId, season, week: last.week, playerId: { not: null } }, select: { playerId: true } })).map((s) => s.playerId!))
    : null;
  const players = spots
    .filter((s) => !starters || !starters.has(s.player.id))
    .map((s) => ({ ...s.player, salary: s.salary, contractYears: s.contractYears, isRookieContract: s.isRookieContract }))
    .sort((a, b) => b.salary - a.salary || a.fullName.localeCompare(b.fullName));
  return { players, lineupKnown: !!starters };
}

export type BlockItem =
  | { kind: "player"; id: string; note: string | null; player: ShopPlayer }
  | { kind: "pick"; id: string; note: string | null; pick: { id: string; season: number; round: number; pickInRound: number | null; originalTeamId: string; originalTeamName: string } }
  | { kind: "seeking"; id: string; note: string | null; position: string | null };

/** The team's trade block entries whose asset is still on the team (what other managers see on /trades/block). */
export async function loadMyBlock(leagueId: string, teamId: string): Promise<BlockItem[]> {
  const entries = await db.tradeBlockEntry.findMany({ where: { leagueId, teamId }, orderBy: { createdAt: "desc" } });
  if (!entries.length) return [];
  const playerIds = entries.filter((e) => e.kind !== "SEEKING" && e.playerId).map((e) => e.playerId!);
  const pickIds = entries.filter((e) => e.kind !== "SEEKING" && e.pickId).map((e) => e.pickId!);
  const [spots, picks] = await Promise.all([
    playerIds.length
      ? db.rosterSpot.findMany({
          where: { leagueId, teamId, playerId: { in: playerIds } },
          select: { salary: true, contractYears: true, isRookieContract: true, player: { select: { id: true, fullName: true, position: true, team: true, injuryStatus: true, espnId: true } } },
        })
      : Promise.resolve([]),
    pickIds.length
      ? db.draftPick.findMany({ where: { leagueId, id: { in: pickIds }, ownerTeamId: teamId, playerId: null }, select: { id: true, season: true, round: true, pickInRound: true, originalTeamId: true, originalTeam: { select: { name: true } } } })
      : Promise.resolve([]),
  ]);
  const spotBy = new Map(spots.map((s) => [s.player.id, { ...s.player, salary: s.salary, contractYears: s.contractYears, isRookieContract: s.isRookieContract }]));
  const pickBy = new Map(picks.map((p) => [p.id, { id: p.id, season: p.season, round: p.round, pickInRound: p.pickInRound, originalTeamId: p.originalTeamId, originalTeamName: p.originalTeam.name }]));
  const out: BlockItem[] = [];
  for (const e of entries) {
    if (e.kind === "SEEKING") out.push({ kind: "seeking", id: e.id, note: e.note, position: e.position });
    else if (e.playerId && spotBy.has(e.playerId)) out.push({ kind: "player", id: e.id, note: e.note, player: spotBy.get(e.playerId)! });
    else if (e.pickId && pickBy.has(e.pickId)) out.push({ kind: "pick", id: e.id, note: e.note, pick: pickBy.get(e.pickId)! });
  }
  return out;
}
