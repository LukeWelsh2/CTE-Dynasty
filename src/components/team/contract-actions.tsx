"use client";
// Contract actions on /team/contracts (v4): Extend, Franchise Tag and Rookie Option as 40px icon buttons on phones
// (labelled from sm), each opening a confirm sheet that shows the cap effect before anything is saved. An action the
// player can't take right now stays on the row, dimmed: a tap opens its sheet with the reason and no confirm, so a
// "no" always explains itself. The actions themselves (extendContractAction, franchiseTagAction,
// exerciseRookieOptionAction) are unchanged and refuse with the same reasons on the server.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Loader2, Star, Tag } from "lucide-react";
import { Alert, Button, GreyBox } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { exerciseRookieOptionAction, extendContractAction, franchiseTagAction } from "@/lib/team/actions";
import type { ContractRow } from "@/lib/team/data";
import { friendlyError } from "@/lib/team/format";
import { cn, fmtMoney } from "@/lib/utils";

type Mode = "extend" | "tag" | "option" | null;

const BTN =
  "relative inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-full bg-sunken px-2.5 text-footnote font-medium text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 sm:h-8 sm:min-w-0 sm:px-3 [@media(hover:hover)]:hover:bg-track";

/** Any action on this row worth showing (offered by the league's rules, whether or not it's open right now). */
export function hasContractActions(row: Pick<ContractRow, "extension" | "tag" | "option">): boolean {
  return !!(row.extension || row.tag || row.option);
}

export function ContractActions({ teamId, row, capSeason, season }: { teamId: string; row: ContractRow; capSeason: number; season: number }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [years, setYears] = useState(1);
  const [pending, start] = useTransition();
  const ext = row.extension;
  const tag = row.tag;
  const opt = row.option;
  if (!ext && !tag && !opt) return null;

  const close = () => {
    if (!pending) setMode(null);
  };
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) toast.error(res.error ?? "Something went wrong");
        else {
          toast.success(res.message ?? "Contract updated");
          setMode(null);
          router.refresh();
        }
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });

  const chosen = ext?.options.find((o) => o.years === years) ?? ext?.options[0];
  // contract years count the current league season; after the season ends (capSeason > season) it no longer counts
  const through = (contractYears: number) => season + contractYears - 1;
  const spaceLabel = capSeason === season ? "Cap room after" : `${capSeason} cap room after`;

  const button = (kind: Exclude<Mode, null>, ok: boolean, icon: React.ReactNode, label: string, srLabel: string, title: string) => (
    <button
      type="button"
      data-contract-action={kind}
      aria-haspopup="dialog"
      aria-disabled={ok ? undefined : "true"}
      className={cn(BTN, !ok && "text-muted [&>svg]:opacity-dim")}
      title={title}
      onClick={() => {
        if (kind === "extend" && ext) setYears(ext.options.find((o) => !o.blocked)?.years ?? 1);
        setMode(kind);
      }}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{srLabel}</span>
    </button>
  );

  return (
    <>
      <div className="flex justify-end gap-1.5">
        {ext && button("extend", ext.ok, <CalendarPlus size={15} aria-hidden />, "Extend", `Extend ${row.name}`, ext.ok ? "Add years to this contract" : (ext.reason ?? "Not available"))}
        {tag && button("tag", tag.ok, <Tag size={15} aria-hidden />, "Tag", `Franchise tag ${row.name}`, tag.ok ? `Tag for ${fmtMoney(tag.salary)}` : (tag.reason ?? "Not available"))}
        {opt && button("option", opt.ok, <Star size={15} aria-hidden />, "Option", `Rookie option for ${row.name}`, opt.ok ? `Option year at ${fmtMoney(opt.salary)}` : (opt.reason ?? "Not available"))}
      </div>

      <Modal
        open={mode === "extend" && !!ext}
        onClose={close}
        title="Extend Contract"
        subtitle={`${row.name} · ${fmtMoney(row.salary)} through ${row.contractEnd}`}
        size="sm"
        footer={
          ext?.ok ? (
            <>
              <Button variant="secondary" size="lg" onClick={close}>
                Cancel
              </Button>
              <Button size="lg" disabled={pending || !chosen || !!chosen.blocked} onClick={() => run(() => extendContractAction({ teamId, playerId: row.playerId, years }))}>
                {pending && <Loader2 size={14} className="animate-spin" />} Extend {years} Year{years === 1 ? "" : "s"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="lg" onClick={close}>
              OK
            </Button>
          )
        }
      >
        {ext && !ext.ok && <Refusal reason={ext.reason} />}
        {ext?.ok && (
          <p className="mb-3 text-callout text-muted [text-wrap:pretty]">
            The new salary {capSeason === season ? "counts against the cap right away" : `starts in ${capSeason}`} and applies to every added year.
          </p>
        )}
        {ext && ext.options.length > 0 && (
          <fieldset className="space-y-2" disabled={!ext.ok}>
            <legend className="mb-2 font-label text-label uppercase text-muted">Years to Add</legend>
            {ext.options.map((o) => {
              const blocked = !!o.blocked;
              const on = years === o.years && ext.ok;
              return (
                <label
                  key={o.years}
                  title={o.blocked ?? undefined}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-bcard px-3 py-2 shadow-bcard transition-colors",
                    on ? "bg-brand-600/[0.06] ring-2 ring-inset ring-brand-600 dark:bg-brand-400/10 dark:ring-brand-400" : "bg-raised",
                    (blocked || !ext.ok) && "cursor-not-allowed",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <input type="radio" name={`years-${row.playerId}`} value={o.years} checked={on} disabled={blocked || !ext.ok} onChange={() => setYears(o.years)} className="h-4 w-4 accent-brand-600" />
                    <span className="min-w-0">
                      <span className={cn("block text-headline", blocked ? "text-muted" : "text-ink")}>
                        +{o.years} Year{o.years === 1 ? "" : "s"} <span className="font-normal text-muted">· through {through(o.contractYears)}</span>
                      </span>
                      {o.blocked && <span className="block text-footnote text-loss">{o.blocked}</span>}
                      {!o.blocked && o.warning && <span className="block text-footnote text-warn">{o.warning}</span>}
                    </span>
                  </span>
                  <span className="numeral shrink-0 text-right">
                    <b className="text-headline text-ink">{fmtMoney(o.salary)}</b>
                    <span className="text-footnote text-muted">/yr</span>
                    <span className={cn("block text-footnote", o.spaceAfter < 0 ? "text-loss" : "text-muted")}>room after {fmtMoney(o.spaceAfter)}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
      </Modal>

      <Modal
        open={mode === "tag" && !!tag}
        onClose={close}
        title="Franchise Tag"
        subtitle={row.name}
        size="sm"
        footer={
          tag?.ok ? (
            <>
              <Button variant="secondary" size="lg" onClick={close}>
                Cancel
              </Button>
              <Button size="lg" disabled={pending} onClick={() => run(() => franchiseTagAction({ teamId, playerId: row.playerId }))}>
                {pending && <Loader2 size={14} className="animate-spin" />} Apply Tag
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="lg" onClick={close}>
              OK
            </Button>
          )
        }
      >
        {tag && (
          <CostPreview
            ok={tag.ok}
            reason={tag.reason}
            from={row.salary}
            to={tag.salary}
            spaceAfter={tag.spaceAfter}
            spaceLabel={spaceLabel}
            note={`Keeps ${row.name} through ${through(tag.contractYears)} at the tag salary. Tagged players can't be extended.`}
            warning={tag.warning}
          />
        )}
      </Modal>

      <Modal
        open={mode === "option" && !!opt}
        onClose={close}
        title="Rookie Option"
        subtitle={row.name}
        size="sm"
        footer={
          opt?.ok ? (
            <>
              <Button variant="secondary" size="lg" onClick={close}>
                Cancel
              </Button>
              <Button size="lg" disabled={pending} onClick={() => run(() => exerciseRookieOptionAction({ teamId, playerId: row.playerId }))}>
                {pending && <Loader2 size={14} className="animate-spin" />} Exercise Option
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="lg" onClick={close}>
              OK
            </Button>
          )
        }
      >
        {opt && (
          <CostPreview
            ok={opt.ok}
            reason={opt.reason}
            from={row.salary}
            to={opt.salary}
            spaceAfter={opt.spaceAfter}
            spaceLabel={spaceLabel}
            note={`Adds a final option year (${through(opt.contractYears)}) at the option salary. It can only be exercised once.`}
            warning={opt.warning}
          />
        )}
      </Modal>
    </>
  );
}

function Refusal({ reason }: { reason?: string }) {
  return (
    <Alert tone="error" className="mb-3">
      <span className="block font-bold">Not Available Right Now</span>
      {reason ?? "This contract can't be changed right now."}
    </Alert>
  );
}

/** Salary change + cap room after; `warning` = allowed but over the cap while the cap is only a warning (capEnforcement WARN). */
function CostPreview({ ok, reason, from, to, spaceAfter, spaceLabel, note, warning }: { ok: boolean; reason?: string; from: number; to: number; spaceAfter: number; spaceLabel: string; note: string; warning?: string | null }) {
  return (
    <div className="space-y-3">
      {!ok && <Refusal reason={reason} />}
      <p className="text-callout text-muted [text-wrap:pretty]">{note}</p>
      {ok && warning && (
        <Alert tone="warn">
          <span className="inline-flex items-start gap-1.5">{warning}</span>
        </Alert>
      )}
      <GreyBox>
        <dl className="text-callout">
          <div className="flex min-h-9 items-center justify-between gap-3">
            <dt className="text-muted">Salary</dt>
            <dd className="numeral text-ink">
              {fmtMoney(from)} <Icon name="arrowRight" size={10} className="mx-0.5 inline text-muted" /> <b className="font-bold">{fmtMoney(to)}</b>
            </dd>
          </div>
          <div className="flex min-h-9 items-center justify-between gap-3 border-t border-line">
            <dt className="text-muted">{spaceLabel}</dt>
            <dd className={cn("numeral font-bold", spaceAfter < 0 ? "text-loss" : "text-ink")}>{fmtMoney(spaceAfter)}</dd>
          </div>
        </dl>
      </GreyBox>
    </div>
  );
}
