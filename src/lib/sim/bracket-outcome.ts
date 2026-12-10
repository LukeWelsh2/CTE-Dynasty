// Exact outcome chances for one bracket from its games' win chances (pure; no simulation, no DB).
// Used for the Toilet Bowl's Last Place Odds: in a loser-advances bracket the team that "advances" out of the final
// finishes last. Games already final are certain, a game on the board uses its stored live win chance, and a pairing
// that isn't set yet is weighted over every way it can still come out, each with a chance from `beats`.

export interface OutcomeSide {
  teamId: string | null;
  /** stored chance to win the game (live / upcoming games), else null */
  winProb: number | null;
  won: boolean;
  lost: boolean;
}

export interface OutcomeGame {
  slot: number;
  bye: boolean;
  status: "PROJECTED" | "UPCOMING" | "LIVE" | "FINAL";
  home: OutcomeSide;
  away: OutcomeSide;
}

export interface OutcomeRound {
  /** weeks the round's games span (multi-week rounds sum scores) */
  weeks: number;
  /** the round's tree games (slot s is fed by slots 2s−1 and 2s of the round before) */
  games: OutcomeGame[];
}

/** P(a beats b) over `weeks` weeks. */
export type BeatsFn = (a: string, b: string, weeks: number) => number;

type Dist = Map<string, number>;

const add = (d: Dist, id: string, p: number) => {
  if (p > 0) d.set(id, (d.get(id) ?? 0) + p);
};

/**
 * Chance that each team is the one that comes out of the bracket's final: the winner, or (loserAdvances, the toilet
 * bowl) the team that loses every game it plays. Teams with no way through are left out. The chances sum to 1 when
 * the bracket's first round is set.
 */
export function bracketOutcomeOdds(rounds: readonly OutcomeRound[], beats: BeatsFn, opts: { loserAdvances: boolean }): Map<string, number> {
  const adv = (pa: number, a: string, b: string, out: Dist, w: number, stored: number | null) => {
    const pWin = stored ?? beats(a, b, w);
    // the team that advances: the winner, or in a loser-advances bracket the loser
    add(out, a, pa * (opts.loserAdvances ? 1 - pWin : pWin));
    add(out, b, pa * (opts.loserAdvances ? pWin : 1 - pWin));
  };
  const game = (g: OutcomeGame, w: number, feeds: [Dist | null, Dist | null] | null): Dist => {
    const out: Dist = new Map();
    const h = g.home.teamId;
    const a = g.away.teamId;
    if (g.bye) {
      const id = h ?? a;
      if (id) out.set(id, 1);
      return out;
    }
    if (g.status === "FINAL" && h && a) {
      const winner = g.home.won ? h : g.away.won ? a : null;
      if (winner) {
        out.set(opts.loserAdvances ? (winner === h ? a : h) : winner, 1);
        return out;
      }
    }
    if (h && a) {
      adv(1, h, a, out, w, g.home.winProb);
      return out;
    }
    // not set yet: every pairing the feeders can still produce
    const [da, db] = feeds ?? [null, null];
    if (da && db) {
      for (const [x, px] of da) for (const [y, py] of db) adv(px * py, x, y, out, w, null);
      return out;
    }
    const known = h ?? a;
    const lone = da ?? db;
    if (known && lone) {
      for (const [y, py] of lone) adv(py, known, y, out, w, null);
      return out;
    }
    return lone ? new Map(lone) : out;
  };
  let prev = new Map<number, Dist>();
  for (const [r, rd] of rounds.entries()) {
    const cur = new Map<number, Dist>();
    for (const g of rd.games) cur.set(g.slot, game(g, Math.max(1, rd.weeks), r === 0 ? null : [prev.get(2 * g.slot - 1) ?? null, prev.get(2 * g.slot) ?? null]));
    prev = cur;
  }
  const finals = [...prev.entries()].sort((x, y) => x[0] - y[0]);
  return finals[0]?.[1] ?? new Map();
}

/**
 * A `beats` from each team's weekly scoring (mean and standard deviation): normal difference of the two teams'
 * totals over the weeks. Unknown teams are a coin flip.
 */
export function beatsFromWeekly(mean: ReadonlyMap<string, number>, sd: number): BeatsFn {
  return (a, b, weeks) => {
    const ma = mean.get(a);
    const mb = mean.get(b);
    if (ma === undefined || mb === undefined) return 0.5;
    const s = Math.sqrt(2 * weeks) * sd;
    if (s < 0.01) return ma > mb ? 1 : ma < mb ? 0 : 0.5;
    return normCdf(((ma - mb) * weeks) / s);
  };
}

function normCdf(z: number): number {
  // Abramowitz–Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
