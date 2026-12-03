// v4 glyph set (docs/DESIGN.md, design system v4 "Icons"): inline SVG, server-safe (no hooks), drawn in
// `currentColor`. Every stroked shape uses a non-scaling stroke, so `strokeWidth` is in screen px at any box size.
// Strokes by role (rendered px): 2 for 19–32 outline glyphs (tab bar, top-bar circles, tiles, alerts, empty states),
// 1.5 for 7–18 glyphs (ⓘ, search field, banner arrows, locks, inline trophies, the 12px disclosure chevron), 2 for side
// and row chevrons and a sheet's ×, 2.25 for back chevrons, 2.5 for a selected outline-only tab glyph (Magnifier, Moves
// have no filled form, so `filled` makes them heavier). Filled marks (bolt, news mark, silhouette) carry no stroke.
// lucide-react stays for generic icons; these are the ones the v4 chrome and kit draw themselves.
import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "jersey"
  | "vsBox"
  | "magnifier"
  | "researchBars"
  | "moves"
  | "trophy"
  | "bolt"
  | "newsMark"
  | "chevronRight"
  | "chevronDown"
  | "chevronLeft"
  | "chevronSide"
  | "arrowLeft"
  | "arrowRight"
  | "lock"
  | "silhouette"
  | "chatBubble"
  | "bell"
  | "more"
  | "back"
  | "close"
  | "check"
  | "info"
  | "warn"
  | "plus"
  | "arrowDown"
  | "clock"
  | "newsDoc"
  | "book"
  | "plusCircle"
  | "movesCircle"
  | "moreCircle"
  | "calcCircle"
  | "blockCircle"
  | "checkCircle"
  | "scoresCircle"
  | "oddsCircle";

export type IconProps = {
  /** box height in px (the width follows the glyph's aspect ratio; most glyphs are square) */
  size?: number;
  className?: string;
  /** the selected form: a filled glyph (jersey, VS box, trophy, research bars), or a heavier stroke for the
   *  outline-only ones (magnifier, moves) */
  filled?: boolean;
  /** accessible name; without it the glyph is decorative (aria-hidden) */
  title?: string;
  /** override the role stroke (screen px) */
  strokeWidth?: number;
};

/** shapes that draw a non-scaling stroke (so a stroke width is screen px at any box size) */
const NS = { vectorEffect: "non-scaling-stroke" } as const satisfies SVGProps<SVGPathElement>;
const P = (d: string, extra?: SVGProps<SVGPathElement>) => <path d={d} {...NS} {...extra} />;

type Glyph = {
  /** viewBox width / height */
  vw: number;
  vh: number;
  /** default box height */
  size: number;
  /** "stroke": outline glyph (stroke role applies); "fill": a filled mark with no stroke */
  kind: "stroke" | "fill";
  /** fixed role stroke for this glyph (else 2 at ≥19px, 1.5 below) */
  stroke?: number;
  /** stroke when `filled` and the glyph has no filled form */
  heavy?: number;
  draw: (filled: boolean) => ReactNode;
};

/** knock-out lines inside a filled mark: white on the accent / news fill in both themes (an SVG attribute, so no var()) */
const WHITE = "#ffffff";

const GLYPHS: Record<IconName, Glyph> = {
  // ── tab bar ──
  jersey: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    draw: (f) => P("M8.5 3.5 4 6l1.8 4.5 2-1V20.5h8.4V9.5l2 1L20 6l-4.5-2.5c-.3 1.5-1.8 2.6-3.5 2.6S8.8 5 8.5 3.5z", f ? { fill: "currentColor" } : undefined),
  },
  vsBox: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    draw: (f) => (
      <>
        <rect x="2.5" y="4.5" width="19" height="15" rx="2.8" {...NS} fill={f ? "currentColor" : "none"} />
        {P("M6.6 9.3l1.8 5.4 1.8-5.4M17.1 10c-.4-.5-1-.8-1.8-.8-1 0-1.7.6-1.7 1.4 0 1.9 3.6 1 3.6 3 0 .9-.8 1.5-1.8 1.5-.8 0-1.5-.3-2-.9", f ? { stroke: WHITE, strokeWidth: 1.5 } : undefined)}
      </>
    ),
  },
  magnifier: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    heavy: 2.5,
    draw: () => (
      <>
        <circle cx="11" cy="11" r="6.5" {...NS} />
        {P("M20 20l-4.3-4.3")}
      </>
    ),
  },
  researchBars: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    draw: (f) => (
      <>
        <rect x="2.5" y="12.5" width="4" height="8" rx="1" {...NS} fill={f ? "currentColor" : "none"} />
        <rect x="10" y="8" width="4" height="12.5" rx="1" {...NS} fill={f ? "currentColor" : "none"} />
        <rect x="17.5" y="3.5" width="4" height="17" rx="1" {...NS} fill={f ? "currentColor" : "none"} />
      </>
    ),
  },
  moves: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    heavy: 2.5,
    draw: () => P("M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"),
  },
  trophy: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    draw: (f) => (
      <>
        {P("M8 4h8v5a4 4 0 0 1-8 0V4z", f ? { fill: "currentColor" } : undefined)}
        {P("M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v3.5M8.5 20.5h7")}
        {P("M9.5 16.5h5v4h-5z", f ? { fill: "currentColor" } : undefined)}
      </>
    ),
  },
  // ── marks ──
  bolt: { vw: 16, vh: 16, size: 16, kind: "fill", draw: () => <path d="M9.6 1.2 3.4 9.1h4l-1.1 5.7 6.4-8.2H8.6z" fill="currentColor" /> },
  newsMark: {
    vw: 12,
    vh: 12,
    size: 12,
    kind: "fill",
    draw: () => (
      <>
        <path d="M2.2 .8h5.3l2.3 2.4v8H2.2z" fill="currentColor" />
        <path d="M4 5.6h4M4 7.6h4M4 9.4h2.4" fill="none" stroke={WHITE} strokeWidth="1" strokeLinecap="round" />
      </>
    ),
  },
  silhouette: {
    vw: 40,
    vh: 40,
    size: 40,
    kind: "fill",
    draw: () => (
      <>
        <circle cx="20" cy="16" r="7" fill="currentColor" />
        <path d="M6 42c1.2-9 7-14 14-14s12.8 5 14 14z" fill="currentColor" />
      </>
    ),
  },
  lock: {
    vw: 10,
    vh: 10,
    size: 10,
    kind: "stroke",
    stroke: 1.5,
    draw: () => (
      <>
        <rect x="1.5" y="4.3" width="7" height="5.2" rx="1.2" fill="currentColor" stroke="none" />
        {P("M3.2 4.5V3.2a1.8 1.8 0 0 1 3.6 0v1.3")}
      </>
    ),
  },
  // ── chevrons and navigation ──
  /** the 8 × 13 row chevron (a text row that opens something) */
  chevronRight: { vw: 8, vh: 13, size: 13, kind: "stroke", stroke: 2, draw: () => P("M1.5 1.5 6.5 6.5l-5 5") },
  /** the 12 disclosure chevron (rotate 180° when open) */
  chevronDown: { vw: 24, vh: 24, size: 12, kind: "stroke", stroke: 1.5, draw: () => P("M5 9l7 7 7-7") },
  /** the small side chevron after a name or week (11 × 7) */
  chevronSide: { vw: 12, vh: 8, size: 7, kind: "stroke", stroke: 2, draw: () => P("M1.5 1.75 6 6.25l4.5-4.5") },
  chevronLeft: { vw: 8, vh: 13, size: 13, kind: "stroke", stroke: 2, draw: () => P("M6.5 1.5 1.5 6.5l5 5") },
  /** week-banner arrows (14) */
  arrowLeft: { vw: 24, vh: 24, size: 14, kind: "stroke", stroke: 1.5, draw: () => P("M15 5l-7 7 7 7") },
  arrowRight: { vw: 24, vh: 24, size: 14, kind: "stroke", stroke: 1.5, draw: () => P("M9 5l7 7-7 7") },
  /** every back chevron (11 × 19) */
  back: { vw: 12, vh: 20, size: 19, kind: "stroke", stroke: 2.25, draw: () => P("M10 2 2 10l8 8") },
  /** a sheet's × (12 in a 32 circle) */
  close: { vw: 12, vh: 12, size: 12, kind: "stroke", stroke: 2, draw: () => P("M2 2l8 8M10 2l-8 8") },
  check: { vw: 24, vh: 24, size: 17, kind: "stroke", stroke: 1.5, draw: () => P("M5 12.5l4.5 4.5L19 7") },
  // ── top bar ──
  chatBubble: {
    vw: 24,
    vh: 24,
    size: 24,
    kind: "stroke",
    draw: (f) => P("M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.3-.2-3.3-.6L4.5 20l1.2-3.5C4.6 15.1 4 13.4 4 11.5 4 7.4 7.6 4 12 4s8 3.4 8 7.5z", f ? { fill: "currentColor" } : undefined),
  },
  bell: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "stroke",
    draw: (f) => P("M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5zM10 20.5a2.2 2.2 0 0 0 4 0", f ? { fill: "currentColor" } : undefined),
  },
  more: {
    vw: 24,
    vh: 24,
    size: 22,
    kind: "fill",
    draw: () => (
      <>
        <circle cx="5.5" cy="12" r="1.4" fill="currentColor" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        <circle cx="18.5" cy="12" r="1.4" fill="currentColor" />
      </>
    ),
  },
  // ── in-content glyphs ──
  info: {
    vw: 24,
    vh: 24,
    size: 16,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9.2" {...NS} />
        {P("M12 11v5.6")}
        <circle cx="12" cy="7.7" r="1.15" fill="currentColor" stroke="none" />
      </>
    ),
  },
  warn: {
    vw: 24,
    vh: 24,
    size: 20,
    kind: "stroke",
    draw: () => (
      <>
        {P("M12 4.5 21 19.5H3z")}
        {P("M12 10v4.5")}
        <circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" />
      </>
    ),
  },
  plus: { vw: 24, vh: 24, size: 18, kind: "stroke", draw: () => P("M12 5v14M5 12h14") },
  arrowDown: { vw: 24, vh: 24, size: 18, kind: "stroke", draw: () => P("M12 5v14M6 13l6 6 6-6") },
  clock: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="8.5" {...NS} />
        {P("M12 7.5V12l3 2")}
      </>
    ),
  },
  /** an open outline document (News, Recap tiles) */
  newsDoc: { vw: 24, vh: 24, size: 21, kind: "stroke", draw: () => P("M3.9 3.4h11.4l4.8 4.8v12.4H3.9zM15 3.6v4.9h4.9M7.6 11.6h8.8M7.6 14.9h8.8M7.6 18.1h5.2") },
  /** an open book (Rules) */
  book: { vw: 24, vh: 24, size: 21, kind: "stroke", draw: () => P("M12 6.4c-1.9-1.3-4.6-1.9-8-1.6v13.4c3.4-.3 6.1.3 8 1.6 1.9-1.3 4.6-1.9 8-1.6V4.8c-3.4-.3-6.1.3-8 1.6zM12 6.4v13.4") },
  // ── circled quick-tile glyphs ──
  plusCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        {P("M12 7.8v8.4M7.8 12h8.4")}
      </>
    ),
  },
  movesCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        {P("M7.6 10.1h8.8l-2.3-2.3M16.4 13.9H7.6l2.3 2.3")}
      </>
    ),
  },
  moreCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        <circle cx="8" cy="12" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="16" cy="12" r="1.3" fill="currentColor" stroke="none" />
      </>
    ),
  },
  calcCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        <rect x="8.6" y="6.9" width="6.8" height="10.2" rx="1.2" {...NS} />
        {P("M10.3 9.4h3.4M10.4 12.4h.01M13.6 12.4h.01M10.4 14.9h.01M13.6 14.9h.01")}
      </>
    ),
  },
  blockCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        {P("M7.8 9h5.4M7.8 12h5.4M7.8 15h3.2M15.3 12.6l1.9 1.9-1.9 1.9-1.6-1.6V12.6z")}
      </>
    ),
  },
  checkCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9" {...NS} />
        {P("M8.2 12.3l2.6 2.6 5-5.2")}
      </>
    ),
  },
  scoresCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9.25" {...NS} />
        {P("M7.5 10h9M7.5 14h9M12 7.5v9")}
      </>
    ),
  },
  oddsCircle: {
    vw: 24,
    vh: 24,
    size: 21,
    kind: "stroke",
    draw: () => (
      <>
        <circle cx="12" cy="12" r="9.25" {...NS} />
        {P("M8.5 15.5l7-7")}
        <circle cx="9" cy="9" r="1.3" {...NS} />
        <circle cx="15" cy="15" r="1.3" {...NS} />
      </>
    ),
  },
};

/** The v4 glyph by name. `size` is the box height; strokes follow the v4 roles unless `strokeWidth` is given. */
export function Icon({ name, size, className, filled = false, title, strokeWidth }: IconProps & { name: IconName }) {
  const g = GLYPHS[name];
  const h = size ?? g.size;
  const w = Math.round(((h * g.vw) / g.vh) * 100) / 100;
  const role = g.stroke ?? (h >= 19 ? 2 : 1.5);
  const sw = strokeWidth ?? (filled && g.heavy ? g.heavy : role);
  const stroked = g.kind === "stroke";
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${g.vw} ${g.vh}`}
      className={className ? `shrink-0 ${className}` : "shrink-0"}
      fill="none"
      stroke={stroked ? "currentColor" : undefined}
      strokeWidth={stroked ? sw : undefined}
      strokeLinecap={stroked ? "round" : undefined}
      strokeLinejoin={stroked ? "round" : undefined}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      {g.draw(filled)}
    </svg>
  );
}

// ───────── named glyphs (the same drawings; handy in JSX) ─────────
type GlyphProps = IconProps;
export const Jersey = (p: GlyphProps) => <Icon name="jersey" {...p} />;
export const VsBox = (p: GlyphProps) => <Icon name="vsBox" {...p} />;
export const Magnifier = (p: GlyphProps) => <Icon name="magnifier" {...p} />;
export const ResearchBars = (p: GlyphProps) => <Icon name="researchBars" {...p} />;
export const Moves = (p: GlyphProps) => <Icon name="moves" {...p} />;
export const Trophy = (p: GlyphProps) => <Icon name="trophy" {...p} />;
export const Bolt = (p: GlyphProps) => <Icon name="bolt" {...p} />;
export const NewsMark = (p: GlyphProps) => <Icon name="newsMark" {...p} />;
export const ChevronRight = (p: GlyphProps) => <Icon name="chevronRight" {...p} />;
export const ChevronDown = (p: GlyphProps) => <Icon name="chevronDown" {...p} />;
export const ChevronLeft = (p: GlyphProps) => <Icon name="chevronLeft" {...p} />;
export const ChevronSide = (p: GlyphProps) => <Icon name="chevronSide" {...p} />;
export const Lock = (p: GlyphProps) => <Icon name="lock" {...p} />;
export const Silhouette = (p: GlyphProps) => <Icon name="silhouette" {...p} />;
export const ChatBubble = (p: GlyphProps) => <Icon name="chatBubble" {...p} />;
export const Bell = (p: GlyphProps) => <Icon name="bell" {...p} />;
export const More = (p: GlyphProps) => <Icon name="more" {...p} />;
export const Back = (p: GlyphProps) => <Icon name="back" {...p} />;
export const Close = (p: GlyphProps) => <Icon name="close" {...p} />;
