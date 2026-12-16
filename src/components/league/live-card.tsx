"use client";
// The League hub's live button card: Message Board (unread posts, with the last post as its second line — the chat
// preview Home used to show; from md only, since phones have the top bar's chat circle, I-052). Its count moves with
// the top bar's: it shares useChatUnread (src/components/layout/live-counts.ts), so a new post or a "Mark All Read"
// anywhere on the page updates the card without a reload. The last-post line follows the main board live too
// (chat.message / chat.edit / chat.delete on chat:<general>), as Home's chat preview did. Notifications have one home,
// the bell (I-052). HubLiveRefresh re-renders the hub when a commissioner announcement arrives, so League Notes shows
// it at once.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ButtonCard } from "@/components/ui/core";
import { useChatUnread } from "@/components/layout/live-counts";
import { useLiveEvents } from "@/lib/realtime/client";
import { isNewer } from "@/lib/realtime/live-store";
import { requestRefresh } from "@/lib/realtime/refresh";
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
  asOf,
  className,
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
  /** when the hub read `last` (ms, before its reads): a post that arrived live after it stays over it */
  asOf?: number;
  className?: string;
}) {
  const unread = useChatUnread(userId, initialUnread, channelIds);
  // the newest post seen live (`at`: the event's server time); fresh server props (router.refresh) replace it unless
  // it was posted after they were read (the live store's asOf rule, @/lib/realtime/live-store)
  const [live, setLive] = useState<{ id: string; text: string; at: number } | null>(null);
  const [seen, setSeen] = useState(last);
  if (seen !== last) {
    setSeen(last);
    setLive((cur) => (cur && isNewer(cur.at, asOf) ? cur : null));
  }
  useLiveEvents([generalId ? `chat:${generalId}` : null], (e) => {
    const at = Date.parse(e.at) || 0;
    if (e.type === "chat.message") {
      const p = postOf(e.data);
      if (p) setLive({ id: p.id, text: `${names[p.userId] ?? "League"}: ${previewText(p.body, 90)}`, at });
    } else if (e.type === "chat.edit") {
      const p = postOf(e.data);
      if (p) setLive((cur) => (cur?.id === p.id ? { id: p.id, text: `${names[p.userId] ?? "League"}: ${previewText(p.body, 90)}`, at } : cur));
    } else if (e.type === "chat.delete") {
      const id = (e.data as { id?: unknown } | null)?.id;
      setLive((cur) => (cur && cur.id === id ? null : cur));
    }
  });
  const line = live?.text ?? last;
  return <ButtonCard href="/chat" title="Message Board" subtitle={line ?? undefined} detail={<UnreadBadge count={unread} what={unread === 1 ? "post" : "posts"} />} className={className} />;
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
      requestRefresh(router);
    }, 600);
  });
  return null;
}
