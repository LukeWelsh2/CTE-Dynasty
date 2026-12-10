"use client";
// "Message" button: opens (or creates) a direct-message channel with a manager. `iconOnly` renders a 40px round
// icon button (list rows: the chat bubble in the interactive blue) with the label as its accessible name.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function DmButton({
  userId,
  label = "Message",
  size = "sm",
  variant = "secondary",
  className,
  iconOnly,
}: {
  userId: string;
  label?: string;
  size?: "xs" | "sm" | "md";
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  iconOnly?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const open = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/chat/dm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userIds: [userId] }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Couldn't open the conversation");
      router.push(`/chat/${data.slug}`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };
  if (iconOnly)
    return (
      <button
        type="button"
        disabled={busy}
        onClick={open}
        aria-label={label}
        title={label}
        className={cn(
          "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-600 transition-colors duration-press after:absolute after:-inset-0.5 after:content-[''] active:bg-pressed-fill active:duration-0 disabled:opacity-dim dark:text-brand-400 [@media(hover:hover)]:hover:bg-sunken",
          className,
        )}
      >
        {busy ? <Loader2 size={18} className="animate-spin" /> : <Icon name="chatBubble" size={20} />}
      </button>
    );
  return (
    <button type="button" disabled={busy} className={buttonClass(variant, size, className)} onClick={open}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Icon name="chatBubble" size={15} />}
      {label}
    </button>
  );
}
