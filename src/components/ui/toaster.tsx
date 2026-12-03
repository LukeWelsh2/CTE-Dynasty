"use client";
// App-wide toasts (sonner), design system v4: a floating capsule on the raised surface (pop shadow, callout text)
// at the bottom centre — 8 above the floating phone tab bar, 16 above the screen bottom while a sheet is up (no tab
// bar to sit on then) — with an optional accent action (Undo: `toast.success("Lineup saved.", { action: { label:
// "Undo", onClick } })`). Follows the site's class-based dark mode (sonner only knows the OS setting).
//
// Mounted once on every page (root layout), it also installs the sheet history controller early, so browser Back
// passes over closed sheets' entries even right after a reload.
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { installSheetHistory } from "./sheet-history";

/** sonner's own CSS is injected after ours with 3-attribute selectors, so the overrides here are `!important`. */
const TOAST_CLASSES = {
  toast:
    "!flex !min-h-12 !items-center !gap-2 !rounded-full !border-0 !bg-raised !py-1 !pl-3 !pr-1 !font-sans !text-ink !shadow-pop focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-2 focus-visible:!outline-brand-600",
  content: "!min-w-0 !flex-1 !gap-0 !py-1",
  title: "!text-callout !text-ink",
  description: "!text-footnote !text-muted",
  icon: "!m-0 !h-5 !w-5 !justify-center",
  // the action (Undo): accent text, 40 high inside the 48 capsule
  actionButton:
    "!ml-auto !h-10 !shrink-0 !rounded-full !bg-transparent !px-3 !font-sans !text-headline !text-brand-600 transition-opacity active:!opacity-50 dark:!text-brand-400 [@media(hover:hover)]:hover:!bg-sunken",
  cancelButton: "!ml-0 !h-10 !shrink-0 !rounded-full !bg-sunken !px-3 !font-sans !text-callout !text-ink active:!bg-pressed-fill",
  // the dismiss × sits at the end of the capsule (sonner pins it to the corner)
  closeButton:
    "!static !order-last !h-8 !w-8 !shrink-0 !transform-none !rounded-full !border-0 !bg-transparent !text-muted active:!bg-pressed-fill [@media(hover:hover)]:hover:!bg-sunken",
  success: "[&_[data-icon]]:text-win",
  error: "[&_[data-icon]]:text-loss",
  warning: "[&_[data-icon]]:text-warn",
  info: "[&_[data-icon]]:text-muted",
  loading: "[&_[data-icon]]:text-muted",
};

export function AppToaster() {
  const [dark, setDark] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    installSheetHistory();
    const html = document.documentElement;
    const sync = () => {
      setDark(html.classList.contains("dark"));
      setSheetOpen(html.classList.contains("sheet-open"));
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  const overSheet = "calc(env(safe-area-inset-bottom, 0px) + 16px)";
  return (
    <Toaster
      closeButton
      position="bottom-center"
      theme={dark ? "dark" : "light"}
      className="!font-sans"
      style={
        {
          "--normal-bg": "rgb(var(--c-raised))",
          "--normal-text": "rgb(var(--c-ink))",
          "--normal-border": "transparent",
          "--border-radius": "9999px",
        } as React.CSSProperties
      }
      // phones (sonner switches under 600px): 8 above the tab bar; from 600px: above the tab bar while it shows (to md)
      mobileOffset={{ bottom: sheetOpen ? overSheet : "calc(var(--tabbar-h) + 8px)", left: "16px", right: "16px" }}
      offset={{ bottom: sheetOpen ? overSheet : "calc(var(--tabbar-h) + 16px)" }}
      toastOptions={{ classNames: TOAST_CLASSES }}
    />
  );
}
