"use client";
// Commissioner-only live-game simulation controls (demos / offseason testing), as a v4 section: the grey
// "Simulation" bar (ⓘ, a Commissioner tag) over a flat body. Start at a chosen speed; stop and reset behind a
// confirm sheet. Progress follows sim.status live events.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useLiveEvents } from "@/lib/realtime/client";
import type { SimStatusEvent } from "@/lib/live/types";
import { timeLabel } from "@/lib/live/format";
import { resetSimulationAction, startSimulationAction } from "@/lib/live/actions";
import { buttonClass, SectionBar } from "@/components/ui/core";
import { Modal, Toggle } from "@/components/ui/client";
import { cn } from "@/lib/utils";

export interface SimControlProps {
  leagueId: string;
  /** league timezone (settings.general.timezone) */
  tz: string;
  viewWeek: number;
  /** simulation currently stored (any week) */
  status: SimStatusEvent;
  /** can the viewed week be simulated right now? */
  available: boolean;
  reason: string | null;
  /** next week that could be simulated, when the viewed one can't */
  suggestWeek: number | null;
  speeds: { key: string; label: string }[];
  /** anchor id of the section */
  id?: string;
  className?: string;
}

export function SimControls({ leagueId, tz, viewWeek, status: initial, available, reason, suggestWeek, speeds, id = "simulation", className }: SimControlProps) {
  const [status, setStatus] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setStatus(initial);
  }
  const [speed, setSpeed] = useState(speeds[1]?.key ?? speeds[0]?.key ?? "normal");
  const [alerts, setAlerts] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  useLiveEvents([`league:${leagueId}`], (e) => {
    if (e.type === "sim.status") setStatus(e.data as SimStatusEvent);
  });

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message ?? "Done");
      else toast.error(res.error ?? "Something went wrong");
      after?.();
      router.refresh();
    });

  const pct = status.totalSteps ? Math.round((status.step / status.totalSteps) * 100) : 0;
  const running = status.status === "running";

  return (
    <SectionBar
      id={id}
      className={className}
      title="Simulation"
      value={<span className="font-label text-label uppercase">Commissioner</span>}
      infoTitle="Live Simulation"
      info={
        <>
          <p>Simulates every NFL game of a week that hasn&apos;t kicked off, with realistic play-by-play stats for rostered players, through the real live-scoring pipeline: scores, win probability, big plays and touchdown alerts.</p>
          <p>Everyone in the league sees the simulated scores until it&apos;s reset; finished simulations clear automatically.</p>
        </>
      }
    >
      <div className="space-y-3 pb-1 pt-3">
        {status.active ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-headline text-ink">
                Week {status.week} · {running ? "Simulating" : "Final (Simulated)"}
              </span>
              <span className="numeral text-footnote text-muted">{pct}%</span>
            </div>
            <div className="h-1 overflow-hidden rounded-2xs bg-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Simulation progress">
              <div className={cn("h-full rounded-2xs transition-[width] duration-700", running ? "bg-live" : "bg-brand-600")} style={{ width: `${pct}%` }} />
            </div>
            <p className="text-footnote text-muted">
              {running ? "Everyone sees simulated scores until it's reset." : `Clears automatically${status.clearsAt ? ` at ${timeLabel(status.clearsAt, tz)}` : ""}.`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {status.week !== viewWeek && (
                <Link href={`/scoring?week=${status.week}`} className={buttonClass("secondary", "md")}>
                  View Week {status.week}
                </Link>
              )}
              <button type="button" className={buttonClass("danger", "md")} disabled={pending} onClick={() => setConfirm(true)}>
                {pending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RotateCcw size={15} aria-hidden />} Stop &amp; Reset
              </button>
            </div>
          </>
        ) : available ? (
          <>
            <p className="text-footnote text-muted">Week {viewWeek} hasn&apos;t kicked off. Play it out with simulated stats.</p>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <label className="block min-w-0">
                <span className="label">Speed</span>
                <select className="input" value={speed} onChange={(e) => setSpeed(e.target.value)}>
                  {speeds.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pb-2">
                <Toggle checked={alerts} onChange={setAlerts} label="TD Alerts" />
              </div>
            </div>
            <button type="button" className={buttonClass("primary", "md", "w-full")} disabled={pending} onClick={() => run(() => startSimulationAction({ week: viewWeek, speed, alerts }))}>
              {pending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Play size={15} aria-hidden />} Simulate Week {viewWeek} Live
            </button>
          </>
        ) : (
          <>
            <p className="text-footnote text-muted">{reason ?? `Week ${viewWeek} can't be simulated.`}</p>
            {suggestWeek && (
              <Link href={`/scoring?week=${suggestWeek}`} className={buttonClass("secondary", "md")}>
                <Play size={15} aria-hidden /> Simulate Week {suggestWeek} Instead
              </Link>
            )}
          </>
        )}
      </div>
      <Modal
        open={confirm}
        onClose={() => {
          if (!pending) setConfirm(false);
        }}
        title="Stop the Simulation?"
        subtitle={`Week ${status.week}`}
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg", "w-full")} disabled={pending} onClick={() => setConfirm(false)}>
              {running ? "Keep It Running" : "Cancel"}
            </button>
            <button type="button" className={buttonClass("danger", "lg", "w-full")} disabled={pending} onClick={() => run(() => resetSimulationAction(), () => setConfirm(false))}>
              {pending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RotateCcw size={15} aria-hidden />} Stop &amp; Reset
            </button>
          </>
        }
      >
        <p className="text-body text-ink">This deletes every simulated Week {status.week} stat, play and alert, and puts the real scores back.</p>
      </Modal>
    </SectionBar>
  );
}
