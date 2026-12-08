// How the lineup editor saves (client-safe, pure). Owner decision D-save:
//   - your own team: every move saves at once ("auto"), with a toast Undo that re-saves the lineup before the move;
//   - commissioner mode (/team?team=<another team>): moves are staged and one Save writes them ("batch"), so a session
//     of edits is one AuditLog row and at most one owner alert.
//
// The autosave state machine below is race-safe:
//   - saves run one at a time; moves made while one is in flight coalesce into ONE queued save of the latest lineup;
//   - `confirmed` is the last lineup the server accepted, `shown` what the page shows (optimistic);
//   - a failed save (a lock passed, a rule refused it, the network) puts `shown` back to `confirmed`, drops the queued
//     save and the Undo, and the caller shows the server's reason;
//   - only the latest move can be undone: an Undo token from an older toast is ignored ("stale");
//   - the server's lineup (after router.refresh) is adopted only while nothing is in flight or queued.
import { changedSlotCount, type Assignment } from "@/lib/team/lineup-model";

export type SaveMode = "auto" | "batch";

/** Own team → autosave with Undo; another team (commissioner) → staged batch Save. */
export function saveMode({ own }: { own: boolean }): SaveMode {
  return own ? "auto" : "batch";
}

export interface UndoEntry {
  token: number;
  /** the lineup before the move (what Undo restores) */
  before: Assignment;
  /** the lineup the move produced (Undo only applies while it's still what's shown) */
  after: Assignment;
}

export interface AutoSaveState {
  confirmed: Assignment;
  shown: Assignment;
  inFlight: { token: number; lineup: Assignment } | null;
  queued: Assignment | null;
  undo: UndoEntry | null;
  seq: number;
}

export interface SaveRequest {
  token: number;
  lineup: Assignment;
}

export function autoSaveInit(saved: Assignment): AutoSaveState {
  return { confirmed: saved, shown: saved, inFlight: null, queued: null, undo: null, seq: 0 };
}

const same = (a: Assignment, b: Assignment) => changedSlotCount(a, b) === 0;

/** Send `lineup` now, or queue it behind the save in flight (replacing any queued one). */
function request(s: AutoSaveState, lineup: Assignment): { state: AutoSaveState; save: SaveRequest | null } {
  if (s.inFlight) return { state: { ...s, queued: lineup }, save: null };
  if (same(lineup, s.confirmed)) return { state: { ...s, queued: null }, save: null };
  const token = s.seq + 1;
  return { state: { ...s, seq: token, inFlight: { token, lineup }, queued: null }, save: { token, lineup } };
}

/** A move: show `next` at once and save it. Returns the Undo token for this move's toast (null: nothing changed). */
export function autoMove(s: AutoSaveState, next: Assignment): { state: AutoSaveState; save: SaveRequest | null; undoToken: number | null } {
  if (same(next, s.shown)) return { state: s, save: null, undoToken: null };
  const token = s.seq + 1;
  const undo: UndoEntry = { token, before: s.shown, after: next };
  const r = request({ ...s, seq: token, shown: next, undo }, next);
  return { ...r, undoToken: token };
}

/** Undo the move with this token. Ignored ("stale") when a later move happened or the lineup was restored since. */
export function autoUndo(s: AutoSaveState, token: number): { state: AutoSaveState; save: SaveRequest | null; result: "undone" | "stale" } {
  const u = s.undo;
  if (!u || u.token !== token || !same(u.after, s.shown)) return { state: s, save: null, result: "stale" };
  const r = request({ ...s, shown: u.before, undo: null }, u.before);
  return { ...r, result: "undone" };
}

/**
 * A save finished. ok: `confirmed` moves to what was saved and the queued lineup (if any) is sent next. Failure:
 * everything goes back to `confirmed` (the queued save and the Undo are dropped) — `restored` tells the caller to show
 * the error and refresh the page's data.
 */
export function autoSaveDone(s: AutoSaveState, token: number, ok: boolean): { state: AutoSaveState; save: SaveRequest | null; restored: boolean } {
  if (!s.inFlight || s.inFlight.token !== token) return { state: s, save: null, restored: false };
  if (!ok) return { state: { ...s, inFlight: null, queued: null, shown: s.confirmed, undo: null }, save: null, restored: true };
  const base: AutoSaveState = { ...s, confirmed: s.inFlight.lineup, inFlight: null };
  if (s.queued) {
    const r = request({ ...base, queued: null }, s.queued);
    return { ...r, restored: false };
  }
  return { state: base, save: null, restored: false };
}

/** Saving or about to: roster moves wait, and the server's lineup isn't adopted. */
export function autoBusy(s: AutoSaveState): boolean {
  return !!s.inFlight || !!s.queued;
}

/**
 * The page re-rendered with the server's lineup (router.refresh, a live refresh, another device). Adopted only while
 * idle; when it differs from what we had confirmed (someone else changed it) the Undo is dropped.
 */
export function autoAdoptServer(s: AutoSaveState, saved: Assignment): AutoSaveState {
  if (autoBusy(s)) return s;
  if (same(saved, s.confirmed) && same(saved, s.shown)) return s;
  const keepUndo = same(saved, s.confirmed) && s.undo && same(s.undo.after, saved) ? s.undo : null;
  return { ...s, confirmed: saved, shown: saved, undo: keepUndo };
}

// ───────────────────────────── Batch (commissioner) ─────────────────────────────

export interface BatchState {
  saved: Assignment;
  staged: Assignment;
  saving: boolean;
}

export function batchInit(saved: Assignment): BatchState {
  return { saved, staged: saved, saving: false };
}

/** Number of starting slots the staged lineup changes (0 = nothing to save: the Save bar hides). */
export function batchChanges(s: BatchState): number {
  return changedSlotCount(s.saved, s.staged);
}

/** The server's lineup arrived: keep staged edits, but take it as the new base when nothing is staged. */
export function batchAdoptServer(s: BatchState, saved: Assignment): BatchState {
  if (s.saving) return s;
  if (batchChanges(s) === 0) return { saved, staged: saved, saving: false };
  return { ...s, saved };
}

/**
 * A batch save landed: `sent` (what the Save sent) is now the saved lineup. Moves staged while the save was in flight
 * stay staged — the Save bar then counts only them.
 */
export function batchSaveDone(s: BatchState, sent: Assignment): BatchState {
  return { saved: sent, staged: s.staged, saving: false };
}
