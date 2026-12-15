"use client";
// Channel list (public channels + direct messages with unread counts) and the "new direct message" picker. The list
// has two forms: the desktop sidebar (from md) and, on phones, the channel sheet the top bar's "# General ▾" title
// button opens (I-098): New Message first, then each channel with its unread count and its topic as the sub-line.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Check, Hash, Loader2, Megaphone, Plus, Search, SquarePen } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/client";
import { Avatar, Button } from "@/components/ui/core";
import type { ChannelSummary, ChatMember } from "@/lib/chat/format";
import { cn } from "@/lib/utils";

function UnreadBadge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="numeral ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-live px-1.5 text-count text-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}

export function ChannelList({
  channels,
  activeId,
  meId,
  members,
  onNewDm,
  onNavigate,
  sheet,
}: {
  channels: ChannelSummary[];
  activeId: string;
  meId: string;
  members: Map<string, ChatMember>;
  onNewDm: () => void;
  onNavigate?: () => void;
  /** the phone channel sheet: New Message first, two-line rows (the topic under each name) */
  sheet?: boolean;
}) {
  const pub = channels.filter((c) => c.type !== "DM");
  const dms = channels.filter((c) => c.type === "DM");
  const dmSub = (c: ChannelSummary) => {
    const others = c.memberIds.filter((id) => id !== meId);
    return others.length > 1 ? `Group · ${others.length} managers` : (members.get(others[0] ?? "")?.team?.name ?? "Private");
  };
  const item = (c: ChannelSummary, icon: React.ReactNode) => {
    const active = c.id === activeId;
    const sub = sheet ? (c.type === "DM" ? dmSub(c) : c.topic) : null;
    return (
      <Link
        key={c.id}
        href={`/chat/${c.slug}`}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-2.5 rounded-control px-2.5 py-1.5 text-callout",
          sheet ? "min-h-14" : "min-h-11 md:min-h-9",
          active ? "bg-brand-600/[0.08] font-bold text-brand-700 dark:bg-brand-400/15 dark:text-brand-300" : "text-ink hover:bg-sunken",
          !active && c.unread > 0 && "font-bold",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{c.name}</span>
          {sub && <span className="block truncate text-footnote font-normal text-muted">{sub}</span>}
        </span>
        {!active && <UnreadBadge n={c.unread} />}
      </Link>
    );
  };
  return (
    <nav aria-label="Chat channels" className="flex h-full flex-col">
      <div className={cn("flex-1 space-y-4 overflow-y-auto overscroll-contain", sheet ? "py-1" : "p-2")}>
        {sheet && (
          <button
            type="button"
            onClick={onNewDm}
            className="flex min-h-12 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-button text-accent hover:bg-sunken"
          >
            <SquarePen size={17} className="shrink-0" aria-hidden />
            New Message
          </button>
        )}
        <div>
          <div className="eyebrow px-2.5 pb-1 pt-1">Channels</div>
          <div className="space-y-0.5">
            {pub.map((c) =>
              item(
                c,
                c.type === "ANNOUNCEMENTS" ? <Megaphone size={15} className="shrink-0 opacity-70" /> : <Hash size={15} className="shrink-0 opacity-70" />,
              ),
            )}
          </div>
        </div>
        {(!sheet || dms.length > 0) && (
          <div>
            <div className="flex min-h-10 items-center justify-between pl-2.5">
              <span className="eyebrow">Direct Messages</span>
              {!sheet && (
                <button
                  type="button"
                  onClick={onNewDm}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-accent hover:bg-sunken md:h-8 md:w-8"
                  aria-label="New Direct Message"
                  title="New Direct Message"
                >
                  <Plus size={18} />
                </button>
              )}
            </div>
            {dms.length === 0 ? (
              <button
                type="button"
                onClick={onNewDm}
                className="flex min-h-11 w-full items-center gap-2 rounded-control px-2.5 text-left text-callout font-bold text-accent hover:bg-sunken"
              >
                <Plus size={16} /> New Message
              </button>
            ) : (
              <div className="space-y-0.5">
                {dms.map((c) => {
                  const others = c.memberIds.filter((id) => id !== meId);
                  const first = members.get(others[0] ?? "");
                  return item(
                    c,
                    others.length > 1 ? (
                      <span className="numeral flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sunken text-footnote font-bold text-muted ring-1 ring-line">
                        {others.length}
                      </span>
                    ) : (
                      <Avatar name={first?.displayName ?? c.name} src={first?.avatarUrl} size={24} />
                    ),
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      <Link
        href="/settings/notifications"
        onClick={onNavigate}
        className="flex min-h-12 items-center gap-2 border-t border-line/70 px-4 text-footnote font-medium text-muted hover:text-ink"
      >
        <Bell size={15} /> Mention &amp; DM Alerts
      </Link>
    </nav>
  );
}

export function NewDmModal({ open, onClose, members, meId }: { open: boolean; onClose: () => void; members: ChatMember[]; meId: string }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return members
      .filter((m) => m.userId !== meId)
      .filter((m) => !s || m.displayName.toLowerCase().includes(s) || m.name.toLowerCase().includes(s) || (m.team?.name.toLowerCase().includes(s) ?? false));
  }, [members, meId, q]);
  const start = async () => {
    if (!picked.length) return;
    setBusy(true);
    try {
      const res = await fetch("/api/chat/dm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userIds: picked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not start the conversation");
      onClose();
      setPicked([]);
      router.push(`/chat/${data.slug}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Direct Message"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!picked.length || busy} onClick={() => void start()}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {picked.length > 1 ? `Start Group Chat (${picked.length})` : "Start Chat"}
          </Button>
        </>
      }
    >
      <label className="relative block">
        <span className="sr-only">Search managers</span>
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search managers or teams" className="input pl-9" autoFocus />
      </label>
      <p className="mt-2 text-footnote text-muted">One manager for a private chat, several for a group. Only people in it can read it.</p>
      <ul className="mt-2 max-h-[50vh] divide-y divide-line/70 overflow-y-auto rounded-card ring-1 ring-line/70">
        {list.map((m) => {
          const on = picked.includes(m.userId);
          return (
            <li key={m.userId}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== m.userId) : [...p, m.userId]))}
                className={cn(
                  "flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-sunken",
                  on && "bg-brand-600/[0.06] dark:bg-brand-400/10",
                )}
              >
                <Avatar name={m.displayName} src={m.avatarUrl} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-headline">{m.displayName}</span>
                  {m.team && (
                    <span className="block truncate text-footnote text-muted">{m.team.name}</span>
                  )}
                </span>
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                    on ? "border-brand-600 bg-brand-600 text-white" : "border-line",
                  )}
                >
                  {on && <Check size={13} />}
                </span>
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="px-3 py-6 text-center text-callout text-muted">No managers match “{q}”.</li>}
      </ul>
    </Modal>
  );
}
