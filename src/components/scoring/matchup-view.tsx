"use client";
// The Matchup tab (/scoring/[id]; design system v4 §6.1, prototype renderMatchup / matchupBody, REF/30–36):
//   1. WeekBanner: "‹ Week N · Starts Sun 1:00 PM ›" / "● Live" / "Next Mon 8:15 PM" / "Final" — the week's state
//      from its NFL games (weekState, the same words as every week banner and the hub; league timezone). The arrows go
//      to the same pairing a week earlier / later (else my game that week, else that week's scoreboard); the week label
//      opens the week sheet (the week chips, this game, the week's other games).
//   2. MatchupHeader (the scoreboard): discs to each roster with rank badge and record, Saira scores (the trailer grey)
//      over projections, TO PLAY, WIN (leader green, trailer red), the split win bar; "Final · won by x". Its score
//      becomes the scrolled top bar's title (usePublishContext: "AAA 112.50 · 87.57 BBB", short "112.50 · 87.57").
//      Under it: the multi-week playoff line, commissioner adjustments, the imported-result note and "All Scores ›".
//   3. Tabs [my first name · Matchup · the opponent's] (the team abbreviation without one), switched in place (the
//      scroll stays); the full team name is each tab's title and accessible name. The team segments are
//      S2-A's Roster rows (LineupEditor chrome="rows", server-rendered by the page): editable on my own team (every
//      move saves at once, with Undo), read-only otherwise.
//   4. Matchup segment: a Starters bar (no value: the header holds both scores; an ⓘ explains the opponent tint),
//      mirrored 68px rows (the slot code only for FLEX / SF / empty
//      pairs; red live dots; a finished game's name greyed); a half opens that player's card, the points pair opens
//      the slot's scoring breakdown in place. Then toggle bars — Bench ("PTS: a · b", plus left-on-bench and IR / Taxi),
//      Win Chance (the chart; the header already shows the odds), Top Performers / Top Projections and Big Plays — whose
//      open state is remembered per viewer (localStorage). From xl the toggles sit in a right rail, Win Chance and Top
//      Performers open until the viewer closes them.
// An imported (locked) result shows the header and an "Imported result" note only. Live: score.update → totals, odds
// and the title; player.points → cells (flash); nfl.games → clocks; scores.refresh and anything structural → a
// throttled router.refresh(). Fresh props replace the live patches, except the values the browser got from events the
// server published after the props' render read the database (`asOf`; the live store's rule, @/lib/realtime/live-store),
// so a refresh never steps a score, a cell or a clock back.
// Memory: the two team segments mount the first time they are opened (then stay mounted, so a half-made lineup
// move survives switching back); an nfl.games event that changes none of this week's games keeps the same state
// object; a changed cell replays its flash on the same element (a composited opacity fade) instead of remounting.
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import { overlayGameRecord, overlayPointsPatch, sameGame, type PointsPatch } from "@/lib/realtime/live-merge";
import { liveStore } from "@/lib/realtime/live-store";
import type { PlayerPointsEvent, ScoreUpdateEvent, ScoresRefreshEvent } from "@/lib/realtime/events";
import type { BigPlay, GameLite, MatchupSide, NflGamesEvent, PlayerCell, WpPoint } from "@/lib/live/types";
import { fmtScore, gameStatusLabel, kickoffOrTbd, kickoffTbd, matchupScoreTitle, opponentLabel, weekState } from "@/lib/live/format";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { Alert, Badge, LiveDot, SectionBarSkeleton, Skeleton, TeamName } from "@/components/ui/core";
import { SegmentedControl, tabPanelProps } from "@/components/ui/client";
import { BarTotal, InjuryLetter, PosPill, RosterRow, RosterStat, SectionBar, SlotPill, WeekBanner, fmtPoints, slotKey, slotWord } from "@/components/ui/fantasy";
import { MatchupHeader } from "@/components/ui/matchup-header";
import { Flash } from "@/components/ui/flash";
import { usePublishContext } from "@/components/ui/shell-context";
import { useManagerFirstName, useTeamLabel } from "@/components/ui/manager-names";
import { Icon } from "@/components/ui/icons";
import { PlayerCardModal } from "@/components/players/player-card";
import { cn } from "@/lib/utils";
import { ordinalShort } from "./bits";
import { BigPlaysFeed } from "./big-plays-feed";
import { useThrottledRefresh } from "./live-scoreboard";
import { patchGameWeek, PlayoffGameLine, type PlayoffGameContext } from "./playoff-game";
import { TopPerformers, type TopPerformerCell } from "./top-performers";
import { MatchupWeekSheet, type WeekResultOther, type WeekSheetWeek } from "./week-result-sheet";
import { WinProbChart } from "./wp-chart";

export interface MatchupViewProps {
  leagueId: string;
  tz: string;
  /** the league's score decimals (settings.scoring.decimals) */
  decimals?: number;
  /**
   * `homeWinProb`: the week's own. `game`: a week of a multi-week playoff game — its combined score and week-of-game,
   * with the home team's chance to win the whole game (shown instead of the week's odds)
   */
  matchup: { id: string; week: number; status: string; homeWinProb: number; label: string | null; game?: (PlayoffGameContext & { homeWinProb: number }) | null };
  /**
   * An imported result (Matchup.locked): the stored final score is the official one, but the week's lineups weren't
   * imported, so the player rows (recomputed from this site's stats and current lineups) are left out. Where it came
   * from is never sent here: the note never names the system it came from.
   */
  imported?: boolean;
  left: MatchupSide | null;
  right: MatchupSide | null;
  /** left side is the home team */
  leftIsHome: boolean;
  games: Record<string, GameLite>;
  myTeamId: string | null;
  /** win-chance history (the Win Chance chart) */
  wpHistory?: WpPoint[];
  /** both teams' scoring plays (Big Plays, and the chart's swing labels) */
  plays?: BigPlay[];
  /** this week is being played or simulated: Big Plays listens live */
  liveWeek?: boolean;
  /** the commissioner's simulation is running this week */
  simulated?: boolean;
  /** the ‹ › week arrows (null at the season's ends) and the week sheet's chips */
  nav?: { prev: { week: number; href: string } | null; next: { week: number; href: string } | null; weeks?: WeekSheetWeek[]; currentWeek?: number | null };
  /** when the server read the games (ms, before its reads): the week state's "next kickoff" reads the same in the server
   *  and browser render, and live values published since stay over the props */
  asOf?: number;
  /** "All Scores ›": the scoreboard on this week */
  allScoresHref?: string;
  /** the week's other matchups (the week sheet) */
  others?: WeekResultOther[];
  /** the segmented control's team views: Roster rows rendered by the page (LineupEditor chrome="rows") */
  leftRoster?: React.ReactNode;
  rightRoster?: React.ReactNode;
}

type Patch = PointsPatch;
type Totals = { left: { score: number; projected: number }; right: { score: number; projected: number } };
type MatchupState = MatchupViewProps["matchup"];

/** A score.update on the matchup: its state and odds (a week of a multi-week playoff game: the whole game's odds and
 *  that week's score in the game; the week's own odds stay until a refresh reloads them). */
function applyMatchupScore(x: MatchupState, u: ScoreUpdateEvent): MatchupState {
  return { ...x, status: u.status, homeWinProb: x.game ? x.homeWinProb : u.homeWinProb, game: x.game ? { ...patchGameWeek(x.game, x.id, u.homeScore, u.awayScore, u.status), homeWinProb: u.homeWinProb } : x.game };
}

/** A score.update's two totals, left side first. */
function totalsOf(u: ScoreUpdateEvent, leftIsHome: boolean): Totals {
  return {
    left: { score: leftIsHome ? u.homeScore : u.awayScore, projected: leftIsHome ? u.homeProjected : u.awayProjected },
    right: { score: leftIsHome ? u.awayScore : u.homeScore, projected: leftIsHome ? u.awayProjected : u.homeProjected },
  };
}
type View = "left" | "matchup" | "right";
type ToggleKey = "bench" | "chance" | "top" | "plays";
const TOGGLES_KEY = "cte-matchup-open";

/** left player | 8 | points · gap · points | 8 | right player (the points pair is one button: the breakdown) */
const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_118px_minmax(0,1fr)] gap-x-2 max-[374px]:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)]";
const PTS_GRID = "grid grid-cols-[44px_minmax(0,1fr)_44px]";

const SLOT_CODE_INK: Record<string, string> = {
  QB: "text-pos-qb",
  RB: "text-pos-rb",
  WR: "text-pos-wr",
  TE: "text-pos-te",
  K: "text-pos-k",
  DEF: "text-pos-def",
};

function readToggles(): Partial<Record<ToggleKey, boolean>> {
  try {
    const v = JSON.parse(localStorage.getItem(TOGGLES_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function MatchupView(props: MatchupViewProps) {
  const { leagueId, tz, leftIsHome, decimals = 2 } = props;
  const [seen, setSeen] = useState(props);
  const [mState, setM] = useState(props.matchup);
  const [totalsState, setTotals] = useState<Totals>({ left: sideTotals(props.left), right: sideTotals(props.right) });
  const [gamesState, setGames] = useState(props.games);
  const [patchState, setPatch] = useState<Patch>({});
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [view, setView] = useState<View>("matchup");
  // the team segments opened so far (mounted on first open, kept mounted after)
  const [opened, setOpened] = useState<{ left?: true; right?: true }>({});
  if (view !== "matchup" && !opened[view]) setOpened((o) => ({ ...o, [view]: true }));
  // "Avery - Gridiron Gang" as a plain string (titles and string-built lines); <TeamName> where text can be styled
  const teamLabel = useTeamLabel();
  const leftFirst = useManagerFirstName(props.left?.team.id);
  const rightFirst = useManagerFirstName(props.right?.team.id);
  const [toggles, setToggles] = useState<Partial<Record<ToggleKey, boolean>>>({});
  const [card, setCard] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const tabsId = useId();
  if (seen !== props) {
    // fresh server data replaces live patches
    setSeen(props);
    setM(props.matchup);
    setTotals({ left: sideTotals(props.left), right: sideTotals(props.right) });
    setGames(props.games);
    setPatch({});
  }
  // the viewer's saved toggles; with nothing saved, the desktop rail (xl) opens Win Chance and Top Performers
  useEffect(() => {
    const saved = readToggles();
    const none = Object.keys(saved).length === 0;
    setToggles(none && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1280px)").matches ? { chance: true, top: true } : saved);
  }, []);
  const flip = (k: ToggleKey) =>
    setToggles((t) => {
      const next = { ...t, [k]: !t[k] };
      try {
        localStorage.setItem(TOGGLES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  const refresh = useThrottledRefresh(12_000);
  const ids = useMemo(
    () => new Set([...(props.left ? allCells(props.left) : []), ...(props.right ? allCells(props.right) : [])].map((c) => c.player?.id).filter(Boolean) as string[]),
    [props.left, props.right],
  );

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "score.update") {
      const u = e.data as ScoreUpdateEvent;
      if (u.matchupId !== mState.id) return;
      // for a week of a multi-week playoff game the event carries the whole-game odds (what the server stores); the
      // week's own odds stay as they were until the refresh below reloads them
      setM((x) => applyMatchupScore(x, u));
      setTotals(totalsOf(u, leftIsHome));
      refresh();
    } else if (e.type === "player.points") {
      const p = e.data as PlayerPointsEvent;
      if (p.week !== mState.week || !ids.has(p.playerId)) return;
      setPatch((x) => ({ ...x, [p.playerId]: { points: p.points, at: Date.now() } }));
      refresh();
    } else if (e.type === "nfl.games") {
      const d = e.data as NflGamesEvent;
      if (d.week !== mState.week) return;
      // only this matchup's games, and only when one of them changed: otherwise the same object (no re-render)
      setGames((g) => {
        let next: Record<string, GameLite> | null = null;
        for (const x of d.games) if (g[x.id] && !sameGame(g[x.id], x)) (next ??= { ...g })[x.id] = x;
        return next ?? g;
      });
    } else if (e.type === "scores.refresh") {
      if ((e.data as ScoresRefreshEvent).week === mState.week) refresh(true);
    }
  });

  // what the page shows: the state above, with the live values newer than the props on top (none while hydrating:
  // the server had none). Every such value also reached the handlers above, so after a patch this changes nothing;
  // after fresh props it keeps what the screen already showed.
  const hydrated = useHydrated();
  const asOf = props.asOf;
  // the stored entry (same object until a newer event replaces it)
  const hit = hydrated ? liveStore.score(leagueId, mState.id, asOf) : null;
  const m = useMemo(() => (hit ? applyMatchupScore(mState, hit.value) : mState), [hit, mState]);
  const totals = useMemo(() => (hit ? totalsOf(hit.value, leftIsHome) : totalsState), [hit, totalsState, leftIsHome]);
  const games = useMemo(() => (hydrated ? overlayGameRecord(gamesState, leagueId, asOf) : gamesState), [hydrated, gamesState, leagueId, asOf]);
  const patch = useMemo(() => (hydrated ? overlayPointsPatch(patchState, ids, leagueId, mState.week, asOf) : patchState), [hydrated, patchState, ids, leagueId, mState.week, asOf]);

  const { left, right, imported } = props;
  const final = m.status === "FINAL";
  const live = m.status === "LIVE";
  const upcoming = m.status === "UPCOMING";
  const decided = m.game ? m.game.status === "FINAL" : final;
  const homeWp = m.game ? m.game.homeWinProb : m.homeWinProb;
  // an imported final has no stored odds history: the result itself decides the bar
  const leftWp = imported && final && !m.game ? (totals.left.score > totals.right.score ? 1 : totals.left.score < totals.right.score ? 0 : 0.5) : leftIsHome ? homeWp : 1 - homeWp;
  const players = !imported;
  const both = !!left && !!right;

  // the week's first kickoff (the chart's pregame sentence)
  const first = useMemo(() => Object.values(games).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] ?? null, [games]);
  const firstKickoff = first ? kickoffOrTbd({ ...first, state: "pre" }, tz) : null;
  // the banner's state from the week's NFL games, as on every week banner and the hub (I-042); `asOf` keeps the
  // server and browser renders alike, live game states come in through nfl.games
  const ws = useMemo(() => weekState(Object.values(games), props.asOf ?? 0, tz, m.status), [games, props.asOf, tz, m.status]);

  // ── the scrolled top bar's title: the score
  const title = both ? matchupScoreTitle({ abbrev: left!.team.abbrev, score: totals.left.score }, { abbrev: right!.team.abbrev, score: totals.right.score }, decimals) : null;
  const titleKey = title ? `${title.full}|${title.leader}` : "";
  const context = useMemo(
    () =>
      title ? (
        <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap" aria-label={title.full}>
          <span>{left!.team.abbrev}</span>
          <ScoreNum value={title.left} grey={!upcoming && title.leader === "right"} />
          <span className="text-muted">·</span>
          <ScoreNum value={title.right} grey={!upcoming && title.leader === "left"} />
          <span>{right!.team.abbrev}</span>
        </span>
      ) : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [titleKey, upcoming],
  );
  const shortTitle = useMemo(
    () =>
      title ? (
        <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap" aria-label={title.full}>
          <ScoreNum value={title.left} grey={!upcoming && title.leader === "right"} />
          <span className="text-muted">·</span>
          <ScoreNum value={title.right} grey={!upcoming && title.leader === "left"} />
        </span>
      ) : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [titleKey, upcoming],
  );
  const headerRef = usePublishContext({ title: "Matchup", context, shortTitle });

  const toggleRow = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const cellCtx: CellCtx = { games, tz, patch, onOpen: setCard, final };
  const pointsOf = (c: PlayerCell) => (c.player ? (patch[c.player.id]?.points ?? c.points) : 0);

  const headerSide = (s: MatchupSide, t: { score: number; projected: number }) => ({
    team: s.team,
    href: s.team.id === props.myTeamId ? "/team" : `/teams/${s.team.id}`,
    record: s.team.record,
    badge: s.seed ?? s.team.rank,
    badgeTitle: s.seed ? `Seed ${s.seed}` : s.team.rank ? `${ordinalShort(s.team.rank)} in the standings` : undefined,
    score: t.score,
    // final: the pre-game projection (the live projection equals the score by then)
    projected: final ? s.projected : t.projected,
    yetToPlay: s.yetToPlay,
    playing: s.inProgress,
    mine: s.team.id === props.myTeamId,
  });
  const adjustments = [left, right].filter((s): s is MatchupSide => !!s && !!s.adjustments);
  const winner = final && both ? (totals.left.score > totals.right.score ? left : totals.right.score > totals.left.score ? right : null) : null;
  const margin = Math.abs(totals.left.score - totals.right.score);

  // ── banner: "Week 14 · ● Live"; the label opens the week sheet
  const bannerLabel = (
    <>
      <span className="truncate">
        Week {m.week}
        {m.label ? ` · ${m.label}` : ""}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <span aria-hidden>·</span>
        {ws.kind === "live" && <LiveDot className="bg-white" />}
        {ws.text}
      </span>
      <Icon name="chevronDown" size={12} strokeWidth={2.25} className="shrink-0" />
    </>
  );

  // ── rows
  const starterRows = both || left || right ? Math.max(left?.starters.length ?? 0, right?.starters.length ?? 0) : 0;
  const benchKey = (c: PlayerCell) => (upcoming ? c.projected : pointsOf(c));
  const benchL = (left?.bench ?? []).slice().sort((a, b) => benchKey(b) - benchKey(a));
  const benchR = (right?.bench ?? []).slice().sort((a, b) => benchKey(b) - benchKey(a));
  const benchCount = Math.max(benchL.length, benchR.length);
  const reserveCount = Math.max(left?.reserve.length ?? 0, right?.reserve.length ?? 0);
  const benchProj = (s: MatchupSide) => s.bench.reduce((a, c) => a + (c.player ? c.projected : 0), 0);
  const leftOnBench = (s: MatchupSide) => Math.max(0, Math.round((s.optimalPoints - s.score) * 100) / 100);
  const pair = (label: string, a: string, b: string) => (
    <span className="whitespace-nowrap text-footnote text-muted">
      {label && <span className="font-voice text-label uppercase">{label}: </span>}
      <b className="t-figure text-figure-md text-ink">{a}</b>
      <span className="mx-1">·</span>
      <b className="t-figure text-figure-md text-ink">{b}</b>
    </span>
  );
  const topCells: TopPerformerCell[] = both
    ? [...left!.starters.map((c) => ({ ...c, team: left!.team })), ...right!.starters.map((c) => ({ ...c, team: right!.team }))]
    : [];
  const livePoints = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v.points]));
  const teamMap = Object.fromEntries([left, right].filter((s): s is MatchupSide => !!s).map((s) => [s.team.id, { abbrev: s.team.abbrev, primaryColor: s.team.primaryColor }]));
  const teamIds = Object.keys(teamMap);

  // a team tab reads the manager's first name ("Marcus"), else the team abbreviation (also when both first names are
  // the same); the full team name is its title and accessible name (I-135, C7)
  const tabName = (s: MatchupSide, first: string | null, otherFirst: string | null) =>
    first && first.toLowerCase() !== (otherFirst ?? "").toLowerCase() ? first : s.team.abbrev;
  const segOption = (s: MatchupSide) => {
    const name = s === left ? tabName(s, leftFirst, rightFirst) : tabName(s, rightFirst, leftFirst);
    const full = `${teamLabel(s.team)} lineup`;
    return {
      value: s === left ? ("left" as const) : ("right" as const),
      label: (
        <>
          <span aria-hidden>{name}</span>
          <span className="sr-only">{full}</span>
        </>
      ),
      title: full,
    };
  };

  return (
    <div>
      <h1 className="sr-only">
        Week {m.week} Matchup{both ? `: ${left!.team.name} vs ${right!.team.name}` : ""}
      </h1>
      {props.simulated && (
        <Alert tone="warn" icon className="mb-3">
          <strong>Simulated Week</strong> · scores and clocks come from the commissioner&apos;s simulation
        </Alert>
      )}
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-x-8">
        {/* desktop: one readable column (the two player blocks stay near the points between them) */}
        <div className="min-w-0 lg:mx-auto lg:w-full lg:max-w-3xl">
          <WeekBanner
            prevHref={props.nav ? (props.nav.prev?.href ?? null) : undefined}
            nextHref={props.nav ? (props.nav.next?.href ?? null) : undefined}
            prevLabel={props.nav?.prev ? `Previous Week: Week ${props.nav.prev.week}` : "Previous Week"}
            nextLabel={props.nav?.next ? `Next Week: Week ${props.nav.next.week}` : "Next Week"}
            weekSheet={
              <button
                type="button"
                onClick={() => setSheet(true)}
                aria-haspopup="dialog"
                aria-expanded={sheet}
                aria-label={`Week ${m.week}${m.label ? `, ${m.label}` : ""}, ${ws.text}: choose a week, see the week's games`}
                className="relative flex h-6 w-full min-w-0 items-center justify-center gap-1 text-white after:absolute after:-inset-y-2.5 after:inset-x-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
              >
                {bannerLabel}
              </button>
            }
          />

          {/* ── the scoreboard (its score becomes the scrolled top bar's title) */}
          <div ref={headerRef} className="mx-auto max-w-[560px]">
            {both ? (
              <MatchupHeader
                left={headerSide(left!, totals.left)}
                right={headerSide(right!, totals.right)}
                leftWinProb={leftWp}
                status={m.status}
                decided={decided}
                winLabel={m.game ? "Game Win" : "Win"}
                showProjected={players}
                decimals={decimals}
                // a final week keeps "0 TO PLAY 0" (REF/34): the header keeps its anatomy and height
                toPlayWhenFinal={players}
              />
            ) : (
              <p className="py-8 text-center text-headline text-muted">
                {left ?? right ? <TeamName team={(left ?? right)!.team} wrap /> : "Team"} has a bye this week
              </p>
            )}
          </div>
          {final && both && !m.game && (
            // the header already names and colours the winner: the margin alone, at callout size (I-017)
            <p className="mx-auto mt-2 max-w-[560px] truncate text-center text-callout text-muted">
              <b className="font-bold text-ink">Final</b>
              {winner ? (
                <>
                  {" · won by "}
                  <b className="t-figure text-figure-md text-ink">{fmtScore(margin, decimals)}</b>
                </>
              ) : (
                <>
                  {" · tied at "}
                  <b className="t-figure text-figure-md text-ink">{fmtScore(totals.left.score, decimals)}</b>
                </>
              )}
            </p>
          )}
          {m.game && both && (
            <PlayoffGameLine
              game={m.game}
              decimals={decimals}
              sides={
                leftIsHome
                  ? { homeId: left!.team.id, homeName: teamLabel(left!.team), awayName: teamLabel(right!.team), homeTeam: left!.team, awayTeam: right!.team }
                  : { homeId: right!.team.id, homeName: teamLabel(right!.team), awayName: teamLabel(left!.team), homeTeam: right!.team, awayTeam: left!.team }
              }
              className="mx-auto mt-3 max-w-[560px] justify-center rounded-md bg-sunken px-3 py-2 text-center text-footnote"
            />
          )}
          {imported && (
            <div className="mx-auto mt-4 flex max-w-[560px] items-start gap-2.5 rounded-bcard bg-sunken px-3 py-2.5 text-footnote text-muted">
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
              <p>
                <span className="font-bold text-ink">Imported result: final score only.</span> This week&apos;s lineups weren&apos;t imported, so
                there&apos;s no player-by-player breakdown. The score above is the official result.
              </p>
            </div>
          )}
          {players && adjustments.length > 0 && (
            <p className="mt-2 text-center text-footnote text-muted">
              Includes commissioner adjustments:{" "}
              {adjustments.map((s, i) => (
                <span key={s.team.id} className="numeral font-bold text-ink">
                  {i > 0 ? " · " : ""}
                  {s.team.abbrev} {s.adjustments > 0 ? "+" : ""}
                  {s.adjustments.toFixed(2)}
                </span>
              ))}
            </p>
          )}
          {props.allScoresHref && (
            <div className="mx-auto flex max-w-[560px] justify-end">
              <Link
                href={props.allScoresHref}
                className="relative -mr-1 inline-flex min-h-8 items-center px-1 text-footnote font-bold text-brand-600 after:absolute after:-inset-y-1.5 after:inset-x-0 dark:text-brand-400"
              >
                All Scores ›
              </Link>
            </div>
          )}

          {players && both && (
            <SegmentedControl<View>
              full
              variant="tabs"
              idBase={tabsId}
              ariaLabel="Matchup view"
              className="mt-1.5"
              value={view}
              onChange={setView}
              options={[segOption(left!), { value: "matchup", label: "Matchup", fit: true }, segOption(right!)]}
            />
          )}

          {/* ── team views: Roster rows (mine editable) */}
          {players && both && (
            <>
              <div {...tabPanelProps(tabsId, "left")} className={cn("pt-3.5", view !== "left" && "hidden")}>
                {opened.left && (props.leftRoster ?? <TeamRows side={left!} upcoming={upcoming} decimals={decimals} {...cellCtx} />)}
              </div>
              <div {...tabPanelProps(tabsId, "right")} className={cn("pt-3.5", view !== "right" && "hidden")}>
                {opened.right && (props.rightRoster ?? <TeamRows side={right!} upcoming={upcoming} decimals={decimals} {...cellCtx} />)}
              </div>
            </>
          )}

          {/* ── Matchup segment */}
          {players && (left || right) && (
            <div {...(both ? tabPanelProps(tabsId, "matchup") : {})} className={cn(view !== "matchup" && both && "hidden")}>
              <SectionBar
                title="Starters"
                className="mt-3.5"
                // both teams: no value, the header holds both scores (I-065); a bye week's one team: its total
                value={
                  both ? undefined : (
                    <BarTotal label={upcoming ? "Proj" : "Pts"} value={upcoming ? (left ?? right)!.projected.toFixed(1) : fmtScore((left ? totals.left : totals.right).score, decimals)} />
                  )
                }
                info={both ? "Opponent in green: easy matchup; red: tough matchup, by points allowed to the position. A red dot marks a game in progress." : undefined}
                infoTitle="Starters"
              >
                <div role="list" aria-label="Starting lineups" className="pt-1">
                  {Array.from({ length: starterRows }, (_, i) => {
                    const l = left?.starters[i];
                    const r = right?.starters[i];
                    const slotCell = (l ?? r)!;
                    const key = `s${i}`;
                    const code = slotKey(slotCell.slot);
                    const isPos = (c?: PlayerCell) => !!c?.player && normalizePosition(c.player.position) === code;
                    // the slot code only where the rows don't already say it: FLEX, SF, or an empty pair
                    const showCode = !isPos(l) && !isPos(r) ? code : null;
                    return <Row key={key} left={l} right={r} slotLabel={slotCell.slotLabel} code={showCode} expanded={open.has(key)} onToggle={() => toggleRow(key)} {...cellCtx} />;
                  })}
                </div>
              </SectionBar>

              {both && (benchCount > 0 || reserveCount > 0) && (
                <SectionBar
                  title="Bench"
                  className="mt-4"
                  value={upcoming ? pair("Proj", benchProj(left!).toFixed(1), benchProj(right!).toFixed(1)) : pair("Pts", left!.benchPoints.toFixed(1), right!.benchPoints.toFixed(1))}
                  toggle={{ open: !!toggles.bench, onToggle: () => flip("bench"), controls: "mu-bench" }}
                >
                  <div id="mu-bench">
                    {!upcoming && (
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-3 border-b border-line py-2.5 text-footnote">
                        <span className={cn("numeral text-right font-bold", leftOnBench(left!) > 0 ? "text-loss" : "text-win")} title={`Best possible lineup ${fmtScore(left!.optimalPoints, decimals)}`}>
                          {leftOnBench(left!) > 0 ? fmtScore(leftOnBench(left!), decimals) : "Optimal"}
                        </span>
                        <span className="t-label text-center text-muted">Left on Bench{final ? "" : " So Far"}</span>
                        <span className={cn("numeral font-bold", leftOnBench(right!) > 0 ? "text-loss" : "text-win")} title={`Best possible lineup ${fmtScore(right!.optimalPoints, decimals)}`}>
                          {leftOnBench(right!) > 0 ? fmtScore(leftOnBench(right!), decimals) : "Optimal"}
                        </span>
                      </div>
                    )}
                    <div role="list" aria-label="Bench">
                      {Array.from({ length: benchCount }, (_, i) => {
                        const key = `b${i}`;
                        return <Row key={key} left={benchL[i]} right={benchR[i]} slotLabel="Bench" bench expanded={open.has(key)} onToggle={() => toggleRow(key)} {...cellCtx} />;
                      })}
                    </div>
                    {reserveCount > 0 && (
                      <>
                        <h3 className="t-label mt-2 border-b border-line pb-1 text-muted">IR / Taxi</h3>
                        <div role="list" aria-label="IR and taxi">
                          {Array.from({ length: reserveCount }, (_, i) => {
                            const key = `r${i}`;
                            const l = left!.reserve[i];
                            const r = right!.reserve[i];
                            return <Row key={key} left={l} right={r} slotLabel={(l ?? r)!.slotLabel} bench expanded={open.has(key)} onToggle={() => toggleRow(key)} {...cellCtx} />;
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </SectionBar>
              )}
            </div>
          )}
        </div>

        {/* ── toggles: Win Chance, Top Performers, Big Plays (a right rail from xl) */}
        {players && (
          <aside aria-label="Matchup details" className={cn("min-w-0 space-y-4 pt-4 lg:max-xl:mx-auto lg:max-xl:max-w-3xl xl:pt-0", view !== "matchup" && both && "max-xl:hidden")}>
            {both && (
              // no value: the header's WIN row and split bar already show the odds (I-066, I-017)
              <SectionBar title="Win Chance" toggle={{ open: !!toggles.chance, onToggle: () => flip("chance"), controls: "mu-chance" }}>
                <div id="mu-chance" className="pt-2">
                  {m.game && <p className="pb-1 text-footnote text-muted">The chance to win the whole {m.game.legs}-week game.</p>}
                  <WinProbChart
                    leagueId={leagueId}
                    matchupId={m.id}
                    points={props.wpHistory ?? NO_WP}
                    leftIsHome={leftIsHome}
                    leftName={left!.team.name}
                    rightName={right!.team.name}
                    tz={tz}
                    status={m.status}
                    plays={props.plays}
                    firstKickoff={firstKickoff}
                  />
                </div>
              </SectionBar>
            )}
            {both && (
              <SectionBar title={upcoming ? "Top Projections" : "Top Performers"} toggle={{ open: !!toggles.top, onToggle: () => flip("top"), controls: "mu-top" }}>
                <div id="mu-top">
                  <TopPerformers cells={topCells} byProjection={upcoming} myTeamId={props.myTeamId} points={livePoints} onOpen={setCard} />
                </div>
              </SectionBar>
            )}
            <SectionBar title="Big Plays" toggle={{ open: !!toggles.plays, onToggle: () => flip("plays"), controls: "mu-plays" }}>
              <div id="mu-plays" className="-mx-4 pt-1 sm:mx-0">
                <BigPlaysFeed leagueId={leagueId} plays={props.plays ?? NO_PLAYS} asOf={props.asOf} teams={teamMap} teamIds={teamIds} live={!!props.liveWeek} tz={tz} emptyText="No touchdowns or big plays yet." />
              </div>
            </SectionBar>
          </aside>
        )}
      </div>

      {card && <PlayerCardModal playerId={card} onClose={() => setCard(null)} />}
      <MatchupWeekSheet
        open={sheet}
        onClose={() => setSheet(false)}
        week={m.week}
        label={m.label}
        status={m.status}
        stateText={ws.text}
        left={both ? { team: left!.team, score: totals.left.score, projected: left!.projected } : null}
        right={both ? { team: right!.team, score: totals.right.score, projected: right!.projected } : null}
        winnerId={m.game ? (m.game.status === "FINAL" ? (m.game.winnerTeamId ?? null) : null) : (winner?.team.id ?? null)}
        myTeamId={props.myTeamId}
        others={props.others ?? []}
        currentId={m.id}
        decimals={decimals}
        allScoresHref={props.allScoresHref ?? `/scoring?week=${m.week}`}
        weeks={props.nav?.weeks ?? []}
        currentWeek={props.nav?.currentWeek ?? null}
      />
    </div>
  );
}

function ScoreNum({ value, grey }: { value: string; grey?: boolean }) {
  return <span className={cn("font-score text-score-row tabular-nums", grey ? "text-muted" : "text-ink")}>{value}</span>;
}

/** The Roster rows' loading state (the page's Suspense fallback for a team segment). */
export function RosterRowsSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <SectionBarSkeleton />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex h-16 items-center gap-3">
          <Skeleton className="h-8 w-9 rounded-md" />
          <Skeleton circle className="h-11 w-11" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

/**
 * One team's lineup as read-only Roster rows, from the matchup's own cells: the team segments of a past season's
 * matchup (the live Roster editor only knows the current season).
 */
function TeamRows({ side, upcoming, decimals, ...ctx }: CellCtx & { side: MatchupSide; upcoming: boolean; decimals: number }) {
  const rows = (cells: PlayerCell[], slotOf: (c: PlayerCell) => string) =>
    cells.map((c, i) => {
      const pl = c.player;
      const points = pl ? (ctx.patch[pl.id]?.points ?? c.points) : 0;
      const info = pl ? gameInfo(c, ctx.games, ctx.tz) : null;
      const has = !!info && (info.started || points !== 0);
      return (
        <RosterRow
          key={`${c.slot}-${i}`}
          slot={<SlotPill slot={slotOf(c)} />}
          player={pl ? { id: pl.id, name: pl.name, short: shortName(pl), position: pl.position, nflTeam: pl.nflTeam, injury: pl.injuryStatus, espnId: pl.espnId ?? null } : null}
          href={pl ? `/players/${pl.id}` : undefined}
          opp={info ? <span className="block truncate text-muted">{info.line}</span> : undefined}
          dim={!!info?.done && !ctx.final}
          stats={
            pl ? (
              <>
                <RosterStat label="Pts" value={has ? fmtPoints(points) : "–"} tone={has ? undefined : "muted"} />
                <RosterStat label="Proj" value={c.projected.toFixed(1)} className="w-12" />
              </>
            ) : undefined
          }
        />
      );
    });
  const total = upcoming ? side.projected.toFixed(1) : fmtScore(side.score, decimals);
  return (
    <div className="space-y-4">
      <SectionBar title="Starters" value={<BarTotal label={upcoming ? "Proj" : "Pts"} value={total} />}>
        <div role="list" aria-label={`${side.team.name} starters`}>
          {rows(side.starters, (c) => c.slot)}
        </div>
      </SectionBar>
      {side.bench.length > 0 && (
        <SectionBar title="Bench" value={<BarTotal label="Pts" value={side.benchPoints.toFixed(1)} />}>
          <div role="list" aria-label={`${side.team.name} bench`}>
            {rows(side.bench, () => "BN")}
          </div>
        </SectionBar>
      )}
      {side.reserve.length > 0 && (
        <SectionBar title="IR / Taxi" value={<BarTotal label="Players" value={side.reserve.length} />}>
          <div role="list" aria-label={`${side.team.name} IR and taxi`}>
            {rows(side.reserve, (c) => c.slot)}
          </div>
        </SectionBar>
      )}
    </div>
  );
}

function sideTotals(s: MatchupSide | null) {
  return { score: s?.score ?? 0, projected: s?.liveProjected ?? 0 };
}

function allCells(s: MatchupSide): PlayerCell[] {
  return [...s.starters, ...s.bench, ...s.reserve];
}

/** "J. Doe" / "GB DEF" for narrow screens */
function shortName(p: NonNullable<PlayerCell["player"]>): string {
  if (p.position === "DEF") return `${p.nflTeam ?? ""} DEF`.trim();
  const parts = p.name.split(/\s+/);
  if (parts.length < 2) return p.name;
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(parts[parts.length - 1]!) ? parts.pop() : null;
  const last = parts.slice(1).join(" ");
  return `${parts[0]![0]}. ${last}${suffix ? ` ${suffix}` : ""}`;
}

interface CellCtx {
  games: Record<string, GameLite>;
  tz: string;
  patch: Patch;
  onOpen: (playerId: string) => void;
  /** the fantasy matchup is over: every game is, so no name is greyed for it */
  final: boolean;
}

type GameInfo = { line: React.ReactNode; text: string; started: boolean; playing: boolean; done: boolean; /** his team has the ball in the red zone */ rz?: boolean };

/**
 * A cell's game line (prototype gameLine): before kickoff "vs NO Sun 1:00" (the opponent bold, green when kind to his
 * position, red when tough; " PM" from 430px); live "● Q3 8:17 · 21–17" (red dot, the clock bold); over "W 45–24 vs NO";
 * "Bye week". `text` is the plain form (title / screen readers).
 */
function gameInfo(c: PlayerCell, games: Record<string, GameLite>, tz: string): GameInfo {
  const p = c.player!;
  const g = c.gameId ? (games[c.gameId] ?? null) : null;
  const state = g ? g.state : c.gameState;
  const opp = c.opp && c.opp !== "BYE" ? c.opp : g ? opponentLabel(p.nflTeam, g) : "";
  if (!g || state === "bye") return { line: "Bye week", text: "Bye week", started: false, playing: false, done: false };
  if (state === "pre") {
    const odd = g.statusDetail && /postponed|delayed|canceled|cancelled/i.test(g.statusDetail) ? g.statusDetail : null;
    const when = odd ?? (kickoffTbd(g) ? `${kickoffOrTbd(g, tz).split(" · ")[0]} TBD` : gameStatusLabel(g, tz));
    const m = /^(.*) (AM|PM)$/.exec(when);
    const tint = c.oppTone === "easy" ? "text-win" : c.oppTone === "hard" ? "text-loss" : "text-ink";
    return {
      line: (
        <>
          {opp && <b className={cn("font-bold", tint)}>{opp}</b>} {m ? m[1] : when}
          {m && <span className="max-[429px]:hidden"> {m[2]}</span>}
        </>
      ),
      text: `${opp} ${when}`.trim(),
      started: false,
      playing: false,
      done: false,
    };
  }
  const team = p.nflTeam ?? "";
  const mine = g.homeTeam === team ? g.homeScore : g.awayScore;
  const theirs = g.homeTeam === team ? g.awayScore : g.homeScore;
  if (state === "post") {
    const res = mine > theirs ? "W" : mine < theirs ? "L" : "T";
    const ot = (g.period ?? 4) > 4 ? " (OT)" : "";
    const text = `${res} ${mine}–${theirs}${opp ? ` ${opp}` : ""}${ot}`;
    return { line: text, text, started: true, playing: false, done: true };
  }
  const hasBall = g.possession === team;
  const clock = gameStatusLabel(g, tz);
  return {
    line: (
      <>
        <span aria-hidden className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-live-dot align-[1px]" />
        <b className="font-bold text-ink">{clock}</b> · {mine}–{theirs}
        <span className="max-sm:hidden">{opp ? ` ${opp}` : ""}</span>
      </>
    ),
    text: `Live, ${clock}, ${mine}–${theirs}${opp ? ` ${opp}` : ""}${hasBall ? (g.redZone ? ", in the red zone" : ", has the ball") : ""}`,
    started: true,
    playing: true,
    done: false,
    rz: hasBall && !!g.redZone,
  };
}

/** One half of a mirrored row: name / position badge + NFL team + injury letter / game line. A tap opens the card. */
function Half({ c, align, ctx, bench }: { c?: PlayerCell; align: "left" | "right"; ctx: CellCtx; bench?: boolean }) {
  const right = align === "right";
  if (!c) return <div />;
  if (!c.player) {
    if (bench) return <div />;
    return (
      <div className={cn("min-w-0", right && "text-right")}>
        <div className="truncate text-headline text-muted">Empty</div>
        <div className="h-[15px]" />
        <div className="mt-0.5 truncate text-footnote text-muted">No starter set</div>
      </div>
    );
  }
  const p = c.player;
  const info = gameInfo(c, ctx.games, ctx.tz);
  return (
    <button
      type="button"
      onClick={() => ctx.onOpen(p.id)}
      aria-label={`${p.name}, ${p.position}${p.nflTeam ? ` ${p.nflTeam}` : ""}${p.injuryStatus ? `, ${p.injuryStatus}` : ""}. ${info.text}. Open player card`}
      className={cn("-my-1 block min-w-0 rounded-md py-1 text-left transition-opacity duration-press active:opacity-70 active:duration-0", right && "text-right")}
    >
      <span title={p.name} className={cn("block truncate text-headline", info.done && !ctx.final ? "text-muted" : "text-ink")}>
        <span className="sm:hidden">{shortName(p)}</span>
        <span className="max-sm:hidden">{p.name}</span>
      </span>
      <span className={cn("mt-px flex h-[15px] items-center gap-1 text-footnote text-muted", right && "justify-end")}>
        <PosPill pos={p.position} />
        {p.position !== "DEF" && <span className="shrink-0">{p.nflTeam ?? "FA"}</span>}
        <InjuryLetter status={p.injuryStatus} />
        {info.rz && (
          <Badge variant="status" tone="live" title="In the red zone" className="h-[15px] px-1.5">
            Red Zone
          </Badge>
        )}
      </span>
      <span title={info.text} className="mt-0.5 block truncate text-footnote text-muted">
        {info.line}
      </span>
      {c.autoSubFor && <span className="block truncate text-footnote font-bold text-brand-600 dark:text-brand-400">Auto-sub for {c.autoSubFor}</span>}
    </button>
  );
}

function Points({ c, align, ctx, bench }: { c?: PlayerCell; align: "left" | "right"; ctx: CellCtx; bench?: boolean }) {
  if (!c || (!c.player && bench)) return <span />;
  if (!c.player)
    return (
      <span className={cn("flex flex-col", align === "left" ? "items-end" : "items-start")}>
        <b className="h-6 font-score text-score-row text-muted">–</b>
      </span>
    );
  const live = ctx.patch[c.player.id];
  const points = live?.points ?? c.points;
  const info = gameInfo(c, ctx.games, ctx.tz);
  const shown = info.started || points !== 0 ? fmtPoints(points) : "–";
  return (
    <span className={cn("relative isolate flex flex-col rounded-sm", align === "left" ? "items-end" : "items-start")}>
      <Flash at={live?.at} />
      <b className={cn("h-6 whitespace-nowrap font-score text-score-row tabular-nums", shown === "–" ? "text-muted" : "text-ink")}>{shown}</b>
      <span className="t-figure -mt-px text-figure-sm text-muted" title="Projected">
        {c.projected.toFixed(1)}
      </span>
    </span>
  );
}

/** No plays / no history, with a stable identity (a new [] on every render would redo the feed's and chart's merges). */
const NO_PLAYS: BigPlay[] = [];
const NO_WP: WpPoint[] = [];

function Row({
  left,
  right,
  slotLabel,
  code,
  bench,
  expanded,
  onToggle,
  ...ctx
}: CellCtx & { left?: PlayerCell; right?: PlayerCell; slotLabel: string; code?: string | null; bench?: boolean; expanded: boolean; onToggle: () => void }) {
  const hasDetail = !!(left?.player || right?.player);
  return (
    <div role="listitem" className="border-b border-line last:border-b-0">
      <div className={cn(ROW_GRID, "relative min-h-[68px] items-start pb-2 pt-2.5")}>
        <Half c={left} align="left" ctx={ctx} bench={bench} />
        <button
          type="button"
          onClick={onToggle}
          disabled={!hasDetail}
          aria-expanded={expanded}
          aria-label={`${slotWord(slotLabel)}: ${expanded ? "hide" : "show"} the scoring breakdown`}
          title={`${slotWord(slotLabel)} · scoring breakdown`}
          className={cn(PTS_GRID, "-mt-1 self-stretch rounded-md transition-colors duration-press hover:bg-sunken active:bg-pressed active:duration-0 disabled:cursor-default disabled:hover:bg-transparent", expanded && "bg-sunken")}
        >
          <Points c={left} align="left" ctx={ctx} bench={bench} />
          <span />
          <Points c={right} align="right" ctx={ctx} bench={bench} />
        </button>
        <Half c={right} align="right" ctx={ctx} bench={bench} />
        {code && (
          <span aria-hidden className={cn("pointer-events-none absolute left-1/2 top-12 -translate-x-1/2 font-score text-count uppercase", SLOT_CODE_INK[code] ?? "text-pos-flex")}>
            {code}
          </span>
        )}
      </div>
      {expanded && hasDetail && (
        <div className="-mx-4 grid grid-cols-1 gap-3 border-t border-line bg-sunken px-4 py-3 text-footnote motion-safe:animate-fade-in sm:mx-0 sm:grid-cols-2 sm:gap-6 sm:rounded-md">
          <div className="t-label text-muted sm:col-span-2">{slotLabel === "Bench" || slotLabel === "BN" ? "Bench" : slotWord(slotLabel)} · Scoring</div>
          <Breakdown c={left} patch={ctx.patch} />
          <Breakdown c={right} patch={ctx.patch} alignRight />
        </div>
      )}
    </div>
  );
}

function Breakdown({ c, alignRight, patch }: { c?: PlayerCell; alignRight?: boolean; patch: Patch }) {
  if (!c?.player) return <div className="hidden sm:block" />;
  const points = patch[c.player.id]?.points ?? c.points;
  return (
    <div className={cn("min-w-0", alignRight && "sm:text-right")}>
      <div className={cn("mb-1 flex items-baseline justify-between gap-2", alignRight && "sm:flex-row-reverse")}>
        <span className="truncate font-bold text-ink">{c.player.name}</span>
        <span className="numeral shrink-0 font-bold text-ink">{points.toFixed(2)}</span>
      </div>
      {c.statLine && <p className="mb-1 text-muted">{c.statLine}</p>}
      {c.breakdown.length ? (
        <table className="w-full text-footnote">
          <tbody>
            {c.breakdown.map((b) => (
              <tr key={b.label} className="border-b border-line last:border-0">
                <td className="py-1 text-left text-muted">{b.label}</td>
                <td className="py-1 text-right tabular-nums text-muted">{Number.isInteger(b.value) ? b.value : b.value.toFixed(1)}</td>
                <td className={cn("w-16 py-1 text-right font-bold tabular-nums", b.points < 0 ? "text-loss" : "text-ink")}>
                  {b.points > 0 ? "+" : ""}
                  {b.points.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={cn("flex items-center gap-1 text-muted", alignRight && "sm:justify-end")}>
          <Info size={12} aria-hidden /> No scoring stats yet · projected {c.projected.toFixed(1)}
        </p>
      )}
    </div>
  );
}
