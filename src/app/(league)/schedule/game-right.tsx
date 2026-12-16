// The right column of a My Games row (Schedule): a caps label (live, odds, a playoff game's weeks) over a condensed
// number. Shared by the server page (every row) and the live client column of the current week's game
// (LiveGameRight), so it is neither a server nor a client module.
import type { ScheduleGame } from "@/lib/live/schedule";
import { fmtScore, wpPercent } from "@/lib/live/format";
import { LiveDot } from "@/components/ui/core";
import { gameResultFor, legLabel } from "@/components/scoring/playoff-game";
import { cn } from "@/lib/utils";
import { myGameState, sidesFor } from "./logic";

/** The right column: a caps label (live, odds, a playoff game's weeks) over a condensed number, or the number alone. */
export function Right({ label, children }: { label?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      {label != null && <span className="t-label flex items-center gap-1 whitespace-nowrap text-muted">{label}</span>}
      <span className="whitespace-nowrap font-score text-score-row text-ink">{children}</span>
    </span>
  );
}

export function ResultLetter({ r }: { r: "W" | "L" | "T" }) {
  return <span className={cn("mr-1 font-sans text-headline", r === "W" ? "text-win" : r === "L" ? "text-loss" : "text-muted")}>{r}</span>;
}

/**
 * One team's game on the right of its row: the result and score once final, the live score, the odds over the
 * projections before kickoff, or Upcoming; a week of a multi-week playoff game shows the game's combined score.
 * `result` is the row label's ", won 120.5–98.2" (empty until the game is decided).
 */
export function gameRight(g: ScheduleGame, teamId: string, decimals: number): { right: React.ReactNode; result: string } {
  const sides = sidesFor(g, teamId)!;
  const f = (n: number) => fmtScore(n, decimals);
  if (g.game) {
    // a week of a multi-week playoff game: the game's combined score once it has started, its result once decided
    const game = g.game;
    const [a, b] = sides.home ? [game.homeTotal, game.awayTotal] : [game.awayTotal, game.homeTotal];
    const res = gameResultFor(game, teamId);
    const started = game.parts.some((p) => p.status !== "UPCOMING");
    const wp = g.homeWinProb === null ? null : sides.home ? g.homeWinProb : 1 - g.homeWinProb;
    const result = res ? `, ${res === "W" ? "won" : res === "L" ? "lost" : "tied"} ${f(a)}–${f(b)}` : "";
    const right = res ? (
      <Right label={`${game.legs} Wks`}>
        <ResultLetter r={res} />
        {f(a)}–{f(b)}
      </Right>
    ) : started ? (
      <Right
        label={
          <>
            {g.status === "LIVE" && <LiveDot />}
            {legLabel(game)}
          </>
        }
      >
        {f(a)}–{f(b)}
      </Right>
    ) : (
      <Right label={wp === null ? legLabel(game) : `${wpPercent(wp)}% To Win`}>
        <span className="text-muted">–</span>
      </Right>
    );
    return { right, result };
  }
  const st = myGameState(g, teamId);
  const result = st.kind === "final" ? `, ${st.result === "W" ? "won" : st.result === "L" ? "lost" : "tied"} ${f(st.mine)}–${f(st.theirs)}` : "";
  // a final game needs no caps label: the W / L already says it
  const right =
    st.kind === "final" ? (
      <Right>
        <ResultLetter r={st.result} />
        {f(st.mine)}–{f(st.theirs)}
      </Right>
    ) : st.kind === "live" ? (
      <Right
        label={
          <>
            <LiveDot />
            Live
          </>
        }
      >
        <span className={st.mine >= st.theirs ? "" : "text-muted"}>{f(st.mine)}</span>–<span className={st.mine >= st.theirs ? "text-muted" : ""}>{f(st.theirs)}</span>
      </Right>
    ) : st.kind === "pre" ? (
      <Right label={st.winProb === null ? "Projected" : `${wpPercent(st.winProb)}% To Win`}>
        <span className="text-muted">
          {fmtScore(st.mine, 1)}–{fmtScore(st.theirs, 1)}
        </span>
      </Right>
    ) : (
      <Right label="Upcoming">
        <span className="text-muted">–</span>
      </Right>
    );
  return { right, result };
}
