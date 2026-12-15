"use client";
// Your pending waiver claims (Moves › Waivers, Your Claims): re-rank (up / down), edit the bid, change the drop, cancel.
// Own team only (server-enforced). v4: flat rows on full-bleed hairlines — the claim order with 32px up / down buttons,
// the player (tap for his card), what he signs for and when the claim runs, then a bid field + Save and the drop
// picker; cancel asks in a sheet first. Every change refreshes the page, so the lists and counts around it agree.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PlayerCardButton } from "@/components/players/player-card";
import { Modal } from "@/components/ui/client";
import { Button, buttonClass } from "@/components/ui/core";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { cancelWaiverClaimAction, moveClaimAction, updateClaimAction } from "@/lib/waivers/actions";
import { cn } from "@/lib/utils";

export interface ClaimItem {
  id: string;
  priority: number;
  player: { id: string; fullName: string; position: string; team: string | null; injuryStatus: string | null };
  dropPlayerId: string | null;
  bid: number;
  processAtLabel: string | null;
}

export interface DropOption {
  id: string;
  label: string;
  status: string;
}

export interface SalaryRule {
  equalsBid: boolean;
  multiplier: number;
  min: number;
  max: number | null;
}

function salaryFor(rule: SalaryRule, bid: number, fab: boolean) {
  let s = rule.equalsBid && fab ? Math.round(bid * (rule.multiplier || 1)) : rule.min;
  s = Math.max(rule.min, s);
  if (rule.max !== null) s = Math.min(rule.max, s);
  return s;
}

type Result = { ok: true; message?: string } | { ok: false; error: string };

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, success?: string, after?: () => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else {
          if (r.message || success) toast.success(r.message || success!);
          after?.();
          router.refresh();
        }
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

export function ClaimList({
  claims,
  fab,
  minBid,
  bidStep = 1,
  balance,
  dropOptions,
  salaryRule,
  contractYears,
}: {
  claims: ClaimItem[];
  fab: boolean;
  minBid: number;
  bidStep?: number;
  balance: number;
  dropOptions: DropOption[];
  salaryRule: SalaryRule;
  contractYears: number;
}) {
  const total = claims.reduce((a, c) => a + c.bid, 0);
  const over = total > balance;
  return (
    <div data-claim-list="">
      {fab && (
        <div className="border-b border-line py-2 text-footnote text-muted">
          <span className="whitespace-nowrap">
            <span className="t-label">Pending Bids</span> <b className="t-figure text-figure-sm font-bold text-ink">${total}</b>
          </span>
          <span aria-hidden> · </span>
          <span className="whitespace-nowrap">
            <span className="t-label">Budget Left</span> <b className="t-figure text-figure-sm font-bold text-ink">${balance}</b>
          </span>
          {over && <span className="mt-0.5 block font-bold text-warn">Bids above your budget fail once earlier claims spend it: claims run in your order.</span>}
        </div>
      )}
      <ol aria-label="Your claims, in the order they are decided">
        {claims.map((c, i) => (
          <ClaimRow key={c.id} claim={c} index={i} count={claims.length} fab={fab} minBid={minBid} bidStep={bidStep} balance={balance} dropOptions={dropOptions} salaryRule={salaryRule} contractYears={contractYears} />
        ))}
      </ol>
    </div>
  );
}

function ClaimRow({
  claim,
  index,
  count,
  fab,
  minBid,
  bidStep = 1,
  balance,
  dropOptions,
  salaryRule,
  contractYears,
}: {
  claim: ClaimItem;
  index: number;
  count: number;
  fab: boolean;
  minBid: number;
  bidStep?: number;
  balance: number;
  dropOptions: DropOption[];
  salaryRule: SalaryRule;
  contractYears: number;
}) {
  const [bid, setBid] = useState(String(claim.bid));
  const [confirm, setConfirm] = useState(false);
  const { pending, run } = useRun();
  const n = Number(bid);
  const valid = bid !== "" && Number.isInteger(n) && n >= minBid && n <= balance && n % bidStep === 0;
  const dirty = valid && n !== claim.bid;
  const salary = salaryFor(salaryRule, valid ? n : claim.bid, fab);
  const p = claim.player;
  const arrow =
    "relative inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors duration-press after:absolute after:-inset-1.5 after:content-[''] active:bg-pressed-fill disabled:opacity-30 [@media(hover:hover)]:hover:bg-sunken [@media(hover:hover)]:hover:text-ink";
  const label = "w-9 shrink-0 t-label text-muted sm:w-auto";
  return (
    <li data-row={`claim-${claim.id}`} className="flex gap-3 border-b border-line py-3 last:border-b-0">
      {/* claim order */}
      <div className="flex w-8 shrink-0 flex-col items-center">
        <button type="button" aria-label={`Move ${p.fullName} up`} disabled={pending || index === 0} onClick={() => run(() => moveClaimAction({ claimId: claim.id, dir: "up" }))} className={arrow}>
          <ArrowUp size={16} />
        </button>
        <span className="t-figure py-0.5 text-figure text-ink" title="Your claim order">
          {index + 1}
        </span>
        <button type="button" aria-label={`Move ${p.fullName} down`} disabled={pending || index === count - 1} onClick={() => run(() => moveClaimAction({ claimId: claim.id, dir: "down" }))} className={arrow}>
          <ArrowDown size={16} />
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <PlayerCardButton playerId={p.id} playerName={p.fullName} className="min-h-6 min-w-0 shrink rounded-md text-left">
                <span title={p.fullName} className="block truncate text-headline text-ink">
                  {p.fullName}
                </span>
              </PlayerCardButton>
              <InjuryLetter status={p.injuryStatus} />
            </div>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
              <PosPill pos={p.position} />
              <span className="numeral min-w-0 truncate">
                {p.position === "DEF" ? "" : `${p.team ?? "FA"} · `}signs ${salary} / {contractYears} yr{contractYears === 1 ? "" : "s"}
              </span>
            </div>
            {claim.processAtLabel && <div className="mt-0.5 truncate text-footnote text-muted">Runs {claim.processAtLabel}</div>}
          </div>
          {pending && <Loader2 size={16} className="mt-2 shrink-0 animate-spin text-muted" aria-hidden />}
          <button
            type="button"
            aria-label={`Cancel claim for ${p.fullName}`}
            aria-haspopup="dialog"
            title="Cancel claim"
            disabled={pending}
            onClick={() => setConfirm(true)}
            className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-loss transition-colors duration-press active:bg-pressed-fill disabled:opacity-40 [@media(hover:hover)]:hover:bg-sunken"
          >
            <Trash2 size={17} />
          </button>
        </div>

        <div className="mt-2.5 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-3">
          {fab && (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (dirty) run(() => updateClaimAction({ claimId: claim.id, bid: n }));
              }}
            >
              <label className="flex items-center gap-2">
                <span className={label}>Bid</span>
                <span className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden>
                    $
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={minBid}
                    max={balance}
                    step={bidStep}
                    value={bid}
                    onChange={(e) => setBid(e.target.value)}
                    aria-label={`Waiver bid for ${p.fullName}`}
                    aria-invalid={!valid}
                    className={cn("input numeral h-10 w-24 pl-6 text-right sm:h-9", !valid && "border-loss focus:border-loss")}
                  />
                </span>
              </label>
              {dirty && (
                <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
                  Save
                </button>
              )}
              {!valid && bid !== "" && <span className="numeral text-footnote text-loss">${minBid}–${balance}</span>}
            </form>
          )}
          <label className="flex min-w-0 items-center gap-2">
            <span className={label}>Drop</span>
            <select
              value={claim.dropPlayerId ?? ""}
              disabled={pending}
              aria-label={`Player to drop if ${p.fullName} is claimed`}
              onChange={(e) => run(() => updateClaimAction({ claimId: claim.id, dropPlayerId: e.target.value || null }))}
              className="input h-10 min-w-0 flex-1 truncate pr-8 sm:h-9"
            >
              {/* short so it fits a 360px row next to the chevron; the roster-room note rides on the option's title */}
              <option value="" title="The claim needs an open roster spot when it runs">
                No drop
              </option>
              {dropOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {confirm && (
        <Modal
          open
          onClose={() => setConfirm(false)}
          title="Cancel Claim?"
          subtitle={p.fullName}
          footer={
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" onClick={() => setConfirm(false)} disabled={pending}>
                Keep Claim
              </Button>
              <Button
                variant="danger"
                size="lg"
                data-confirm-cancel-claim=""
                disabled={pending}
                onClick={() => run(() => cancelWaiverClaimAction({ claimId: claim.id }), undefined, () => setConfirm(false))}
              >
                Cancel Claim
              </Button>
            </div>
          }
        >
          <p className="text-callout text-ink">
            Your claim for {p.fullName}
            {fab ? ` ($${claim.bid} bid)` : ""} comes off the list. You can claim him again until waivers run.
          </p>
        </Modal>
      )}
    </li>
  );
}
