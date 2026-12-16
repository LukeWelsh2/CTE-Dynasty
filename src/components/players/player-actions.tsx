"use client";
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Free-agency actions (Stage 4 shared piece, S4-A): Add, Claim with a Waiver Budget bid, Drop (dead-money preview, no
// Undo), Trade, Watch. Every sheet loads a fresh quote from /api/players/[id]/quote, so cap, roster and budget numbers
// are current; the writes go through the existing server actions (@/lib/players/actions → @/lib/roster-ops), whose
// validation is unchanged (the sheet shows the same words: bidProblem / validateBid in @/lib/players/logic).
//
// FROZEN PROPS (add optional props only):
//
//   <PlayerActionButton playerId playerName action="add"|"claim"|"blocked"|"drop"|"trade"|null blockedReason?
//       pendingClaim?={ id, bid } ownerTeamId? size?="xs"|"sm" compact? className? onDone? />
//                                    a labelled button (table cells, the card, the profile header); compact = a 40px
//                                    round icon button
//   <AcquireLead playerId playerName action blockedReason? pendingClaim? claim?={ short, label, why } onDone? />
//                                    the 36px lead of a research / search row: our blue ⊕ (a claim's date under it, "12/16"),
//                                    a pending claim's bid, a grey lock that says why on tap; nothing for other actions
//   <AcquireDialog playerId onClose onDone? backLabel? onBack? />
//                                    the Add / Claim sheet: Waiver Budget bid stepper (minimum, budget left, steps),
//                                    optional drop picker with each drop's dead money, salary / contract / cap room /
//                                    roster tiles, the league's acquisition limits and fee, the auction-pool and
//                                    locked-game rules (the quote's reason), Cancel Claim for a pending claim
//   <DropDialog playerId onClose onDone? backLabel? onBack? />
//                                    the drop confirm sheet: "Drop J. Player?", dead money this season + future, cap
//                                    room this season before → after, waiver hours; "Keep Him" / "Drop Player"
//   <DropConfirm playerId onCancel onDone? className? />
//                                    the same confirm as an inline box (the player card's Overview, REF/28)
//   <WatchStar playerId watched playerName className? />
//   <OwnPlayerMenu playerId playerName onDone? />
//                                    your own player's "…" menu in a research table's Owner cell (I-168): Drop Player…
//                                    opens DropDialog
//   usePlayerQuote(playerId) → { quote, error, reload }
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { ArrowLeftRight, Clock, Loader2, Lock as LockGlyph, Minus, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { Dropdown, Modal } from "@/components/ui/client";
import { Alert, Button, Note, StatTile, TeamName, buttonClass, menuItemClass, menuLabelClass } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { acquirePlayerAction, cancelClaimAction, dropPlayerAction, toggleWatchAction } from "@/lib/players/actions";
import type { DropCandidate, PlayerQuote } from "@/lib/players/acquire";
import { acquireCapVerdict, bidProblem, type PlayerRowData } from "@/lib/players/logic";
import { shortName } from "@/lib/team/format";
import { cn, fmtMoney } from "@/lib/utils";

type ActionKind = "add" | "claim" | "blocked" | "drop" | "trade" | null;

export interface PlayerActionProps {
  playerId: string;
  playerName: string;
  action: ActionKind;
  blockedReason?: string | null;
  pendingClaim?: { id: string; bid: number } | null;
  ownerTeamId?: string | null;
  size?: "xs" | "sm";
  className?: string;
  /** called after a successful add / claim / drop */
  onDone?: () => void;
}

const money = fmtMoney;
const yrs = (n: number) => `${n} yr${n === 1 ? "" : "s"}`;

/** Primary action button for a player (table cell, card or profile header). `compact`: a 40px icon button for phone
 * lists (the aria-label names the action; a pending claim still shows its bid). */
export function PlayerActionButton({ playerId, playerName, action, blockedReason, pendingClaim, ownerTeamId, size = "xs", className, onDone, compact }: PlayerActionProps & { compact?: boolean }) {
  const [open, setOpen] = useState<"acquire" | "drop" | null>(null);
  if (!action) return null;
  // compact: a 40px round icon button (phone rows); xs: 40px on phones, dense from sm (table cells)
  const sz = compact ? "h-10 min-w-10 rounded-full px-0 sm:h-10" : size === "xs" ? "h-10 px-3 text-footnote sm:h-7 sm:px-2" : "";
  const icon = compact ? 18 : 12;
  const label = (text: string) => (compact ? <span className="sr-only">{text}</span> : text);
  if (action === "trade")
    return (
      <Link href={`/trades/new?team=${ownerTeamId}&player=${playerId}`} className={buttonClass("secondary", size, cn(sz, className))} aria-label={`Propose a trade for ${playerName}`} title={compact ? "Propose a trade" : undefined}>
        <ArrowLeftRight size={icon} /> {label("Trade")}
      </Link>
    );
  if (action === "blocked")
    // a button (not a bare span) so a tap on a phone, where there is no hover title, still explains why
    return (
      <button
        type="button"
        aria-disabled="true"
        title={blockedReason ?? "Unavailable"}
        onClick={() => toast.info(blockedReason ?? `${playerName} can't be added right now.`)}
        className={buttonClass("secondary", size, cn(sz, "cursor-not-allowed opacity-dim", className))}
        aria-label={`${playerName} is locked: ${blockedReason ?? ""}`}
      >
        <LockGlyph size={icon} /> {label("Locked")}
      </button>
    );
  const bidText = pendingClaim && pendingClaim.bid > 0 ? `$${pendingClaim.bid}` : null;
  return (
    <>
      {action === "drop" ? (
        <button type="button" onClick={() => setOpen("drop")} className={buttonClass("secondary", size, cn(sz, "text-loss", className))} aria-label={`Drop ${playerName}`} title={compact ? "Drop" : undefined}>
          <Minus size={icon} /> {label("Drop")}
        </button>
      ) : action === "claim" ? (
        <button
          type="button"
          onClick={() => setOpen("acquire")}
          className={buttonClass("primary", size, cn(sz, compact && bidText && "gap-1 px-2.5", className))}
          aria-label={pendingClaim ? `Edit claim on ${playerName}${bidText ? ` (${bidText} bid)` : ""}` : `Claim ${playerName}`}
          title={compact ? (pendingClaim ? "Edit waiver claim" : "Place waiver claim") : undefined}
        >
          {/* compact: a blue "+" means "claim him off waivers"; the clock marks a claim already placed */}
          {compact && !pendingClaim ? <Plus size={icon} /> : <Clock size={compact && bidText ? 14 : icon} />}{" "}
          {compact ? (bidText ? <span className="text-footnote font-bold">{bidText}</span> : label(pendingClaim ? "Claim placed" : "Claim")) : pendingClaim ? (bidText ? `Claim ${bidText}` : "Claim Placed") : "Claim"}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen("acquire")} className={buttonClass("primary", size, cn(sz, className))} aria-label={`Add ${playerName}`} title={compact ? "Add" : undefined}>
          <Plus size={icon} /> {label("Add")}
        </button>
      )}
      {open === "acquire" && <AcquireDialog playerId={playerId} onClose={() => setOpen(null)} onDone={onDone} />}
      {open === "drop" && <DropDialog playerId={playerId} onClose={() => setOpen(null)} onDone={onDone} />}
    </>
  );
}

/**
 * Your own player's "…" menu in a research table's Owner cell (I-168: no Action column; the destructive Drop sits one
 * tap behind the menu instead of on every row). Drop Player… opens the drop confirm sheet (DropDialog).
 */
export function OwnPlayerMenu({ playerId, playerName, onDone }: { playerId: string; playerName: string; onDone?: () => void }) {
  const [drop, setDrop] = useState(false);
  return (
    <>
      <Dropdown
        align="right"
        menuLabel={`Actions for ${playerName}`}
        trigger={
          <button
            type="button"
            aria-label={`More actions for ${playerName}`}
            title="More actions"
            className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted transition-colors duration-press after:absolute after:-inset-2 after:content-[''] hover:bg-sunken hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:bg-pressed"
          >
            <Icon name="more" size={16} />
          </button>
        }
      >
        <div className={cn(menuLabelClass, "truncate")}>{playerName}</div>
        <button type="button" role="menuitem" onClick={() => setDrop(true)} className={cn(menuItemClass, "text-loss [&>svg]:text-loss")}>
          <Minus size={16} aria-hidden />
          Drop Player…
        </button>
      </Dropdown>
      {drop && <DropDialog playerId={playerId} onClose={() => setDrop(false)} onDone={onDone} />}
    </>
  );
}

/**
 * The lead column of a research / search row for a player you can go after: our blue ⊕ (add now), the ⊕ with the claim
 * date under it ("12/16": a waiver claim), your pending claim's bid under a clock, or a grey lock (tap says why). Other
 * actions (your player, another team's) leave the column empty: those rows lead with OwnerLead instead.
 */
export function AcquireLead({
  playerId,
  playerName,
  action,
  blockedReason,
  pendingClaim,
  claim,
  onDone,
  className,
}: {
  playerId: string;
  playerName: string;
  action: ActionKind;
  blockedReason?: string | null;
  pendingClaim?: { id: string; bid: number } | null;
  claim?: Pick<NonNullable<PlayerRowData["claim"]>, "short" | "label" | "why" | "clearsLabel"> | null;
  onDone?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = "relative flex h-[46px] w-9 flex-col items-center justify-center gap-0.5 after:absolute after:-inset-x-1 after:-inset-y-px after:content-['']";
  if (action === "blocked")
    return (
      <button
        type="button"
        aria-label={`${playerName} can't be added: ${blockedReason ?? "unavailable right now"}`}
        title={blockedReason ?? undefined}
        onClick={() => toast(blockedReason ?? `${playerName} can't be added right now.`)}
        className={cn(box, "text-muted transition-opacity duration-press active:opacity-50 active:duration-0", className)}
      >
        <Icon name="lock" size={18} />
      </button>
    );
  if (action !== "add" && action !== "claim") return <span aria-hidden className={cn("block h-[46px] w-9", className)} />;
  const why = claim?.why === "waivers" ? (claim.clearsLabel ? `on waivers until ${claim.clearsLabel}` : "on waivers") : claim?.why === "locked" ? "his game has started" : "adds go through waivers";
  const runs = claim?.label ? `; claims run ${claim.label}` : "";
  const label =
    action === "add"
      ? `Add ${playerName}`
      : pendingClaim
        ? `Edit your claim on ${playerName}${pendingClaim.bid > 0 ? ` ($${pendingClaim.bid} bid)` : ""}${runs}`
        : `Claim ${playerName}: ${why}${runs}`;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={action === "claim" && claim?.label ? `Claims run ${claim.label}` : undefined}
        onClick={() => setOpen(true)}
        className={cn(box, "text-accent transition-opacity duration-press active:opacity-50 active:duration-0", className)}
      >
        {pendingClaim ? <Icon name="clock" size={20} /> : <Icon name="plusCircle" size={22} />}
        {action === "claim" && (pendingClaim ? pendingClaim.bid > 0 : !!claim?.short) && (
          <span className={cn("numeral whitespace-nowrap text-footnote leading-none", pendingClaim ? "font-bold" : "text-muted")}>{pendingClaim ? `$${pendingClaim.bid}` : claim?.short}</span>
        )}
      </button>
      {open && <AcquireDialog playerId={playerId} onClose={() => setOpen(false)} onDone={onDone} />}
    </>
  );
}

/** Loads /api/players/[id]/quote (fresh on every open); `reload` fetches it again. */
export function usePlayerQuote(playerId: string) {
  const [quote, setQuote] = useState<PlayerQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    fetch(`/api/players/${encodeURIComponent(playerId)}/quote`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j as { error?: string }).error ?? "Couldn't load the player.");
        if (alive) setQuote(j as PlayerQuote);
      })
      .catch((e) => alive && setError(e instanceof TypeError ? "Couldn't load the player — check your connection and try again." : (e as Error).message));
    return () => {
      alive = false;
    };
  }, [playerId, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { quote, error, reload };
}

function Loading() {
  return (
    <div className="flex items-center justify-center py-10 text-muted" role="status" aria-label="Loading">
      <Loader2 className="animate-spin" size={20} />
    </div>
  );
}

/** The sheet's player line: photo block, name, position badge + NFL team + injury letter. */
function PlayerHead({ q, line }: { q: PlayerQuote; line?: React.ReactNode }) {
  const p = q.player;
  return (
    <div className="flex min-h-16 items-center gap-2 pb-2">
      <HeadshotBadge variant="cutout" player={{ id: p.id, fullName: p.fullName, position: p.position, espnId: p.espnId }} nflTeam={p.team} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-headline text-ink" title={p.fullName}>
          {p.fullName}
        </div>
        <div className="flex h-[15px] min-w-0 items-center gap-1 text-footnote text-muted">
          <PosPill pos={p.position} />
          {p.position !== "DEF" && <span className="shrink-0">{p.team ?? "FA"}</span>}
          <InjuryLetter status={p.injuryStatus} />
          {line && <span className="min-w-0 truncate">· {line}</span>}
        </div>
      </div>
    </div>
  );
}

/** The quote's claim reason as a sentence ("On waivers" → "He was dropped recently and is on waivers."). */
function claimReason(reason: string | null): string {
  if (!reason) return "";
  if (reason === "On waivers") return "He was dropped recently and is on waivers.";
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

/** Dead money a drop leaves this season and in later seasons. */
function deadSplit(dead: { season: number; amount: number }[], season: number) {
  const now = dead.filter((d) => d.season === season).reduce((a, d) => a + d.amount, 0);
  const later = dead.filter((d) => d.season !== season && d.amount > 0).sort((a, b) => a.season - b.season);
  const total = dead.reduce((a, d) => a + d.amount, 0);
  return { now, later, total };
}

export function AcquireDialog({ playerId, onClose, onDone, backLabel, onBack }: { playerId: string; onClose: () => void; onDone?: () => void; backLabel?: string; onBack?: () => void }) {
  const { quote: q, error } = usePlayerQuote(playerId);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [bid, setBid] = useState<string>("");
  const [dropId, setDropId] = useState<string | null>(null);
  const [inited, setInited] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!q || inited) return;
    setInited(true);
    if (q.existingClaim) {
      setBid(String(q.existingClaim.bid));
      setDropId(q.existingClaim.dropPlayerId);
    } else setBid(String(q.fab.min));
  }, [q, inited]);

  const isClaim = q?.mode === "claim";
  const usesBudget = !!q && isClaim && q.fab.enabled;
  const bidNum = usesBudget ? (bid.trim() === "" ? NaN : Number(bid)) : 0;
  const step = q?.fab.step ?? 1;
  const bidError = usesBudget && q ? (bid.trim() === "" ? "Enter a bid." : bidProblem(bidNum, { min: q.fab.min, step, balance: q.fab.balance })) : null;
  const pendingTotal = usesBudget && q ? q.fab.pendingBids + (Number.isFinite(bidNum) ? bidNum : 0) : 0;
  const salary = useMemo(() => {
    if (!q) return 0;
    const r = q.salaryRule;
    let s = r.equalsBid ? Math.round((Number.isFinite(bidNum) ? bidNum : 0) * r.multiplier) : r.min;
    s = Math.max(r.min, s);
    if (r.max !== null) s = Math.min(r.max, s);
    return s;
  }, [q, bidNum]);
  const drop = q?.dropCandidates.find((d) => d.id === dropId) ?? null;
  const dropDeadNow = drop && q ? deadSplit(drop.deadMoney, q.season).now : 0;
  const capVerdict = q ? acquireCapVerdict(q.cap, salary - (drop?.capHit ?? 0) + dropDeadNow) : null;
  const capAfter = capVerdict?.spaceAfter ?? 0;
  const activeAfter = q ? q.roster.active + 1 - (drop?.status === "ACTIVE" ? 1 : 0) : 0;
  const needsDrop = !!q && activeAfter > q.roster.max;
  const overCap = !!capVerdict?.blocked;
  const canSubmit = !!q && (q.mode === "add" || q.mode === "claim") && !q.blockers.length && !bidError && !needsDrop && !overCap && !drop?.locked;

  const done = (message: string) => {
    toast.success(message);
    onClose();
    onDone?.();
    router.refresh();
  };
  const submit = () => {
    setTouched(true);
    if (!canSubmit) return;
    start(async () => {
      try {
        const res = await acquirePlayerAction({ playerId, dropPlayerId: dropId, bid: usesBudget ? bidNum : undefined });
        if (res.ok) done(res.message ?? "Done");
        else toast.error(res.error);
      } catch {
        toast.error("Couldn't reach the league — check your connection and try again.");
      }
    });
  };
  const cancel = () =>
    start(async () => {
      if (!q?.existingClaim) return;
      try {
        const res = await cancelClaimAction({ claimId: q.existingClaim.id });
        if (res.ok) done(res.message ?? "Claim cancelled.");
        else toast.error(res.error);
      } catch {
        toast.error("Couldn't reach the league — check your connection and try again.");
      }
    });

  const short = q ? shortName(q.player.fullName, q.player.position) : "";
  const title = !q ? (error ? "Player" : "Loading…") : q.mode === "claim" ? (q.existingClaim ? "Edit Claim" : `Claim ${short}`) : q.mode === "add" ? `Add ${short}` : q.player.fullName;
  const subtitle = !q
    ? undefined
    : q.mode === "claim"
      ? q.processAtLabel
        ? `Claims run ${q.processAtLabel}`
        : "Claims run at the next waiver run"
      : q.mode === "add"
        ? "Free agent · joins your roster now"
        : undefined;
  const acting = !!q && (q.mode === "add" || q.mode === "claim");
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      backLabel={backLabel}
      onBack={onBack}
      footer={
        acting ? (
          <>
            {q.existingClaim && (
              <Button variant="danger" onClick={cancel} disabled={pending} className="sm:mr-auto">
                Cancel Claim
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              {q.existingClaim ? "Close" : "Cancel"}
            </Button>
            <Button onClick={submit} disabled={!canSubmit || pending} aria-describedby={bidError ? "bid-problem" : undefined}>
              {pending && <Loader2 size={14} className="animate-spin" />}
              {isClaim ? (q.existingClaim ? "Update Claim" : "Place Claim") : "Add Player"}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {!q && !error && <Loading />}
      {q && (
        <div className="space-y-4 pb-1">
          <PlayerHead
            q={q}
            line={q.owner ? <TeamName team={{ id: q.owner.teamId, name: q.owner.name }} manager={q.owner.manager} wrap /> : q.mode === "claim" ? "On waivers" : "Free agent"}
          />
          {q.blockers.map((b) => (
            <Alert key={b} tone="error">
              {b}
            </Alert>
          ))}
          {q.mode === "owned" && q.owner && (
            <Note className="py-0 text-callout">
              {q.player.fullName} is on <TeamName team={{ id: q.owner.teamId, name: q.owner.name }} manager={q.owner.manager} wrap />. Propose a trade instead.
            </Note>
          )}
          {q.mode === "mine" && <Note className="py-0 text-callout">{q.player.fullName} is already on your roster.</Note>}
          {q.mode === "blocked" && <Alert tone="warn">{q.reason}</Alert>}
          {q.mode === "claim" && (
            <p className="text-callout text-ink">
              <b>Waiver claim.</b> {claimReason(q.reason)} {q.fab.enabled ? "The highest bid wins." : "Claims go in waiver priority order."}
              {q.existingClaim && (
                <span className="mt-1 block text-muted">
                  You already have a claim on him{q.fab.enabled ? ` (${money(q.existingClaim.bid)})` : ""}. Saving replaces it.
                </span>
              )}
            </p>
          )}

          {acting && (
            <>
              {usesBudget && (
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor="waiver-bid" className="t-label text-muted">
                      Waiver Budget Bid
                    </label>
                    <span className="text-footnote text-muted">
                      {money(q.fab.balance)} left · minimum {money(q.fab.min)}
                      {step > 1 ? ` · ${money(step)} steps` : ""}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Lower the bid"
                      disabled={Number.isFinite(bidNum) && bidNum <= q.fab.min}
                      onClick={() => {
                        setTouched(true);
                        setBid(String(Math.max(q.fab.min, (Number.isFinite(bidNum) ? bidNum : q.fab.min) - step)));
                      }}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 disabled:opacity-dim"
                    >
                      <Minus size={18} aria-hidden />
                    </button>
                    <span className="relative min-w-0 flex-1">
                      <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-headline text-muted">
                        $
                      </span>
                      <input
                        id="waiver-bid"
                        type="number"
                        inputMode="numeric"
                        min={q.fab.min}
                        max={q.fab.balance}
                        step={step}
                        value={bid}
                        onChange={(e) => {
                          setTouched(true);
                          setBid(e.target.value);
                        }}
                        className={cn("input h-11 w-full pl-8 text-center text-headline tabular-nums", touched && bidError && "border-loss focus:border-loss")}
                        aria-invalid={!!bidError}
                        aria-describedby={bidError ? "bid-problem" : "bid-help"}
                      />
                    </span>
                    <button
                      type="button"
                      aria-label="Raise the bid"
                      disabled={Number.isFinite(bidNum) && bidNum + step > q.fab.balance}
                      onClick={() => {
                        setTouched(true);
                        setBid(String(Math.min(Math.max(q.fab.min, q.fab.balance - (q.fab.balance % step)), (Number.isFinite(bidNum) ? bidNum : q.fab.min) + step)));
                      }}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sunken text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 disabled:opacity-dim"
                    >
                      <Plus size={18} aria-hidden />
                    </button>
                  </div>
                  {bidError ? (
                    <p id="bid-problem" role="alert" className="mt-1.5 text-footnote text-loss">
                      {bidError}
                    </p>
                  ) : pendingTotal > q.fab.balance ? (
                    <p id="bid-help" className="mt-1.5 text-footnote text-warn">
                      Your pending bids would total {money(pendingTotal)}, more than your {money(q.fab.balance)}. Lower-ranked claims fail if earlier ones win.
                    </p>
                  ) : (
                    <p id="bid-help" className="mt-1.5 text-footnote text-muted">
                      Only a winning bid is taken from your Waiver Budget.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <StatTile label="Salary" value={money(salary)} sub={q.salaryRule.equalsBid ? (q.salaryRule.multiplier === 1 ? "Equals the bid" : `Bid × ${q.salaryRule.multiplier}`) : "League minimum"} />
                <StatTile label="Contract" value={yrs(q.contractYears)} sub={`Through ${q.season + q.contractYears - 1}`} />
                <StatTile label="Cap Room After" value={q.cap.enabled ? money(capAfter) : "–"} sub={q.cap.enabled ? `Now ${money(q.cap.space)}` : "No cap"} tone={overCap ? "bad" : undefined} />
                <StatTile label="Active Roster" value={`${Math.min(activeAfter, 999)} of ${q.roster.max}`} sub={`Now ${q.roster.active}`} tone={needsDrop ? "bad" : undefined} />
              </div>
              {(q.limits.weekMax !== null || q.limits.seasonMax !== null || q.addFee > 0) && (
                <Note className="py-0">
                  {q.limits.weekMax !== null && `Adds this week: ${q.limits.weekUsed} of ${q.limits.weekMax}. `}
                  {q.limits.seasonMax !== null && `Adds this season: ${q.limits.seasonUsed} of ${q.limits.seasonMax}. `}
                  {q.addFee > 0 && `League fee: ${money(q.addFee)} per add${isClaim ? " (only if the claim wins)" : ""}, collected with dues.`}
                </Note>
              )}

              <DropPicker q={q} value={dropId} onChange={setDropId} required={q.roster.full} />
              {needsDrop && <Alert tone="error">Your active roster is full ({q.roster.max}). Choose an active player to drop.</Alert>}
              {overCap && (
                <Alert tone="error">
                  This move puts you {money(-capAfter)} over the {money(q.cap.cap)} {q.cap.limitLabel}. Drop a bigger contract to make room.
                </Alert>
              )}
              {!!capVerdict?.warnOver && q.cap.limit !== null && (
                <Alert tone="warn">
                  This move puts you {money(capVerdict.warnOver)} over the {money(q.cap.limit)} {q.cap.limitLabel}. It&apos;s allowed because the cap is only a warning right now.
                </Alert>
              )}
              {drop?.locked && (
                <Alert tone="error">
                  {drop.fullName} can&apos;t be dropped: {(drop.lockReason ?? "locked").toLowerCase()}.
                </Alert>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

const POS_ORDER = ["QB", "RB", "WR", "TE", "K", "DEF"];

function DropPicker({ q, value, onChange, required }: { q: PlayerQuote; value: string | null; onChange: (v: string | null) => void; required: boolean }) {
  const rank = (p: string) => (POS_ORDER.includes(p) ? POS_ORDER.indexOf(p) : POS_ORDER.length);
  const list = [...q.dropCandidates].sort((a, b) => rank(a.position) - rank(b.position) || b.salary - a.salary);
  return (
    <fieldset>
      <legend className="t-label text-muted">{required ? "Drop a Player · Required" : "Drop a Player · Optional"}</legend>
      <div className="scroll-thin mt-2 max-h-[min(18rem,40vh)] overflow-y-auto overscroll-contain rounded-card ring-1 ring-inset ring-line">
        {!required && (
          <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-line px-3 py-2 active:bg-pressed">
            <input type="radio" name="drop" checked={value === null} onChange={() => onChange(null)} className="h-4 w-4 accent-accent" />
            <span className="text-callout text-muted">No drop</span>
          </label>
        )}
        {list.map((d) => (
          <DropOption key={d.id} d={d} season={q.season} checked={value === d.id} onChange={() => onChange(d.id)} />
        ))}
      </div>
    </fieldset>
  );
}

function DropOption({ d, season, checked, onChange }: { d: DropCandidate; season: number; checked: boolean; onChange: () => void }) {
  const dead = deadSplit(d.deadMoney, season);
  return (
    <label
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 active:bg-pressed",
        checked && "bg-accent/[0.08]",
        d.locked && "cursor-not-allowed opacity-dim",
      )}
    >
      <input type="radio" name="drop" disabled={d.locked} checked={checked} onChange={onChange} aria-label={`Drop ${d.fullName}`} className="h-4 w-4 shrink-0 accent-accent" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-subhead font-bold text-ink">{d.fullName}</span>
          <InjuryLetter status={d.injuryStatus} />
          {d.locked && <Icon name="lock" size={12} className="shrink-0 text-muted" title="Can't be dropped" />}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-footnote text-muted">
          <PosPill pos={d.position} />
          <span className="truncate">
            {d.position !== "DEF" && `${d.team ?? "FA"} · `}
            {money(d.salary)} · {yrs(d.contractYears)}
            {d.status !== "ACTIVE" && ` · ${d.status === "IR" ? "IR" : d.status === "TAXI" ? "Taxi" : d.status}`}
            {d.lockReason && ` · ${d.lockReason}`}
          </span>
        </span>
      </span>
      <span className={cn("shrink-0 text-right text-footnote tabular-nums", dead.total ? "text-loss" : "text-muted")}>
        {dead.total ? (
          <>
            <span className="block font-bold">{money(dead.now)} dead</span>
            {dead.total > dead.now && <span className="block">{money(dead.total)} in all</span>}
          </>
        ) : (
          "No dead money"
        )}
      </span>
    </label>
  );
}

/**
 * The drop preview (REF/28): dead money this season and later (red total), cap room this season before → after, how
 * long he sits on waivers, and that a drop can't be undone.
 */
function DropPreview({ q }: { q: PlayerQuote }) {
  const dead = deadSplit(q.drop?.deadMoney ?? [], q.season);
  const capHit = q.drop?.capHit ?? 0;
  const after = q.cap.space + capHit - dead.now;
  const parts = [...(dead.now ? [{ season: q.season, amount: dead.now }] : []), ...dead.later];
  return (
    <div className="text-callout text-ink">
      {q.mode !== "mine" && <p className="pb-3 text-loss">{q.player.fullName} is not on your roster.</p>}
      {q.drop?.blocked && <p className="pb-3 text-loss">{q.drop.blocked}</p>}
      <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <div className="font-bold">Dead money</div>
          <div className="text-footnote text-muted">{parts.length ? parts.map((d) => `${money(d.amount)} in ${d.season}`).join(" · ") : "None: he can be released for free"}</div>
        </div>
        <div className={cn("t-figure shrink-0 text-figure", dead.total ? "text-loss" : "text-muted")}>{money(dead.total)}</div>
      </div>
      {q.cap.enabled && (
        <div className="flex items-center justify-between gap-3 border-b border-line py-3">
          <div className="min-w-0">
            <div className="font-bold">Cap room this season</div>
            <div className="text-footnote text-muted">
              {capHit > 0 ? `His ${money(capHit)} salary comes off` : "His salary doesn't count right now"}
              {dead.now > 0 ? `; ${money(dead.now)} stays as dead money` : ""}
            </div>
          </div>
          <div className="t-figure shrink-0 text-figure">
            <span className="text-muted">{money(q.cap.space)} → </span>
            <span className={after < 0 ? "text-loss" : undefined}>{money(after)}</span>
          </div>
        </div>
      )}
      <p className="pt-3 text-footnote text-muted">
        {q.waiverHours > 0 ? `He goes on waivers for ${q.waiverHours} hours.` : "He becomes a free agent right away."} A drop can&apos;t be undone.
      </p>
    </div>
  );
}

function useDrop(playerId: string, q: PlayerQuote | null, onDone?: () => void, onClose?: () => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const can = !!q && q.mode === "mine" && !q.drop?.blocked;
  const run = () =>
    start(async () => {
      try {
        const res = await dropPlayerAction({ playerId });
        if (res.ok) {
          toast.success(res.message ?? "Dropped.");
          onClose?.();
          onDone?.();
          router.refresh();
        } else toast.error(res.error);
      } catch {
        toast.error("Couldn't reach the league — check your connection and try again.");
      }
    });
  return { pending, can, run };
}

/** The drop confirm sheet (D-drop: confirm with the dead-money preview; no Undo). */
export function DropDialog({ playerId, onClose, onDone, backLabel, onBack }: { playerId: string; onClose: () => void; onDone?: () => void; backLabel?: string; onBack?: () => void }) {
  const { quote: q, error } = usePlayerQuote(playerId);
  const { pending, can, run } = useDrop(playerId, q, onDone, onClose);
  return (
    <Modal
      open
      onClose={onClose}
      title={q ? `Drop ${shortName(q.player.fullName, q.player.position)}?` : error ? "Drop Player" : "Loading…"}
      size="sm"
      backLabel={backLabel}
      onBack={onBack}
      footer={
        <>
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={onClose}>
            Keep Him
          </Button>
          <Button variant="danger" className="flex-1 sm:flex-none" onClick={run} disabled={!can || pending}>
            {pending && <Loader2 size={14} className="animate-spin" />} Drop Player
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {!q && !error && <Loading />}
      {q && (
        <>
          <PlayerHead q={q} line={q.owner ? `${money(q.owner.salary)} · ${yrs(q.owner.contractYears)}` : undefined} />
          <DropPreview q={q} />
        </>
      )}
    </Modal>
  );
}

/** The drop confirm as an inline box (the player card's Overview): title, preview, "Keep Him" / "Drop Player". */
export function DropConfirm({ playerId, onCancel, onDone, className }: { playerId: string; onCancel: () => void; onDone?: () => void; className?: string }) {
  const { quote: q, error } = usePlayerQuote(playerId);
  const { pending, can, run } = useDrop(playerId, q, onDone);
  return (
    <section aria-label="Confirm the drop" className={cn("rounded-card bg-surface p-4 ring-1 ring-line", className)}>
      <h3 className="pb-3 text-headline-lg text-ink">{q ? `Drop ${shortName(q.player.fullName, q.player.position)}?` : "Drop Player?"}</h3>
      {error && <p className="pb-3 text-callout text-loss">{error}</p>}
      {!q && !error && <Loading />}
      {q && <DropPreview q={q} />}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Keep Him
        </Button>
        <Button variant="danger" onClick={run} disabled={!can || pending}>
          {pending && <Loader2 size={14} className="animate-spin" />} Drop Player
        </Button>
      </div>
    </section>
  );
}

/** Watch-list star toggle */
export function WatchStar({ playerId, watched: initial, playerName, className }: { playerId: string; watched: boolean; playerName: string; className?: string }) {
  const [watched, setWatched] = useState(initial);
  const [pending, start] = useTransition();
  useEffect(() => setWatched(initial), [initial]);
  return (
    <button
      type="button"
      aria-pressed={watched}
      aria-label={watched ? `Remove ${playerName} from your watch list` : `Add ${playerName} to your watch list`}
      title={watched ? "On your watch list" : "Add to your watch list"}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setWatched((w) => !w);
          const res = await toggleWatchAction({ playerId });
          if (!res.ok) {
            setWatched((w) => !w);
            toast.error(res.error);
          } else if (typeof res.watched === "boolean") setWatched(res.watched);
        })
      }
      className={cn("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted transition-colors hover:text-accent", watched && "text-accent", className)}
    >
      <Star size={15} fill={watched ? "currentColor" : "none"} />
    </button>
  );
}
