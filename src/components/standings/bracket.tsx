"use client";
/**
 * The Playoff Bracket board (bracket-spec §3; REF/56): one bracket drawn as a tree of small outlined game cards with
 * 1px connector arms, the champion / winner node and an extra card under the final (3rd place, 7th place).
 *
 * Layouts (one geometry, `treeLayout` in @/lib/playoffs/structure):
 * - fit: the columns fill the width (every round, the node and the 3rd place game on one 360px screen) — brackets of
 *   up to 3 rounds from 360px up (I-073). Phones show the abbreviations; from md each slot shows a 20px logo and the
 *   §4.4 label ("Marcus - Helmet to Helmet", the team name truncating; I-143);
 * - scroll: snap columns clamp(156px, 60vw, 210px) with logos and full names ("Avery - Gridiron Gang", the team name
 *   truncating) — 4+ rounds, or below 360px.
 * Both are rendered and CSS picks one, so the server markup never depends on the window.
 *
 * A tap on a card opens `BracketGameSheet` (both lineups, the bye sentence, the projection, …).
 *
 * Exported props (frozen for the hub / standings packages):
 *   BracketBoard({ bracket, third?, name, node, teams, myTeamId, decimals, tz, reseed? })
 *   - bracket: BracketView from loadPlayoffsView (@/lib/playoffs/view), one of view.brackets or view.placement
 *   - third: the championship's 3rd place game (view.third) on the Championship board only
 *   - name: the board's accessible name without "bracket" ("Championship", "Toilet Bowl", "Rookie Picks 1–3")
 *   - node: the winner node ({ label: "Champion" | "Winner" | "Last Place" | "5th Place", gold, trophy, trophyName })
 *     or null for none
 *   - teams: BoardTeam by team id (record and manager for the sheet's team rows)
 *   - myTeamId: your team (blue ring and abbreviation); decimals: settings.scoring.decimals; tz: league timezone
 *   - reseed: settings.playoffs.reseed (TBD rows read "Highest seed left" / "Lowest seed left", shortened in the fit tree; rows keep the view order)
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { TeamLogo, TeamName } from "@/components/ui/core";
import type { BracketGameView, BracketSide, BracketView } from "@/lib/playoffs/view";
import { TREE, treeLayout, treeMode, type TreeLayout } from "@/lib/playoffs/structure";
import { cn, ordinal } from "@/lib/utils";
import { BracketGameSheet, type BoardTeam } from "./bracket-game-sheet";

export type { BoardTeam } from "./bracket-game-sheet";

export interface BoardNode {
  /** caps label: "Champion" (championship) · "Winner" · "Last Place" (toilet bowl) · "5th Place" */
  label: string;
  /** the gold, filled trophy (the championship only); else an outlined grey trophy */
  gold: boolean;
  /** draw a trophy at all (placement games: no) */
  trophy: boolean;
  /** the last-place trophy's name for the accessible name ("Last Place: Team A (The Taco)") */
  trophyName?: string | null;
}

export interface BracketBoardProps {
  bracket: BracketView;
  third?: BracketGameView | null;
  name: string;
  node: BoardNode | null;
  teams: Record<string, BoardTeam>;
  myTeamId: string | null;
  decimals: number;
  tz: string;
  reseed?: boolean;
}

interface TreeGame {
  game: BracketGameView;
  /** rows top → bottom (the team from the upper feeder on top in later rounds, so the arms never cross) */
  rows: [BracketSide, BracketSide];
  /** short TBD texts for rows without a team */
  tbd: [string, string];
}

const f1 = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(1));
const decided = (g: BracketGameView | undefined) => !!g && (g.bye || g.status === "FINAL");

/** "Week 15" · "Wk 15–16" (a multi-week round, narrow column head) */
function headWeeks(weeks: readonly number[]): string {
  if (!weeks.length) return "";
  return weeks.length > 1 ? `Wk ${weeks[0]}–${weeks[weeks.length - 1]}` : `Week ${weeks[0]}`;
}

/** Column head words: the bracket model's round heading without the side bracket's prefix. */
function headText(b: BracketView, heading: string): string {
  if (b.kind === "WINNERS") return heading;
  let h = heading.replace(/^(Consolation|Toilet Bowl|Placement) /i, "");
  if (/^semifinal$/i.test(h)) h = "Semifinals";
  else if (/^(toilet bowl|final & 3rd place)$/i.test(h)) h = "Final";
  else if (/^5th & 7th place$/i.test(h) || /^5th place semifinals?$/i.test(h)) h = h.replace(/ & 7th/, "");
  return h.replace(/^./, (c) => c.toUpperCase());
}

/** The short feed a TBD row shows in its narrow card ("4/5 winner", "SF1 winner", "SF loser"). */
export function shortFeed(placeholder: string | null, opts: { reseed?: boolean; slot?: number; top?: boolean } = {}): string {
  const p = (placeholder ?? "").trim();
  if (!p) return "TBD";
  if (/^reseeded/i.test(p)) {
    const s = opts.slot ?? 1;
    // bracket-spec §6: "Highest seed left" / "Lowest seed left" (the fit tree shortens them, compactFeed)
    return s === 1 ? (opts.top ? "Highest seed left" : "Lowest seed left") : `${ordinal(s)}-${opts.top ? "highest" : "lowest"} left`;
  }
  let m = /^(Winner|Loser) of #?(\d+) vs #?(\d+)$/i.exec(p);
  if (m) return `${m[2]}/${m[3]} ${m[1]!.toLowerCase()}`;
  m = /^(Winner|Loser) of (\S)\S* (\d+) vs (\d+)$/i.exec(p);
  if (m) return `${m[2]!.toUpperCase()}${m[3]}/${m[4]} ${m[1]!.toLowerCase()}`;
  m = /^(Winner|Loser) of .*?(quarterfinal|semifinal|round of \d+|round \d+)\s*(\d*)$/i.exec(p);
  if (m) {
    const r = m[2]!.toLowerCase();
    const ab = r === "quarterfinal" ? "QF" : r === "semifinal" ? "SF" : r.startsWith("round of") ? `R${r.replace(/\D/g, "")}` : `R${r.replace(/\D/g, "")}`;
    return `${ab}${m[3] ?? ""} ${m[1]!.toLowerCase()}`;
  }
  if (/semifinal loser/i.test(p)) return "SF loser";
  m = /^(best|2nd-best|3rd-best|4th-best|higher|lower)-seeded (\w+) loser$/i.exec(p);
  if (m) {
    const r = m[2]!.toLowerCase();
    const ab = r === "quarterfinal" ? "QF" : r === "semifinal" ? "SF" : r.slice(0, 2).toUpperCase();
    const k = m[1]!.toLowerCase();
    const n = k === "best" || k === "higher" ? 1 : k === "2nd-best" || k === "lower" ? 2 : k === "3rd-best" ? 3 : 4;
    return `${ab} loser ${n}`;
  }
  if (/^winner of the /i.test(p)) return "Semi winner";
  return p.length > 14 ? "TBD" : p;
}

/** The fit tree's narrow phone cards (~75px of text at 360): "Top seed left", "Low seed left", "2nd top left". */
export function compactFeed(text: string): string {
  return text
    .replace(/^Highest seed left$/, "Top seed left")
    .replace(/^Lowest seed left$/, "Low seed left")
    .replace(/^(\d+(?:st|nd|rd|th))-highest left$/, "$1 top left")
    .replace(/^(\d+(?:st|nd|rd|th))-lowest left$/, "$1 low left");
}

function advancer(g: BracketGameView | undefined, loserAdvances: boolean): string | null {
  if (!g) return null;
  if (g.bye) return g.home.team?.id ?? null;
  if (g.status !== "FINAL") return null;
  const w = g.home.won ? g.home : g.away.won ? g.away : null;
  const l = g.home.lost && w !== g.home ? g.home : g.away.lost && w !== g.away ? g.away : null;
  return (loserAdvances ? l : w)?.team?.id ?? null;
}

/** The bracket's tree games by round (extras — a 3rd / 7th place game in the final round — split off). */
function treeGames(b: BracketView, reseed: boolean): { rounds: TreeGame[][]; extra: BracketGameView | null } {
  const rounds: TreeGame[][] = [];
  let extra: BracketGameView | null = null;
  b.rounds.forEach((rd, r) => {
    let games = [...rd.games].sort((x, y) => x.slot - y.slot);
    if (r === b.rounds.length - 1 && games.length > 1 && b.rounds.length > 1) {
      extra = games[1] ?? null;
      games = games.slice(0, 1);
    }
    const prev = r > 0 ? rounds[r - 1]! : null;
    rounds.push(
      games.map((g) => {
        let rows: [BracketSide, BracketSide] = [g.home, g.away];
        if (prev && !reseed) {
          const up = prev.find((x) => x.game.slot === 2 * g.slot - 1)?.game;
          const a = advancer(up, b.loserAdvances);
          if (a && a === g.away.team?.id) rows = [g.away, g.home];
        }
        const tbd = rows.map((s, i) => (s.team ? "" : shortFeed(s.placeholder, { reseed, slot: g.slot, top: i === 0 }))) as [string, string];
        return { game: g, rows, tbd };
      }),
    );
  });
  return { rounds, extra };
}

function nodeTeam(b: BracketView, final: BracketGameView | undefined): BracketSide["team"] {
  if (b.winner) return b.winner;
  if (b.kind === "PLACEMENT" && final?.status === "FINAL") return (final.home.won ? final.home : final.away.won ? final.away : null)?.team ?? null;
  return null;
}

export function BracketBoard({ bracket, third = null, name, node, teams, myTeamId, decimals, tz, reseed = false }: BracketBoardProps) {
  const { rounds, extra: sideExtra } = useMemo(() => treeGames(bracket, reseed), [bracket, reseed]);
  const extra = third ?? sideExtra;
  const layout = useMemo(
    () =>
      treeLayout(
        rounds.map((rd) => ({ slots: rd.map((g) => g.game.slot), byes: rd.filter((g) => g.game.bye).map((g) => g.game.slot) })),
        { extra: !!extra, node: !!node },
      ),
    [rounds, extra, node],
  );
  const [open, setOpen] = useState<string | null>(null);
  if (!rounds.length || !layout.cards.length) return null;
  const all = [...rounds.flat(), ...(extra ? [{ game: extra, rows: [extra.home, extra.away] as [BracketSide, BracketSide], tbd: [shortFeed(extra.home.placeholder), shortFeed(extra.away.placeholder)] as [string, string] }] : [])];
  const selected = open ? (all.find((g) => g.game.key === open) ?? null) : null;
  const sd2 = all.some((g) => g.rows.some((s) => (s.seed ?? 0) >= 10));
  const final = rounds[rounds.length - 1]?.[0]?.game;
  const winner = nodeTeam(bracket, final);
  const extraCaption = extra ? (extra === third || /3rd/i.test(extra.label) ? "3rd Place" : /7th/i.test(extra.label) ? "7th Place" : extra.label) : "";
  const deep = treeMode(layout.rounds) === "scroll";
  const props: TreeProps = { bracket, rounds, extra, extraCaption, layout, node, winner, teams, myTeamId, sd2, name, onOpen: setOpen };
  const firstRound = bracket.rounds[0];
  const nextRound = bracket.rounds[1];
  return (
    <>
      {deep ? (
        <Tree {...props} mode="scroll" />
      ) : (
        <>
          <div className="max-[359px]:hidden">
            <Tree {...props} mode="fit" />
          </div>
          <div className="min-[360px]:hidden">
            <Tree {...props} mode="scroll" />
          </div>
        </>
      )}
      <BracketGameSheet
        open={!!selected}
        onClose={() => setOpen(null)}
        game={selected?.game ?? null}
        rows={selected?.rows ?? null}
        context={{ firstHeading: firstRound?.heading ?? "", nextHeading: nextRound?.heading ?? null, nextWeek: nextRound?.weeks[0] ?? null }}
        teams={teams}
        myTeamId={myTeamId}
        decimals={decimals}
        tz={tz}
      />
    </>
  );
}

interface TreeProps {
  bracket: BracketView;
  rounds: TreeGame[][];
  extra: BracketGameView | null;
  extraCaption: string;
  layout: TreeLayout;
  node: BoardNode | null;
  winner: BracketSide["team"];
  teams: Record<string, BoardTeam>;
  myTeamId: string | null;
  sd2: boolean;
  name: string;
  onOpen: (key: string) => void;
}

function Tree({ bracket, rounds, extra, extraCaption, layout, node, winner, teams, myTeamId, sd2, name, onOpen, mode }: TreeProps & { mode: "fit" | "scroll" }) {
  const scroll = mode === "scroll";
  const cols = layout.cols;
  const colW = scroll ? "var(--po-col)" : `((100% - ${cols - 1} * var(--po-gut)) / ${cols})`;
  const X = (c: number) => `calc(${colW} * ${c} + var(--po-gut) * ${c})`;
  const XR = (c: number) => `calc(${colW} * ${c + 1} + var(--po-gut) * ${c})`;
  const W = `calc(${colW})`;
  const gameAt = new Map(rounds.flatMap((rd, r) => rd.map((g) => [`${r + 1}-${g.game.slot}`, g] as const)));
  const nodeMine = !!winner && winner.id === myTeamId;
  const nodeLabel = node ? `${node.label}: ${winner ? winner.name : "to be decided"}${node.trophyName && winner ? ` (${node.trophyName})` : ""}` : "";
  const final = rounds[rounds.length - 1]?.[0]?.game;
  const board = (
    <div
      role="group"
      aria-label={`${name} bracket`}
      className="relative"
      style={{ height: layout.height, width: scroll ? `calc(${cols} * var(--po-col) + ${cols - 1} * var(--po-gut))` : undefined }}
    >
      {scroll && Array.from({ length: cols }, (_, c) => <i key={`snap${c}`} aria-hidden className="pointer-events-none absolute top-0 h-px snap-start" style={{ left: X(c) }} />)}
      {bracket.rounds.map((rd, r) => {
        const real = rd.games.filter((g) => !g.bye);
        const live = real.some((g) => g.status === "LIVE");
        const fin = real.length > 0 && real.every((g) => g.status === "FINAL");
        return (
          <div key={`h${r}`} className="absolute top-0 flex min-w-0 flex-col" style={{ left: X(r), width: W, height: TREE.head }}>
            <span className="truncate t-label text-muted">{headText(bracket, rd.heading)}</span>
            <span className={cn("flex min-w-0 items-center truncate text-footnote", live ? "font-bold text-ink" : "text-muted")}>
              {live ? (
                <>
                  <span aria-hidden className="mr-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-live-dot" />
                  Live
                </>
              ) : fin ? (
                "Final"
              ) : (
                headWeeks(rd.weeks)
              )}
            </span>
          </div>
        );
      })}
      {layout.arms.map((a, i) => {
        const on = a.kind === "s" ? a.from.every(([r, s]) => decided(gameAt.get(`${r}-${s}`)?.game)) && a.from.length === 2 : decided(gameAt.get(`${a.from[0]![0]}-${a.from[0]![1]}`)?.game);
        const half = "calc(var(--po-gut) / 2)";
        const style: React.CSSProperties =
          a.kind === "s" ? { left: `calc(${XR(a.col)} + ${half})`, width: half, top: a.y } : { left: XR(a.col), width: half, top: a.y, height: a.h };
        return (
          <i
            key={`a${i}`}
            aria-hidden
            className={cn(
              "pointer-events-none absolute border-0 border-solid",
              on ? "border-ink" : "border-line",
              a.kind === "t" && "rounded-tr-sm border-r border-t",
              a.kind === "b" && "rounded-br-sm border-b border-r",
              a.kind === "s" && "border-t",
            )}
            style={style}
          />
        );
      })}
      {rounds.map((rd) =>
        rd.map((g) => {
          const card = layout.cards.find((c) => c.round === g.game.round && c.slot === g.game.slot);
          if (!card) return null;
          return (
            <GameCard
              key={g.game.key}
              g={g}
              mode={mode}
              sd2={sd2}
              myTeamId={myTeamId}
              teams={teams}
              onOpen={onOpen}
              style={{ left: X(card.col), width: W, top: card.y + (g.game.bye ? (TREE.card - TREE.bye) / 2 : 0) }}
            />
          );
        }),
      )}
      {node && layout.node && (
        <>
          <i
            aria-hidden
            className={cn("pointer-events-none absolute border-0 border-solid", final?.status === "FINAL" ? "border-ink" : "border-line", layout.node.line.kind === "v" ? "border-l" : "border-t")}
            style={
              layout.node.line.kind === "v"
                ? { left: `calc(${X(layout.node.line.col)} + ${W} / 2)`, width: 1, top: layout.node.line.y, height: layout.node.line.h }
                : { left: XR(layout.node.line.col), width: "var(--po-gut)", top: layout.node.line.y }
            }
          />
          <div
            role="img"
            aria-label={nodeLabel}
            className={cn("pointer-events-none absolute flex flex-col items-center gap-0.5 text-center", layout.champCol ? "justify-center" : "justify-end")}
            style={{ left: X(layout.node.col), width: W, top: layout.node.y, height: layout.node.h }}
          >
            {node.trophy && <Icon name="trophy" size={22} filled={node.gold} className={node.gold ? "text-gold" : "text-muted"} />}
            <span className="whitespace-nowrap t-label text-muted">{node.label}</span>
            {winner ? (
              scroll ? (
                <TeamName team={winner} className={cn("max-w-full text-title-2 font-bold", nodeMine ? "text-accent" : "text-ink")} />
              ) : (
                <>
                  <b className={cn("max-w-full truncate text-title-2 md:hidden", nodeMine ? "text-accent" : "text-ink")}>{winner.abbrev}</b>
                  <TeamName team={winner} className={cn("hidden max-w-full text-title-2 font-bold md:inline-flex", nodeMine ? "text-accent" : "text-ink")} />
                </>
              )
            ) : (
              <b className="text-callout text-muted">TBD</b>
            )}
          </div>
        </>
      )}
      {extra && layout.extra && (
        <>
          <span className="absolute whitespace-nowrap t-label text-muted" style={{ left: X(layout.extra.col), top: layout.extra.capY }}>
            {extraCaption}
          </span>
          <GameCard
            g={{ game: extra, rows: [extra.home, extra.away], tbd: [shortFeed(extra.home.placeholder), shortFeed(extra.away.placeholder)] }}
            mode={mode}
            sd2={sd2}
            myTeamId={myTeamId}
            teams={teams}
            onOpen={onOpen}
            style={{ left: X(layout.extra.col), width: W, top: layout.extra.y }}
          />
        </>
      )}
    </div>
  );
  // fit: a 12px gutter on narrow phones (the cards keep ~100px at 360); 720 wide at most beside nothing, the whole main
  // column beside the desktop rail (xl), where the slots have room for the full labels
  if (!scroll) return <div className="[--po-gut:16px] max-[389px]:[--po-gut:12px] md:max-w-[720px] xl:max-w-none">{board}</div>;
  return (
    <div className="-mx-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain px-4 [--po-col:clamp(156px,60vw,210px)] [--po-gut:16px] [scroll-padding-left:16px] [scrollbar-width:none] max-[374px]:[--po-gut:12px] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      {board}
    </div>
  );
}

function sideName(s: BracketSide, g: BracketGameView, myTeamId: string | null) {
  if (s.team) return `${s.seed !== null ? `${s.seed} seed ` : ""}${s.team.name}${s.team.id === myTeamId ? ", your team" : ""}`;
  return g.bye ? "a bye" : (s.placeholder ?? "to be decided").toLowerCase();
}

/** The card's spoken name: "Quarterfinal: 3 seed Team C 70.7 versus 6 seed Team F 87.7, live, Team F 71% to win". */
function cardLabel(g: BracketGameView, [a, b]: [BracketSide, BracketSide], myTeamId: string | null): string {
  if (g.bye) return `${g.label}: ${sideName(a, g, myTeamId)}, bye`;
  const val = (s: BracketSide) => (!s.team ? "" : g.status === "LIVE" || g.status === "FINAL" ? ` ${f1(s.score)}` : g.status === "UPCOMING" && s.projected ? ` projected ${f1(s.projected)}` : "");
  let st = "";
  if (g.status === "LIVE" && a.team && b.team) {
    const lead = (a.winProb ?? 0.5) >= (b.winProb ?? 0.5) ? a : b;
    st = `, live, ${lead.team!.name} ${Math.round((lead.winProb ?? 0.5) * 100)}% to win`;
  } else if (g.status === "FINAL") {
    const w = a.won ? a : b.won ? b : null;
    st = w?.team ? `, final, ${w.team.name} won` : ", final";
  } else if (g.status === "PROJECTED") st = ", if the season ended today";
  const med = [a, b].filter((s) => s.team && s.median).map((s) => `, ${s.team!.name} ${s.median} against the league median`);
  return `${g.label}: ${sideName(a, g, myTeamId)}${val(a)} versus ${sideName(b, g, myTeamId)}${val(b)}${st}${med.join("")}`;
}

function GameCard({
  g,
  mode,
  sd2,
  myTeamId,
  teams,
  onOpen,
  style,
}: {
  g: TreeGame;
  mode: "fit" | "scroll";
  sd2: boolean;
  myTeamId: string | null;
  teams: Record<string, BoardTeam>;
  onOpen: (key: string) => void;
  style: React.CSSProperties;
}) {
  const { game, rows } = g;
  const [a, b] = rows;
  const live = game.status === "LIVE";
  const mine = !!myTeamId && (a.team?.id === myTeamId || b.team?.id === myTeamId);
  const wa = a.winProb ?? 0.5;
  const wb = b.winProb ?? 1 - wa;
  return (
    <button
      type="button"
      onClick={() => onOpen(game.key)}
      aria-label={cardLabel(game, rows, myTeamId)}
      data-bracket-game={game.key}
      data-bye={game.bye ? "" : undefined}
      data-status={game.status}
      className={cn(
        "absolute grid overflow-hidden bg-surface text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
        // a bye card is drawn 28px tall; its ::before makes the tap target 44px (overflow stays visible so the box isn't clipped)
        game.bye ? "h-7 grid-rows-[28px] overflow-visible rounded-sm before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']" : "h-14 grid-rows-[27px_1px_27px] rounded-md",
        mine ? "shadow-you" : "shadow-card",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
      )}
      style={style}
    >
      <CardRow g={game} side={a} other={b} tbd={g.tbd[0]} mode={mode} sd2={sd2} myTeamId={myTeamId} teams={teams} />
      {!game.bye && (
        <>
          <span aria-hidden className="bg-line" />
          <CardRow g={game} side={b} other={a} tbd={g.tbd[1]} mode={mode} sd2={sd2} myTeamId={myTeamId} teams={teams} />
        </>
      )}
      {live && a.team && b.team && (
        <span aria-hidden className="absolute bottom-2 left-0 top-2 grid w-[3px] grid-rows-2 gap-y-1">
          <i className="relative overflow-hidden rounded-r-2xs bg-meter">
            <b className={cn("absolute inset-x-0 bottom-0 rounded-r-2xs", wa >= wb ? "bg-win-bar" : "bg-win-trail")} style={{ height: `${(wa * 100).toFixed(1)}%` }} />
          </i>
          <i className="relative overflow-hidden rounded-r-2xs bg-meter">
            <b className={cn("absolute inset-x-0 top-0 rounded-r-2xs", wb > wa ? "bg-win-bar" : "bg-win-trail")} style={{ height: `${(wb * 100).toFixed(1)}%` }} />
          </i>
        </span>
      )}
    </button>
  );
}

function CardRow({
  g,
  side,
  other,
  tbd,
  mode,
  sd2,
  myTeamId,
  teams,
}: {
  g: BracketGameView;
  side: BracketSide;
  other: BracketSide;
  tbd: string;
  mode: "fit" | "scroll";
  sd2: boolean;
  myTeamId: string | null;
  teams: Record<string, BoardTeam>;
}) {
  const scroll = mode === "scroll";
  // fit: seed · abbreviation · value on phones; from md seed · 20px logo · the §4.4 label · value (I-143)
  const grid = scroll
    ? "grid-cols-[14px_24px_minmax(0,1fr)_auto] gap-x-1.5 px-2.5"
    : cn(
        sd2 ? "grid-cols-[15px_minmax(0,1fr)_auto] md:grid-cols-[15px_20px_minmax(0,1fr)_auto]" : "grid-cols-[11px_minmax(0,1fr)_auto] md:grid-cols-[11px_20px_minmax(0,1fr)_auto]",
        "gap-x-[3px] pl-[7px] pr-[5px] max-[389px]:pl-[5px] max-[389px]:pr-1 md:gap-x-1.5 md:px-2.5",
      );
  if (!side.team) {
    return (
      <span className={cn("grid min-w-0 items-center", grid)}>
        <span />
        {scroll ? <span /> : <span className="hidden md:block" />}
        <span className="truncate text-footnote text-muted" title={tbd}>
          {scroll ? (
            tbd
          ) : (
            <>
              <span className="md:hidden">{compactFeed(tbd)}</span>
              <span className="hidden md:inline">{tbd}</span>
            </>
          )}
        </span>
        <span />
      </span>
    );
  }
  let value = "";
  let score = false;
  let q = false;
  const record = (id: string) => (g.status !== "LIVE" && g.status !== "FINAL" ? (teams[id]?.record ?? "") : "");
  if (g.bye) value = "Bye";
  else if (g.status === "PROJECTED" || !other.team) value = record(side.team.id);
  // before kickoff: the projection (the record when there is none yet)
  else if (g.status === "UPCOMING") value = side.projected ? f1(side.projected) : record(side.team.id);
  else if (g.status === "LIVE") {
    value = f1(side.score);
    score = true;
    q = (side.score ?? 0) < (other.score ?? 0);
  } else if (g.status === "FINAL") {
    value = f1(side.score);
    score = true;
    q = side.lost;
  }
  const mine = side.team.id === myTeamId;
  const tone = mine ? "text-accent" : q ? "text-muted" : "text-ink";
  return (
    <span className={cn("grid min-w-0 items-center", grid)}>
      <span className="numeral text-footnote text-muted">{side.seed ?? ""}</span>
      {scroll ? (
        <TeamLogo team={side.team} size={24} />
      ) : (
        <span className="hidden md:flex">
          <TeamLogo team={side.team} size={20} />
        </span>
      )}
      {scroll ? (
        <TeamName team={side.team} className={cn("text-headline", tone)} />
      ) : (
        <>
          <span className={cn("min-w-0 truncate text-headline md:hidden", tone)}>{side.team.abbrev}</span>
          <TeamName team={side.team} className={cn("hidden text-headline md:inline-flex", tone)} />
        </>
      )}
      <span className={cn("whitespace-nowrap", !scroll && "max-[389px]:ml-[3px]", score ? cn("font-score text-score-tile", q ? "text-muted" : "text-ink") : "numeral text-footnote text-muted")}>{value}</span>
    </span>
  );
}
