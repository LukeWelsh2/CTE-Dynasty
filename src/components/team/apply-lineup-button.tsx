"use client";
// One-tap "Apply" for insight recommendations (v4): saves a complete lineup via the unchanged lineup server action.
// Row size: a 40px capsule on phones, 32px from sm (with a 44px hit area); md: the 44/40px page button. Insights'
// "Apply N Changes · +13.4" is the one primary button; its per-row Apply buttons are tinted (I-059).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/utils";
import { saveLineupAction } from "@/lib/team/actions";
import type { LineupAssignmentLite } from "@/lib/team/lineup-model";
import { friendlyError } from "@/lib/team/format";
import { LINEUP_SAVED_EVENT } from "./roster-tab-dot";

export function ApplyLineupButton({
  teamId,
  week,
  lineup,
  label = "Apply",
  successMessage,
  variant = "primary",
  disabled,
  size = "xs",
  className,
}: {
  teamId: string;
  week: number;
  lineup: LineupAssignmentLite[];
  label?: string;
  successMessage?: string;
  variant?: "primary" | "secondary" | "tinted" | "gold" | "success";
  disabled?: boolean;
  /** xs: 40px on phones / 32px from sm (row buttons) · md: 44px / 40px from sm */
  size?: "xs" | "md";
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className={size === "md" ? buttonClass(variant, "md", cn("shrink-0", className)) : buttonClass(variant, "sm", cn("h-10 shrink-0 px-3.5 sm:h-8 sm:px-3", className))}
      onClick={() =>
        start(async () => {
          try {
            const res = await saveLineupAction({ teamId, week, lineup });
            if (!res.ok) toast.error(res.error);
            else {
              toast.success(successMessage ?? res.message ?? "Lineup updated");
              // the Roster tab's red dot asks again (it no longer re-asks on every server render)
              window.dispatchEvent(new Event(LINEUP_SAVED_EVENT));
              router.refresh();
            }
          } catch (e) {
            toast.error(friendlyError(e));
          }
        })
      }
    >
      {pending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden className={size === "xs" ? "hidden sm:block" : undefined} />}
      {label}
    </button>
  );
}
