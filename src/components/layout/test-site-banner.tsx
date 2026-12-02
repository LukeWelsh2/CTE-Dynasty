"use client";
// SITE_MODE=test: a slim amber strip under the chrome on every signed-in page ("Test site · data may be reset" +
// Send feedback). In the page flow (not fixed), so it never covers the top bar or the phone tab bar; it can't be
// dismissed.
import { FlaskConical, MessageSquarePlus } from "lucide-react";
import { openFeedback } from "@/components/feedback/feedback-dialog";

export function TestSiteBanner() {
  return (
    <div role="region" aria-label="Test site" className="border-b border-amber-500/25 bg-amber-400/[0.13] text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
      <div className="mx-auto flex min-h-10 max-w-[1400px] items-center gap-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] text-[13px] sm:min-h-9 sm:pl-4 sm:pr-2">
        <FlaskConical size={15} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-semibold">
          Test site<span className="font-normal"> · data may be reset</span>
        </span>
        <button
          type="button"
          onClick={openFeedback}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-control px-2.5 font-semibold text-brand-700 transition-colors hover:bg-brand-600/[0.08] dark:text-brand-300 dark:hover:bg-brand-400/10 sm:min-h-8"
        >
          <MessageSquarePlus size={15} aria-hidden /> Send feedback
        </button>
      </div>
    </div>
  );
}
