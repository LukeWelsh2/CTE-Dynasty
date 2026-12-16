"use client";
/**
 * The bracket game sheet (bracket-spec §4; REF/57): what a tap on a bracket card opens.
 * - LIVE / UPCOMING / FINAL with a matchup row: the Matchup scoreboard (MatchupHeader, the seed in the badge), then
 *   each team's starters with PTS · PROJ (final: PTS; live: only players still to finish, then "N finished: …"), then the two team
 *   rows; Open Matchup (primary for your own game). Multi-week games show the combined score and which week this is.
 * - PROJECTED ("if the season ended today"): two team rows with each side's best-lineup projection and chance to win.
 * - TBD: who plays whom once the round before ends, and the known team's row.
 * - Bye: "Team · Bye" — who skips which round and where they start.
 * Team rows open the team's roster (/teams/[id]).
 *
 * Exported props (frozen): BracketGameSheet({ open, onClose, game, rows, context, teams, myTeamId, decimals, tz }) and
 * BoardTeam ({ id, name, abbrev, logoUrl, primaryColor, secondaryColor, record, owner }).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/client";
import { ButtonLink, Note, SectionBarSkeleton, Skeleton, TeamLogo, TeamName } from "@/components/ui/core";
import { BarTotal, RosterRow, RosterStat, SectionBar, SlotPill, YouTag, fmtPoints } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { MatchupHeader, type MatchupHeaderSide } from "@/components/ui/matchup-header";
import { loadBracketGameAction, projectBracketGameAction, type BracketSheetCell, type BracketSheetData, type BracketSheetSide, type ProjectedPair } from "@/lib/playoffs/actions";
import type { BracketGameView, BracketSide } from "@/lib/playoffs/view";
import type { GameLite } from "@/lib/live/types";
import { fmtScore, gameStatusLabel, opponentLabel } from "@/lib/live/format";
import { ordinal } from "@/lib/utils";

export interface BoardTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  /** "9–2" */
  record: string;
  /** the manager's name for the team row */
  owner: string | null;
}

export interface BracketGameSheetProps {
  open: boolean;
  onClose: () => void;
  game: BracketGameView | null;
  /** the card's rows top → bottom */
  rows: [BracketSide, BracketSide] | null;
  /** the bye sentence: the first round's heading and the next round's heading / first week */
  context: { firstHeading: string; nextHeading: string | null; nextWeek: number | null };
  teams: Record<string, BoardTeam>;
  myTeamId: string | null;
  decimals: number;
  tz: string;
}

const weeksText = (ws: readonly number[]) => (ws.length > 1 ? `Weeks ${ws[0]}–${ws[ws.length - 1]}` : ws.length ? `Week ${ws[0]}` : "");
const pct = (p: number) => `${Math.round(p * 100)}%`;
const lower = (s: string) => s.replace(/^\w/, (c) => c.toLowerCase());

export function BracketGameSheet({ open, onClose, game, rows, context, teams, myTeamId, decimals, tz }: BracketGameSheetProps) {
  // keep the last game while the sheet animates closed
  const [shown, setShown] = useState<{ game: BracketGameView; rows: [BracketSide, BracketSide] } | null>(null);
  useEffect(() => {
    if (game && rows) setShown({ game, rows });
  }, [game, rows]);
  const g = game ?? shown?.game ?? null;
  const r = rows ?? shown?.rows ?? null;
  if (!g || !r) return <Modal open={false} onClose={onClose}>{null}</Modal>;
  let [a, c] = r;
  if (c.team && c.team.id === myTeamId) [a, c] = [c, a]; // your team on the left, as on Matchup
  const wk = weeksText(g.weeks);

  if (g.bye) {
    const t = a.team ?? c.team;
    const side = a.team ? a : c;
    return (
      <Modal open={open} onClose={onClose} title={t ? `${t.abbrev} · Bye` : "Bye"} subtitle={wk}>
        {t && (
          <p className="text-body text-ink">
            <TeamName team={t} wrap />
            {side.seed !== null ? `, the ${ordinal(side.seed)} seed,` : ""} skips the {context.firstHeading}
            {context.nextHeading ? ` and starts in the ${context.nextHeading}${context.nextWeek ? `, Week ${context.nextWeek}` : ""}` : ""}.
          </p>
        )}
        {t && (
          <div className="mt-4">
            <SectionBar title="Team" value={side.seed !== null ? <BarTotal label="Seed" value={side.seed} /> : undefined} sticky={false} as="h3">
              <TeamRow side={side} team={teams[t.id]} mine={t.id === myTeamId} />
            </SectionBar>
          </div>
        )}
      </Modal>
    );
  }

  if (!a.team || !c.team) {
    const known = a.team ? a : c.team ? c : null;
    const other = known === a ? c : a;
    const text = known ? (
      <>
        <TeamName team={known.team!} wrap /> plays the {lower(other.placeholder ?? "team to be decided")}. Set when the round before ends.
      </>
    ) : (
      `The ${lower(a.placeholder ?? "team to be decided")} plays the ${lower(c.placeholder ?? "team to be decided")}. Set when the round before ends.`
    );
    return (
      <Modal open={open} onClose={onClose} title={g.label} subtitle={wk}>
        <p className="text-body text-ink">{text}</p>
        {known && (
          <div className="mt-4">
            <SectionBar title="Team" value={known.seed !== null ? <BarTotal label="Seed" value={known.seed} /> : undefined} sticky={false} as="h3">
              <TeamRow side={known} team={teams[known.team!.id]} mine={known.team!.id === myTeamId} />
            </SectionBar>
          </div>
        )}
      </Modal>
    );
  }

  const sub =
    g.status === "LIVE" ? `${wk} · Live` : g.status === "FINAL" ? `${wk} · Final` : g.status === "PROJECTED" ? `${wk} · if the season ended today` : wk;
  return (
    <Modal open={open} onClose={onClose} title={g.label} subtitle={sub}>
      {g.status === "PROJECTED" || !g.matchupId ? (
        <ProjectedBody key={g.key} g={g} a={a} c={c} teams={teams} myTeamId={myTeamId} projected={g.status === "PROJECTED"} />
      ) : (
        <GameBody key={`${g.key}-${g.matchupId}`} g={g} a={a} c={c} teams={teams} myTeamId={myTeamId} decimals={decimals} tz={tz} open={open} />
      )}
    </Modal>
  );
}

function seedsValue(a: BracketSide, c: BracketSide) {
  const v = [a.seed, c.seed].filter((x): x is number => x !== null);
  return v.length ? <BarTotal label={v.length > 1 ? "Seeds" : "Seed"} value={v.join(" · ")} /> : undefined;
}

/**
 * A team row: logo 40, name (+ YOU), "3 seed · 8–3 · manager", chevron → the team's roster; optional stat columns. The
 * sub-line names the manager in full, so the name carries no first name in front (docs/DESIGN.md §4.4); a team with
 * no manager line gets it from the league map.
 */
function TeamRow({ side, team, mine, stats }: { side: BracketSide; team: BoardTeam | undefined; mine: boolean; stats?: React.ReactNode }) {
  const t = side.team!;
  const parts = [side.seed !== null ? `${side.seed} seed` : null, team?.record || null, team?.owner || null, side.median ? `Median ${side.median}` : null].filter(Boolean);
  return (
    <Link
      href={`/teams/${t.id}`}
      className="flex min-h-16 items-center gap-3 border-b border-line py-2 transition-colors duration-press last:border-b-0 active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
    >
      <TeamLogo team={t} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center">
          <TeamName team={t} manager={team?.owner ? null : undefined} className="text-headline text-ink" />
          {mine && <YouTag />}
        </span>
        <span className="mt-0.5 block truncate text-footnote text-muted">{parts.join(" · ")}</span>
      </span>
      {stats}
      <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
    </Link>
  );
}

function ProjectedBody({ g, a, c, teams, myTeamId, projected }: { g: BracketGameView; a: BracketSide; c: BracketSide; teams: Record<string, BoardTeam>; myTeamId: string | null; projected: boolean }) {
  const [data, setData] = useState<ProjectedPair | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    // a game with stored projections (upcoming, no matchup row yet) uses them; else ask for each side's best lineup
    if (a.projected !== null && c.projected !== null && a.winProb !== null) {
      setData({ projected: { [a.team!.id]: a.projected, [c.team!.id]: c.projected }, winProb: { [a.team!.id]: a.winProb, [c.team!.id]: c.winProb ?? 1 - a.winProb } });
      return;
    }
    projectBracketGameAction({ teamIds: [a.team!.id, c.team!.id], weeks: g.weeks }).then((res) => {
      if (!live) return;
      if (res.ok) setData(res.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [a, c, g.weeks]);
  const stats = (s: BracketSide) => {
    const id = s.team!.id;
    const p = data?.projected[id] ?? null;
    const w = data?.winProb[id] ?? null;
    return (
      <>
        <RosterStat label="Proj" value={data ? (p !== null ? p.toFixed(1) : "–") : <Skeleton className="h-3.5 w-9" />} />
        <RosterStat label="Win" value={data ? (w !== null ? pct(w) : "–") : <Skeleton className="h-3.5 w-7" />} tone={w === null ? undefined : w > 0.5 ? "good" : w < 0.5 ? "bad" : undefined} />
      </>
    );
  };
  const week = g.weeks[0];
  return (
    <SectionBar
      title="Teams"
      value={seedsValue(a, c)}
      sticky={false}
      as="h3"
      info={
        <p>
          {projected ? `If the season ended today, these two would meet in ${weeksText(g.weeks) || `Week ${week}`}. ` : ""}
          Projections are each team&apos;s best lineup for {g.weeks.length > 1 ? "those weeks" : "that week"}; <b>Win</b> is the chance from those projections.
        </p>
      }
      infoTitle="About these projections"
    >
      {[a, c].map((s) => (
        <TeamRow key={s.team!.id} side={s} team={teams[s.team!.id]} mine={s.team!.id === myTeamId} stats={stats(s)} />
      ))}
      {failed && <Note className="mt-2">Projections aren&apos;t available right now.</Note>}
    </SectionBar>
  );
}

function GameBody({
  g,
  a,
  c,
  teams,
  myTeamId,
  decimals,
  tz,
  open,
}: {
  g: BracketGameView;
  a: BracketSide;
  c: BracketSide;
  teams: Record<string, BoardTeam>;
  myTeamId: string | null;
  decimals: number;
  tz: string;
  open: boolean;
}) {
  const [data, setData] = useState<BracketSheetData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !g.matchupId) return;
    let live = true;
    loadBracketGameAction({ matchupId: g.matchupId }).then((res) => {
      if (!live) return;
      if (res.ok) setData(res.data);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [open, g.matchupId, g.status, a.score, c.score]);
  const mine = a.team!.id === myTeamId || c.team!.id === myTeamId;
  const teamRows = (
    <SectionBar title="Teams" value={seedsValue(a, c)} sticky={false} as="h3">
      {[a, c].map((s) => (
        <TeamRow key={s.team!.id} side={s} team={teams[s.team!.id]} mine={s.team!.id === myTeamId} />
      ))}
    </SectionBar>
  );
  const open_ = g.matchupId ? (
    <div className="mt-4">
      <ButtonLink href={`/scoring/${g.matchupId}`} variant={mine ? "primary" : "secondary"} size="lg" className="w-full">
        Open Matchup
      </ButtonLink>
    </div>
  ) : null;

  if (error) {
    return (
      <>
        <Note className="mb-4">The lineups couldn&apos;t load. {error}</Note>
        {teamRows}
        {open_}
      </>
    );
  }
  if (!data) {
    return (
      <div aria-busy="true" aria-label="Loading the game" className="space-y-3">
        <Skeleton className="h-32 w-full rounded-card" />
        <SectionBarSkeleton />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-md" />
        ))}
      </div>
    );
  }
  // the sheet's sides, oriented to the board's rows (a = left)
  const sideFor = (s: BracketSide): BracketSheetSide | null => (data.home?.team.id === s.team!.id ? data.home : data.away?.team.id === s.team!.id ? data.away : null);
  const L = sideFor(a);
  const R = sideFor(c);
  if (!L || !R) {
    return (
      <>
        {teamRows}
        {open_}
      </>
    );
  }
  const leftIsHome = data.home?.team.id === L.team.id;
  const multi = data.game && data.game.legs > 1 ? data.game : null;
  const status = multi ? multi.status : data.matchup.status;
  const final = status === "FINAL";
  const pre = status === "UPCOMING";
  // the game score (a multi-week game: the total so far) and the chance to win the whole game
  const scoreOf = (s: BracketSheetSide, home: boolean) => (multi ? (home ? multi.homeTotal : multi.awayTotal) : s.score);
  const homeWp = multi ? multi.homeWinProb : data.matchup.homeWinProb;
  const leftWp = leftIsHome ? homeWp : 1 - homeWp;
  const lScore = scoreOf(L, leftIsHome);
  const rScore = scoreOf(R, !leftIsHome);
  const side = (s: BracketSheetSide, b: BracketSide, score: number): MatchupHeaderSide => ({
    team: s.team,
    href: `/teams/${s.team.id}`,
    record: teams[s.team.id]?.record ?? s.team.record,
    badge: b.seed,
    badgeTitle: b.seed !== null ? `${ordinal(b.seed)} seed` : undefined,
    score: pre ? 0 : score,
    projected: final || pre ? s.projected : s.liveProjected,
    yetToPlay: s.yetToPlay,
    playing: s.inProgress,
    mine: s.team.id === myTeamId,
  });
  const winner = final ? (lScore > rScore ? L.team : rScore > lScore ? R.team : a.won ? L.team : c.won ? R.team : null) : null;
  return (
    <>
      <MatchupHeader
        left={side(L, a, lScore)}
        right={side(R, c, rScore)}
        leftWinProb={final ? (a.won ? 1 : c.won ? 0 : leftWp) : leftWp}
        status={status}
        decided={final}
        showProjected={!final}
        decimals={decimals}
        className="mt-2"
      />
      {/* the final line gives the margin at callout size (the header already names both teams and the bar shows the
          winner, I-017); a tie on points names who advanced on the tiebreaker, which only the bar shows otherwise */}
      {final && (
        <p className="mx-auto mt-2 max-w-[560px] text-balance text-center text-callout text-muted">
          <b className="font-bold text-ink">Final</b>
          {lScore !== rScore ? (
            <>
              {" · won by "}
              <b className="t-figure text-figure-md text-ink">{fmtScore(Math.abs(lScore - rScore), decimals)}</b>
            </>
          ) : (
            <>
              {" · tied at "}
              <b className="t-figure text-figure-md text-ink">{fmtScore(lScore, decimals)}</b>
              {winner && (
                <>
                  {" · "}
                  <TeamName team={winner} wrap className="font-medium text-ink" />
                  {" won the tiebreaker"}
                </>
              )}
            </>
          )}
        </p>
      )}
      {multi && (
        <Note className="mt-3">
          Week {data.matchup.week} is week {multi.leg} of {multi.legs} of this game: the scores above are the total so far{final ? "" : ", the players below are this week's"}.
        </Note>
      )}
      <div className="mt-4 space-y-4">
        {[
          [L, a] as const,
          [R, c] as const,
        ].map(([s, b]) => (
          <PlayersBlock key={s.team.id} s={s} side={b} mine={s.team.id === myTeamId} status={data.matchup.status} games={data.games} tz={tz} decimals={decimals} />
        ))}
        {teamRows}
      </div>
      {open_}
    </>
  );
}

function PlayersBlock({
  s,
  side,
  mine,
  status,
  games,
  tz,
  decimals,
}: {
  s: BracketSheetSide;
  side: BracketSide;
  mine: boolean;
  status: string;
  games: Record<string, GameLite>;
  tz: string;
  decimals: number;
}) {
  const live = status === "LIVE";
  const pre = status === "UPCOMING";
  const stateOf = (cell: BracketSheetCell) => (cell.gameId ? (games[cell.gameId]?.state ?? cell.gameState) : cell.gameState);
  const list = s.starters.filter((x) => x.player);
  // live: a starter is done once his game is final, or when he has no game this week (bye)
  const isDone = (x: BracketSheetCell) => {
    const st = stateOf(x);
    return st === "post" || st === "bye" || !x.gameId;
  };
  const open = live ? list.filter((x) => !isDone(x)) : list;
  const done = live ? list.filter(isDone) : [];
  const title = (
    <span className="flex min-w-0 items-center">
      <TeamName team={s.team} />
      {mine && <YouTag />}
    </span>
  );
  const value = live ? (
    <BarTotal label="Playing" value={s.inProgress} second={{ label: "To Play", value: s.yetToPlay }} />
  ) : pre ? (
    <BarTotal label="Proj" value={s.projected.toFixed(1)} />
  ) : (
    <BarTotal label="Pts" value={fmtScore(s.score, decimals)} />
  );
  return (
    <SectionBar title={title} value={value} sticky={false} as="h3">
      <div role="list" aria-label={`${s.team.name} starters`}>
        {open.map((cell, i) => (
          <PlayerRow key={`${cell.slot}-${i}`} cell={cell} games={games} tz={tz} pre={pre} final={status === "FINAL"} />
        ))}
        {!open.length && <p className="py-3 text-footnote text-muted">{live ? "Every starter has finished." : "No starters set."}</p>}
      </div>
      {done.length > 0 && (
        <Note className="mt-1">
          {done.length} finished: {done.map((x) => `${x.player!.name} ${fmtPoints(x.points, 1)}`).join(", ")}
        </Note>
      )}
      {side.median && <p className="mt-1 text-footnote text-muted">Against the week&apos;s league median: {side.median}</p>}
    </SectionBar>
  );
}

/** A starter: PROJ before kickoff, PTS · PROJ while the game is on, PTS once it is final. */
function PlayerRow({ cell, games, tz, pre, final }: { cell: BracketSheetCell; games: Record<string, GameLite>; tz: string; pre: boolean; final: boolean }) {
  const p = cell.player!;
  const g = cell.gameId ? (games[cell.gameId] ?? null) : null;
  const state = g ? g.state : cell.gameState;
  const opp = cell.opp && cell.opp !== "BYE" ? cell.opp : g ? opponentLabel(p.nflTeam, g) : "";
  let line: React.ReactNode;
  let started = false;
  if (!g || state === "bye") line = "Bye week";
  else if (state === "pre") line = `${opp ? `${opp} ` : ""}${gameStatusLabel(g, tz)}`;
  else if (state === "post") {
    const team = p.nflTeam ?? "";
    const mine = g.homeTeam === team ? g.homeScore : g.awayScore;
    const theirs = g.homeTeam === team ? g.awayScore : g.homeScore;
    line = `Final ${mine}–${theirs}${opp ? ` ${opp}` : ""}`;
    started = true;
  } else {
    started = true;
    line = (
      <>
        <span aria-hidden className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-live-dot align-[1px]" />
        <b className="font-bold text-ink">{gameStatusLabel(g, tz)}</b>
        {opp ? ` ${opp}` : ""}
      </>
    );
  }
  const has = started || cell.points !== 0;
  return (
    <RosterRow
      slot={<SlotPill slot={cell.slot} />}
      player={{ id: p.id, name: p.name, position: p.position, nflTeam: p.nflTeam, injury: p.injuryStatus, espnId: p.espnId ?? null }}
      href={`/players/${p.id}`}
      opp={<span className="block truncate text-muted">{line}</span>}
      stats={
        pre ? (
          <RosterStat label="Proj" value={cell.projected.toFixed(1)} />
        ) : (
          <>
            <RosterStat label="Pts" value={has ? fmtPoints(cell.points, 1) : "–"} tone={has ? undefined : "muted"} />
            {!final && <RosterStat label="Proj" value={cell.projected.toFixed(1)} />}
          </>
        )
      }
    />
  );
}
