// When a short tab set fits a 360px phone in one row (design system v5): tabs (the 40px underline strip) share the
// phone's width when their labels fit, else they keep their own widths and the strip scrolls; switches (the 32px
// capsule) become a chip row when they do not fit. Pure, so the server-side TabLinks and the client SegmentedControl
// share one rule and tests/ui-kit.test.ts can pin it.
import { isValidElement, type ReactNode } from "react";

/** The visible text of a label (strings and numbers, through fragments, arrays and elements). */
export function labelText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(labelText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return labelText(node.props.children);
  return "";
}

/** `tabs`: the underline strip; `switch`: the capsule. */
export type SegmentedKind = "tabs" | "switch";

// The budget is set for the narrowest phone (360px), 24px of padding per item, and a per-character width with room to
// spare. Tabs: a 328px strip (16px gutters, no track padding), caps Barlow 600 14px +0.02em (measured 7.1–7.3px per
// character: "Waivers & Budget" 114px, "Commissioner Review" 136px; a team name inside a tab is untracked, which only
// narrows it). Switches: a 324px capsule (2px track padding each side), caps 13px (measured about 6.8px per character).
const TRACK_PX: Record<SegmentedKind, number> = { tabs: 328, switch: 324 };
const SEGMENT_PAD_PX = 24;
const CHAR_PX: Record<SegmentedKind, number> = { tabs: 7.8, switch: 7.2 };

/** The most label characters `n` items can hold at 360px without scrolling. */
export function segmentedBudget(n: number, kind: SegmentedKind = "tabs"): number {
  return Math.floor((TRACK_PX[kind] - SEGMENT_PAD_PX * n) / CHAR_PX[kind]);
}

/** Whether these labels fit one row on a 360px phone (up to four of them; more never share the width). */
export function segmentedFits(labels: readonly ReactNode[], kind: SegmentedKind = "tabs"): boolean {
  if (labels.length === 0 || labels.length > 4) return false;
  const chars = labels.reduce<number>((sum, l) => sum + labelText(l).trim().length, 0);
  return chars <= segmentedBudget(labels.length, kind);
}
