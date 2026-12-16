"use client";
// Trade action pills (v4): Accept / Counter / Decline with the drop chooser and a confirm sheet, Withdraw Offer,
// Approve / Veto votes and the commissioner tools (each opens a bottom sheet with a note; the server action writes the
// AuditLog row) + the live refresh. `size` "sm" is the 32px pill row of a trade card, "md" the trade page.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/ui/core";
import { Modal, Toggle } from "@/components/ui/client";
import { acceptDropTally } from "@/components/trades/trade-nav";
import { useLiveEvents } from "@/lib/realtime/client";
import { requestRefresh } from "@/lib/realtime/refresh";
import { cn, fmtMoney } from "@/lib/utils";
import { fmtValue } from "@/lib/value/model";
import { rosterStatusWord } from "@/lib/waivers/tx-logic";
import {
  acceptTradeAction,
  cancelTradeAction,
  commishApproveTradeAction,
  commishCancelTradeAction,
  commishForceCompleteAction,
  commishReverseTradeAction,
  commishVetoTradeAction,
  rejectTradeAction,
  voteTradeAction,
  type ActionResult,
} from "@/lib/trades/actions";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, after?: (r: ActionResult) => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else {
          toast.success(r.message ?? "Done");
          router.refresh();
        }
        after?.(r);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

/** Refresh the page when any trade in the league changes (offers, accepts, votes, completions). */
export function TradeLiveRefresh({ leagueId }: { leagueId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type !== "trade.update" && e.type !== "transaction") return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => requestRefresh(router), 600);
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return null;
}

/** A player the accept dialog offers as a drop (AcceptDropCandidate from @/lib/trades/respond). */
export interface DropCandidate {
  id: string;
  fullName: string;
  position: string;
  /** contract salary (shown) */
  salary: number;
  /** what he counts against this season's cap (spotCapHit) — what dropping him frees before dead money */
  capHit: number;
  deadMoney: number;
  status: string;
  value: number;
}

type PillSize = "sm" | "md";

function Spin() {
  return <Loader2 size={14} className="animate-spin" aria-hidden />;
}

export function RespondButtons({
  tradeId,
  dropsNeeded,
  capOverBy,
  capLimit = null,
  capLimitLabel = "cap",
  capBefore = 0,
  capAfter = 0,
  candidates,
  canCounter = true,
  size = "md",
}: {
  tradeId: string;
  dropsNeeded: number;
  /** dollars the drops must free (AcceptInfo.capOverBy; 0 = none) */
  capOverBy: number;
  /** the ceiling capOverBy is measured against (null = none) and what it's called ("cap" / "soft-cap limit") */
  capLimit?: number | null;
  capLimitLabel?: string;
  /** this season's payroll (incl. dead money) before the trade and after it without drops */
  capBefore?: number;
  capAfter?: number;
  candidates: DropCandidate[];
  canCounter?: boolean;
  /** "sm": the 32px pills of a trade card; "md": the trade page */
  size?: PillSize;
}) {
  const { pending, run } = useRun();
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [drops, setDrops] = useState<string[]>([]);
  const [note, setNote] = useState("");
  // counted the way checkTrade counts a drop: its cap hit (IR off the cap frees $0, taxi its share) minus dead money
  const { freed, activeDrops } = acceptDropTally(candidates, drops);
  const needsModal = dropsNeeded > 0 || capOverBy > 0;
  const ready = activeDrops >= dropsNeeded && freed >= capOverBy;
  return (
    <>
      <button type="button" disabled={pending} className={buttonClass("primary", size)} onClick={() => (needsModal ? setAcceptOpen(true) : setConfirmOpen(true))}>
        {pending && <Spin />} Accept
      </button>
      {canCounter && (
        <Link href={`/trades/new?counter=${tradeId}`} className={buttonClass("tinted", size)}>
          Counter
        </Link>
      )}
      <button type="button" disabled={pending} className={buttonClass("danger", size)} onClick={() => setRejectOpen(true)}>
        Decline
      </button>
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Accept This Trade?"
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setConfirmOpen(false)}>
              Back
            </button>
            <button type="button" disabled={pending} className={buttonClass("primary", "lg")} onClick={() => run(() => acceptTradeAction(tradeId, []), (r) => r.ok && setConfirmOpen(false))}>
              {pending && <Spin />} Accept
            </button>
          </>
        }
      >
        <p className="text-callout text-muted">Once every team accepts, the trade goes through the league&apos;s review (if there is one) and then players, picks and waiver budget move.</p>
      </Modal>
      <Modal
        open={acceptOpen}
        onClose={() => setAcceptOpen(false)}
        title="Make Room to Accept"
        subtitle={[dropsNeeded > 0 && `Drop ${dropsNeeded} player${dropsNeeded === 1 ? "" : "s"}`, capOverBy > 0 && `Free ${fmtMoney(capOverBy)} of cap room`].filter(Boolean).join(" · ")}
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setAcceptOpen(false)}>
              Back
            </button>
            <button type="button" disabled={!ready || pending} className={buttonClass("primary", "lg")} onClick={() => run(() => acceptTradeAction(tradeId, drops), (r) => r.ok && setAcceptOpen(false))}>
              {pending && <Spin />} {drops.length ? `Accept & Drop ${drops.length}` : "Accept & Drop"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-callout text-muted">
            {dropsNeeded > 0 && (
              <>
                Your active roster would be over the limit, so choose <b className="text-ink">{dropsNeeded}</b> player{dropsNeeded === 1 ? "" : "s"} to drop.{" "}
              </>
            )}
            {capOverBy > 0 &&
              (capLimit === null ? (
                <>
                  Drops must free at least <b className="text-loss">{fmtMoney(capOverBy)}</b> of cap room (dead money counts).
                </>
              ) : capBefore > capLimit ? (
                <>
                  You&apos;re already over the {fmtMoney(capLimit)} {capLimitLabel}, so the trade can&apos;t add to your payroll: drops must free at least{" "}
                  <b className="text-loss">{fmtMoney(capOverBy)}</b> (dead money counts).
                </>
              ) : (
                <>
                  You&apos;d be <b className="text-loss">{fmtMoney(capAfter - capLimit)}</b> over the {fmtMoney(capLimit)} {capLimitLabel}, so drops must free at least{" "}
                  <b className="text-ink">{fmtMoney(capOverBy)}</b> (dead money counts).
                </>
              ))}
          </p>
          <ul className="max-h-[50vh] overflow-y-auto [&>li+li]:border-t [&>li+li]:border-line">
            {candidates.map((c) => {
              const on = drops.includes(c.id);
              return (
                <li key={c.id}>
                  <label className={cn("-mx-4 flex min-h-16 cursor-pointer items-center gap-3 px-4 py-2 sm:-mx-5 sm:px-5", on && "bg-sunken")}>
                    <input
                      type="checkbox"
                      aria-label={`Drop ${c.fullName}`}
                      checked={on}
                      onChange={() => setDrops((d) => (d.includes(c.id) ? d.filter((x) => x !== c.id) : [...d, c.id]))}
                      className="h-5 w-5 shrink-0 accent-accent"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-headline text-ink">{c.fullName}</span>
                      <span className="block truncate text-footnote text-muted">
                        {c.position === "DEF" ? "DST" : c.position}
                        {c.status !== "ACTIVE" ? ` · ${rosterStatusWord(c.status)}` : ""} · value {fmtValue(c.value)}
                        {c.deadMoney ? <span className="text-loss"> · {fmtMoney(c.deadMoney)} dead money</span> : null}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="t-label block text-muted">Salary</span>
                      <span className="t-figure block text-figure text-ink">{fmtMoney(c.salary)}</span>
                      {c.capHit !== c.salary && <span className="numeral block text-footnote text-muted">{fmtMoney(c.capHit)} on cap</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className={cn("text-footnote font-semibold", ready ? "text-win" : "text-muted")}>
            {[dropsNeeded > 0 && `${activeDrops}/${dropsNeeded} roster spot${dropsNeeded === 1 ? "" : "s"} cleared`, capOverBy > 0 && `${fmtMoney(freed)}/${fmtMoney(capOverBy)} cap freed`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </Modal>
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Decline Trade"
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setRejectOpen(false)}>
              Back
            </button>
            <button type="button" disabled={pending} className={buttonClass("danger", "lg")} onClick={() => run(() => rejectTradeAction(tradeId, note), (r) => r.ok && setRejectOpen(false))}>
              {pending && <Spin />} Decline
            </button>
          </>
        }
      >
        <label className="block">
          <span className="label">Note to the other manager (optional)</span>
          <textarea className="input min-h-[80px]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Not enough for me. Add a 2nd and we're close." />
        </label>
      </Modal>
    </>
  );
}

export function CancelOfferButton({ tradeId, size = "md" }: { tradeId: string; size?: PillSize }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" disabled={pending} className={buttonClass("danger", size)} onClick={() => setOpen(true)}>
        {pending && <Spin />} Withdraw Offer
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Withdraw This Offer?"
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setOpen(false)}>
              Back
            </button>
            <button type="button" disabled={pending} className={buttonClass("danger", "lg")} onClick={() => run(() => cancelTradeAction(tradeId), (r) => r.ok && setOpen(false))}>
              {pending && <Spin />} Withdraw
            </button>
          </>
        }
      >
        <p className="text-callout text-muted">The other managers are told the offer is off. You can always send a new one.</p>
      </Modal>
    </>
  );
}

export function VoteButtons({
  tradeId,
  mine,
  approve,
  veto,
  required,
  showCounts,
  size = "md",
}: {
  tradeId: string;
  mine: string | null;
  approve: number;
  veto: number;
  required: number;
  showCounts: boolean;
  size?: PillSize;
}) {
  const { pending, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} aria-pressed={mine === "APPROVE"} className={buttonClass(mine === "APPROVE" ? "primary" : "tinted", size)} onClick={() => run(() => voteTradeAction(tradeId, "APPROVE"))}>
        Approve{showCounts ? ` (${approve})` : ""}
      </button>
      <button type="button" disabled={pending} aria-pressed={mine === "VETO"} className={buttonClass("danger", size, mine === "VETO" ? "bg-sunken" : undefined)} onClick={() => run(() => voteTradeAction(tradeId, "VETO"))}>
        Veto ({veto}/{required})
      </button>
      {mine && <span className="text-footnote text-muted">You voted {mine === "VETO" ? "to veto" : "to approve"}. You can change it until review ends.</span>}
    </div>
  );
}

type CommishKind = "approve" | "veto" | "force" | "reverse" | "cancel";
const COMMISH_META: Record<CommishKind, { label: string; title: string; variant: Parameters<typeof buttonClass>[0]; help: string; placeholder: string }> = {
  approve: { label: "Approve", title: "Approve Trade", variant: "primary", help: "The trade is processed immediately: players, picks and waiver budget move and the league is notified.", placeholder: "Looks fair to me." },
  veto: { label: "Veto", title: "Veto Trade", variant: "danger", help: "The trade is blocked. Both managers are notified with your note.", placeholder: "Reason for the veto (shared with both managers)" },
  force: { label: "Force Complete", title: "Force-Complete Trade", variant: "tinted", help: "Processes the trade now even if not every team accepted or the review is still open. Asset ownership is still verified.", placeholder: "Why this trade is being forced through" },
  reverse: { label: "Reverse", title: "Reverse Completed Trade", variant: "danger", help: "Every player and pick goes back to its original team, waiver budget is refunded and players dropped for the trade are restored if still unsigned. Your reason is shown on the trade.", placeholder: "Reason for the reversal" },
  cancel: { label: "Cancel", title: "Cancel Trade", variant: "secondary", help: "Closes the offer without processing it.", placeholder: "Reason (optional)" },
};

export function CommishTradeButton({ tradeId, kind, size = "md" }: { tradeId: string; kind: CommishKind; size?: "xs" | "sm" | "md" }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [skip, setSkip] = useState(false);
  const m = COMMISH_META[kind];
  const go = () =>
    run(
      () =>
        kind === "approve"
          ? commishApproveTradeAction(tradeId, note)
          : kind === "veto"
            ? commishVetoTradeAction(tradeId, note)
            : kind === "force"
              ? commishForceCompleteAction(tradeId, note, skip)
              : kind === "reverse"
                ? commishReverseTradeAction(tradeId, note)
                : commishCancelTradeAction(tradeId, note),
      (r) => r.ok && setOpen(false),
    );
  return (
    <>
      <button type="button" disabled={pending} className={buttonClass(m.variant, size)} onClick={() => setOpen(true)}>
        {pending && <Spin />} {m.label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={m.title}
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setOpen(false)}>
              Back
            </button>
            <button type="button" disabled={pending} className={buttonClass(m.variant === "tinted" ? "primary" : m.variant, "lg")} onClick={go}>
              {pending && <Spin />} {m.label}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-callout text-muted">{m.help}</p>
          <label className="block">
            <span className="label">Commissioner note</span>
            <textarea className="input min-h-[72px]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={m.placeholder} />
          </label>
          {kind === "force" && <Toggle checked={skip} onChange={setSkip} label="Ignore roster-limit and cap checks" />}
          <p className="text-footnote text-muted">This action is recorded in the commissioner audit log.</p>
        </div>
      </Modal>
    </>
  );
}
