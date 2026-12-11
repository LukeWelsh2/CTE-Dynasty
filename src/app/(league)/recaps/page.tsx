// /recaps — the League Journalist (design system v4, REF/61). "What happened each week?" Large title, the season
// segments when the league has several, the commissioner's Backfill capsule, the in-progress week, then the latest
// recap as a news block (headline, the story's first four lines, "High score · Average · Read") and every earlier
// week as a row (the top scorer's disc, the headline, "Week n · Emailed", HIGH). Completed weeks without a recap open
// too (the recap is written on demand).
import type { Metadata } from "next";
import { Alert, ButtonLink, EmptyState, MoreLink, PageHeader, SectionBar, SegmentedLinks, TeamName } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { DiscRow, NumCol } from "@/components/community/bits";
import { getLeagueContext } from "@/lib/league";
import { loadRecapArchive, recapHref, recapTeaserData } from "@/lib/recap/queries";
import { fmtWhen, pts, RecapLogo, recapManager, teamOf } from "./_components/bits";
import { BackfillRecapsButton } from "./_components/backfill-button";
import { RecapTeaser } from "./_components/teaser";

export const metadata: Metadata = { title: "League Journalist" };

const DAY_NAMES: Record<string, string> = { SUN: "Sunday", MON: "Monday", TUE: "Tuesday", WED: "Wednesday", THU: "Thursday", FRI: "Friday", SAT: "Saturday" };

function hourText(h: number) {
  const hr = ((h + 11) % 12) + 1;
  return `${hr}:00 ${h < 12 ? "AM" : "PM"}`;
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

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="League Journalist"
        shortTitle="Journalist"
        actions={ctx.isCommish && missing > 0 ? <BackfillRecapsButton season={season} missing={missing} /> : undefined}
      />

      {archive.seasons.length > 1 && (
        <SegmentedLinks
          className="mb-4"
          ariaLabel="Season"
          active={String(season)}
          options={archive.seasons.map((s) => ({ key: String(s), label: String(s), href: s === ctx.season ? "/recaps" : `/recaps?season=${s}` }))}
        />
      )}

      {archive.inProgressWeek && season === ctx.season && (
        <Alert tone="info" className="mb-4">
          <b>Week {archive.inProgressWeek}</b> is in progress. Its recap is written when every game is final.{" "}
          <MoreLink href={`/scoring?week=${archive.inProgressWeek}`}>Live Scoring</MoreLink>
        </Alert>
      )}

      {!feature ? (
        season === ctx.season ? (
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
        )
      ) : (
        <>
          <RecapTeaser teaser={recapTeaserData(feature, { season, currentSeason: ctx.season, decimals: d })} />
          <p className="mt-1 text-footnote text-muted">
            {feature.status === "PENDING" ? "Not written yet" : feature.sentAt ? `Emailed ${fmtWhen(feature.sentAt, tz, false)}` : "Web only, not emailed"}
          </p>

          {rest.length > 0 && (
            <SectionBar
              className="mt-6"
              title="Earlier Recaps"
              value={`${rest.length} week${rest.length === 1 ? "" : "s"}`}
              info={
                <p>
                  The journalist writes a recap once every game of a week is final{n.weeklyRecapEnabled ? ` and emails it to the league ${schedule}` : "; automatic recap emails are off"}. {emailed} of{" "}
                  {archive.cards.length} weeks were emailed this season.
                </p>
              }
              infoTitle="About Recaps"
            >
              <ShowMore as="ul" initial={8} className="[&>li+li]:border-t [&>li+li]:border-line">
                {rest.map((card) => {
                  const top = card.high ? teamOf(card.teams, card.high.teamId) : null;
                  const state = card.status === "PENDING" ? "Not written yet" : card.sentAt ? "Emailed" : "Web only";
                  return (
                    <li key={card.week}>
                      <DiscRow
                        href={recapHref(card.week, season, ctx.season)}
                        wrap
                        lead={top ? <RecapLogo team={top} size={40} /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-muted"><Icon name="newsDoc" size={20} /></span>}
                        title={card.headline ?? `Week ${card.week} is final`}
                        sub={`Week ${card.week} · ${state}`}
                        right={card.high ? <NumCol label="High" value={pts(card.high.score, d)} wide /> : undefined}
                      />
                    </li>
                  );
                })}
              </ShowMore>
            </SectionBar>
          )}
          <p className="mt-3 text-footnote text-muted">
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
          </p>
        </>
      )}
    </div>
  );
}
