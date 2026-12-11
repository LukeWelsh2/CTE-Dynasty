"use client";
// The free-agent list's filter pills on Moves › Waivers (the old Players page's acquire filters, kept): Available ·
// NFL Team · Health · Rookies · Sort. Each is a 32px pill that opens a picker sheet titled by the control; a pick applies
// at once (the page reloads its query string in place) and the sheet closes. The picker definitions are Research's
// (`PillDef`, @/components/research/pill-defs), built by the page with Moves hrefs.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { PillDef, PillOption } from "@/components/research/filter-pills";
import { Modal } from "@/components/ui/client";
import { ButtonCard, ButtonStack, NflLogo, SectionBar, buttonClass } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function FaFilterPills({ pills, className }: { pills: PillDef[]; className?: string }) {
  return (
    <div
      role="group"
      aria-label="Free agent filters"
      data-moves-fa-filters=""
      className={cn(
        "relative -mx-4 flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 py-1.5 [scrollbar-width:none] after:block after:shrink-0 after:basis-2 after:content-[''] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {pills.map((p) => (
        <FaPill key={p.key} def={p} />
      ))}
    </div>
  );
}

function FaPill({ def }: { def: PillDef }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const cur = def.options.find((o) => o.value === def.current) ?? def.options[0];
  const changed = cur !== def.options[0];
  function pick(o: PillOption) {
    setOpen(false);
    if (o.value === def.current) return;
    start(() => router.replace(o.href, { scroll: false }));
  }
  return (
    <>
      <button
        type="button"
        data-k={def.key}
        aria-haspopup="dialog"
        aria-label={`${def.title}: ${cur?.label ?? ""}`}
        aria-busy={pending || undefined}
        onClick={() => setOpen(true)}
        className={buttonClass(changed ? "tinted" : "secondary", "sm", "flex-none gap-1.5 whitespace-nowrap")}
      >
        {cur?.pillLabel ?? cur?.label ?? def.title}
        <Icon name="chevronDown" size={10} className="text-muted" />
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={def.title} subtitle="Moves · Free Agents">
          {def.kind === "teams" ? (
            <div role="group" aria-label={def.title} className="-mx-4 sm:-mx-5">
              <SectionBar title="NFL Teams" sticky={false} />
              {def.options.map((o, i) => {
                const on = o.value === def.current;
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(o)}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-3 px-4 text-left transition-colors duration-press active:bg-pressed active:duration-0 sm:px-5 [@media(hover:hover)]:hover:bg-sunken",
                      i > 0 && "border-t border-line",
                    )}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center">{i > 0 && <NflLogo abbr={o.value} size={24} />}</span>
                    <span className="min-w-0 flex-1 truncate text-callout text-ink">{o.label}</span>
                    {o.sub && <span className="shrink-0 text-footnote text-muted">{o.sub}</span>}
                    <span className="grid w-5 shrink-0 place-items-center">{on && <Icon name="check" size={18} className="text-brand-600 dark:text-brand-400" />}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <ButtonStack label={def.title}>
              {def.options.map((o) => (
                <ButtonCard key={o.value} title={o.label} subtitle={o.sub} checked={o.value === def.current} onClick={() => pick(o)} />
              ))}
            </ButtonStack>
          )}
        </Modal>
      )}
    </>
  );
}
