"use client";
// The Optimize sheet: the best lineup by projection (optimalLineup on the server: keeps locked players, skips Out /
// IR / bye, aligned to move as few players as possible) as a list of swaps with their gains, the next lock, and one
// "Apply N Changes · +13.4" button (the one place the gain is stated). With an opponent the subtitle reads the win
// chance before and after, and each new starter shows the win chance with that swap alone. Variants: "Lineup Is
// Optimal" and "Week N Is Final" (or the read-only reason). Insights' Optimize Lineup list uses the same row (SwapRow)
// and the same words (swapWords, applyChangesLabel in @/lib/team/format), I-059.
import Link from "next/link";
import { Button, Note } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { HeadshotBadge } from "@/components/ui/fantasy";
import { applyChangesLabel, swapWords, winChance, type WinContext } from "@/lib/team/format";
import { cantPlay } from "@/lib/team/lineup-alert";
import { changedSlotCount, slotId, starterSet, sumStarters, type Assignment } from "@/lib/team/lineup-model";
import type { LineupEditorData, RosterRow } from "@/lib/team/types";
import type { LockGroup } from "@/lib/team/week-sheet";
import { slotName } from "@/lib/ui/words";
import { cn, fmtPct } from "@/lib/utils";

const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export interface OptimizeChange {
  slot: string;
  /** the slot's key (FLEX, RB…) */
  slotKey: string;
  /** the slot in words (slotWord): "Flex", "RB" */
  slotLabel: string;
  inId: string;
  outId: string | null;
  /** the incoming player was already starting elsewhere (a slot shuffle) */
  shuffle: boolean;
  gain: number;
  /** who really leaves the lineup for this new starter (null: an empty spot, or a shuffle) */
  leftId: string | null;
}

/**
 * The swaps between the lineup on screen and the optimal one, biggest gain first. A new starter's gain is measured
 * against the player who actually leaves the lineup: when the man he replaces only moves to another spot (a shuffle),
 * follow that chain to the spot whose player goes to the bench (or an empty spot). The gains then add up to the
 * sheet's total.
 */
export function optimizeChanges(shown: Assignment, optimal: Assignment, data: LineupEditorData, proj: (pid: string) => number): OptimizeChange[] {
  const starters = starterSet(shown);
  const after = starterSet(optimal);
  const slotIn = new Map<string, string>();
  for (const [k, pid] of Object.entries(optimal)) if (pid) slotIn.set(pid, k);
  /** who really leaves when someone new takes `slot`: follow moved players until one is benched (or a spot was empty) */
  const leaver = (slot: string): string | null => {
    const seen = new Set<string>();
    let cur: string | null = slot;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const was: string | null = shown[cur] ?? null;
      if (!was || !after.has(was)) return was;
      cur = slotIn.get(was) ?? null;
    }
    return null;
  };
  const out: OptimizeChange[] = [];
  for (const s of data.slots) {
    const id = slotId(s.key, s.index);
    const inId = optimal[id] ?? null;
    const outId = shown[id] ?? null;
    if (!inId || inId === outId) continue;
    const shuffle = starters.has(inId);
    const left = shuffle ? null : leaver(id);
    out.push({ slot: id, slotKey: s.key, slotLabel: slotName(s), inId, outId, shuffle, gain: shuffle ? 0 : proj(inId) - (left ? proj(left) : 0), leftId: left });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/** One Optimize swap, serializable (Insights builds these on the server). */
export interface SwapRowData {
  /** a stable key (the slot, or the incoming player) */
  id: string;
  player: { id: string; name: string; position: string; nflTeam: string | null; espnId?: string | null };
  /** "Start D. Smith" or "Move D. Smith to Flex" (swapWords) */
  title: string;
  /** "Over T. Kelce (out) at Flex" or "In the empty Flex spot" (swapWords) */
  sub: string;
  /** the projected gain; null for a shuffle (it only moves a starter) */
  gain: number | null;
  /** the win chance with this swap alone; null without an opponent */
  win: number | null;
}

/**
 * The Optimize row (I-059), shared by the Roster's Optimize sheet and Insights: the incoming player's cutout, the swap
 * in words, the projected gain over the win chance, then an optional action (Insights' per-row Apply). `href` makes
 * the title a link to the player.
 */
export function SwapRow({ row, action, href, className }: { row: SwapRowData; action?: React.ReactNode; href?: string; className?: string }) {
  const g = row.gain;
  return (
    <li className={cn("flex min-h-16 items-center gap-3 py-2", className)}>
      <HeadshotBadge variant="cutout" player={{ id: row.player.id, fullName: row.player.name, position: row.player.position, espnId: row.player.espnId ?? null }} nflTeam={row.player.nflTeam} size={48} />
      <span className="min-w-0 flex-1">
        {href ? (
          <Link href={href} title={row.player.name} className="block truncate text-headline text-ink hover:underline">
            {row.title}
          </Link>
        ) : (
          <span className="block truncate text-headline text-ink">{row.title}</span>
        )}
        {/* two lines before it clips, so the slot at the end ("… at Superflex") stays in view (FF-03) */}
        <span className="line-clamp-2 text-footnote text-muted">{row.sub}</span>
      </span>
      {(g !== null || row.win !== null) && (
        <span className="shrink-0 text-right">
          {g !== null && (
            <span className={cn("numeral block text-headline", g > 0.05 ? "text-win" : g < -0.05 ? "text-loss" : "text-muted")}>
              {g > 0.05 ? "+" : g < -0.05 ? "−" : ""}
              {f1(Math.abs(g))}
            </span>
          )}
          {row.win !== null && <span className="numeral block text-footnote text-muted">{fmtPct(row.win)} win</span>}
        </span>
      )}
      {action}
    </li>
  );
}

export function OptimizeSheet({
  open,
  onClose,
  data,
  shown,
  rowsById,
  final,
  nextLock,
  onApply,
  win,
}: {
  open: boolean;
  onClose: () => void;
  data: LineupEditorData;
  shown: Assignment;
  rowsById: Map<string, RosterRow>;
  /** every game of the week is over / the week is in the past */
  final: boolean;
  nextLock: LockGroup | null;
  onApply: (next: Assignment, gain: number) => void;
  /** the opponent's projection and every player's spread, for the win chances (null: no opponent) */
  win?: WinContext | null;
}) {
  if (!open) return null;
  const proj = (pid: string) => rowsById.get(pid)?.liveProjected ?? 0;
  const optimal = data.optimal;
  const done = (
    <Button variant="secondary" size="lg" className="w-full" onClick={onClose}>
      Done
    </Button>
  );
  if (final || !data.editable || !optimal) {
    return (
      <Modal open onClose={onClose} title={final ? `Week ${data.week} Is Final` : "Optimize Lineup"} subtitle={final ? "Every game of the week has been played" : undefined} footer={done}>
        <p className="text-body text-ink [text-wrap:pretty]">{final ? "There's nothing left to optimize this week. Lineups open again for the next week." : (data.readOnlyReason ?? "This lineup can't be changed right now.")}</p>
      </Modal>
    );
  }
  const changes = optimizeChanges(shown, optimal, data, proj);
  const gain = Math.round((sumStarters(optimal, proj) - sumStarters(shown, proj)) * 10) / 10;
  const n = changedSlotCount(optimal, shown);
  // the win chances (the scoreboard's formula): my total = starters + adjustments − the empty-spot penalty; my spread =
  // the starters' spreads
  const empties = (a: Assignment) => data.slots.filter((s) => !a[slotId(s.key, s.index)]).length;
  const total = (a: Assignment) => sumStarters(a, proj) + data.adjustments - empties(a) * data.emptyPenalty;
  const spread = (pid: string | null) => (pid && win ? (win.variance[pid] ?? 0) : 0);
  const varOf = (a: Assignment) => Object.values(a).reduce((t, pid) => t + spread(pid ?? null), 0);
  const winNow = win ? winChance({ liveProjected: total(shown), variance: varOf(shown) }, win.opp) : null;
  const winBest = win ? winChance({ liveProjected: total(optimal), variance: varOf(optimal) }, win.opp) : null;
  /** the win chance with one new starter alone: his gain (plus the penalty an empty spot no longer costs), his spread for the leaver's */
  const winWith = (c: OptimizeChange) =>
    win && !c.shuffle ? winChance({ liveProjected: total(shown) + c.gain + (c.leftId ? 0 : data.emptyPenalty), variance: varOf(shown) - spread(c.leftId) + spread(c.inId) }, win.opp) : null;
  const winLine = winNow !== null && winBest !== null ? `Win chance ${fmtPct(winNow)} → ${fmtPct(winBest)}` : null;
  if (!n || !changes.length) {
    return (
      <Modal open onClose={onClose} title="Lineup Is Optimal" subtitle={winNow !== null ? `Week ${data.week} · Win chance ${fmtPct(winNow)}` : `Week ${data.week}`} footer={done}>
        <p className="text-body text-ink [text-wrap:pretty]">Every open spot already has your highest-projected healthy player.</p>
        {nextLock && <Note>Next lock {nextLock.label} · {nextLock.who}</Note>}
      </Modal>
    );
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Optimize Lineup"
      subtitle={winLine ?? `Week ${data.week}`}
      footer={
        <Button size="lg" className="w-full" onClick={() => onApply(optimal, gain)}>
          {applyChangesLabel(n, gain)}
        </Button>
      }
    >
      <ul className="card divide-y divide-line px-4">
        {changes.map((c) => {
          const inR = rowsById.get(c.inId);
          const outR = c.outId ? rowsById.get(c.outId) : undefined;
          if (!inR) return null;
          const note = outR ? (cantPlay(outR.injuryStatus) ? (outR.injuryStatus ?? "").toLowerCase() : outR.onBye ? "bye" : null) : null;
          const words = swapWords({ name: inR.short, pos: inR.pos, slotKey: c.slotKey, shuffle: c.shuffle, out: outR ? { name: outR.short, note } : null });
          return (
            <SwapRow
              key={c.slot}
              row={{
                id: c.slot,
                player: { id: inR.playerId, name: inR.name, position: inR.position, nflTeam: inR.nflTeam, espnId: inR.espnId },
                title: words.title,
                sub: words.sub,
                // every new starter's projected gain (a shuffle only moves a starter: no value)
                gain: c.shuffle ? null : c.gain,
                win: winWith(c),
              }}
            />
          );
        })}
      </ul>
      {nextLock && <Note>Next lock {nextLock.label} · {nextLock.who}</Note>}
    </Modal>
  );
}
