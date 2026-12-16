// Manager profile + in-depth stats. Main question: "Who is this manager and how good are they?"
// Summary: season record · points for · all-time record (only once there is more than one season: I-096) · titles.
// A chip row jumps to each section. Primary: this season (weekly scoring vs the league average, against / win % /
// all-play / luck; the high and low weeks live in Best and Worst Weeks). Secondary (cut down, details behind a tap):
// lineup efficiency (week by week collapsed), head-to-head (5 + more; phones expand a row for PF / PA / playoffs /
// streak / last meeting), season by season, best and worst weeks, moves and trades (all-time totals), salary by
// position. Rail: about, team, all-time. Every section is a ruled section head over flat rows. While the manager has
// one season, the record shows once (the KPI). An open team reads as its name with an OPEN TEAM tag (I-173).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Mail, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext, getLeagueContextOrNull } from "@/lib/league";
import { NFL_TEAM_BY_ABBR } from "@/lib/nfl/teams";
import { identityFor, loadLeagueHistory, managerStats, seasonFirstName } from "@/lib/stats/load";
import { gameWeekLabel, type GameRow } from "@/lib/stats/manager-stats";
import { socialLinks } from "@/lib/profiles/schema";
import {
  Avatar,
  Badge,
  BarTotal,
  ButtonLink,
  Collapsible,
  EmptyState,
  GreyBox,
  Meter,
  MoreLink,
  NflLogo,
  PageFrame,
  PageHeader,
  RankBar,
  RankList,
  SectionBar,
  SeeAll,
  StatGrid,
  StatRow,
  SummaryStrip,
  TeamLogo,
  TeamName,
} from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ShowMore } from "@/components/ui/client";
import { PosPill, YouTag } from "@/components/ui/fantasy";
import { DiscRow, ExpandRow, ManagerChip, ManagerName, NumCol, ResultPill, SectionNav, pct3, signed } from "@/components/community/bits";
import { FallbackImg } from "@/components/ui/league-mark";
import { RichText } from "@/components/community/rich-text";
import { DmButton } from "@/components/community/dm-button";
import { WeeklyScoresChart } from "@/components/community/manager-charts";
import { cn, fmtMoney, fmtPct, fmtPts, ordinal, record } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ userId: string }> }): Promise<Metadata> {
  const { userId } = await params;
  const ctx = await getLeagueContextOrNull();
  // only a member or team owner of the viewer's league: never reveal another league's manager in the tab title
  const u = ctx
    ? await db.user.findFirst({ where: { id: userId, OR: [{ memberships: { some: { leagueId: ctx.league.id } } }, { teams: { some: { leagueId: ctx.league.id } } }] }, select: { name: true, profile: { select: { displayName: true } } } })
    : null;
  return { title: u ? `${u.profile?.displayName || u.name} — Manager` : "Manager" };
}

export default async function ManagerProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const ctx = await getLeagueContext();
  const { season, settings } = ctx;
  const [user, member, stats, history] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, include: { profile: true } }),
    db.leagueMember.findUnique({ where: { leagueId_userId: { leagueId: ctx.league.id, userId } } }),
    managerStats(ctx, userId),
    loadLeagueHistory(ctx.league.id, season),
  ]);
  if (!user || !stats) notFound();
  const p = user.profile;
  const name = p?.displayName?.trim() || user.name;
  const me = userId === ctx.user.id;
  const team = stats.identity.team;
  const nfl = p?.favoriteNflTeam ? NFL_TEAM_BY_ABBR[p.favoriteNflTeam] : null;
  const socials = socialLinks(p?.socials);
  const tz = settings.general.timezone;
  const memberSince = member?.joinedAt ?? user.createdAt;
  const teamName = (id: string) => history.teamById.get(id)?.name ?? "Unknown";
  // an opponent in a game line: the team with that game's manager's first name (§4.4); this manager's own team carries
  // none on this page (the page is about its manager)
  const oppOf = (g: Pick<GameRow, "oppTeamId" | "oppOwnerKey">) => {
    const t = history.teamById.get(g.oppTeamId);
    return { name: t?.name ?? "Unknown", first: t ? identityFor(history, g.oppOwnerKey).firstName : null };
  };
  const s = stats.standing;
  const played = stats.current.games > 0;
  const roleLabel = member?.role === "COMMISSIONER" ? "Commissioner" : member?.role === "CO_COMMISSIONER" ? "Co-commissioner" : null;

  // player names for "best player left on the bench" hints
  const missedIds = [...new Set(stats.efficiency?.weeks.flatMap((w) => w.missed.slice(0, 1).map((x) => x.playerId)) ?? [])];
  const missedPlayers = missedIds.length ? await db.player.findMany({ where: { id: { in: missedIds } }, select: { id: true, fullName: true, position: true } }) : [];
  const playerById = new Map(missedPlayers.map((x) => [x.id, x]));

  const weekly = stats.weekly.map((w) => ({
    week: w.week,
    pts: w.pts,
    leagueAvg: w.leagueAvg,
    opp: w.opp,
    oppName: teamName(w.oppTeamId),
    oppFirst: history.teamById.has(w.oppTeamId) ? seasonFirstName(history, w.oppTeamId, w.season) : null,
    result: w.result,
    isPlayoff: w.isPlayoff,
  }));
  const beatAvg = stats.weekly.filter((w) => w.pts > w.leagueAvg).length;
  const trophy = settings.general.championTrophyName || "Championship";
  const champSeasons = stats.finishes.filter((f) => f.champion).map((f) => f.season);
  const since = memberSince.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: tz });
  const division = s?.team.division ? (settings.general.divisions.find((d) => d.id === s.team.division)?.name ?? s.team.division) : null;
  const teamMotto = team ? history.teamById.get(team.id)?.motto : null;

  const sections = [
    { id: "season", label: `${season} Season` },
    { id: "lineups", label: "Lineups" },
    { id: "h2h", label: "Head-to-Head" },
    { id: "history", label: "Seasons" },
    { id: "weeks", label: "Best and Worst" },
    { id: "moves", label: "Moves" },
    { id: "salary", label: "Salary" },
    { id: "about", label: "About" },
  ];

  const eff = stats.efficiency;
  const salary = stats.salary;
  const topSalary = salary ? Math.max(1, ...salary.slices.map((x) => x.salary)) : 1;

  const FLAT = "[&>li+li]:border-t [&>li+li]:border-line";
  const fab = settings.waivers.type === "FAB";
  // one season so far: the all-time numbers are this season's, so the record shows once (the KPI)
  const oneSeason = stats.finishes.length <= 1;
  const moveTotal = stats.moves.adds + stats.moves.waivers + stats.moves.drops + stats.moves.trades;
  const inSeason = (n: number) => (oneSeason ? undefined : `${n} in ${season}`);

  return (
    <PageFrame>
      {/* ── Identity ── */}
      {p?.coverUrl && (
        // the manager's own cover photo (user content), kept as a thin band; a lost upload shows nothing
        <FallbackImg src={p.coverUrl} alt="" className="mb-4 h-24 w-full rounded-card object-cover sm:h-32" fallback={null} />
      )}
      <div className="flex items-center gap-4">
        <Avatar name={name} src={user.avatarUrl} size={64} />
        <PageHeader title={name} shortTitle={name} className="mb-0 min-w-0 flex-1 sm:mb-0" />
      </div>
      <div className="mt-2">
        {team ? (
          <Link href={`/teams/${team.id}`} className="flex min-h-8 min-w-0 items-center gap-1.5 text-subhead font-bold text-ink [@media(hover:hover)]:hover:underline" title={team.name}>
            <TeamLogo team={team} size={20} round className="shrink-0" /> <span className="truncate">{team.name}</span>
            {me && <YouTag />}
          </Link>
        ) : (
          !member && (
            <Badge variant="status" tone="faint">
              Former Manager
            </Badge>
          )
        )}
        <p className="text-footnote text-muted">{[roleLabel, name !== user.name ? user.name : null, p?.managerStyle, `Since ${since}`].filter(Boolean).join(" · ")}</p>
        {p?.motto && <p className="mt-2 max-w-[70ch] text-body text-article">“{p.motto}”</p>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {me ? (
          <ButtonLink href="/settings/profile" size="sm" variant="secondary">
            Edit Profile
          </ButtonLink>
        ) : (
          member && <DmButton userId={userId} size="sm" variant="primary" />
        )}
        {team && (
          <ButtonLink href={me ? "/team" : `/teams/${team.id}`} size="sm" variant="secondary">
            Roster
          </ButtonLink>
        )}
        {team && !me && member && (
          <ButtonLink href={`/trades/new?team=${team.id}`} size="sm" variant="secondary">
            Trade
          </ButtonLink>
        )}
      </div>

      {/* ── Summary ── */}
      <SummaryStrip
        className="mt-6"
        items={[
          {
            label: oneSeason ? "Record" : `${season}`,
            value: s ? record(s.wins, s.losses, s.ties) : "—",
            sub: s && played ? `${ordinal(s.rank)} of ${history.teams.length}` : "No games yet",
            title: s && played ? `${season} record · ${ordinal(s.rank)} of ${history.teams.length}${s.streak ? ` · streak ${s.streak}` : ""}` : undefined,
          },
          {
            label: "Points",
            value: played ? fmtPts(stats.current.pf, 0) : "—",
            sub: played ? `${fmtPts(stats.current.avgPf, 1)}/wk` : undefined,
            title: played ? `Points for this season: ${fmtPts(stats.current.pf, 1)}` : undefined,
          },
          ...(oneSeason
            ? []
            : [
                {
                  label: "All-Time",
                  value: record(stats.allTime.regular.wins, stats.allTime.regular.losses, stats.allTime.regular.ties),
                  sub: pct3(stats.allTime.regular.pct),
                  title: "All-time regular-season record",
                },
              ]),
          {
            label: "Titles",
            value: (
              <span className="inline-flex items-center gap-1">
                {champSeasons.length > 0 && <Icon name="trophy" size={17} className="text-gold" />}
                {stats.allTime.championships}
              </span>
            ),
            sub: `${stats.allTime.playoffApps} playoff${stats.allTime.playoffApps === 1 ? "" : "s"}`,
            title: `${stats.allTime.championships} × ${trophy} · ${stats.allTime.playoffApps} playoff trip${stats.allTime.playoffApps === 1 ? "" : "s"} · ${stats.allTime.regular.seasons} season${stats.allTime.regular.seasons === 1 ? "" : "s"}`,
          },
        ]}
      />

      <SectionNav items={sections} className="mt-4" />

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {/* ── This season ── */}
          <SectionBar
            id="season"
            title={`${season} Season`}
            value={played ? <BarTotal label="Beat Avg" value={`${beatAvg} of ${stats.weekly.length}`} /> : undefined}
            infoTitle="About This Season"
            info={
              <div className="space-y-2">
                <p>Weekly score against the league&apos;s average score that week. Dots show wins (green) and losses (red).</p>
                <p>
                  <b>All-play</b>: the record if this team had played every other team every week. <b>Luck</b>: actual wins minus all-play expected wins — positive
                  means more wins than the scores deserved.
                </p>
              </div>
            }
          >
            {weekly.length ? (
              <div className="pt-3">
                <WeeklyScoresChart data={weekly} teamLabel={team?.name ?? name} />
                {/* the high and low weeks are Best and Worst Weeks' first rows */}
                <StatGrid
                  className="mt-4 sm:grid-cols-4"
                  cols={2}
                  items={[
                    { label: "Against", value: fmtPts(stats.current.pa, 1), sub: `${fmtPts(stats.current.avgPa, 1)} / wk` },
                    { label: "Win %", value: pct3(stats.current.pct), sub: s?.streak ? `Streak ${s.streak}` : "Head-to-head" },
                    {
                      label: "All-Play",
                      value: stats.allPlayRow ? record(stats.allPlayRow.wins, stats.allPlayRow.losses, stats.allPlayRow.ties) : "—",
                      sub: stats.allPlayRow ? `${pct3(stats.allPlayRow.pct)} · ${stats.allPlayRow.expectedWins.toFixed(1)} exp. wins` : undefined,
                    },
                    {
                      label: "Luck",
                      value: stats.luck ? signed(stats.luck.value, 1) : "—",
                      tone: stats.luck ? (stats.luck.value > 0.5 ? "good" : stats.luck.value < -0.5 ? "bad" : undefined) : undefined,
                      sub: stats.luck ? luckRankLabel(stats.luck) : undefined,
                    },
                  ]}
                />
              </div>
            ) : (
              <EmptyState variant="row" title="No Completed Games Yet" icon={<Icon name="clock" />}>
                Weekly scoring appears once Week {settings.general.firstWeek} is final.
              </EmptyState>
            )}
          </SectionBar>

          {/* ── Lineup efficiency ── */}
          <SectionBar
            id="lineups"
            title="Lineup Efficiency"
            value={eff ? <BarTotal label="Rank" value={`${ordinal(eff.rank)} of ${eff.of}`} /> : undefined}
            infoTitle="About Lineup Efficiency"
            info={
              <>
                <p>Points started vs the best possible lineup from that week&apos;s roster (actual points). 100% = a perfect lineup.</p>
                {/* two engines, two measures (FF-22): say which one this is */}
                <p>Each week&apos;s roster is rebuilt from the transaction log (adds, drops, trades, IR and taxi moves), so it counts the players who were there that week. Team Insights uses today&apos;s roster, so its figure can differ slightly.</p>
              </>
            }
          >
            {eff ? (
              <div className="pt-3">
                <Meter
                  value={eff.summary.efficiency}
                  max={1}
                  size="md"
                  tone={eff.summary.efficiency >= 0.9 ? "good" : eff.summary.efficiency >= 0.75 ? "brand" : "warn"}
                  caption="Season efficiency"
                  valueText={fmtPct(eff.summary.efficiency, 1)}
                />
                {/* the rank is the bar's value ("Rank 6th of 12"), so no Rank tile under it (FF-14) */}
                <StatGrid
                  className="mt-4"
                  cols={2}
                  items={[
                    { label: "On Bench", value: fmtPts(eff.summary.benchLeft, 1), sub: "pts left" },
                    { label: "Perfect", value: String(eff.summary.perfectWeeks), sub: `of ${eff.weeks.length} weeks` },
                  ]}
                />
                <div className="mt-3 border-t border-line">
                  <Collapsible summary="Week by Week" meta={`${eff.weeks.length} weeks`}>
                    <ul className={FLAT}>
                      {eff.weeks.map((w) => {
                        const miss = w.missed[0];
                        const pl = miss ? playerById.get(miss.playerId) : undefined;
                        return (
                          <li key={w.week} className="py-2">
                            <div className="flex items-center gap-3">
                              <span className="numeral w-11 shrink-0 text-headline">Wk {w.week}</span>
                              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-meter" aria-hidden>
                                <span
                                  className={cn("block h-full rounded-full", w.efficiency >= 0.9 ? "bg-win-bar" : w.efficiency >= 0.75 ? "bg-brand-600 dark:bg-brand-400" : "bg-warn")}
                                  style={{ width: `${Math.round(w.efficiency * 100)}%` }}
                                />
                              </span>
                              <span className="numeral w-11 shrink-0 text-right text-headline">{fmtPct(w.efficiency, 0)}</span>
                            </div>
                            <p className="ml-14 mt-0.5 truncate text-footnote text-muted">
                              <span className="numeral">
                                {fmtPts(w.actual)} of {fmtPts(w.optimal)} · <span className={cn(w.benchLeft > 25 && "font-bold text-loss")}>{fmtPts(w.benchLeft, 1)} on bench</span>
                              </span>
                              {pl && miss ? (
                                <>
                                  {" · "}
                                  <Link href={`/players/${pl.id}`} className="text-brand-600 [@media(hover:hover)]:hover:underline dark:text-brand-400">
                                    {pl.fullName}
                                  </Link>{" "}
                                  ({pl.position}, {fmtPts(miss.points, 1)})
                                </>
                              ) : (
                                " · Perfect lineup"
                              )}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </Collapsible>
                </div>
              </div>
            ) : (
              <EmptyState variant="row" title="No Completed Weeks Yet" icon={<Icon name="clock" />}>
                Efficiency is measured after each week is final.
              </EmptyState>
            )}
          </SectionBar>

          {/* ── Head-to-head ── */}
          <SectionBar id="h2h" title="Head-to-Head" value={<BarTotal label="Opponents" value={stats.h2h.length} />} info="Every game against each manager, all seasons, playoffs included." infoTitle="About Head-to-Head">
            {stats.h2h.length ? (
              <>
                {/* phones: record + avg margin; tap a row for the rest */}
                <div className="md:hidden">
                  <ShowMore as="ul" initial={5} className={FLAT}>
                    {stats.h2h.map((r) => (
                      <ExpandRow
                        key={r.oppKey}
                        summary={
                          <>
                            <Avatar name={r.opp.name} src={r.opp.avatarUrl} size={40} />
                            <span className="min-w-0 flex-1">
                              <ManagerName m={r.opp} className="block truncate text-subhead font-bold text-ink" />
                              {/* an open team (no manager) is named once, with its tag under it */}
                              {r.opp.team && <span className="block truncate text-footnote text-muted">{r.opp.userId ? r.opp.team.name : <span className="t-label">Open Team</span>}</span>}
                            </span>
                            <NumCol label="Record" value={record(r.wins, r.losses, r.ties)} />
                            <NumCol label="Margin" value={signed(r.avgMargin, 1)} tone={r.avgMargin > 0 ? "win" : r.avgMargin < 0 ? "loss" : "muted"} />
                          </>
                        }
                      >
                        <StatGrid
                          cols={3}
                          items={[
                            { label: "Win %", value: pct3(r.pct), tone: r.pct > 0.5 ? "good" : r.pct < 0.5 ? "bad" : undefined },
                            { label: "PF", value: fmtPts(r.pf, 1) },
                            { label: "PA", value: fmtPts(r.pa, 1) },
                            { label: "Playoffs", value: r.playoffWins + r.playoffLosses ? record(r.playoffWins, r.playoffLosses) : "—" },
                            { label: "Streak", value: r.streak || "—" },
                          ]}
                        />
                        {r.last && (
                          <p className="mt-3 flex items-center gap-1.5 text-footnote text-muted">
                            <span className="font-voice text-label uppercase">Last</span>
                            <ResultPill result={r.last.result} />
                            <span className="numeral font-bold text-ink">
                              {fmtPts(r.last.pf, 1)}–{fmtPts(r.last.pa, 1)}
                            </span>
                            · {r.last.season} {gameWeekLabel(r.last)}
                          </p>
                        )}
                        {r.opp.userId && (
                          <div className="mt-2">
                            <MoreLink href={`/managers/${r.opp.userId}`}>Profile</MoreLink>
                          </div>
                        )}
                      </ExpandRow>
                    ))}
                  </ShowMore>
                </div>
                {/* tablet / desktop: the full table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th>Opponent</th>
                        <th className="num">Record</th>
                        <th className="num">Win %</th>
                        <th className="num">PF</th>
                        <th className="num">PA</th>
                        <th className="num">Avg Margin</th>
                        <th className="num">Playoffs</th>
                        <th>Streak</th>
                        <th className="hidden lg:table-cell">Last Meeting</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.h2h.map((r) => (
                        <tr key={r.oppKey}>
                          <td className="min-w-[180px]">
                            <ManagerChip m={r.opp} size={24} />
                          </td>
                          <td className="num font-bold">{record(r.wins, r.losses, r.ties)}</td>
                          <td className={cn("num", r.pct > 0.5 ? "text-win" : r.pct < 0.5 ? "text-loss" : "")}>{pct3(r.pct)}</td>
                          <td className="num">{fmtPts(r.pf, 1)}</td>
                          <td className="num">{fmtPts(r.pa, 1)}</td>
                          <td className={cn("num", r.avgMargin > 0 ? "text-win" : r.avgMargin < 0 ? "text-loss" : "")}>{signed(r.avgMargin, 1)}</td>
                          <td className="num">{r.playoffWins + r.playoffLosses ? record(r.playoffWins, r.playoffLosses) : "—"}</td>
                          <td>{r.streak || "—"}</td>
                          <td className="hidden whitespace-nowrap text-footnote lg:table-cell">
                            {r.last && (
                              <span className="inline-flex items-center gap-1.5">
                                <ResultPill result={r.last.result} />
                                {fmtPts(r.last.pf, 1)}–{fmtPts(r.last.pa, 1)}{" "}
                                <span className="text-muted">
                                  ({r.last.season} {gameWeekLabel(r.last)})
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <EmptyState variant="row" title="No Head-to-Head Games Yet" icon={<Icon name="vsBox" />} />
            )}
          </SectionBar>

          {/* ── Season by season ── */}
          <SectionBar id="history" title="Season by Season" value={<BarTotal label="Seasons" value={stats.finishes.length} />}>
            {stats.finishes.length ? (
              <ul className={FLAT}>
                {stats.finishes.map((f) => (
                  <li key={`${f.season}-${f.teamId}`} className="flex min-h-16 items-center gap-3 py-2">
                    <span className="numeral w-12 shrink-0 text-headline text-ink">{f.season}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-subhead font-bold text-ink" title={f.teamName}>
                        {f.teamName}
                      </span>
                      <span className="numeral block truncate text-footnote text-muted">
                        {f.inProgress
                          ? "In progress"
                          : f.champion
                            ? "Champion"
                            : f.runnerUp
                              ? "Runner-up"
                              : f.finalRank
                                ? `${ordinal(f.finalRank)}${f.madePlayoffs ? " · playoffs" : ""}`
                                : f.madePlayoffs
                                  ? "Playoffs"
                                  : "—"}
                        {" · "}PF {fmtPts(f.pointsFor, 1)} · PA {fmtPts(f.pointsAgainst, 1)}
                        {f.regularSeasonRank ? ` · ${ordinal(f.regularSeasonRank)} reg.` : ""}
                      </span>
                    </span>
                    {f.champion && <Icon name="trophy" size={18} className="shrink-0 text-gold" title={trophy} />}
                    {/* one season in progress: its record is the KPI above */}
                    {!(oneSeason && f.inProgress) && <NumCol label="Record" value={record(f.wins, f.losses, f.ties)} />}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState variant="row" title="No Completed Seasons Yet" icon={<Icon name="trophy" />} />
            )}
          </SectionBar>

          {/* ── Best & worst ── */}
          <div id="weeks" className="grid scroll-mt-3 grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
            <WeeksList title="Best Weeks" rows={stats.best} oppOf={oppOf} />
            <WeeksList title="Worst Weeks" rows={stats.worst} oppOf={oppOf} />
          </div>

          {/* ── Moves ── */}
          <SectionBar
            id="moves"
            title="Moves and Trades"
            value={<BarTotal label="All-Time" value={moveTotal} />}
            info={`All-time totals${oneSeason ? "" : ", with this season's under each"}: adds, waiver claims, drops and trades.${fab ? "" : " Waiver budget counts stay at $0 in a league without waiver bids."}`}
            infoTitle="About Moves"
          >
            <div className="pt-3">
              <StatGrid
                cols={3}
                className="sm:grid-cols-6"
                items={[
                  { label: "Adds", value: String(stats.moves.adds), sub: inSeason(stats.moves.seasonCounts.adds) },
                  { label: "Claims", value: String(stats.moves.waivers), sub: inSeason(stats.moves.seasonCounts.waivers) },
                  { label: "Drops", value: String(stats.moves.drops), sub: inSeason(stats.moves.seasonCounts.drops) },
                  { label: "Trades", value: String(stats.moves.trades), sub: inSeason(stats.moves.seasonCounts.trades) },
                  { label: "Budget Spent", value: fmtMoney(stats.moves.faabSpent), sub: oneSeason ? undefined : `${fmtMoney(stats.moves.faabSpentSeason)} in ${season}` },
                  ...(stats.moves.faabBalance !== null && fab ? [{ label: "Budget Left", value: fmtMoney(stats.moves.faabBalance), sub: "this season" }] : []),
                ]}
              />
            </div>
            <div className="mt-4 border-t border-line pt-3">
              <h3 className="mb-2 t-label text-muted">Trade Partners</h3>
              {stats.moves.partners.length ? (
                <ul className="flex flex-wrap gap-1">
                  {stats.moves.partners.map((x) => (
                    <li key={x.opp.key} className="flex items-center gap-2 rounded-full bg-sunken py-1 pl-1 pr-3">
                      <ManagerChip m={x.opp} size={24} showTeam={false} className="text-callout" />
                      <span className="numeral text-footnote text-muted">× {x.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-callout text-muted">No completed trades yet.</p>
              )}
            </div>
            <div className="mt-3 flex border-t border-line">
              <SeeAll href={team ? `/transactions?team=${team.id}` : "/transactions"} className="flex-1 border-t-0">
                Transactions
              </SeeAll>
              <SeeAll href="/trades/history" className="flex-1 border-l border-t-0">
                Trade History
              </SeeAll>
            </div>
          </SectionBar>

          {/* ── Salary ── */}
          <SectionBar id="salary" title="Salary by Position" value={salary && salary.slices.length ? <BarTotal label="Payroll" value={fmtMoney(salary.totalSalary)} /> : undefined}>
            {team && <p className="pt-3 text-callout text-muted">{team.name} · current roster</p>}
            {salary && salary.slices.length ? (
              <>
                <div className="pb-3 pt-3">
                  {salary.enabled && (
                    <Meter
                      value={salary.committed}
                      max={salary.cap}
                      size="md"
                      tone={salary.space < 0 ? "bad" : "brand"}
                      // the bar's payroll plus dead money is what the cap counts: said, so $279 beside $280 reads (V17)
                      caption={salary.deadMoney > 0 ? `Payroll ${fmtMoney(salary.totalSalary)} + ${fmtMoney(salary.deadMoney)} dead money` : "Cap used"}
                      label={salary.deadMoney > 0 ? `Cap used: payroll ${fmtMoney(salary.totalSalary)} plus ${fmtMoney(salary.deadMoney)} dead money` : "Cap used"}
                      valueText={`${fmtMoney(salary.committed)} / ${fmtMoney(salary.cap)}`}
                    />
                  )}
                  {/* the payroll is the bar's value; Contracts is linked below */}
                  {salary.enabled && (
                    <StatGrid
                      className="mt-3"
                      cols={3}
                      items={[
                        { label: "Cap Space", value: fmtMoney(salary.space), tone: salary.space < 0 ? ("bad" as const) : ("good" as const) },
                        ...(salary.deadMoney > 0 ? [{ label: "Dead Money", value: fmtMoney(salary.deadMoney), tone: "bad" as const }] : []),
                      ]}
                    />
                  )}
                </div>
                <RankList className="border-t border-line">
                  {salary.slices.map((x) => (
                    <RankBar
                      key={x.position}
                      leading={<PosPill pos={x.position} className="w-10 justify-center" />}
                      title={`${x.count} player${x.count === 1 ? "" : "s"}`}
                      value={x.salary}
                      max={topSalary}
                      display={fmtMoney(x.salary)}
                      valueSub={`${fmtPct(x.share)} of pay`}
                    />
                  ))}
                </RankList>
              </>
            ) : (
              <EmptyState variant="row" title="No Players Under Contract" icon={<Icon name="jersey" />} />
            )}
            {team && <SeeAll href={me ? "/team/contracts" : `/teams/${team.id}`}>Contracts</SeeAll>}
          </SectionBar>
        </div>

        {/* ── Rail ── */}
        <aside className="min-w-0 space-y-6">
          <SectionBar id="about" title="About" value={me ? <MoreLink href="/settings/profile">Edit</MoreLink> : undefined} sticky={false}>
            <div className="pt-3">
              {p?.bio ? (
                <div className="max-w-[70ch] text-body text-article">
                  <RichText text={p.bio} />
                </div>
              ) : (
                <p className="text-callout text-muted">{me ? "Add a bio from Edit Profile." : `${name} hasn't written a bio yet.`}</p>
              )}
            </div>
            <div className="mt-2 divide-y divide-line">
              {p?.yearsPlaying !== null && p?.yearsPlaying !== undefined && <StatRow label="Playing fantasy" value={`${p.yearsPlaying} yr${p.yearsPlaying === 1 ? "" : "s"}`} />}
              {p?.managerStyle && <StatRow label="Style" value={p.managerStyle} />}
              {nfl && (
                <StatRow
                  label="Favorite team"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <NflLogo abbr={nfl.abbr} size={18} /> {nfl.city} {nfl.name}
                    </span>
                  }
                />
              )}
              {p?.favoritePlayer && <StatRow label="Favorite player" value={p.favoritePlayer} />}
              {p?.location && <StatRow label="Location" value={<span className="block max-w-[180px] truncate">{p.location}</span>} />}
              <StatRow label="In the league since" value={since} />
            </div>
            {(socials.length > 0 || (p?.showEmail && user.email) || (p?.showPhone && user.phone)) && (
              <div className="mt-3 border-t border-line pt-3">
                <h3 className="mb-1 t-label text-muted">Contact</h3>
                <ul>
                  {p?.showEmail && (
                    <li>
                      <a href={`mailto:${user.email}`} className="flex min-h-11 items-center gap-2 break-all text-callout text-brand-600 [@media(hover:hover)]:hover:underline dark:text-brand-400">
                        <Mail size={15} className="shrink-0" /> {user.email}
                      </a>
                    </li>
                  )}
                  {p?.showPhone && user.phone && (
                    <li>
                      <a href={`tel:${user.phone}`} className="flex min-h-11 items-center gap-2 text-callout text-brand-600 [@media(hover:hover)]:hover:underline dark:text-brand-400">
                        <Phone size={15} className="shrink-0" /> {user.phone}
                      </a>
                    </li>
                  )}
                  {socials.map((x) => (
                    <li key={x.key}>
                      <a
                        href={x.href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="flex min-h-11 min-w-0 items-center gap-2 text-callout text-brand-600 [@media(hover:hover)]:hover:underline dark:text-brand-400"
                      >
                        <ExternalLink size={15} className="shrink-0" /> <span className="shrink-0 text-muted">{x.label}</span> <span className="truncate">{x.value}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {me && !p?.showEmail && !p?.showPhone && <p className="mt-3 text-footnote text-muted">Your email and phone are hidden from the league.</p>}
          </SectionBar>

          {team && (
            <SectionBar title="Team" sticky={false}>
              <ul>
                <li>
                  <DiscRow
                    href={`/teams/${team.id}`}
                    lead={<TeamLogo team={team} size={40} round />}
                    title={team.name}
                    mine={me}
                    sub={[oneSeason ? null : s ? `${record(s.wins, s.losses, s.ties)} · ${ordinal(s.rank)}` : null, division ? (/division$/i.test(division) ? division : `${division} Division`) : null].filter(Boolean).join(" · ") || undefined}
                    chevron
                  />
                </li>
              </ul>
              {teamMotto && <p className="pb-3 text-body text-article">“{teamMotto}”</p>}
            </SectionBar>
          )}

          <SectionBar title="All-Time" sticky={false}>
            <ShowMore initial={6} className="divide-y divide-line">
              {!oneSeason && <StatRow label="Regular season" value={`${record(stats.allTime.regular.wins, stats.allTime.regular.losses, stats.allTime.regular.ties)} (${pct3(stats.allTime.regular.pct)})`} />}
              <StatRow label="Playoffs" value={stats.allTime.playoffs.wins + stats.allTime.playoffs.losses ? record(stats.allTime.playoffs.wins, stats.allTime.playoffs.losses, stats.allTime.playoffs.ties) : "—"} />
              <StatRow label="Championships" value={champSeasons.length ? `${champSeasons.length} (${champSeasons.join(", ")})` : "0"} />
              <StatRow label="Playoff trips" value={String(stats.allTime.playoffApps)} />
              <StatRow label="Points for" value={fmtPts(stats.allTime.regular.pf, 1)} />
              <StatRow label="Avg score" value={stats.allTime.games.games ? fmtPts(stats.allTime.games.avgPf) : "—"} />
              <StatRow label="Points against" value={fmtPts(stats.allTime.regular.pa, 1)} />
              <StatRow
                label="Highest week"
                value={stats.allTime.games.high ? fmtPts(stats.allTime.games.high.pf) : "—"}
                sub={stats.allTime.games.high ? `${stats.allTime.games.high.season} ${gameWeekLabel(stats.allTime.games.high)}` : undefined}
              />
              <StatRow
                label="Lowest week"
                value={stats.allTime.games.low ? fmtPts(stats.allTime.games.low.pf) : "—"}
                sub={stats.allTime.games.low ? `${stats.allTime.games.low.season} ${gameWeekLabel(stats.allTime.games.low)}` : undefined}
              />
              <StatRow label="Longest win streak" value={String(stats.allTime.longestWin)} />
              <StatRow label="Longest losing streak" value={String(stats.allTime.longestLoss)} />
              <StatRow label="Runner-up" value={String(stats.allTime.runnerUps)} />
              <StatRow label="Best finish" value={stats.allTime.bestFinish ? ordinal(stats.allTime.bestFinish) : "—"} />
            </ShowMore>
            <SeeAll href="/history?view=records">League Records</SeeAll>
          </SectionBar>

          {!member && (
            <GreyBox title="Former Manager" icon={<Icon name="info" />}>
              <p className="mt-1">{name} is no longer in the league. Their history stays in the record books.</p>
            </GreyBox>
          )}
        </aside>
      </div>
    </PageFrame>
  );
}

function WeeksList({
  title,
  rows,
  oppOf,
}: {
  title: string;
  rows: Pick<GameRow, "matchupId" | "season" | "week" | "weeks" | "leg" | "pf" | "pa" | "result" | "oppTeamId" | "oppOwnerKey" | "isPlayoff">[];
  oppOf: (g: Pick<GameRow, "oppTeamId" | "oppOwnerKey">) => { name: string; first: string | null };
}) {
  return (
    <SectionBar title={title} sticky={false}>
      {rows.length ? (
        <ShowMore as="ul" initial={3} className="[&>li+li]:border-t [&>li+li]:border-line">
          {rows.map((g) => (
            <li key={g.matchupId} className="flex min-h-16 items-center gap-3 py-2">
              <ResultPill result={g.result} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead font-bold text-ink" title={`${g.season} ${gameWeekLabel(g)}`}>
                  {g.season} · {gameWeekLabel(g)}
                  {g.isPlayoff && <span className="ml-1.5 t-label text-muted">Playoffs</span>}
                </span>
                <span className="block truncate text-footnote text-muted">
                  {fmtPts(g.pa)} vs <TeamName team={{ name: oppOf(g).name }} manager={oppOf(g).first} wrap className="font-medium" />
                </span>
              </span>
              <NumCol label="Points" value={fmtPts(g.pf)} wide />
            </li>
          ))}
        </ShowMore>
      ) : (
        <p className="py-3 text-callout text-muted">No games yet.</p>
      )}
    </SectionBar>
  );
}

/** "Luckiest in the league", "4th luckiest of 12", "2nd unluckiest of 12" (rank 1 = luckiest). */
function luckRankLabel(l: { value: number; rank: number; of: number }): string {
  if (l.value >= 0) return l.rank === 1 ? `Luckiest of ${l.of}` : `${ordinal(l.rank)} luckiest of ${l.of}`;
  const u = l.of - l.rank + 1;
  return u === 1 ? `Unluckiest of ${l.of}` : `${ordinal(u)} unluckiest of ${l.of}`;
}
