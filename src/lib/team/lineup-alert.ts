// The lineup's one ordered problem list (I-039, client-safe, pure): the Roster page's alert card shows its top item with
// "+N More", the League hub points to /team with the same top item, and the Roster tab's red dot is its must-fix part
// (`lineupMustFix`; server loader loadLineupStatus in @/lib/team/data, served by GET /api/team/lineup-status).
//
// Order:
//   must-fix  1. every empty starting spot      → "Flex spot is empty"       · Fill (best bench player) / Find
//             2. every unlocked starter who can't play (Out, IR, PUP, suspended… and Doubtful) or is on bye
//                                                → "Example Jr. is out"       · Swap (best bench player) / Move
//   watch     3. every unlocked starter listed Questionable → "Sample is questionable" · Move (check before kickoff)
//   suggest   4. every bench player who could go on IR      → "Smith can move to IR"   · Move (never must-fix)
// Empty spots and byes count only while a game of the week is still to start; nothing shows on a read-only week.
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
import { slotName } from "@/lib/ui/words";

export type AlertKind = "empty" | "bye" | "out" | "watch" | "ir";
/** must: the red dot's problems · watch: worth a look before kickoff · suggest: an optional roster move */
export type AlertLevel = "must" | "watch" | "suggest";

export interface LineupAlert {
  kind: AlertKind;
  level: AlertLevel;
  /** the starting slot id (empty / bye / out / watch) */
  slot: string | null;
  /** the slot in words ("Flex", "QB"; slotName) */
  slotLabel: string | null;
  /** the player the alert is about (bye / out / watch / ir) */
  playerId: string | null;
  /** the suggested bench player (Fill / Swap) */
  replacementId: string | null;
  title: string;
  sub: string;
  /** what the button does: put the replacement in · open the Move sheet · find a free agent */
  action: "fill" | "swap" | "move" | "find";
  actionLabel: "Fill" | "Swap" | "Move" | "Find";
  /** how many more items the list holds after this one (the top item's "+N More"; 0 on the others) */
  more: number;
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
function bestBench(slot: SlotDef, assign: Assignment, players: Map<string, LineupPlayerInfo>, exclude?: ReadonlySet<string>): LineupPlayerInfo | null {
  const starters = starterSet(assign);
  let best: LineupPlayerInfo | null = null;
  for (const p of players.values()) {
    if (starters.has(p.id) || exclude?.has(p.id) || !canStart(p) || p.locked || p.onBye || cantPlay(p.injuryStatus)) continue;
    if (!slotAccepts(slot, p.pos) || !(p.projected > 0.05)) continue;
    if (!best || p.projected > best.projected) best = p;
  }
  return best;
}

/** Questionable (not Doubtful or Out): might play — worth a look before kickoff. */
function isQuestionable(status: string | null | undefined): boolean {
  const s = (status ?? "").trim().toLowerCase();
  return s === "q" || s.startsWith("quest");
}

type Item = Omit<LineupAlert, "more">;

/** Every problem in the lineup, in order: must-fix, then watch, then suggestions (see the top of the file). */
export function lineupAlerts(input: AlertInput): LineupAlert[] {
  const { assign, slots, players, canIr, weekOpen, editable } = input;
  if (!editable) return [];
  const items: Item[] = [];
  // a bench player is suggested for one problem only (C4): a later problem gets the next-best player, or none
  const used = new Set<string>();
  // 1. empty spots (fixable while any game of the week is still to start)
  if (weekOpen) {
    for (const s of slots) {
      const id = slotId(s.key, s.index);
      if (assign[id]) continue;
      const b = bestBench(s, assign, players, used);
      if (b) used.add(b.id);
      const word = slotName(s);
      items.push({
        kind: "empty",
        level: "must",
        slot: id,
        slotLabel: word,
        playerId: null,
        replacementId: b?.id ?? null,
        title: `${word} spot is empty`,
        sub: b ? `Start ${shortName(b.name, b.pos)} · proj ${f1(b.projected)}` : "No one on your bench can play there",
        action: b ? "fill" : "find",
        actionLabel: b ? "Fill" : "Find",
      });
    }
  }
  // 2. unlocked starters who can't play or are on bye
  const watch: Item[] = [];
  for (const s of slots) {
    const id = slotId(s.key, s.index);
    const pid = assign[id];
    const p = pid ? players.get(pid) : undefined;
    if (!p || p.locked) continue;
    const out = cantPlay(p.injuryStatus);
    if (!out && !(p.onBye && weekOpen)) {
      // 3. a questionable starter: a look before kickoff (Move offers the bench options)
      if (isQuestionable(p.injuryStatus))
        watch.push({
          kind: "watch",
          level: "watch",
          slot: id,
          slotLabel: slotName(s),
          playerId: p.id,
          replacementId: null,
          title: `${lastName(p.name, p.pos)} is questionable`,
          sub: "Check his status before kickoff",
          action: "move",
          actionLabel: "Move",
        });
      continue;
    }
    const b = bestBench(s, assign, players, used);
    if (b) used.add(b.id);
    // an Out / bye starter scores nothing, so the gain is the replacement's projection (a doubtful one may still play)
    const base = out && isDoubtfulStatus(p.injuryStatus) ? p.projected : 0;
    const gain = b ? `+${f1(Math.max(0, b.projected - base))}` : "";
    items.push({
      kind: out ? "out" : "bye",
      level: "must",
      slot: id,
      slotLabel: slotName(s),
      playerId: p.id,
      replacementId: b?.id ?? null,
      title: out ? `${lastName(p.name, p.pos)} ${phrase(p.injuryStatus)}` : `${lastName(p.name, p.pos)} is on bye`,
      sub: b ? `Start ${shortName(b.name, b.pos)} instead · ${gain}` : "No one on your bench can fill in",
      action: b ? "swap" : "move",
      actionLabel: b ? "Swap" : "Move",
    });
  }
  items.push(...watch);
  // 4. bench players who could go on IR (IR status first, then Out, then any other can't-play status)
  const starters = starterSet(assign);
  const rank = (st: string | null) => {
    const s = (st ?? "").toLowerCase();
    return s === "ir" || s === "injured reserve" ? 0 : s === "out" || s === "o" ? 1 : 2;
  };
  const irs = [...players.values()]
    .filter((p) => !starters.has(p.id) && p.rosterStatus === "ACTIVE" && !p.locked && canIr.has(p.id) && isUnavailableStatus(p.injuryStatus))
    .sort((a, b) => rank(a.injuryStatus) - rank(b.injuryStatus) || a.name.localeCompare(b.name));
  for (const irp of irs)
    items.push({
      kind: "ir",
      level: "suggest",
      slot: null,
      slotLabel: null,
      playerId: irp.id,
      replacementId: null,
      title: `${lastName(irp.name, irp.pos)} can move to IR`,
      sub: "Frees a bench spot",
      action: "move",
      actionLabel: "Move",
    });
  return items.map((a, i) => ({ ...a, more: i === 0 ? items.length - 1 : 0 }));
}

/** The list's top item, with `more` counting the rest (null: nothing to fix, watch or suggest). */
export function lineupAlert(input: AlertInput): LineupAlert | null {
  return lineupAlerts(input)[0] ?? null;
}

/** The Roster tab's red dot: the list's must-fix part (an empty spot, a starter who can't play or one on bye). */
export function lineupMustFix(input: AlertInput): { mustFix: boolean; reason: string | null } {
  const a = lineupAlerts(input).find((x) => x.level === "must");
  return a ? { mustFix: true, reason: a.title } : { mustFix: false, reason: null };
}

/**
 * The alert input from the Roster page's rows (the lineup editor's data): the Roster card and the server's hub pointer
 * (loadLineupAlerts in @/lib/team/data) build it the same way. `lockedAt(row)`: the client's lock clock (a kickoff
 * passing mid-session); the server's row.locked covers the rest.
 */
export function alertInputFromRows(
  rows: { playerId: string; name: string; pos: string; rosterStatus: string; locked: boolean; onBye: boolean; injuryStatus: string | null; liveProjected: number; actions?: { ir: { ok: boolean } } | null }[],
  opts: { assign: Assignment; slots: SlotDef[]; taxiCanStart: boolean; weekOpen: boolean; editable: boolean; lockedNow?: (playerId: string) => boolean },
): AlertInput {
  const players = new Map<string, LineupPlayerInfo>();
  for (const r of rows) {
    if (r.rosterStatus === "GONE") continue;
    const startable = r.rosterStatus === "ACTIVE" || (r.rosterStatus === "TAXI" && opts.taxiCanStart);
    players.set(r.playerId, {
      id: r.playerId,
      name: r.name,
      pos: r.pos,
      rosterStatus: r.rosterStatus as LineupPlayerInfo["rosterStatus"],
      startable,
      locked: r.locked || !!opts.lockedNow?.(r.playerId),
      onBye: r.onBye,
      injuryStatus: r.injuryStatus,
      projected: r.liveProjected,
    });
  }
  const canIr = new Set(rows.filter((r) => r.actions?.ir.ok).map((r) => r.playerId));
  return { assign: opts.assign, slots: opts.slots, players, canIr, weekOpen: opts.weekOpen, editable: opts.editable };
}
