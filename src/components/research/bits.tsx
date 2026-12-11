// Research's shared server-safe pieces: the meta line, the grey bars that stick under the sub-tab strip, bar counts,
// the "No Players Match" rows and the skeletons. (Client pieces: research-tabs, filter-pills, news-feed, load-failed.)
import Link from "next/link";
import { EmptyRow, LiveDot, Skeleton, buttonClass } from "@/components/ui/core";
import { SectionBar } from "@/components/ui/fantasy";
import { InfoButton } from "@/components/ui/info-button";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/** Where Research's grey bars and table headers stick on phones: under the top bar and the 48px strip. */
export const RESEARCH_STUCK_TOP = "max-md:top-[calc(env(safe-area-inset-top,0px)+var(--topbar-h,0px)+48px)]";

/**
 * The one-line freshness / count line under the pills ("● Updated 10h ago · Tue 11:33 PM ⓘ"); the live dot marks the
 * live feed (News). The ⓘ's tip opens under the line.
 */
export function MetaLine({ live, children, info, infoTitle, className }: { live?: boolean; children: React.ReactNode; info?: React.ReactNode; infoTitle?: string; className?: string }) {
  return (
    <div data-info-anchor="" data-research-meta="" className={cn("mt-3 flex min-h-4 items-center gap-1.5 text-footnote text-muted", className)}>
      {live && <LiveDot className="shrink-0" />}
      <span className="min-w-0 truncate">{children}</span>
      {info && <InfoButton title={infoTitle ?? "About"}>{info}</InfoButton>}
    </div>
  );
}

/** What follows the meta line: 16 under it (22 on News and Stats, `wide`). */
export function ResearchBody({ wide, children, className, sub }: { wide?: boolean; children: React.ReactNode; className?: string; sub: string }) {
  return (
    <div data-sub={sub} className={cn(wide ? "mt-[22px]" : "mt-4", className)}>
      {children}
    </div>
  );
}

/** A grey section bar that sticks under the sub-tab strip on phones. */
export function ResearchBar({ title, value, id, info, className }: { title: React.ReactNode; value?: React.ReactNode; id?: string; info?: React.ReactNode; className?: string }) {
  return <SectionBar title={title} value={value} id={id} info={info} className={cn(RESEARCH_STUCK_TOP, className)} />;
}

/** A bar's count: "10 OF 81" while part of the list shows, "STORIES: 81" once all of it does. */
export function BarCount({ shown, total, label }: { shown: number; total: number; label: string }) {
  if (shown < total)
    return (
      <span className="whitespace-nowrap text-footnote text-muted">
        <b className="numeral font-bold text-ink">{shown.toLocaleString("en-US")}</b> <span className="font-label text-label uppercase">of {total.toLocaleString("en-US")}</span>
      </span>
    );
  return (
    <span className="whitespace-nowrap text-footnote text-muted">
      <span className="font-label text-label uppercase">{label}:</span> <b className="numeral font-bold text-ink">{total.toLocaleString("en-US")}</b>
    </span>
  );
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
        "flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-callout text-brand-600 transition-colors duration-press active:bg-pressed active:duration-0 dark:text-brand-400 [@media(hover:hover)]:hover:bg-sunken",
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

/** A sub-tab's skeleton under the strip: the pills, the meta line, a bar and six rows. */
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
      <div className="mt-3 flex h-4 items-center">
        <Skeleton className="h-3 w-[150px]" />
      </div>
      <div className="mt-[22px]">
        {bar && <Skeleton className="h-8 w-full rounded-md" />}
        <RowsSkeleton rows={rows} />
      </div>
    </div>
  );
}
