"use client";
// Keeper designation toggle (saves immediately) and the "Clear All" button (v4). The toggle is a 44px tap target
// holding a 24px check circle (the interactive blue when kept, a hairline ring when not); the real checkbox stays in
// the DOM for keyboard and screen readers. The actions (setKeeperAction, clearKeepersAction) are unchanged.
import { useEffect, useOptimistic, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { clearKeepersAction, setKeeperAction } from "@/lib/keepers/actions";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/utils";

export function KeeperToggle({ teamId, playerId, playerName, checked, disabled, title }: { teamId: string; playerId: string; playerName: string; checked: boolean; disabled?: boolean; title?: string }) {
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(checked);
  const off = disabled || pending;
  return (
    <label className={cn("relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full", off && "cursor-not-allowed")} title={title ?? (optimistic ? "Kept" : "Keep")}>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={optimistic}
        disabled={off}
        aria-label={`Keep ${playerName}`}
        onChange={(e) => {
          const keep = e.target.checked;
          start(async () => {
            setOptimistic(keep);
            try {
              const r = await setKeeperAction({ teamId, playerId, keep });
              if (!r.ok) toast.error(r.error);
              else if (r.message) toast.success(r.message);
            } catch (err) {
              toast.error((err as Error).message);
            }
          });
        }}
      />
      <span
        aria-hidden
        className={cn(
          "inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors duration-press peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
          optimistic ? "bg-brand-600 text-white dark:bg-brand-400 dark:text-surface" : "shadow-[inset_0_0_0_1.5px_rgb(var(--c-muted))]",
          disabled && "opacity-dim",
        )}
      >
        {pending ? <Loader2 size={14} className="animate-spin" /> : optimistic ? <Check size={14} strokeWidth={3} /> : null}
      </span>
    </label>
  );
}

export function ClearKeepersButton({ teamId, disabled }: { teamId: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={disabled || pending}
      className={buttonClass("plain", "sm", "shrink-0")}
      onClick={() => {
        if (!window.confirm("Remove every keeper designation for this team?")) return;
        start(async () => {
          const r = await clearKeepersAction({ teamId });
          if (!r.ok) toast.error(r.error);
          else if (r.message) toast.success(r.message);
        });
      }}
    >
      {pending && <Loader2 size={14} className="animate-spin" aria-hidden />}
      Clear All
    </button>
  );
}

/**
 * On a full page load of /team/keepers#league (a link from another page or a bookmark) the browser's own fragment
 * scroll can run while the streamed page is still the loading skeleton, so it lands at the top. Once the skeleton has
 * gone and the section exists, bring it into view (in-app navigations are handled by the shell). A wheel, touch or
 * key from the user stops it. Renders nothing.
 */
export function HashSectionOnLoad() {
  useEffect(() => {
    const raw = window.location.hash.slice(1);
    if (!raw) return;
    let id = raw;
    try {
      id = decodeURIComponent(raw);
    } catch {}
    let stop = false;
    const cancel = () => {
      stop = true;
    };
    const t0 = performance.now();
    const tick = () => {
      if (stop || performance.now() - t0 > 6000) return done();
      const el = document.querySelector("main .skeleton") ? null : document.getElementById(id);
      if (!el) return void requestAnimationFrame(tick);
      const top = el.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start" });
      done();
    };
    const done = () => {
      stop = true;
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchstart", cancel);
      window.removeEventListener("keydown", cancel);
    };
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchstart", cancel, { passive: true });
    window.addEventListener("keydown", cancel);
    requestAnimationFrame(tick);
    return done;
  }, []);
  return null;
}
