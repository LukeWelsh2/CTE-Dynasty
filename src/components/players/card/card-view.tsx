"use client";
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The player card (Stage 4, S4-F): one card body, two hosts.
//
//   <PlayerCardSheet playerId onClose backLabel? onBack? initialTab? initialStory? />
//       the full-height v4 sheet (phones: from 24px under the status bar; ≥768px: a large centred dialog). Its own
//       browser-history entry (Back closes it), Escape, a focus trap and swipe-down to close. Opening a player from
//       inside the card stacks another sheet with "‹ Back". `initialStory` (a NewsItem id, with initialTab "news")
//       opens the card at that story's article (‹ News returns to the list); an id the card doesn't list shows the list.
//   <PlayerCardView host="page" playerId initial initialTab />
//       the same body as /players/[id]: the band under the app's top bar, the action pill on the band, the tabs
//       sticky under the top bar; switching tabs rewrites ?tab= in place.
//
// Data: the head and one tab's body come from GET /api/players/[id]/card?tab=… (the page passes them from the server);
// the other tabs load lazily (…&only=1). Actions reuse S4-A's sheets (AcquireDialog, DropConfirm, toggleWatchAction)
// and S2-A's Move sheet.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSheetHistory } from "@/components/ui/client";
import { Back, Close } from "@/components/ui/icons";
import { LiveDot } from "@/components/ui/core";
import { usePublishContext } from "@/components/ui/shell-context";
import { AcquireDialog, DropConfirm } from "@/components/players/player-actions";
import { toggleWatchAction } from "@/lib/players/actions";
import { bandFor, NEUTRAL_BAND } from "@/lib/nfl/team-colors";
import { cn } from "@/lib/utils";
import { Band, CardTabs } from "./band";
import { FitText, TabError, TabSkeleton } from "./bits";
import { ContractTab } from "./contract";
import { GameLogTab } from "./game-log";
import { CARD_TABS, cardTabParam, compactTitle, type CardTab } from "./logic";
import { CardMoveSheet } from "./move";
import { NewsTab } from "./news";
import { OverviewTab } from "./overview";
import { ActionPill } from "./pill";
import { StatsTab } from "./stats";
import type { CardContract, CardHead, CardLog, CardNews, CardOverview, CardPayload, CardStats, CardTabData } from "./types";

type Bodies = { overview?: CardOverview; log?: CardLog; news?: CardNews; stats?: CardStats; contract?: CardContract };

const OUT = new Set(["Out", "IR", "PUP", "Sus", "Suspended", "NFI", "COV"]);

function compactFor(head: CardHead) {
  const tw = head.thisWeek;
  const st = tw.bye ? "bye" : tw.game ? tw.game.state : "none";
  return compactTitle({
    pos: head.player.pos,
    nflTeam: head.player.team,
    state: st,
    proj: tw.proj,
    pts: tw.pts,
    clock: tw.game?.statusDetail ?? null,
    reserve: head.reserve,
    out: !!head.injury.status && OUT.has(head.injury.status),
    injuryWord: head.injury.status,
  });
}

/**
 * Load the head + tabs of one player's card; `reload` refetches after an action. Once the shown tab is in, the other
 * tabs load one after another in the background, so switching tabs is instant.
 */
function useCardData(playerId: string, initial: CardPayload | null | undefined, tab: CardTab) {
  const [head, setHead] = useState<CardHead | null>(initial?.head ?? null);
  const [bodies, setBodies] = useState<Bodies>(() => (initial ? { [initial.tab.tab]: initial.tab.data } : {}));
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(new Set<string>());
  const failed = useRef(new Set<CardTab>());
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    async (t: CardTab, withHead: boolean, replace = false, quiet = false) => {
      if (inflight.current.has(t)) return;
      inflight.current.add(t);
      if (!quiet) setError(null);
      try {
        const r = await fetch(`/api/players/${encodeURIComponent(playerId)}/card?tab=${t}${withHead ? "" : "&only=1"}`, { cache: "no-store" });
        if (!r.ok) throw new Error(r.status === 404 ? "This player couldn't be found." : r.status === 401 ? "Sign in again to see this player." : "Couldn't load this player.");
        const j = (await r.json()) as { head?: CardHead; tab: CardTabData };
        if (!alive.current) return;
        failed.current.delete(t);
        if (j.head) setHead(j.head);
        setBodies((b) => (replace ? { [j.tab.tab]: j.tab.data } : { ...b, [j.tab.tab]: j.tab.data }));
      } catch (e) {
        if (!alive.current) return;
        failed.current.add(t);
        // a background load stays quiet unless its tab is the one on screen now
        if (!quiet || tabRef.current === t) setError(e instanceof Error && e.message ? e.message : "Couldn't load this player. Check your connection and try again.");
      } finally {
        inflight.current.delete(t);
      }
    },
    [playerId],
  );

  useEffect(() => {
    if (!head) void load(tab, true);
    else if (!bodies[tab]) void load(tab, false);
  }, [tab, head, bodies, load]);

  // background: the next tab without a body (one at a time; a failed one is left for its own visit)
  useEffect(() => {
    if (!head || !bodies[tab]) return;
    const next = CARD_TABS.map((t) => t.key).find((k) => !bodies[k] && !failed.current.has(k) && !inflight.current.has(k));
    if (!next) return;
    const id = window.setTimeout(() => void load(next, false, false, true), 350);
    return () => window.clearTimeout(id);
  }, [head, bodies, tab, load]);

  const reload = useCallback(() => {
    failed.current.clear();
    return load(tab, true, true);
  }, [load, tab]);
  return {
    head,
    setHead,
    bodies,
    error,
    reload,
    retry: () => {
      failed.current.delete(tab);
      void load(tab, !head);
    },
  };
}

function trapTab(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const els = [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
  if (!els.length) return;
  const first = els[0]!;
  const last = els[els.length - 1]!;
  const a = document.activeElement;
  if (e.shiftKey && (a === first || !root.contains(a))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (a === last || !root.contains(a))) {
    e.preventDefault();
    first.focus();
  }
}

interface ViewProps {
  playerId: string;
  host: "sheet" | "page";
  initial?: CardPayload | null;
  initialTab?: CardTab;
  /** a NewsItem id: start on that story's article inside the News tab */
  initialStory?: string | null;
  onClose?: () => void;
  backLabel?: string | null;
  onBack?: () => void;
  /** the sheet's scroller (the page scrolls the window) */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  labelId?: string;
}

/** The shell's top bar shows the player (short name + this week's line) once the band's name scrolls away (page host).
 *  The bar sets its title in voice caps; the week line under it stays a Figtree sentence-case footnote. */
function PageTitle({ head, nameId }: { head: CardHead; nameId: string }) {
  const c = compactFor(head);
  const line = c.forms[1] ?? c.forms[0];
  const context = (
    <span className="flex min-w-0 flex-col items-center">
      <span className="text-headline text-ink">{head.player.shortName}</span>
      <span className="flex items-center gap-1 font-sans text-footnote normal-case tracking-normal text-muted">
        {c.live && <LiveDot />}
        {line}
      </span>
    </span>
  );
  const setEl = usePublishContext({ title: head.player.fullName, shortTitle: head.player.shortName, context });
  useLayoutEffect(() => {
    setEl(document.getElementById(nameId));
    return () => setEl(null);
  }, [nameId, setEl]);
  return null;
}

export function PlayerCardView({ playerId, host, initial, initialTab, initialStory, onClose, backLabel, onBack, scrollRef, labelId }: ViewProps) {
  const router = useRouter();
  const idBase = useId().replace(/:/g, "");
  const nameId = labelId ?? `${idBase}-name`;
  const [tab, setTab] = useState<CardTab>(initialTab ?? initial?.tab.tab ?? "overview");
  const { head, setHead, bodies, error, reload, retry } = useCardData(playerId, initial, tab);
  const [sub, setSub] = useState<null | "move" | "acquire">(null);
  const [dropOpen, setDropOpen] = useState(false);
  const [story, setStory] = useState<string | null>(initialStory ?? null);
  const [stack, setStack] = useState<{ id: string; name: string } | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const bandRef = useRef<HTMLDivElement>(null);
  const panelTop = useRef<HTMLDivElement>(null);
  const fill = useMemo(() => bandFor(head?.player.team)?.fill ?? NEUTRAL_BAND, [head?.player.team]);

  // the sheet's top bar fills with the band colour (and shows the compact title) once the band's name row is gone
  useEffect(() => {
    if (host !== "sheet") return;
    const el = scrollRef?.current;
    if (!el) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = bandRef.current?.offsetHeight ?? 200;
        setScrolled(el.scrollTop > h - 65 - 8);
      });
    };
    on();
    el.addEventListener("scroll", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", on);
    };
  }, [host, scrollRef, head]);

  const pickTab = (t: CardTab) => {
    setTab(t);
    if (t !== "news") setStory(null);
    if (host === "page") {
      try {
        const u = new URL(window.location.href);
        const v = cardTabParam(t);
        if (v) u.searchParams.set("tab", v);
        else u.searchParams.delete("tab");
        u.searchParams.delete("page");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      } catch {
        /* keep the tab even if the URL can't change */
      }
    }
    // keep the tab strip in view: scroll the body back to its top when the band is already scrolled away
    const top = panelTop.current;
    if (top) {
      const sc = host === "sheet" ? scrollRef?.current : null;
      if (sc) {
        const limit = (bandRef.current?.offsetHeight ?? 0) - 65;
        if (sc.scrollTop > limit) sc.scrollTop = limit;
      } else {
        const r = top.getBoundingClientRect();
        if (r.top < 0) window.scrollBy({ top: r.top - 120 });
      }
    }
  };

  const done = useCallback(() => {
    setDropOpen(false);
    void reload();
    router.refresh();
  }, [reload, router]);

  if (!head) {
    return (
      <div className="min-h-[60vh]">
        {host === "sheet" && (
          <div className="flex h-[65px] items-center px-3">
            <CircleButton label="Close player card" onClick={() => onClose?.()} dark>
              <Close size={14} />
            </CircleButton>
          </div>
        )}
        {error ? <TabError message={error} onRetry={retry} /> : <TabSkeleton />}
      </div>
    );
  }

  const compact = compactFor(head);
  const handlers = {
    onMove: () => setSub("move"),
    onTrade: () => router.push(head.actions.trade.href),
    onDrop: () => {
      setDropOpen(true);
      requestAnimationFrame(() => panelTop.current?.scrollIntoView({ block: "nearest" }));
    },
    onAcquire: () => setSub("acquire"),
    onWatch: async () => {
      const was = head.actions.watched;
      setHead({ ...head, actions: { ...head.actions, watched: !was } });
      const res = await toggleWatchAction({ playerId: head.player.id });
      if (!res.ok) {
        setHead((h) => (h ? { ...h, actions: { ...h.actions, watched: was } } : h));
        toast.error(res.error);
      } else toast(res.watched ? `Watching ${head.player.shortName}.` : `Stopped watching ${head.player.shortName}.`);
    },
  };

  const pill = <ActionPill head={head} handlers={handlers} pressed={dropOpen && head.owner?.isMine ? "drop" : null} />;
  const body = (() => {
    switch (tab) {
      case "overview":
        return bodies.overview ? (
          <OverviewTab
            head={head}
            data={bodies.overview}
            fill={fill}
            onTab={pickTab}
            onStory={(id) => {
              pickTab("news");
              setStory(id);
            }}
          />
        ) : null;
      case "log":
        return bodies.log ? <GameLogTab head={head} data={bodies.log} /> : null;
      case "news":
        return bodies.news ? <NewsTab head={head} data={bodies.news} story={story} onStory={setStory} onPlayer={(id, name) => setStack({ id, name })} /> : null;
      case "stats":
        return bodies.stats ? <StatsTab head={head} data={bodies.stats} /> : null;
      case "contract":
        return bodies.contract ? (
          <ContractTab head={head} data={bodies.contract} dropOpen={dropOpen} onDrop={() => setDropOpen(true)} onDropCancel={() => setDropOpen(false)} onDropDone={done} />
        ) : null;
    }
  })();

  const tabs = (
    <CardTabs
      tab={tab}
      onTab={pickTab}
      fill={fill}
      idBase={idBase}
      className={cn(
        "sticky z-[15]",
        host === "sheet" ? "top-[65px]" : "top-0 max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px))] md:rounded-b-none",
      )}
    />
  );

  const panel = (
    <div id={`${idBase}-panel`} role="tabpanel" aria-labelledby={`${idBase}-tab-${tab}`} className="bg-surface">
      <div ref={panelTop} className="scroll-mt-[120px]" />
      {dropOpen && tab !== "contract" && head.owner?.isMine && (
        <div className="px-4 pt-4">
          <DropConfirm playerId={head.player.id} onCancel={() => setDropOpen(false)} onDone={done} />
        </div>
      )}
      {body ?? (error ? <TabError message={error} onRetry={retry} /> : <TabSkeleton />)}
    </div>
  );

  const sheets = (
    <>
      {sub === "move" && <CardMoveSheet playerId={head.player.id} playerName={head.player.shortName} onClose={() => setSub(null)} onDone={() => void reload()} />}
      {sub === "acquire" && <AcquireDialog playerId={head.player.id} onClose={() => setSub(null)} onDone={done} backLabel={head.player.shortName} onBack={() => setSub(null)} />}
      {stack && (
        <PlayerCardSheet
          key={stack.id}
          playerId={stack.id}
          backLabel={head.player.shortName}
          onBack={() => setStack(null)}
          onClose={() => {
            setStack(null);
            if (host === "sheet") onClose?.();
          }}
        />
      )}
    </>
  );

    if (host === "page") {
    return (
      <div className="mx-auto max-w-3xl max-md:-mx-4 max-md:-mt-4" data-player-card-page="">
        <PageTitle head={head} nameId={nameId} />
        <div ref={bandRef}>
          <Band
            head={head}
            fill={fill}
            nameId={nameId}
            heading="h1"
            className="md:rounded-t-card"
            top={
              <div className="flex h-14 items-center gap-2 px-3 pt-2">
                <Link
                  href="/research/stats"
                  aria-label="Back to Research"
                  className="grid max-md:hidden h-[45px] w-[45px] shrink-0 place-items-center rounded-full bg-white/[0.18] text-white shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.35)] active:bg-white/30"
                >
                  <Back size={18} />
                </Link>
                <div className="ml-auto">{pill}</div>
              </div>
            }
            tabs={null}
          />
        </div>
        {tabs}
        {panel}
        {sheets}
      </div>
    );
  }

  // sheet host
  return (
    <>
      <div className="sticky top-0 z-20 -mb-[65px] flex h-[65px] items-center gap-2 px-3 transition-colors duration-200" style={{ backgroundColor: scrolled ? fill : "transparent" }}>
        <div className="flex shrink-0 items-center gap-1.5">
          <CircleButton label={backLabel && onBack ? "Close all player cards" : "Close player card"} onClick={() => onClose?.()}>
            <Close size={14} />
          </CircleButton>
          {backLabel && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={`Back to ${backLabel}`}
              className="inline-flex h-[45px] max-w-[120px] items-center gap-1 rounded-full bg-white/[0.18] px-3 text-callout text-white shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.35)] active:bg-white/30"
            >
              <Back size={16} />
              <span className="truncate">Back</span>
            </button>
          )}
        </div>
        <div aria-hidden={!scrolled} className={cn("min-w-0 flex-1 text-center text-white transition-opacity duration-200", scrolled ? "opacity-100" : "pointer-events-none opacity-0")}>
          <FitText forms={[head.player.shortName, head.player.lastName]} className="text-headline-lg" />
          <span className="flex min-w-0 items-center justify-center gap-1 text-footnote text-white/[0.84]">
            {compact.live && <LiveDot />}
            <FitText forms={compact.forms} />
          </span>
        </div>
        <div className="ml-auto shrink-0">{pill}</div>
      </div>
      <div ref={bandRef}>
        <Band head={head} fill={fill} nameId={nameId} top={<div className="h-[65px]" />} tabs={null} />
      </div>
      {tabs}
      {panel}
      {sheets}
    </>
  );
}

function CircleButton({ label, onClick, children, dark }: { label: string; onClick: () => void; children: React.ReactNode; dark?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-[45px] w-[45px] shrink-0 place-items-center rounded-full transition-colors duration-press active:duration-0",
        dark ? "bg-sunken text-ink active:bg-pressed-fill" : "bg-white/[0.18] text-white shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.35)] active:bg-white/30",
      )}
    >
      {children}
    </button>
  );
}

const PHONE_MQ = "(max-width: 767px)";

/** The full-height card sheet. */
export function PlayerCardSheet({
  playerId,
  onClose,
  backLabel,
  onBack,
  initialTab,
  initialStory,
}: {
  playerId: string;
  onClose: () => void;
  backLabel?: string | null;
  onBack?: () => void;
  initialTab?: CardTab;
  initialStory?: string | null;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const closeRef = useRef(onClose);
  const backRef = useRef(onBack);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    backRef.current = onBack;
  });
  // Back (browser / Android) closes this card; a stacked card's Back returns to the one under it
  const sheet = useSheetHistory(true, () => (backRef.current ? backRef.current() : closeRef.current()));

  // focus in on open, back to the opener on close
  useEffect(() => {
    if (!mounted) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [mounted]);

  // Escape closes, Tab stays inside — the top sheet only
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet.current && !sheet.current.isTop()) return;
      if (e.key === "Escape") (backRef.current ?? closeRef.current)();
      else if (e.key === "Tab") trapTab(e, dialogRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);

  // swipe down to close (phones): from the top bar or the band, or anywhere while the card is scrolled to its top
  useEffect(() => {
    if (!mounted) return;
    const el = dialogRef.current;
    const sc = scrollRef.current;
    if (!el || !sc || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE_MQ);
    let mode: "idle" | "maybe" | "drag" = "idle";
    let sx = 0;
    let sy = 0;
    let ly = 0;
    let lt = 0;
    let vel = 0;
    const start = (e: TouchEvent) => {
      mode = "idle";
      if (!mq.matches || e.touches.length !== 1 || sc.scrollTop > 0) return;
      if ((e.target as Element).closest("[data-no-sheet-drag], input, textarea, select")) return;
      mode = "maybe";
      sx = e.touches[0]!.clientX;
      sy = ly = e.touches[0]!.clientY;
      lt = e.timeStamp;
      vel = 0;
    };
    const move = (e: TouchEvent) => {
      if (mode === "idle") return;
      const x = e.touches[0]!.clientX;
      const y = e.touches[0]!.clientY;
      const dy = y - sy;
      if (mode === "maybe") {
        if (Math.abs(x - sx) > 6 && Math.abs(x - sx) > Math.abs(dy)) return void (mode = "idle");
        if (dy < -4) return void (mode = "idle");
        if (dy > 0 && e.cancelable) e.preventDefault();
        if (dy <= 4) return;
        mode = "drag";
        el.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - lt;
      if (dt > 0) vel = (y - ly) / dt;
      ly = y;
      lt = e.timeStamp;
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const end = (e: TouchEvent) => {
      if (mode !== "drag") return void (mode = "idle");
      mode = "idle";
      const dy = ly - sy;
      if (e.type === "touchend" && (dy > 110 || (vel > 0.5 && dy > 16))) {
        el.style.transition = "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)";
        el.style.transform = "translateY(100%)";
        setTimeout(() => closeRef.current(), 180);
      } else {
        el.style.transition = "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)";
        el.style.transform = "";
      }
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="scrim animate-backdrop fixed inset-0 z-sheet flex items-end justify-center md:items-center md:p-6" onMouseDown={(e) => e.target === e.currentTarget && closeRef.current()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
        data-player-card-sheet=""
        className="animate-sheet relative flex h-[calc(100dvh-env(safe-area-inset-top,0px)-24px)] w-full flex-col overflow-hidden rounded-t-sheet bg-surface text-ink shadow-[var(--shadow-sheet)] outline-none md:h-[min(90dvh,940px)] md:max-w-[760px] md:rounded-card md:shadow-raised"
      >
        <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <PlayerCardView playerId={playerId} host="sheet" initialTab={initialTab} initialStory={initialStory} onClose={() => closeRef.current()} backLabel={backLabel} onBack={onBack} scrollRef={scrollRef} labelId={labelId} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
