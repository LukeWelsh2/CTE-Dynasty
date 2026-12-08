"use client";
// The Optimize sheet: the best lineup by projection (optimalLineup on the server: keeps locked players, skips Out /
// IR / bye, aligned to move as few players as possible) as a list of swaps with their gains, the next lock, and one
// "Apply N Changes" button. Variants: "Lineup Is Optimal" and "Week N Is Final" (or the read-only reason).
import { Button, Note } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { HeadshotBadge } from "@/components/ui/fantasy";
import { cantPlay } from "@/lib/team/lineup-alert";
import { changedSlotCount, slotId, starterSet, sumStarters, type Assignment } from "@/lib/team/lineup-model";
import type { LineupEditorData, RosterRow } from "@/lib/team/types";
import type { LockGroup } from "@/lib/team/week-sheet";
import { cn } from "@/lib/utils";

const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export interface OptimizeChange {
  slot: string;
  slotLabel: string;
  inId: string;
  outId: string | null;
  /** the incoming player was already starting elsewhere (a slot shuffle) */
  shuffle: boolean;
  gain: number;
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
    out.push({ slot: id, slotLabel: s.label, inId, outId, shuffle, gain: shuffle ? 0 : proj(inId) - (left ? proj(left) : 0) });
  }
  return out.sort((a, b) => b.gain - a.gain);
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
  if (!n || !changes.length) {
    return (
      <Modal open onClose={onClose} title="Lineup Is Optimal" subtitle={`Week ${data.week}`} footer={done}>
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
      subtitle={`${gain >= 0 ? "+" : ""}${f1(gain)} projected points`}
      footer={
        <Button size="lg" className="w-full" onClick={() => onApply(optimal, gain)}>
          Apply {n} Change{n === 1 ? "" : "s"}
        </Button>
      }
    >
      <ul className="card divide-y divide-line px-4">
        {changes.map((c) => {
          const inR = rowsById.get(c.inId);
          const outR = c.outId ? rowsById.get(c.outId) : undefined;
          if (!inR) return null;
          return (
            <li key={c.slot} className="flex min-h-16 items-center gap-3 py-2">
              <HeadshotBadge variant="cutout" player={{ id: inR.playerId, fullName: inR.name, position: inR.position, espnId: inR.espnId }} nflTeam={inR.nflTeam} size={48} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-headline text-ink">{c.shuffle ? `Move ${inR.short} to ${c.slotLabel}` : `Start ${inR.short}`}</span>
                <span className="block truncate text-footnote text-muted">
                  {outR ? `Over ${outR.short}${cantPlay(outR.injuryStatus) ? ` (${outR.injuryStatus?.toLowerCase()})` : outR.onBye ? " (bye)" : ""}` : `In the empty ${c.slotLabel} spot`}
                </span>
              </span>
              {/* every new starter's projected gain (a shuffle only moves a starter: no value) */}
              {!c.shuffle && (
                <span className={cn("numeral shrink-0 text-headline", c.gain > 0.05 ? "text-win" : c.gain < -0.05 ? "text-loss" : "text-muted")}>
                  {c.gain > 0.05 ? "+" : c.gain < -0.05 ? "−" : ""}
                  {f1(Math.abs(c.gain))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {nextLock && <Note>Next lock {nextLock.label} · {nextLock.who}</Note>}
    </Modal>
  );
}
