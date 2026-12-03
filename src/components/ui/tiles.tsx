"use client";
// Quick tiles (design system v4): the row of grey 54px shortcut tiles under a page's summary ("Lineup", "Trade",
// "Add", …). Each tile is an icon over a 13px label; a red dot flags something waiting. A dimmed tile still answers
// a tap — with the reason it is off — instead of silently doing nothing. Client component because of that tap.
import Link from "next/link";
import { toast } from "sonner";
import { cnV4 } from "@/lib/ui/tw-merge";
import { Icon, type IconName } from "./icons";

// The v4-aware tailwind-merge (@/lib/ui/tw-merge).
const cx = cnV4;

export type QuickTile = {
  label: string;
  /** used under 375px wide (the full label stays the accessible name) */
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
  "relative flex h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-tile bg-sunken px-1 text-ink transition-colors duration-press active:bg-pressed-fill active:duration-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

function TileBody({ item }: { item: QuickTile }) {
  const glyph = typeof item.icon === "string" ? <Icon name={item.icon as IconName} size={21} /> : item.icon;
  return (
    <>
      <span className={cx("relative flex h-[21px] items-center justify-center", item.disabled && "opacity-dim")} aria-hidden>
        {glyph}
        {item.dot && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-live-fill ring-2 ring-sunken" />}
      </span>
      <span className={cx("max-w-full truncate text-tile text-muted", item.disabled && "opacity-dim")}>
        {item.shortLabel ? (
          <>
            <span className="max-[374px]:hidden">{item.label}</span>
            <span className="hidden max-[374px]:inline">{item.shortLabel}</span>
          </>
        ) : (
          item.label
        )}
      </span>
    </>
  );
}

/** A grid of 3, 4 or 5 quick tiles, 8px apart. */
export function QuickTiles({ items, cols, className }: { items: QuickTile[]; cols: 3 | 4 | 5; className?: string }) {
  return (
    <ul className={cx("grid gap-2", cols === 3 ? "grid-cols-3" : cols === 4 ? "grid-cols-4" : "grid-cols-5", className)}>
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
              className={cx(TILE, "w-full")}
            >
              <TileBody item={item} />
            </button>
          );
        } else if (item.href) {
          tile = (
            <Link href={item.href} aria-label={name} onClick={item.onClick} className={TILE}>
              <TileBody item={item} />
            </Link>
          );
        } else {
          tile = (
            <button type="button" aria-label={name} onClick={item.onClick} className={cx(TILE, "w-full")}>
              <TileBody item={item} />
            </button>
          );
        }
        return (
          <li key={item.label} className="min-w-0">
            {tile}
          </li>
        );
      })}
    </ul>
  );
}
