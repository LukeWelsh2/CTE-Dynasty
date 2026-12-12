// Structured weekly recap content (stored as WeeklyRecap.content JSON). Every section is computed from
// the week's real data by src/lib/recap/generate.ts; renderers (web page + email) only read this shape.
// Safe to import from client components (no server dependencies).
import { firstNameOf } from "@/lib/manager-label";

/** Bump when the content shape changes: older stored recaps are rebuilt on demand. */
export const RECAP_VERSION = 2;

export type AwardKey =
  | "TOP_SCORE"
  | "LOWEST_SCORE"
  | "BIGGEST_BLOWOUT"
  | "CLOSEST_GAME"
  | "BEST_DECISION"
  | "BENCH_BLUNDER"
  | "LUCKIEST_WIN"
  | "UNLUCKIEST_LOSS"
  | "WAIVER_HERO";

/** Awards that commissioners toggle in settings.niche.weeklyAwards (the rest are always handed out). */
export const CONFIGURABLE_AWARDS = ["TOP_SCORE", "LOWEST_SCORE", "BIGGEST_BLOWOUT", "CLOSEST_GAME", "BENCH_BLUNDER", "WAIVER_HERO"] as const;
export type ConfigurableAward = (typeof CONFIGURABLE_AWARDS)[number];

export interface RecapTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  owner: string | null;
  /**
   * the manager's first name shown before the team name ("Avery - Gridiron Gang", docs/DESIGN.md §4.4) when the recap
   * was made: the owner's first name, else the import placeholder; null = none. Recaps stored before this field use
   * the owner's first name (recapTeamManager).
   */
  manager?: string | null;
  /** record after this week ("7-4"), regular season only */
  record: string | null;
  /** standings rank after this week */
  rank: number | null;
}

export interface RecapPlayer {
  id: string;
  name: string;
  position: string;
  nflTeam: string | null;
}

export interface PlayerPerf extends RecapPlayer {
  points: number;
  projected: number;
  /** lineup slot label when started ("RB", "W/R/T") */
  slot?: string | null;
}

export interface BenchMiss {
  benched: PlayerPerf;
  started: PlayerPerf;
  slotLabel: string;
  /** benched − started */
  diff: number;
}

export interface LineupDecision {
  slotLabel: string;
  started: PlayerPerf;
  alternative: PlayerPerf;
  /** started − alternative (actual points) */
  margin: number;
  /** projected(started) − projected(alternative): small or negative = a real choice */
  projGap: number;
}

export interface RecapSide {
  teamId: string;
  /** official matchup score (includes commissioner adjustments) */
  score: number;
  /** pre-game projected total of the lineup that was started */
  projected: number;
  starterPoints: number;
  optimalPoints: number;
  /** starterPoints / optimalPoints (1 = perfect) */
  efficiency: number;
  pointsLeft: number;
  top: PlayerPerf | null;
  benchMiss: BenchMiss | null;
  won: boolean;
  /** lost, but the hindsight-optimal lineup would have won (a multi-week game: on its combined score) */
  optimalWouldWin: boolean;
}

export type MatchupKind = "REGULAR" | "PLAYOFF" | "CONSOLATION";

/**
 * This week of a multi-week playoff game (settings.playoffs.weeksPerRound / championshipWeeks), as of the end of the
 * week: the game is one game decided on its combined score, so before its last week nobody has won it.
 */
export interface RecapPlayoffGame {
  /** this week within the game (1-based) */
  leg: number;
  legs: number;
  /** NFL weeks the game spans */
  weeks: number[];
  /** combined score through this week */
  homeTotal: number;
  awayTotal: number;
  /** the game ended this week */
  decided: boolean;
  /** the game's winner once decided (the bracket's result: combined score, a tie settled by the playoff tiebreakers) */
  winnerTeamId: string | null;
}

export interface RecapMatchup {
  id: string;
  label: string | null;
  kind: MatchupKind;
  home: RecapSide;
  away: RecapSide;
  /** the game's winner; null for a tie or a multi-week game that isn't over (see `game`) */
  winnerTeamId: string | null;
  /** this week's margin and combined points */
  margin: number;
  combined: number;
  /** a week of a multi-week playoff game (null otherwise; absent in recaps written before it existed) */
  game?: RecapPlayoffGame | null;
  /** pre-game home win probability (first live win-probability point), when tracked */
  preGameHomeWinProb: number | null;
  /** lowest win probability the eventual winner had during the week, when tracked */
  winnerLowWinProb: number | null;
  /** home win probability over the week (downsampled, 0..1) */
  wpSeries: number[];
  rivalry: string | null;
  blurb: string;
}

export interface MatchupOfWeek {
  matchupId: string;
  reason: "COMEBACK" | "CLOSEST" | "SHOOTOUT" | "UPSET";
  reasonLabel: string;
  summary: string;
  /** max − min home win probability during the game (0..1) */
  wpSwing: number | null;
}

export interface RecapAward {
  key: AwardKey;
  title: string;
  teamId: string;
  /** big value on the card ("172.4 pts", "+18.2", "96%") */
  value: string;
  detail: string;
  player?: PlayerPerf | null;
  matchupId?: string | null;
}

export interface EfficiencyRow {
  teamId: string;
  starterPoints: number;
  optimalPoints: number;
  efficiency: number;
  pointsLeft: number;
}

export interface TopPerformer extends PlayerPerf {
  ownerTeamId: string | null;
  started: boolean;
  statLine: string;
}

export interface RecapTradeSide {
  teamId: string;
  received: string[];
}

export interface RecapTrade {
  tradeId: string;
  at: string;
  status: "COMPLETED" | "REVERSED";
  sides: RecapTradeSide[];
}

export interface RecapMove {
  at: string;
  /** MOVE = commissioner moved the player between teams */
  type: "ADD" | "DROP" | "WAIVER" | "MOVE";
  teamId: string | null;
  player: RecapPlayer | null;
  faab: number | null;
  description: string;
  /** commissioner roster move (not counted as a manager add / drop) */
  byCommissioner?: boolean;
}

export interface RecapTransactions {
  trades: RecapTrade[];
  moves: RecapMove[];
  adds: number;
  drops: number;
  faabSpent: number;
  mostActiveTeamId: string | null;
  biggestFaab: { teamId: string; player: RecapPlayer | null; amount: number } | null;
}

export interface StandingsMoveRow {
  teamId: string;
  rank: number;
  prevRank: number | null;
  /** positive = moved up */
  change: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  streak: string;
  result: "W" | "L" | "T" | null;
}

export interface OddsMoveRow {
  teamId: string;
  before: number;
  after: number;
  delta: number;
  champAfter: number;
}

export interface RecapPlayoffOdds {
  /** results through these weeks */
  fromWeek: number | null;
  toWeek: number | null;
  rows: OddsMoveRow[];
}

export interface PreviewSide {
  teamId: string;
  projected: number;
  /** pre-game win probability; null when either side has no projection yet */
  winProb: number | null;
}

export interface PreviewMatchup {
  id: string;
  label: string | null;
  home: PreviewSide;
  away: PreviewSide;
  /**
   * next week is a later week of a multi-week playoff game: the combined score so far (win probabilities are for
   * the whole game)
   */
  game?: { leg: number; legs: number; homeBefore: number; awayBefore: number } | null;
}

export interface MarqueeGame {
  id: string;
  away: string;
  home: string;
  kickoff: string;
  spread: number | null;
  overUnder: number | null;
  oddsDetails: string | null;
  /** league starters playing in this game */
  starters: number;
  starterProjection: number;
}

export interface RecapNextWeek {
  week: number;
  matchups: PreviewMatchup[];
  marquee: MarqueeGame[];
  /**
   * The recap was written after this week had already kicked off (e.g. a backfilled recap): the numbers are
   * the stored pre-game projections and there is no injury report for it.
   */
  historical?: boolean;
  /** when this preview was computed (ISO); a refreshed recap only keeps a preview computed before kickoff */
  builtAt?: string;
}

export interface InjuryWatchRow {
  teamId: string;
  player: RecapPlayer;
  status: string;
  bodyPart: string | null;
  practice: string | null;
  projected: number;
  slot: string;
}

export interface RecapWeekStats {
  teams: number;
  highScore: number;
  lowScore: number;
  average: number;
  median: number;
  totalPoints: number;
  averageEfficiency: number;
}

export interface RecapContent {
  version: number;
  leagueId: string;
  leagueName: string;
  season: number;
  week: number;
  /** "Week 11" or "Week 15 · Playoffs" */
  weekLabel: string;
  /** decimals used for fantasy points (settings.scoring.decimals) */
  decimals: number;
  /** league timezone (settings.general.timezone) for rendering times */
  timezone: string;
  generatedAt: string;
  headline: string;
  intro: string;
  /** chaos week / special rule note, when configured for this week */
  specialNote: string | null;
  teams: Record<string, RecapTeam>;
  stats: RecapWeekStats;
  matchupOfWeek: MatchupOfWeek | null;
  matchups: RecapMatchup[];
  awards: RecapAward[];
  efficiency: EfficiencyRow[];
  topPerformers: TopPerformer[];
  transactions: RecapTransactions;
  standings: StandingsMoveRow[];
  /** last-place trophy holder after the week (settings.niche.tacoTrophy) */
  lastPlace: { teamId: string; trophy: string } | null;
  playoffOdds: RecapPlayoffOdds | null;
  nextWeek: RecapNextWeek | null;
  injuries: InjuryWatchRow[];
}

/** Light shape check for stored JSON of the current recap version (older or foreign rows fail). */
export function isRecapShape(v: unknown): v is RecapContent {
  if (!v || typeof v !== "object") return false;
  const c = v as Partial<RecapContent>;
  return c.version === RECAP_VERSION && typeof c.headline === "string" && Array.isArray(c.matchups) && Array.isArray(c.awards) && !!c.teams && typeof c.teams === "object";
}

/**
 * A stored recap that can be shown as it is (anything else gets rebuilt): the current shape, and a playoff week
 * written after matchups started carrying their multi-week game context (`game`).
 */
export function isRecapContent(v: unknown): v is RecapContent {
  if (!isRecapShape(v)) return false;
  return v.matchups.every((m) => !m || typeof m !== "object" || (m as Partial<RecapMatchup>).kind === "REGULAR" || "game" in m);
}

/** The first name in front of a recap team's name: the snapshot's own (the manager when the recap was made). */
export function recapTeamManager(team: Pick<RecapTeam, "owner" | "manager">): string | null {
  if (team.manager !== undefined) return team.manager?.trim() || null;
  return firstNameOf(team.owner);
}

/**
 * A stored recap's teams, each with its logo as it is today (`liveLogos`: team id → logo URL). A logo is the team's
 * identity, not part of the week's story, and the image a recap was written with is deleted once it is replaced and
 * nothing else uses it (a broken image otherwise). A team missing from `liveLogos` keeps what the recap stored.
 */
export function withLiveLogos(teams: Record<string, RecapTeam>, liveLogos: ReadonlyMap<string, string | null>): Record<string, RecapTeam> {
  return Object.fromEntries(Object.entries(teams).map(([id, t]) => [id, liveLogos.has(id) ? { ...t, logoUrl: liveLogos.get(id) ?? null } : t]));
}
