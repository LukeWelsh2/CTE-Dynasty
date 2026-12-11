"use client";
// Player card (S4-F) Move: the Roster tab's Move sheet (S2-A's MoveSheet, imported as is) for one of my players,
// opened from the card's pill. It loads my lineup editor for this week (GET /api/players/[id]/card?tab=move), keeps the
// lineup the sheet changes and saves it at once through saveLineupAction, with a toast Undo that saves the lineup
// back; IR / taxi moves run the Roster tab's reserve actions.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Modal } from "@/components/ui/client";
import { MoveSheet } from "@/components/team/sheets/move-sheet";
import { runReserveMove, type ReserveKind } from "@/components/team/roster-actions";
import { LINEUP_SAVED_EVENT } from "@/components/team/roster-tab-dot";
import { saveLineupAction } from "@/lib/team/actions";
import { toList, type Assignment, type LineupPlayerInfo } from "@/lib/team/lineup-model";
import type { LineupEditorData } from "@/lib/team/types";
import { gamesByTeam, lockAtFor } from "@/lib/team/week-sheet";

export function CardMoveSheet({ playerId, playerName, onClose, onDone }: { playerId: string; playerName: string; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<LineupEditorData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assign, setAssign] = useState<Assignment>({});
  const [busy, setBusy] = useState(false);
  const assignRef = useRef(assign);
  assignRef.current = assign;

  useEffect(() => {
    let live = true;
    fetch(`/api/players/${encodeURIComponent(playerId)}/card?tab=move`, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json()) as { editor?: LineupEditorData; error?: string };
        if (!live) return;
        if (j.editor) {
          setData(j.editor);
          setAssign(j.editor.saved);
        } else setError(j.error ?? "Couldn't load your lineup.");
      })
      .catch(() => live && setError("Couldn't load your lineup. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [playerId]);

  const rowsById = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.playerId, r])), [data]);
  const players = useMemo(() => {
    const m = new Map<string, LineupPlayerInfo>();
    if (!data) return m;
    const games = gamesByTeam(data.weekGames);
    const lock = { lineup: { lockType: data.lockType, lockOffsetMinutes: data.lockOffsetMinutes }, general: { timezone: data.timezone } };
    const now = Date.now();
    for (const r of data.rows) {
      if (r.rosterStatus === "GONE") continue;
      const at = lockAtFor(r.nflTeam, games, lock);
      const locked = r.locked || (at !== null && at.getTime() <= now);
      const startable = r.rosterStatus === "ACTIVE" || (r.rosterStatus === "TAXI" && data.taxiCanStart);
      m.set(r.playerId, { id: r.playerId, name: r.name, pos: r.pos, rosterStatus: r.rosterStatus, startable, locked, onBye: r.onBye, injuryStatus: r.injuryStatus, projected: r.liveProjected });
    }
    return m;
  }, [data]);

  if (error || !data) {
    return (
      <Modal open onClose={onClose} title={`Move ${playerName}`} size="md">
        <p className="pb-4 text-body text-ink">{error ?? "Loading your lineup…"}</p>
      </Modal>
    );
  }

  const save = async (next: Assignment, prev: Assignment, message: string, undo: boolean) => {
    setBusy(true);
    setAssign(next);
    try {
      const res = await saveLineupAction({ teamId: data.teamId, week: data.week, lineup: toList(next, data.slots) });
      if (!res.ok) {
        setAssign(prev);
        toast.error(res.error);
        return;
      }
      window.dispatchEvent(new Event(LINEUP_SAVED_EVENT));
      router.refresh();
      onDone();
      if (undo) toast.success(message, { duration: 6000, action: { label: "Undo", onClick: () => void save(prev, next, "Change undone.", false) } });
      else toast(message);
    } catch {
      setAssign(prev);
      toast.error("Couldn't save your lineup. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MoveSheet
      playerId={playerId}
      onClose={onClose}
      data={data}
      rowsById={rowsById}
      assign={assign}
      players={players}
      view="overview"
      onLineup={(next, message) => {
        void save(next, assignRef.current, message, true);
      }}
      onReserve={async (kind: ReserveKind, id: string) => {
        if (busy) {
          toast("Your lineup is still saving — try again in a moment.");
          return false;
        }
        const ok = await runReserveMove(kind, data.teamId, id);
        if (ok) {
          router.refresh();
          onDone();
        }
        return ok;
      }}
      reserveBlock={busy ? "Your lineup is still saving — try again in a moment." : null}
    />
  );
}
