// /history — League history & records. Main question: "Who has won, and what are the league's records?"
// A reading-width page (PageFrame "reading"). Kicker "Since 2026 · 1 Season · 12 Managers", then the three views (tabs):
// Overview (Champions by season, Weekly High Scores — each opens its recap —, All-Time Standings, Trophy Case), Records
// (the records book, top 3 each + more) and Seasons (final or live standings for one season, a season switch). Under
// the tabs, this season's HIGH · AVERAGE · LOW team score (I-174). While the league has one season, All-Time Standings
// equals that season's standings, so it waits behind a closed bar. Phones get lists with tap-to-expand rows; md+ keep
// the tables. An open team reads as its team name with an OPEN TEAM tag and its former manager (I-173). Records use
// record() (en dashes); stored season notes go through dashRecords() (OQ18).
import type { Metadata } from "next";
import Link from "next/link";
import { Crown, Flame, Medal } from "lucide-react";
import { getLeagueContext } from "@/lib/league";
import { currentPlayoffTeams, identityFor, loadLeagueHistory, loadStandings, seasonFinishes, type ManagerIdentity } from "@/lib/stats/load";
import { gameWeekLabel, recordsBook, seasonPointRecords, streakRecords, type GameRow } from "@/lib/stats/manager-stats";
import { allTimeStandings, seasonScoreSpread, seasonSummaries, seasonTotals, weeklyHighs, weeklyTopScores } from "@/lib/stats/history";
import { recapHref } from "@/lib/recap/queries";
import { playoffEndWeek } from "@/lib/commissioner/settings-validate";
import { playoffSchedule } from "@/lib/playoffs/structure";
import { Avatar, Badge, BarTotal, ButtonCard, ButtonStack, Collapsible, EmptyState, MoreLink, PageFrame, PageHeader, SectionBar, SeeAll, SegmentedLinks, StatGrid, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { ShowMore } from "@/components/ui/client";
import { DiscRow, ExpandRow, GlyphDisc, ManagerChip, ManagerName as IdentityName, NumCol, pct3 } from "@/components/community/bits";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { teamLabel } from "@/lib/manager-label";
import { cn, dashRecords, fmtPts, ordinal, record } from "@/lib/utils";

const PAGE = PAGE_TITLES["/history"];

export const metadata: Metadata = { title: PAGE.title };
export const dynamic = "force-dynamic";

type View = "overview" | "records" | "seasons";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ season?: string; view?: string }> }) {
  const sp = await searchParams;
  const view: View = sp.view === "records" ? "records" : sp.view === "seasons" || sp.season ? "seasons" : "overview";
  const ctx = await getLeagueContext();
  const [history, standings] = await Promise.all([loadLeagueHistory(ctx.league.id, ctx.season), loadStandings(ctx.league.id, ctx.season, ctx.settings)]);
  const finishes = seasonFinishes(history, standings, ctx.season, currentPlayoffTeams(history, ctx.season));
  const trophy = ctx.settings.general.championTrophyName || "Championship";
  // a season has a champion only once every week of its final is played: the final round's real length
  // (weeksPerRound + championshipWeeks − 1 — a 2-week round with a 2-week championship is a 3-week final)
  const finalRoundWeeks = playoffSchedule(ctx.settings).roundWeeks.at(-1)?.length ?? ctx.settings.playoffs.championshipWeeks;
  const summaries = seasonSummaries(finishes, history.games, history.seasons, finalRoundWeeks);
  const allTime = allTimeStandings(finishes, history.games);
  const topScores = weeklyTopScores(history.games);
  const book = recordsBook(history.games, 5);
  const streaks = streakRecords(history.games, 5);
  const seasonRecs = seasonPointRecords(seasonTotals(finishes), 5);
  const who = (key: string) => identityFor(history, key);
  const teamOf = (id: string) => history.teamById.get(id);
  /** this season's manager's first name for a team (the KPI titles) */
  const seasonFirst = (teamId: string) => who(history.ownerOf(teamId, ctx.season) ?? `team:${teamId}`).firstName;
  const finalWeek = playoffEndWeek(ctx.settings.playoffs);

  // trophy case: anyone with a title, runner-up, regular-season crown or weekly top score
  const trophyRows = allTime
    .map((r) => ({ ...r, weeklyTops: topScores.get(r.key) ?? 0 }))
    .filter((r) => r.titles || r.runnerUps || r.regularSeasonTitles || r.weeklyTops)
    .sort((a, b) => b.titles - a.titles || b.runnerUps - a.runnerUps || b.regularSeasonTitles - a.regularSeasonTitles || b.weeklyTops - a.weeklyTops);

  const seasonSel = history.seasons.includes(Number(sp.season)) ? Number(sp.season) : (history.seasons[0] ?? ctx.season);
  const archived = history.teamSeasons.filter((t) => t.season === seasonSel).sort((a, b) => (a.finalRank ?? a.regularSeasonRank ?? 99) - (b.finalRank ?? b.regularSeasonRank ?? 99));
  const isLive = seasonSel === ctx.season && !archived.length;
  const selSummary = summaries.find((s) => s.season === seasonSel);
  const anyGames = history.games.length > 0;
  const bracket = currentPlayoffTeams(history, ctx.season);
  const est = history.seasons.length ? Math.min(...history.seasons) : ctx.season;
  const lastChamp = summaries.find((s) => s.champion);
  const lastChampTeam = lastChamp?.champion ? teamOf(lastChamp.champion.teamId) : null;
  const spread = seasonScoreSpread(history.games, ctx.season);
  const highs = weeklyHighs(history.games, ctx.season);
  const decimals = ctx.settings.scoring.decimals;
  const pts = (n: number) => fmtPts(n, decimals);
  const myKey = [...history.managers.entries()].find(([, m]) => m.userId === ctx.user.id)?.[0];
  const oneSeason = history.seasons.length <= 1;
  // an open team (no manager, I-173): its team name with an OPEN TEAM tag; the grey line names the former manager
  // (the latest archived owner who has left), else "No manager"
  const formerManager = (teamId: string): string | null => {
    const last = history.teamSeasons.filter((ts) => ts.teamId === teamId && ts.ownerId).sort((a, b) => b.season - a.season)[0];
    const m = last?.ownerId ? history.managers.get(last.ownerId) : undefined;
    return m && !m.isMember ? m.name : null;
  };
  const openTeamLine = (teamId: string | undefined) => {
    const former = teamId ? formerManager(teamId) : null;
    return former ? `Former manager: ${former}` : "No manager";
  };
  const OpenTag = () => <span className="ml-1.5 shrink-0 whitespace-nowrap t-label text-muted">Open Team</span>;

  // "2024 · Week 5 vs Avery - Gridiron Gang · Playoffs": the opponent with that game's manager's first name (§4.4)
  const gameMetaParts = (g: GameRow) => {
    const opp = teamOf(g.oppTeamId);
    const suffix = g.isChampionship ? " · Final" : g.isPlayoff ? (g.isConsolation ? " · Consolation" : " · Playoffs") : "";
    return { head: `${g.season} · ${gameWeekLabel(g)}`, opp, first: opp ? who(g.oppOwnerKey).firstName : null, suffix };
  };
  const gameMeta = (g: GameRow) => {
    const { head, opp, first, suffix } = gameMetaParts(g);
    return `${head}${opp ? ` vs ${teamLabel(opp.name, first)}` : ""}${suffix}`;
  };
  // a team in a narrow three-up KPI cell: on phones its abbreviation (§4.4 "Not here"), from sm up the full
  // "Avery - Gridiron Gang" form (the season's own manager)
  const KpiTeam = ({ id, name, first }: { id: string; name: string; first: string | null }) => {
    const abbrev = teamOf(id)?.abbrev;
    if (!abbrev) return <TeamName team={{ name }} manager={first} className="text-headline" />;
    return (
      <>
        <span className="block truncate text-headline sm:hidden" title={teamLabel(name, first)}>
          {abbrev}
        </span>
        <TeamName team={{ name }} manager={first} className="text-headline max-sm:hidden" />
      </>
    );
  };
  const GameMeta = ({ g }: { g: GameRow }) => {
    const { head, opp, first, suffix } = gameMetaParts(g);
    return (
      <>
        {head}
        {opp && (
          <>
            {" vs "}
            <TeamName team={opp} manager={first} wrap className="font-medium" />
          </>
        )}
        {suffix}
      </>
    );
  };
  // a team name in a row whose second line names the manager: no first name in front (§4.4); an unowned team's
  // "manager" line is the team itself, so its row keeps the manager to invite's first name
  const prefixBeside = (m: ManagerIdentity) => (m.userId ? null : m.firstName);
  const abbrevOf = (teamId: string) => teamOf(teamId)?.abbrev ?? "";
  const FLAT = "[&>li+li]:border-t [&>li+li]:border-line";

  const RankNum = ({ n }: { n: number }) => <span className="t-figure w-5 shrink-0 text-center text-rank text-ink">{n}</span>;

  const ManagerName = ({ m }: { m: ManagerIdentity }) =>
    m.userId ? (
      <Link href={`/managers/${m.userId}`} className="block truncate text-subhead font-bold text-ink [@media(hover:hover)]:hover:underline" title={m.name}>
        {m.name}
      </Link>
    ) : (
      <IdentityName m={m} className="block truncate text-subhead font-bold text-ink" />
    );

  const RecordList = ({ title, rows, unit = "Points", empty }: { title: string; rows: { game: GameRow; value: number }[]; unit?: string; empty?: string }) => (
    <SectionBar title={title} sticky={false}>
      {rows.length === 0 ? (
        <p className="py-3 text-callout text-muted">{empty ?? "No completed games yet."}</p>
      ) : (
        <ShowMore as="ol" initial={3} className={FLAT}>
          {rows.map((r, i) => {
            const m = who(r.game.ownerKey);
            return (
              <li key={`${r.game.matchupId}-${r.game.teamId}`} className="flex min-h-16 items-center gap-3 py-2">
                <RankNum n={i + 1} />
                <Avatar name={m.name} src={m.avatarUrl} size={32} />
                <span className="min-w-0 flex-1">
                  <ManagerName m={m} />
                  <span className="block truncate text-footnote text-muted" title={gameMeta(r.game)}>
                    <GameMeta g={r.game} />
                  </span>
                </span>
                <NumCol label={unit} value={fmtPts(r.value)} wide />
              </li>
            );
          })}
        </ShowMore>
      )}
    </SectionBar>
  );

  const trophyLegend = (
    <ul className="space-y-2">
      <li className="flex items-center gap-2">
        <Icon name="trophy" size={15} className="text-gold" /> {trophy} title
      </li>
      <li className="flex items-center gap-2">
        <Medal size={15} className="text-muted" /> Runner-up
      </li>
      <li className="flex items-center gap-2">
        <Crown size={15} className="text-ink" /> Regular-season #1 (completed seasons)
      </li>
      <li className="flex items-center gap-2">
        <Flame size={15} className="text-ink" /> Weekly high score
      </li>
    </ul>
  );

  const crownedAfter = finalWeek ? `Crowned after Week ${finalWeek}` : "No playoffs this season";

  const ALL_TIME_INFO = "Regular season, every season. Titles and playoff records count championship-bracket games only.";
  const allTimeBody =
    allTime.length === 0 ? (
        <p className="py-3 text-callout text-muted">No seasons played yet.</p>
      ) : (
        <>
          {/* phones: rank · manager · record; tap for the rest */}
          <ul className={cn(FLAT, "md:hidden")}>
            {allTime.map((r, i) => {
              const m = who(r.key);
              return (
                <ExpandRow
                  key={r.key}
                  summary={
                    <>
                      <RankNum n={i + 1} />
                      {!m.userId && m.team ? <TeamLogo team={m.team} size={32} round /> : <Avatar name={m.name} src={m.avatarUrl} size={32} />}
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-baseline">
                          <IdentityName m={m} className="truncate text-subhead font-bold text-ink" />
                          {r.key === myKey && <YouTag />}
                          {!m.userId && <OpenTag />}
                          {r.titles > 0 && (
                            <span className="numeral ml-1.5 inline-flex shrink-0 items-center gap-0.5 self-center text-footnote font-bold text-ink">
                              <Icon name="trophy" size={13} className="text-gold" title={`${r.titles} × ${trophy}`} />
                              {r.titles}
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-footnote text-muted">{!m.userId ? openTeamLine(m.team?.id) : m.isMember ? (m.team?.name ?? "—") : "Former manager"}</span>
                      </span>
                      <NumCol label="Record" value={record(r.wins, r.losses, r.ties)} />
                      <NumCol label="Pct" value={pct3(r.pct)} />
                    </>
                  }
                >
                  <StatGrid
                    cols={3}
                    items={[
                      { label: "Seasons", value: String(r.seasons) },
                      { label: "PF", value: fmtPts(r.pf, 1) },
                      { label: "PA", value: fmtPts(r.pa, 1) },
                      { label: "Avg", value: fmtPts(r.avgPf, 1) },
                      { label: "Playoffs", value: String(r.playoffApps), sub: r.playoffWins + r.playoffLosses ? `${record(r.playoffWins, r.playoffLosses)} W–L` : undefined },
                      { label: "Best", value: r.bestFinish ? ordinal(r.bestFinish) : "—", sub: `${r.titles} title${r.titles === 1 ? "" : "s"}` },
                    ]}
                  />
                  {m.userId && (
                    <div className="mt-2">
                      <MoreLink href={`/managers/${m.userId}`}>Profile</MoreLink>
                    </div>
                  )}
                </ExpandRow>
              );
            })}
          </ul>
          {/* md+: the full table */}
          <div className={cn("hidden overflow-x-auto md:block", allTime.length > 16 && "max-h-[75vh] overflow-y-auto")}>
            <table className="tbl w-full">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="w-8 !text-center">#</th>
                  <th className="text-left">Manager</th>
                  <th className="num">Seasons</th>
                  <th className="num">W–L–T</th>
                  <th className="num">Win %</th>
                  <th className="num">PF</th>
                  <th className="num">PA</th>
                  <th className="num">Avg</th>
                  <th className="num">Playoffs</th>
                  <th className="num">Playoff W–L</th>
                  <th className="num">Titles</th>
                  <th className="num">Best</th>
                </tr>
              </thead>
              <tbody>
                {allTime.map((r, i) => {
                  const m = who(r.key);
                  return (
                    <tr key={r.key} className={cn(r.key === myKey && "row-mine")}>
                      <td className="text-center text-muted">{i + 1}</td>
                      <td className="min-w-[180px]">
                        <ManagerChip m={m} size={26} openLine={!m.userId ? openTeamLine(m.team?.id) : undefined} />
                        {m.userId && !m.isMember && (
                          <Badge variant="status" tone="faint" className="ml-8 mt-0.5">
                            Former
                          </Badge>
                        )}
                      </td>
                      <td className="num">{r.seasons}</td>
                      <td className="num font-bold">{record(r.wins, r.losses, r.ties)}</td>
                      <td className="num">{pct3(r.pct)}</td>
                      <td className="num">{fmtPts(r.pf, 1)}</td>
                      <td className="num">{fmtPts(r.pa, 1)}</td>
                      <td className="num">{fmtPts(r.avgPf, 1)}</td>
                      <td className="num">{r.playoffApps}</td>
                      <td className="num">{r.playoffWins + r.playoffLosses ? record(r.playoffWins, r.playoffLosses) : "—"}</td>
                      <td className="num font-bold">
                        {r.titles ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Icon name="trophy" size={12} className="text-gold" /> {r.titles}
                          </span>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td className="num">{r.bestFinish ? ordinal(r.bestFinish) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      );
  const nSeasons = history.seasons.length;
  // this season's games final (two scores a game): the count the kicker used to carry (P2.8)
  const seasonGames = Math.round(spread.games / 2);
  return (
    <PageFrame width="reading">
      <PageHeader title={PAGE.title} kicker={`Since ${est} · ${nSeasons} ${nSeasons === 1 ? "Season" : "Seasons"} · ${history.managers.size} Managers`} />

      <SegmentedLinks
        full
        className={cn("sm:max-w-md", spread.games > 0 ? "mb-4" : "mb-6")}
        ariaLabel="History view"
        active={view}
        options={[
          { key: "overview", label: "Overview", href: "/history" },
          { key: "records", label: "Records", href: "/history?view=records" },
          { key: "seasons", label: "Seasons", href: "/history?view=seasons" },
        ]}
      />

      {/* this season's scoring spread, under the tabs (I-174); capped at the tabs' width from sm */}
      {spread.games > 0 && (
        <SummaryStrip
          className="mb-6 sm:max-w-md"
          items={[
            {
              label: "High",
              value: pts(spread.high!.pf),
              sub: `${abbrevOf(spread.high!.teamId)} · Week ${spread.high!.week}`,
              title: `${ctx.season} high score: ${teamLabel(teamOf(spread.high!.teamId)?.name ?? "", seasonFirst(spread.high!.teamId))}, Week ${spread.high!.week}`,
            },
            {
              label: "Average",
              value: pts(spread.average!),
              sub: `${seasonGames} ${seasonGames === 1 ? "game" : "games"} final`,
              title: `${ctx.season} average team score: ${spread.games} scores in ${seasonGames} regular-season ${seasonGames === 1 ? "game" : "games"} (${history.completedGames} games final all-time)`,
            },
            {
              label: "Low",
              value: pts(spread.low!.pf),
              sub: `${abbrevOf(spread.low!.teamId)} · Week ${spread.low!.week}`,
              title: `${ctx.season} low score: ${teamLabel(teamOf(spread.low!.teamId)?.name ?? "", seasonFirst(spread.low!.teamId))}, Week ${spread.low!.week}`,
            },
          ]}
        />
      )}

      {view === "overview" && (
        <div className="space-y-6">
          <div className="min-w-0 space-y-6">
            {/* ── Champions ── */}
            {/* the season count is the kicker's ("1 Season"): no bar value repeating it (V12) */}
            <SectionBar title="Champions" info={`${trophy} winners by season. Tap a season for its runner-up, top seed and high score.`} infoTitle="About Champions">
              <ul className={FLAT}>
                {summaries.map((s) => {
                  const champ = s.champion ? who(s.champion.key) : null;
                  const champTeam = s.champion ? teamOf(s.champion.teamId) : null;
                  const leader = s.inProgress ? standings[0] : null;
                  return (
                    <ExpandRow
                      key={s.season}
                      summary={
                        champ && s.champion ? (
                          <>
                            {champTeam ? <TeamLogo team={champTeam} size={40} round /> : <Avatar name={champ.name} src={champ.avatarUrl} size={40} />}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-subhead font-bold text-ink">
                                {s.season} · <TeamName team={{ name: s.champion.teamName || champTeam?.name || "" }} manager={prefixBeside(champ)} wrap />
                              </span>
                              <span className="block truncate text-footnote text-muted">
                                {champ.name} · {trophy}
                              </span>
                            </span>
                            <Icon name="trophy" size={20} className="shrink-0 text-gold" title={trophy} />
                          </>
                        ) : (
                          <>
                            <GlyphDisc>
                              <Icon name="trophy" />
                            </GlyphDisc>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-subhead font-bold text-ink">{s.season} Season</span>
                              <span className="line-clamp-2 text-footnote text-muted">{s.inProgress ? `${crownedAfter} · ${trophy}` : "Not archived"}</span>
                            </span>
                            {s.inProgress && <span className="shrink-0 text-callout font-bold text-ink">To be decided</span>}
                          </>
                        )
                      }
                    >
                      <StatGrid
                        cols={3}
                        items={[
                          {
                            label: "Runner-Up",
                            value: s.runnerUp ? (
                              <KpiTeam id={s.runnerUp.teamId} name={s.runnerUp.teamName || teamOf(s.runnerUp.teamId)?.name || ""} first={who(s.runnerUp.key).firstName} />
                            ) : (
                              <span className="block truncate text-headline">—</span>
                            ),
                          },
                          {
                            label: s.inProgress ? "1st Now" : "Top Seed",
                            value: s.topSeed ? (
                              <KpiTeam id={s.topSeed.teamId} name={s.topSeed.teamName} first={who(s.topSeed.key).firstName} />
                            ) : (
                              <span className="block truncate text-headline">—</span>
                            ),
                            sub: s.topSeed ? record(s.topSeed.wins, s.topSeed.losses, s.topSeed.ties) : undefined,
                          },
                          {
                            label: "High Score",
                            value: s.highScore ? fmtPts(s.highScore.pf) : "—",
                            sub: s.highScore ? `${teamOf(s.highScore.teamId)?.abbrev ?? who(s.highScore.ownerKey).name} · ${gameWeekLabel(s.highScore)}` : undefined,
                          },
                        ]}
                      />
                      {s.inProgress && leader && (
                        <p className="numeral mt-2 text-footnote text-muted">
                          Leader: <TeamName team={leader.team} wrap className="font-medium" /> · {record(leader.wins, leader.losses, leader.ties)} · {fmtPts(leader.pointsFor, 1)} PF
                        </p>
                      )}
                      {s.inProgress && (
                        <p className="mt-1 text-footnote text-muted">
                          {finalWeek ? `${/^the\s/i.test(trophy) ? trophy : `The ${trophy}`} is decided in Week ${finalWeek}.` : "No playoffs are configured for this season."}
                        </p>
                      )}
                      <div className="mt-2">
                        <MoreLink href={`/history?view=seasons&season=${s.season}`}>{s.inProgress ? `${s.season} Standings` : `${s.season} Final Standings`}</MoreLink>
                      </div>
                    </ExpandRow>
                  );
                })}
              </ul>
            </SectionBar>

            {/* ── Weekly High Scores (this season; each row opens that week's recap) ── */}
            <SectionBar title="Weekly High Scores" value={highs.length ? <BarTotal label="Weeks" value={highs.length} /> : undefined}>
              {highs.length === 0 ? (
                <EmptyState variant="row" title="No Weeks Final Yet" icon={<Icon name="trophy" />}>
                  The top score of each week shows here once its games are final.
                </EmptyState>
              ) : (
                <ShowMore as="ul" initial={12} className={FLAT}>
                  {highs.map((h) => {
                    const t = teamOf(h.teamId);
                    const mine = h.teamId === ctx.myTeam?.id;
                    const tied = h.tiedTeamIds.map((id) => teamOf(id)?.abbrev).filter(Boolean);
                    return (
                      <li key={h.week}>
                        <DiscRow
                          href={recapHref(h.week, h.season, ctx.season)}
                          lead={t ? <TeamLogo team={t} size={40} round /> : <Avatar name={who(h.ownerKey).name} size={40} />}
                          title={t ? <TeamName team={t} manager={who(h.ownerKey).firstName} /> : who(h.ownerKey).name}
                          titleText={t ? teamLabel(t.name, who(h.ownerKey).firstName) : undefined}
                          mine={mine}
                          sub={`Week ${h.week}${tied.length ? ` · tied with ${tied.join(", ")}` : ""}`}
                          right={<NumCol label="Points" value={pts(h.pf)} wide />}
                        />
                      </li>
                    );
                  })}
                </ShowMore>
              )}
            </SectionBar>

            {/* ── All-Time Standings: while the league has one season it repeats that season's standings, so it waits
                 behind a closed bar until a second season exists (I-174) ── */}
            {oneSeason ? (
              <Collapsible variant="bar" summary="All-Time Standings" meta={<BarTotal label="Managers" value={allTime.length} />}>
                <p className="pb-2 text-footnote text-muted">{ALL_TIME_INFO}</p>
                {allTimeBody}
              </Collapsible>
            ) : (
              <SectionBar title="All-Time Standings" value={<BarTotal label="Managers" value={allTime.length} />} info={ALL_TIME_INFO} infoTitle="About All-Time Standings">
                {allTimeBody}
              </SectionBar>
            )}
          </div>

          <aside className="min-w-0 space-y-6">
            {/* ── Trophy case ── */}
            <SectionBar title="Trophy Case" info={trophyLegend} infoTitle="Trophy Case" sticky={false}>
              {trophyRows.length === 0 ? (
                <EmptyState variant="row" title="The Trophy Case Is Empty" icon={<Icon name="trophy" />}>
                  Trophies appear once the first games are final.
                </EmptyState>
              ) : (
                <ShowMore as="ul" initial={5} className={FLAT}>
                  {trophyRows.map((r) => {
                    const m = who(r.key);
                    return (
                      <li key={r.key} className="flex min-h-16 items-center gap-3 py-2">
                        <ManagerChip m={m} size={32} openLine={!m.userId ? openTeamLine(m.team?.id) : undefined} className="min-w-0 flex-1 text-callout" />
                        <span className="numeral flex shrink-0 items-center gap-2.5 text-headline text-ink">
                          {r.titles > 0 && (
                            <span className="inline-flex items-center gap-0.5" title={`${r.titles} × ${trophy}`}>
                              <Icon name="trophy" size={15} className="text-gold" /> {r.titles}
                            </span>
                          )}
                          {r.runnerUps > 0 && (
                            <span className="inline-flex items-center gap-0.5" title={`${r.runnerUps} runner-up finish${r.runnerUps === 1 ? "" : "es"}`}>
                              <Medal size={15} aria-hidden className="text-muted" /> {r.runnerUps}
                            </span>
                          )}
                          {r.regularSeasonTitles > 0 && (
                            <span className="inline-flex items-center gap-0.5" title={`${r.regularSeasonTitles} regular-season title${r.regularSeasonTitles === 1 ? "" : "s"}`}>
                              <Crown size={15} aria-hidden className="text-muted" /> {r.regularSeasonTitles}
                            </span>
                          )}
                          {r.weeklyTops > 0 && (
                            <span className="inline-flex items-center gap-0.5" title={`Top score of the week ${r.weeklyTops} time${r.weeklyTops === 1 ? "" : "s"}`}>
                              <Flame size={15} aria-hidden className="text-muted" /> {r.weeklyTops}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ShowMore>
              )}
            </SectionBar>

            <ButtonStack label="More history">
              <ButtonCard href="/trades/history" title="Trade History" />
              <ButtonCard href="/draft/results" title="Draft History" />
              <ButtonCard href="/recaps" title="Weekly Recaps" />
            </ButtonStack>
          </aside>
        </div>
      )}

      {view === "records" &&
        (!anyGames ? (
          <EmptyState title="No Completed Games Yet">Records are set as soon as the first matchups go final.</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
            <RecordList title="Highest Score" rows={book.highest} />
            <RecordList title="Lowest Score" rows={book.lowest} />
            <RecordList title="Biggest Blowouts" rows={book.blowouts} unit="Margin" />
            <RecordList title="Closest Games" rows={book.closest} unit="Margin" />
            <RecordList title="Highest Combined" rows={book.highestCombined} unit="Total" />
            <SectionBar title="Longest Streaks" sticky={false}>
              {streaks.length === 0 ? (
                <p className="py-3 text-callout text-muted">No streaks yet.</p>
              ) : (
                <ShowMore as="ol" initial={3} className={FLAT}>
                  {[...streaks.filter((s) => s.kind === "W").slice(0, 4), ...streaks.filter((s) => s.kind === "L").slice(0, 2)].map((s) => {
                    const m = who(s.owner);
                    const span = `${s.from.season} ${gameWeekLabel(s.from)} → ${s.to.season} ${gameWeekLabel(s.to)}`;
                    return (
                      <li key={`${s.owner}-${s.kind}`} className="flex min-h-16 items-center gap-3 py-2">
                        <span className={cn("numeral inline-flex h-6 min-w-9 shrink-0 items-center justify-center rounded-chip bg-sunken px-1 text-footnote font-bold", s.kind === "W" ? "text-win" : "text-loss")}>
                          {s.kind}
                          {s.length}
                        </span>
                        <span className="min-w-0 flex-1">
                          <ManagerName m={m} />
                          <span className="block truncate text-footnote text-muted" title={span}>
                            {s.kind === "W" ? "Wins" : "Losses"} · {span}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ShowMore>
              )}
            </SectionBar>
            {[
              { title: "Most Points in a Season", rows: seasonRecs.most, record: false },
              { title: "Fewest Points in a Season", rows: seasonRecs.fewest, record: false },
              { title: "Best Regular Season", rows: seasonRecs.bestRecord, record: true },
            ].map((block) => (
              <SectionBar key={block.title} title={block.title} sticky={false}>
                <ShowMore as="ol" initial={3} className={FLAT}>
                  {block.rows.map((r, i) => {
                    const m = who(r.ownerKey);
                    const inProgress = r.season === ctx.season && !history.teamSeasons.some((t) => t.season === r.season);
                    return (
                      <li key={`${r.ownerKey}-${r.season}`} className="flex min-h-16 items-center gap-3 py-2">
                        <RankNum n={i + 1} />
                        <Avatar name={m.name} src={m.avatarUrl} size={32} />
                        <span className="min-w-0 flex-1">
                          <ManagerName m={m} />
                          <span className="block truncate text-footnote text-muted">
                            {r.season} · {r.teamName}
                            {inProgress ? " · in progress" : ""}
                          </span>
                        </span>
                        {block.record ? <NumCol label="Record" value={record(r.wins, r.losses, r.ties)} /> : <NumCol label="PF" value={fmtPts(r.pointsFor, 1)} wide />}
                      </li>
                    );
                  })}
                </ShowMore>
              </SectionBar>
            ))}
          </div>
        ))}

      {view === "seasons" && (
        <>
          {history.seasons.length > 1 && (
            <SegmentedLinks
              variant="switch"
              className="mb-4"
              ariaLabel="Season"
              active={String(seasonSel)}
              options={history.seasons.map((s) => ({ key: String(s), label: String(s), href: `/history?view=seasons&season=${s}` }))}
            />
          )}
          <SectionBar
            title={isLive ? `${seasonSel} Standings` : `${seasonSel} Final Standings`}
            value={
              isLive ? (
                <BarTotal label="Status" value="In Progress" />
              ) : selSummary?.champion ? (
                <BarTotal
                  label="Champion"
                  value={<TeamName team={{ name: selSummary.champion.teamName }} manager={who(selSummary.champion.key).firstName} className="max-w-[40vw] sm:max-w-none" />}
                />
              ) : undefined
            }
          >
            {/* phones */}
            <ul className={cn(FLAT, "md:hidden")}>
              {isLive
                ? standings.map((r) => {
                    const m = who(history.ownerOf(r.team.id, ctx.season) ?? `team:${r.team.id}`);
                    const mine = r.team.id === ctx.myTeam?.id;
                    return (
                      <ExpandRow
                        key={r.team.id}
                        summary={
                          <>
                            <RankNum n={r.rank} />
                            <TeamLogo team={r.team} size={40} round />
                            <span className="min-w-0 flex-1">
                              <span className="flex min-w-0 items-baseline">
                                <TeamName team={r.team} manager={m.userId ? null : undefined} className="text-subhead font-bold text-ink" />
                                {mine && <YouTag />}
                                {!m.userId && <OpenTag />}
                              </span>
                              <span className="block truncate text-footnote text-muted">
                                {m.userId ? m.name : openTeamLine(r.team.id)}
                                {bracket.has(r.team.id) ? " · Playoffs" : ""}
                              </span>
                            </span>
                            <NumCol label="Record" value={record(r.wins, r.losses, r.ties)} />
                          </>
                        }
                      >
                        <StatGrid
                          cols={3}
                          items={[
                            { label: "PF", value: fmtPts(r.pointsFor, 1) },
                            { label: "PA", value: fmtPts(r.pointsAgainst, 1) },
                            { label: "Streak", value: r.streak || "—" },
                          ]}
                        />
                        <div className="mt-2">
                          <MoreLink href={`/teams/${r.team.id}`}>Team</MoreLink>
                        </div>
                      </ExpandRow>
                    );
                  })
                : archived.map((t) => {
                    const m = who(t.ownerId ?? history.ownerOf(t.teamId, t.season) ?? `team:${t.teamId}`);
                    const team = teamOf(t.teamId);
                    return (
                      <ExpandRow
                        key={t.id}
                        summary={
                          <>
                            <span className="t-figure w-8 shrink-0 text-center text-rank text-muted">{t.finalRank ? ordinal(t.finalRank) : "—"}</span>
                            {team ? <TeamLogo team={team} size={40} round /> : <Avatar name={t.teamName} size={40} />}
                            <span className="min-w-0 flex-1">
                              <span className="flex min-w-0 items-baseline">
                                <TeamName team={{ name: t.teamName }} manager={prefixBeside(m)} className="truncate text-subhead font-bold text-ink" />
                                {!m.userId && <OpenTag />}
                              </span>
                              <span className="block truncate text-footnote text-muted">
                                {m.userId ? m.name : "No manager"}
                                {t.champion ? " · Champion" : t.runnerUp ? " · Runner-up" : t.madePlayoffs ? " · Playoffs" : ""}
                              </span>
                            </span>
                            {t.champion && <Icon name="trophy" size={18} className="shrink-0 text-gold" title="Champion" />}
                            <NumCol label="Record" value={record(t.wins, t.losses, t.ties)} />
                          </>
                        }
                      >
                        <StatGrid
                          cols={3}
                          items={[
                            { label: "PF", value: fmtPts(t.pointsFor, 1) },
                            { label: "PA", value: fmtPts(t.pointsAgainst, 1) },
                            { label: "Reg. Season", value: t.regularSeasonRank ? ordinal(t.regularSeasonRank) : "—" },
                          ]}
                        />
                        {t.notes && <p className="mt-2 text-footnote text-muted">{dashRecords(t.notes)}</p>}
                      </ExpandRow>
                    );
                  })}
              {!isLive && archived.length === 0 && <li className="py-6 text-center text-callout text-muted">Final standings for {seasonSel} weren&apos;t archived.</li>}
            </ul>
            {/* md+ */}
            <div className="hidden overflow-x-auto md:block">
              <table className="tbl w-full">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className="w-10 !text-center">{isLive ? "Rank" : "Finish"}</th>
                    <th className="text-left">Team</th>
                    <th className="num">W–L–T</th>
                    <th className="num">PF</th>
                    <th className="num">PA</th>
                    <th className="num">{isLive ? "Streak" : "Reg. Season"}</th>
                    <th className="text-left">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {isLive
                    ? standings.map((r) => {
                        const m = who(history.ownerOf(r.team.id, ctx.season) ?? `team:${r.team.id}`);
                        const inBracket = bracket.has(r.team.id);
                        return (
                          <tr key={r.team.id} className={cn(r.team.id === ctx.myTeam?.id && "row-mine")}>
                            <td className="text-center">{r.rank}</td>
                            <td>
                              <Link href={`/teams/${r.team.id}`} className="flex items-center gap-2 [@media(hover:hover)]:hover:underline">
                                <TeamLogo team={r.team} size={24} />
                                <span className="min-w-0">
                                  <span className="flex min-w-0 items-baseline">
                                    <TeamName team={r.team} manager={m.userId ? null : undefined} className="truncate font-bold" />
                                    {!m.userId && <OpenTag />}
                                  </span>
                                  <span className="block truncate text-footnote text-muted">{m.userId ? m.name : openTeamLine(r.team.id)}</span>
                                </span>
                              </Link>
                            </td>
                            <td className="num font-bold">{record(r.wins, r.losses, r.ties)}</td>
                            <td className="num">{fmtPts(r.pointsFor, 1)}</td>
                            <td className="num">{fmtPts(r.pointsAgainst, 1)}</td>
                            <td className="num">{r.streak || "—"}</td>
                            <td>
                              {inBracket ? (
                                <Badge variant="status" tone="win">
                                  Playoffs
                                </Badge>
                              ) : (
                                <span className="text-footnote text-muted">In progress</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    : archived.map((t) => {
                        const m = who(t.ownerId ?? history.ownerOf(t.teamId, t.season) ?? `team:${t.teamId}`);
                        const team = teamOf(t.teamId);
                        return (
                          <tr key={t.id}>
                            <td className="text-center">{t.finalRank ? ordinal(t.finalRank) : "—"}</td>
                            <td>
                              <div className="flex items-center gap-2">
                                {team ? <TeamLogo team={team} size={24} /> : <Avatar name={t.teamName} size={24} />}
                                <span className="min-w-0">
                                  <span className="flex min-w-0 items-baseline">
                                    <TeamName team={{ name: t.teamName }} manager={prefixBeside(m)} className="truncate font-bold" />
                                    {!m.userId && <OpenTag />}
                                  </span>
                                  <span className="block truncate text-footnote text-muted">{m.userId ? m.name : "No manager"}</span>
                                </span>
                              </div>
                            </td>
                            <td className="num font-bold">{record(t.wins, t.losses, t.ties)}</td>
                            <td className="num">{fmtPts(t.pointsFor, 1)}</td>
                            <td className="num">{fmtPts(t.pointsAgainst, 1)}</td>
                            <td className="num">{t.regularSeasonRank ? ordinal(t.regularSeasonRank) : "—"}</td>
                            <td>
                              {t.champion ? (
                                <Badge variant="status" icon={<Icon name="trophy" size={11} filled className="shrink-0 text-gold" />}>
                                  Champion
                                </Badge>
                              ) : t.runnerUp ? (
                                <Badge variant="status" tone="faint">
                                  Runner-Up
                                </Badge>
                              ) : t.madePlayoffs ? (
                                <Badge variant="status" tone="win">
                                  Playoffs
                                </Badge>
                              ) : (
                                <span className="text-footnote text-muted">—</span>
                              )}
                              {t.notes && <span className="ml-1 text-footnote text-muted">{dashRecords(t.notes)}</span>}
                            </td>
                          </tr>
                        );
                      })}
                  {!isLive && archived.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-callout text-muted">
                        Final standings for {seasonSel} weren&apos;t archived.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {isLive && <SeeAll href="/standings">Full Standings</SeeAll>}
          </SectionBar>
        </>
      )}
    </PageFrame>
  );
}
