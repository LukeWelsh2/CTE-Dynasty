// Client memory of the newest live values (no React). The realtime client (./client) records every event here before
// any handler runs, so a component can ask "is there a value newer than what the server rendered?".
//
// Why: a live screen patches itself from events at once, then a router.refresh() (or a navigation, or the router's
// back/forward cache) hands it server props. Those props were read from the database at some moment; an event published
// after that moment carries a newer value than the props. Without this memory, replacing the local copy with the props
// stepped the screen back to the older value until the next refresh (the "rollbacks" of the live measurements).
//
// The rule (asOf): a server-rendered live surface takes `asOf = Date.now()` BEFORE its database reads and passes it with
// its props. Events carry `at`, the publishing server's clock (the bus stamps the envelope), and the pipeline publishes a
// value only after writing it, so:
//   - at < asOf: the value was written before the page read the database, so the props already hold it (or newer);
//   - at >= asOf: the props may predate it, so the stored value wins. A tie counts as newer: keeping a value the screen
//     already shows can never step the screen back; at worst it is briefly behind the database until the next event or
//     refresh, which carries a later asOf.
// Same process, same clock: events and pages come from the one Next server (CLI-run jobs publish nothing).
//
// Kept per league topic ("league:<id>"; player points depend on the league's scoring), latest value per key:
//   score.update   by matchup id         (only the newest fantasy week seen; older weeks are dropped)
//   player.points  by player id          (only the newest fantasy week seen)
//   nfl.games      by NFL game id        (only the newest season/week seen)
// and at most MAX_LEAGUES leagues (least recently written dropped), so memory stays a few hundred small entries.

import type { PlayerPointsEvent, ScoreUpdateEvent } from "./events";
import type { GameLite, NflGamesEvent } from "@/lib/live/types";

/** The realtime envelope (LiveEvent in ./client, repeated here so this module has no client-only import). */
export interface LiveEnvelope {
  topic: string;
  type: string;
  data: unknown;
  /** ISO time the server published the event */
  at: string;
}

/** A remembered value and the server time (epoch ms) of the event that carried it. */
export interface Stamped<T> {
  value: T;
  at: number;
}

/** Epoch ms a server render read the database from (taken before its reads); missing = no overlay. */
export type AsOf = number | null | undefined;

const MAX_LEAGUES = 4;

/** at >= asOf: the event may be newer than the server render. No asOf (a surface that passes none) never overlays. */
export function isNewer(at: number, asOf: AsOf): boolean {
  return typeof asOf === "number" && Number.isFinite(asOf) && at >= asOf;
}

/** Latest value per key for one "generation" (a fantasy week, or an NFL season/week): a newer generation clears it. */
class Slot<T> {
  gen = -Infinity;
  readonly byKey = new Map<string, Stamped<T>>();

  put(gen: number, key: string, value: T, at: number): boolean {
    if (gen < this.gen) return false; // an older week than the one being followed: not kept
    if (gen > this.gen) {
      this.byKey.clear();
      this.gen = gen;
    }
    const had = this.byKey.get(key);
    if (had && had.at > at) return false; // an older event arriving late never replaces a newer one
    this.byKey.set(key, { value, at });
    return true;
  }

  get(gen: number | null, key: string, asOf: AsOf): Stamped<T> | null {
    if (gen !== null && gen !== this.gen) return null;
    const hit = this.byKey.get(key);
    return hit && isNewer(hit.at, asOf) ? hit : null;
  }

  since(gen: number | null, asOf: AsOf): Map<string, Stamped<T>> {
    const out = new Map<string, Stamped<T>>();
    if (gen !== null && gen !== this.gen) return out;
    for (const [k, v] of this.byKey) if (isNewer(v.at, asOf)) out.set(k, v);
    return out;
  }
}

interface LeagueMemory {
  scores: Slot<ScoreUpdateEvent>;
  points: Slot<PlayerPointsEvent>;
  games: Slot<GameLite>;
}

const gameGen = (season: number, week: number) => season * 100 + week;
const leagueTopic = (leagueId: string) => `league:${leagueId}`;

export interface LiveStore {
  /** Remember the values an event carries (score.update, player.points, nfl.games on a league topic); others are ignored. */
  record(evt: LiveEnvelope): void;
  /** The newest score.update for a matchup, if newer than asOf. */
  score(leagueId: string, matchupId: string, asOf: AsOf): Stamped<ScoreUpdateEvent> | null;
  /** Every remembered score.update newer than asOf, by matchup id. */
  scoresSince(leagueId: string, asOf: AsOf): Map<string, Stamped<ScoreUpdateEvent>>;
  /** A player's newest live points in a fantasy week, if newer than asOf. */
  points(leagueId: string, week: number, playerId: string, asOf: AsOf): Stamped<PlayerPointsEvent> | null;
  /** Every remembered player.points of a fantasy week newer than asOf, by player id. */
  pointsSince(leagueId: string, week: number, asOf: AsOf): Map<string, Stamped<PlayerPointsEvent>>;
  /** An NFL game's newest state, if newer than asOf. */
  game(leagueId: string, gameId: string, asOf: AsOf): Stamped<GameLite> | null;
  /** Every remembered NFL game newer than asOf, by game id. */
  gamesSince(leagueId: string, asOf: AsOf): Map<string, Stamped<GameLite>>;
  /** Forget everything (tests). */
  clear(): void;
}

export function createLiveStore(maxLeagues = MAX_LEAGUES): LiveStore {
  const leagues = new Map<string, LeagueMemory>();

  const read = (leagueId: string) => leagues.get(leagueTopic(leagueId));
  function write(topic: string): LeagueMemory {
    let mem = leagues.get(topic);
    if (mem) leagues.delete(topic); // re-insert: Map order is the least-recently-written order
    else mem = { scores: new Slot(), points: new Slot(), games: new Slot() };
    leagues.set(topic, mem);
    while (leagues.size > maxLeagues) leagues.delete(leagues.keys().next().value as string);
    return mem;
  }

  return {
    record(evt) {
      if (!evt || typeof evt.topic !== "string" || !evt.topic.startsWith("league:")) return;
      if (evt.type !== "score.update" && evt.type !== "player.points" && evt.type !== "nfl.games") return;
      const at = Date.parse(evt.at);
      if (!Number.isFinite(at) || !evt.data || typeof evt.data !== "object") return;
      if (evt.type === "score.update") {
        const d = evt.data as ScoreUpdateEvent;
        if (typeof d.matchupId !== "string" || typeof d.week !== "number") return;
        write(evt.topic).scores.put(d.week, d.matchupId, d, at);
      } else if (evt.type === "player.points") {
        const d = evt.data as PlayerPointsEvent;
        if (typeof d.playerId !== "string" || typeof d.week !== "number" || typeof d.points !== "number") return;
        write(evt.topic).points.put(d.week, d.playerId, d, at);
      } else {
        const d = evt.data as NflGamesEvent;
        if (!Array.isArray(d.games) || typeof d.season !== "number" || typeof d.week !== "number") return;
        const mem = write(evt.topic);
        for (const g of d.games) if (g && typeof g.id === "string") mem.games.put(gameGen(d.season, d.week), g.id, g, at);
      }
    },
    score: (leagueId, matchupId, asOf) => read(leagueId)?.scores.get(null, matchupId, asOf) ?? null,
    scoresSince: (leagueId, asOf) => read(leagueId)?.scores.since(null, asOf) ?? new Map(),
    points: (leagueId, week, playerId, asOf) => read(leagueId)?.points.get(week, playerId, asOf) ?? null,
    pointsSince: (leagueId, week, asOf) => read(leagueId)?.points.since(week, asOf) ?? new Map(),
    game: (leagueId, gameId, asOf) => read(leagueId)?.games.get(null, gameId, asOf) ?? null,
    gamesSince: (leagueId, asOf) => read(leagueId)?.games.since(null, asOf) ?? new Map(),
    clear: () => leagues.clear(),
  };
}

/** The page's store: one per browser tab, fed by the realtime client. */
export const liveStore: LiveStore = createLiveStore();
