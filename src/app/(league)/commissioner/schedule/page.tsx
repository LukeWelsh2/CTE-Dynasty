// Commissioner › Schedule — "Edit this week's games and scores". Title + CommishNav → the week chips (the page's one
// week indicator: the selected chip says the week, a dot marks the league's week) → the selected week's Games (bar
// value: Recalculate) → Score Adjustments (bar value: the stat-correction window; one empty line when there are none)
// → a pointer row to the one League Week control on Season → Regenerate Schedule (full powers) → the Season Grid.
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { BarTotal, chipClass, MoreLink, PageHeader, Panel, TeamName } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { ActionButton } from "@/components/ui/client";
import { AdjustmentForm, RegenerateForm, WeekEditor, type WeekRow } from "@/components/commissioner/schedule-tools";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { deleteScoreAdjustment, recalculateWeek } from "@/lib/commissioner/schedule-actions";
import { lastRegularWeek } from "@/lib/commissioner/settings-validate";
import { hasFullPowers } from "@/lib/commissioner/server";
import { fmtDateTime } from "@/lib/commissioner/time";
import { statCorrectionCutoff } from "@/lib/commissioner/stat-corrections";
import { cn } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/schedule"];
export const metadata: Metadata = { title: PAGE.title };

const GENERATOR: Record<string, string> = { ROUND_ROBIN: "round-robin", DIVISION_WEIGHTED: "division-weighted", MANUAL: "round-robin starting" };

export default async function CommissionerSchedulePage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await requireCommissioner();
  const { league, settings, season } = ctx;
  const tz = settings.general.timezone;
  const sp = await searchParams;
  const maxWeek = lastFantasyWeek(settings);
  const week = Math.min(maxWeek, Math.max(1, Number(sp.week) || ctx.week));
  const firstWeek = settings.general.firstWeek;
  const lastReg = lastRegularWeek(settings);

  const [teams, matchups, adjustments, kickoff] = await Promise.all([
    db.team.findMany({ where: { leagueId: league.id }, orderBy: { name: "asc" }, select: { id: true, name: true, abbrev: true } }),
    db.matchup.findMany({ where: { leagueId: league.id, season }, orderBy: [{ week: "asc" }, { id: "asc" }] }),
    db.scoreAdjustment.findMany({ where: { leagueId: league.id, season }, include: { team: { select: { name: true, abbrev: true } } }, orderBy: [{ week: "desc" }, { createdAt: "desc" }] }),
    db.nflGame.aggregate({ where: { season, week, seasonType: "REG" }, _max: { startTime: true } }),
  ]);
  // settings.general.statCorrectionDay / statCorrectionHour: when late stat corrections stop changing results
  const lastKickoff = kickoff._max.startTime;
  const correctionCutoff = lastKickoff ? statCorrectionCutoff(lastKickoff, settings) : null;
  const correctionsClosed = !!correctionCutoff && Date.now() >= correctionCutoff.getTime();
  const correctionLine = correctionCutoff ? `Week ${week} stat corrections ${correctionsClosed ? "closed" : "change results until"} ${fmtDateTime(correctionCutoff, tz)}` : null;
  const abbrev = new Map(teams.map((t) => [t.id, t.abbrev]));
  const weekMatchups = matchups.filter((m) => m.week === week);
  const regular: WeekRow[] = weekMatchups.filter((m) => !m.isPlayoff).map((m) => ({ id: m.id, homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, label: m.label, status: m.status, homeScore: m.homeScore, awayScore: m.awayScore }));
  const playoff = weekMatchups.filter((m) => m.isPlayoff);
  const weeksWithGames = new Set(matchups.map((m) => m.week));
  const playedThrough = Math.max(0, ...matchups.filter((m) => !m.isPlayoff && m.status !== "UPCOMING").map((m) => m.week));
  const pastLocked = week < ctx.week && !settings.commissioner.canEditPastScores;
  const canFull = hasFullPowers(ctx);
  const canRemove = (w: number) => settings.commissioner.canEditPastScores || w >= ctx.week;
  const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;

  // season grid: team -> week -> opponent
  const grid = new Map<string, Map<number, string>>();
  for (const t of teams) grid.set(t.id, new Map());
  for (const m of matchups.filter((x) => !x.isPlayoff && x.week <= lastReg)) {
    if (m.homeTeamId) grid.get(m.homeTeamId)?.set(m.week, m.awayTeamId ? `${abbrev.get(m.awayTeamId)}` : "BYE");
    if (m.awayTeamId) grid.get(m.awayTeamId)?.set(m.week, m.homeTeamId ? `@${abbrev.get(m.homeTeamId)}` : "BYE");
  }
  const regWeeks = Array.from({ length: lastReg - firstWeek + 1 }, (_, i) => firstWeek + i);

  const games = (
    <Panel
      variant="bar"
      title="Games"
      subtitle={week > lastReg ? (playoff.length ? "Playoff week: the bracket games are managed on Season." : undefined) : pastLocked ? "A past week: locked by the league rules (Settings › Commissioner)." : undefined}
      info={
        <>
          <p>Change opponents, add or remove games. Saving recalculates the week.</p>
          {correctionLine && <p>{correctionLine} (Settings › General). Recalculate re-scores the week from the latest stats.</p>}
        </>
      }
      actions={
        weekMatchups.length > 0 && !pastLocked ? (
          <ActionButton
            action={recalculateWeek.bind(null, { week })}
            size="sm"
            variant="secondary"
            confirm={correctionsClosed ? `Week ${week}'s stat-correction cutoff has passed, so late corrections normally don't change results. Recalculate anyway (commissioner override)?` : undefined}
          >
            Recalculate
          </ActionButton>
        ) : undefined
      }
    >
      {week <= lastReg || regular.length ? <WeekEditor key={`${week}-${regular.map((r) => `${r.id}:${r.homeTeamId}:${r.awayTeamId}`).join()}`} week={week} rows={regular} teams={teams} editable={!pastLocked} /> : null}
      {playoff.length > 0 && (
        <div className={cn(regular.length > 0 && "mt-4")}>
          <h3 className="eyebrow pb-1 pt-2">Playoff Games</h3>
          <ul className="divide-y divide-line">
            {playoff.map((m) => (
              <li key={m.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-headline text-ink">
                    {m.awayTeamId ? abbrev.get(m.awayTeamId) : "TBD"} @ {m.homeTeamId ? abbrev.get(m.homeTeamId) : "TBD"}
                  </span>
                  {m.label && <span className="block truncate text-footnote text-muted">{m.label}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="numeral block text-headline text-ink">
                    {m.awayScore.toFixed(2)}–{m.homeScore.toFixed(2)}
                  </span>
                  <span className="block text-footnote text-muted">{m.status === "FINAL" ? "Final" : m.status === "LIVE" ? "Live" : "Upcoming"}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!weekMatchups.length && week > lastReg && (
        <p className="py-3 text-callout text-muted">
          The Week {week} bracket isn&apos;t set yet (
          <Link href="/commissioner/season" className="link">
            Season
          </Link>
          ).
        </p>
      )}
    </Panel>
  );

  const adjustmentsPanel = (
    <Panel
      variant="bar"
      id="adjust"
      title="Score Adjustments"
      info={
        <>
          <p>Add or remove points for a team in a week (stat corrections after the cutoff, penalties). Every change recalculates that week.</p>
          {correctionLine && <p>{correctionLine}.</p>}
          <p>
            {adjustments.length} adjustment{adjustments.length === 1 ? "" : "s"} this season.
          </p>
        </>
      }
      actions={
        correctionCutoff ? (
          <span title={correctionLine ?? undefined}>
            <BarTotal
              label="Corrections"
              value={<span className={cn(!correctionsClosed && "text-win")}>{correctionsClosed ? "Closed" : "Open"}</span>}
              second={{ label: correctionsClosed ? "Since" : "Until", value: fmtDateTime(correctionCutoff, tz, { dateOnly: true }), className: "max-sm:hidden" }}
            />
          </span>
        ) : undefined
      }
    >
      <div className="pb-4 pt-3">
        <AdjustmentForm teams={teams} defaultWeek={week} maxWeek={maxWeek} minWeek={settings.commissioner.canEditPastScores ? 1 : ctx.week} />
      </div>
      {adjustments.length ? (
        <>
          <ul className="divide-y divide-line border-t border-line md:hidden">
            {adjustments.map((a) => (
              <li key={a.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <TeamName team={{ id: a.teamId, name: a.team.name }} className="block truncate text-headline text-ink" />
                  <span className="block truncate text-footnote text-muted">
                    Week {a.week} · {a.reason}
                  </span>
                </span>
                <span className={cn("numeral shrink-0 text-headline", a.points > 0 ? "text-win" : "text-loss")}>{signed(a.points)}</span>
                {canRemove(a.week) && (
                  <ActionButton action={deleteScoreAdjustment.bind(null, { id: a.id })} confirm={`Remove this ${a.points > 0 ? "+" : ""}${a.points} adjustment and recalculate Week ${a.week}?`} size="sm" variant="ghost">
                    Remove
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto border-t border-line md:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Week</th>
                  <th>Team</th>
                  <th className="num">Points</th>
                  <th>Reason</th>
                  <th>Added</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <tr key={a.id}>
                    <td>Week {a.week}</td>
                    <td className="whitespace-nowrap font-semibold">
                      <TeamName team={{ id: a.teamId, name: a.team.name }} wrap />
                    </td>
                    <td className={cn("num font-semibold", a.points > 0 ? "text-win" : "text-loss")}>{signed(a.points)}</td>
                    <td className="text-footnote">{a.reason}</td>
                    <td className="whitespace-nowrap text-footnote text-muted">{fmtDateTime(a.createdAt, tz, { dateOnly: true })}</td>
                    <td className="text-right">
                      {canRemove(a.week) && (
                        <ActionButton action={deleteScoreAdjustment.bind(null, { id: a.id })} confirm={`Remove this ${a.points > 0 ? "+" : ""}${a.points} adjustment and recalculate Week ${a.week}?`} size="xs" variant="ghost">
                          Remove
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="border-t border-line py-3 text-callout text-muted">No score adjustments this season.</p>
      )}
    </Panel>
  );

  // the league-week pin lives on Season (its one control); here a compact pointer row says where the league is
  const weekPointer = (
    <Link
      href="/commissioner/season#week"
      className="flex min-h-12 items-center gap-3 border-y border-line py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
    >
      <span className="min-w-0 flex-1 truncate text-callout text-muted">
        <b className="font-semibold text-ink">League Week {ctx.week}</b> · {league.weekOverride ? "Pinned" : "Follows the NFL"}
      </span>
      <span className="shrink-0 text-callout text-accent">Change on Season ›</span>
    </Link>
  );

  const regenerate = canFull ? (
    <Panel
      variant="bar"
      title="Regenerate Schedule"
      info={
        <p>
          Builds a new {GENERATOR[settings.matchups.scheduleType] ?? "round-robin"} schedule from the current settings and team list. Weeks before the start week are kept. Generator settings live in{" "}
          <Link href="/commissioner/settings?tab=matchups" className="link">
            Settings › Matchups
          </Link>
          .
        </p>
      }
    >
      <div className="pt-2">
        <RegenerateForm firstWeek={firstWeek} lastWeek={lastReg} playedThrough={playedThrough} generatorLabel={GENERATOR[settings.matchups.scheduleType] ?? "round-robin"} />
      </div>
    </Panel>
  ) : null;

  return (
    <div>
      <PageHeader
        title={PAGE.title}
        kicker={`${season} · Weeks ${firstWeek}–${lastReg} · Playoffs ${settings.playoffs.startWeek}–${maxWeek}`}
        actions={<MoreLink href="/schedule">League Schedule</MoreLink>}
        nav={<CommishNav active="/commissioner/schedule" />}
      />

      {/* week picker: scrolls sideways, the selected week stays in view; a dot marks the league's week */}
      <ScrollRow as="nav" aria-label="Week" className="-mx-4 mb-6 gap-1.5 px-4 pb-0.5 sm:mx-0 sm:px-0">
        {Array.from({ length: maxWeek }, (_, i) => i + 1).map((w) => (
          <Link
            key={w}
            href={`/commissioner/schedule?week=${w}`}
            scroll={false}
            aria-current={w === week ? "page" : undefined}
            aria-label={`Week ${w}${w === ctx.week ? " (league week)" : ""}${w > lastReg ? " (playoffs)" : ""}${!weeksWithGames.has(w) ? " (no games yet)" : ""}`}
            className={cn(chipClass(w === week, "md", "relative min-w-11 px-0 tabular-nums"), !weeksWithGames.has(w) && w !== week && "text-muted")}
          >
            {w}
            {w === ctx.week && <span className={cn("absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full", w === week ? "bg-white" : "bg-accent")} aria-hidden />}
          </Link>
        ))}
      </ScrollRow>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-3">
        <div className="min-w-0 space-y-8 xl:col-span-2">
          {games}
          {adjustmentsPanel}
        </div>
        <div className="min-w-0 space-y-8">
          {weekPointer}
          {regenerate}
        </div>
      </div>

      <Panel variant="bar" title="Season Grid" subtitle="Regular-season opponents · @ = away" className="mt-8">
        <div className="scroll-thin overflow-x-auto">
          <table className="tbl tbl-compact text-footnote">
            <thead>
              <tr>
                <th className="tbl-sticky">Team</th>
                {regWeeks.map((w) => (
                  <th key={w} className={cn("!text-center", w === ctx.week && "!text-accent")}>
                    <Link href={`/commissioner/schedule?week=${w}`} aria-label={`Week ${w}`} className="inline-flex min-h-6 min-w-6 items-center justify-center hover:underline">
                      {w}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t.id}>
                  <td className="tbl-sticky whitespace-nowrap font-semibold">{t.abbrev}</td>
                  {regWeeks.map((w) => {
                    const opp = grid.get(t.id)?.get(w);
                    return (
                      <td key={w} className={cn("whitespace-nowrap text-center", w === week && "bg-sunken", !opp && "text-loss", opp === "BYE" && "text-muted")}>
                        {opp ?? "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
