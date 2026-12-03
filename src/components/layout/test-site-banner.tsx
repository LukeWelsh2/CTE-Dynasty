"use client";
// SITE_MODE=test: a slim grey strip under the chrome on every signed-in page ("Test Site · data may be reset" + Send
// Feedback). In the page flow (not fixed), so it never covers the top bar or the phone tab bar; it can't be dismissed.
// v4 tokens: the one fill grey, a warn-coloured flask glyph, the accent text button.
import { FlaskConical, MessageSquarePlus } from "lucide-react";
import { openFeedback } from "@/components/feedback/feedback-dialog";

export function TestSiteBanner() {
  return (
    <div role="region" aria-label="Test site" className="bg-sunken text-ink">
      <div className="mx-auto flex min-h-10 max-w-[1400px] items-center gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] text-footnote sm:pr-2">
        <FlaskConical size={15} className="shrink-0 text-warn" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-bold">Test Site</span>
          <span className="text-muted"> · data may be reset</span>
        </span>
        <button
          type="button"
          onClick={openFeedback}
          className="relative inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-callout text-brand-600 transition-opacity duration-press after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:opacity-50 active:duration-0 dark:text-brand-400 [@media(hover:hover)]:hover:bg-pressed-fill"
        >
          <MessageSquarePlus size={15} aria-hidden /> Send Feedback
        </button>
      </div>
    </div>
  );
}
