"use client";
// The Move sheet (tap a slot pill), the Fill sheet (tap an empty spot) and the locked sheet (tap a locked pill).
//
// ┌─ FROZEN PROPS (S2-A → S2-B / S2-C) ──────────────────────────────────────────────────────────────────────────────┐
// │ <MoveSheet playerId onClose data rowsById assign players view onLineup onReserve reserveBlock />                 │
// │   playerId     the player to move; null = closed                                                                │
// │   data         LineupEditorData (@/lib/team/types) — slots, teamId, week, editable, manage, settings bits       │
// │   rowsById     Map<playerId, RosterRow>                                                                         │
// │   assign       the lineup on screen (autosave: optimistic; batch: staged)                                       │
// │   players      Map<playerId, LineupPlayerInfo> with the client's lock state (lockAtFor passed → locked)          │
// │   view         RosterView — the number columns the rows show                                                    │
// │   onLineup     (next: Assignment, message: string) => void — autosave + Undo (own) or stage (commissioner)       │
// │   onReserve    (kind: ReserveKind, playerId) => Promise<boolean> — a confirmed IR / taxi / activate / promote   │
// │   reserveBlock string | null — why reserve moves must wait (a save in flight, staged lineup changes)            │
// │ <FillSheet slot onClose data rowsById assign players view onLineup /> — slot: an empty starting slot id          │
// │ Groups: Start Instead (best projection first, "Best" tag) · Swap Spots / Start At · Move To (Bench "Leaves X     │
// │ empty" — disabled by benchAllowed with EMPTY_SLOT_REASON; IR; Taxi; Activate; Promote, each with its reason) ·   │
// │ Now · Drop Player (the dead-money confirm). A locked player gets the locked sheet in the words of the lock rule. │
// └───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, ButtonCard, ButtonStack, EmptyRow, Note } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { SectionBar, SlotPill } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { viewColumns, formatKickoff, type RosterView } from "@/lib/team/format";
import { applyFix, canStart, emptyRuleCheck, moveOptions, slotAccepts, slotId, starterSet, type Assignment, type LineupPlayerInfo, type MoveAvail, type SlotDef } from "@/lib/team/lineup-model";
import { cantPlay } from "@/lib/team/lineup-alert";
import type { LineupEditorData, RosterRow } from "@/lib/team/types";
import { lockedReason } from "@/lib/team/week-sheet";
import { slotName } from "@/lib/ui/words";
import { cn } from "@/lib/utils";
import { DropSheet, ReserveConfirmSheet, type ReserveKind } from "../roster-actions";
import { useFitGameLines } from "./fit-lines";
import { SheetPlayerRow } from "./rows";

export interface MoveSheetProps {
  playerId: string | null;
  onClose: () => void;
  data: LineupEditorData;
  rowsById: Map<string, RosterRow>;
  assign: Assignment;
  players: Map<string, LineupPlayerInfo>;
  view: RosterView;
  onLineup: (next: Assignment, message: string) => void;
  onReserve: (kind: ReserveKind, playerId: string) => Promise<boolean>;
  reserveBlock: string | null;
}

const slotDef = (slots: SlotDef[], id: string) => slots.find((s) => slotId(s.key, s.index) === id);

/** One tappable option row; a refused option stays visible, dimmed, and says why on tap. */
function OptionButton({ avail, onPick, label, children }: { avail: MoveAvail; onPick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={!avail.ok || undefined}
      onClick={() => (avail.ok ? onPick() : toast(avail.reason))}
      className={cn("block w-full text-left transition-colors active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken", !avail.ok && "opacity-dim")}
    >
      {children}
    </button>
  );
}

/** A "Move To" destination: grey disc glyph · title / reason · Move pill. */
function DestRow({ code, glyph, title, sub, avail, onPick, action = "Move" }: { code: string; glyph: "arrowDown" | "plus" | "lock"; title: string; sub: string; avail: MoveAvail; onPick: () => void; action?: string }) {
  return (
    <div className={cn("flex min-h-16 items-center gap-2 py-1.5", !avail.ok && "[&>*:not(:last-child)]:opacity-dim")}>
      <SlotPill slot={code} />
      <span aria-hidden className="grid h-12 w-14 shrink-0 place-items-center">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-muted">
          <Icon name={glyph} size={16} />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-headline text-ink">{title}</span>
        <span className="block text-footnote text-muted [text-wrap:pretty]">{avail.ok ? sub : avail.reason}</span>
      </span>
      <Button
        variant="tinted"
        size="sm"
        aria-label={`${action} ${title}`}
        aria-disabled={!avail.ok || undefined}
        onClick={() => (avail.ok ? onPick() : toast(avail.reason))}
        className={cn(!avail.ok && "opacity-dim")}
      >
        {action}
      </Button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <SectionBar title={title} sticky={false} />
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

const IR_STATUSES = new Set(["ACTIVE"]);

export function MoveSheet({ playerId, onClose, data, rowsById, assign, players, view, onLineup, onReserve, reserveBlock }: MoveSheetProps) {
  const [stage, setStage] = useState<"main" | "drop" | ReserveKind>("main");
  const fitLines = useFitGameLines();
  useEffect(() => {
    setStage("main");
  }, [playerId]);
  const r = playerId ? rowsById.get(playerId) : undefined;
  const p = playerId ? players.get(playerId) : undefined;
  if (!playerId || !r) return null;

  const { slots, week, season, editable, manage } = data;
  const settings = { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } };
  const phase = r.game.state === "pre" || r.game.state === "bye" ? "pre" : "live";
  const cols = (row: RosterRow) => viewColumns(view, row.game.state === "pre" ? "pre" : row.game.state === "bye" ? phase : "live", { showSalary: data.showSalary, showContracts: data.showContracts });
  const from = Object.entries(assign).find(([, v]) => v === playerId)?.[0] ?? null;
  const fromDef = from ? slotDef(slots, from) : undefined;
  const curCode = fromDef ? fromDef.key : r.rosterStatus === "IR" ? "IR" : r.rosterStatus === "TAXI" ? "TAXI" : "BN";
  const where = fromDef ? `Starting at ${slotName(fromDef)}` : r.rosterStatus === "IR" ? "Injured reserve" : r.rosterStatus === "TAXI" ? "Taxi squad" : "Bench";
  // the position only when the slot doesn't already say it (I-131): "Starting at QB · BUF", "Starting at Flex · RB BUF"
  const samePos = !!fromDef && slotName(fromDef) === r.pos;
  const subtitle = `${where} · ${samePos ? "" : `${r.pos} `}${r.nflTeam ?? "FA"}`;
  // a read-only week (past / no future lineups) gets the Move sheet with its reason, not the per-player lock sheet
  const locked = editable && !!p?.locked && (from !== null || r.rosterStatus === "ACTIVE");
  const actions = r.actions;
  const close = () => {
    setStage("main");
    onClose();
  };
  // a drop waits like the reserve moves: a lineup save in flight, or staged commissioner moves that name this player
  const openDrop = () => (reserveBlock ? toast(reserveBlock) : setStage("drop"));

  // ── the locked sheet ──
  if (locked && stage === "main") {
    const started = r.game.state === "in" || r.game.state === "post";
    const text = lockedReason(
      { short: r.short, gameState: r.game.state, kickoffLabel: started ? null : r.kickoff ? formatKickoff(r.kickoff, data.timezone) : null, slotLabel: (fromDef ? slotName(fromDef) : r.rosterStatus === "ACTIVE" ? "on your bench" : null), they: r.pos === "DEF" },
      week,
      { lineup: { lockType: data.lockType, lockOffsetMinutes: data.lockOffsetMinutes } },
    );
    return (
      <Modal
        open
        onClose={close}
        title={`${r.short} ${r.pos === "DEF" ? "Are" : "Is"} Locked`}
        subtitle={`Week ${week}`}
        footer={
          <Button variant="secondary" size="lg" className="w-full" onClick={close}>
            OK
          </Button>
        }
      >
        <p className="text-body text-ink [text-wrap:pretty]">{text}</p>
        {manage && actions && actions.drop.ok && (
          <ButtonStack className="mt-4">
            <ButtonCard title="Drop Player" danger icon={<Icon name="close" size={18} />} onClick={openDrop} />
          </ButtonStack>
        )}
      </Modal>
    );
  }

  if (stage === "drop" && actions)
    return <DropSheet open onClose={close} teamId={data.teamId} row={r} salaryCapOn={data.showSalary} backLabel={`Move ${r.short}`} onBack={() => setStage("main")} block={reserveBlock} />;

  // ── a reserve move's confirm (the same sheet the desktop ⋯ menu opens) ──
  if (stage === "ir" || stage === "taxi" || stage === "activate" || stage === "promote") {
    const kind = stage;
    return (
      <ReserveConfirmSheet
        kind={kind}
        row={r}
        opts={{ irPolicy: data.irPolicy, taxiCanStart: data.taxiCanStart }}
        block={reserveBlock}
        onConfirm={() => onReserve(kind, r.playerId)}
        onClose={close}
        backLabel={`Move ${r.short}`}
        onBack={() => setStage("main")}
      />
    );
  }

  // ── the Move sheet ──
  const m = editable ? moveOptions(assign, slots, players, playerId, settings) : null;
  const lineupMsg = (pid: string, slotLabel: string | null) => `${rowsById.get(pid)?.short ?? "Player"} moved to ${slotLabel ?? "bench"}`;
  const pick = (next: Assignment, msg: string) => {
    onLineup(next, msg);
    close();
  };
  const reserve = (kind: ReserveKind) => setStage(kind);
  const okAvail = (a: { ok: boolean; reason?: string }): MoveAvail => (a.ok ? { ok: true } : { ok: false, reason: a.reason ?? "Not allowed right now." });

  const dests: React.ReactNode[] = [];
  if (m?.bench && fromDef)
    dests.push(<DestRow key="bn" code="BN" glyph="arrowDown" title="Bench" sub={`Leaves ${slotName(fromDef)} empty`} avail={m.bench.avail} onPick={() => pick(m.bench!.next, lineupMsg(playerId, null))} />);
  if (manage && actions) {
    if (IR_STATUSES.has(r.rosterStatus) && data.limits.irSlots > 0)
      dests.push(<DestRow key="ir" code="IR" glyph="plus" title="Injured Reserve" sub="Frees a bench spot" avail={okAvail(actions.ir)} onPick={() => reserve("ir")} />);
    if (r.rosterStatus === "ACTIVE" && data.limits.taxiSlots > 0)
      dests.push(<DestRow key="tx" code="TAXI" glyph="plus" title="Taxi Squad" sub="Frees a bench spot" avail={okAvail(actions.taxi)} onPick={() => reserve("taxi")} />);
    if (r.rosterStatus === "IR") dests.push(<DestRow key="act" code="BN" glyph="arrowDown" title="Activate" sub="Back onto your bench" avail={okAvail(actions.activate)} onPick={() => reserve("activate")} action="Activate" />);
    if (r.rosterStatus === "TAXI") dests.push(<DestRow key="pro" code="BN" glyph="arrowDown" title="Promote" sub="Up to your bench" avail={okAvail(actions.promote)} onPick={() => reserve("promote")} action="Promote" />);
  }
  const canStartNow = !!p && canStart(p);
  const hurtNote = !from && p && canStartNow && cantPlay(p.injuryStatus);

  return (
    <Modal open onClose={close} title={`Move ${r.short}`} subtitle={subtitle}>
      <div ref={fitLines}>
      {!editable && canStartNow && data.readOnlyReason && <Note className="pt-0">{data.readOnlyReason}</Note>}
      {hurtNote && <Note className="pt-0">{`${r.short} is listed ${p!.injuryStatus} this week, so he may not play.`}</Note>}
      {m && m.startInstead.length > 0 && (
        <Group title="Start Instead">
          {m.startInstead.map((o) => {
            const b = rowsById.get(o.playerId)!;
            return (
              <OptionButton key={o.playerId} avail={o.avail} label={`Start ${b.short} instead`} onPick={() => pick(o.next, lineupMsg(o.playerId, fromDef ? slotName(fromDef) : null))}>
                <SheetPlayerRow r={b} slot="BN" cols={cols(b)} view={view} season={season} nameExtra={o.best ? <BestTag /> : undefined} />
              </OptionButton>
            );
          })}
        </Group>
      )}
      {m && m.spots.length > 0 && (
        <Group title={from ? "Swap Spots" : "Start At"}>
          {m.spots.map((o) => {
            const def = slotDef(slots, o.slot)!;
            const occ = o.occupant ? rowsById.get(o.occupant) : undefined;
            const label = occ ? (from ? `Swap with ${occ.short} at ${slotName(def)}` : `Start at ${slotName(def)} over ${occ.short}`) : `Start at ${slotName(def)} (empty)`;
            return (
              <OptionButton key={o.slot} avail={o.avail} label={label} onPick={() => pick(o.next, lineupMsg(playerId, slotName(def)))}>
                {occ ? (
                  <SheetPlayerRow r={occ} slot={def.key} cols={cols(occ)} view={view} season={season} nameExtra={o.best ? <BestTag /> : undefined} />
                ) : (
                  <div className="flex min-h-16 items-center gap-2 py-1.5">
                    <SlotPill slot={def.key} />
                    <span aria-hidden className="grid h-12 w-14 shrink-0 place-items-center">
                      <span className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-muted">
                        <Icon name="plus" size={16} />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-headline text-muted">Empty</span>
                      <span className="block text-footnote text-muted">Start him at {slotName(def)}</span>
                    </span>
                    {o.best && <BestTag />}
                  </div>
                )}
              </OptionButton>
            );
          })}
        </Group>
      )}
      {dests.length > 0 && <Group title="Move To">{dests}</Group>}
      <Group title="Now">
        <SheetPlayerRow r={r} slot={curCode} slotActive cols={cols(r)} view={view} season={season} />
      </Group>
      {m && !m.startInstead.length && !m.spots.length && !dests.length && (
        <Note>{editable ? `There's nowhere to move ${r.short} right now.` : (data.readOnlyReason ?? "This lineup can't be changed.")}</Note>
      )}
      {manage && actions && r.rosterStatus !== "GONE" && (
        <ButtonStack className="mt-4">
          {/* a drop that isn't allowed is dimmed with its reason (like IR / Taxi above), not a tap-to-find-out toast */}
          <ButtonCard
            title="Drop Player"
            danger
            icon={<Icon name="close" size={18} />}
            disabled={!actions.drop.ok}
            subtitle={actions.drop.ok ? undefined : <span className="whitespace-normal [text-wrap:pretty]">{actions.drop.reason ?? "Not allowed right now."}</span>}
            onClick={openDrop}
          />
        </ButtonStack>
      )}
      </div>
    </Modal>
  );
}

/** The best option's tag: the status pill with the win dot (S5: the word stays on grey). */
function BestTag() {
  return (
    <Badge variant="status" tone="win" className="h-[18px] px-1.5">
      Best
    </Badge>
  );
}

/** Fill an empty starting spot: eligible bench players (best projection first) and Find Players. */
export function FillSheet({
  slot,
  onClose,
  data,
  rowsById,
  assign,
  players,
  view,
  onLineup,
}: {
  slot: string | null;
  onClose: () => void;
  data: LineupEditorData;
  rowsById: Map<string, RosterRow>;
  assign: Assignment;
  players: Map<string, LineupPlayerInfo>;
  view: RosterView;
  onLineup: (next: Assignment, message: string) => void;
}) {
  const fitLines = useFitGameLines();
  if (!slot) return null;
  const def = slotDef(data.slots, slot);
  if (!def) return null;
  const starters = starterSet(assign);
  const options = [...players.values()]
    .filter((p) => !starters.has(p.id) && canStart(p) && !p.locked && slotAccepts(def, p.pos))
    .sort((a, b) => Number(cantPlay(a.injuryStatus) || a.onBye) - Number(cantPlay(b.injuryStatus) || b.onBye) || b.projected - a.projected);
  const pos = def.eligible.length === 1 ? def.eligible[0] : def.eligible.every((e) => ["RB", "WR", "TE"].includes(e)) ? "FLEX" : null;
  const find = `/moves?seg=waivers${pos ? `&pos=${pos}` : ""}`;
  return (
    <Modal open onClose={onClose} title={`Fill ${slotName(def)}`} subtitle={`Week ${data.week} · your ${slotName(def)} spot is empty`}>
      <div ref={fitLines}>
      {options.length ? (
        <Group title="Start">
          {options.map((p) => {
            const r = rowsById.get(p.id)!;
            const next = applyFix(assign, slot, p.id);
            return (
              <OptionButton
                key={p.id}
                // the empty-slot rule: with another spot still open, saveLineupAction would refuse this fill
                avail={emptyRuleCheck(assign, next, data.slots, players, { roster: { allowEmptyStarterSlots: data.allowEmptyStarterSlots } })}
                label={`Start ${r.short} at ${slotName(def)}`}
                onPick={() => {
                  onLineup(next, `${r.short} moved to ${slotName(def)}`);
                  onClose();
                }}
              >
                <SheetPlayerRow r={r} slot={r.rosterStatus === "TAXI" ? "TAXI" : "BN"} cols={viewColumns(view, r.game.state === "pre" || r.game.state === "bye" ? "pre" : "live", { showSalary: data.showSalary, showContracts: data.showContracts })} view={view} season={data.season} />
              </OptionButton>
            );
          })}
        </Group>
      ) : (
        <EmptyRow icon={<Icon name="jersey" size={20} />} title={`No One on Your Bench Can Play ${slotName(def)}`} sub="Add a free agent who can." />
      )}
      <ButtonStack className="mt-4">
        <ButtonCard href={find} title="Find Players" subtitle={`Free agents who can play ${slotName(def)}`} icon={<Icon name="magnifier" size={18} />} />
      </ButtonStack>
      </div>
    </Modal>
  );
}
