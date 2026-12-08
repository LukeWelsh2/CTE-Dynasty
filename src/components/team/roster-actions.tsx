"use client";
// Per-player roster actions (IR, taxi, activate, promote, drop). Phones reach them from the Move sheet (tap the slot
// pill); desktop keeps this ⋯ menu at the end of each row. Dropping always confirms first with the dead-money preview
// (no Undo after a drop — owner decision D-drop). Reserve moves (IR / taxi / activate / promote) are confirmed
// actions with a plain toast and no Undo — the same confirm sheet (ReserveConfirmSheet) on phones and desktop. While a
// lineup save is in flight or commissioner moves are staged, drops and reserve moves wait (`block`).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, MoreHorizontal } from "lucide-react";
import { Button, Note } from "@/components/ui/core";
import { Dropdown, Modal } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { activateFromIrAction, dropPlayerAction, moveToIrAction, moveToTaxiAction, promoteFromTaxiAction } from "@/lib/team/actions";
import { friendlyError } from "@/lib/team/format";
import type { RosterRow } from "@/lib/team/types";
import { cn, fmtMoney } from "@/lib/utils";
import { LINEUP_SAVED_EVENT } from "./roster-tab-dot";

export type ReserveKind = "ir" | "taxi" | "activate" | "promote";
type ActionResult = { ok: boolean; message?: string; error?: string };

const RESERVE_ACTIONS: Record<ReserveKind, (i: { teamId: string; playerId: string }) => Promise<ActionResult>> = {
  ir: moveToIrAction,
  taxi: moveToTaxiAction,
  activate: activateFromIrAction,
  promote: promoteFromTaxiAction,
};

/** "Move to IR" etc. — the confirm button's words. */
export const RESERVE_LABEL: Record<ReserveKind, string> = { ir: "Move to IR", taxi: "Move to Taxi Squad", activate: "Activate", promote: "Promote" };

/** The league rules a reserve confirm explains (LineupEditorData.irPolicy / taxiCanStart). */
export interface ReserveConfirmOpts {
  irPolicy: string;
  taxiCanStart: boolean;
}

/** What a reserve move does, in a sentence (the confirm sheet's body). */
export function reserveConfirmText(kind: ReserveKind, name: string, opts: ReserveConfirmOpts): string {
  if (kind === "ir")
    return `${name} goes to injured reserve and frees a bench spot. You can activate him when he's healthy${opts.irPolicy === "BLOCK_MOVES" ? "; while a healthy player sits on IR, other IR and taxi moves wait" : ""}.`;
  if (kind === "taxi") return `${name} goes to the taxi squad and frees a bench spot.${opts.taxiCanStart ? "" : " Taxi players can't start."}`;
  if (kind === "activate") return `${name} comes off injured reserve onto your bench.`;
  return `${name} moves up from the taxi squad onto your bench.`;
}

/**
 * Confirm a reserve move (IR, taxi, activate, promote): the Move sheet's confirm stage on phones and the ⋯ menu's on
 * desktop. `block` (a save in flight, staged commissioner moves) disables Confirm with the reason.
 */
export function ReserveConfirmSheet({
  kind,
  row,
  opts,
  block,
  onConfirm,
  onClose,
  backLabel,
  onBack,
}: {
  kind: ReserveKind;
  row: RosterRow;
  opts: ReserveConfirmOpts;
  block?: string | null;
  /** runs the move; resolves true when it worked (the sheet then closes) */
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
  backLabel?: string;
  onBack?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (block) {
      toast(block);
      return;
    }
    setBusy(true);
    const ok = await onConfirm();
    setBusy(false);
    if (ok) onClose();
  };
  const cancel = onBack ?? onClose;
  return (
    <Modal
      open
      onClose={onClose}
      title={RESERVE_LABEL[kind]}
      subtitle={`${row.short} · ${row.pos} ${row.nflTeam ?? "FA"}`}
      size="sm"
      backLabel={backLabel}
      onBack={onBack}
      footer={
        <>
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={cancel}>
            Cancel
          </Button>
          <Button className="flex-1 sm:flex-none" disabled={busy || !!block} onClick={confirm}>
            {busy && <Loader2 size={14} className="animate-spin" />} {RESERVE_LABEL[kind]}
          </Button>
        </>
      }
    >
      <p className="text-body text-ink [text-wrap:pretty]">{reserveConfirmText(kind, row.name, opts)}</p>
      {block && <Note>{block}</Note>}
    </Modal>
  );
}

/** Run a reserve move; a plain toast either way. Returns whether it worked. */
export async function runReserveMove(kind: ReserveKind, teamId: string, playerId: string): Promise<boolean> {
  try {
    const res = await RESERVE_ACTIONS[kind]({ teamId, playerId });
    if (!res.ok) {
      toast.error(res.error ?? "Something went wrong.");
      return false;
    }
    toast(res.message ?? "Done.");
    if (typeof window !== "undefined") window.dispatchEvent(new Event(LINEUP_SAVED_EVENT));
    return true;
  } catch (e) {
    toast.error(friendlyError(e));
    return false;
  }
}

/** The drop confirm with the dead-money preview (a bottom sheet on phones). */
export function DropSheet({
  open,
  onClose,
  teamId,
  row,
  salaryCapOn,
  backLabel,
  onBack,
  block,
}: {
  open: boolean;
  onClose: () => void;
  teamId: string;
  row: RosterRow;
  salaryCapOn: boolean;
  /** why the drop must wait (a lineup save in flight, staged commissioner moves): Drop is disabled with the reason */
  block?: string | null;
  /** stacked on the Move sheet: "‹ Move J. Player" */
  backLabel?: string;
  onBack?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const a = row.actions;
  if (!a) return null;
  const deadNow = a.drop.dead.filter((d) => d.season === a.drop.dead[0]?.season).reduce((x, d) => x + d.amount, 0);
  const future = a.drop.dead.slice(1);
  const drop = () =>
    start(async () => {
      if (block) {
        toast(block);
        return;
      }
      try {
        const res = await dropPlayerAction({ teamId, playerId: row.playerId });
        if (!res.ok) {
          toast.error(res.error ?? "Something went wrong.");
          return;
        }
        toast(res.message ?? `${row.short} dropped.`);
        window.dispatchEvent(new Event(LINEUP_SAVED_EVENT));
        onClose();
        router.refresh();
      } catch (e) {
        toast.error(friendlyError(e, "Couldn't drop the player — check your connection and try again."));
      }
    });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Drop ${row.short}?`}
      subtitle={a.drop.waiverHours !== null ? `On waivers for ${a.drop.waiverHours} hours after the drop` : "Straight to free agency"}
      size="sm"
      backLabel={backLabel}
      onBack={onBack}
      footer={
        <>
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" className="flex-1 sm:flex-none" disabled={pending || !a.drop.ok || !!block} onClick={drop}>
            {pending && <Loader2 size={14} className="animate-spin" />} Drop Player
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-callout text-ink">
        {!a.drop.ok && a.drop.reason && <p className="text-loss">{a.drop.reason}</p>}
        {a.drop.ok && block && <Note className="pt-0">{block}</Note>}
        <p>
          <b>{row.name}</b> ({row.position}
          {row.nflTeam ? ` · ${row.nflTeam}` : ""}) will be released
          {a.drop.waiverHours !== null ? (
            <>
              {" "}and placed on waivers for <b>{a.drop.waiverHours} hours</b>.
            </>
          ) : (
            " to free agency."
          )}{" "}
          A drop can&apos;t be undone.
        </p>
        {salaryCapOn && row.salary !== null && (
          <dl className="rounded-card p-3 ring-1 ring-line">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Contract</dt>
              <dd className="numeral font-bold">
                {fmtMoney(row.salary)} · {row.contractYears} yr{row.contractYears === 1 ? "" : "s"} left
              </dd>
            </div>
            <div className="mt-1 flex justify-between gap-3">
              <dt className="text-muted">Dead money this season</dt>
              <dd className={cn("numeral font-bold", deadNow > 0 ? "text-loss" : "text-win")}>{fmtMoney(deadNow)}</dd>
            </div>
            {future.length > 0 && (
              <div className="mt-1 flex justify-between gap-3">
                <dt className="text-muted">Future dead money</dt>
                <dd className="numeral text-right font-bold text-loss">{future.map((d) => `${fmtMoney(d.amount)} (${d.season})`).join(", ")}</dd>
              </div>
            )}
            {a.drop.capAfter !== null && (
              <div className="mt-2 flex justify-between border-t border-line pt-2">
                <dt className="text-muted">Cap room after the drop</dt>
                <dd className="numeral font-bold">{fmtMoney(a.drop.capAfter)}</dd>
              </div>
            )}
          </dl>
        )}
        {deadNow > 0 && (
          <p className="flex items-start gap-2 text-footnote text-muted">
            <Icon name="warn" size={14} className="mt-0.5 shrink-0 text-warn" /> Dead money counts against your cap for every season listed above.
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * Desktop: the ⋯ menu at the end of a roster row (IR, taxi, activate, promote, drop). Each move opens its confirm —
 * the same sheets as the phone Move sheet — and waits while `busyReason` is set.
 */
export function RosterActionsMenu({
  teamId,
  row,
  salaryCapOn,
  busyReason,
  confirm,
  onDone,
}: {
  teamId: string;
  row: RosterRow;
  salaryCapOn: boolean;
  busyReason?: string | null;
  /** the rules the reserve confirm explains */
  confirm: ReserveConfirmOpts;
  /** after a reserve move worked (the editor refreshes its data) */
  onDone?: () => void;
}) {
  const router = useRouter();
  const [dropOpen, setDropOpen] = useState(false);
  const [reserve, setReserve] = useState<ReserveKind | null>(null);
  const a = row.actions;
  if (!a || row.rosterStatus === "GONE") return null;

  const run = (kind: ReserveKind) => {
    if (busyReason) {
      toast(busyReason);
      return;
    }
    setReserve(kind);
  };

  const items: { key: string; label: string; ok: boolean; reason?: string; onClick: () => void; danger?: boolean }[] = [];
  if (row.rosterStatus === "ACTIVE") {
    items.push({ key: "ir", label: "Move to IR", ok: a.ir.ok, reason: a.ir.reason, onClick: () => run("ir") });
    items.push({ key: "taxi", label: "Move to Taxi Squad", ok: a.taxi.ok, reason: a.taxi.reason, onClick: () => run("taxi") });
  }
  if (row.rosterStatus === "IR") items.push({ key: "act", label: "Activate From IR", ok: a.activate.ok, reason: a.activate.reason, onClick: () => run("activate") });
  if (row.rosterStatus === "TAXI") items.push({ key: "pro", label: "Promote to Active Roster", ok: a.promote.ok, reason: a.promote.reason, onClick: () => run("promote") });
  items.push({
    key: "drop",
    label: "Drop Player…",
    ok: a.drop.ok,
    reason: a.drop.reason,
    onClick: () => (busyReason ? toast(busyReason) : setDropOpen(true)),
    danger: true,
  });

  return (
    <>
      <Dropdown
        align="right"
        className="w-[min(18rem,calc(100vw-1rem))] whitespace-normal text-left"
        trigger={
          <button
            type="button"
            className="inline-flex h-9 w-8 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            aria-label={`Roster actions for ${row.name}`}
            aria-haspopup="menu"
          >
            <MoreHorizontal size={16} />
          </button>
        }
      >
        <div className="truncate px-3 pb-1 pt-1.5 font-label text-label uppercase text-muted">{row.name}</div>
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            aria-disabled={!it.ok || undefined}
            title={it.ok ? undefined : it.reason}
            onClick={() => (it.ok ? it.onClick() : it.reason && toast(it.reason))}
            className={cn("flex w-full items-start gap-2 px-3 py-2 text-left text-callout hover:bg-sunken", it.danger && it.ok && "text-loss", !it.ok && "text-muted")}
          >
            <span className="min-w-0">
              <span className="block font-medium">{it.label}</span>
              {!it.ok && it.reason && <span className="block text-footnote">{it.reason}</span>}
            </span>
          </button>
        ))}
      </Dropdown>
      <DropSheet open={dropOpen} onClose={() => setDropOpen(false)} teamId={teamId} row={row} salaryCapOn={salaryCapOn} block={busyReason} />
      {reserve && (
        <ReserveConfirmSheet
          kind={reserve}
          row={row}
          opts={confirm}
          block={busyReason}
          onClose={() => setReserve(null)}
          onConfirm={async () => {
            const ok = await runReserveMove(reserve, teamId, row.playerId);
            if (ok) {
              if (onDone) onDone();
              else router.refresh();
            }
            return ok;
          }}
        />
      )}
    </>
  );
}
