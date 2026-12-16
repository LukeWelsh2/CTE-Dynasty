"use client";
// The top bar (design system v4 §7 "Top bar").
//
// Phones (below md): transparent over the white page at rest; frosted with a hairline once the page scrolls (sticky).
//   - Left, a 45px glass circle: on a tab root the Message Board (chat bubble → /chat, red unread count, live); on a
//     pushed page a back circle (Back when the previous page was ours, else the tab's root).
//   - Centre (ScrollTitle): at rest the league wordmark on a tab root (italic caps with the slash; the league's own
//     logo instead of the slash once a commissioner has set one) and nothing on a pushed page; the page's own title /
//     context (upright caps) once its large title scrolls away; a page's title button (the Message Board's channel
//     picker) at rest and scrolled.
//   - Right, a glass pill: the bell (the notifications sheet, grouped by day) and ⋯ (the overflow sheet: search, my
//     team, every section, league switch, theme, alerts, feedback, profile, the design preview, sign out).
//   - On Research (its root and every sub-tab) the pill adds a player search between the bell and ⋯: it opens the shared
//     Search Players sheet (PlayerSearchSheet, every player, rostered or not), loaded on first use.
// Desktop (md+): mark and wordmark (italic caps with the slash) over the season line, league switcher, search pill,
// my-team chip (lg+, not on my own pages, whose header already shows the team), theme menu, bell dropdown and the
// account menu. ⌘K and "/" open search everywhere.
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  Bell as BellLine,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  FileText,
  Flame,
  Gavel,
  HeartPulse,
  ListOrdered,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  Monitor,
  Newspaper,
  Receipt,
  Scale,
  Settings,
  Shield,
  ShieldCheck,
  Swords,
  Trophy,
  User,
  UserSearch,
  Waves,
} from "lucide-react";
import { Avatar, ButtonCard, ButtonStack, menuItemClass, menuLabelClass, PosBadge, SectionBar, TeamLogo, TeamName } from "@/components/ui/core";
import { LeagueMark } from "@/components/ui/league-mark";
import { Dropdown, Modal, ThemeToggle, useSheetHistory } from "@/components/ui/client";
import { Back, Bell, ChatBubble, ChevronDown, ChevronRight, Close, Icon, Magnifier } from "@/components/ui/icons";
import { useLiveEvents } from "@/lib/realtime/client";
import { cn } from "@/lib/utils";
import { notificationBodyText, notificationTitleText } from "@/lib/players/news-text";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { logoutAction, switchLeagueAction } from "@/lib/auth/actions";
import { notificationHref } from "@/lib/notifications/href";
import { NOTIFICATIONS_READ_EVENT } from "@/components/community/notification-list";
import { activeChildHref, activeSectionKey, isOwnTeamPage, isResearchRoot, isTabRoot, LEAGUE_HUB, normalizePath, PAGE_TITLES, visibleNav, type NavItem } from "./nav-config";
import { announceNotificationsRead, useChatUnread, useUnreadNotifications, type NotificationsReadDetail } from "./live-counts";
import { ScrollTitle, ShellHistory, useShellBack } from "./scroll-title";
import { openFeedback } from "@/components/feedback/feedback-dialog";

interface TopBarTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  record?: string;
}

interface TopBarProps {
  user: { id: string; name: string; avatarUrl: string | null };
  league: { id: string; name: string; season: number; logoUrl: string | null };
  leagues: { id: string; name: string }[];
  myTeam: TopBarTeam | null;
  /** unread notifications (the bell's count) */
  unread: number;
  isCommish: boolean;
  hiddenHrefs?: string[];
  /** the league time zone (`settings.general.timezone`): the bell's days and times */
  timezone?: string;
  /** unread Message Board posts at render time (refreshed from GET /api/chat/unread) */
  chatUnread?: number;
  /** the league's public chat channels: their live posts refresh the Message Board count */
  chatChannelIds?: string[];
  /** this week's matchup of the viewer's team: /scoring/<id> is the Matchup tab's root */
  myMatchupId?: string | null;
}

type SearchResult = {
  type: "player" | "team" | "manager" | "page";
  id: string;
  label: string;
  sub?: string;
  href: string;
  position?: string;
  /** a rostered player's team (shown after the sub-line as "Avery - Gridiron Gang ($12)") */
  owner?: { id: string; name: string; manager: string | null; label: string; salary: number };
};

// ───────── Shared bits ─────────

/** The red count on the top bar's chat and bell buttons (12/18 bold, white ring). */
function CountBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-6 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-live px-[5px] text-count tabular-nums text-white ring-2 ring-surface"
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** The bar goes frosted once the page has scrolled at all. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 2);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return scrolled;
}

// ───────── Global search (⌘K, "/", the ⋯ sheet and the desktop pill) ─────────

const SEARCH_EVENT = "cte:open-search";

/** Open the global search from anywhere on a signed-in page. */
export function openGlobalSearch() {
  window.dispatchEvent(new Event(SEARCH_EVENT));
}

const TYPE_ICON = { team: Shield, manager: User, page: FileText } as const;

/**
 * Players, teams, managers and pages (`/api/search`). A full-screen sheet on phones (results fill the screen above the
 * keyboard), a dialog from sm up. Arrow keys + Enter pick; Escape, Cancel, a scrim tap or browser Back close it.
 */
function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [idx, setIdx] = useState(0);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useSheetHistory(open, close);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "/" && !(e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(SEARCH_EVENT, onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(SEARCH_EVENT, onOpen);
    };
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);
  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => {
          setResults(d.results ?? []);
          setIdx(0);
          setLoading(false);
        })
        .catch(() => {});
    }, 120);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const go = (r: SearchResult) => {
    setOpen(false);
    setQ("");
    router.push(r.href);
  };

  const overlay = open && (
    <div
      className="fixed inset-0 z-[120] flex bg-raised sm:items-start sm:justify-center sm:bg-[var(--scrim)] sm:p-4 sm:pt-[10vh]"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="animate-fade-in flex h-full w-full flex-col overflow-hidden bg-raised pt-[env(safe-area-inset-top)] text-ink sm:h-auto sm:max-w-xl sm:rounded-card sm:pt-0 sm:shadow-raised"
      >
        <div className="flex shrink-0 items-center gap-2 px-4 py-2.5 shadow-bar-top sm:px-3">
          <label className="flex h-9 min-w-0 flex-1 cursor-text items-center gap-2 rounded-full bg-sunken pl-3 pr-1 text-muted focus-within:shadow-[inset_0_0_0_2px_rgb(var(--c-accent))]">
            <Magnifier size={16} />
            <input
              ref={inputRef}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                if (e.key === "ArrowDown") setIdx((i) => Math.min(results.length - 1, i + 1));
                if (e.key === "ArrowUp") setIdx((i) => Math.max(0, i - 1));
                if (e.key === "Enter" && results[idx]) {
                  e.preventDefault();
                  go(results[idx]);
                }
              }}
              aria-label="Search players, teams, managers and pages"
              placeholder="Players, teams, managers, pages…"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="-my-1 h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-body text-ink outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  inputRef.current?.focus();
                }}
                className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted after:absolute after:-inset-2 after:content-['']"
                aria-label="Clear search"
              >
                <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-faint text-surface">
                  <Close size={8} strokeWidth={2.5} />
                </span>
              </button>
            )}
          </label>
          <button type="button" onClick={close} className="-mr-2 flex h-11 shrink-0 items-center rounded-full px-2 text-button text-accent active:opacity-50 sm:hidden">
            Cancel
          </button>
          <kbd className="kbd hidden sm:inline">Esc</kbd>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:max-h-[60vh] sm:flex-none sm:pb-1.5" role="listbox" aria-label="Search results">
          {!q && <div className="px-4 py-8 text-center text-callout text-muted">Type a player name like “Bijan” or a team name.</div>}
          {q && !results.length && <div className="px-4 py-8 text-center text-callout text-muted">{loading ? "Searching…" : "No matches"}</div>}
          {results.map((r, i) => {
            const TypeIcon = r.type === "player" ? null : TYPE_ICON[r.type];
            return (
              <button
                key={`${r.type}-${r.id}-${i}`}
                role="option"
                aria-selected={i === idx}
                onMouseEnter={() => setIdx(i)}
                onClick={() => go(r)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-field px-2.5 py-2 text-left transition-colors duration-press active:bg-pressed active:duration-0",
                  i === idx && "sm:bg-sunken",
                )}
              >
                {TypeIcon ? (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted" title={r.type}>
                    <TypeIcon size={15} aria-hidden />
                  </span>
                ) : (
                  <span className="flex w-8 shrink-0 justify-center">
                    <PosBadge pos={r.position} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-subhead font-bold text-ink">{r.type === "team" ? <TeamName team={{ id: r.id, name: r.label }} /> : r.label}</span>
                  {r.owner ? (
                    <span className="flex min-w-0 items-baseline text-footnote text-muted" title={`${r.sub ?? ""} · ${r.owner.label} ($${r.owner.salary})`}>
                      <span className="shrink-0 whitespace-pre">{r.sub ? `${r.sub} · ` : ""}</span>
                      <TeamName team={r.owner} manager={r.owner.manager} className="font-medium" />
                      <span className="shrink-0 whitespace-pre"> (${r.owner.salary})</span>
                    </span>
                  ) : (
                    r.sub && <span className="block truncate text-footnote text-muted">{r.sub}</span>
                  )}
                </span>
                <ChevronRight size={13} className={cn("text-faint", i === idx ? "sm:opacity-100" : "sm:opacity-0")} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return mounted && overlay ? createPortal(overlay, document.body) : null;
}

/** The desktop search pill (opens the one GlobalSearch). */
function SearchPill() {
  return (
    <button
      type="button"
      onClick={openGlobalSearch}
      aria-label="Search players and teams"
      className="flex h-9 w-full min-w-0 max-w-sm items-center gap-2 rounded-full bg-sunken px-3.5 text-callout text-muted transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:text-ink"
    >
      <Magnifier size={16} />
      <span className="min-w-0 flex-1 truncate whitespace-nowrap text-left">Search players, teams…</span>
      <span className="kbd">⌘K</span>
    </button>
  );
}

// ───────── Notifications ─────────

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  url: string | null;
  readAt: string | null;
  createdAt: string;
  type: string;
}

/**
 * The bell's state: unread count (live on user:<id>; it follows reads made in the inbox or anywhere else on the page
 * through "cte:notifications-read", and resyncs with the server count after a refresh), the latest 30, mark one / all
 * read (announced to the page's other counts, e.g. the League hub's Notifications card).
 */
function useNotificationFeed(userId: string, initialUnread: number) {
  const [unread, setUnread] = useUnreadNotifications(userId, initialUnread, { ignoreSource: "bell" });
  const [items, setItems] = useState<NotificationItem[] | null>(null);

  useLiveEvents([`user:${userId}`], (e) => {
    if (e.type === "notification") setItems((list) => (list ? [e.data as NotificationItem, ...list].slice(0, 30) : list));
  });

  // reads made elsewhere (the inbox): keep the loaded rows' read state in step
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<NotificationsReadDetail>).detail;
      if (!d || d.source === "bell") return;
      const at = d.unread ? null : new Date().toISOString();
      setItems((l) => l?.map((n) => (d.ids === "all" || d.ids.includes(n.id) ? { ...n, readAt: d.ids === "all" && d.unread ? n.readAt : at } : n)) ?? l);
    };
    window.addEventListener(NOTIFICATIONS_READ_EVENT, on);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, on);
  }, []);

  const load = useCallback(() => {
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setItems(d.notifications ?? []))
      .catch(() => setItems((l) => l ?? []));
  }, []);

  const markAll = useCallback(() => {
    setUnread(0);
    setItems((l) => l?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? l);
    announceNotificationsRead({ ids: "all", unread: false, source: "bell" });
    void fetch("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) }).catch(() => undefined);
  }, [setUnread]);

  const markRead = useCallback(
    (n: NotificationItem) => {
      if (n.readAt) return;
      setUnread((u) => Math.max(0, u - 1));
      setItems((l) => l?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? l);
      announceNotificationsRead({ ids: [n.id], unread: false, source: "bell" });
      void fetch("/api/notifications", { method: "POST", body: JSON.stringify({ ids: [n.id] }) }).catch(() => undefined);
    },
    [setUnread],
  );

  return { unread, items, load, markAll, markRead };
}
type NotificationFeed = ReturnType<typeof useNotificationFeed>;

/** Intl formatters in the league zone (an unknown zone falls back to the device's). */
function zoned(tz: string | undefined, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz });
  } catch {
    return new Intl.DateTimeFormat("en-US", opts);
  }
}

/** Notifications grouped by day in the league zone, newest first: "Today", "Yesterday", then "Wed, Nov 25". */
function groupByDay(items: NotificationItem[], tz: string | undefined) {
  const key = zoned(tz, { year: "numeric", month: "2-digit", day: "2-digit" });
  const label = zoned(tz, { weekday: "short", month: "short", day: "numeric" });
  const now = Date.now();
  const today = key.format(now);
  const yesterday = key.format(now - 86_400_000);
  const days: { key: string; label: string; items: NotificationItem[] }[] = [];
  for (const n of items) {
    const d = new Date(n.createdAt);
    const k = key.format(d);
    let day = days[days.length - 1];
    if (!day || day.key !== k) {
      day = { key: k, label: k === today ? "Today" : k === yesterday ? "Yesterday" : label.format(d), items: [] };
      days.push(day);
    }
    day.items.push(n);
  }
  return days;
}

// the type tells the glyph (a quiet grey disc); colour stays for the unread dot
const NOTE_ICON: Record<string, typeof BellLine> = {
  TOUCHDOWN: Flame,
  TRADE: ArrowLeftRight,
  WAIVER: Waves,
  CHAT: MessageCircle,
  DRAFT: Gavel,
  AUCTION: Gavel,
  INJURY: HeartPulse,
  LINEUP: ClipboardList,
  RECAP: Newspaper,
  RULE: Scale,
  KEEPER: CalendarClock,
  PLAYOFFS: Trophy,
  COMMISSIONER: Megaphone,
};
const noteIcon = (type: string) => NOTE_ICON[type] ?? NOTE_ICON[type.split("_")[0] ?? ""] ?? BellLine;

/** The day-grouped list used by the phone sheet and the desktop dropdown. */
function NotificationGroups({ feed, tz, onPick, inset }: { feed: NotificationFeed; tz?: string; onPick: (n: NotificationItem) => void; inset?: boolean }) {
  const time = zoned(tz, { hour: "numeric", minute: "2-digit" });
  if (feed.items === null)
    return (
      <div className={cn("space-y-4 py-3", inset && "px-4")} aria-label="Loading notifications">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <span className="skeleton h-8 w-8 shrink-0 rounded-full" />
            <span className="flex-1 space-y-1.5">
              <span className="skeleton block h-3.5 w-3/5" />
              <span className="skeleton block h-3 w-4/5" />
            </span>
          </div>
        ))}
      </div>
    );
  if (feed.items.length === 0) return <p className="py-8 text-center text-callout text-muted">You&apos;re all caught up.</p>;
  return (
    <div className="space-y-4">
      {groupByDay(feed.items, tz).map((day) => (
        <section key={day.key} aria-label={day.label}>
          <SectionBar title={day.label} as="h3" sticky={false} className={inset ? "mx-2" : undefined} />
          <ul className={cn("mt-1", inset && "px-4")}>
            {day.items.map((n, i) => {
              const read = !!n.readAt;
              const TypeIcon = noteIcon(n.type);
              return (
                <li key={n.id} className={cn("relative", i > 0 && "before:absolute before:left-11 before:right-0 before:top-0 before:border-t before:border-line before:content-['']")}>
                  <button
                    type="button"
                    onClick={() => onPick(n)}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-field px-2 py-3 text-left transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
                  >
                    <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">
                      <TypeIcon size={16} aria-hidden />
                      {!read && <span aria-hidden className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-raised" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span className={cn("min-w-0 text-subhead text-ink", read ? "font-medium" : "font-bold")}>
                          {!read && <span className="sr-only">Unread: </span>}
                          {budgetWords(notificationTitleText(n.type, n.title))}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-footnote text-muted" suppressHydrationWarning>
                          {time.format(new Date(n.createdAt))}
                        </span>
                      </span>
                      {n.body && <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-post text-muted">{budgetWords(notificationBodyText(n.type, n.body))}</span>}
                    </span>
                    {n.url && <ChevronRight size={13} className="mt-3 text-faint" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The bell's sheet on phones: grouped by day, unread dots, mark all read, settings and the full inbox. */
function NotificationsSheet({ open, onClose, feed, tz }: { open: boolean; onClose: () => void; feed: NotificationFeed; tz?: string }) {
  const router = useRouter();
  const { load } = feed;
  useEffect(() => {
    if (open) load();
  }, [open, load]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Notifications"
      subtitle={feed.unread > 0 ? `${feed.unread} new` : "All caught up"}
      footer={
        <Link href="/notifications" onClick={onClose} className="relative inline-flex h-11 items-center justify-center rounded-full bg-pill px-4 text-button text-ink shadow-[inset_0_0_0_1px_rgb(var(--c-line))] active:bg-pressed-fill">
          Open Notifications
        </Link>
      }
    >
      <div className="-mt-1 mb-2 flex items-center justify-between gap-3">
        {feed.unread > 0 ? (
          <button type="button" onClick={feed.markAll} className="-ml-2 flex h-11 items-center rounded-full px-2 text-callout text-accent active:opacity-50">
            Mark All Read
          </button>
        ) : (
          <span />
        )}
        <Link href="/settings/notifications" onClick={onClose} className="-mr-2 flex h-11 items-center gap-1.5 rounded-full px-2 text-callout text-accent active:opacity-50">
          <Settings size={15} aria-hidden /> Settings
        </Link>
      </div>
      <NotificationGroups
        feed={feed}
        tz={tz}
        onPick={(n) => {
          feed.markRead(n);
          onClose();
          const href = notificationHref(n);
          if (href) router.push(href);
        }}
      />
    </Modal>
  );
}

/** Desktop: the bell with its dropdown (same day-grouped list). */
function DesktopBell({ feed, tz }: { feed: NotificationFeed; tz?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const { load } = feed;
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    load();
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, load]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "relative flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
          open && "bg-sunken",
        )}
        aria-label={feed.unread > 0 ? `Notifications (${feed.unread} unread)` : "Notifications"}
        aria-expanded={open}
      >
        <Bell size={20} />
        {feed.unread > 0 && (
          <span className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-live px-[5px] text-count tabular-nums text-white ring-2 ring-chrome">
            {feed.unread > 99 ? "99+" : feed.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="raised animate-menu absolute right-0 top-full z-50 mt-1.5 flex max-h-[min(34rem,80vh)] w-[400px] origin-top-right flex-col overflow-hidden rounded-card text-ink">
          <div className="flex shrink-0 items-center justify-between gap-2 py-2 pl-4 pr-2 shadow-bar-top">
            <span className="t-head">Notifications</span>
            <div className="flex items-center text-callout">
              {feed.unread > 0 && (
                <button type="button" className="h-9 rounded-full px-2.5 text-accent hover:bg-sunken" onClick={feed.markAll}>
                  Mark All Read
                </button>
              )}
              <Link className="flex h-9 items-center rounded-full px-2.5 text-accent hover:bg-sunken" href="/settings/notifications" onClick={() => setOpen(false)}>
                Settings
              </Link>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
            <NotificationGroups
              feed={feed}
              tz={tz}
              inset
              onPick={(n) => {
                setOpen(false);
                feed.markRead(n);
                const href = notificationHref(n);
                if (href) router.push(href);
              }}
            />
          </div>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="flex h-11 shrink-0 items-center justify-center text-callout text-accent shadow-bar-bottom hover:bg-sunken"
          >
            View All Notifications
          </Link>
        </div>
      )}
    </div>
  );
}

// ───────── Message Board circle ─────────

const CIRCLE = "glass-circle relative flex h-[45px] w-[45px] shrink-0 items-center justify-center text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

// ───────── The ⋯ sheet ─────────

/** Section glyphs, keyed by the section's stable key (hrefs move: Players opens Research, Trades opens Moves). */
const sectionIcon = (item: NavItem) => SECTION_ICON[item.key] ?? FileText;
const SECTION_ICON: Record<string, typeof ClipboardList> = {
  roster: ClipboardList,
  players: UserSearch,
  scoring: Swords,
  standings: ListOrdered,
  trades: ArrowLeftRight,
  transactions: Receipt,
  draft: Gavel,
  league: Trophy,
  commish: ShieldCheck,
};

const CARD = "rounded-bcard bg-raised shadow-bcard";
const PRESS = "transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken";

/** One MAIN_NAV section with children: a button card that opens its links in place (the current section starts open). */
function SectionAccordion({ item, path, search, active, open, onToggle }: { item: NavItem; path: string; search: string; active: boolean; open: boolean; onToggle: () => void }) {
  const children = item.children ?? [];
  const links = children.some((c) => c.href === item.href) ? children : [{ key: `${item.key}.overview`, label: item.overviewLabel ?? `${item.label} Home`, href: item.href }, ...children];
  const here = active ? activeChildHref(links, path, search) : null;
  const SectionIcon = sectionIcon(item);
  const panelId = `more-${item.key.replace(/\W+/g, "-")}`;
  return (
    <div className={cn(CARD, "overflow-hidden")}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className={cn("flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left", PRESS)}>
        <SectionIcon size={20} aria-hidden className={active ? "shrink-0 text-accent" : "shrink-0 text-muted"} />
        <span className={cn("min-w-0 flex-1 truncate text-button", active ? "font-bold text-accent" : "text-ink")}>{item.label}</span>
        <ChevronDown size={12} className={cn("text-muted transition-transform duration-quick", open && "rotate-180")} />
      </button>
      {open && (
        <ul id={panelId} className="shadow-bar-top">
          {links.map((c, i) => {
            const cur = c.href === here;
            return (
              <li key={c.key} className={cn("relative", i > 0 && "before:absolute before:left-12 before:right-0 before:top-0 before:border-t before:border-line before:content-['']")}>
                <Link href={c.href} aria-current={cur ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 py-2 pl-12 pr-4 text-callout", PRESS, cur ? "font-bold text-accent" : "text-ink")}>
                  <span className="min-w-0 flex-1">{c.label}</span>
                  {cur ? <Icon name="check" size={17} /> : <ChevronRight size={13} className="text-faint" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * The ⋯ sheet: everything the phone drawer and the account menu held, in order — search, my team, every section
 * (accordions with all their links), league switch, theme, alerts, feedback, profile, the design preview, sign out.
 */
function MoreSheet({
  open,
  onClose,
  path,
  search,
  items,
  league,
  leagues,
  myTeam,
  user,
}: {
  open: boolean;
  onClose: () => void;
  path: string;
  /** the page's query (Moves › Trades lights Trades, Moves › Waivers lights Players) */
  search: string;
  items: NavItem[];
  league: TopBarProps["league"];
  leagues: TopBarProps["leagues"];
  myTeam: TopBarTeam | null;
  user: TopBarProps["user"];
}) {
  const current = activeSectionKey(path, search, items);
  const [expanded, setExpanded] = useState<string | null>(current);
  useEffect(() => {
    if (open) setExpanded(current);
  }, [open, current]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="More"
      subtitle={
        // the league's own logo before its name once a commissioner has set one (no stand-in mark at this size)
        <span className="inline-flex max-w-full items-center gap-1.5 align-top">
          <LeagueMark logoUrl={league.logoUrl} size={18} fallback={null} />
          <span className="min-w-0 truncate">{`${league.name} · ${league.season} Season`}</span>
        </span>
      }
    >
      {/* a tap on any link closes the sheet (also a link to the page you are on) */}
      <nav
        aria-label="Site menu"
        className="space-y-6 pb-1"
        onClick={(e) => {
          if ((e.target as Element).closest("a[href]")) onClose();
        }}
      >
        <button
          type="button"
          onClick={() => {
            onClose();
            openGlobalSearch();
          }}
          className="flex h-9 w-full items-center gap-2 rounded-full bg-sunken pl-3 pr-2 text-left text-body text-muted transition-colors duration-press active:bg-pressed-fill active:duration-0"
        >
          <Magnifier size={16} />
          <span className="min-w-0 flex-1 truncate">Search players, teams, managers…</span>
        </button>

        {myTeam && (
          <ButtonCard
            href="/team"
            icon={<TeamLogo team={myTeam} size={40} />}
            title={<TeamName team={myTeam} />}
            subtitle={`${myTeam.record ? `${myTeam.record} · ` : ""}Set Lineup & Roster`}
          />
        )}

        <section aria-label="All sections" className="space-y-2">
          {items.map((item) =>
            item.children?.length ? (
              <SectionAccordion
                key={item.key}
                item={item}
                path={path}
                search={search}
                active={item.key === current}
                open={expanded === item.key}
                onToggle={() => setExpanded((k) => (k === item.key ? null : item.key))}
              />
            ) : (
              <ButtonCard
                key={item.key}
                href={item.href}
                icon={(() => {
                  const I = sectionIcon(item);
                  return <I size={20} aria-hidden />;
                })()}
                title={item.label}
                checked={path === item.href ? true : undefined}
              />
            ),
          )}
        </section>

        {leagues.length > 1 && (
          <section aria-label="Switch league">
            <SectionBar title="Switch League" as="h3" sticky={false} />
            <ButtonStack className="mt-2">
              {leagues.map((l) => (
                <form key={l.id} action={switchLeagueAction}>
                  <input type="hidden" name="leagueId" value={l.id} />
                  <ButtonCard type="submit" title={l.name} checked={l.id === league.id} />
                </form>
              ))}
            </ButtonStack>
          </section>
        )}

        <section aria-label="Theme">
          <SectionBar title="Theme" as="h3" sticky={false} />
          <ThemeToggle variant="segmented" className="mt-2" />
        </section>

        <section aria-label="Account">
          <SectionBar title="Account" value={<span className="truncate">{user.name}</span>} as="h3" sticky={false} />
          <ButtonStack className="mt-2">
            <ButtonCard href="/settings/notifications" icon={<BellLine size={20} aria-hidden />} title={PAGE_TITLES["/settings/notifications"].title} subtitle="Phone, email and in-app alerts" />
            <ButtonCard
              onClick={() => {
                onClose();
                openFeedback();
              }}
              icon={<MessageSquarePlus size={20} aria-hidden />}
              title="Send Feedback"
            />
            <ButtonCard href={`/managers/${user.id}`} icon={<User size={20} aria-hidden />} title="My Manager Profile" />
            <ButtonCard href="/settings/profile" icon={<Settings size={20} aria-hidden />} title={PAGE_TITLES["/settings/profile"].title} subtitle="Photo, about you, team branding and password" />
            {/* a plain link: /preview is a static page outside the app (opens in a new tab) */}
            <a href="/preview" target="_blank" rel="noopener" className={cn(CARD, PRESS, "relative flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left")}>
              <span className="flex shrink-0 items-center text-muted">
                <Monitor size={20} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-button text-ink">New Design Preview</span>
              <ExternalLink size={14} aria-hidden className="shrink-0 text-faint" />
            </a>
            <form action={logoutAction}>
              <ButtonCard type="submit" danger icon={<LogOut size={20} aria-hidden className="text-loss" />} title="Sign Out" />
            </form>
          </ButtonStack>
        </section>
      </nav>
    </Modal>
  );
}

type MyTeamChipProps = { myTeam: TopBarTeam; path: string; myMatchupId?: string | null; myUserId: string; search: string };

/**
 * The desktop bar's team chip (lg+): crest, name and record, a link to the Roster. Hidden on my own pages, whose header
 * already shows them (isOwnTeamPage). From lg the flex-1 search wrapper gives way, so the name gets 200px (V15).
 */
function MyTeamChip({ myTeam, path, myMatchupId, myUserId, search }: MyTeamChipProps) {
  if (isOwnTeamPage(path, { myTeamId: myTeam.id, myMatchupId, myUserId, search })) return null;
  return (
    <Link href="/team" className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 transition-colors duration-press hover:bg-sunken lg:flex">
      <TeamLogo team={myTeam} size={30} />
      <span>
        <span className="block max-w-[200px] truncate text-subhead font-bold xl:max-w-[260px]">
          <TeamName team={myTeam} />
        </span>
        {myTeam.record && <span className="block text-footnote tabular-nums text-muted">{myTeam.record}</span>}
      </span>
    </Link>
  );
}

function MyTeamChipWithSearch(props: Omit<MyTeamChipProps, "search">) {
  const search = useSearchParams()?.toString() ?? "";
  return <MyTeamChip {...props} search={search} />;
}

/** The ⋯ sheet with the page's query (useSearchParams needs its own Suspense boundary; the fallback reads the path only). */
function MoreSheetWithSearch(props: Omit<Parameters<typeof MoreSheet>[0], "search">) {
  const search = useSearchParams()?.toString() ?? "";
  return <MoreSheet {...props} search={search} />;
}

// ───────── Research's player search ─────────

/** Research's Search Players sheet (S4-A), loaded the first time it is needed (it brings the player rows and actions). */
const loadSearchSheet = () => import("@/components/players/player-search-sheet");
const PlayerSearchSheet = dynamic(() => loadSearchSheet().then((m) => m.PlayerSearchSheet), { ssr: false });

/** The pill's search button on Research (its root and every sub-tab): every player, rostered or not. */
function ResearchSearchButton() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  // fetch the sheet's code while the page settles, so the first tap opens it at once
  useEffect(() => {
    const t = setTimeout(() => void loadSearchSheet().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
        data-tb-search=""
        className="relative flex h-[45px] w-[47.5px] items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="Search players"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Magnifier size={22} />
      </button>
      {used && <PlayerSearchSheet open={open} onClose={() => setOpen(false)} mode="all" />}
    </>
  );
}

// ───────── The bar ─────────

/**
 * The league wordmark in the phone bar's centre (Press Box P3): the name in italic 17px caps after the leaning blue
 * slash ('CTE DYNASTY' with its slash is about 110 of the 114px centred slot at 360; a longer name falls to
 * ScrollTitle's shift / clip, truncating with an ellipsis). Once a commissioner has set a league logo, the logo stands
 * where the slash was.
 */
function Wordmark({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center font-voice italic uppercase text-bar", logoUrl ? "gap-1.5" : "slash gap-2")}>
      {logoUrl && <LeagueMark logoUrl={logoUrl} size={20} fallback={null} />}
      <span className="t-italic-pad min-w-0 truncate">{name}</span>
    </span>
  );
}

export function TopBar({ user, league, leagues, myTeam, unread, isCommish, hiddenHrefs, timezone, chatUnread = 0, chatChannelIds = [], myMatchupId }: TopBarProps) {
  const path = usePathname() ?? "/";
  const barRef = useRef<HTMLDivElement>(null);
  // the bar's centre at rest on a tab root: the league wordmark
  const wordmark = useMemo(() => <Wordmark name={league.name} logoUrl={league.logoUrl} />, [league.logoUrl, league.name]);
  const scrolled = useScrolled();
  const feed = useNotificationFeed(user.id, unread);
  const chat = useChatUnread(user.id, chatUnread, chatChannelIds);
  const [bellOpen, setBellOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const closeBell = useCallback(() => setBellOpen(false), []);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  useEffect(() => {
    setBellOpen(false);
    setMoreOpen(false);
  }, [path]);
  const items = visibleNav(isCommish, hiddenHrefs);
  const root = isTabRoot(path, { myMatchupId });
  const research = isResearchRoot(path);
  const back = useShellBack(path);

  return (
    <header
      className={cn(
        "sticky top-0 z-topbar pt-[env(safe-area-inset-top)] text-ink transition-[background-color,box-shadow] duration-quick md:static md:bg-chrome",
        scrolled && "max-md:material-bar",
      )}
    >
      {/* ShellHistory reads useSearchParams: its own Suspense boundary keeps a statically rendered route buildable */}
      <Suspense fallback={null}>
        <ShellHistory />
      </Suspense>

      {/* phones: glass circle · title · glass pill */}
      <div ref={barRef} className="relative flex h-[59px] items-start justify-between pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-1 md:hidden">
        <div data-tb-left className="relative flex">
          {root ? (
            <Link href="/chat" className={CIRCLE} aria-label={chat > 0 ? `Message Board, ${chat} new` : "Message Board"}>
              <ChatBubble size={24} />
              <CountBadge n={chat} />
            </Link>
          ) : (
            <button type="button" onClick={back} className={CIRCLE} aria-label="Back">
              <Back size={19} className="-ml-0.5" />
            </button>
          )}
        </div>
        {/* one rule (docs/DESIGN.md §3.3): a tab root rests on the wordmark, every pushed page on an empty centre, and
            each shows its own title once its large title scrolls away. The hub's large title is the league name, so it
            rests empty too (no second copy until that scrolls away) */}
        <ScrollTitle home={root && normalizePath(path) !== LEAGUE_HUB ? wordmark : null} barRef={barRef} />
        {/* bell · ⋯ (99 wide); on Research bell · search · ⋯ (the ⋯ keeps its place at the far right) */}
        <div data-tb-right className={cn("glass-circle flex h-[45px] shrink-0 items-center px-0.5 text-ink", research ? "w-[146.5px]" : "w-[99px]")}>
          <button
            type="button"
            onClick={() => setBellOpen(true)}
            className="relative flex h-[45px] w-[47.5px] items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={feed.unread > 0 ? `Notifications, ${feed.unread} new` : "Notifications"}
            aria-haspopup="dialog"
            aria-expanded={bellOpen}
          >
            <Bell size={22} />
            <CountBadge n={feed.unread} />
          </button>
          {research && <ResearchSearchButton />}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="relative flex h-[45px] w-[47.5px] items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label="More: search, every section, theme and account"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <Icon name="moreCircle" size={22} />
          </button>
        </div>
      </div>

      {/* desktop: the mark and the wordmark (italic caps after the slash) over the season line, aligned with the name */}
      <div className="mx-auto hidden h-14 max-w-[1400px] items-center gap-3 px-4 md:flex">
        <Link href={LEAGUE_HUB} className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-field" aria-label={`${league.name} home`}>
          <LeagueMark logoUrl={league.logoUrl} />
          <span className="min-w-0">
            <span className="slash flex items-center gap-2 font-voice italic uppercase text-wordmark text-ink">
              <span className="t-italic-pad max-w-[16rem] truncate">{league.name}</span>
            </span>
            <span className="block pl-3 t-label text-muted">{league.season} Season · Dynasty</span>
          </span>
        </Link>
        {leagues.length > 1 && (
          <Dropdown
            trigger={
              <button className="hidden h-8 items-center gap-1 rounded-full px-2.5 text-footnote font-medium text-muted hover:bg-sunken hover:text-ink lg:flex">
                Switch League <ChevronDown size={12} />
              </button>
            }
          >
            {leagues.map((l) => (
              <form key={l.id} action={switchLeagueAction}>
                <input type="hidden" name="leagueId" value={l.id} />
                <button className={cn(menuItemClass, l.id === league.id && "font-bold")}>{l.name}</button>
              </form>
            ))}
          </Dropdown>
        )}
        <div className="flex min-w-0 flex-1 justify-center px-2">
          <SearchPill />
        </div>
        {/* my team (lg+), except on my own pages, whose header already shows it (the schedule's view reads the query:
            useSearchParams needs its own Suspense boundary; the fallback reads the path only) */}
        {myTeam && (
          <Suspense fallback={<MyTeamChip myTeam={myTeam} path={path} myMatchupId={myMatchupId} myUserId={user.id} search="" />}>
            <MyTeamChipWithSearch myTeam={myTeam} path={path} myMatchupId={myMatchupId} myUserId={user.id} />
          </Suspense>
        )}
        <ThemeToggle variant="icon" />
        <DesktopBell feed={feed} tz={timezone} />
        <Dropdown
          align="right"
          className="w-64"
          trigger={
            <button className="flex h-10 items-center gap-1 rounded-full px-[5px] text-muted transition-colors duration-press hover:bg-sunken" aria-label="Account menu">
              <Avatar name={user.name} src={user.avatarUrl} size={30} />
              <ChevronDown size={12} className="opacity-70" />
            </button>
          }
        >
          <div className={menuLabelClass}>
            Signed in as <span className="font-bold text-ink">{user.name}</span>
          </div>
          <Link href={`/managers/${user.id}`} className={menuItemClass}>
            <User size={15} aria-hidden /> My Manager Profile
          </Link>
          <Link href="/settings/profile" className={menuItemClass}>
            <Settings size={15} aria-hidden /> {PAGE_TITLES["/settings/profile"].title}
          </Link>
          <Link href="/settings/notifications" className={menuItemClass} title="Phone, email and in-app alerts">
            <BellLine size={15} aria-hidden /> {PAGE_TITLES["/settings/notifications"].title}
          </Link>
          <button type="button" className={menuItemClass} onClick={openFeedback}>
            <MessageSquarePlus size={15} aria-hidden /> Send Feedback
          </button>
          <a href="/preview" target="_blank" rel="noopener" className={menuItemClass}>
            <Monitor size={15} aria-hidden /> New Design Preview
          </a>
          <form action={logoutAction}>
            <button className={cn(menuItemClass, "text-loss [&>svg]:text-loss")}>
              <LogOut size={15} aria-hidden /> Sign Out
            </button>
          </form>
        </Dropdown>
      </div>

      {/* one search for both layouts (phones open it from the ⋯ sheet; ⌘K and "/" everywhere) */}
      <GlobalSearch />
      <NotificationsSheet open={bellOpen} onClose={closeBell} feed={feed} tz={timezone} />
      <Suspense fallback={<MoreSheet open={moreOpen} onClose={closeMore} path={path} search="" items={items} league={league} leagues={leagues} myTeam={myTeam} user={user} />}>
        <MoreSheetWithSearch open={moreOpen} onClose={closeMore} path={path} items={items} league={league} leagues={leagues} myTeam={myTeam} user={user} />
      </Suspense>
    </header>
  );
}
