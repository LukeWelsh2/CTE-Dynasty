// Player card data (Stage 4, S4-F): one loader per piece of the card, league-aware (ownership, contract, points under
// the league's scoring). The head (band, action pill, compact title) comes with every load; each tab's body is loaded
// on its own: the sheet asks GET /api/players/[id]/card?tab=<tab>, the page (/players/[id]?tab=<tab>) loads it on
// the server. Shapes: @/components/players/card/types. Pure helpers: @/components/players/card/logic.
import "server-only";
import type { NflGame, Player } from "@prisma/client";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { managerFirstName, teamLabel } from "@/lib/manager-label";
import { NFL_TEAM_BY_ABBR, teamFullName } from "@/lib/nfl/teams";
import { getDefenseVsPosition } from "@/lib/insights/data";
import { ODDS_STYLE } from "@/lib/playoffs/odds-format";
import { playoffSchedule, roundHeading } from "@/lib/playoffs/structure";
import { capHit, capSummary } from "@/lib/roster";
import { deadMoneyCharges, isPreseasonPhase } from "@/lib/roster-rules";
import { calcPoints, type StatMap } from "@/lib/scoring/engine";
import { normalizePosition, STAT_BY_KEY, STAT_CATALOG, type StatGroup } from "@/lib/settings/stat-catalog";
import { shortName } from "@/lib/team/format";
import { loadTeamPage } from "@/lib/team/data";
import type { LineupEditorData } from "@/lib/team/types";
import { bidVisible } from "@/lib/waivers/logic";
import { budgetWords, txTypeLabel } from "@/lib/waivers/tx-logic";
import { slotWord } from "@/lib/ui/words";
import { dashRecords, record } from "@/lib/utils";
import { availabilityFor, loadFantasyContext, ownerWordFor, tradeBlockFor, type FantasyContext } from "@/lib/players/context";
import { fmtKickoff } from "@/lib/players/format";
import { gameStatusLabel, kickoffOrTbd, kickoffTbd } from "@/lib/live/format";
import { latestInjuryReports } from "@/lib/players/injury-data";
import { byeWeeksByTeam, effectiveInjury, fmtStat, newsAgo, practiceFromText, round, statColumnsForPosition, statLabel } from "@/lib/players/logic";
import { playerNews } from "@/lib/players/news";
import { stripOutletCredit } from "@/lib/players/news-text";
import { timeframeWindow } from "@/lib/players/search";
import { getLeagueIndexes, meaningfulProjection, positionMap, type PlayerIndexes } from "@/lib/players/stats-index";
import {
  allowedWords,
  cardTabFromParam,
  dropWords,
  heightText,
  impliedPoints,
  isBettingStory,
  moneylineText,
  ord,
  posCode,
  posPlural,
  rankTone,
  rankWords,
  scoringNote,
  splitDead,
  spreadText,
  halfText,
  startedCount,
  startedLabel,
  ytdRank,
  ytdRankText,
  type CardTab,
  type RankEntry,
} from "@/components/players/card/logic";
import type {
  CardContract,
  CardGame,
  CardHead,
  CardLog,
  CardMatchup,
  CardNews,
  CardOverview,
  CardOwner,
  CardPayload,
  CardStats,
  CardTabData,
  ChartBar,
  InjuryHistoryRow,
  LogRow,
  NewsLite,
  StatCell,
  StatsRowData,
} from "@/components/players/card/types";

// ───────────────────────────── Shared base ─────────────────────────────

interface Base {
  ctx: LeagueContext;
  player: Player;
  pos: string;
  fc: FantasyContext;
  idx: PlayerIndexes;
  games: NflGame[];
  byes: Map<string, number[]>;
  /** the player's season points line (weeks ≤ the current week) */
  byWeek: Map<number, number>;
  played: number[];
  seasonPts: number;
  tz: string;
}

const isPlayerId = (id: string) => /^[A-Za-z0-9_-]{1,64}$/.test(id);

async function loadBase(ctx: LeagueContext, playerId: string): Promise<Base | null> {
  if (!isPlayerId(playerId)) return null;
  const player = await db.player.findUnique({ where: { id: playerId } });
  if (!player) return null;
  const [fc, idx, games] = await Promise.all([
    loadFantasyContext(ctx),
    getLeagueIndexes(ctx.league.id, ctx.season, ctx.settings, ctx.week),
    db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG" }, orderBy: { startTime: "asc" } }),
  ]);
  const line = idx.points.actual.get(playerId);
  const byWeek = new Map([...(line?.byWeek ?? [])].filter(([w]) => w <= ctx.week));
  const played = (line?.playedWeeks ?? []).filter((w) => w <= ctx.week);
  let seasonPts = 0;
  for (const v of byWeek.values()) seasonPts += v;
  return {
    ctx,
    player,
    pos: normalizePosition(player.position),
    fc,
    idx,
    games,
    byes: byeWeeksByTeam(games),
    byWeek,
    played,
    seasonPts: round(seasonPts),
    tz: ctx.settings.general.timezone,
  };
}

const gameOf = (games: NflGame[], week: number, team: string | null | undefined) => (team ? games.find((g) => g.week === week && (g.homeTeam === team || g.awayTeam === team)) : undefined);

function fmtLong(d: Date, tz: string): string {
  try {
    const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(d);
    const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
    return `${day} · ${time}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function cardGame(team: string, g: NflGame, tz: string): CardGame {
  const home = g.homeTeam === team;
  const opp = home ? g.awayTeam : g.homeTeam;
  const us = home ? g.homeScore : g.awayScore;
  const them = home ? g.awayScore : g.homeScore;
  const state = (g.state === "in" || g.state === "post" ? g.state : "pre") as CardGame["state"];
  return {
    week: g.week,
    label: `${home ? "vs" : "@"} ${opp}`,
    opp,
    home,
    kickoff: g.startTime.toISOString(),
    kickoffLabel: kickoffTbd(g) ? kickoffOrTbd(g, tz) : fmtKickoff(g.startTime, tz),
    // a kickoff time not set yet (the feed parks it at midnight Eastern) reads "time TBD", never "12:00 AM"
    kickoffLong: kickoffTbd(g) ? `${fmtLong(g.startTime, tz).split(" · ")[0]} · time TBD` : fmtLong(g.startTime, tz),
    state,
    // "Q3 8:17" · "Half" · "OT 3:12" (the live scoring's own clock words)
    statusDetail: state === "pre" ? null : state === "post" ? "Final" : gameStatusLabel(g, tz),
    result: state === "post" ? `${us > them ? "W" : us < them ? "L" : "T"} ${us}–${them}` : null,
    score: state === "pre" ? null : { us, them },
    venue: g.venue,
    broadcast: g.broadcast,
  };
}

/** NFL record through the games played ("8–5", "8–5–1"). */
function nflRecord(games: NflGame[], team: string): { w: number; l: number; t: number; pf: number; pa: number; gp: number } {
  let w = 0;
  let l = 0;
  let t = 0;
  let pf = 0;
  let pa = 0;
  for (const g of games) {
    if (g.state !== "post" || (g.homeTeam !== team && g.awayTeam !== team)) continue;
    const us = g.homeTeam === team ? g.homeScore : g.awayScore;
    const them = g.homeTeam === team ? g.awayScore : g.homeScore;
    pf += us;
    pa += them;
    if (us > them) w++;
    else if (us < them) l++;
    else t++;
  }
  return { w, l, t, pf, pa, gp: w + l + t };
}

/** A slot written as a word for the owner line: slotWord() for the known keys and stored labels ("Flex",
 *  "Superflex", "DEF"), a position code as it is, anything else title-cased from the league's own label. */
function slotPhrase(ctx: LeagueContext, slot: string): string {
  const def = ctx.settings.roster.slots.find((s) => s.key === slot);
  const key = slot.toUpperCase();
  if (key === "IDP_FLEX" || key === "IDPFLEX") return "IDP Flex";
  const known = (raw: string) => slotWord(raw) !== raw.trim();
  if (known(key)) return slotWord(key);
  if (/^[A-Z]{1,3}$/.test(key)) return posCode(key);
  if (def?.label && known(def.label)) return slotWord(def.label);
  return (def?.label ?? key).replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * The owner line's slot words: "Starter" when he starts in his own position's slot (the band already says "Position:
 * QB"), "Starting at Flex" in a shared slot, else "On the Bench" / "On Injured Reserve" / "On the Taxi Squad".
 */
function slotWords(ctx: LeagueContext, status: string, slot: string | null, pos: string): string {
  if (status === "IR") return "On Injured Reserve";
  if (status === "TAXI") return "On the Taxi Squad";
  if (!slot) return "On the Bench";
  const def = ctx.settings.roster.slots.find((s) => s.key === slot);
  const own = def?.eligible?.length ? def.eligible.length === 1 && normalizePosition(def.eligible[0]) === pos : normalizePosition(slotWord(slot)) === pos;
  return own ? "Starter" : `Starting at ${slotPhrase(ctx, slot)}`;
}

// ───────────────────────────── Head ─────────────────────────────

async function buildHead(b: Base): Promise<CardHead> {
  const { ctx, player, fc, tz } = b;
  const a = availabilityFor(ctx, fc, player);
  const spot = a.spot;
  const [latest, slot] = await Promise.all([
    latestInjuryReports([player.id]),
    spot ? db.lineupSlot.findFirst({ where: { teamId: spot.teamId, season: ctx.season, week: ctx.week, playerId: player.id }, select: { slot: true } }) : Promise.resolve(null),
  ]);
  const inj = effectiveInjury(player, latest.get(player.id));
  const game = player.team ? fc.games.get(player.team) : undefined;
  const isDef = b.pos === "DEF";
  const nfl = player.team ? NFL_TEAM_BY_ABBR[player.team] : undefined;
  const owner: CardOwner | null = spot
    ? {
        teamId: spot.teamId,
        name: spot.team.name,
        manager: managerFirstName(spot.team),
        abbrev: spot.team.abbrev,
        isMine: a.isMine,
        slotWords: slotWords(ctx, spot.status, slot?.slot ?? null, b.pos),
        salary: spot.salary,
        contractYears: spot.contractYears,
        thru: ctx.season + spot.contractYears - 1,
        status: spot.status,
        acquiredVia: spot.acquiredVia,
        acquiredAt: spot.acquiredAt.toISOString(),
        isRookieContract: spot.isRookieContract,
        isFranchiseTagged: spot.isFranchiseTagged,
      }
    : null;
  const hasTeam = !!ctx.myTeam;
  const noTeam = hasTeam ? null : "You don't manage a team in this league.";
  const tradeBlock = spot && hasTeam ? (a.isMine ? (fc.tradesOpen ? null : fc.tradesClosedReason) : tradeBlockFor(fc, spot.teamId)) : noTeam;
  const claim = fc.myClaims.get(player.id);
  const mode = spot ? null : (a.mode?.kind ?? null);
  return {
    season: ctx.season,
    week: ctx.week,
    tz,
    player: {
      id: player.id,
      fullName: player.fullName,
      firstName: player.firstName,
      lastName: player.lastName,
      shortName: shortName(player.fullName, isDef ? "DEF" : player.position),
      pos: posCode(b.pos),
      team: player.team,
      teamName: player.team ? teamFullName(player.team) : "Free Agent",
      city: nfl?.city ?? null,
      number: player.number,
      isDef,
      espnId: player.espnId,
    },
    owner,
    ownerWord: ownerWordFor(ctx, a, fc.now),
    injury: {
      status: inj.status,
      bodyPart: inj.bodyPart,
      note: inj.status ? stripOutletCredit(inj.detail ?? inj.note) || null : null,
      returnDate: inj.returnDate ? new Date(inj.returnDate).toISOString() : null,
      updatedAt: inj.updatedAt ? new Date(inj.updatedAt).toISOString() : null,
      practice: player.practiceParticipation ?? practiceFromText(inj.note),
    },
    byeWeek: player.team ? (b.byes.get(player.team)?.[0] ?? null) : null,
    thisWeek: {
      week: ctx.week,
      game: game && player.team ? cardGame(player.team, game, tz) : null,
      bye: !!player.team && !game,
      proj: b.idx.points.proj.get(player.id)?.get(ctx.week) ?? null,
      pts: b.byWeek.get(ctx.week) ?? null,
    },
    actions: {
      kind: !hasTeam ? "none" : spot ? (a.isMine ? "mine" : "other") : "fa",
      move: { ok: hasTeam && !!a.isMine, reason: noTeam },
      drop: { ok: hasTeam && !!a.isMine, reason: noTeam },
      trade: {
        ok: tradeBlock === null,
        reason: tradeBlock,
        href: spot && !a.isMine ? `/trades/new?team=${encodeURIComponent(spot.teamId)}&player=${encodeURIComponent(player.id)}` : `/trades/new?player=${encodeURIComponent(player.id)}`,
      },
      acquire: {
        ok: hasTeam && (mode === "add" || mode === "claim"),
        reason: noTeam ?? (a.mode?.kind === "blocked" ? a.mode.reason : null),
        mode,
        pendingClaim: claim ? { id: claim.id, bid: claim.bidAmount } : null,
      },
      watched: fc.watch.has(player.id),
      hasTeam,
    },
    reserve: spot?.status === "IR" ? "IR" : spot?.status === "TAXI" ? "TAXI" : null,
  };
}

// ───────────────────────────── Shared pieces ─────────────────────────────

/** Every player's YTD line at the player's position (the rank population: ytdRank in card/logic). */
async function rankEntries(b: Base): Promise<RankEntry[]> {
  const positions = await positionMap();
  const out: RankEntry[] = [];
  for (const [id, line] of b.idx.points.actual) {
    const pos = normalizePosition(positions.get(id));
    if (pos !== b.pos) continue;
    let pts = 0;
    for (const [w, v] of line.byWeek) if (w <= b.ctx.week) pts += v;
    out.push({ id, pos, games: line.playedWeeks.filter((w) => w <= b.ctx.week).length, points: pts });
  }
  return out;
}

function statCells(pos: string): StatCell[] {
  return statColumnsForPosition(pos).map((k) => ({ key: k, short: statLabel(k, STAT_BY_KEY[k]), label: STAT_BY_KEY[k]?.label ?? k }));
}

function sumStats(lines: (StatMap | null | undefined)[]): StatMap {
  const t: StatMap = {};
  for (const s of lines) if (s) for (const [k, v] of Object.entries(s)) t[k] = (t[k] ?? 0) + Number(v || 0);
  return t;
}

/** Past-week projections (the shared index only covers the current week onward), in league points. */
async function projAtFn(b: Base): Promise<(wk: number) => number | null> {
  const pastProj = await db.playerWeekProjection.findMany({ where: { playerId: b.player.id, season: b.ctx.season, seasonType: "REG", week: { lt: b.ctx.week } }, select: { week: true, stats: true } });
  const past = new Map(pastProj.filter((r) => meaningfulProjection(r.stats as StatMap)).map((r) => [r.week, calcPoints(r.stats as StatMap, b.player.position, b.ctx.settings.scoring).points]));
  const proj = b.idx.points.proj.get(b.player.id);
  return (wk) => proj?.get(wk) ?? past.get(wk) ?? null;
}

/** "21/30 · 245 Yds · 2 TD": the stat line under a game row. */
function statLine(stats: StatMap | null | undefined, pos: string, max = 4): string {
  if (!stats) return "";
  const v = (k: string) => Number(stats[k] ?? 0);
  const parts: string[] = [];
  if (pos === "QB" && (v("pass_att") || v("pass_cmp"))) parts.push(`${v("pass_cmp")}/${v("pass_att")}`);
  for (const k of statColumnsForPosition(pos)) {
    if (k === "pass_att" || k === "pass_cmp") continue;
    const n = Math.round(v(k) * 10) / 10;
    if (!n) continue;
    const d = STAT_BY_KEY[k];
    parts.push(`${fmtStat(n)} ${d ? statLabel(k, d) : k}`);
    if (parts.length >= max) break;
  }
  return parts.join(" · ");
}

function injuryRows(rows: { id: string; status: string; bodyPart: string | null; shortComment: string | null; longComment: string | null; reportedAt: Date; returnDate: Date | null }[]): InjuryHistoryRow[] {
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    bodyPart: r.bodyPart,
    comment: stripOutletCredit(r.shortComment ?? r.longComment) || null,
    reportedAt: r.reportedAt.toISOString(),
    returnDate: r.returnDate ? r.returnDate.toISOString() : null,
  }));
}

/** The player's news: about him (headline names him, or he's the only player linked), or only mentioning him. */
async function newsFor(b: Base, take: number): Promise<{ items: NewsLite[]; total: number }> {
  const { player } = b;
  const res = await playerNews(b.ctx, player.id, take, 0, { teamNews: b.pos === "DEF" ? player.team : null });
  const ids = res.entries.map((e) => e.item.id);
  const bodies = ids.length ? await db.newsItem.findMany({ where: { id: { in: ids } }, select: { id: true, body: true } }) : [];
  const bodyOf = new Map(bodies.map((x) => [x.id, x.body]));
  const last = player.lastName.toLowerCase();
  const nfl = player.team ? NFL_TEAM_BY_ABBR[player.team] : undefined;
  const now = Date.now();
  const items = res.entries
    .filter((e) => !isBettingStory(e.item))
    .map((e): NewsLite => {
      const h = e.item.headline.toLowerCase();
      const about =
        b.pos === "DEF"
          ? !!nfl && (h.includes(nfl.name.toLowerCase()) || h.includes(nfl.city.toLowerCase()))
          : h.includes(last) || (e.players.length === 1 && e.players[0]!.id === player.id);
      return {
        id: e.item.id,
        // scores read with an en dash, as everywhere else on the card ("10–9")
        headline: dashRecords(stripOutletCredit(e.item.headline) || e.item.headline),
        summary: e.item.summary ? stripOutletCredit(e.item.summary) || null : null,
        body: bodyOf.get(e.item.id) ?? null,
        analysis: e.item.analysis ? stripOutletCredit(e.item.analysis) || null : null,
        url: e.item.url,
        publishedAt: new Date(e.item.publishedAt).toISOString(),
        ago: newsAgo(e.item.publishedAt, now, b.ctx.settings.general.timezone),
        about,
        players: e.players.map((p) => ({ id: p.id, name: p.fullName })),
      };
    });
  return { items, total: res.total };
}

/** Stats & Projections: this season's totals, this week's projection, the rest of the season's (league points). */
function statsTable(b: Base): CardOverview["table"] {
  const { ctx, player, pos } = b;
  const cols = statCells(pos);
  const actual = b.idx.actual.byPlayer.get(player.id);
  const proj = b.idx.proj.byPlayer.get(player.id);
  const ytd = sumStats([...(actual ?? [])].filter(([w]) => w <= ctx.week).map(([, l]) => l.stats));
  const w = timeframeWindow(ctx, { tf: "season", wk: null }, b.fc.games);
  const rosLines = [...(proj ?? [])].filter(([wk]) => wk >= w.rosFrom && wk <= w.rosTo);
  const ros = sumStats(rosLines.map(([, l]) => l.stats));
  let rosPts = 0;
  for (let wk = w.rosFrom; wk <= w.rosTo; wk++) rosPts += b.idx.points.proj.get(player.id)?.get(wk) ?? 0;
  const thisProj = proj?.get(ctx.week)?.stats ?? null;
  const pick = (st: StatMap | null) => cols.map((c) => (st ? Number(st[c.key] ?? 0) : null));
  return {
    cols,
    rows: [
      { label: `${ctx.season} YTD`, pts: b.seasonPts, values: pick(ytd) },
      { label: `Week ${ctx.week} Proj`, pts: b.idx.points.proj.get(player.id)?.get(ctx.week) ?? null, values: pick(thisProj), proj: true },
      { label: "ROS Proj", pts: rosLines.length ? round(rosPts) : null, values: rosLines.length ? pick(ros) : cols.map(() => null), proj: true },
    ],
  };
}

// ───────────────────────────── Overview ─────────────────────────────

async function buildOverview(b: Base, head: CardHead): Promise<CardOverview> {
  const { ctx, player, pos, tz, games } = b;
  const team = player.team;
  const [entries, projAt, reports, news, dvp, startedWeeks] = await Promise.all([
    rankEntries(b),
    projAtFn(b),
    db.injuryReport.findMany({ where: { playerId: player.id }, orderBy: { reportedAt: "desc" }, take: 12 }),
    newsFor(b, 6),
    ctx.week > 1 ? getDefenseVsPosition(ctx.season, ctx.week - 1, ctx.settings) : Promise.resolve(null),
    head.owner ? db.lineupSlot.findMany({ where: { teamId: head.owner.teamId, season: ctx.season, playerId: player.id }, select: { week: true } }) : Promise.resolve([]),
  ]);

  // 1 · KPIs
  const rank = ytdRank(entries, player.id);
  const kpi = { seasonPts: b.seasonPts, perGame: b.played.length ? round(b.seasonPts / b.played.length) : null, games: b.played.length, rank, rankText: ytdRankText(rank, head.player.pos) };
  let started: CardOverview["started"] = null;
  if (head.owner) {
    const at = new Date(head.owner.acquiredAt).getTime();
    // the week still under way when he joined the roster: the first week whose last game kicks off after he arrived
    let fromWeek = 1;
    for (let w = 1; w <= 18; w++) {
      const wk = games.filter((g) => g.week === w);
      if (!wk.length) continue;
      const lastKick = Math.max(...wk.map((g) => g.startTime.getTime()));
      if (lastKick >= at) {
        fromWeek = w;
        break;
      }
      fromWeek = w + 1;
    }
    const c = startedCount({ playedWeeks: b.played, startedWeeks: startedWeeks.map((s) => s.week), fromWeek, throughWeek: ctx.week });
    // the owner as the band writes it ("Started by Avery - Gridiron Gang"), so the chip and the band name one team
    started = { label: head.owner.isMine ? startedLabel(head.owner) : `Started by ${teamLabel(head.owner.name, head.owner.manager)}`, ...c };
  }

  // 3 · this week's matchup
  const g = head.thisWeek.game;
  const matchup: CardMatchup = { week: ctx.week, bye: head.thisWeek.bye, game: g, oppRecord: null, proj: head.thisWeek.proj, pts: head.thisWeek.pts, oprk: null, lines: null, teams: null };
  if (g && team) {
    const raw = gameOf(games, ctx.week, team);
    const opp = g.opp;
    const rec = nflRecord(games, opp);
    matchup.oppRecord = rec.gp ? record(rec.w, rec.l, rec.t) : null;
    const e = dvp?.get(pos, opp);
    const of = dvp?.teamCount[pos] ?? 0;
    if (e && of) matchup.oprk = { rank: e.rank, of, perGame: e.perGame, tone: rankTone(e.rank, of), words: rankWords(e.rank, of), allowed: allowedWords(e.rank, of) };
    if (raw && (raw.spread !== null || raw.overUnder !== null || raw.homeMoneyline !== null || raw.awayMoneyline !== null)) {
      const mySpread = raw.spread === null ? null : g.home ? raw.spread : -raw.spread;
      const ml = (home: boolean) => (home ? raw.homeMoneyline : raw.awayMoneyline);
      const myImp = impliedPoints(mySpread, raw.overUnder);
      const oppImp = impliedPoints(mySpread === null ? null : -mySpread, raw.overUnder);
      matchup.lines = {
        spread: [spreadText(mySpread), spreadText(mySpread === null ? null : -mySpread)],
        total: halfText(raw.overUnder),
        moneyline: raw.homeMoneyline !== null || raw.awayMoneyline !== null ? [moneylineText(ml(g.home), ODDS_STYLE), moneylineText(ml(!g.home), ODDS_STYLE)] : null,
        // implied points always with one decimal ("25.0" next to "22.5"), like every points numeral on the card
        implied: myImp !== null && oppImp !== null ? [(Math.round(myImp * 10) / 10).toFixed(1), (Math.round(oppImp * 10) / 10).toFixed(1)] : null,
      };
      matchup.teams = [team, opp];
    }
  }

  // 4 · chart
  const last = lastFantasyWeek(ctx.settings);
  const playoffFrom = ctx.settings.playoffs.startWeek <= last ? ctx.settings.playoffs.startWeek : null;
  const myByes = new Set(team ? (b.byes.get(team) ?? []) : []);
  const bars: ChartBar[] = [];
  for (let w = 1; w <= last; w++) {
    const gw = gameOf(games, w, team);
    bars.push({
      week: w,
      pts: w <= ctx.week && b.played.includes(w) ? (b.byWeek.get(w) ?? 0) : null,
      proj: projAt(w),
      playoff: playoffFrom !== null && w >= playoffFrom,
      opp: gw && team ? `${gw.homeTeam === team ? "vs" : "@"} ${gw.homeTeam === team ? gw.awayTeam : gw.homeTeam}` : myByes.has(w) ? "Bye" : null,
    });
  }

  // 5 · stats & projections table
  const table = statsTable(b);

  // 7 · contract teaser
  let contract: CardOverview["contract"] = null;
  if (head.owner) {
    const dead = splitDead(
      deadMoneyCharges({ salary: head.owner.salary, contractYears: head.owner.contractYears, isRookieContract: head.owner.isRookieContract }, ctx.settings, ctx.season, ctx.week, { preseason: isPreseasonPhase(ctx.league.phase) }),
      ctx.season,
    );
    // your own player: the teaser carries the cap-room-after-drop clause, with the drop confirm's numbers
    let capRoom: number | null = null;
    let capAfter: number | null = null;
    if (head.owner.isMine && ctx.settings.salaryCap.enabled) {
      const cap = await capSummary(ctx.league.id, head.owner.teamId, ctx.season, ctx.settings);
      capRoom = cap.space;
      capAfter = cap.space + capHit({ salary: head.owner.salary, status: head.owner.status }, ctx.settings) - dead.now;
    }
    contract = {
      salary: head.owner.salary,
      years: head.owner.contractYears,
      thru: head.owner.thru,
      deadNow: dead.now,
      deadTotal: dead.total,
      words: dropWords({ dead, mine: head.owner.isMine, ownerAbbrev: teamLabel(head.owner.name, head.owner.manager), salary: head.owner.salary, capRoom, capAfter }),
    };
  }

  // 8 · bio
  const exp = player.yearsExp === null ? "–" : player.yearsExp === 0 ? "Rookie" : `${player.yearsExp} Yr${player.yearsExp === 1 ? "" : "s"}`;
  const born = player.birthDate ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(player.birthDate) : null;
  const bio: CardOverview["bio"] = {
    height: heightText(player.height),
    weight: player.weight ? `${player.weight} lbs` : "–",
    age: player.age !== null ? String(player.age) : "–",
    exp,
    college: player.college,
    born,
    since: player.rookieYear ? String(player.rookieYear) : null,
    depth: player.depthChartPosition && player.depthChartOrder ? `${player.depthChartPosition}${player.depthChartOrder}` : null,
    status: player.status,
  };
  let defense: CardOverview["defense"] = null;
  if (b.pos === "DEF" && team) {
    const r = nflRecord(games, team);
    defense = {
      record: r.gp ? record(r.w, r.l, r.t) : record(0, 0),
      scored: r.gp ? (r.pf / r.gp).toFixed(1) : "–",
      allowed: r.gp ? (r.pa / r.gp).toFixed(1) : "–",
      bye: head.byeWeek ? String(head.byeWeek) : "–",
    };
  }

  // upcoming games (kept from the old profile)
  const upcoming: CardOverview["upcoming"] = [];
  for (let wk = ctx.week + 1; wk <= Math.min(18, last) && upcoming.length < 4; wk++) {
    const gw = gameOf(games, wk, team);
    upcoming.push({
      week: wk,
      label: gw && team ? `${gw.homeTeam === team ? "vs" : "@"} ${gw.homeTeam === team ? gw.awayTeam : gw.homeTeam}` : "Bye",
      kickoffLabel: gw ? fmtLong(gw.startTime, tz) : null,
      bye: !gw && myByes.has(wk),
      proj: b.idx.points.proj.get(player.id)?.get(wk) ?? null,
    });
  }

  return {
    kpi,
    started,
    injuryHistory: injuryRows(reports),
    matchup,
    chart: { bars, playoffFrom, currentWeek: ctx.week },
    table,
    news: news.items.slice(0, 2),
    newsTotal: news.total,
    contract,
    bio,
    defense,
    scoringNote: scoringNote(ctx.settings.scoring, pos),
    upcoming,
  };
}

// ───────────────────────────── Game Log ─────────────────────────────

async function buildLog(b: Base, head: CardHead): Promise<CardLog> {
  const { ctx, player, pos, tz, games } = b;
  const team = player.team;
  const [projAt, startedWeeks, dvp] = await Promise.all([
    projAtFn(b),
    head.owner ? db.lineupSlot.findMany({ where: { teamId: head.owner.teamId, season: ctx.season, playerId: player.id }, select: { week: true } }) : Promise.resolve([]),
    ctx.week > 1 ? getDefenseVsPosition(ctx.season, ctx.week - 1, ctx.settings) : Promise.resolve(null),
  ]);
  const started = new Set(startedWeeks.map((s) => s.week));
  const of = dvp?.teamCount[pos] ?? 0;
  const oprkOf = (opp: string | null | undefined): LogRow["oprk"] => {
    const e = opp ? dvp?.get(pos, opp) : undefined;
    return e && of ? { rank: e.rank, of, tone: rankTone(e.rank, of), words: rankWords(e.rank, of) } : null;
  };
  const actual = b.idx.actual.byPlayer.get(player.id);
  const projLines = b.idx.proj.byPlayer.get(player.id);
  const myByes = new Set(team ? (b.byes.get(team) ?? []) : []);
  const cols = statCells(pos);
  const rowFor = (wk: number): LogRow => {
    const l = actual?.get(wk);
    const t = l?.team ?? team;
    const g = gameOf(games, wk, t);
    const cg = g && t ? cardGame(t, g, tz) : null;
    const played = !!l && b.played.includes(wk);
    const stats = l?.stats ?? null;
    const pl = stats ? calcPoints(stats, player.position, ctx.settings.scoring) : null;
    const projStats = !played && wk >= ctx.week ? (projLines?.get(wk)?.stats ?? null) : null;
    return {
      week: wk,
      opp: cg?.label ?? (l?.opponent ? `vs ${l.opponent}` : null),
      result: cg?.result ?? null,
      state: cg?.state ?? null,
      bye: !g && !l && myByes.has(wk),
      played,
      kickoffLabel: cg ? cg.kickoffLong : null,
      statusDetail: cg?.statusDetail ?? null,
      line: played ? statLine(stats, pos) : projStats ? `Proj ${statLine(projStats, pos, 3)}` : "",
      pts: played ? (b.byWeek.get(wk) ?? pl?.points ?? 0) : null,
      proj: projAt(wk),
      box: stats
        ? STAT_CATALOG.filter((d) => Number(stats[d.key] ?? 0) !== 0).map((d) => ({ key: d.key, label: d.label, value: fmtStat(Number(stats[d.key])) }))
        : [],
      breakdown: pl ? pl.breakdown.filter((x) => x.points !== 0).map((x) => ({ label: x.label, pts: round(x.points, 2) })) : [],
      started: head.owner ? started.has(wk) : null,
      oprk: oprkOf(cg?.opp),
      oppTeam: cg?.opp ?? l?.opponent ?? null,
    };
  };
  const last = lastFantasyWeek(ctx.settings);
  const sched = playoffSchedule(ctx.settings);
  const regularEnd = Math.min(last, sched.firstWeek - 1);
  const thisWeek = ctx.week <= 18 ? rowFor(ctx.week) : null;
  const coming: LogRow[] = [];
  for (let wk = ctx.week + 1; wk <= regularEnd; wk++) coming.push(rowFor(wk));
  const playoffs = sched.roundWeeks
    .map((weeks, i) => ({ round: roundHeading(i + 1, sched.plan.rounds), weeks, rows: weeks.filter((wk) => wk > ctx.week && wk <= 18).map(rowFor) }))
    .filter((r) => r.rows.length);
  const played: LogRow[] = [];
  for (let wk = ctx.week - 1; wk >= 1; wk--) played.push(rowFor(wk));
  return {
    thisWeek,
    coming,
    playoffs,
    played,
    totals: { pts: b.seasonPts, games: b.played.length, avg: b.played.length ? round(b.seasonPts / b.played.length) : null },
    cols,
  };
}

// ───────────────────────────── News ─────────────────────────────

async function buildNews(b: Base): Promise<CardNews> {
  const [news, reports] = await Promise.all([newsFor(b, 40), db.injuryReport.findMany({ where: { playerId: b.player.id }, orderBy: { reportedAt: "desc" }, take: 60 })]);
  return { about: news.items.filter((n) => n.about), mentions: news.items.filter((n) => !n.about), injuryHistory: injuryRows(reports) };
}

// ───────────────────────────── Stats ─────────────────────────────

const GROUPS_BY_POS: Record<string, StatGroup[]> = {
  QB: ["Passing", "Rushing", "Misc Offense"],
  RB: ["Rushing", "Receiving", "Misc Offense", "Special Teams"],
  WR: ["Receiving", "Rushing", "Misc Offense", "Special Teams"],
  TE: ["Receiving", "Rushing", "Misc Offense"],
  K: ["Kicking"],
  DEF: ["Team Defense", "Special Teams"],
  DL: ["IDP"],
  LB: ["IDP"],
  DB: ["IDP"],
};

async function buildStats(b: Base): Promise<CardStats> {
  const { ctx, player, pos, games, tz } = b;
  const team = player.team;
  const [entries, projAt] = await Promise.all([rankEntries(b), projAtFn(b)]);
  const cols = statCells(pos);
  const actual = b.idx.actual.byPlayer.get(player.id);
  const weeks = b.played.slice().sort((x, y) => x - y);
  const statsAt = (wk: number) => actual?.get(wk)?.stats ?? null;
  const totals = sumStats(weeks.map(statsAt));
  const g = weeks.length;

  // ranks: YTD points, points per game (same population), best week, last 3
  const rank = ytdRank(entries, player.id);
  const perGame = entries.filter((e) => e.games > 0).map((e) => ({ ...e, points: e.points / e.games }));
  const ppgRank = ytdRank(perGame, player.id);
  let best: { wk: number; pts: number } | null = null;
  for (const wk of weeks) {
    const p = b.byWeek.get(wk) ?? 0;
    if (!best || p > best.pts) best = { wk, pts: p };
  }
  // overall: every player with a game, any position
  const overallEntries: RankEntry[] = [];
  for (const [id, line] of b.idx.points.actual) {
    let pts = 0;
    for (const [wk, v] of line.byWeek) if (wk <= ctx.week) pts += v;
    overallEntries.push({ id, pos: "ALL", games: line.playedWeeks.filter((wk) => wk <= ctx.week).length, points: pts });
  }
  const overall = ytdRank(overallEntries, player.id);
  let low: { wk: number; pts: number } | null = null;
  for (const wk of weeks) {
    const p = b.byWeek.get(wk) ?? 0;
    if (!low || p < low.pts) low = { wk, pts: p };
  }
  const ranks = [
    { label: "Pos Rank", value: rank ? ord(rank.rank) : "–", sub: rank ? `of ${rank.of}` : "" },
    { label: "Overall", value: overall ? ord(overall.rank) : "–", sub: overall ? `of ${overall.of}` : "" },
    { label: "Pts/G Rank", value: ppgRank ? ord(ppgRank.rank) : "–", sub: ppgRank ? `of ${ppgRank.of}` : "" },
  ];
  const gameWord = (n: number) => `${n} game${n === 1 ? "" : "s"}`;
  const oppAt = (wk: number) => {
    const gm = gameOf(games, wk, actual?.get(wk)?.team ?? team);
    const t = actual?.get(wk)?.team ?? team;
    // "vs CLE" at home, "@ CLE" on the road (as the game log writes it)
    return gm && t ? (gm.homeTeam === t ? ` vs ${gm.awayTeam}` : ` @ ${gm.homeTeam}`) : "";
  };

  const groups = GROUPS_BY_POS[pos] ?? ["Passing", "Rushing", "Receiving", "Misc Offense"];
  const season = groups.map((group) => ({
    group,
    rows: STAT_CATALOG.filter((s) => s.group === group && ((totals[s.key] ?? 0) !== 0 || s.positions?.includes(pos))).map((s) => ({
      key: s.key,
      label: s.label,
      total: round(totals[s.key] ?? 0, 1),
      perGame: g ? round((totals[s.key] ?? 0) / g, 1) : null,
    })),
  }));

  // splits (per game): home / away, wins / losses, last 3 / last 5
  const avgRow = (label: string, wks: number[]): StatsRowData => {
    const n = wks.length;
    const t = sumStats(wks.map(statsAt));
    return {
      label: `${label} (${n})`,
      pts: n ? round(wks.reduce((a, wk) => a + (b.byWeek.get(wk) ?? 0), 0) / n) : null,
      values: cols.map((c) => (n ? round(Number(t[c.key] ?? 0) / n, 1) : null)),
    };
  };
  const gameAt = (wk: number) => gameOf(games, wk, actual?.get(wk)?.team ?? team);
  const homeW = weeks.filter((wk) => gameAt(wk)?.homeTeam === (actual?.get(wk)?.team ?? team));
  const awayW = weeks.filter((wk) => !homeW.includes(wk));
  const won = (wk: number) => {
    const gm = gameAt(wk);
    const t = actual?.get(wk)?.team ?? team;
    if (!gm || gm.state !== "post" || !t) return null;
    const us = gm.homeTeam === t ? gm.homeScore : gm.awayScore;
    const them = gm.homeTeam === t ? gm.awayScore : gm.homeScore;
    return us > them;
  };
  const avgOf = (wks: number[]) => (wks.length ? wks.reduce((a, wk) => a + (b.byWeek.get(wk) ?? 0), 0) / wks.length : null);
  const splitList: CardStats["splitList"] = [];
  if (weeks.length) {
    splitList.push({ label: "Last 3 Games", value: `${avgOf(weeks.slice(-3))!.toFixed(1)} a game` });
    if (homeW.length) splitList.push({ label: "Home", value: `${avgOf(homeW)!.toFixed(1)} a game · ${gameWord(homeW.length)}` });
    if (awayW.length) splitList.push({ label: "Away", value: `${avgOf(awayW)!.toFixed(1)} a game · ${gameWord(awayW.length)}` });
    if (best) splitList.push({ label: "Best Game", value: `${best.pts.toFixed(1)} · Week ${best.wk}${oppAt(best.wk)}` });
    if (low) splitList.push({ label: "Lowest Game", value: `${low.pts.toFixed(1)} · Week ${low.wk}${oppAt(low.wk)}` });
  }
  const splitRows = [
    avgRow("Season", weeks),
    avgRow("Home", homeW),
    avgRow("Away", awayW),
    avgRow("Wins", weeks.filter((wk) => won(wk) === true)),
    avgRow("Losses", weeks.filter((wk) => won(wk) === false)),
    avgRow("Last 3", weeks.slice(-3)),
    avgRow("Last 5", weeks.slice(-5)),
  ];

  const weekRows = [...weeks].reverse().map((wk) => {
    const s = statsAt(wk);
    const gm = gameAt(wk);
    const t = actual?.get(wk)?.team ?? team;
    return {
      label: `Week ${wk}`,
      opp: gm && t ? `${gm.homeTeam === t ? "vs" : "@"} ${gm.homeTeam === t ? gm.awayTeam : gm.homeTeam}` : null,
      pts: b.byWeek.get(wk) ?? 0,
      values: cols.map((c) => (s ? Number(s[c.key] ?? 0) : null)),
    };
  });

  // projections (the old Projections tab)
  const w = timeframeWindow(ctx, { tf: "season", wk: null }, b.fc.games);
  const projLines = b.idx.proj.byPlayer.get(player.id);
  const myByes = new Set(team ? (b.byes.get(team) ?? []) : []);
  const projRows: CardStats["projections"]["rows"] = [];
  let rosTotal = 0;
  for (let wk = w.rosFrom; wk <= 18; wk++) {
    const p = projLines?.get(wk);
    const gm = gameOf(games, wk, team);
    const pts = b.idx.points.proj.get(player.id)?.get(wk) ?? (wk < ctx.week ? projAt(wk) : null);
    const inSeason = wk <= w.rosTo;
    if (inSeason && pts) rosTotal += pts;
    projRows.push({
      week: wk,
      opp: gm && team ? `${gm.homeTeam === team ? "vs" : "@"} ${gm.homeTeam === team ? gm.awayTeam : gm.homeTeam}` : null,
      bye: !!team && !gm && myByes.has(wk),
      kickoffLabel: gm ? fmtLong(gm.startTime, tz) : null,
      pts,
      values: cols.map((c) => (p ? Number(p.stats[c.key] ?? 0) : null)),
      inSeason,
    });
  }

  return {
    table: statsTable(b),
    ranks,
    season,
    splitList,
    splits: { cols, rows: splitRows },
    among: `Among ${head3(pos)}`,
    weeks: { cols, rows: weekRows },
    projections: { cols, rows: projRows, rosTotal: round(rosTotal), rosFrom: w.rosFrom, rosTo: w.rosTo },
  };
}

const head3 = (pos: string) => posPlural(pos);

// ───────────────────────────── Contract ─────────────────────────────

async function buildContract(b: Base, head: CardHead): Promise<CardContract> {
  const { ctx, player } = b;
  const o = head.owner;
  const [history, claim] = await Promise.all([
    playerTransactionHistory(ctx, player.id),
    ctx.myTeam && !o ? db.waiverClaim.findFirst({ where: { teamId: ctx.myTeam.id, addPlayerId: player.id, status: "PENDING" }, select: { bidAmount: true, processAt: true } }) : Promise.resolve(null),
  ]);
  let dead: CardContract["dead"] = null;
  const chips: string[] = [];
  if (o) {
    const charges = deadMoneyCharges({ salary: o.salary, contractYears: o.contractYears, isRookieContract: o.isRookieContract }, ctx.settings, ctx.season, ctx.week, { preseason: isPreseasonPhase(ctx.league.phase) });
    const split = splitDead(charges, ctx.season);
    let capNow: number | null = null;
    let capAfter: number | null = null;
    if (o.isMine && ctx.settings.salaryCap.enabled) {
      const cap = await capSummary(ctx.league.id, o.teamId, ctx.season, ctx.settings);
      capNow = cap.space;
      capAfter = cap.space + capHit({ salary: o.salary, status: o.status }, ctx.settings) - split.now;
    }
    dead = {
      rows: charges.filter((c) => c.amount > 0),
      total: split.total,
      capNow,
      capAfter,
      words: dropWords({ dead: split, mine: o.isMine, ownerAbbrev: teamLabel(o.name, o.manager), salary: o.salary, capRoom: capNow, capAfter }),
    };
    chips.push(`Salary: $${o.salary}`);
    chips.push(`${o.contractYears} Yr${o.contractYears === 1 ? "" : "s"} Left`);
    if (o.isRookieContract) chips.push("Rookie Contract");
    if (o.isFranchiseTagged) chips.push("Franchise Tag");
    if (o.status === "IR") chips.push("Injured Reserve");
    if (o.status === "TAXI") chips.push("Taxi Squad");
  }
  return {
    owner: o,
    salary: o?.salary ?? null,
    years: o?.contractYears ?? null,
    endsAfter: o?.thru ?? null,
    chips,
    dead,
    pendingClaim: claim ? { bid: claim.bidAmount, processAt: claim.processAt ? claim.processAt.toISOString() : null } : null,
    history: history.map((t) => ({
      key: t.key,
      at: t.at.toISOString(),
      week: t.week,
      type: t.type,
      typeLabel: txTypeLabel(t.type),
      team: t.team,
      description: dashRecords(budgetWords(t.description)),
      trade: t.trade,
      tradeId: t.tradeId,
      salary: t.salary,
      budget: t.faab,
    })),
    leagueName: ctx.league.name,
  };
}

// ───────────────────────────── Public loaders ─────────────────────────────

/** The card's head and one tab's body (the page, and the sheet's first load). */
export async function loadCard(ctx: LeagueContext, playerId: string, tabRaw?: string | null): Promise<CardPayload | null> {
  const b = await loadBase(ctx, playerId);
  if (!b) return null;
  const head = await buildHead(b);
  const tab = await buildTab(b, head, cardTabFromParam(tabRaw));
  return { head, tab };
}

/** One tab's body (the sheet's lazy loads). */
export async function loadCardTab(ctx: LeagueContext, playerId: string, tab: CardTab): Promise<CardTabData | null> {
  const b = await loadBase(ctx, playerId);
  if (!b) return null;
  const head = await buildHead(b);
  return buildTab(b, head, tab);
}

async function buildTab(b: Base, head: CardHead, tab: CardTab): Promise<CardTabData> {
  switch (tab) {
    case "log":
      return { tab, data: await buildLog(b, head) };
    case "news":
      return { tab, data: await buildNews(b) };
    case "stats":
      return { tab, data: await buildStats(b) };
    case "contract":
      return { tab, data: await buildContract(b, head) };
    default:
      return { tab: "overview", data: await buildOverview(b, head) };
  }
}

/** What the card's Move sheet needs: the viewer's lineup editor for this week (null unless he's on my roster). */
export async function loadCardMove(ctx: LeagueContext, playerId: string): Promise<{ editor: LineupEditorData } | { error: string }> {
  if (!ctx.myTeam) return { error: "You don't manage a team in this league." };
  if (!isPlayerId(playerId)) return { error: "Player not found." };
  const spot = await db.rosterSpot.findFirst({ where: { leagueId: ctx.league.id, playerId, teamId: ctx.myTeam.id }, select: { id: true } });
  if (!spot) return { error: "He isn't on your roster any more." };
  const page = await loadTeamPage(ctx, ctx.myTeam.id, ctx.week, { manage: true, commishEdit: false });
  return { editor: page.editor };
}

// ───────────────────────────── League transaction history ─────────────────────────────

export interface PlayerTxRow {
  key: string;
  at: Date;
  week: number;
  type: string;
  team: { id: string; name: string } | null;
  description: string;
  /** a trade row's teams, so the card can set each with its manager's first name (`description` is the plain text) */
  trade?: { from: { id: string; name: string }; to: { id: string; name: string }; reversed: boolean };
  tradeId: string | null;
  salary: number | null;
  /** waiver budget paid (null when none, or hidden by settings.waivers.revealBids) */
  faab: number | null;
}

/**
 * A player's history in this league: auction, rookie draft, adds, waiver claims (bids shown per revealBids),
 * drops, commissioner moves and trades. Trades come from TradeAsset because a trade's Transaction rows only
 * reference the first player each team received.
 */
export async function playerTransactionHistory(ctx: LeagueContext, playerId: string): Promise<PlayerTxRow[]> {
  const [txs, assets] = await Promise.all([
    db.transaction.findMany({
      where: { leagueId: ctx.league.id, playerId, type: { not: "TRADE" } },
      include: { team: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.tradeAsset.findMany({
      where: { playerId, type: "PLAYER", trade: { leagueId: ctx.league.id, completedAt: { not: null } } },
      include: {
        trade: { select: { id: true, status: true, completedAt: true, week: true } },
        fromTeam: { select: { id: true, name: true } },
        toTeam: { select: { id: true, name: true } },
      },
    }),
  ]);
  const tradeIds = [...new Set(assets.map((a) => a.tradeId))];
  const reversals = tradeIds.length
    ? await db.transaction.findMany({
        where: { leagueId: ctx.league.id, type: "TRADE", tradeId: { in: tradeIds } },
        select: { tradeId: true, createdAt: true, week: true, details: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const reversalOf = new Map<string, { at: Date; week: number }>();
  for (const r of reversals) if (r.tradeId && (r.details as { reversal?: boolean } | null)?.reversal && !reversalOf.has(r.tradeId)) reversalOf.set(r.tradeId, { at: r.createdAt, week: r.week });

  const viewer = { teamId: ctx.myTeam?.id ?? null, isCommish: ctx.isCommish };
  const rows: PlayerTxRow[] = txs.map((t) => ({
    key: t.id,
    at: t.createdAt,
    week: t.week,
    type: t.type,
    team: t.team,
    description: t.description,
    tradeId: t.tradeId,
    salary: t.salary,
    faab: t.faabAmount !== null && (t.type !== "WAIVER" || bidVisible(ctx.settings, { teamId: t.teamId ?? "", won: true }, viewer)) ? t.faabAmount : null,
  }));
  for (const a of assets) {
    rows.push({
      key: `trade:${a.id}`,
      at: a.trade.completedAt!,
      week: a.trade.week,
      type: "TRADE",
      team: a.toTeam,
      description: `Traded from ${a.fromTeam.name} to ${a.toTeam.name}`,
      trade: { from: a.fromTeam, to: a.toTeam, reversed: false },
      tradeId: a.tradeId,
      salary: a.salary,
      faab: null,
    });
    const rev = reversalOf.get(a.tradeId);
    if (rev)
      rows.push({
        key: `reversal:${a.id}`,
        at: rev.at,
        week: rev.week,
        type: "TRADE",
        team: a.fromTeam,
        description: `Trade reversed by the commissioner — returned to ${a.fromTeam.name}`,
        trade: { from: a.fromTeam, to: a.toTeam, reversed: true },
        tradeId: a.tradeId,
        salary: a.salary,
        faab: null,
      });
  }
  return rows.sort((x, y) => y.at.getTime() - x.at.getTime());
}
