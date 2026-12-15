"use client";
// Quick tiles (design system v5): the row of grey 54px shortcut tiles under a page's summary ("Lineup", "Trade",
// "Contracts", …). Each tile is an icon over a 13/16 caps label in the voice (`.t-tile`); a red dot flags something
// waiting. A dimmed tile still answers a tap — with the reason it is off — instead of silently doing nothing. `compact`:
// from md the tiles become one row of 40px chips (icon beside the label) that fits a header row. Client component
// because of that tap.
import Link from "next/link";
import { toast } from "sonner";
import { cnV4 } from "@/lib/ui/tw-merge";
import { Icon, type IconName } from "./icons";

// The v4-aware tailwind-merge (@/lib/ui/tw-merge).
const cx = cnV4;

export type QuickTile = {
  label: string;
  /** used below md, where five tiles share a phone's width (51–65px each); from md, where compact tiles size to
   *  their label, the full `label` shows. The full label is always the accessible name. */
  shortLabel?: string;
  href?: string;
  onClick?: () => void;
  /** a glyph name from ./icons (drawn at 21px) or any node */
  icon: IconName | React.ReactNode;
  /** red dot: something here needs you */
  dot?: boolean;
  /** dimmed; a tap shows `disabledReason` instead of acting */
  disabled?: boolean;
  disabledReason?: string;
};

const TILE =
  "relative flex h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-tile bg-sunken px-1 text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
// from md: a 40px tile with the glyph beside the label (one row in a header)
const TILE_COMPACT = "md:h-10 md:flex-row md:gap-1.5 md:px-3";

function TileBody({ item }: { item: QuickTile }) {
  const glyph = typeof item.icon === "string" ? <Icon name={item.icon as IconName} size={21} /> : item.icon;
  return (
    <>
      <span className={cx("relative flex h-[21px] items-center justify-center", item.disabled && "opacity-dim")} aria-hidden>
        {glyph}
        {item.dot && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-live-fill ring-2 ring-sunken" />}
      </span>
      <span className={cx("max-w-full truncate t-tile text-muted", item.disabled && "opacity-dim")}>
        {item.shortLabel ? (
          <>
            <span className="max-md:hidden">{item.label}</span>
            <span className="md:hidden">{item.shortLabel}</span>
          </>
        ) : (
          item.label
        )}
      </span>
    </>
  );
}

/**
 * A grid of 3, 4 or 5 quick tiles, 8px apart. `compact`: from md one row of 40px tiles, each as wide as its label
 * (same tiles, same sheets and links), for a header row.
 */
export function QuickTiles({ items, cols, compact, className }: { items: QuickTile[]; cols: 3 | 4 | 5; compact?: boolean; className?: string }) {
  const tileCls = compact ? cx(TILE, TILE_COMPACT) : TILE;
  return (
    <ul
      className={cx(
        "grid gap-2",
        cols === 3 ? "grid-cols-3" : cols === 4 ? "grid-cols-4" : "grid-cols-5",
        compact && "md:flex md:min-w-0 md:flex-nowrap md:items-center md:gap-2",
        className,
      )}
    >
      {items.map((item) => {
        const name = item.dot ? `${item.label} (needs attention)` : item.label;
        let tile: React.ReactNode;
        if (item.disabled) {
          tile = (
            <button
              type="button"
              aria-disabled="true"
              aria-label={name}
              title={item.disabledReason}
              onClick={() => {
                if (item.disabledReason) toast(item.disabledReason);
              }}
              className={cx(tileCls, "w-full")}
            >
              <TileBody item={item} />
            </button>
          );
        } else if (item.href) {
          tile = (
            <Link href={item.href} aria-label={name} onClick={item.onClick} className={tileCls}>
              <TileBody item={item} />
            </Link>
          );
        } else {
          tile = (
            <button type="button" aria-label={name} onClick={item.onClick} className={cx(tileCls, "w-full")}>
              <TileBody item={item} />
            </button>
          );
        }
        return (
          <li key={item.label} className={cx("min-w-0", compact && "md:shrink")}>
            {tile}
          </li>
        );
      })}
    </ul>
  );
}
