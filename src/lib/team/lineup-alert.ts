// The Roster page's one-problem-at-a-time alert card and the Roster tab's red dot (client-safe, pure).
// Both read `lineupAlert`; the dot is `lineupMustFix` (server loader: loadLineupStatus in @/lib/team/data, served by
// GET /api/team/lineup-status).
//
// Order (first match wins):
//   1. an empty starting spot              → "QB spot is empty"         · Fill (best bench player) / Find
//   2. an unlocked starter who can't play  → "Example Jr. is out"       · Swap (best bench player) / Move
//      (Out, IR, PUP, suspended… and Doubtful) or is on bye → "Sample is on bye"
//   3. a bench player who could go on IR   → "Smith can move to IR"     · Move   (a suggestion, never must-fix)
// Must-fix (the red dot) = 1 or 2 while the week can still be changed.
import {
  canStart,
  isDoubtfulStatus,
  isUnavailableStatus,
  slotAccepts,
  slotId,
  starterSet,
  type Assignment,
  type LineupPlayerInfo,
  type SlotDef,
} from "@/lib/team/lineup-model";
import { lastName, shortName } from "@/lib/team/format";

export type AlertKind = "empty" | "bye" | "out" | "ir";

export interface LineupAlert {
  kind: AlertKind;
  /** the starting slot id (empty / bye / out) */
  slot: string | null;
  slotLabel: string | null;
  /** the player the alert is about (bye / out / ir) */
  playerId: string | null;
  /** the suggested bench player (Fill / Swap) */
  replacementId: string | null;
  title: string;
  sub: string;
  /** what the button does: put the replacement in · open the Move sheet · find a free agent */
  action: "fill" | "swap" | "move" | "find";
  actionLabel: "Fill" | "Swap" | "Move" | "Find";
}

export interface AlertInput {
  assign: Assignment;
  slots: SlotDef[];
  players: Map<string, LineupPlayerInfo>;
  /** players who may go on IR right now (rosterMoveCheck "IR" ok: eligible, a free IR spot, not locked) */
  canIr: Set<string>;
  /** any game of the week still to start (an empty spot or a bye can still be fixed) */
  weekOpen: boolean;
  /** the lineup can be changed at all (the right week, a manager viewing) */
  editable: boolean;
}

const STATUS_PHRASE: Record<string, string> = {
  out: "is out",
  o: "is out",
  ir: "is on injured reserve",
  "injured reserve": "is on injured reserve",
  pup: "is on the PUP list",
  sus: "is suspended",
  suspended: "is suspended",
  d: "is doubtful",
  doubtful: "is doubtful",
};

/** Can't play this week: Out / IR / PUP / suspended… and Doubtful (prototype rule). */
export function cantPlay(status: string | null | undefined): boolean {
  return isUnavailableStatus(status) || isDoubtfulStatus(status);
}

function phrase(status: string | null | undefined): string {
  const s = (status ?? "").toLowerCase();
  return STATUS_PHRASE[s] ?? (s.startsWith("doubt") ? "is doubtful" : "can't play");
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** The best healthy, unlocked bench player for a slot (projecting above zero). */
function bestBench(slot: SlotDef, assign: Assignment, players: Map<string, LineupPlayerInfo>): LineupPlayerInfo | null {
  const starters = starterSet(assign);
  let best: LineupPlayerInfo | null = null;
  for (const p of players.values()) {
    if (starters.has(p.id) || !canStart(p) || p.locked || p.onBye || cantPlay(p.injuryStatus)) continue;
    if (!slotAccepts(slot, p.pos) || !(p.projected > 0.05)) continue;
    if (!best || p.projected > best.projected) best = p;
  }
  return best;
}

export function lineupAlert(input: AlertInput): LineupAlert | null {
  const { assign, slots, players, canIr, weekOpen, editable } = input;
  if (!editable) return null;
  // 1. empty spots (fixable while any game of the week is still to start)
  if (weekOpen) {
    for (const s of slots) {
      const id = slotId(s.key, s.index);
      if (assign[id]) continue;
      const b = bestBench(s, assign, players);
      return {
        kind: "empty",
        slot: id,
        slotLabel: s.label,
        playerId: null,
        replacementId: b?.id ?? null,
        title: `${s.label} spot is empty`,
        sub: b ? `Start ${shortName(b.name, b.pos)} · proj ${f1(b.projected)}` : "No one on your bench can play there",
        action: b ? "fill" : "find",
        actionLabel: b ? "Fill" : "Find",
      };
    }
  }
  // 2. unlocked starters who can't play or are on bye
  for (const s of slots) {
    const id = slotId(s.key, s.index);
    const pid = assign[id];
    const p = pid ? players.get(pid) : undefined;
    if (!p || p.locked) continue;
    const out = cantPlay(p.injuryStatus);
    if (!out && !(p.onBye && weekOpen)) continue;
    const b = bestBench(s, assign, players);
    // an Out / bye starter scores nothing, so the gain is the replacement's projection (a doubtful one may still play)
    const base = out && isDoubtfulStatus(p.injuryStatus) ? p.projected : 0;
    const gain = b ? `+${f1(Math.max(0, b.projected - base))}` : "";
    return {
      kind: out ? "out" : "bye",
      slot: id,
      slotLabel: s.label,
      playerId: p.id,
      replacementId: b?.id ?? null,
      title: out ? `${lastName(p.name, p.pos)} ${phrase(p.injuryStatus)}` : `${lastName(p.name, p.pos)} is on bye`,
      sub: b ? `Start ${shortName(b.name, b.pos)} instead · ${gain}` : "No one on your bench can fill in",
      action: b ? "swap" : "move",
      actionLabel: b ? "Swap" : "Move",
    };
  }
  // 3. a bench player who could go on IR (IR status first, then Out, then any other can't-play status)
  const starters = starterSet(assign);
  const rank = (st: string | null) => {
    const s = (st ?? "").toLowerCase();
    return s === "ir" || s === "injured reserve" ? 0 : s === "out" || s === "o" ? 1 : 2;
  };
  const irp = [...players.values()]
    .filter((p) => !starters.has(p.id) && p.rosterStatus === "ACTIVE" && !p.locked && canIr.has(p.id) && isUnavailableStatus(p.injuryStatus))
    .sort((a, b) => rank(a.injuryStatus) - rank(b.injuryStatus) || a.name.localeCompare(b.name))[0];
  if (irp)
    return {
      kind: "ir",
      slot: null,
      slotLabel: null,
      playerId: irp.id,
      replacementId: null,
      title: `${lastName(irp.name, irp.pos)} can move to IR`,
      sub: "Frees a bench spot",
      action: "move",
      actionLabel: "Move",
    };
  return null;
}

/** The Roster tab's red dot: an empty spot, a starter who can't play or one on bye — never the IR suggestion. */
export function lineupMustFix(input: AlertInput): { mustFix: boolean; reason: string | null } {
  const a = lineupAlert(input);
  if (!a || a.kind === "ir") return { mustFix: false, reason: null };
  return { mustFix: true, reason: a.title };
}
