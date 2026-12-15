// Research's shared server-safe pieces: the meta line, the ruled section heads that stick under the sub-tab strip, the
// bar counts, the "No Players Match" rows and the skeletons. (Client pieces: research-tabs, filter-pills, news-feed,
// load-failed.)
// Block rhythm under the page name (I-014): name → strip 16, strip → filter pills 16, pills → meta line 8, meta line →
// list 16, section → section 24.
import Link from "next/link";
import { BarCount, BarTotal, EmptyRow, LiveDot, SectionBarSkeleton, Skeleton, buttonClass } from "@/components/ui/core";
import { OwnerWordList } from "@/components/players/owner-word";
import { SectionBar } from "@/components/ui/fantasy";
import { InfoButton } from "@/components/ui/info-button";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/**
 * Where Research's sticky heads and table headers stick on phones: under the top bar and the 40px strip (the strip
 * sets `--subnav-h` through data-sticky-subnav; the kit's SectionBar already sticks there).
 */
export const RESEARCH_STUCK_TOP = "max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px)+var(--subnav-h,2.5rem))]";

/**
 * The one-line freshness / count line under the pills ("● Updated 10h ago · Tue 11:33 PM ⓘ"): what the list is and
 * when it was updated. The live dot marks a live feed that synced in the last half hour (News). The ⓘ names the page's
 * subject ("About News") and holds the rest, the data provider included; its tip opens under the line.
 */
export function MetaLine({
  live,
  tone,
  children,
  info,
  infoTitle = "Research",
  className,
}: {
  live?: boolean;
  /** `warn`: the data is stale (Depth Charts older than a week) */
  tone?: "warn";
  children: React.ReactNode;
  info?: React.ReactNode;
  /** what the ⓘ explains: the page's subject ("News", "Rankings"); the button reads "About <subject>" */
  infoTitle?: string;
  className?: string;
}) {
  return (
    <div data-info-anchor="" data-research-meta="" className={cn("mt-2 flex min-h-4 items-center gap-1.5 text-footnote", tone === "warn" ? "text-warn" : "text-muted", className)}>
      {live && <LiveDot className="shrink-0" />}
      <span className="min-w-0 truncate">{children}</span>
      {info && <InfoButton title={infoTitle}>{info}</InfoButton>}
    </div>
  );
}

/** What follows the meta line: the list, 16 under it. `wide` is kept for callers (News, Stats); the gap is the same. */
export function ResearchBody({ children, className, sub }: { wide?: boolean; children: React.ReactNode; className?: string; sub: string }) {
  // the page's player rows share one owner-word form (I-166: full words only while every row fits them)
  return (
    <div data-sub={sub} className={cn("mt-4", className)}>
      <OwnerWordList>{children}</OwnerWordList>
    </div>
  );
}

/** A ruled section head that sticks under the sub-tab strip on phones (the kit's SectionBar). */
export function ResearchBar({
  title,
  value,
  id,
  info,
  infoTitle,
  className,
}: {
  title: React.ReactNode;
  value?: React.ReactNode;
  id?: string;
  info?: React.ReactNode;
  infoTitle?: string;
  className?: string;
}) {
  return <SectionBar title={title} value={value} id={id} info={info} infoTitle={infoTitle} className={className} />;
}

/** A bar's count: "10 OF 81" while part of the list shows (BarCount), "STORIES: 81" once all of it does (BarTotal). */
export function ListCount({ shown, total, label }: { shown: number; total: number; label: string }) {
  if (shown < total) return <BarCount shown={shown.toLocaleString("en-US")} total={total.toLocaleString("en-US")} />;
  return <BarTotal label={label} value={total.toLocaleString("en-US")} />;
}

/** "Show All": back to the sub-tab with no filters. */
export function ShowAllPill({ href }: { href: string }) {
  return (
    <Link href={href} scroll={false} className={buttonClass("tinted", "sm")}>
      Show All
    </Link>
  );
}

/** The one-row empty under a bar: "No Players Match" + the sentence + Show All. */
export function NoMatchRow({ title = "No Players Match", sub, clearHref, icon }: { title?: string; sub: React.ReactNode; clearHref: string; icon?: React.ReactNode }) {
  return <EmptyRow icon={icon ?? <Icon name="magnifier" size={20} />} title={title} sub={sub} action={<ShowAllPill href={clearHref} />} />;
}

/** "Show 50 More": the next page of a server list (the page keeps its scroll). */
export function ShowMoreLink({ href, count, className }: { href: string; count: number; className?: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      data-show-more=""
      className={cn(
        "flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-callout text-accent transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken",
        className,
      )}
    >
      Show {count} More
      <Icon name="chevronDown" size={12} />
    </Link>
  );
}

/** Rows' skeleton: the player row's geometry (lead · photo · three lines · two number columns). */
export function RowsSkeleton({ rows = 6, lead = true }: { rows?: number; lead?: boolean }) {
  return (
    <div aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
          {lead && <Skeleton className="h-[22px] w-9 rounded-full" />}
          <Skeleton className="h-[46px] w-14 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-2.5 w-28" />
          </div>
          <Skeleton className="h-8 w-10" />
          <Skeleton className="h-8 w-10" />
        </div>
      ))}
    </div>
  );
}

/** A sub-tab's skeleton under the strip: the pills, the meta line, a ruled head and six rows. */
export function ResearchSkeleton({ pills = 3, bar = true, rows = 6 }: { pills?: number; bar?: boolean; rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {pills > 0 && (
        <div className="mt-4 flex gap-2">
          {Array.from({ length: pills }, (_, i) => (
            <Skeleton key={i} className="h-8 w-[100px] rounded-full" />
          ))}
        </div>
      )}
      <div className="mt-2 flex h-4 items-center">
        <Skeleton className="h-3 w-[150px]" />
      </div>
      <div className="mt-4">
        {bar && <SectionBarSkeleton />}
        <RowsSkeleton rows={rows} />
      </div>
    </div>
  );
}
