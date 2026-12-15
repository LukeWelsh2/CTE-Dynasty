// /recaps/[week] — one week's recap (Press Box, reading width): "Week 11 Recap" (a "2025 Season" kicker only for a
// past season), the headline and "Week 11 · Final · Tue, Nov 24", the numbers trio (HIGH, AVERAGE, LOW, each team code
// or the median on its sub-line), the jump chips right under the trio, the story, "Matchup of the Week" as a grey box,
// the "Awards" list and then every module as a ruled section bar (scores, efficiency, top performers, standings and
// odds movement, transactions, next week, injuries); the commissioner's Recap Tools (refresh, preview the email, send)
// and the week navigation close the page. Generated on demand when the week is complete but no recap exists yet.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink, EmptyState, PageFrame, PageHeader, SummaryStrip } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { loadRecapView } from "@/lib/recap/queries";
import type { RecapContent } from "@/lib/recap/types";
import { RecapAdminBar } from "../_components/admin-bar";
import { fmtWhen, pts, recapManager } from "../_components/bits";
import { teamLabel } from "@/lib/manager-label";
import {
  AwardsGrid,
  EfficiencyTable,
  InjuriesToWatch,
  MatchupOfWeek,
  NextWeekPreview,
  PlayoffOddsMovers,
  RecapHeadline,
  RecapStory,
  RecapWeekNav,
  ScoresGrid,
  SectionNav,
  StandingsMovement,
  TopPerformers,
  TransactionsBlock,
} from "../_components/recap-view";

type Params = { week: string };
type Search = { season?: string };

function parseWeek(raw: string): number | null {
  if (!/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= 18 ? n : null;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { week } = await params;
  const w = parseWeek(week);
  return { title: w ? `Week ${w} Recap` : "Recap" };
}

const DAY_NAMES: Record<string, string> = { SUN: "Sunday", MON: "Monday", TUE: "Tuesday", WED: "Wednesday", THU: "Thursday", FRI: "Friday", SAT: "Saturday" };

function hourText(h: number) {
  const hr = ((h + 11) % 12) + 1;
  return `${hr}:00 ${h < 12 ? "AM" : "PM"}`;
}

function dayText(d: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(d);
  }
}

/** The week's high and low scorers (team + score) from the recap's matchups. */
function extremes(c: RecapContent) {
  const sides = c.matchups.flatMap((m) => [m.home, m.away]);
  if (!sides.length) return { high: null, low: null };
  const high = sides.reduce((a, b) => (b.score > a.score ? b : a));
  const low = sides.reduce((a, b) => (b.score < a.score ? b : a));
  return { high: c.teams[high.teamId] ?? null, low: c.teams[low.teamId] ?? null };
}

export default async function RecapWeekPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const [{ week: rawWeek }, sp, ctx] = await Promise.all([params, searchParams, getLeagueContext()]);
  const week = parseWeek(rawWeek);
  if (!week) notFound();
  const seasonParam = sp.season && /^\d{4}$/.test(sp.season) ? Number(sp.season) : null;
  const season = seasonParam ?? ctx.season;
  const { settings } = ctx;
  const tz = settings.general.timezone;
  const view = await loadRecapView(ctx.league.id, season, week);
  const n = settings.notifications;
  const schedule = `${DAY_NAMES[n.weeklyRecapDay] ?? n.weeklyRecapDay}s at ${hourText(n.weeklyRecapHour)}`;

  if (view.state !== "READY") {
    const latest = view.weeks.length ? view.weeks[view.weeks.length - 1] : null;
    const playoffWeek = week >= settings.playoffs.startWeek && week <= lastFantasyWeek(settings) && season === ctx.season;
    return (
      <PageFrame width="reading">
        <PageHeader title={`Week ${week} Recap`} kicker={season !== ctx.season ? `${season} Season` : undefined} />
        {view.state === "NOT_FINAL" ? (
          <EmptyState title={view.started ? `Week ${week} Is Still Being Played` : `Week ${week} Hasn't Kicked Off`} icon={<Icon name="clock" size={32} />}>
            The recap is written once every Week {week} matchup is final{n.weeklyRecapEnabled ? `, and emailed to the league ${schedule}` : ""}.
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <ButtonLink href={`/scoring?week=${week}`} size="sm">
                {view.started ? "Live Scoreboard" : "Week Preview"}
              </ButtonLink>
              {latest && (
                <ButtonLink href={`/recaps/${latest}?season=${season}`} size="sm" variant="secondary">
                  Week {latest} Recap
                </ButtonLink>
              )}
            </div>
          </EmptyState>
        ) : view.state === "NO_MATCHUPS" ? (
          <EmptyState title={playoffWeek ? `Week ${week} Is a Playoff Week` : `No Week ${week} Matchups`} icon={<Icon name="clock" size={32} />}>
            {playoffWeek
              ? `Week ${week} playoff matchups are set once the bracket reaches that round. Its recap follows when every game is final.`
              : `There are no matchups scheduled for Week ${week} of the ${season} season.`}
            <div className="mt-4">
              <ButtonLink href={`/recaps?season=${season}`} size="sm" variant="secondary">
                All Recaps
              </ButtonLink>
            </div>
          </EmptyState>
        ) : (
          <EmptyState title="The Recap Couldn't Be Written" icon={<Icon name="warn" size={32} />}>
            {view.message}
          </EmptyState>
        )}
      </PageFrame>
    );
  }

  // times always render in the league's current timezone (settings.general.timezone)
  const c = { ...view.content, timezone: tz };
  const idx = view.weeks.indexOf(week);
  const prev = idx > 0 ? view.weeks[idx - 1] : (view.weeks.filter((w) => w < week).pop() ?? null);
  const next = idx >= 0 && idx < view.weeks.length - 1 ? view.weeks[idx + 1] : (view.weeks.find((w) => w > week) ?? null);
  const myTeamId = ctx.myTeam?.id ?? null;
  const [recipients, lastGame] = await Promise.all([
    ctx.isCommish ? db.leagueMember.count({ where: { leagueId: ctx.league.id } }) : Promise.resolve(0),
    db.nflGame.findFirst({ where: { season, week, seasonType: "REG" }, orderBy: { startTime: "desc" }, select: { startTime: true } }),
  ]);
  // the email preview's team picker: "Avery - Gridiron Gang" (<option> text), in team-name order
  const teamList = Object.values(c.teams)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ id: t.id, name: teamLabel(t.name, recapManager(t)) }));
  // the recap goes up the day after the week's last game; without the NFL schedule, the day it was written
  const finalDay = lastGame ? dayText(new Date(lastGame.startTime.getTime() + 86_400_000), tz) : dayText(new Date(c.generatedAt), tz);
  const meta = `${c.weekLabel} · Final · ${finalDay}`;
  const { high, low } = extremes(c);

  return (
    <PageFrame width="reading">
      <PageHeader title={`Week ${week} Recap`} kicker={season !== ctx.season ? `${season} Season` : undefined} />
      <RecapHeadline c={c} meta={meta} />
      {/* the team codes and the median sit on the figures' sub-lines (the full names in each title) */}
      <SummaryStrip
        className="mb-4"
        items={[
          {
            label: "High",
            value: pts(c.stats.highScore, c.decimals),
            sub: high?.abbrev,
            title: high ? `High score: ${teamLabel(high.name, recapManager(high))}, ${pts(c.stats.highScore, c.decimals)}` : undefined,
          },
          { label: "Average", value: pts(c.stats.average, c.decimals), sub: `Median ${pts(c.stats.median, c.decimals)}`, title: `Median ${pts(c.stats.median, c.decimals)}` },
          {
            label: "Low",
            value: pts(c.stats.lowScore, c.decimals),
            sub: low?.abbrev,
            title: low ? `Low score: ${teamLabel(low.name, recapManager(low))}, ${pts(c.stats.lowScore, c.decimals)}` : undefined,
          },
        ]}
      />
      <SectionNav c={c} />
      <RecapStory c={c} />
      <MatchupOfWeek c={c} myTeamId={myTeamId} />
      <AwardsGrid c={c} isCommish={ctx.isCommish} />
      <ScoresGrid c={c} myTeamId={myTeamId} />
      <EfficiencyTable c={c} myTeamId={myTeamId} />
      <TopPerformers c={c} />
      <StandingsMovement c={c} myTeamId={myTeamId} />
      <PlayoffOddsMovers c={c} />
      <TransactionsBlock c={c} />
      <NextWeekPreview c={c} myTeamId={myTeamId} />
      <InjuriesToWatch c={c} myTeamId={myTeamId} />
      {ctx.isCommish && (
        <RecapAdminBar
          season={season}
          week={week}
          sentAt={view.recap.sentAt ? fmtWhen(view.recap.sentAt, tz) : null}
          generatedAt={fmtWhen(c.generatedAt, tz)}
          teams={teamList}
          recipients={recipients}
          recapEnabled={n.weeklyRecapEnabled}
          scheduleText={schedule}
        />
      )}
      <RecapWeekNav c={c} sentAt={view.recap.sentAt} prev={prev} next={next} />
    </PageFrame>
  );
}
