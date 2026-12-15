"use client";
// Client-side UI widgets, design system v5 (docs/DESIGN.md, Press Box): the sheet / dialog (Modal), dropdown menus, the
// theme control, submit / action buttons, the segmented control (a switch: the 32px capsule with a white sliding thumb;
// or tabs: the 40px underline strip with a sliding 3px underline), the toggle, the search field and the live (tweening)
// number. Server-safe pieces live in ./core.
import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useFormStatus } from "react-dom";
import { Loader2, Moon, Smartphone, Sun } from "lucide-react";
import { toast } from "sonner";
import { buttonClass, menuItemClass, SheetGrabber } from "./core";
import { Back, ChevronDown, Close, Icon, Magnifier } from "./icons";
import { ScrollRow } from "./scroll-row";
import { openSheet, type SheetHandle } from "./sheet-history";
import { cnV4 } from "@/lib/ui/tw-merge";
import { parseThemePref, resolveTheme, THEME_COLOR, THEME_OPTIONS, THEME_STORAGE_KEY, type ThemePref } from "@/lib/ui/theme";

export { TrendChart, type TrendSeries } from "./trend-chart";
export { InfoButton } from "./info-button";

// The v4-aware tailwind-merge (@/lib/ui/tw-merge), the same one behind ./core and the app-wide `cn`.
const cn = cnV4;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
/** Phones get the bottom sheet (grabber, swipe to close); from sm up the same component is a centred dialog. */
const PHONE_MQ = "(max-width: 639px)";
const FOCUSABLE = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

// ───────── Sheets ─────────

/**
 * Registers an open sheet with the kit's sheet registry (./sheet-history): browser / Android Back closes the top sheet,
 * the page under it stops scrolling, and the returned handle says whether this sheet is the top one (Escape and the
 * focus trap only act on the top sheet). `Modal` uses it; a custom overlay can too.
 */
export function useSheetHistory(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  const openRef = useRef(open);
  useIsoLayoutEffect(() => {
    closeRef.current = onClose;
    openRef.current = open;
  });
  const handle = useRef<SheetHandle | null>(null);
  useEffect(() => {
    if (!open) return;
    const h = openSheet(
      () => closeRef.current(),
      () => openRef.current,
    );
    handle.current = h;
    return () => {
      if (handle.current === h) handle.current = null;
      h.release();
    };
  }, [open]);
  return handle;
}

/** The trigger of the Dropdown whose menu holds `el` (a menu row that opened a sheet), if any. */
function dropdownTriggerOf(el: Element | null): HTMLElement | null {
  const box = el?.closest?.("[data-dropdown]");
  if (!box || !el?.closest(".dropdown-menu")) return null;
  const slot = box.querySelector<HTMLElement>(":scope > [data-dropdown-trigger]");
  return slot?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
}

function trapTab(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
  const active = document.activeElement;
  if (!items.length) {
    e.preventDefault();
    root.focus({ preventScroll: true });
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Dialog. Phones: the bottom sheet — radius 37 top corners, a grabber, the title at the left (a voice head, `.t-head`:
 * Title Case source set in caps 20/24) with an optional grey subtitle, a 32px grey close circle, a 20% scrim; the body
 * scrolls and the actions (`footer`) sit under it: one action fills the width, two share it, three or more stack; a
 * primary is 48 high, the others 44. From sm up: a centred dialog. `backLabel` / `onBack` put "‹ Label" above the title
 * (a sheet opened from another sheet).
 *
 * Closing: ×, a tap on the scrim, Escape, a swipe down (the header, or the body from its top) and browser / Android
 * Back (the sheet is one history entry; see ./sheet-history). Focus moves into the sheet, Tab stays inside it, and
 * focus returns to the control that opened it.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = "md",
  backLabel,
  onBack,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  /** a grey line under the title ("Starting at QB", "+25.7 projected points") */
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** stacked sheets: the sheet underneath, shown as "‹ Label" above the title (needs `onBack`) */
  backLabel?: string;
  onBack?: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useIsoLayoutEffect(() => {
    closeRef.current = onClose;
  });
  const sheet = useSheetHistory(open, onClose);
  const [edges, setEdges] = useState({ top: false, more: false });

  // the control that opened the sheet, read while rendering the opening render (before an autoFocus inside it moves focus);
  // when that is a Dropdown menu row (the menu closes and unmounts it), also the menu's trigger, to return focus to
  const openerRef = useRef<Element | null | undefined>(undefined);
  const openerFallbackRef = useRef<HTMLElement | null>(null);
  if (open && openerRef.current === undefined && typeof document !== "undefined") {
    openerRef.current = document.activeElement;
    openerFallbackRef.current = dropdownTriggerOf(document.activeElement);
  }

  // focus into the sheet; back to the opener (or its Dropdown's trigger) on close
  useEffect(() => {
    if (!open || !mounted) return;
    const opener = openerRef.current;
    const fallback = openerFallbackRef.current;
    const el = dialogRef.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      openerRef.current = undefined;
      openerFallbackRef.current = null;
      const a = document.activeElement;
      const lost = !a || a === document.body || !a.isConnected || !!el?.contains(a);
      if (!lost) return;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
      else if (fallback?.isConnected) fallback.focus({ preventScroll: true });
    };
  }, [open, mounted]);

  // Escape closes, Tab stays inside — the top sheet only
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (sheet.current && !sheet.current.isTop()) return;
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "Tab") trapTab(e, dialogRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, sheet]);

  // hairlines: under the header once the body scrolls, over the actions while there is more below
  useEffect(() => {
    if (!open || !mounted) return;
    const body = bodyRef.current;
    if (!body) return;
    const update = () => {
      const top = body.scrollTop > 2;
      const more = body.scrollHeight - body.clientHeight - body.scrollTop > 2;
      setEdges((p) => (p.top === top && p.more === more ? p : { top, more }));
    };
    update();
    body.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(body);
    if (contentRef.current) ro?.observe(contentRef.current);
    return () => {
      body.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, [open, mounted]);

  // swipe down to close (phones): from the header, or from the body while it is at its top and the first move is down
  useEffect(() => {
    if (!open || !mounted) return;
    const el = dialogRef.current;
    const body = bodyRef.current;
    if (!el || !body || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE_MQ);
    let mode: "idle" | "maybe" | "drag" = "idle";
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let vel = 0;
    let closing = false;
    const scrolledAbove = (t: Element) => {
      for (let n: Element | null = t; n && n !== body; n = n.parentElement) if (n.scrollTop > 0) return true;
      return body.scrollTop > 0;
    };
    const settle = (ms: number) => {
      el.style.transition = `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
      el.style.transform = "";
    };
    const onStart = (e: TouchEvent) => {
      mode = "idle";
      if (!mq.matches || closing || e.touches.length !== 1) return;
      const t = e.target as Element;
      if (footRef.current?.contains(t) || t.closest('input[type="range"], textarea, select, [data-no-sheet-drag]')) return;
      if (body.contains(t) && scrolledAbove(t)) return;
      mode = "maybe";
      startX = e.touches[0].clientX;
      startY = lastY = e.touches[0].clientY;
      lastT = e.timeStamp;
      vel = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "idle") return;
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      const dy = y - startY;
      if (mode === "maybe") {
        if (Math.abs(x - startX) > 6 && Math.abs(x - startX) > Math.abs(dy)) return void (mode = "idle"); // a sideways scroller
        if (dy < -4) return void (mode = "idle"); // scrolling the body up
        // a downward pull at the top is ours from its first move (else the browser starts an overscroll)
        if (dy > 0 && e.cancelable) e.preventDefault();
        if (dy <= 4) return;
        mode = "drag";
        el.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) vel = (y - lastY) / dt;
      lastY = y;
      lastT = e.timeStamp;
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (mode !== "drag") return void (mode = "idle");
      mode = "idle";
      // a drag never also taps the row under the finger
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      el.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 400);
      const dy = lastY - startY;
      if (e.type === "touchend" && (dy > 90 || (vel > 0.5 && dy > 12))) {
        closing = true;
        el.style.transition = "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)";
        el.style.transform = "translateY(100%)";
        setTimeout(() => {
          closeRef.current();
          // a sheet whose owner kept it open springs back
          setTimeout(() => {
            if (el.isConnected) {
              closing = false;
              settle(180);
            }
          }, 300);
        }, 180);
      } else settle(180);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [open, mounted]);

  if (!open || !mounted) return null;
  const widths = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" };
  const back = onBack ? (backLabel ?? "Back") : null;
  const hasTitle = title !== undefined && title !== null && title !== false && title !== "";
  return createPortal(
    <div className="scrim animate-backdrop fixed inset-0 z-sheet flex items-end justify-center sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && closeRef.current()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={hasTitle ? titleId : undefined}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        className={cn(
          "animate-sheet max-h-sheet relative flex w-full flex-col overflow-hidden rounded-t-sheet bg-raised text-ink shadow-[var(--shadow-sheet)] outline-none sm:rounded-card sm:shadow-raised",
          widths[size],
        )}
      >
        <SheetGrabber />
        {/* header: title + subtitle at the left, the close circle on the title line (its 44 target ends 10 from the edge) */}
        <div
          className={cn(
            "relative z-[1] grid shrink-0 grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-2 pb-3 pl-4 pr-2.5 [touch-action:none] sm:pl-5 sm:pr-3 sm:[touch-action:auto]",
            back ? "gap-y-1 pt-[11px] [grid-template-areas:'back_close'_'title_title'] sm:pt-2" : "pt-[19px] [grid-template-areas:'title_close'] sm:pt-4",
            edges.top && "shadow-bar-top",
          )}
        >
          {back && (
            <button
              type="button"
              onClick={onBack}
              aria-label={`Back to ${back}`}
              className="-ml-2 inline-flex h-11 max-w-full items-center gap-1 justify-self-start rounded-full px-2 text-button text-accent transition-opacity duration-press [grid-area:back] active:opacity-50 active:duration-0"
            >
              <Back size={19} />
              <span className="min-w-0 truncate">{back}</span>
            </button>
          )}
          <div className="min-w-0 [grid-area:title]">
            {hasTitle && (
              <h2 id={titleId} className="t-head text-ink [overflow-wrap:anywhere]">
                {title}
              </h2>
            )}
            {subtitle && (
              <p id={subtitleId} className="text-callout text-muted [overflow-wrap:anywhere]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => closeRef.current()}
            aria-label="Close"
            className={cn("group flex h-11 w-11 items-center justify-center justify-self-end rounded-full [grid-area:close]", back ? "self-center" : "-mt-2.5 self-start")}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-track text-ink transition-colors duration-press group-active:bg-pressed-track group-active:duration-0 [@media(hover:hover)]:group-hover:bg-pressed-track">
              <Close size={12} />
            </span>
          </button>
        </div>
        <div
          ref={bodyRef}
          className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 sm:px-5", footer ? "pb-2" : "pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:pb-5")}
        >
          <div ref={contentRef}>{children}</div>
        </div>
        {footer && (
          <div
            ref={footRef}
            className={cn(
              // phones (.sheet-acts): one action fills the width, two share it (44 each), three or more stack; a lone
              // or stacked primary is 48, every other action 44; labels 16/22 whatever size the caller passed
              "relative z-[1] grid shrink-0 auto-cols-fr grid-flow-col gap-3 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] pt-3",
              "[&:has(>:nth-child(3))]:grid-flow-row",
              "max-sm:[&>*]:!h-auto max-sm:[&>*]:min-h-11 max-sm:[&>*]:!text-base max-sm:[&>*]:!leading-[22px]",
              "max-sm:[&>.bg-brand-600:only-child]:min-h-12 max-sm:[&:has(>:nth-child(3))>.bg-brand-600]:min-h-12",
              "sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 sm:px-5 sm:pb-4",
              edges.more && "shadow-bar-bottom",
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ───────── Buttons ─────────

/** Submit button that shows a spinner while its parent <form action={...}> is pending (styles: core `buttonClass`). */
export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
  pendingText,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Parameters<typeof buttonClass>[0]; size?: Parameters<typeof buttonClass>[1]; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" {...rest} disabled={pending || rest.disabled} aria-busy={pending || undefined} className={buttonClass(variant, size, className)}>
      {pending && <Loader2 size={14} className="animate-spin" />}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

/**
 * Button that runs a server action with optional confirm + toast (styles: core `buttonClass`).
 * action should return { ok: boolean, message?: string, error?: string } or void.
 */
export function ActionButton({
  action,
  children,
  confirm,
  variant = "secondary",
  size = "sm",
  className,
  successMessage,
  onDone,
  disabled,
  title,
}: {
  action: () => Promise<{ ok?: boolean; error?: string; message?: string } | void>;
  children: React.ReactNode;
  confirm?: string;
  variant?: Parameters<typeof buttonClass>[0];
  size?: Parameters<typeof buttonClass>[1];
  className?: string;
  successMessage?: string;
  onDone?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      title={title}
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className={buttonClass(variant, size, className)}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          try {
            const res = await action();
            if (res && res.ok === false) toast.error(res.error ?? "Something went wrong");
            else {
              if (successMessage || (res && res.message)) toast.success((res && res.message) || successMessage!);
              onDone?.();
            }
          } catch (e) {
            toast.error((e as Error).message);
          }
        });
      }}
    >
      {pending && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

// ───────── Theme ─────────

const THEME_EVENT = "cte-theme-change";
const DARK_MQ = "(prefers-color-scheme: dark)";

function readThemePref(): ThemePref {
  try {
    return parseThemePref(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "light";
  }
}
function osPrefersDark(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(DARK_MQ).matches;
}
/** Apply a preference now: the `.dark` class and the browser-UI colour (the same work as the inline theme script). */
function applyTheme(pref: ThemePref) {
  const theme = resolveTheme(pref, osPrefersDark());
  document.documentElement.classList.toggle("dark", theme === "dark");
  let meta = document.getElementById("cte-theme-color") as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement("meta");
    meta.id = "cte-theme-color";
    meta.name = "theme-color";
    document.head.insertBefore(meta, document.head.firstChild);
  }
  meta.content = THEME_COLOR[theme];
}

function useThemePref(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPrefState] = useState<ThemePref>("light");
  useEffect(() => {
    setPrefState(readThemePref());
    const onChange = (e: Event) => setPrefState(((e as CustomEvent<ThemePref>).detail as ThemePref | undefined) ?? readThemePref());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      const p = parseThemePref(e.newValue);
      setPrefState(p);
      applyTheme(p);
    };
    window.addEventListener(THEME_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  // Match Phone follows the phone's / OS setting live (the inline script does too, when storage is available)
  useEffect(() => {
    if (pref !== "system" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(DARK_MQ);
    const on = () => applyTheme("system");
    if (mq.addEventListener) mq.addEventListener("change", on);
    else mq.addListener?.(on);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", on);
      else mq.removeListener?.(on);
    };
  }, [pref]);
  const set = useCallback((p: ThemePref) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, p);
    } catch {}
    applyTheme(p);
    setPrefState(p);
    window.dispatchEvent(new CustomEvent<ThemePref>(THEME_EVENT, { detail: p }));
  }, []);
  return [pref, set];
}

const THEME_GLYPH: Record<ThemePref, typeof Sun> = { light: Sun, dark: Moon, system: Smartphone };

/**
 * The theme control: Light · Dark · Match Phone (saved in localStorage `cte-theme`, applied at once; Match Phone
 * follows the phone's setting live). `variant="icon"` (default): a round button opening a small menu (the desktop top
 * bar). `variant="segmented"`: a three-option switch (the capsule; the ⋯ sheet).
 */
export function ThemeToggle({ className, variant = "icon" }: { className?: string; variant?: "icon" | "segmented" }) {
  const [pref, setPref] = useThemePref();
  if (variant === "segmented") {
    return (
      <SegmentedControl<ThemePref>
        variant="switch"
        ariaLabel="Theme"
        full
        value={pref}
        onChange={setPref}
        options={THEME_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        className={className}
      />
    );
  }
  const Glyph = THEME_GLYPH[pref];
  const current = THEME_OPTIONS.find((o) => o.value === pref)?.label ?? "Light";
  return (
    <Dropdown
      align="right"
      className="min-w-[184px]"
      menuLabel="Theme"
      trigger={
        <button
          type="button"
          aria-label={`Theme: ${current}`}
          title={`Theme: ${current}`}
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
            className,
          )}
        >
          <Glyph size={18} />
        </button>
      }
    >
      {THEME_OPTIONS.map((o) => {
        const G = THEME_GLYPH[o.value];
        const on = o.value === pref;
        return (
          <button key={o.value} type="button" role="menuitemradio" aria-checked={on} className={menuItemClass} onClick={() => setPref(o.value)}>
            <G size={17} />
            <span className="min-w-0 flex-1">{o.label}</span>
            {on && (
              <span className="flex text-accent">
                <Icon name="check" size={17} />
              </span>
            )}
          </button>
        );
      })}
    </Dropdown>
  );
}

// ───────── Menus ─────────

/** A CSS length (e.g. `var(--tabbar-h)`) in px, resolved by the browser. */
function cssPx(expr: string): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:${expr}`;
  document.body.appendChild(probe);
  const h = probe.offsetHeight;
  probe.remove();
  return h;
}

/**
 * Menu anchored to its trigger. Rows: `className={menuItemClass}` (from ./core). A raised card (radius 14, the pop
 * shadow) that stays inside the viewport and opens upward when there's more room above (rows near the bottom, above
 * the phone tab bar).
 */
export function Dropdown({
  trigger,
  children,
  align = "left",
  className,
  menuLabel,
}: {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
  /** when set, the panel is an ARIA `menu` with this label (its rows then use menuitem roles) */
  menuLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const box = ref.current;
    if (!open || !menu || !box) return;
    menu.style.transform = "";
    menu.style.maxHeight = "";
    menu.classList.remove("bottom-full", "mb-1.5");
    menu.classList.add("mt-1.5");
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const r = menu.getBoundingClientRect();
    let dx = 0;
    if (r.right > vw - 8) dx = vw - 8 - r.right;
    if (r.left + dx < 8) dx = 8 - r.left;
    if (dx) menu.style.transform = `translateX(${Math.round(dx)}px)`;
    const t = box.getBoundingClientRect();
    const bottomBar = cssPx("var(--tabbar-h, 0px)") + 8; // the floating phone tab bar (0 from md)
    const below = vh - t.bottom - bottomBar;
    const above = t.top - 8;
    if (r.height > below && above > below) {
      menu.classList.remove("mt-1.5");
      menu.classList.add("bottom-full", "mb-1.5");
      if (r.height > above) menu.style.maxHeight = `${Math.floor(above)}px`;
    } else if (r.height > below) {
      menu.style.maxHeight = `${Math.max(160, Math.floor(below))}px`;
    }
  }, [open]);
  // a plain element trigger (a button) says it opens a menu and whether it is open
  const trig =
    isValidElement(trigger) && typeof trigger.type === "string"
      ? cloneElement(trigger as React.ReactElement<Record<string, unknown>>, { "aria-haspopup": "menu", "aria-expanded": open })
      : trigger;
  return (
    <div ref={ref} data-dropdown="" className="relative">
      <div data-dropdown-trigger="" onClick={() => setOpen((o) => !o)}>
        {trig}
      </div>
      {open && (
        <div
          ref={menuRef}
          role={menuLabel ? "menu" : undefined}
          aria-label={menuLabel}
          className={cn(
            "dropdown-menu raised animate-menu absolute z-50 mt-1.5 min-w-[200px] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain py-1.5 text-ink",
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left",
            className,
          )}
          // close after the click's default action: a submit button inside a <form> (Sign Out, Switch League) must still
          // be connected when the browser submits it, and closing in the handler unmounts the form first
          onClick={() => window.setTimeout(() => setOpen(false), 0)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

// ───────── Segmented control and tabs ─────────

type SegFill = "fit" | "full" | "phone";

/**
 * Arrow-key navigation for a radiogroup / tablist (WAI-ARIA): Left / Right (Up / Down too) move to the previous / next
 * enabled option, Home / End to the first / last, and the option moved to is selected (a radio) or activated (a tab).
 * Paired with a roving tabIndex (only the selected option is in the Tab order).
 */
function onRovingKey(e: React.KeyboardEvent<HTMLElement>, role: "radio" | "tab") {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(`[role="${role}"]`)).filter((el) => !(el as HTMLButtonElement).disabled);
  if (!items.length) return;
  const cur = items.indexOf(document.activeElement as HTMLElement);
  const fwd = e.key === "ArrowRight" || e.key === "ArrowDown";
  const i =
    e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : cur < 0 ? (fwd ? 0 : items.length - 1) : (cur + (fwd ? 1 : -1) + items.length) % items.length;
  const next = items[i];
  if (!next) return;
  e.preventDefault();
  next.focus();
  next.click(); // select (radio) / activate (tab); the selected one again is a no-op
}

/** A tab's / tab panel's element id: `idBase` plus the option value (characters an id should not carry become "_"). */
function segId(idBase: string, part: "tab" | "panel", value: string): string {
  return `${idBase}-${part}-${value.replace(/[^\w-]/g, "_")}`;
}

/**
 * The track of a switch or a tab strip (globals.css `.segmented`). `kind="radio"` — the switch: the 32px capsule
 * (`.segmented-switch`, the grey track), the selected option a white thumb that slides (180ms), caps 13/16 items.
 * `kind="tab"` — the tabs: the 40px strip on a hairline, caps 14/16 items, the selected one ink over a 3px accent
 * underline that slides the same way. Every option keeps a 44px hit area (the scroller pads 6px above and below so
 * nothing clips it). `full`: equal options that fill the width, a long label ending in "…"; `fit` / `phone`: options
 * sized to their labels (the row scrolls sideways only if they ever outgrow it). Keyboard: one Tab stop (the selected
 * option), arrow keys move and select.
 */
function SegmentedTrack<T extends string>({
  options,
  value,
  onChange,
  fill,
  className,
  ariaLabel,
  kind,
  idBase,
}: {
  options: { value: T; label: React.ReactNode; title?: string; disabled?: boolean; fit?: boolean }[];
  value: T | undefined;
  onChange: (v: T) => void;
  fill: SegFill;
  className?: string;
  ariaLabel?: string;
  kind: "radio" | "tab";
  /** tabs: the base of the tab ids (`<idBase>-tab-<value>`); the selected tab then controls `<idBase>-panel-<value>` */
  idBase?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number; animate: boolean } | null>(null);
  const measure = useCallback(() => {
    const sel = trackRef.current?.querySelector<HTMLElement>('[data-seg-selected="true"]');
    if (!sel) return setThumb(null);
    const x = sel.offsetLeft;
    const w = sel.offsetWidth;
    setThumb((p) => (p && p.x === x && p.w === w ? p : { x, w, animate: p !== null }));
  }, []);
  useIsoLayoutEffect(measure, [measure, value, options.length]);
  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  const tab = kind === "tab";
  const equal = fill === "full";
  // roving tabIndex: the selected option, else the first enabled one, is the control's single Tab stop
  const stop = options.some((o) => o.value === value && !o.disabled) ? value : options.find((o) => !o.disabled)?.value;
  return (
    <div className={cn("flex min-w-0", fill === "full" ? "w-full" : fill === "phone" ? "w-full sm:w-fit sm:max-w-full" : "w-fit max-w-full", className)}>
      <ScrollRow
        role={tab ? "tablist" : "radiogroup"}
        aria-label={ariaLabel}
        snap={false}
        className="-my-1.5 min-w-0 flex-1 py-1.5"
        onKeyDown={(e) => onRovingKey(e, kind)}
      >
        <div
          ref={trackRef}
          className={cn("segmented relative", !tab && "segmented-switch", equal && "flex w-full", fill === "phone" && "flex w-max min-w-full sm:inline-flex sm:min-w-0")}
        >
          {thumb && (
            <span
              aria-hidden
              className={cn(
                // tabs: the 3px underline under the selected tab; a switch: the white capsule thumb
                tab
                  ? "pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-t-[3px] bg-accent"
                  : "pointer-events-none absolute bottom-[2px] left-0 top-[2px] rounded-full bg-[rgb(var(--c-thumb))]",
                thumb.animate && "transition-[transform,width] duration-quick ease-out-expo",
              )}
              style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }}
            />
          )}
          {options.map((o) => {
            const sel = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                role={kind}
                id={tab && idBase ? segId(idBase, "tab", o.value) : undefined}
                // only the shown panel exists, so only the selected tab points at it
                aria-controls={tab && idBase && sel ? segId(idBase, "panel", o.value) : undefined}
                aria-checked={kind === "radio" ? sel : undefined}
                aria-selected={tab ? sel : undefined}
                tabIndex={o.value === stop ? 0 : -1}
                data-seg-selected={sel ? "true" : undefined}
                data-active={sel ? "true" : undefined}
                title={o.title}
                disabled={o.disabled}
                onClick={() => onChange(o.value)}
                className={cn(
                  "segmented-item relative z-[1] after:absolute after:inset-x-0 after:content-[''] disabled:opacity-dim",
                  // a 28px switch option grows 8px each way to 44; a 40px tab 2px each way
                  tab ? "after:-inset-y-0.5" : "after:-inset-y-2",
                  // the sliding thumb draws the selection once measured (before that the option's own fill / underline does)
                  thumb && "data-[active=true]:!bg-transparent",
                  // equal thirds (quarters…): a long label is cut with "…" instead of widening its option; a `fit`
                  // option keeps its label's width and the others share the rest
                  equal && (o.fit ? "flex-none px-3" : "min-w-0 flex-1 basis-0 px-2.5"),
                  fill === "phone" && "flex-1 sm:flex-none",
                )}
              >
                {equal ? <span className="block min-w-0 truncate">{o.label}</span> : o.label}
              </button>
            );
          })}
        </div>
      </ScrollRow>
    </div>
  );
}

/**
 * A switch or tabs held in client state (for URL-driven options use `SegmentedLinks` / `TabLinks` from ./core).
 *
 * `variant="switch"` (default): the 32px capsule — a value or a filter inside a view ("Week · Season", "Light · Dark",
 * a sort); role radiogroup. `variant="tabs"`: the 40px underline strip — the views of one page or sheet; role tablist.
 * Pass `idBase` (e.g. from `useId()`) and spread `tabPanelProps(idBase, value)` on the panel it shows, so the panel is
 * a labelled tabpanel. One strip per screen: a second control under it is a switch. Arrow keys move and select; the
 * control is one Tab stop. A team name in a label stays untracked inside the caps (TeamName marks itself).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  full,
  className,
  ariaLabel,
  variant = "switch",
  idBase,
}: {
  /** `fit`: with `full`, this option keeps its label's width (a short middle "Matchup" between two long names) */
  options: { value: T; label: React.ReactNode; title?: string; disabled?: boolean; fit?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  full?: boolean;
  className?: string;
  ariaLabel?: string;
  /** `switch` (default): the capsule; `tabs`: the underline strip (role tablist) */
  variant?: "switch" | "tabs";
  /** tabs: the base of the tab and panel ids — pass the same value to `tabPanelProps` */
  idBase?: string;
}) {
  return (
    <SegmentedTrack
      kind={variant === "tabs" ? "tab" : "radio"}
      options={options}
      value={value}
      onChange={onChange}
      fill={full ? "full" : "fit"}
      className={className}
      ariaLabel={ariaLabel}
      idBase={idBase}
    />
  );
}

/**
 * The props of the panel a `variant="tabs"` SegmentedControl shows: `<div {...tabPanelProps(idBase, value)}>` (role
 * tabpanel, its id, labelled by the selected tab). For client components (this module is a client module).
 */
export function tabPanelProps(idBase: string, value: string): { role: "tabpanel"; id: string; "aria-labelledby": string } {
  return { role: "tabpanel", id: segId(idBase, "panel", value), "aria-labelledby": segId(idBase, "tab", value) };
}

// ───────── Fields ─────────

/** iOS switch for forms (renders a visually hidden checkbox with `name`, so it posts like one). On = the accent blue. */
export function Toggle({ name, defaultChecked, label, onChange, checked: controlled }: { name?: string; defaultChecked?: boolean; label?: React.ReactNode; onChange?: (v: boolean) => void; checked?: boolean }) {
  const [inner, setInner] = useState(!!defaultChecked);
  const checked = controlled ?? inner;
  return (
    <label className="inline-flex min-h-8 cursor-pointer select-none items-center gap-2.5 text-callout text-ink">
      <input
        type="checkbox"
        name={name}
        className="peer sr-only"
        checked={checked}
        onChange={(e) => {
          setInner(e.target.checked);
          onChange?.(e.target.checked);
        }}
      />
      {/* 28×48 on phones (finger-sized), 22×38 from sm up; the knob slides */}
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full bg-meter transition-colors duration-quick ease-out after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow-[0_2px_4px_rgb(0_0_0/0.18),0_0_0_0.5px_rgb(0_0_0/0.04)] after:transition-transform after:duration-quick after:ease-out-expo peer-checked:bg-brand-600 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface peer-disabled:opacity-dim sm:h-[22px] sm:w-[38px] sm:after:h-[18px] sm:after:w-[18px] sm:peer-checked:after:translate-x-4"
      />
      {label && <span>{label}</span>}
    </label>
  );
}

/**
 * The v4 search field: a 36px grey capsule with a magnifier, 16px text (iOS never zooms), a 2px blue ring while focused
 * and a 44px tap height. Uncontrolled (`defaultValue`); `onChange` gets the text. Works inside a GET form via `name`.
 */
export function SearchField({
  name,
  placeholder,
  defaultValue,
  onChange,
  autoFocus,
  className,
  ariaLabel,
}: {
  name: string;
  placeholder: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  autoFocus?: boolean;
  className?: string;
  /** defaults to the placeholder */
  ariaLabel?: string;
}) {
  return (
    <label
      className={cn(
        "relative flex h-9 min-w-0 cursor-text items-center gap-2 rounded-full bg-sunken pl-3 pr-2 text-muted transition-colors duration-press active:bg-pressed-fill active:duration-0 focus-within:shadow-[inset_0_0_0_2px_rgb(var(--c-accent))]",
        className,
      )}
    >
      <Magnifier size={16} />
      <input
        type="search"
        name={name}
        placeholder={placeholder}
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        aria-label={ariaLabel ?? placeholder}
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        className="-my-1 h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-body text-ink outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none"
      />
    </label>
  );
}

// ───────── Numbers ─────────

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * A number that tweens to its new value (700ms) and flashes green / red on change — live scores, win %, projections.
 * Renders tabular figures; style it with classes (`font-score text-score`, `text-headline`). Respects reduced motion.
 */
export function LiveNumber({
  value,
  decimals = 2,
  className,
  format,
  flash = true,
}: {
  value: number;
  decimals?: number;
  className?: string;
  /** custom formatter for the displayed (tweening) value, e.g. (n) => `${Math.round(n)}%` */
  format?: (n: number) => string;
  /** color flash on change (default on) */
  flash?: boolean;
}) {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState<{ d: "up" | "down"; n: number } | null>(null);
  const from = useRef(value);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (flash) setDir((p) => ({ d: value > start ? "up" : "down", n: (p?.n ?? 0) + 1 }));
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (raf.current) cancelAnimationFrame(raf.current);
    if (reduce) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 700);
      const v = start + (value - start) * easeOutExpo(t);
      from.current = v;
      setShown(v);
      if (t < 1) raf.current = requestAnimationFrame(step);
      else {
        from.current = value;
        raf.current = null;
      }
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [value, flash]);
  const text = format ? format(shown) : shown.toFixed(decimals);
  return (
    <span key={dir?.n ?? 0} className={cn("numeral inline-block", dir && (dir.d === "up" ? "num-up" : "num-down"), className)} aria-live="off">
      {text}
    </span>
  );
}

// ───────── Disclosure ─────────

/**
 * Progressive disclosure for lists: shows the first `initial` children, then a 48px "Show N More" row (accent) that
 * reveals the rest ("Show Less" after). Children are the list items (pass `as="ul"` + `<li>` rows, or plain blocks).
 */
export function ShowMore({
  children,
  initial = 5,
  moreLabel,
  lessLabel = "Show Less",
  as: Tag = "div",
  className,
  buttonClassName,
}: {
  children: React.ReactNode;
  initial?: number;
  /** label for the expand row ("Show All 12 Teams"); default "Show N More" */
  moreLabel?: string;
  lessLabel?: string;
  as?: "div" | "ul" | "ol";
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const items = (Array.isArray(children) ? children : [children]).flat().filter((c) => c != null && c !== false);
  const hidden = Math.max(0, items.length - initial);
  const shown = open ? items : items.slice(0, initial);
  const Btn = (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((o) => !o)}
      className={cn(
        "flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-callout text-accent transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
        buttonClassName,
      )}
    >
      {open ? lessLabel : (moreLabel ?? `Show ${hidden} More`)}
      <ChevronDown size={12} className={cn("transition-transform duration-quick", open && "rotate-180")} />
    </button>
  );
  return (
    <>
      <Tag className={className}>{shown}</Tag>
      {hidden > 0 && Btn}
    </>
  );
}
