// When a short tab set may be drawn as a segmented control (design system v4: "a segmented control for up to four
// short labels, else a chip row"). Pure, so the server-side TabLinks and the client ClientTabs share one rule and
// tests/ui-kit.test.ts can pin it.
import { isValidElement, type ReactNode } from "react";

/** The visible text of a label (strings and numbers, through fragments, arrays and elements). */
export function labelText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(labelText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return labelText(node.props.children);
  return "";
}

// The budget is set for the narrowest phone (360px): a 328px track (16px gutters) minus its 2px padding, 24px of
// padding per segment, and 7.8px per character (Figtree 14/500 averages about 7px; capitals and "m"/"w" run wider).
const TRACK_PX = 324;
const SEGMENT_PAD_PX = 24;
const CHAR_PX = 7.8;

/** The most label characters `n` segments can hold at 360px without scrolling. */
export function segmentedBudget(n: number): number {
  return Math.floor((TRACK_PX - SEGMENT_PAD_PX * n) / CHAR_PX);
}

/** Whether these labels fit one segmented control on a 360px phone (up to four of them; more are always chips). */
export function segmentedFits(labels: readonly ReactNode[]): boolean {
  if (labels.length === 0 || labels.length > 4) return false;
  const chars = labels.reduce<number>((sum, l) => sum + labelText(l).trim().length, 0);
  return chars <= segmentedBudget(labels.length);
}
