"use client";
// Research's filter pills (Team · Position · Players …): a row of 32px pill buttons that scrolls sideways (with the
// tab strip's 24px fade on the edge that has more pills: I-008), each opening a picker sheet titled by the control. A
// pick applies at once: the sheet closes, the page loads the new query string (no scroll jump: a stuck strip stays
// stuck, settleResearchScroll) and focus stays on the pill.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/client";
import { ButtonCard, ButtonStack, NflLogo, SectionBar, TeamName, buttonClass } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { settleResearchScroll } from "./research-tabs";

export interface PillOption {
  value: string;
  label: string;
  sub?: string;
  /** a league team as the sub-line, shown with its manager's first name ("Avery - Gridiron Gang"); `sub` stays the plain text */
  team?: { id: string; name: string };
  href: string;
  /** the pill's own text when this option is picked ("Sort: Projection"); the picker shows `label` */
  pillLabel?: string;
  /** a short count at the card's right in the picker ("9 listed"): what picking it would show */
  detail?: string;
}

export interface PillDef {
  /** data-k: "team", "pos", "who", "tf", "board", "list", "type" */
  key: string;
  /** the picker's title ("NFL Team", "Position", "Players") */
  title: string;
  /** the current value's value */
  current: string;
  /** the pill's short form for narrow screens ("Teams" for "All Teams"); only generic values have one */
  short?: string;
  options: PillOption[];
  /** "teams": the NFL team list (logo · full name · code); default: button cards */
  kind?: "cards" | "teams";
}

/**
 * `fit`: how many leading pills must fit whole before the short forms are taken (default all); later pills may peek
 * at the edge and scroll into view (News' Story Type). `children`: extra pills after the pickers (Stats' Filters pill);
 * give each a `data-k` so the fit rule counts it.
 */
export function FilterPills({ pills, subTab, fit, className, children }: { pills: PillDef[]; subTab: string; fit?: number; className?: string; children?: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [short, setShort] = useState(false);
  const [fade, setFade] = useState<"" | "l" | "r" | "lr">("");
  // the 24px fade on the edge that has more pills (the Research tab strip's rule)
  const updateFade = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = max - el.scrollLeft > 2;
    setFade(left && right ? "lr" : left ? "l" : right ? "r" : "");
  }, []);
  // fit rule: when the row would run past the screen edge, the generic values take their short forms together
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      setShort(false);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const btns = el.querySelectorAll<HTMLElement>("[data-k]");
        const last = btns[Math.min(btns.length, fit ?? btns.length) - 1];
        if (last) {
          const edge = last.offsetLeft + last.offsetWidth - el.scrollLeft;
          if (edge > el.clientWidth - 1 && pills.some((p) => p.short)) setShort(true);
        }
        // the short forms land on the next frame
        raf = requestAnimationFrame(updateFade);
      });
    };
    measure();
    el.addEventListener("scroll", updateFade, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", updateFade);
      window.removeEventListener("resize", measure);
    };
  }, [pills, fit, updateFade]);
  return (
    <div
      ref={row}
      role="group"
      aria-label="Filters"
      data-fade={fade || undefined}
      className={cn(
        "scroll-fade relative -mx-4 -mb-1.5 mt-2.5 flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 py-1.5 [scrollbar-width:none] after:block after:shrink-0 after:basis-2 after:content-[''] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {pills.map((p) => (
        <FilterPill key={p.key} def={p} subTab={subTab} short={short} />
      ))}
      {children}
    </div>
  );
}

function FilterPill({ def, subTab, short }: { def: PillDef; subTab: string; short: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const cur = def.options.find((o) => o.value === def.current) ?? def.options[0];
  const label = short && def.short && cur === def.options[0] ? def.short : (cur?.pillLabel ?? cur?.label ?? "");
  function pick(o: PillOption) {
    setOpen(false);
    if (o.value === def.current) return;
    router.push(o.href, { scroll: false });
    settleResearchScroll();
  }
  return (
    <>
      <button
        type="button"
        data-k={def.key}
        data-row={`rs-pill-${def.key}`}
        aria-haspopup="dialog"
        aria-label={`${def.title}: ${cur?.label ?? ""}`}
        onClick={() => setOpen(true)}
        className={buttonClass("secondary", "sm", "flex-none gap-1.5 whitespace-nowrap")}
      >
        {label}
        <Icon name="chevronDown" size={10} className="text-muted" />
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={def.title} subtitle={`Research · ${subTab}`}>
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
                    <span className="grid w-5 shrink-0 place-items-center">{on && <Icon name="check" size={18} className="text-accent" />}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <ButtonStack label={def.title}>
              {def.options.map((o) => (
                <ButtonCard
                  key={o.value}
                  title={o.label}
                  subtitle={o.team ? <TeamName team={o.team} /> : o.sub}
                  detail={o.detail}
                  checked={o.value === def.current}
                  onClick={() => pick(o)}
                />
              ))}
            </ButtonStack>
          )}
        </Modal>
      )}
    </>
  );
}
