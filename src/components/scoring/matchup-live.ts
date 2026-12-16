// The Matchup page's live score state (MatchupView, /scoring/[id]): how a score.update moves it, and whether the page
// is the live week at all. Pure (no React, no database), so the multi-week patchers are unit-tested
// (tests/scoring-live.test.ts) without the page's client module.
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { patchGameWeek, type PlayoffGameContext } from "./playoff-game";

/**
 * The matchup as the page holds it. `homeWinProb`: the week's own. `game`: a week of a multi-week playoff game — its
 * combined score and week-of-game, with the home team's chance to win the whole game (shown instead of the week's odds).
 */
export interface MatchupScoreState {
  id: string;
  week: number;
  status: string;
  homeWinProb: number;
  label: string | null;
  game?: (PlayoffGameContext & { homeWinProb: number }) | null;
}

/** A score.update on the matchup: its state and odds (a week of a multi-week playoff game: the whole game's odds and
 *  that week's score in the game; the week's own odds stay until a refresh reloads them). */
export function applyMatchupScore(x: MatchupScoreState, u: ScoreUpdateEvent): MatchupScoreState {
  return { ...x, status: u.status, homeWinProb: x.game ? x.homeWinProb : u.homeWinProb, game: x.game ? { ...patchGameWeek(x.game, x.id, u.homeScore, u.awayScore, u.status), homeWinProb: u.homeWinProb } : x.game };
}
