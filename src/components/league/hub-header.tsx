// The League hub's top (REF/50; Press Box crest title, I-095): the league's identity — the league logo a commissioner
// uploaded (else the ink disc with the white trophy; both read from the league context), the season kicker above the
// league name (seasonLine()'s hub form without the week: "Playoffs start Week 15"; This Week says the week), the name
// in the leaning display caps — then the To Do chips (what needs you, hidden when nothing does). The viewer's place is
// the Playoff Race's YOU row, not a header line (R00); the old quick tiles are gone: every page they opened has one
// entry elsewhere on the hub (I-052). Server component.
import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { PublishShellContext } from "@/components/ui/shell-context";
import { LiveDot } from "@/components/ui/core";
import { getLeagueContextOrNull } from "@/lib/league";
import { LeagueMark } from "@/components/ui/league-mark";
import { cn } from "@/lib/utils";
import type { HubHeaderLines, TodoChip } from "@/lib/hub/values";

/** Literal classes (Tailwind sees them): where a Fit pair swaps to its short form. */
const FIT_SWAP = {
  375: ["max-[374px]:hidden", "hidden max-[374px]:inline"],
  sm: ["max-sm:hidden", "hidden max-sm:inline"],
  md: ["max-md:hidden", "hidden max-md:inline"],
} as const;

/** A line with a shorter form on narrow screens (under 375px wide by default). */
export function Fit({ text, short, below = 375 }: { text: string; short: string; below?: keyof typeof FIT_SWAP }) {
  if (text === short) return <>{text}</>;
  const [full, narrow] = FIT_SWAP[below];
  return (
    <>
      <span className={full}>{text}</span>
      <span className={narrow}>{short}</span>
    </>
  );
}

export async function HubIdentity({ name, lines, className }: { name: string; lines: HubHeaderLines | null; className?: string }) {
  // the request's league context (cached: the page loaded it already) for the logo
  const ctx = await getLeagueContextOrNull();
  const logoUrl = ctx?.league.logoUrl ?? null;
  // the league mark: an ink disc with the white trophy (not a control, so not blue)
  const trophy = (
    <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-surface sm:h-16 sm:w-16">
      <Icon name="trophy" size={28} filled />
    </span>
  );
  return (
    <div className={cn("flex items-center gap-3 sm:gap-4", className)}>
      {/* the league's uploaded logo in the same disc (56, 64 from sm); the trophy disc without one or if its file is gone */}
      <LeagueMark logoUrl={logoUrl} shape="disc" size={null} fallback={trophy} className="h-14 w-14 sm:h-16 sm:w-16" />
      <div className="min-w-0 flex-1">
        {/* the kicker: where the season stands, its short form on phones (the long one needs ~400px) */}
        {lines && (
          <p className="numeral mb-1 truncate t-kicker">
            <Fit text={lines.season} short={lines.seasonShort} below="sm" />
          </p>
        )}
        <h1 data-large-title="league-hub" className="truncate t-display-sm t-italic-pad text-ink">
          {name}
        </h1>
      </div>
      {/* once the large title scrolls away the phone top bar shows the name, with the league's logo when one is set */}
      <PublishShellContext
        title={
          logoUrl ? (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle">
              <LeagueMark logoUrl={logoUrl} size={20} fallback={null} />
              <span className="min-w-0 truncate">{name}</span>
            </span>
          ) : (
            name
          )
        }
        largeTitleKey="league-hub"
      />
    </div>
  );
}

const CHIP_COUNT: Record<TodoChip["tone"], string> = {
  red: "bg-live text-white",
  gold: "bg-brand-600 text-white",
  brand: "bg-brand-600 text-white",
  green: "bg-brand-600 text-white",
};

/** What needs you: one row of grey chips with a count (a live dot for a draft under way). Nothing to do: nothing. */
export function TodoChips({ items, className }: { items: TodoChip[]; className?: string }) {
  if (!items.length) return null;
  return (
    // py-1 / -my-1: room for each chip's 44px hit area inside the scroller (it would clip a taller ::after)
    <nav aria-label="To do" className={cn("-mx-4 -my-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden", className)}>
      <ul className="flex w-max gap-2">
        {items.map((c) => (
          <li key={c.key}>
            <Link
              href={c.href}
              className="relative flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-sunken py-1 pl-1.5 pr-3.5 text-callout text-ink transition-colors duration-press after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
            >
              <span className={cn("numeral grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-count", CHIP_COUNT[c.tone])}>
                {c.count > 0 ? c.count : <LiveDot className="bg-white" />}
              </span>
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
