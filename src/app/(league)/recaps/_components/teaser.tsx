// The latest recap as a news block (design system v4 "news block", REF/61 top; the League hub's "Latest Recap").
//
// FROZEN CONTRACT (S3-E → S3-A), server-safe:
//   <RecapTeaser teaser={RecapTeaserData} headingLevel?: "h2" | "h3" (default "h2") className?: string />
//   - teaser: from loadRecapTeaser(leagueId, season) or recapTeaserData(card, …) in "@/lib/recap/queries";
//   - renders: the headline (16/22 bold, two lines at most), the grey box with our blue source tile and
//     "Week 11 Recap" over the story clamped to four lines, then "High score 175.06 • Average 133.04 • Read";
//   - the whole block is one link to teaser.href (the week's recap page).
//   The caller places it (no outer margin) and owns the section title above it, if any.
import Link from "next/link";
import { TeamMentions } from "@/components/ui/core";
import { cn, dashRecords } from "@/lib/utils";
import { fmtNum } from "@/lib/recap/compute";
import type { RecapTeaserData } from "@/lib/recap/queries";

/** Our source tile: the blue 28×24 tile with a white page (the news block's "src" mark). */
export function SourceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 24" width={28} height={24} aria-hidden className={cn("shrink-0", className)}>
      <rect x="0" y="0" width="28" height="24" rx="5" className="fill-brand-600 dark:fill-brand-500" />
      <path d="M8.5 6.5h8l3 3v8h-11z" fill="none" className="stroke-white" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M11 11.5h6M11 14.5h6" className="stroke-white" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function RecapTeaser({ teaser, headingLevel = "h2", className }: { teaser: RecapTeaserData; headingLevel?: "h2" | "h3"; className?: string }) {
  const H = headingLevel;
  const meta = [teaser.high ? `High score ${fmtNum(teaser.high.score, teaser.decimals)}` : null, teaser.average != null ? `Average ${fmtNum(teaser.average, teaser.decimals)}` : null].filter(Boolean);
  return (
    <Link
      href={teaser.href}
      aria-label={`Week ${teaser.week} recap: ${dashRecords(teaser.headline)}`}
      className={cn("group block rounded-box focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600", className)}
    >
      <H className="line-clamp-2 text-headline-lg text-ink [text-wrap:pretty]">{dashRecords(teaser.headline)}</H>
      <div className="mt-2 rounded-box bg-sunken p-4 transition-colors duration-press group-active:bg-pressed-fill group-active:duration-0">
        <div className="flex min-h-6 items-center gap-2 t-sbar-sm text-article">
          <SourceMark />
          <span>Week {teaser.week} Recap</span>
        </div>
        <p className="mt-2 line-clamp-4 max-w-[70ch] text-body text-article [text-wrap:pretty]">
          {teaser.introTeam ? <TeamMentions text={dashRecords(teaser.intro)} teams={[teaser.introTeam]} /> : dashRecords(teaser.intro)}
        </p>
      </div>
      <p className="mt-2 text-footnote text-muted">
        {meta.map((m) => (
          <span key={m}>
            {m}
            {" • "}
          </span>
        ))}
        <span className="font-bold text-brand-600 group-hover:underline dark:text-brand-400">{teaser.status === "READY" ? "Read" : "Write and Read"}</span>
      </p>
    </Link>
  );
}
