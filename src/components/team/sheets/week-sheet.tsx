"use client";
// The Week sheet ("Week 12 ▾"): the week chooser (?week=N in the URL — past weeks are read-only, future weeks start
// from settings.lineup.defaultCarryOver), Next Locks (your starters grouped by the instant their spots lock, from
// lockGroups — times in the league timezone, a countdown, locked groups dimmed) and Byes Ahead (weeks N+1 and N+2,
// starters in ink, bench players grey). When nobody has a bye in those weeks the section is one line, 'No Byes in
// Weeks 15–16', instead of a zero count and a sentence that says it again (I-131).
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button, Note } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { BarTotal, SectionBar, slotKey } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { countdown } from "@/lib/team/format";
import type { Assignment } from "@/lib/team/lineup-model";
import type { LineupEditorData, RosterRow } from "@/lib/team/types";
import { byesAhead, lockGroups, weekSpan } from "@/lib/team/week-sheet";
import { cn } from "@/lib/utils";
import { weekHref, type WeekNav } from "../week-picker";

/** 'No Byes in Weeks 15–16' (or 'No Byes in Week 18' when only one week is left). */
function noByesTitle(weeks: number[]): string {
  if (weeks.length <= 1) return `No Byes in Week ${weeks[0] ?? ""}`.trim();
  return `No Byes in Weeks ${weeks[0]}–${weeks[weeks.length - 1]}`;
}

export function WeekSheet({
  open,
  onClose,
  data,
  rows,
  assign,
  weekNav,
  now,
}: {
  open: boolean;
  onClose: () => void;
  data: LineupEditorData;
  rows: RosterRow[];
  assign: Assignment;
  weekNav?: WeekNav;
  now: Date | null;
}) {
  const chosen = useRef<HTMLAnchorElement | null>(null);
  const chipRow = useRef<HTMLElement | null>(null);
  // centre the chosen week in the chip row (clamped, so the first and last chips never sit half off the edge). Set on
  // the row itself, not scrollIntoView, which would also scroll the sheet while it slides up; again once fonts load.
  useEffect(() => {
    if (!open) return;
    let touched = false;
    const row = chipRow.current;
    const mark = () => (touched = true);
    row?.addEventListener("pointerdown", mark, { passive: true });
    const center = () => {
      const el = chipRow.current;
      const a = chosen.current;
      if (!el || !a || touched) return;
      const target = a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2;
      el.scrollLeft = Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth));
    };
    const raf = requestAnimationFrame(center);
    void document.fonts?.ready.then(center);
    return () => {
      cancelAnimationFrame(raf);
      row?.removeEventListener("pointerdown", mark);
    };
  }, [open]);
  if (!open) return null;
  const byId = new Map(rows.map((r) => [r.playerId, r]));
  const slotOfPlayer = new Map<string, string>();
  for (const [k, pid] of Object.entries(assign)) if (pid) slotOfPlayer.set(pid, k.split("#")[0]!);
  const starters = [...slotOfPlayer.keys()].map((pid) => byId.get(pid)).filter((r): r is RosterRow => !!r);
  const clock = now ?? new Date(0);
  const groups = lockGroups(
    starters.map((r) => ({ playerId: r.playerId, team: r.nflTeam, short: r.short })),
    data.weekGames,
    { lineup: { lockType: data.lockType, lockOffsetMinutes: data.lockOffsetMinutes }, general: { timezone: data.timezone } },
    clock,
  );
  const past = data.week < data.currentWeek;
  const ahead = byesAhead(
    rows.filter((r) => r.rosterStatus !== "GONE"),
    new Set(slotOfPlayer.keys()),
    data.week,
    2,
    data.lastWeek,
  );
  const span = weekSpan(data.weekGames, data.timezone);
  const first = Math.max(1, data.firstWeek);
  const weeks = Array.from({ length: Math.max(0, data.lastWeek - first + 1) }, (_, i) => first + i);
  const slotSlug = (pid: string) => {
    const k = slotOfPlayer.get(pid);
    return k ? slotKey(data.slots.find((s) => s.key === k)?.key ?? k) : "BN";
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Week ${data.week}`}
      subtitle={span ?? (past ? "Final" : undefined)}
      footer={
        <Button variant="secondary" size="lg" className="w-full" onClick={onClose}>
          OK
        </Button>
      }
    >
      {weekNav && weeks.length > 1 && (
        <nav ref={chipRow} aria-label="Choose a week" className="relative -mx-4 mb-4 scroll-px-4 overflow-x-auto px-4 [scrollbar-width:none]">
          <ul className="flex w-max gap-1">
            {weeks.map((w) => (
              <li key={w}>
                <Link
                  ref={w === data.week ? chosen : undefined}
                  href={weekHref(weekNav, w)}
                  onClick={onClose}
                  aria-current={w === data.week ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 min-w-11 flex-col items-center justify-center rounded-chip px-2 text-callout font-medium transition-colors",
                    w === data.week ? "bg-accent text-surface" : "bg-sunken text-ink active:bg-pressed-fill",
                  )}
                >
                  <span className="numeral leading-none">{w}</span>
                  {w === data.currentWeek && <span className={cn("mt-0.5 t-label leading-none", w === data.week ? "text-surface/80" : "text-muted")}>Now</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {past && <Note className="pt-0">Week {data.week} is over — past lineups are read-only.</Note>}
      {!past && data.week > data.currentWeek && (
        <Note className="pt-0">{data.editable ? `Week ${data.week} starts from your current lineup; changes here only affect Week ${data.week}.` : (data.readOnlyReason ?? "")}</Note>
      )}

      {!past && (
        <section className="mb-4">
          <SectionBar title="Next Locks" sticky={false} />
          {groups.length ? (
            <ul className="divide-y divide-line">
              {groups.map((g) => {
                const left = !g.locked && now ? countdown(g.at, now) : null;
                return (
                  <li key={g.at} className={cn("flex min-h-12 items-center gap-3 py-2", g.locked && "opacity-dim")}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-callout text-ink">{g.label}</span>
                      <span className="block text-footnote text-muted">{g.locked ? "Locked" : left ? `In ${left}` : ""}</span>
                    </span>
                    {g.locked && <Icon name="lock" size={12} className="text-muted" />}
                    <span className="shrink-0 truncate text-headline text-ink">{g.who}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Note>No starter&apos;s spot locks this week.</Note>
          )}
        </section>
      )}

      {ahead.length > 0 && !ahead.some((w) => w.players.length) && (
        <SectionBar title={noByesTitle(ahead.map((w) => w.week))} sticky={false} />
      )}
      {ahead.some((w) => w.players.length) && (
        <section>
          <SectionBar
            title="Byes Ahead"
            sticky={false}
            value={
              <span className="flex gap-2">
                {ahead.map((w, i) => (
                  <span key={w.week} className="flex gap-2">
                    {i > 0 && <span className="text-muted">·</span>}
                    <BarTotal label={`Week ${w.week}`} value={w.players.length} />
                  </span>
                ))}
              </span>
            }
          />
          <ul className="divide-y divide-line">
            {ahead.flatMap((w) =>
              w.players.map((p) => (
                <li key={`${w.week}-${p.playerId}`}>
                  <Link href={`/players/${p.playerId}`} className="flex min-h-12 items-center gap-3 py-2 active:bg-pressed-fill">
                    <span className="flex-1 text-callout text-ink">Week {w.week}</span>
                    <span className={cn("truncate text-callout", p.starter ? "font-bold text-ink" : "text-muted")}>{p.short}</span>
                    <span className="w-8 shrink-0 t-label text-muted">{p.starter ? slotSlug(p.playerId) : "BN"}</span>
                    <Icon name="chevronRight" size={12} className="text-faint" />
                  </Link>
                </li>
              )),
            )}
          </ul>
        </section>
      )}
    </Modal>
  );
}
