"use client";
// The Roster's lineup (docs/DESIGN.md §6.2; prototype renderRoster / rosterSections / rosterRow): the week row
// ("Week 12 ▾" · View ▾ · Optimize), the contracts chips or the lineup alert card (the top item of the lineup's one
// ordered problem list, "+N More" opens the rest; I-039), then the ruled "Starters" and "Bench" heads with one 64px row
// per slot / player, a Reserves head with Injured Reserve, Taxi Squad and Dead Money disclosure rows, and a footnote
// built from the league's lock rule.
//
// Number columns per width tier (I-057, I-062; viewColumns in @/lib/team/format): below md each row labels its own two
// columns, PROJ fixed on the right and the left one following the row's own game (OPRK before its kickoff, PTS after).
// From md one caption row per section labels the columns: 4 at md, 6 at lg, every column at xl (the View sheet still
// picks Stats or Contracts at md and lg, so every column stays reachable). At md the columns follow a 240px name column
// instead of the row's far end; from lg, where the rows end in their controls, the name takes the free width and the
// columns sit against the controls (RosterRow `statsAfterName`; the empty-spot rows share its classes,
// STATS_AFTER_NAME). Matchup › a team (chrome="rows") sits in a narrower column: md and lg sets only.
//
// Moves: tap a slot pill → the Move sheet (swap, bench, IR, taxi, activate, promote, drop); an empty spot → the Fill
// sheet; from lg the ⋯ actions menu, and from xl (Roster page) the per-row "Move to" select.
//
// Live (during games): a player.points event for a row of the shown week sets that row's points at once, and nfl.games
// rebuilds the rows' game lines (gameLine, the server's own formatter) — both through the live store
// (liveRosterRows in @/lib/realtime/live-merge), so the Starters / Bench totals, which sum the rows, follow; a burst of
// events (one scoring update) draws once, on the next animation frame, and redraws only the rows it changed (each row
// is a memoized RosterLine: liveRosterRows keeps a row's object while its live values stand, the editor's callbacks are
// stable and the "Move to" options compare by value, ./row-memo). Fresh props keep the store's values published
// after their render read the database (data.asOf), so a refresh never steps a row back. Everything else (projections,
// stat lines, locks, the lineup itself) comes with a throttled router refresh, at most one per REFRESH_MS, counting the
// refreshes the shared refresh issued for anyone (createRefreshThrottle in @/lib/realtime/refresh: a tab shown again
// refreshes once, not again a few seconds later). Matchup › a team (chrome="rows") follows the same live values but
// never refreshes (the Matchup page's own refresh covers it).
//
// Saving (owner decision D-save, saveMode in @/lib/team/save-mode):
//   - "auto" (your own team): every lineup move saves at once through saveLineupAction, with a toast Undo that
//     re-saves the lineup before the move. The autosave state machine (autoMove / autoUndo / autoSaveDone /
//     autoAdoptServer) keeps it race-safe: one save in flight, later moves coalesce, a refused save (a lock passed, a
//     rule) restores the last saved lineup with the server's reason, and only the latest move can be undone.
//   - "batch" (commissioner mode, /team?team=<another team>): moves are staged; one Save (sticky bar) writes them —
//     one AuditLog row and at most one owner alert per save. No per-move Undo.
//   - Reserve moves (IR, taxi, activate, promote) are confirmed in the sheet, then a plain toast (no Undo).
//
// ┌─ FROZEN PROPS (S2-A → S2-B / S2-C) ──────────────────────────────────────────────────────────────────────────────┐
// │ <LineupEditor data deadCap? weekNav? chrome? capChips? />                                                        │
// │   data      LineupEditorData (@/lib/team/types; loadTeamPage().editor). data.manage=false → read-only rows      │
// │             (no Move sheet, no Optimize); data.saveMode "auto" | "batch" picks how moves save.                  │
// │   deadCap   DeadCapRow[] (loadTeamPage().deadCap) — the Dead Money disclosure row                               │
// │   weekNav   WeekNav (./week-picker) — the Week sheet's chooser links (?week=N); omitted → no chooser           │
// │   chrome    "page" (default): week row + chips / alert + sections + footnote; "rows": the sections only          │
// │             (Matchup › my team), still with the Move sheet and saving                                           │
// │   capChips  { roomNow, nextSeason } — the Contracts view's Room Now / Next Season chips (Ending is counted here) │
// │ The view (Overview / Stats / Contracts) comes from RosterViewProvider (./sheets/view-context) when a page wraps   │
// │ the header and the editor in one; without one the editor makes its own.                                        │
// └───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BarCount, Button, EmptyRow, KeyChips, Note, StickyActionBar } from "@/components/ui/core";
import { BarTotal, RosterCaptionRow, RosterRow as RosterRowView, RosterStat, SectionBar, SlotPill, STATS_AFTER_NAME, slotKey } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { PlayerCardModal } from "@/components/players/player-card";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import { liveRosterRows, liveWeekGames } from "@/lib/realtime/live-merge";
import { createRefreshThrottle } from "@/lib/realtime/refresh";
import type { PlayerPointsEvent, ScoreUpdateEvent } from "@/lib/realtime/events";
import type { NflGamesEvent } from "@/lib/live/types";
import { saveLineupAction } from "@/lib/team/actions";
import { availableViews, barTotals, positionRank, viewColumns, weekPhase, type BarPairValue, type RosterCol, type RosterView, type WeekPhase, type WinContext } from "@/lib/team/format";
import { lineupAlerts, type LineupAlert } from "@/lib/team/lineup-alert";
import {
  applyFix,
  applyMove,
  benchAllowed,
  canStart,
  emptyRuleCheck,
  fillableEmptySlots,
  moveTargets,
  slotAccepts,
  slotId,
  slotOf,
  starterSet,
  sumStarters,
  toList,
  type Assignment,
  type LineupPlayerInfo,
  type MoveTarget,
  type SlotDef,
} from "@/lib/team/lineup-model";
import {
  autoAdoptServer,
  autoBusy,
  autoMove,
  autoSaveDone,
  autoSaveInit,
  autoUndo,
  batchAdoptServer,
  batchChanges,
  batchInit,
  batchSaveDone,
  type AutoSaveState,
  type BatchState,
  type SaveRequest,
} from "@/lib/team/save-mode";
import type { LineupEditorData, RosterRow } from "@/lib/team/types";
import { clientLocked, gamesByTeam, lockAtFor, lockFootnote, lockGroups } from "@/lib/team/week-sheet";
import { slotName, slotWord } from "@/lib/ui/words";
import { cn, fmtMoney } from "@/lib/utils";
import { ContractBadges } from "./bits";
import { LineupAlertCard } from "./lineup-alert";
import { RosterActionsMenu, runReserveMove, type ReserveKind } from "./roster-actions";
import { sameRowProps, type MoveToOptions } from "./row-memo";
import { useFitGameLines } from "./sheets/fit-lines";
import { LINEUP_SAVED_EVENT } from "./roster-tab-dot";
import { FillSheet, MoveSheet } from "./sheets/move-sheet";
import { OptimizeSheet } from "./sheets/optimize-sheet";
import { COL_LABEL, RowLine3, rosterCaption, rosterStat, statWidth } from "./sheets/rows";
import { RosterViewProvider, useRosterView } from "./sheets/view-context";
import { VIEW_LABEL, ViewSheet } from "./sheets/view-sheet";
import { WeekSheet } from "./sheets/week-sheet";
import type { WeekNav } from "./week-picker";
import { WeekRow } from "./week-row";

export interface DeadCapRow {
  playerId: string;
  name: string;
  position: string;
  nflTeam: string | null;
  current: number;
  bySeason: { season: number; amount: number }[];
}

export interface LineupEditorProps {
  data: LineupEditorData;
  deadCap?: DeadCapRow[];
  weekNav?: WeekNav;
  chrome?: "page" | "rows";
  capChips?: { roomNow: number; nextSeason: number | null } | null;
  /** the Optimize sheet's win chances: the opponent's projection and every player's spread (null: no opponent) */
  win?: WinContext | null;
}


/** The codes the slot pill knows (positions, Flex, Superflex, IDP, the reserve groups); any other key is a league's own. */
const KNOWN_PILL_CODES = new Set(["QB", "RB", "WR", "TE", "K", "DEF", "FLEX", "SF", "IDP", "DL", "LB", "DB", "BN", "IR", "TAXI"]);

/** An empty spot's pill: a league's own slot (an unknown key) shows its short label when it fits the 36px pill (C3). */
function pillLabel(s: SlotDef): string | undefined {
  const k = slotKey(s.key);
  const label = s.label?.trim();
  return !KNOWN_PILL_CODES.has(k) && k === s.key.toUpperCase() && label && label.length <= 4 ? label : undefined;
}

export function LineupEditor(props: LineupEditorProps) {
  const ctx = useRosterView();
  // Matchup › a team: always Overview (game lines, Pts / Proj) — the Roster page's saved view isn't read or written
  if (props.chrome === "rows")
    return (
      <RosterViewProvider views={ROWS_VIEWS} persist={false}>
        <Editor {...props} />
      </RosterViewProvider>
    );
  if (ctx.provided) return <Editor {...props} />;
  return (
    <RosterViewProvider views={availableViews({ showSalary: props.data.showSalary, showContracts: props.data.showContracts })}>
      <Editor {...props} />
    </RosterViewProvider>
  );
}

const ROWS_VIEWS: RosterView[] = ["overview"];

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** live: at most one router refresh per this long (projections, stat lines, locks); points and game lines move in place */
const REFRESH_MS = 15_000;

type Sheet = { kind: "move"; playerId: string } | { kind: "fill"; slot: string } | { kind: "optimize" } | { kind: "week" } | { kind: "view" } | null;

/** The phase a phone row's left column follows: its game hasn't started (or a bye) → OPRK; started → PTS. */
const rowPhase = (r: RosterRow): WeekPhase => (r.game.state === "pre" || r.game.state === "bye" ? "pre" : "live");

/** The wide column sets (md and up), each shown at its own width tier only. */
type WideTier = { tier: "md" | "lg" | "xl"; show: string };
const PAGE_TIERS: WideTier[] = [
  { tier: "md", show: "md:flex lg:hidden" },
  { tier: "lg", show: "lg:flex xl:hidden" },
  { tier: "xl", show: "xl:flex" },
];
// Matchup › a team: the page's column is at most 768px wide, so lg's six columns are the most it shows
const ROWS_TIERS: WideTier[] = [
  { tier: "md", show: "md:flex lg:hidden" },
  { tier: "lg", show: "lg:flex" },
];

/** A section bar's value: one "LABEL: value" pair, or two while games are live ("PTS: 15.30 · PROJ: 134.0"). */
function barValue(pairs: BarPairValue[]) {
  const [a, b] = pairs;
  if (!a) return null;
  return <BarTotal label={a.label} value={a.value} second={b ?? null} />;
}

type RowGroup = "starter" | "bench" | "ir" | "taxi";

interface RosterLineProps {
  r: RosterRow;
  /** the slot pill's code (a starter's slot key, BN, IR, TAXI) */
  code: string;
  lockedNow: boolean;
  /** the xl "Move to" select (null: none); rebuilt on every render, compared by value (sameRowProps) */
  so: MoveToOptions | null;
  manage: boolean;
  editable: boolean;
  chrome: "page" | "rows";
  view: RosterView;
  /** the week's phase: the wide column sets follow it */
  phase: WeekPhase;
  tiers: WideTier[];
  showSalary: boolean;
  showContracts: boolean;
  season: number;
  teamId: string;
  reserveBlock: string | null;
  irPolicy: string;
  taxiCanStart: boolean;
  onSlot: (playerId: string) => void;
  onCard: (playerId: string) => void;
  onMoveTo: (r: RosterRow, slot: string) => void;
  onDone: () => void;
}

/**
 * One player's row. Memoized: it redraws only when a prop changes (sameRowProps in ./row-memo), so a live burst
 * redraws the rows whose player it changed — liveRosterRows keeps a row's object while its live values stand, the
 * editor's callbacks are stable, and everything else a row shows comes in as a prop.
 */
const RosterLine = memo(function RosterLine({
  r,
  code,
  lockedNow,
  so,
  manage,
  editable,
  chrome,
  view,
  phase,
  tiers,
  showSalary,
  showContracts,
  season,
  teamId,
  reserveBlock,
  irPolicy,
  taxiCanStart,
  onSlot,
  onCard,
  onMoveTo,
  onDone,
}: RosterLineProps) {
  const opts = { showSalary, showContracts };
  const tappable = manage && r.rosterStatus !== "GONE";
  const phoneCols = viewColumns(view, rowPhase(r), opts);
  const pill = <SlotPill slot={code} locked={lockedNow} />;
  return (
    <RosterRowView
      className={cn(r.rosterStatus === "GONE" && "opacity-70")}
      dim={r.game.state === "post"}
      slot={
        tappable ? (
          <button
            type="button"
            onClick={() => onSlot(r.playerId)}
            data-slot-pill=""
            aria-haspopup="dialog"
            aria-label={lockedNow ? `${r.name} is locked` : `Move ${r.name}`}
            className="-mx-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&:active>span]:bg-pressed-fill"
          >
            {pill}
          </button>
        ) : (
          <span className="-mx-1 inline-flex min-h-11 min-w-11 items-center justify-center">{pill}</span>
        )
      }
      player={{ id: r.playerId, name: r.name, short: r.short, position: r.position, nflTeam: r.nflTeam, injury: r.injuryStatus, espnId: r.espnId }}
      href={`/players/${r.playerId}`}
      onOpen={() => onCard(r.playerId)}
      news={r.hasNews}
      nameExtra={
        <>
          {showContracts && <ContractBadges isRookie={r.isRookie} isTagged={r.isTagged} years={r.contractYears} className={cn("shrink-0", view !== "contracts" && "hidden lg:inline-flex")} />}
          {r.irIneligible && <span className="shrink-0 t-label text-warn">Healthy</span>}
        </>
      }
      opp={<RowLine3 r={r} view={view} season={season} />}
      statsAfterName
      stats={
        <>
          <span className="flex gap-1 md:hidden">{phoneCols.map((c) => rosterStat(c, r))}</span>
          {tiers.map((t) => (
            <span key={t.tier} className={cn("hidden gap-1", t.show)}>
              {viewColumns(view, phase, { ...opts, tier: t.tier }).map((c) => rosterStat(c, r, { wide: true }))}
            </span>
          ))}
        </>
      }
      trailing={
        manage ? (
          <span className="hidden items-center gap-1 lg:flex">
            {chrome === "page" &&
              editable &&
              (so ? (
                <select
                  aria-label={`Move ${r.name} to`}
                  className="input mr-1 hidden h-9 w-[160px] py-0 text-body xl:block"
                  value={so.from}
                  onChange={(e) => e.target.value !== so.from && onMoveTo(r, e.target.value)}
                >
                  {so.list.map((o) => (
                    <option key={o.value} value={o.value} disabled={o.disabled}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                // a locked row keeps the select's width, so the stat columns line up with the rows that can still move
                <span aria-hidden className="mr-1 hidden w-[160px] shrink-0 xl:block" />
              ))}
            <span className="flex w-8 shrink-0 justify-center">
              <RosterActionsMenu teamId={teamId} row={r} salaryCapOn={showSalary} busyReason={reserveBlock} confirm={{ irPolicy, taxiCanStart }} onDone={onDone} />
            </span>
          </span>
        ) : undefined
      }
    />
  );
}, sameRowProps);

function Editor({ data, deadCap = [], weekNav, chrome = "page", capChips, win = null }: LineupEditorProps) {
  const { slots, saved, teamId, week, manage } = data;
  // the rows with the live points and game lines newer than the props (none while hydrating: the server had none);
  // liveTick re-reads the live store after a player.points / nfl.games event for these rows (the listener below)
  const [liveTick, setLiveTick] = useState(0);
  const hydrated = useHydrated();
  const rows = useMemo(() => {
    void liveTick;
    return hydrated ? liveRosterRows(data.rows, { leagueId: data.leagueId, week, asOf: data.asOf, timezone: data.timezone, weekGames: data.weekGames }) : data.rows;
  }, [hydrated, liveTick, data.rows, data.leagueId, week, data.asOf, data.timezone, data.weekGames]);
  const weekGames = useMemo(() => {
    void liveTick;
    return hydrated ? liveWeekGames(data.weekGames, data.leagueId, data.asOf) : data.weekGames;
  }, [hydrated, liveTick, data.weekGames, data.leagueId, data.asOf]);
  const editable = data.editable && manage;
  const mode = data.saveMode;
  const router = useRouter();
  const { view, setView, views } = useRosterView();
  const [sheet, setSheet] = useState<Sheet>(null);
  // a tap on a row's name or photo opens the player card sheet in place (Stage 4); the name keeps its /players/[id] href
  const [card, setCard] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  // ───────────── saving: autosave (own team) / staged batch (commissioner) ─────────────
  const [auto, setAutoState] = useState<AutoSaveState>(() => autoSaveInit(saved));
  const autoRef = useRef(auto);
  const setAuto = useCallback((s: AutoSaveState) => {
    autoRef.current = s;
    setAutoState(s);
  }, []);
  const [batch, setBatchState] = useState<BatchState>(() => batchInit(saved));
  const batchRef = useRef(batch);
  const setBatch = useCallback((s: BatchState) => {
    batchRef.current = s;
    setBatchState(s);
  }, []);
  const undoToasts = useRef(new Map<number, string | number>());
  // an Undo whose re-save hasn't landed yet: "Change undone." waits for it (a failed re-save shows the error instead)
  const undoPending = useRef(false);
  const fitLines = useFitGameLines();

  // the server's lineup (router.refresh, live refresh, another device): adopted only while nothing is saving / staged
  const savedKey = JSON.stringify(saved);
  const lastKey = useRef(savedKey);
  useEffect(() => {
    if (lastKey.current === savedKey) return;
    lastKey.current = savedKey;
    const s = JSON.parse(savedKey) as Assignment;
    setAuto(autoAdoptServer(autoRef.current, s));
    setBatch(batchAdoptServer(batchRef.current, s));
  }, [savedKey, setAuto, setBatch]);

  const shown: Assignment = mode === "auto" ? auto.shown : batch.staged;

  const dropUndoToasts = () => {
    for (const id of undoToasts.current.values()) toast.dismiss(id);
    undoToasts.current.clear();
  };

  const runSave = useCallback(
    async (req: SaveRequest) => {
      let ok = false;
      let error = "Couldn't save your lineup.";
      try {
        const res = await saveLineupAction({ teamId, week, lineup: toList(req.lineup, slots) });
        ok = res.ok;
        if (!res.ok) error = res.error;
      } catch {
        // the action returns its refusals; a throw here is the request itself failing (offline, server restarting)
        error = "Couldn't save your lineup. Check your connection and try again.";
      }
      const d = autoSaveDone(autoRef.current, req.token, ok);
      setAuto(d.state);
      if (d.restored) {
        for (const id of undoToasts.current.values()) toast.dismiss(id);
        undoToasts.current.clear();
        undoPending.current = false;
        toast.error(error);
        router.refresh();
        return;
      }
      if (d.save) void runSave(d.save);
      else if (ok) {
        // the action's revalidatePath already re-rendered this page with the saved lineup: no extra router.refresh
        window.dispatchEvent(new Event(LINEUP_SAVED_EVENT));
        if (undoPending.current) {
          undoPending.current = false;
          toast("Change undone.");
        }
      }
    },
    [teamId, week, slots, setAuto, router],
  );

  const undo = useCallback(
    (token: number) => {
      undoToasts.current.delete(token);
      const r = autoUndo(autoRef.current, token);
      if (r.result === "stale") {
        toast("Only your latest change can be undone.");
        return;
      }
      setAuto(r.state);
      if (r.save || autoBusy(r.state)) {
        // said once the re-save lands (runSave), not before
        undoPending.current = true;
        if (r.save) void runSave(r.save);
      } else toast("Change undone.");
    },
    [runSave, setAuto],
  );

  /** A lineup move: autosave with Undo (own team) or stage it (commissioner). */
  const move = useCallback(
    (next: Assignment, message: string) => {
      if (mode === "batch") {
        setBatch({ ...batchRef.current, staged: next });
        return;
      }
      const r = autoMove(autoRef.current, next);
      undoPending.current = false;
      setAuto(r.state);
      if (r.save) void runSave(r.save);
      if (r.undoToken != null) {
        const token = r.undoToken;
        dropUndoToasts();
        const id = toast.success(message, { duration: 6000, action: { label: "Undo", onClick: () => undo(token) } });
        undoToasts.current.set(token, id);
      }
    },
    [mode, setAuto, setBatch, runSave, undo],
  );

  const saveBatch = async () => {
    const b = batchRef.current;
    if (b.saving || !batchChanges(b)) return;
    setBatch({ ...b, saving: true });
    try {
      const res = await saveLineupAction({ teamId, week, lineup: toList(b.staged, slots) });
      if (!res.ok) {
        setBatch({ ...batchRef.current, saving: false });
        toast.error(res.error);
        return;
      }
      // moves staged while the save was in flight stay staged (only what was sent is now saved)
      setBatch(batchSaveDone(batchRef.current, b.staged));
      toast.success(res.message ?? "Lineup saved.");
    } catch {
      setBatch({ ...batchRef.current, saving: false });
      toast.error("Couldn't save the lineup. Check your connection and try again.");
    }
  };

  const busy = mode === "auto" ? autoBusy(auto) : batch.saving;
  const staged = mode === "batch" ? batchChanges(batch) : 0;
  const reserveBlock = busy ? "Your lineup is still saving — try again in a moment." : staged ? "Save or reset the lineup changes first." : null;

  const onReserve = async (kind: ReserveKind, playerId: string) => {
    if (reserveBlock) {
      toast(reserveBlock);
      return false;
    }
    const ok = await runReserveMove(kind, teamId, playerId);
    if (ok) router.refresh();
    return ok;
  };

  // ───────────── live: points and game lines in place, server data (throttled) when my players or my matchup change ─────────────
  const rowIds = useMemo(() => new Set(data.rows.map((r) => r.playerId)), [data.rows]);
  const throttle = useMemo(() => createRefreshThrottle(REFRESH_MS, router), [router]);
  useEffect(() => () => throttle.cancel(), [throttle]);
  const scheduleRefresh = throttle.ask;
  // one redraw per animation frame for a burst of events (a scoring update brings a player.points per changed player),
  // committed in that frame (flushSync), so the totals never show a half-applied update and nothing waits a frame more
  const frame = useRef<number | null>(null);
  const redraw = useCallback(() => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      flushSync(() => setLiveTick((n) => n + 1));
    });
  }, []);
  useEffect(
    () => () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  // Matchup › a team (chrome="rows"): the same in-place values, but no refresh — the Matchup page's own throttled
  // refresh covers live events
  const refreshes = chrome !== "rows";
  useLiveEvents([`league:${data.leagueId}`], (e) => {
    if (e.type === "player.points") {
      const d = e.data as PlayerPointsEvent;
      if (d.week !== week) return;
      if (rowIds.has(d.playerId)) redraw();
      if (refreshes && (d.teamIds?.includes(teamId) || rowIds.has(d.playerId))) scheduleRefresh();
    } else if (e.type === "nfl.games") {
      const d = e.data as NflGamesEvent;
      if (d.week === week && d.season === data.season) redraw();
    } else if (!refreshes) return;
    else if (e.type === "score.update") {
      const d = e.data as ScoreUpdateEvent;
      if (d.week === week && (d.homeTeamId === teamId || d.awayTeamId === teamId)) scheduleRefresh();
    } else if (e.type === "scores.refresh") {
      const d = e.data as { week?: number };
      if (!d?.week || d.week === week) scheduleRefresh();
    }
  });

  // ───────────── players (with the client's lock clock: a kickoff passing mid-session locks the spot) ─────────────
  const lockSettings = useMemo(() => ({ lineup: { lockType: data.lockType, lockOffsetMinutes: data.lockOffsetMinutes }, general: { timezone: data.timezone } }), [data.lockType, data.lockOffsetMinutes, data.timezone]);
  const games = useMemo(() => gamesByTeam(weekGames), [weekGames]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.playerId, r])), [rows]);
  const nowMs = now ? Math.floor(now.getTime() / 30_000) * 30_000 : null;
  const players = useMemo(() => {
    const m = new Map<string, LineupPlayerInfo>();
    for (const r of rows) {
      if (r.rosterStatus === "GONE") continue;
      // the server's lock, the kickoff on the client's clock, and (PER_GAME) a game that is no longer "pre": its state
      // comes live through nfl.games, so a game that kicks off early locks its players at once, as the server does
      const locked = clientLocked(r, games, lockSettings, nowMs);
      const startable = r.rosterStatus === "ACTIVE" || (r.rosterStatus === "TAXI" && data.taxiCanStart);
      m.set(r.playerId, { id: r.playerId, name: r.name, pos: r.pos, rosterStatus: r.rosterStatus, startable, locked, onBye: r.onBye, injuryStatus: r.injuryStatus, projected: r.liveProjected });
    }
    return m;
  }, [rows, games, lockSettings, nowMs, data.taxiCanStart]);
  const isLockedNow = (pid: string) => players.get(pid)?.locked ?? byId.get(pid)?.locked ?? false;

  // ───────────── groups and totals ─────────────
  const starters = starterSet(shown);
  const bench = rows
    .filter((r) => r.rosterStatus === "ACTIVE" && !starters.has(r.playerId))
    .sort((a, b) => positionRank(a.pos) - positionRank(b.pos) || b.liveProjected - a.liveProjected || b.seasonTotal - a.seasonTotal);
  const ir = rows.filter((r) => r.rosterStatus === "IR");
  const taxi = rows.filter((r) => r.rosterStatus === "TAXI" && !starters.has(r.playerId));
  const healthyIr = ir.filter((r) => r.irIneligible);
  const starterRows = slots.map((s) => shown[slotId(s.key, s.index)]).filter((pid): pid is string => !!pid).map((pid) => byId.get(pid)).filter((r): r is RosterRow => !!r);
  const phase = weekPhase(starterRows.map((r) => r.game.state));
  const empties = slots.filter((s) => !shown[slotId(s.key, s.index)]).length;
  const base = data.adjustments - empties * data.emptyPenalty;
  const opts = { showSalary: data.showSalary, showContracts: data.showContracts };
  const val = (k: "points" | "liveProjected" | "seasonAvg") => (pid: string) => byId.get(pid)?.[k] ?? 0;
  const sum = (list: RosterRow[], f: (r: RosterRow) => number) => list.reduce((a, r) => a + f(r), 0);
  // the Starters bar: "PTS: 15.30 · PROJ: 134.0" while games are live, PROJ alone before kickoff, PTS alone once final
  const starterTotals = barTotals(view, phase, opts, {
    pts: sumStarters(shown, val("points")) + base,
    proj: sumStarters(shown, val("liveProjected")) + base,
    avg: sumStarters(shown, val("seasonAvg")),
    salary: sum(starterRows, (r) => r.salary ?? 0),
  });
  const benchTotals = barTotals(view, phase, opts, {
    pts: sum(bench, (r) => r.points),
    proj: sum(bench, (r) => r.liveProjected),
    avg: sum(bench, (r) => r.seasonAvg),
    salary: sum(bench, (r) => r.salary ?? 0),
  });
  // the md / lg / xl column sets follow the week (one caption row labels each); phone rows pick theirs per row
  const tiers = chrome === "rows" ? ROWS_TIERS : PAGE_TIERS;
  const wideCols = (tier: WideTier["tier"]): RosterCol[] => viewColumns(view, phase, { ...opts, tier });

  const weekOpen = weekGames.some((g) => g.state === "pre" && (now ? new Date(g.startTime).getTime() > now.getTime() : true));
  // the week is over (Optimize dims): a past week, or every NFL game of the week played — not just my starters' games,
  // because a later game (Monday night) can still fill an open spot such as a FLEX held by a player on bye
  const final = data.week < data.currentWeek || (weekGames.length > 0 && weekGames.every((g) => g.state === "post"));
  const rowsById = byId;

  // the lineup's one ordered problem list (the hub points to its top item; the Roster tab's red dot is its must-fix part)
  const canIr = useMemo(() => new Set(rows.filter((r) => r.actions?.ir.ok).map((r) => r.playerId)), [rows]);
  const alerts = chrome === "page" && manage ? lineupAlerts({ assign: shown, slots, players, canIr, weekOpen, editable }) : [];
  const onAlert = (a: LineupAlert) => {
    if ((a.action === "fill" || a.action === "swap") && a.slot && a.replacementId) {
      const inR = byId.get(a.replacementId);
      const outR = a.playerId ? byId.get(a.playerId) : undefined;
      const next = applyFix(shown, a.slot, a.replacementId);
      // the server's empty-slot rule (another spot still open): say so instead of a save it would refuse
      const rule = emptyRuleCheck(shown, next, slots, players, { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } });
      if (!rule.ok) {
        toast(rule.reason);
        return;
      }
      move(next, outR ? `${inR?.short ?? "Player"} starts over ${outR.short}` : `${inR?.short ?? "Player"} moved to ${a.slotLabel ?? "the lineup"}`);
    } else if (a.playerId) setSheet({ kind: "move", playerId: a.playerId });
  };
  const findHref = (a: LineupAlert) => {
    const s = a.slot ? slots.find((d) => slotId(d.key, d.index) === a.slot) : undefined;
    const pos = s && s.eligible.length === 1 ? s.eligible[0] : null;
    return `/moves?seg=waivers${pos ? `&pos=${pos}` : ""}`;
  };

  const starterInfo = starterRows.map((r) => ({ playerId: r.playerId, team: r.nflTeam, short: r.short }));
  const nextLock = now ? (lockGroups(starterInfo, games, lockSettings, now).find((g) => !g.locked) ?? null) : null;
  const firstLock = data.lockType === "FIRST_GAME_OF_WEEK" ? lockAtFor(null, games, lockSettings) : null;
  // in commissioner mode ("batch") the header's note already says changes save when you tap Save, so the footnote
  // keeps only the lock rule (one home per fact); the owner's own page still says how its changes save
  const foot = lockFootnote(lockSettings, editable && mode === "auto" ? mode : "view", { firstLock });

  // ───────────── rows ─────────────
  /** Desktop (xl) "Move to" select: the slots a player can take (in words), the bench, his current spot first. */
  const moveToOptions = (r: RosterRow): MoveToOptions | null => {
    const p = players.get(r.playerId);
    if (!editable || !p || p.locked || !canStart(p)) return null;
    const t = moveTargets(shown, slots, players, r.playerId);
    const from = slotOf(shown, r.playerId);
    const rest = r.rosterStatus === "TAXI" ? "Taxi Squad" : "Bench";
    const fromDefOf = from ? slots.find((s) => slotId(s.key, s.index) === from) : undefined;
    const fromLabel = from ? (fromDefOf ? slotName(fromDefOf) : slotWord(from)) : rest;
    const list: MoveToOptions["list"] = [{ value: from ?? "BN", label: fromLabel }];
    if (from) {
      const ok = benchAllowed(shown, from, slots, players, { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } });
      list.push({ value: "BN", label: ok.ok ? `→ ${rest}` : `→ ${rest} (not allowed)`, disabled: !ok.ok });
    }
    for (const s of slots) {
      const id = slotId(s.key, s.index);
      if (!t.slots.has(id)) continue;
      const occ = shown[id] ? byId.get(shown[id]!) : undefined;
      const fromDef = from ? slots.find((d) => slotId(d.key, d.index) === from) : undefined;
      const swaps = !from || (occ && fromDef && slotAccepts(fromDef, occ.pos));
      list.push({ value: id, label: `→ ${slotName(s)}${occ ? (swaps ? ` (swap ${occ.short})` : ` (${occ.short} to bench)`) : " (empty)"}` });
    }
    return { from: from ?? "BN", list };
  };
  const onMoveTo = (r: RosterRow, v: string) => {
    const target: MoveTarget = v === "BN" ? { kind: "bench" } : { kind: "slot", slot: v };
    const next = applyMove(shown, slots, players, r.playerId, target);
    const rule = emptyRuleCheck(shown, next, slots, players, { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } });
    if (!rule.ok) {
      toast(rule.reason);
      return;
    }
    const toDef = v === "BN" ? undefined : slots.find((s) => slotId(s.key, s.index) === v);
    const label = v === "BN" ? "the bench" : toDef ? slotName(toDef) : slotWord(v);
    move(next, `${r.short} moved to ${label}`);
  };

  // each row is a memoized RosterLine (below): a live burst redraws only the rows whose player it changed
  const onSlot = useCallback((pid: string) => manage && setSheet({ kind: "move", playerId: pid }), [manage]);
  const onMoveToLatest = useRef(onMoveTo);
  useIsoLayoutEffect(() => {
    onMoveToLatest.current = onMoveTo;
  });
  const onRowMoveTo = useCallback((r: RosterRow, v: string) => onMoveToLatest.current(r, v), []);
  const onRowDone = useCallback(() => router.refresh(), [router]);
  const renderRow = (r: RosterRow, code: string, group: RowGroup) => (
    <RosterLine
      key={`${group}-${r.playerId}`}
      r={r}
      code={code}
      // the lock only means something where this viewer could otherwise move the player (read-only rows: the plain pill)
      lockedNow={manage && isLockedNow(r.playerId) && (group === "starter" || group === "bench" || (group === "taxi" && data.taxiCanStart))}
      so={chrome === "page" && (group === "starter" || group === "bench" || group === "taxi") ? moveToOptions(r) : null}
      manage={manage}
      editable={editable}
      chrome={chrome}
      view={view}
      phase={phase}
      tiers={tiers}
      showSalary={data.showSalary}
      showContracts={data.showContracts}
      season={data.season}
      teamId={teamId}
      reserveBlock={reserveBlock}
      irPolicy={data.irPolicy}
      taxiCanStart={data.taxiCanStart}
      onSlot={onSlot}
      onCard={setCard}
      onMoveTo={onRowMoveTo}
      onDone={onRowDone}
    />
  );

  /** A section's one caption row (md and up), built like the rows' stats and trailing so the labels sit over them. */
  const captionRow = (
    <RosterCaptionRow
      statsAfterName
      trailing={
        manage ? (
          <span className="hidden items-center gap-1 lg:flex">
            {chrome === "page" && editable && <span className="mr-1 hidden w-[160px] shrink-0 xl:block" />}
            <span className="w-8 shrink-0" />
          </span>
        ) : undefined
      }
    >
      {tiers.map((t) => (
        <span key={t.tier} className={cn("hidden gap-1", t.show)}>
          {wideCols(t.tier).map((c) => rosterCaption(c))}
        </span>
      ))}
    </RosterCaptionRow>
  );

  const fillable = new Set(fillableEmptySlots(shown, slots, players).map((s) => slotId(s.key, s.index)));
  const emptyRow = (s: SlotDef) => {
    const id = slotId(s.key, s.index);
    const canFill = editable && fillable.has(id);
    const line = !editable ? "No starter set" : canFill ? "Tap to pick a starter" : "No one on your bench can play here";
    // an empty spot's number columns: a dash under the same labels (phones) or captions (md and up)
    const blank = (c: RosterCol, wide?: boolean) => <RosterStat key={c} label={COL_LABEL[c]} caption={wide ? "none" : undefined} value="–" tone="muted" className={statWidth(c, wide)} />;
    const inner = (
      <>
        <span className="-mx-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center">
          <SlotPill slot={s.key} label={pillLabel(s)} />
        </span>
        <span className="relative block h-12 w-14 shrink-0" aria-hidden>
          <span className="absolute left-[5px] top-[1px] h-[46px] w-[46px] rounded-full border-[1.5px] border-dashed border-line" />
        </span>
        <span className={cn("min-w-0 flex-1", STATS_AFTER_NAME.name)}>
          <span className="block text-headline text-muted">Empty</span>
          <span className={cn("block truncate text-footnote", canFill ? "text-accent" : "text-muted")}>{line}</span>
        </span>
        <span className={cn("flex shrink-0 items-center gap-1", STATS_AFTER_NAME.stats)} aria-hidden>
          <span className="flex gap-1 md:hidden">{viewColumns(view, "pre", opts).map((c) => blank(c))}</span>
          {tiers.map((t) => (
            <span key={t.tier} className={cn("hidden gap-1", t.show)}>
              {wideCols(t.tier).map((c) => blank(c, true))}
            </span>
          ))}
        </span>
        {manage && (
          // the rows' trailing controls, as spacers (RosterRow's trailing wrapper), so the columns line up
          <span aria-hidden className="-mr-1 flex shrink-0 items-center">
            <span className="hidden items-center gap-1 lg:flex">
              {chrome === "page" && editable && <span className="mr-1 hidden w-[160px] shrink-0 xl:block" />}
              <span className="w-8 shrink-0" />
            </span>
          </span>
        )}
      </>
    );
    return editable ? (
      <button
        key={`empty-${id}`}
        type="button"
        onClick={() => setSheet({ kind: "fill", slot: id })}
        aria-haspopup="dialog"
        aria-label={`Fill the empty ${slotName(s)} spot`}
        className="flex min-h-16 w-full items-center gap-2 border-b border-line py-1.5 text-left last:border-b-0 active:bg-pressed-fill"
      >
        {inner}
      </button>
    ) : (
      <div key={`empty-${id}`} className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
        {inner}
      </div>
    );
  };

  // ───────────── reserves (IR, taxi) and dead money: disclosure rows under one bar ─────────────
  const [irOpen, setIrOpen] = useState(ir.length > 0);
  const [taxiOpen, setTaxiOpen] = useState(false);
  const [deadOpen, setDeadOpen] = useState(false);
  // two editors share the Matchup page (one per team): the disclosure ids must not repeat
  const uid = useId();
  const ids = { ir: `${uid}-ir`, taxi: `${uid}-taxi`, dead: `${uid}-dead` };
  const showIr = data.limits.irSlots > 0 || ir.length > 0;
  const showTaxi = data.limits.taxiSlots > 0 || taxi.length > 0;
  const deadTotal = deadCap.reduce((a, d) => a + d.current, 0);
  const showDead = deadCap.length > 0;
  const irNote = `${data.irEligibleLabel ? `Players listed ${data.irEligibleLabel} can go here.` : "Any player can go here."} It frees a bench spot. ${data.limits.irSlots} spot${data.limits.irSlots === 1 ? "" : "s"}.`;
  const yrs = data.taxiMaxYearsExp;
  const who = yrs <= 0 ? "rookies" : yrs === 1 ? "first- or second-year players" : `players with ${yrs} or fewer years in the league`;
  const capWords = !data.showSalary ? "" : data.taxiCapShare >= 100 ? " They count against the cap" : data.taxiCapShare > 0 ? ` ${data.taxiCapShare}% of their salary counts against the cap` : " They don't count against the cap";
  const taxiNote = `Holds up to ${data.limits.taxiSlots} ${who}.${capWords}${capWords ? (data.taxiCanStart ? " and they can start." : " and they can't start.") : data.taxiCanStart ? " They can start." : " They can't start."}`;

  const contractsChips = chrome === "page" && view === "contracts" && capChips;
  const ending = rows.filter((r) => r.rosterStatus !== "GONE" && r.contractEnd != null && r.contractEnd <= data.season).length;

  const sel = sheet?.kind === "move" ? sheet.playerId : null;

  return (
    <div ref={fitLines}>
      {chrome === "page" && (
        <WeekRow
          week={week}
          onWeek={() => setSheet({ kind: "week" })}
          viewLabel={VIEW_LABEL[view]}
          onView={() => setSheet({ kind: "view" })}
          optimize={
            manage
              ? {
                  onClick: () => setSheet({ kind: "optimize" }),
                  dimmed: final || !editable,
                  reason: final ? `Week ${week} is final` : (data.readOnlyReason ?? undefined),
                }
              : null
          }
        />
      )}

      {chrome === "page" && (contractsChips || alerts.length > 0 || (manage && healthyIr.length > 0 && data.irPolicy !== "NONE") || (manage && !editable && data.readOnlyReason)) && (
        <div className="mt-3 space-y-3">
          {contractsChips && (
            <KeyChips
              // content-sized chips (prototype): "NEXT SEASON: $82" needs more room than "ENDING: 6"
              fit="content"
              items={[
                { label: "Room Now", value: fmtMoney(capChips.roomNow), tone: capChips.roomNow < 0 ? "loss" : undefined },
                ...(capChips.nextSeason != null ? [{ label: "Next Season", shortLabel: "Next Yr", value: fmtMoney(capChips.nextSeason), tone: capChips.nextSeason < 0 ? ("loss" as const) : undefined }] : []),
                { label: "Ending", value: ending },
              ]}
            />
          )}
          {!contractsChips && alerts.length > 0 && <LineupAlertCard alerts={alerts} onAction={onAlert} findHref={findHref} busy={false} />}
          {manage && healthyIr.length > 0 && data.irPolicy !== "NONE" && (
            <div className="card flex items-start gap-3 px-4 py-3" role="status">
              <Icon name="warn" size={18} className="mt-px shrink-0 text-warn" />
              <span className="min-w-0 text-footnote text-ink [text-wrap:pretty]">
                <b className="font-bold">{healthyIr.map((r) => r.short).join(", ")}</b> {healthyIr.length === 1 ? "is" : "are"} no longer IR-eligible.{" "}
                {data.irPolicy === "BLOCK_MOVES"
                  ? `Activate or drop ${healthyIr.length === 1 ? "him" : "them"} (tap the IR pill); other IR and taxi moves wait until then.`
                  : `Activate ${healthyIr.length === 1 ? "him" : "them"} (tap the IR pill) when you have room on the active roster.`}
              </span>
            </div>
          )}
          {manage && !editable && data.readOnlyReason && (
            <p className="flex items-center gap-1.5 text-footnote text-muted">
              <Icon name="lock" size={12} /> {data.readOnlyReason}
            </p>
          )}
        </div>
      )}

      <div className={cn(chrome === "page" && "mt-4")}>
        <SectionBar
          title="Starters"
          value={barValue(starterTotals)}
          info={
            chrome === "page" ? (
              <>
                {editable && <p>Tap a player&apos;s slot pill to move him. {mode === "auto" ? "Changes save as you make them, with an Undo." : "Changes save when you tap Save."}</p>}
                <p>{lockFootnote(lockSettings, "view", { firstLock })} A lock on the slot pill means the spot can&apos;t change this week.</p>
                <p>
                  On phones PROJ stays on the right; the left column shows OPRK until a player&apos;s game starts and his points after. OPRK is the opponent&apos;s rank against
                  the position (1st = toughest); the opponent is green for an easy matchup and red for a hard one.
                </p>
                {editable && <p>Optimize picks the best lineup by projection; it keeps locked players and skips anyone Out, on IR or on a bye.</p>}
              </>
            ) : undefined
          }
          infoTitle="Your Lineup"
        />
        {captionRow}
        <div role="list" aria-label="Starters">
          {slots.map((s) => {
            const id = slotId(s.key, s.index);
            const pid = shown[id];
            const r = pid ? byId.get(pid) : undefined;
            return r ? <div role="listitem" key={id}>{renderRow(r, s.key, "starter")}</div> : <div role="listitem" key={id}>{emptyRow(s)}</div>;
          })}
        </div>
      </div>

      <div className="mt-4">
        <SectionBar
          title="Bench"
          value={
            <span className="flex items-center gap-3">
              {bench.length > 0 && <span className="hidden sm:inline">{barValue(benchTotals)}</span>}
              <BarCount shown={bench.length} total={data.benchSize} />
            </span>
          }
        />
        {bench.length > 0 && captionRow}
        <div role="list" aria-label="Bench">
          {bench.length ? (
            bench.map((r) => (
              <div role="listitem" key={r.playerId}>
                {renderRow(r, "BN", "bench")}
              </div>
            ))
          ) : (
            <EmptyRow icon={<Icon name="jersey" size={20} />} title="No One on the Bench" sub="Players you move to the bench show up here." />
          )}
        </div>
      </div>

      {(showIr || showTaxi || showDead) && (
        <div className="mt-4">
          <SectionBar title={showIr || showTaxi ? "Reserves" : "Dead Money"} sticky={false} />
          {showIr && (
            <>
              <DisclosureRow title="Injured Reserve" value={ir.length ? `${ir.length} of ${data.limits.irSlots}` : "Empty"} open={irOpen} onToggle={() => setIrOpen((o) => !o)} controls={ids.ir} kind="ir" />
              {irOpen && ir.length > 0 && captionRow}
              {irOpen && (
                <div id={ids.ir} role="list" aria-label="Injured reserve">
                  {ir.length ? (
                    ir.map((r) => (
                      <div role="listitem" key={r.playerId}>
                        {renderRow(r, "IR", "ir")}
                      </div>
                    ))
                  ) : (
                    <Note className="border-b border-line pb-3 pt-2">{irNote}</Note>
                  )}
                </div>
              )}
            </>
          )}
          {showTaxi && (
            <>
              <DisclosureRow title="Taxi Squad" value={taxi.length ? `${taxi.length} of ${data.limits.taxiSlots}` : "Empty"} open={taxiOpen} onToggle={() => setTaxiOpen((o) => !o)} controls={ids.taxi} kind="taxi" />
              {taxiOpen && taxi.length > 0 && captionRow}
              {taxiOpen && (
                <div id={ids.taxi} role="list" aria-label="Taxi squad">
                  {taxi.length ? (
                    taxi.map((r) => (
                      <div role="listitem" key={r.playerId}>
                        {renderRow(r, "TAXI", "taxi")}
                      </div>
                    ))
                  ) : (
                    <Note className="border-b border-line pb-3 pt-2">{taxiNote}</Note>
                  )}
                </div>
              )}
            </>
          )}
          {showDead && (
            <>
              <DisclosureRow title="Dead Money" value={`${fmtMoney(deadTotal)} in ${data.season}`} open={deadOpen} onToggle={() => setDeadOpen((o) => !o)} controls={ids.dead} kind="dead" valueTone={deadTotal > 0 ? "loss" : undefined} />
              {deadOpen && (
                <ul id={ids.dead} aria-label="Dead money" className="border-b border-line">
                  {deadCap.map((d) => {
                    const later = d.bySeason.filter((x) => x.amount && x.season > data.season);
                    return (
                      <li key={d.playerId} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-b-0">
                        <span className="min-w-0 flex-1">
                          <Link href={`/players/${d.playerId}`} prefetch={false} className="block truncate text-headline text-ink hover:underline">
                            {d.name}
                          </Link>
                          <span className="block truncate text-footnote text-muted">
                            {d.position} · {d.nflTeam ?? "FA"} · released
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="numeral block text-headline text-loss">{fmtMoney(d.current)}</span>
                          {later.length > 0 && <span className="numeral block text-footnote text-muted">+{later.map((x) => `${fmtMoney(x.amount)} in ${x.season}`).join(", ")}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {chrome === "page" && (
        <p className="mt-4 max-w-[70ch] text-footnote text-muted [text-wrap:pretty]">
          {foot}
          {view === "contracts" && capChips
            ? ` Room now is this season's cap room; next season counts the deals that run past ${data.season}; ending is the deals that end this season.`
            : ""}
        </p>
      )}

      {/* commissioner mode: staged moves, one Save = one audit row and at most one owner alert */}
      {mode === "batch" && editable && staged > 0 && (
        <StickyActionBar label="Unsaved lineup changes" innerClassName="flex-nowrap justify-between">
          <span className="min-w-0 text-callout text-ink">
            <b className="font-bold">
              {staged} change{staged === 1 ? "" : "s"}
            </b>
            <span className="block text-footnote text-muted">Saved changes are logged{data.commishEdit ? " and the owner is told" : ""}.</span>
          </span>
          <span className="flex shrink-0 gap-2">
            <Button variant="secondary" disabled={batch.saving} onClick={() => setBatch({ ...batchRef.current, staged: batchRef.current.saved })}>
              Reset
            </Button>
            <Button disabled={batch.saving} onClick={saveBatch}>
              {batch.saving ? "Saving…" : "Save"}
            </Button>
          </span>
        </StickyActionBar>
      )}

      <MoveSheet
        playerId={sel}
        onClose={() => setSheet(null)}
        data={data}
        rowsById={rowsById}
        assign={shown}
        players={players}
        view={view}
        onLineup={move}
        onReserve={onReserve}
        reserveBlock={reserveBlock}
      />
      <FillSheet slot={sheet?.kind === "fill" ? sheet.slot : null} onClose={() => setSheet(null)} data={data} rowsById={rowsById} assign={shown} players={players} view={view} onLineup={move} />
      {manage && (
        <OptimizeSheet
          open={sheet?.kind === "optimize"}
          onClose={() => setSheet(null)}
          data={data}
          shown={shown}
          rowsById={rowsById}
          final={final}
          nextLock={nextLock}
          win={win}
          onApply={(next, gain) => {
            const rule = emptyRuleCheck(shown, next, slots, players, { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } });
            if (!rule.ok) {
              toast(rule.reason);
              return;
            }
            setSheet(null);
            move(next, `Lineup optimized · ${gain >= 0 ? "+" : ""}${gain.toFixed(1)} projected`);
          }}
        />
      )}
      <WeekSheet open={sheet?.kind === "week"} onClose={() => setSheet(null)} data={data} rows={rows} assign={shown} weekNav={weekNav} now={now} />
      <ViewSheet open={sheet?.kind === "view"} onClose={() => setSheet(null)} view={view} views={views} onPick={(v: RosterView) => setView(v)} />
      {card && <PlayerCardModal playerId={card} onClose={() => setCard(null)} />}
    </div>
  );
}

/**
 * A flat disclosure row under the Reserves bar ("Injured Reserve · Empty ▾"), expanding in place: the kit Collapsible
 * row's look (I-130; text-callout title, muted text-callout meta), so it doesn't compete with the player names above.
 */
function DisclosureRow({ title, value, open, onToggle, controls, valueTone, kind }: { title: string; value: string; open: boolean; onToggle: () => void; controls: string; valueTone?: "loss"; kind: "ir" | "taxi" | "dead" }) {
  return (
    <button
      type="button"
      data-reserve={kind}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="flex min-h-12 w-full items-center gap-3 border-b border-line py-2 text-left text-callout text-ink transition-colors duration-press hover:text-accent active:bg-pressed-fill"
    >
      <span className="min-w-0 flex-1 truncate">{title}</span>
      <span className={cn("numeral shrink-0 text-callout", valueTone === "loss" ? "text-loss" : "text-muted")}>{value}</span>
      <Icon name="chevronDown" size={12} strokeWidth={2} className={cn("shrink-0 text-muted transition-transform duration-quick", open && "rotate-180")} />
    </button>
  );
}
