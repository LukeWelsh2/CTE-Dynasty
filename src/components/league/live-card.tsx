"use client";
// The League hub's two live button cards: Message Board (unread posts, with the last post as its second line — the
// chat preview Home used to show) and Notifications (unread). Both counts move with the top bar's: they share
// useChatUnread / useUnreadNotifications (src/components/layout/live-counts.ts), so a new post, a new notification or
// a "Mark All Read" anywhere on the page updates the card without a reload. The last-post line follows the main board
// live too (chat.message / chat.edit / chat.delete on chat:<general>), as Home's chat preview did.
// HubLiveRefresh re-renders the hub when a commissioner announcement arrives, so League Notes shows it at once.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ButtonCard } from "@/components/ui/core";
import { useChatUnread, useUnreadNotifications } from "@/components/layout/live-counts";
import { useLiveEvents } from "@/lib/realtime/client";
import { previewText } from "@/components/home/logic";

function UnreadBadge({ count, what }: { count: number; what: string }) {
  if (count <= 0) return null;
  const n = count > 99 ? "99+" : String(count);
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-live px-1.5 text-count tabular-nums text-white" aria-label={`${count} unread ${what}`}>
      {n}
    </span>
  );
}

/** A user post from a chat.message / chat.edit payload (the chat DTO); null for system posts and anything else. */
function postOf(raw: unknown): { id: string; userId: string; body: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== "string" || typeof m.body !== "string" || typeof m.userId !== "string" || m.deletedAt) return null;
  if (m.kind !== undefined && m.kind !== "USER") return null;
  return { id: m.id, userId: m.userId, body: m.body };
}

export function MessageBoardCard({
  userId,
  initialUnread,
  channelIds,
  generalId,
  names,
  last,
}: {
  userId: string;
  initialUnread: number;
  channelIds: string[];
  /** the main board's channel id, whose posts feed the second line live */
  generalId: string | null;
  /** member userId → display name, for posts that arrive live */
  names: Record<string, string>;
  /** the last post on the main board: "Name: words…" */
  last: string | null;
}) {
  const unread = useChatUnread(userId, initialUnread, channelIds);
  // the newest post seen live; fresh server props (router.refresh) replace it
  const [live, setLive] = useState<{ id: string; text: string } | null>(null);
  const [seen, setSeen] = useState(last);
  if (seen !== last) {
    setSeen(last);
    setLive(null);
  }
  useLiveEvents([generalId ? `chat:${generalId}` : null], (e) => {
    if (e.type === "chat.message") {
      const p = postOf(e.data);
      if (p) setLive({ id: p.id, text: `${names[p.userId] ?? "League"}: ${previewText(p.body, 90)}` });
    } else if (e.type === "chat.edit") {
      const p = postOf(e.data);
      if (p) setLive((cur) => (cur?.id === p.id ? { id: p.id, text: `${names[p.userId] ?? "League"}: ${previewText(p.body, 90)}` } : cur));
    } else if (e.type === "chat.delete") {
      const id = (e.data as { id?: unknown } | null)?.id;
      setLive((cur) => (cur && cur.id === id ? null : cur));
    }
  });
  const line = live?.text ?? last;
  return <ButtonCard href="/chat" title="Message Board" subtitle={line ?? undefined} detail={<UnreadBadge count={unread} what={unread === 1 ? "post" : "posts"} />} />;
}

/**
 * Re-renders the hub (router.refresh) when a commissioner announcement reaches this viewer — the COMMISSIONER
 * notification on user:<id>, or the announcement's system post on the main board when it was posted without a
 * notification — so League Notes (and a bell tap on /league#notes, which only moves the hash) shows it straight away.
 * Bursts collapse into one refresh.
 */
export function HubLiveRefresh({ userId, generalId }: { userId: string; generalId: string | null }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useLiveEvents([`user:${userId}`, generalId ? `chat:${generalId}` : null], (e) => {
    const d = (e.data ?? null) as { type?: unknown; data?: unknown } | null;
    const announcement =
      (e.type === "notification" && d?.type === "COMMISSIONER") ||
      (e.type === "chat.message" && !!d?.data && typeof d.data === "object" && typeof (d.data as { announcementId?: unknown }).announcementId === "string");
    if (!announcement || timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      router.refresh();
    }, 600);
  });
  return null;
}

export function NotificationsCard({ userId, initialUnread }: { userId: string; initialUnread: number }) {
  const [unread] = useUnreadNotifications(userId, initialUnread);
  return <ButtonCard href="/notifications" title="Notifications" detail={<UnreadBadge count={unread} what={unread === 1 ? "notification" : "notifications"} />} />;
}
