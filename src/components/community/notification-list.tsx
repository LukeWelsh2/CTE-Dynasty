"use client";
// The notification inbox (/notifications), design system v4: a toolbar row (the page's All / Unread switch + a ⋯
// button), the type chips, then one ruled day bar per day carrying the day's count as on /transactions (S21), as
// "NEW: 4 · TOTAL: 6" when only some rows are new (I-100) over flat rows — a grey icon disc with the blue unread dot, the bold title, the
// time, up to three lines of body and a chevron. A tap opens the
// notification's target (through notificationHref) and marks it read. The ⋯ sheet holds Mark All Read, Mark Read or
// Unread (row by row), Delete Read and Alert Settings. Live: a new notification on user:<id> refreshes the page.
//
// After a read-state change the list also fires a window event, so a listener (the bell) can follow without a refetch:
//   window "cte:notifications-read"  detail: { ids: string[] | "all"; unread: boolean }
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Bell,
  CalendarClock,
  Circle,
  CircleCheck,
  ClipboardList,
  Flame,
  Gavel,
  HeartPulse,
  Megaphone,
  MessageCircle,
  Newspaper,
  Scale,
  Trophy,
  Waves,
} from "lucide-react";
import { toast } from "sonner";
import { useLiveEvents } from "@/lib/realtime/client";
import { requestRefresh } from "@/lib/realtime/refresh";
import { deleteReadNotificationsAction, markNotificationsAction } from "@/lib/profiles/actions";
import { notificationBodyText, notificationTitleText } from "@/lib/players/news-text";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { notificationHref } from "@/lib/notifications/href";
import { cn } from "@/lib/utils";
import { BarTotal, ButtonCard, ButtonStack, IconButton, Note, SectionBar } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";

export interface InboxItem {
  id: string;
  type: string;
  /** the type's name (tooltip of the icon disc) */
  typeLabel: string;
  title: string;
  body: string;
  /** the stored url (a same-site path) or null; the row opens notificationHref({ type, url }) */
  url: string | null;
  read: boolean;
  /** "Nov 25, 12:33 AM" in the league zone (tooltip) */
  time: string;
  /** "12:33 AM" in the league zone (shown) */
  clock: string;
  /** "3h ago" */
  ago: string;
}

export interface InboxDay {
  key: string;
  /** "Today", "Yesterday", "Wed, Nov 25" */
  label: string;
  items: InboxItem[];
}

export const NOTIFICATIONS_READ_EVENT = "cte:notifications-read";

// the type tells the glyph (a quiet grey disc); colour stays for the unread dot
const ICONS: Record<string, typeof Bell> = {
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

function iconFor(type: string) {
  return ICONS[type] ?? ICONS[type.split("_")[0] ?? ""] ?? Bell;
}

function announce(ids: string[] | "all", unread: boolean) {
  try {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT, { detail: { ids, unread } }));
  } catch {
    /* old browsers: the bell catches up on the next page load */
  }
}

export function NotificationList({
  days,
  userId,
  toolbar,
  filters,
  empty,
  footer,
  unreadTotal,
  readTotal,
}: {
  days: InboxDay[];
  userId: string;
  /** the All / Unread switch (server-rendered links); the ⋯ button sits at its right */
  toolbar?: React.ReactNode;
  /** the type chips row */
  filters?: React.ReactNode;
  /** shown instead of the day groups when there is nothing to list */
  empty?: React.ReactNode;
  /** under the list (paging) */
  footer?: React.ReactNode;
  /** every unread notification of the user (Mark All Read) */
  unreadTotal: number;
  /** every read notification of the user (Delete Read) */
  readTotal: number;
}) {
  const router = useRouter();
  const [readOverride, setReadOverride] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLiveEvents([`user:${userId}`], (e) => {
    if (e.type !== "notification") return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => requestRefresh(router), 400);
  });

  const isRead = (n: InboxItem) => readOverride[n.id] ?? n.read;
  const setRead = (n: InboxItem, read: boolean, refresh = false) => {
    setReadOverride((o) => ({ ...o, [n.id]: read }));
    announce([n.id], !read);
    start(async () => {
      const res = await markNotificationsAction({ ids: [n.id], unread: !read });
      if (!res.ok) {
        toast.error(res.error);
        setReadOverride((o) => ({ ...o, [n.id]: !read }));
        announce([n.id], read);
      } else if (refresh) router.refresh();
    });
  };

  const closeMenu = () => {
    setMenu(false);
    setConfirmDelete(false);
  };

  const markAll = () =>
    start(async () => {
      const res = await markNotificationsAction({ all: true });
      if (!res.ok) return void toast.error(res.error);
      announce("all", false);
      setReadOverride({});
      closeMenu();
      toast.success(res.message ?? "All caught up");
      router.refresh();
    });

  const deleteRead = () =>
    start(async () => {
      const res = await deleteReadNotificationsAction();
      if (!res.ok) return void toast.error(res.error);
      setReadOverride({});
      closeMenu();
      if (res.message) toast.success(res.message);
      router.refresh();
    });

  const unreadNow = Math.max(
    0,
    unreadTotal + days.reduce((a, d) => a + d.items.reduce((b, n) => b + (readOverride[n.id] === undefined ? 0 : (readOverride[n.id] ? 0 : 1) - (n.read ? 0 : 1)), 0), 0),
  );
  const readNow = Math.max(0, readTotal + unreadTotal - unreadNow);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <div className="min-w-0 flex-1">{toolbar}</div>
        <IconButton label="Inbox options" variant="ghost" aria-haspopup="dialog" onClick={() => setMenu(true)} className="-mr-2">
          <Icon name="more" size={20} />
        </IconButton>
      </div>
      {filters && <div className="mb-4">{filters}</div>}

      {editing && (
        <div className="mb-3 flex min-h-11 items-center gap-3 rounded-md bg-sunken px-4">
          <span className="min-w-0 flex-1 text-footnote text-muted">Tap a notification to mark it read or unread.</span>
          <button type="button" onClick={() => setEditing(false)} className="-mr-2 flex h-11 items-center rounded-full px-2 text-callout text-brand-600 active:opacity-50 dark:text-brand-400">
            Done
          </button>
        </div>
      )}

      {days.length === 0 ? (
        empty
      ) : (
        <div className="space-y-4">
          {days.map((d) => {
            const fresh = d.items.filter((n) => !isRead(n)).length;
            // the day's count (as the /transactions day bars); "NEW: n" first only when some of the day's rows are read
            // (all new: every row has its dot)
            const mixed = fresh > 0 && fresh !== d.items.length;
            return (
              <SectionBar
                key={d.key}
                title={d.label}
                value={mixed ? <BarTotal label="New" value={fresh} second={{ label: "Total", value: d.items.length }} /> : <span className="t-figure text-figure-md text-ink">{d.items.length}</span>}
              >
                <ul>
                  {d.items.map((n, i) => {
                    const read = isRead(n);
                    const TypeIcon = iconFor(n.type);
                    // D-words at display time: stored "FAB" text reads "waiver budget", an older "🏈 TOUCHDOWN" reads
                    // "🏈 Touchdown" and a lineup warning's slot code its word (the rows stay as written)
                    const title = budgetWords(notificationTitleText(n.type, n.title));
                    const href = notificationHref({ type: n.type, url: n.url });
                    const content = (
                      <>
                        <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted" title={n.typeLabel}>
                          <TypeIcon size={16} aria-hidden />
                          {!read && <span aria-hidden className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-brand-600 ring-2 ring-panel dark:bg-brand-400" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-3">
                            <span className={cn("min-w-0 text-subhead text-ink", read ? "font-medium" : "font-bold")}>
                              {!read && <span className="sr-only">Unread: </span>}
                              {title}
                            </span>
                            <time className="shrink-0 whitespace-nowrap text-footnote text-muted" title={`${n.time} · ${n.ago}`}>
                              {n.clock}
                            </time>
                          </span>
                          {n.body && <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-post text-muted">{budgetWords(notificationBodyText(n.type, n.body))}</span>}
                        </span>
                      </>
                    );
                    const rowCls = "flex min-w-0 flex-1 items-start gap-3 py-3 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken";
                    return (
                      <li key={n.id} className={cn("relative", i > 0 && "before:absolute before:inset-x-0 before:top-0 before:border-t before:border-line before:content-['']")}>
                        {editing ? (
                          <button
                            type="button"
                            onClick={() => setRead(n, !read)}
                            aria-pressed={read}
                            aria-label={read ? `Mark “${title}” as unread` : `Mark “${title}” as read`}
                            className={cn(rowCls, "-mx-2 w-[calc(100%+1rem)] rounded-field px-2 text-left")}
                          >
                            {content}
                            {read ? <Circle size={18} className="mt-1.5 shrink-0 text-faint" aria-hidden /> : <CircleCheck size={20} className="mt-1 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />}
                          </button>
                        ) : href ? (
                          <Link href={href} onClick={() => !read && setRead(n, true)} className={cn(rowCls, "-mx-2 rounded-field px-2")}>
                            {content}
                            <Icon name="chevronRight" size={13} className="mt-3 shrink-0 text-faint" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => !read && setRead(n, true)}
                            className={cn(rowCls, "-mx-2 w-[calc(100%+1rem)] rounded-field px-2 text-left", read && "cursor-default active:bg-transparent")}
                            aria-label={read ? undefined : `${title}: mark as read`}
                          >
                            {content}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </SectionBar>
            );
          })}
        </div>
      )}
      {footer}

      <Modal open={menu} onClose={closeMenu} title="Inbox" subtitle={unreadNow ? `${unreadNow} new` : "All caught up"}>
        {confirmDelete ? (
          <>
            <Note className="pt-0">
              Delete {readNow} read notification{readNow === 1 ? "" : "s"}? Unread ones stay. This can&apos;t be undone.
            </Note>
            <ButtonStack label="Delete read notifications">
              <ButtonCard title={`Delete ${readNow} Read`} danger onClick={deleteRead} disabled={pending} />
              <ButtonCard title="Keep Them" onClick={() => setConfirmDelete(false)} />
            </ButtonStack>
          </>
        ) : (
          <ButtonStack label="Inbox options">
            <ButtonCard title="Mark All Read" detail={unreadNow || undefined} onClick={markAll} disabled={pending || unreadNow === 0} />
            <ButtonCard
              title="Mark Read or Unread"
              subtitle="Tap notifications one by one"
              onClick={() => {
                setEditing(true);
                closeMenu();
              }}
              disabled={days.length === 0}
            />
            <ButtonCard title="Delete Read" detail={readNow || undefined} danger onClick={() => setConfirmDelete(true)} disabled={pending || readNow === 0} />
            <ButtonCard title="Alert Settings" href="/settings/notifications" />
          </ButtonStack>
        )}
      </Modal>
    </div>
  );
}
