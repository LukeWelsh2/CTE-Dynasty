// The browser's live value store (@/lib/realtime/live-store): what it keeps from the realtime events, the asOf rule
// (a value is newer than a server render when its event was published at or after the render's asOf), the week /
// season generations and the bound on leagues. Invented ids only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLiveStore, isNewer, type LiveEnvelope } from "@/lib/realtime/live-store";
import type { PlayerPointsEvent, ScoreUpdateEvent } from "@/lib/realtime/events";
import type { GameLite } from "@/lib/live/types";

const T0 = Date.parse("2026-12-13T18:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function score(matchupId: string, week: number, home: number, away: number, status = "LIVE"): ScoreUpdateEvent {
  return { matchupId, week, homeTeamId: "h", awayTeamId: "a", homeScore: home, awayScore: away, homeProjected: home + 10, awayProjected: away + 10, homeWinProb: 0.5, status };
}
const points = (playerId: string, week: number, pts: number): PlayerPointsEvent => ({ playerId, week, points: pts, delta: 1, teamIds: ["h"] });
function game(id: string, homeScore: number, over: Partial<GameLite> = {}): GameLite {
  return { id, homeTeam: "KC", awayTeam: "BUF", state: "in", statusDetail: null, homeScore, awayScore: 0, period: 2, clock: "5:00", possession: null, redZone: false, startTime: iso(T0), spread: null, overUnder: null, oddsDetails: null, broadcast: null, ...over };
}
const env = (topic: string, type: string, data: unknown, at: number): LiveEnvelope => ({ topic, type, data, at: iso(at) });
const L = "lg1";
const TOPIC = `league:${L}`;

test("isNewer: at or after asOf counts as newer; no asOf never overlays", () => {
  assert.equal(isNewer(T0, T0), true, "a tie keeps the live value (it can never step the screen back)");
  assert.equal(isNewer(T0 + 1, T0), true);
  assert.equal(isNewer(T0 - 1, T0), false, "published before the render read the database: the props have it");
  assert.equal(isNewer(T0, undefined), false);
  assert.equal(isNewer(T0, null), false);
  assert.equal(isNewer(T0, Number.NaN), false);
});

test("live store: score.update by matchup, only when newer than asOf", () => {
  const s = createLiveStore();
  s.record(env(TOPIC, "score.update", score("m1", 14, 50, 40), T0 + 100));
  assert.equal(s.score(L, "m1", T0)?.value.homeScore, 50);
  assert.equal(s.score(L, "m1", T0 + 100)?.at, T0 + 100, "tie: newer");
  assert.equal(s.score(L, "m1", T0 + 101), null, "the render read after the event: its props win");
  assert.equal(s.score(L, "m2", T0), null);
  assert.equal(s.score("other", "m1", T0), null, "per league");
  assert.equal(s.score(L, "m1", undefined), null);
  assert.deepEqual([...s.scoresSince(L, T0).keys()], ["m1"]);
});

test("live store: an older event arriving late never replaces a newer one; the same time does", () => {
  const s = createLiveStore();
  s.record(env(TOPIC, "score.update", score("m1", 14, 60, 40), T0 + 200));
  s.record(env(TOPIC, "score.update", score("m1", 14, 55, 40), T0 + 100));
  assert.equal(s.score(L, "m1", T0)?.value.homeScore, 60);
  s.record(env(TOPIC, "score.update", score("m1", 14, 61, 40), T0 + 200));
  assert.equal(s.score(L, "m1", T0)?.value.homeScore, 61, "same publish time: the later message wins");
});

test("live store: a newer fantasy week clears the older one; an older week is ignored", () => {
  const s = createLiveStore();
  s.record(env(TOPIC, "score.update", score("m14", 14, 50, 40), T0));
  s.record(env(TOPIC, "player.points", points("p1", 14, 12.5), T0));
  s.record(env(TOPIC, "score.update", score("m15", 15, 1, 2), T0 + 10));
  assert.equal(s.score(L, "m14", T0), null, "week 14 dropped once week 15 arrives");
  assert.equal(s.score(L, "m15", T0)?.value.awayScore, 2);
  s.record(env(TOPIC, "score.update", score("m14b", 14, 9, 9), T0 + 20));
  assert.equal(s.score(L, "m14b", T0), null, "an older week arriving later is not kept");
  // player points have their own week
  assert.equal(s.points(L, 14, "p1", T0)?.value.points, 12.5);
  s.record(env(TOPIC, "player.points", points("p2", 15, 3), T0 + 30));
  assert.equal(s.points(L, 14, "p1", T0), null);
  assert.equal(s.points(L, 15, "p2", T0)?.value.points, 3);
  assert.equal(s.points(L, 14, "p2", T0), null, "asked for another week");
  assert.deepEqual([...s.pointsSince(L, 15, T0).keys()], ["p2"]);
  assert.equal(s.pointsSince(L, 14, T0).size, 0);
});

test("live store: nfl.games by game id, per season and week", () => {
  const s = createLiveStore();
  s.record(env(TOPIC, "nfl.games", { season: 2026, week: 14, games: [game("g1", 7), game("g2", 3)] }, T0));
  assert.equal(s.game(L, "g1", T0)?.value.homeScore, 7);
  assert.deepEqual([...s.gamesSince(L, T0).keys()].sort(), ["g1", "g2"]);
  s.record(env(TOPIC, "nfl.games", { season: 2026, week: 14, games: [game("g1", 14)] }, T0 + 5));
  assert.equal(s.game(L, "g1", T0)?.value.homeScore, 14);
  assert.equal(s.game(L, "g2", T0 + 1), null, "g2's value is older than this asOf");
  s.record(env(TOPIC, "nfl.games", { season: 2027, week: 1, games: [game("n1", 0)] }, T0 + 10));
  assert.equal(s.game(L, "g1", T0), null, "a new season / week clears the games");
  assert.equal(s.game(L, "n1", T0)?.value.id, "n1");
});

test("live store: ignores other topics, types and malformed events", () => {
  const s = createLiveStore();
  s.record(env("user:u1", "score.update", score("m1", 14, 1, 1), T0));
  s.record(env(TOPIC, "scores.refresh", { week: 14 }, T0));
  s.record(env(TOPIC, "score.update", { week: 14 }, T0));
  s.record(env(TOPIC, "player.points", { playerId: "p1", week: 14 }, T0));
  s.record(env(TOPIC, "nfl.games", { season: 2026, week: 14, games: "x" }, T0));
  s.record({ topic: TOPIC, type: "score.update", data: score("m1", 14, 1, 1), at: "not a time" });
  s.record(null as unknown as LiveEnvelope);
  assert.equal(s.scoresSince(L, 0).size, 0);
  assert.equal(s.pointsSince(L, 14, 0).size, 0);
  assert.equal(s.gamesSince(L, 0).size, 0);
});

test("live store: bounded to the most recently written leagues", () => {
  const s = createLiveStore(2);
  s.record(env("league:a", "score.update", score("ma", 14, 1, 1), T0));
  s.record(env("league:b", "score.update", score("mb", 14, 1, 1), T0));
  s.record(env("league:a", "score.update", score("ma", 14, 2, 1), T0 + 1)); // a is now the most recent
  s.record(env("league:c", "score.update", score("mc", 14, 1, 1), T0 + 2));
  assert.equal(s.score("b", "mb", T0), null, "least recently written league dropped");
  assert.equal(s.score("a", "ma", T0)?.value.homeScore, 2);
  assert.equal(s.score("c", "mc", T0)?.value.homeScore, 1);
  s.clear();
  assert.equal(s.score("a", "ma", T0), null);
});
