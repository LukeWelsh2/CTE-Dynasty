"use client";
// Client widgets for /commissioner/import: the bundle upload, a draft's roster-CSV replacement, discard / delete /
// open-league buttons, and the imported league's accuracy tools (remaining waiver budget, pick confirmation).
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, FileUp, Link2, Loader2, Trash2 } from "lucide-react";
import { Alert, buttonClass } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { useTeamLabel } from "@/components/ui/manager-names";
import { cn } from "@/lib/utils";
import {
  confirmPickAction,
  createOwnerSignupLinkAction,
  deleteImportedLeagueAction,
  discardImportAction,
  replaceRostersFromCsvAction,
  setRemainingFabAction,
  updatePickNoteAction,
  uploadBundleAction,
} from "@/lib/import/actions";
import { changePickOwner } from "@/lib/commissioner/roster-actions";
import { CopyButton } from "@/components/commissioner/members-tools";

type Result = { ok: boolean; error?: string; message?: string };

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, after?: (r: Result) => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) toast.error(r.error ?? "Something went wrong");
        else {
          if (r.message) toast.success(r.message);
          after?.(r);
          router.refresh();
        }
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

async function readFile(f: File): Promise<string> {
  return f.text();
}

/**
 * "Create Your Own Account to Import With" — for a demo commissioner, who can't import: makes (or shows again) a
 * one-use co-commissioner sign-up link to this league with no team, valid 24 hours, with a Copy button. Flat on the
 * page (no box of its own): a heading, the numbered steps and the button.
 */
export function OwnerSignupLink({ initial }: { initial: { link: string; expires: string } | null }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-headline text-ink">Create Your Own Account to Import With</h3>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-callout text-muted">
          <li>Make a sign-up link below. It works once, for 24 hours.</li>
          <li>Open the link in a private window, or here after signing out.</li>
          <li>Create your account with your own email. It joins this league as a co-commissioner without a team.</li>
          <li>Signed in as yourself, come back to Commish › Import League and upload the file.</li>
        </ol>
      </div>
      {error && (
        <Alert tone="error" icon>
          {error}
        </Alert>
      )}
      {link ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input readOnly value={link.link} aria-label="Your sign-up link" className="input h-10 min-w-0 flex-1 font-mono text-footnote" onFocus={(e) => e.currentTarget.select()} />
            <CopyButton text={link.link} label="Copy Link" />
          </div>
          <p className="text-footnote text-muted">One use · expires {link.expires}</p>
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          className={cn(buttonClass("primary", "md"), "w-full justify-center sm:w-auto")}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await createOwnerSignupLinkAction();
              if (!r.ok) {
                setError(r.error);
                return;
              }
              setLink(r.data ?? null);
              if (r.message) toast.success(r.message);
            })
          }
        >
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />}
          {pending ? "Making the Link…" : "Make My Sign-Up Link"}
        </button>
      )}
    </div>
  );
}

/** Upload a league bundle (.json): choose a file or paste the JSON. */
export function BundleUpload() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const submit = (body: string) =>
    start(async () => {
      setError(null);
      const r = await uploadBundleAction(body);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(r.message ?? "File checked.");
      router.push(`/commissioner/import/${r.data!.runId}`);
    });
  return (
    <div className="space-y-3">
      <label className={cn(buttonClass("primary", "md"), "w-full cursor-pointer justify-center sm:w-auto", pending && "pointer-events-none opacity-dim")}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}
        {pending ? "Checking the File…" : "Choose League File (.json)"}
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFileName(f.name);
            submit(await readFile(f));
            if (input.current) input.current.value = "";
          }}
        />
      </label>
      {fileName && <p className="text-footnote text-muted">{fileName}</p>}
      <details className="group">
        <summary className="cursor-pointer list-none text-callout font-semibold text-accent [&::-webkit-details-marker]:hidden">Or Paste the File&apos;s Text</summary>
        <div className="mt-2 space-y-2">
          <textarea className="input min-h-[120px] font-mono text-footnote" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"format":"cte-league-bundle","version":1,…}' aria-label="League file JSON" />
          <button type="button" className={buttonClass("secondary", "sm")} disabled={pending || text.trim().length < 2} onClick={() => submit(text)}>
            Check Pasted File
          </button>
        </div>
      </details>
      {error && (
        <Alert tone="error" icon>
          {error}
        </Alert>
      )}
    </div>
  );
}

/** Replace a draft's rosters from CBS's "Roster Overview (all teams)" CSV. */
export function RosterCsvReplace({ runId }: { runId: string }) {
  const { pending, run } = useRun();
  return (
    <label className={cn(buttonClass("secondary", "sm"), "cursor-pointer", pending && "pointer-events-none opacity-dim")}>
      {pending ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />}
      Replace Rosters from a Roster CSV
      <input
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const text = await f.text();
          e.target.value = "";
          run(() => replaceRostersFromCsvAction(runId, text));
        }}
      />
    </label>
  );
}

export function DiscardDraftButton({ runId }: { runId: string }) {
  const { pending, run } = useRun();
  const router = useRouter();
  return (
    <button
      type="button"
      className={buttonClass("ghost", "sm")}
      disabled={pending}
      onClick={() => {
        if (!window.confirm("Discard this draft? Nothing has been imported yet.")) return;
        run(() => discardImportAction(runId), () => router.push("/commissioner/import"));
      }}
    >
      {pending && <Loader2 size={14} className="animate-spin" />}
      Discard Draft
    </button>
  );
}

/** "Delete imported league": exact scope listed, typed-name confirmation. */
export function DeleteImportedLeague({ runId, leagueName, scope }: { runId: string; leagueName: string; scope: { label: string; value: number }[] }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { pending, run } = useRun();
  return (
    <>
      <button type="button" className={buttonClass("danger", "sm")} onClick={() => setOpen(true)}>
        <Trash2 size={14} /> Delete Imported League
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete Imported League">
        <div className="space-y-3 text-callout">
          <p>
            This permanently deletes <b>{leagueName}</b> and everything in it. Accounts are kept; members lose access to this league. Other leagues are not touched.
          </p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-tile bg-sunken px-3 py-2 text-footnote">
            {scope.map((s) => (
              <li key={s.label} className="flex justify-between gap-2">
                <span className="text-muted">{s.label}</span>
                <span className="numeral font-semibold text-ink">{s.value}</span>
              </li>
            ))}
          </ul>
          <label className="block">
            <span className="label">Type the league name to confirm</span>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={leagueName} autoComplete="off" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass("secondary", "md")} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={buttonClass("danger", "md")}
              disabled={pending || typed.trim().toLowerCase() !== leagueName.trim().toLowerCase()}
              onClick={() => run(() => deleteImportedLeagueAction(runId, typed), () => setOpen(false))}
            >
              {pending && <Loader2 size={14} className="animate-spin" />}
              Delete League
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** A team's unknown remaining waiver budget ("–") with an inline editor ($0 to the season budget `max`). */
export function FabSetter({ teamId, value, unknown, max }: { teamId: string; value: number; unknown: boolean; max: number }) {
  const [amount, setAmount] = useState(unknown ? "" : String(value));
  const { pending, run } = useRun();
  const n = Number(amount);
  const valid = amount.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= max;
  return (
    <form
      className="flex items-center justify-end gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) run(() => setRemainingFabAction({ teamId, amount: n }));
      }}
    >
      <span className="text-muted">$</span>
      <input
        className="input h-9 w-16 px-2 text-right"
        inputMode="numeric"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
        placeholder="—"
        aria-label="Remaining Waiver Budget"
        aria-invalid={amount !== "" && !valid}
        title={`$0 to $${max}`}
      />
      <button type="submit" className={buttonClass("secondary", "xs")} disabled={!valid || pending || (!unknown && n === value)} aria-label="Save Remaining Waiver Budget">
        {pending ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
      </button>
    </form>
  );
}

/** A pick that needs a commissioner: confirm the owner, move it, or edit its note. */
export function PickReview({ pickId, ownerId, teams, note, conditional }: { pickId: string; ownerId: string; teams: { id: string; name: string }[]; note: string | null; conditional: boolean }) {
  const [to, setTo] = useState(ownerId);
  const [text, setText] = useState(note ?? "");
  const [cond, setCond] = useState(conditional);
  const { pending, run } = useRun();
  const teamLabel = useTeamLabel();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-9 w-auto min-w-0 max-w-full flex-1 py-0" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Owner">
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {teamLabel(t)}
            </option>
          ))}
        </select>
        {to !== ownerId ? (
          <button type="button" className={buttonClass("primary", "sm")} disabled={pending} onClick={() => run(() => changePickOwner({ pickId, toTeamId: to }))}>
            Move Pick
          </button>
        ) : (
          <button type="button" className={buttonClass("primary", "sm")} disabled={pending} onClick={() => run(() => confirmPickAction({ pickId }))}>
            <Check size={14} /> Confirm Owner
          </button>
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-footnote font-semibold text-accent">Edit Note</summary>
        <div className="mt-2 space-y-2">
          <textarea className="input min-h-[64px] text-footnote" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label="Pick note" />
          <label className="flex items-center gap-2 text-footnote">
            <input type="checkbox" className="accent-accent" checked={cond} onChange={(e) => setCond(e.target.checked)} /> Conditional
          </label>
          <button type="button" className={buttonClass("secondary", "sm")} disabled={pending} onClick={() => run(() => updatePickNoteAction({ pickId, note: text, conditional: cond }))}>
            Save Note
          </button>
        </div>
      </details>
    </div>
  );
}
