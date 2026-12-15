"use client";
// ⓘ button (design system v5 §7 "ⓘ info button"): explanations, rules and footnotes live behind it instead of sitting
// as paragraphs in the page flow. A tap opens a grey tip IN PLACE, right under the heading it belongs to (bg-sunken,
// radius 12, 12/16 grey text, bold terms in ink); a second tap (or Escape) closes it. Nothing moves to a sheet.
//
// Where the tip goes: under the nearest element marked `data-info-anchor` (Panel, PageHeader, SectionHeader and
// SectionBar headers set it), otherwise under the nearest block that sits in a vertical flow around the button (a
// heading line, a toolbar row, a form label line), never inside a link, button, label or table. The tip is portalled
// into a slot inserted after that block, so its React tree (and context) stays the button's.
//
// Self-contained (no imports from ./core or ./client) so the server-safe kit (Panel, SectionHeader) can render it
// without an import cycle.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** never put the tip inside one of these (a tap on the tip would follow the link / press the control) */
const INTERACTIVE = "a, button, label, summary, select, [role='button'], [role='link'], [role='tab']";
/** inline-level content models: the slot is a <span display:block> there, a <div> elsewhere */
const PHRASING = new Set(["SPAN", "P", "LABEL", "A", "B", "STRONG", "EM", "SMALL", "H1", "H2", "H3", "H4", "H5", "H6", "BUTTON", "SUMMARY", "LEGEND", "DT", "TH", "TD"]);

function stacksVertically(el: HTMLElement): boolean {
  const s = getComputedStyle(el);
  const d = s.display;
  if (d === "block" || d === "flow-root" || d === "list-item") return true;
  if (d === "flex" || d === "inline-flex") return s.flexDirection.startsWith("column");
  if (d === "grid" || d === "inline-grid") return s.gridTemplateColumns.trim().split(/\s+/).length <= 1;
  return false;
}

function isBlockLevel(el: HTMLElement): boolean {
  const d = getComputedStyle(el).display;
  return !(d.startsWith("inline") || d === "contents" || d.startsWith("table") || d === "none");
}

/** The block the tip is inserted after. */
function findAnchor(button: HTMLElement): HTMLElement {
  const marked = button.parentElement?.closest<HTMLElement>("[data-info-anchor]");
  if (marked) return marked;
  // inside a table: under the whole table
  const table = button.closest<HTMLElement>("table");
  if (table) return table;
  let node: HTMLElement = button;
  for (let depth = 0; depth < 10; depth++) {
    const parent = node.parentElement;
    if (!parent || parent === document.body) break;
    if (isBlockLevel(node) && stacksVertically(parent) && !parent.closest(INTERACTIVE)) return node;
    node = parent;
  }
  return node;
}

/**
 * The button's accessible name: "About <title>" as the title is written ("About NFL Games", "About Marcus - Helmet to
 * Helmet": no lowercasing, so names and abbreviations survive), never "About about …" (a title that already starts
 * with "About" keeps one), and "More info" when the title has no words of its own.
 */
export function infoLabel(title: React.ReactNode): string {
  const subject = typeof title === "string" || typeof title === "number" ? String(title).trim().replace(/^about(\s+|$)/i, "").trim() : "";
  return subject ? `About ${subject}` : "More info";
}

export function InfoButton({
  title,
  children,
  label,
  className,
  size = 16,
}: {
  /** what the tip explains (read by screen readers before the tip) */
  title: React.ReactNode;
  children: React.ReactNode;
  /** accessible name of the button (defaults to "About <title>", see infoLabel) */
  label?: string;
  className?: string;
  size?: number;
}) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tipId = useId();

  // open: insert a slot right after the anchor block; close / unmount: remove it
  useIsoLayoutEffect(() => {
    const button = buttonRef.current;
    if (!open || !button) return;
    const anchor = findAnchor(button);
    const el = document.createElement(anchor.parentElement && PHRASING.has(anchor.parentElement.tagName) ? "span" : "div");
    el.setAttribute("data-info-tip", "");
    el.style.display = "block";
    // its own line in a wrapping flex row or a grid (a header with actions), the full width in a block
    el.style.flexBasis = "100%";
    el.style.gridColumn = "1 / -1";
    anchor.insertAdjacentElement("afterend", el);
    setSlot(el);
    return () => {
      el.remove();
      setSlot(null);
    };
  }, [open]);

  const name = label ?? infoLabel(title);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={name}
        title={name}
        aria-expanded={open}
        aria-controls={open ? tipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className={[
          // a 24px box around the 16px glyph (layout stays 16 tall), grown to a 44px hit area
          // upright and untracked inside a leaning or caps head
          "relative -my-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full align-middle not-italic tracking-normal text-muted transition-colors duration-150 after:absolute after:-inset-2.5 after:content-[''] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:opacity-50 aria-expanded:text-accent [@media(hover:hover)]:hover:text-accent",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9.2" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          <path d="M12 11v5.6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          <circle cx="12" cy="7.7" r="1.15" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open &&
        slot &&
        createPortal(
          <span
            id={tipId}
            role="note"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(false);
                buttonRef.current?.focus();
              }
            }}
            className="my-2 block rounded-bcard bg-sunken px-4 py-3 text-left font-sans text-footnote font-normal normal-case not-italic tracking-normal text-muted [text-wrap:pretty] [&_a]:text-accent [&_a]:underline-offset-2 hover:[&_a]:underline [&_b]:font-bold [&_b]:text-ink [&_li+li]:mt-1 [&_p+p]:mt-2 [&_strong]:font-bold [&_strong]:text-ink"
          >
            <span className="sr-only">{title}: </span>
            {children}
          </span>,
          slot,
        )}
    </>
  );
}
