// Shared payload shapes for live events (server publishes, client consumes).

/** topic league:<id>, type "score.update" — one per matchup whose score changed */
export interface ScoreUpdateEvent {
  matchupId: string;
  week: number;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number;
  awayScore: number;
  homeProjected: number;
  awayProjected: number;
  homeWinProb: number;
  status: string;
}

/** topic league:<id>, type "player.points" — a player's fantasy points changed (live) */
export interface PlayerPointsEvent {
  playerId: string;
  week: number;
  points: number;
  delta: number;
  description?: string;
  teamIds: string[]; // fantasy teams that roster the player
}

/** topic league:<id>, type "scoring.play" — big play / touchdown ticker */
export interface ScoringPlayEvent {
  id: string;
  /** fantasy week the play counts toward */
  week: number;
  playerId: string;
  playerName: string;
  position: string;
  nflTeam: string | null;
  statKey: string;
  points: number;
  description: string;
  fantasyTeamId: string | null;
  at: string;
}

/** topic league:<id>, type "scores.refresh" — clients should router.refresh() */
export interface ScoresRefreshEvent {
  week: number;
}

/**
 * Live events (topic league:<id>) after which the Roster tab's red dot re-asks GET /api/team/lineup-status: games
 * moving (a game kicking off locks spots; injuries arrive with the refresh) and roster changes (trades, waiver runs,
 * adds/drops). Not player.points: a player's points can't change whether a lineup must be fixed.
 */
export const LINEUP_STATUS_EVENTS = ["nfl.games", "scores.refresh", "trade.update", "waivers.processed", "transaction"] as const;
export type LineupStatusEvent = (typeof LINEUP_STATUS_EVENTS)[number];

/** GET /api/team/lineup-status: does my lineup for the current week need fixing (the Roster tab's red dot)? */
export interface LineupStatus {
  mustFix: boolean;
  /** the alert's title ("QB spot is empty"), read to screen readers */
  reason: string | null;
}
