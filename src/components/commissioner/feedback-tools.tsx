"use client";
// Status control for one feedback report on /commissioner/feedback: New / Planned / Fixed / Won't fix plus an
// optional note. Saving writes the action log; switching to Fixed notifies the sender (with the note).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/ui/core";
import { SegmentedControl } from "@/components/ui/client";
import { setFeedbackStatus } from "@/lib/feedback/actions";
import { FEEDBACK_STATUS_LABEL, FEEDBACK_STATUSES, NOTE_MAX, type FeedbackStatus } from "@/lib/feedback/logic";

export function FeedbackStatusForm({ id, status, sender, notifies }: { id: string; status: FeedbackStatus; sender: string | null; /** the sender gets the Fixed alert (not the viewer's own report) */ notifies: boolean }) {
  const [value, setValue] = useState<FeedbackStatus>(status);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const changed = value !== status || note.trim().length > 0;
  const alertsSender = notifies && value === "FIXED" && status !== "FIXED";
  return (
    <form
      className="max-w-xl space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed) return;
        start(async () => {
          try {
            const r = await setFeedbackStatus({ id, status: value, note });
            if (!r.ok) toast.error(r.error);
            else {
              if (r.message) toast.success(r.message);
              setNote("");
              router.refresh();
            }
          } catch (err) {
            toast.error((err as Error).message);
          }
        });
      }}
    >
      <SegmentedControl ariaLabel="Status" full value={value} onChange={setValue} options={FEEDBACK_STATUSES.map((s) => ({ value: s, label: FEEDBACK_STATUS_LABEL[s] }))} />
      <label className="block">
        <span className="label">Note (optional)</span>
        <input
          className="input"
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          placeholder={alertsSender && sender ? `Included in the alert to ${sender}` : "Kept with the report"}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="submit" className={buttonClass("primary", "md", "w-full sm:w-auto")} disabled={!changed || pending}>
          {pending && <Loader2 size={14} className="animate-spin" />} Save status
        </button>
        {alertsSender && sender && <span className="text-footnote text-muted">{sender} gets an alert when you save.</span>}
      </div>
    </form>
  );
}
