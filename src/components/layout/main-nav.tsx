"use client";
// Desktop section navigation (md+): the chrome band under the top bar, section names in the voice (caps: 14px from md,
// 15px from lg, so the commissioner's nine sections keep one row at 768), a 3px accent underline under the current
// section and a raised menu card per section (every child with its description, named by nav-config's title map) on
// hover / keyboard focus. Phones use the top bar's ⋯ sheet + the bottom tab bar instead. Tablets keep this bar (never
// the phone bar at md–lg).
// A menu that would run past the window's right edge (the sections at the right end, below ~1200px) slides left to
// stay 8px inside it; Escape closes a menu and returns focus to its section link.
// The current section reads the query too (activeSectionKey): Moves › Waivers (/moves, /moves?seg=waivers) lights
// Transactions, like /waivers (Free Agents lives there); Moves › Trades (/moves?seg=trades) lights Trades.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { activeChildHref, activeSectionKey, visibleNav } from "./nav-config";

type MainNavProps = { isCommish: boolean; hiddenHrefs?: string[] };

/** useSearchParams needs a Suspense boundary on a statically rendered route: until it resolves, the bar reads the path only. */
export function MainNav(props: MainNavProps) {
  return (
    <Suspense fallback={<MainNavBar {...props} search="" />}>
      <MainNavWithSearch {...props} />
    </Suspense>
  );
}

function MainNavWithSearch(props: MainNavProps) {
  const search = useSearchParams()?.toString() ?? "";
  return <MainNavBar {...props} search={search} />;
}

function MainNavBar({ isCommish, hiddenHrefs = [], search }: MainNavProps & { search: string }) {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // a focus that Escape put back on the section link must not reopen its menu
  const quietFocus = useRef(false);
  useEffect(() => setOpen(null), [path, search]);
  // keep the open menu inside the window: shift it left by however far its right edge runs past innerWidth − 8
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    menu.style.left = "";
    // layout geometry, not getBoundingClientRect(): the open animation scales the card, which would read it narrower
    const host = menu.offsetParent?.getBoundingClientRect();
    if (!host) return;
    const left = host.left + menu.offsetLeft;
    const over = left + menu.offsetWidth - (document.documentElement.clientWidth - 8);
    if (over > 0) menu.style.left = `${-Math.min(over, Math.max(0, left - 8))}px`;
  }, [open]);
  const items = visibleNav(isCommish, hiddenHrefs);
  const current = activeSectionKey(path, search, items);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, key: string, hasMenu: boolean) => {
    if (e.key === "Escape" && open === key) {
      e.preventDefault();
      setOpen(null);
      const link = e.currentTarget.querySelector<HTMLElement>(":scope > a");
      if (link && document.activeElement !== link) {
        quietFocus.current = true;
        link.focus();
        quietFocus.current = false;
      }
    } else if (e.key === "ArrowDown" && hasMenu && (e.target as HTMLElement).parentElement === e.currentTarget) {
      // from the section link: open its menu and move to the first row
      e.preventDefault();
      setOpen(key);
      requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
    }
  };
  return (
    <nav aria-label="Sections" className="hidden bg-chrome shadow-bar-top md:block">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-stretch gap-0.5 px-2 lg:px-3">
        {items.map((item) => {
          const active = item.key === current;
          const here = active && item.children ? activeChildHref(item.children, path, search) : null;
          return (
            <div
              key={item.key}
              data-nav={item.key}
              className="relative"
              onMouseEnter={() => {
                if (timer.current) clearTimeout(timer.current);
                setOpen(item.key);
              }}
              onMouseLeave={() => {
                timer.current = setTimeout(() => setOpen((o) => (o === item.key ? null : o)), 120);
              }}
              onFocus={() => {
                if (!quietFocus.current) setOpen(item.key);
              }}
              onKeyDown={(e) => onKeyDown(e, item.key, !!item.children)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen((o) => (o === item.key ? null : o));
              }}
            >
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-haspopup={item.children ? "menu" : undefined}
                aria-expanded={item.children ? open === item.key : undefined}
                className={cn(
                  "relative flex h-11 items-center gap-1 whitespace-nowrap rounded-t-md px-2 font-voice uppercase text-nav-sm transition-colors duration-quick lg:px-3 lg:text-nav",
                  active ? "text-ink" : "text-muted hover:text-ink",
                  active && "after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-[3px] after:bg-accent lg:after:inset-x-3",
                )}
              >
                {item.label}
                {item.children && <ChevronDown size={13} strokeWidth={2} className={cn("hidden text-muted transition-transform duration-quick lg:block", open === item.key && "rotate-180")} aria-hidden />}
              </Link>
              {item.children && open === item.key && (
                <div ref={menuRef} className="raised animate-menu absolute left-0 top-full z-50 mt-1 w-72 p-1.5" role="menu" aria-label={item.label}>
                  {item.children.map((c) => (
                    <Link
                      key={c.key}
                      href={c.href}
                      role="menuitem"
                      data-nav={c.key}
                      aria-current={c.href === here ? "page" : undefined}
                      className={cn(
                        "block rounded-md px-3 py-2 transition-colors duration-press hover:bg-sunken active:bg-pressed-fill",
                        c.href === here && "bg-sunken",
                      )}
                    >
                      <div className={cn("text-headline", c.href === here ? "text-accent" : "text-ink")}>{c.label}</div>
                      {c.description && <div className="text-footnote text-muted">{c.description}</div>}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
