"use client";
// Live unread counts shared by the top bar (the chat circle, the bell) and the League hub's Message Board and
// Notifications cards, so every place that shows a count moves together:
//   useUnreadNotifications(userId, initial, { ignoreSource? })
//     +1 on a live `notification` (user:<id>); follows read-state changes made anywhere on the page through the window
//     event "cte:notifications-read" (S3-E's inbox fires it; the bell fires it with source "bell"); resyncs when the
//     server count (`initial`) changes after a router.refresh().
//   announceNotificationsRead(detail)   fire that event (the bell's Mark Read / Mark All Read).
//   useChatUnread(userId, initial, channelIds)
//     unread Message Board posts: GET /api/chat/unread on mount, focus, after leaving /chat and on live chat events.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useLiveEvents } from "@/lib/realtime/client";
import { NOTIFICATIONS_READ_EVENT } from "@/components/community/notification-list";
import { unreadAfter, type NotificationsReadDetail } from "@/lib/hub/values";

export type { NotificationsReadDetail };

/** Tell every count on the page that notifications changed read state. */
export function announceNotificationsRead(detail: NotificationsReadDetail) {
  try {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT, { detail }));
  } catch {
    /* an old browser: the counts catch up on the next page load */
  }
}

/** A count that follows the server value: a new `initial` (after router.refresh()) replaces the local one. */
function useSyncedCount(initial: number) {
  const [count, setCount] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setCount(initial);
  }
  return [count, setCount] as const;
}

export function useUnreadNotifications(userId: string, initial: number, opts: { ignoreSource?: string } = {}) {
  const [unread, setUnread] = useSyncedCount(initial);
  useLiveEvents([`user:${userId}`], (e) => {
    if (e.type === "notification") setUnread((u) => u + 1);
  });
  const ignore = opts.ignoreSource;
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<NotificationsReadDetail>).detail;
      if (!d || (ignore && d.source === ignore)) return;
      setUnread((u) => unreadAfter(u, d));
    };
    window.addEventListener(NOTIFICATIONS_READ_EVENT, on);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, on);
  }, [ignore, setUnread]);
  return [unread, setUnread] as const;
}

/** Unread Message Board posts: GET /api/chat/unread on mount, on focus, after leaving /chat and on live chat events. */
export function useChatUnread(userId: string, initial: number, channelIds: string[]) {
  const [unread, setUnread] = useSyncedCount(initial);
  const path = usePathname() ?? "/";
  const prevPath = useRef(path);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    fetch("/api/chat/unread", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { unread?: unknown } | null) => {
        if (d && typeof d.unread === "number") setUnread(d.unread);
      })
      .catch(() => undefined);
  }, [setUnread]);
  const soon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(refresh, 500);
  }, [refresh]);

  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh]);
  // reading the board marks posts read: recount on the way out
  useEffect(() => {
    if (prevPath.current !== path && (prevPath.current === "/chat" || prevPath.current.startsWith("/chat/"))) refresh();
    prevPath.current = path;
  }, [path, refresh]);

  useLiveEvents([`user:${userId}`, ...channelIds.map((id) => `chat:${id}`)], (e) => {
    if (e.type === "chat.message" || e.type === "chat.delete" || e.type === "chat.activity") soon();
    else if (e.type === "notification" && String((e.data as { type?: unknown } | null)?.type ?? "").startsWith("CHAT")) soon();
  });
  return unread;
}
