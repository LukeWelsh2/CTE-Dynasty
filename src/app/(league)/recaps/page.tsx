// /recaps — Weekly Recaps (Press Box). "What happened each week?" The byline kicker ("By the League Journalist"), the
// large title, the season switch when the league has several, the commissioner's Backfill capsule, then the latest
// recap as a news block (headline, the story's first four lines, "High score · Average · Read") with a one-line note on
// the week in progress under it, and every earlier week as a row: "Week 10" over the headline (or "Final · recap not
// written yet", with a Write action for the commissioner) and HIGH with the top scorer's small logo beside the figure.
// Completed weeks without a recap open too (the recap is written on demand). "Web only, not emailed" is the
// commissioner's business only.
import type { Metadata } from "next";
import Link from "next/link";
import { BarTotal, ButtonLink, EmptyState, MoreLink, Note, PageFrame, PageHeader, SectionBar, SegmentedLinks, TeamName } from "@/components/ui/core";
import { ActionButton, ShowMore } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { generateRecapAction } from "@/lib/recap/actions";
import { loadRecapArchive, recapHref, recapTeaserData, type ArchiveCard } from "@/lib/recap/queries";
import { teamLabel } from "@/lib/manager-label";
import { getLeagueContext } from "@/lib/league";
import { cn, dashRecords } from "@/lib/utils";
import { fmtWhen, pts, RecapLogo, recapManager, teamOf } from "./_components/bits";
import { BackfillRecapsButton } from "./_components/backfill-button";
import { RecapTeaser } from "./_components/teaser";

const PAGE = PAGE_TITLES["/recaps"];

export const metadata: Metadata = { title: PAGE.title };

const DAY_NAMES: Record<string, string> = { SUN: "Sunday", MON: "Monday", TUE: "Tuesday", WED: "Wednesday", THU: "Thursday", FRI: "Friday", SAT: "Saturday" };

function hourText(h: number) {
  const hr = ((h + 11) % 12) + 1;
  return `${hr}:00 ${h < 12 ? "AM" : "PM"}`;
}

/** The recap's state for the viewer: emailed (everyone), web only (the commissioner only), or nothing. */
function sentText(card: ArchiveCard, tz: string, isCommish: boolean): string | null {
  if (card.status === "PENDING") return null;
  if (card.sentAt) return `Emailed ${fmtWhen(card.sentAt, tz, false)}`;
  return isCommish ? "Web only, not emailed" : null;
}

/**
 * One earlier week: "Week 10" over the headline (or "Final · recap not written yet"), the commissioner's Write action,
 * then HIGH with the top scorer's 24px crest (the smallest that keeps its letters) beside the figure. The week's link
 * covers the whole row; the Write button sits above it (a button never goes inside a link).
 */
function ArchiveRow({ card, href, decimals, tz, isCommish, season }: { card: ArchiveCard; href: string; decimals: number; tz: string; isCommish: boolean; season: number }) {
  const top = card.high ? teamOf(card.teams, card.high.teamId) : null;
  const pending = card.status === "PENDING";
  const sent = sentText(card, tz, isCommish);
  return (
    <li>
      <div className="relative -mx-4 flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-press has-[a:active]:bg-pressed has-[a:active]:duration-0 [@media(hover:hover)]:hover:bg-sunken">
        <div className="min-w-0 flex-1">
          <Link
            href={href}
            className="block truncate text-subhead font-bold text-ink after:absolute after:inset-0 after:content-[''] focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent"
          >
            {card.weekLabel}
          </Link>
          <p className="mt-0.5 line-clamp-2 text-footnote text-muted [text-wrap:pretty]">{pending ? "Final · recap not written yet" : dashRecords(card.headline ?? "Final")}</p>
          {sent && <p className="mt-0.5 truncate text-footnote text-muted">{sent}</p>}
        </div>
        {pending && isCommish && (
          <ActionButton action={generateRecapAction.bind(null, { season, week: card.week })} size="xs" variant="secondary" className="z-10 shrink-0" title={`Write the Week ${card.week} recap now`}>
            Write
          </ActionButton>
        )}
        {card.high && top && (
          <span className="flex shrink-0 flex-col items-end">
            <span className="t-label text-muted">High</span>
            <span className="mt-0.5 flex items-center gap-1.5">
              <RecapLogo team={top} size={24} />
              <span className="t-figure text-figure-md text-ink">{pts(card.high.score, decimals)}</span>
              {/* The row's link covers this column, so a hover title never shows: the scorer is said to screen readers. */}
              <span className="sr-only">by {teamLabel(top.name, recapManager(top))}</span>
            </span>
          </span>
        )}
      </div>
    </li>
  );
}

export default async function RecapsPage({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, getLeagueContext()]);
  const season = sp.season && /^\d{4}$/.test(sp.season) ? Number(sp.season) : ctx.season;
  const archive = await loadRecapArchive(ctx.league.id, season, ctx.season);
  const { settings } = ctx;
  const tz = settings.general.timezone;
  const n = settings.notifications;
  const schedule = `${DAY_NAMES[n.weeklyRecapDay] ?? n.weeklyRecapDay}s at ${hourText(n.weeklyRecapHour)}`;
  const [feature, ...rest] = archive.cards;
  const d = archive.decimals;
  const missing = archive.cards.filter((c) => c.status === "PENDING").length;
  const emailed = archive.cards.filter((c) => c.sentAt).length;
  const written = archive.cards.length - missing;
  const seasonHigh = archive.cards.reduce<{ score: number; teamId: string; week: number } | null>(
    (best, c) => (c.high && (!best || c.high.score > best.score) ? { score: c.high.score, teamId: c.high.teamId, week: c.week } : best),
    null,
  );
  const inProgress = archive.inProgressWeek && season === ctx.season ? archive.inProgressWeek : null;
  const inProgressNote = inProgress ? (
    <Note className="flex flex-wrap items-baseline gap-x-2">
      <span>Week {inProgress} is in progress; its recap is written when every game is final.</span>
      <MoreLink href={`/scoring?week=${inProgress}`}>Live Scoring</MoreLink>
    </Note>
  ) : null;
  const featureState = feature ? (feature.status === "PENDING" ? "Final · recap not written yet" : sentText(feature, tz, ctx.isCommish)) : null;

  return (
    <PageFrame width="reading">
      <PageHeader
        title={PAGE.title}
        shortTitle={PAGE.short}
        kicker="By the League Journalist"
        actions={ctx.isCommish && missing > 0 ? <BackfillRecapsButton season={season} missing={missing} /> : undefined}
      />

      {archive.seasons.length > 1 && (
        <SegmentedLinks
          className="mb-4"
          variant="switch"
          ariaLabel="Season"
          active={String(season)}
          options={archive.seasons.map((s) => ({ key: String(s), label: String(s), href: s === ctx.season ? "/recaps" : `/recaps?season=${s}` }))}
        />
      )}

      {!feature ? (
        <>
          {season === ctx.season ? (
            <EmptyState title="No Recaps Yet" icon={<Icon name="newsDoc" size={32} />}>
              The journalist writes one after Week {settings.general.firstWeek} is final: awards, every matchup, lineup efficiency, standings movement and a preview of the next week.
            </EmptyState>
          ) : (
            <EmptyState title={`No Recaps for ${season}`} icon={<Icon name="newsDoc" size={32} />}>
              The league has no completed weeks on record for {season}.
              <div className="mt-4">
                <ButtonLink href="/recaps" size="sm" variant="secondary">
                  {ctx.season} Recaps
                </ButtonLink>
              </div>
            </EmptyState>
          )}
          {inProgressNote}
        </>
      ) : (
        <>
          <RecapTeaser teaser={recapTeaserData(feature, { season, currentSeason: ctx.season, decimals: d })} />
          {featureState && <p className="mt-1 text-footnote text-muted">{featureState}</p>}
          {inProgressNote}

          {rest.length > 0 && (
            <SectionBar
              className={cn(inProgressNote ? "mt-4" : "mt-6")}
              title="Earlier Recaps"
              value={<BarTotal label="Weeks" value={rest.length} />}
              info={
                <p>
                  The journalist writes a recap once every game of a week is final{n.weeklyRecapEnabled ? ` and emails it to the league ${schedule}` : "; automatic recap emails are off"}. {emailed} of{" "}
                  {archive.cards.length} weeks were emailed this season. A week without a recap is written when you open it.
                </p>
              }
              infoTitle="About Recaps"
            >
              <ShowMore as="ul" initial={8} className="[&>li+li]:border-t [&>li+li]:border-line">
                {rest.map((card) => (
                  <ArchiveRow key={card.week} card={card} href={recapHref(card.week, season, ctx.season)} decimals={d} tz={tz} isCommish={ctx.isCommish} season={season} />
                ))}
              </ShowMore>
            </SectionBar>
          )}
          <Note as="p" className="mt-1">
            {written} of {archive.cards.length} week{archive.cards.length === 1 ? "" : "s"} written · {emailed} emailed
            {seasonHigh ? (
              <>
                {` · season high ${pts(seasonHigh.score, d)} by `}
                {feature.teams[seasonHigh.teamId] ? <TeamName team={feature.teams[seasonHigh.teamId]} manager={recapManager(feature.teams[seasonHigh.teamId])} wrap className="font-medium" /> : "a team"}
                {` in Week ${seasonHigh.week}`}
              </>
            ) : (
              ""
            )}
          </Note>
        </>
      )}
    </PageFrame>
  );
}
