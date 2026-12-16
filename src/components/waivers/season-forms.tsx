"use client";
// Commissioner season controls: the League Phase picker (numbered steps with Done / Current / Next), the keeper
// window and the typed-confirmation rollover. The League Week control is the schedule-tools WeekOverrideForm.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarRange, Loader2, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge, buttonClass } from "@/components/ui/core";
import { lockKeepersNowAction, rolloverAction, setKeeperWindowAction, setPhaseAction } from "@/lib/season/actions";
import { cn } from "@/lib/utils";

type Result = { ok: true; message?: string } | { ok: false; error: string };

function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else {
          toast.success(r.message ?? "Saved.");
          after?.();
          router.refresh();
        }
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

/**
 * The league's phases as numbered steps (1–5): each says Done, Current or Next, and the radio holds the pending
 * choice until Set Phase (current and selected are separate marks). The rollover line closes the list.
 */
export function PhaseForm({ current, phases, nextSeason }: { current: string; phases: { key: string; label: string; description: string }[]; nextSeason: number }) {
  const [phase, setPhase] = useState(current);
  const { pending, run } = useAction();
  const at = phases.findIndex((p) => p.key === current);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const label = phases.find((p) => p.key === phase)?.label ?? phase;
        if (!window.confirm(`Move the league to the ${label} phase?`)) return;
        run(() => setPhaseAction({ phase: phase as "PRESEASON" }));
      }}
    >
      <fieldset>
        <legend className="sr-only">League Phase</legend>
        <ol className="divide-y divide-line">
          {phases.map((p, i) => {
            const state = at < 0 ? null : i < at ? "done" : i === at ? "current" : i === at + 1 ? "next" : null;
            return (
              <li key={p.key}>
                <label className="flex cursor-pointer items-start gap-3 py-3">
                  <span
                    aria-hidden
                    className={cn(
                      "mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full t-figure text-figure-sm",
                      state === "done" ? "bg-win text-surface" : state === "current" ? "bg-brand-600 text-white" : "bg-sunken text-muted",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-callout font-semibold text-ink">{p.label}</span>
                      {state === "done" && (
                        <Badge variant="status" tone="win">
                          Done
                        </Badge>
                      )}
                      {state === "current" && (
                        <Badge variant="status" tone="brand">
                          Current
                        </Badge>
                      )}
                      {state === "next" && <Badge variant="status">Next</Badge>}
                    </span>
                    <span className="mt-0.5 block text-footnote text-muted">{p.description}</span>
                  </span>
                  <input type="radio" name="phase" value={p.key} checked={phase === p.key} onChange={() => setPhase(p.key)} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
                </label>
              </li>
            );
          })}
          <li className="flex items-center gap-3 py-3">
            <span aria-hidden className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">
              <CalendarRange size={14} />
            </span>
            <a href="#rollover" className="text-callout text-muted transition-colors hover:text-accent">
              Rollover → {nextSeason} Preseason
            </a>
          </li>
        </ol>
      </fieldset>
      <div className="flex justify-end border-t border-line pt-3">
        <button type="submit" disabled={pending || phase === current} className={buttonClass("primary", "md")}>
          {pending && <Loader2 size={14} className="animate-spin" />}
          Set Phase
        </button>
      </div>
    </form>
  );
}

export function KeeperWindowForm({ opens, deadline, tzLabel, canLock }: { opens: string; deadline: string; tzLabel: string; canLock: boolean }) {
  const [o, setO] = useState(opens);
  const [d, setD] = useState(deadline);
  const [notifyLeague, setNotify] = useState(true);
  const { pending, run } = useAction();
  const lock = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setKeeperWindowAction({ windowOpens: o, deadline: d, notifyLeague }));
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="label">Window Opens ({tzLabel})</span>
          <input type="datetime-local" value={o} onChange={(e) => setO(e.target.value)} className="input" />
        </label>
        <label>
          <span className="label">Keeper Deadline ({tzLabel})</span>
          <input type="datetime-local" value={d} onChange={(e) => setD(e.target.value)} className="input" />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-callout text-ink">
        <input type="checkbox" checked={notifyLeague} onChange={(e) => setNotify(e.target.checked)} className="h-4 w-4 accent-accent" />
        Notify every manager when the window is open
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonClass("secondary", "sm")}
            disabled={pending}
            onClick={() => run(() => setKeeperWindowAction({ windowOpens: "", deadline: d, openNow: true, notifyLeague }))}
            title="Open the window right now with the deadline above"
          >
            Open Now
          </button>
          <button
            type="button"
            className={buttonClass("ghost", "sm")}
            disabled={pending}
            onClick={() => {
              setO("");
              setD("");
            }}
          >
            Clear Dates
          </button>
          {canLock && (
            <button
              type="button"
              className={buttonClass("ghost", "sm", "text-loss")}
              disabled={lock.pending}
              onClick={() => {
                if (!window.confirm("Lock every keeper designation now (as if the deadline passed)?")) return;
                lock.run(() => lockKeepersNowAction());
              }}
            >
              {lock.pending ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
              Lock Keepers Now
            </button>
          )}
        </div>
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
          {pending && <Loader2 size={14} className="animate-spin" />}
          Save Keeper Window
        </button>
      </div>
    </form>
  );
}

export function RolloverForm({ toSeason, confirmText, needsForce, resumable }: { toSeason: number; confirmText: string; needsForce: boolean; resumable: boolean }) {
  const [text, setText] = useState("");
  const [force, setForce] = useState(false);
  const { pending, run } = useAction();
  const ok = text.trim().toUpperCase() === confirmText && (!needsForce || force || resumable);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        run(
          () => rolloverAction({ confirm: text, force }),
          () => setText(""),
        );
      }}
    >
      {needsForce && !resumable && (
        <label className="flex items-start gap-2 rounded-tile bg-sunken px-3 py-2.5 text-callout text-ink">
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <span>Force the rollover even though the league isn&apos;t in the Offseason or Keeper Window phase.</span>
        </label>
      )}
      <label className="block">
        <span className="label">
          Type <b className="font-semibold text-ink">{confirmText}</b> to confirm
        </span>
        <input value={text} onChange={(e) => setText(e.target.value)} className="input uppercase" autoComplete="off" spellCheck={false} aria-label="Rollover confirmation" />
      </label>
      <div className="flex justify-end">
        <button type="submit" disabled={!ok || pending} className={buttonClass("danger", "md")}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
          {resumable ? "Finish Rollover" : `Roll Over to ${toSeason}`}
        </button>
      </div>
    </form>
  );
}
