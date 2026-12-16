"use client";
// A hub module that failed to load (settle() returned { ok: false }): its title, "Couldn't Load" and a Try Again
// button that re-runs the page's server render (router.refresh()), so one failure never breaks the rest of the hub.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function ModuleError({ title, className }: { title: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <section aria-label={title} className={cn("rounded-bcard p-4 ring-1 ring-inset ring-line", className)}>
      <div className="flex items-center gap-3" role="status">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted">
          <Icon name="warn" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-subhead font-bold text-ink">{title}</span>
          <span className="mt-0.5 block text-footnote text-muted">Couldn&apos;t Load · something went wrong on our side.</span>
        </span>
        <Button variant="secondary" size="sm" className="shrink-0" disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? "Loading…" : "Try Again"}
        </Button>
      </div>
    </section>
  );
}

/** The compact form, for a line inside another module (the hub's To Do chips, the lineup line): one sentence + Try Again. */
export function InlineModuleError({ text, className }: { text: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <p role="status" className={cn("flex min-h-11 items-center gap-2 text-footnote text-muted", className)}>
      <Icon name="warn" size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">{text}</span>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => router.refresh())}
        className="-my-1 inline-flex min-h-11 shrink-0 items-center px-1 text-callout font-semibold text-brand-600 hover:underline disabled:opacity-dim dark:text-brand-400"
      >
        {pending ? "Loading…" : "Try Again"}
      </button>
    </p>
  );
}
