// Schedule (v4) — "Who do I play, when, and how have I done?"
// Large title (+ where the season is) → [My Games · All Games].
// My Games: the team chooser (any team), the KPI trio (Record · Points For with its rank · Against), then "Regular
// Season" (one row per week: opponent disc, vs / at, Week n + date; right: Final W/L + score, Live, the odds over the
// projections, or Upcoming; the current week marked), "Playoffs" (WEEKS a–b from the settings: real games once set,
// round 1 "if the season ended today", later rounds "Set when the round before ends"), Strength of Schedule and Key
// Dates. All Games: week chips + the Scores game blocks for that week (the league view), My Next Games, Key Dates.
// URL: ?team=<id> (another team) · ?view=all (or the old ?view=league) · &week=n.
import Link from "next/link";
import { CalendarClock, CalendarDays, Flag, Trophy } from "lucide-react";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { loadPlayoffProjection, loadSchedule, type PlayoffProjection, type ScheduleGame, type WeekInfo } from "@/lib/live/schedule";
import { loadScoreboard } from "@/lib/live/queries";
import { fmtScore, playoffWeekInfo, regularSeasonLastWeek, wpPercent } from "@/lib/live/format";
import { playoffSchedule, roundHeading } from "@/lib/playoffs/structure";
import { BarTotal, ButtonCard, ButtonStack, EmptyRow, LiveDot, PageHeader, SectionBar, SeeAll, SegmentedLinks, SummaryStrip, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { WeekBanner } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { LiveScoreboard } from "@/components/scoring/live-scoreboard";
import { kickoffText, WeekPills } from "@/components/scoring/bits";
import { gameResultFor, legLabel } from "@/components/scoring/playoff-game";
import { cn, ordinal } from "@/lib/utils";
import { myGameState, pctText, playoffOutlook, sidesFor, sosRanks, strengthOfSchedule } from "./logic";
import { TeamPicker } from "./team-picker";

export const metadata = { title: "Schedule" };

type Data = Awaited<ReturnType<typeof loadSchedule>>;
type SP = { team?: string; view?: string; week?: string };

function dayText(d: string | null, tz: string, weekday = true) {
  return d ? new Intl.DateTimeFormat("en-US", { ...(weekday ? { weekday: "short" as const } : {}), month: "short", day: "numeric", timeZone: tz }).format(new Date(d)) : null;
}

function recordText(s: { wins: number; losses: number; ties: number }) {
  return `${s.wins}–${s.losses}${s.ties ? `–${s.ties}` : ""}`;
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { settings } = ctx;
  const tz = settings.general.timezone;
  const myId = ctx.myTeam?.id ?? null;
  const data = await loadSchedule(ctx);
  const teamParam = sp.team && data.standings.has(sp.team) ? sp.team : null;
  const allView = sp.view === "all" || sp.view === "league" || (!teamParam && !myId);
  const teamId = allView ? null : (teamParam ?? myId);
  const lastRegular = regularSeasonLastWeek(settings);
  const nowInfo = playoffWeekInfo(ctx.week, settings);
  const subtitle = nowInfo
    ? `Week ${ctx.week} · ${nowInfo.label}`
    : ctx.week <= lastRegular
      ? `Week ${ctx.week} of ${lastRegular} · Playoffs start Week ${settings.playoffs.startWeek}`
      : `Week ${ctx.week}`;
  const firstTeam = data.teams[0]?.id ?? null;
  const views = [
    { key: "team", label: myId ? "My Games" : "Team Games", href: myId ? "/schedule" : firstTeam ? `/schedule?team=${firstTeam}` : "/schedule" },
    { key: "all", label: "All Games", href: "/schedule?view=all" },
  ];

  return (
    <div>
      <PageHeader title="Schedule" subtitle={subtitle} />
      <SegmentedLinks ariaLabel="Schedule view" options={views} active={allView ? "all" : "team"} full className="mb-4 md:max-w-sm" />
      {data.games.length === 0 ? (
        <SectionBar title="Schedule">
          <EmptyRow icon={<CalendarDays aria-hidden />} title="No Schedule Yet" sub="The commissioner hasn't generated this season's schedule." />
        </SectionBar>
      ) : allView ? (
        <AllGames ctx={ctx} data={data} week={sp.week} myId={myId} tz={tz} />
      ) : (
        <MyGames ctx={ctx} data={data} teamId={teamId!} myId={myId} tz={tz} />
      )}
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;

// ───────── My Games ─────────

async function MyGames({ ctx, data, teamId, myId, tz }: { ctx: Ctx; data: Data; teamId: string; myId: string | null; tz: string }) {
  const { settings } = ctx;
  const s = data.standings.get(teamId)!;
  const mine = teamId === myId;
  const decimals = settings.scoring.decimals;
  const [projection, managerNames] = await Promise.all([loadPlayoffProjection(ctx, data.standings), loadManagerFirstNames(ctx.league.id)]);
  // the plain "Avery - Gridiron Gang" (title attributes); rendered names use <TeamName>, which finds the first name itself
  const label = (t: { id: string; name: string }) => teamLabel(t.name, managerNames[t.id]);
  const games = data.games.filter((g) => !!sidesFor(g, teamId));
  const byWeek = new Map<number, ScheduleGame[]>();
  for (const g of games) byWeek.set(g.week, [...(byWeek.get(g.week) ?? []), g]);
  const weekBy = new Map(data.weeks.map((w) => [w.week, w]));
  const regular = data.weeks.filter((w) => w.isRegular);
  const played = games.filter((g) => !g.isPlayoff && g.status === "FINAL").length;
  const regularGames = games.filter((g) => !g.isPlayoff).length;
  const pf = data.pfRank.get(teamId);
  const pctOf = (id: string) => data.standings.get(id)?.pct;
  const sos = strengthOfSchedule(data.games, teamId, pctOf);
  const sosRank = sosRanks(data.games, [...data.standings.keys()], pctOf).get(teamId) ?? null;
  const ps = playoffSchedule(settings, data.standings.size);

  return (
    <>
      <div className="mb-4 flex min-w-0 items-center gap-2">
        <TeamPicker value={teamId} myTeamId={myId} teams={data.teams} />
        {!mine && myId && (
          <Link href="/schedule" className="-my-2 inline-flex min-h-11 shrink-0 items-center px-1 text-callout font-semibold text-brand-600 dark:text-brand-400">
            My Games
          </Link>
        )}
      </div>
      <SummaryStrip
        items={[
          { label: "Record", value: recordText(s), sub: `${ordinal(s.rank)}${s.streak ? ` · ${s.streak}` : ""}`, href: "/standings" },
          {
            label: "Points For",
            value: (
              <>
                {fmtScore(s.pointsFor, 1)}
                {pf ? <span className="ml-1 text-footnote font-normal text-muted">{ordinal(pf)}</span> : null}
              </>
            ),
            title: `Points for: ${fmtScore(s.pointsFor)}${pf ? ` (${ordinal(pf)} in the league)` : ""}`,
          },
          { label: "Against", value: fmtScore(s.pointsAgainst, 1), title: `Points against: ${fmtScore(s.pointsAgainst)}` },
        ]}
      />

      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <div className="min-w-0 space-y-6">
          <SectionBar
            id="regular-season"
            title="Regular Season"
            value={<BarTotal label="Played" value={`${played} of ${regularGames}`} />}
            info={<p>Tap a week for its box score. Before kickoff a row shows the win chance over both lineups&apos; projected points; dates are in the league&apos;s time zone.</p>}
          >
            <ul>
              {regular.flatMap((w) => {
                const list = byWeek.get(w.week) ?? [];
                if (!list.length) return [<ByeRow key={w.week} w={w} tz={tz} current={w.week === ctx.week} />];
                return list.map((g) => <GameRow key={g.id} g={g} teamId={teamId} w={w} tz={tz} current={w.week === ctx.week} decimals={decimals} label={label} />);
              })}
            </ul>
          </SectionBar>

          {ps.plan.rounds > 0 && (
            <SectionBar
              id="playoffs"
              title="Playoffs"
              value={<BarTotal label="Weeks" value={ps.firstWeek === ps.lastWeek ? ps.firstWeek : `${ps.firstWeek}–${ps.lastWeek}`} />}
              info={
                <p>
                  The top {Math.min(settings.playoffs.teams, data.standings.size)} teams make the playoffs. Until the bracket is seeded, round 1 shows the game this team
                  would play if the season ended today.
                </p>
              }
            >
              <ul>
                {ps.roundWeeks.flatMap((weeks, i) => {
                  const round = i + 1;
                  const roundName = roundHeading(round, ps.plan.rounds);
                  const mineIn = weeks.flatMap((wk) => byWeek.get(wk) ?? []);
                  if (mineIn.length) return mineIn.map((g) => <GameRow key={g.id} g={g} teamId={teamId} w={weekBy.get(g.week)} tz={tz} current={g.week === ctx.week} decimals={decimals} prefix={g.label ?? roundName} label={label} />);
                  const leagueHas = data.games.some((g) => weeks.includes(g.week));
                  const when = weeks.length > 1 ? `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}` : `Week ${weeks[0]}`;
                  if (leagueHas) return [<RoundRow key={round} title={roundName} sub={`${when} · No game for ${mine ? "you" : s.team.abbrev}`} />];
                  if (round === 1) return [<ProjectionRow key={round} label={roundName} when={when} projection={projection} teamId={teamId} data={data} teamLabel={label} />];
                  return [<RoundRow key={round} title={roundName} sub={`${when} · Set when the round before ends`} />];
                })}
              </ul>
            </SectionBar>
          )}
        </div>

        <aside className="min-w-0 space-y-6">
          <SectionBar
            id="strength"
            title="Strength of Schedule"
            value={<BarTotal label="Left" value={pctText(sos.remaining.avg)} />}
            info={<p>The average win percentage of the opponents in regular-season games, from today&apos;s standings. Rank 1 is the league&apos;s hardest remaining schedule.</p>}
          >
            <ul>
              <ValueRow
                title="Remaining Opponents"
                sub={sos.remaining.games ? `${sos.remaining.games} ${sos.remaining.games === 1 ? "game" : "games"}${sosRank ? ` · ${ordinal(sosRank)} hardest` : ""}` : "Regular season complete"}
                label="Win %"
                value={pctText(sos.remaining.avg)}
              />
              <ValueRow title="Played Opponents" sub={`${sos.played.games} ${sos.played.games === 1 ? "game" : "games"}`} label="Win %" value={pctText(sos.played.avg)} />
            </ul>
          </SectionBar>
          <KeyDates data={data} currentWeek={ctx.week} tz={tz} />
        </aside>
      </div>
    </>
  );
}

const ROW = "flex min-h-16 items-center gap-3 py-2";
const LINK_ROW = cn(ROW, "transition-colors duration-press active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken/60");

/** The right column: a caps label over a condensed number (or a quiet line). */
function Right({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      <span className="flex items-center gap-1 whitespace-nowrap font-label text-label uppercase text-muted">{label}</span>
      <span className="whitespace-nowrap font-score text-score-row text-ink">{children}</span>
    </span>
  );
}

function ResultLetter({ r }: { r: "W" | "L" | "T" }) {
  return <span className={cn("mr-1 font-sans text-headline", r === "W" ? "text-win" : r === "L" ? "text-loss" : "text-muted")}>{r}</span>;
}

function WeekLine({ week, w, tz, current }: { week: number; w: WeekInfo | undefined; tz: string; current: boolean }) {
  const d = dayText(w?.start ?? null, tz);
  return (
    <span className="block truncate text-footnote text-muted">
      Week {week}
      {current ? (
        <>
          {" · "}
          <span className="font-semibold text-brand-600 dark:text-brand-400">This Week</span>
        </>
      ) : null}
      {d ? ` · ${d}` : ""}
    </span>
  );
}

function GameRow({
  g,
  teamId,
  w,
  tz,
  current,
  decimals,
  prefix,
  label,
}: {
  g: ScheduleGame;
  teamId: string;
  w: WeekInfo | undefined;
  tz: string;
  current: boolean;
  decimals: number;
  prefix?: string | null;
  /** the plain "Avery - Gridiron Gang" (the title attribute) */
  label: (t: { id: string; name: string }) => string;
}) {
  const sides = sidesFor(g, teamId)!;
  const opp = sides.opp;
  const name = opp ? `${sides.home ? "vs" : "at"} ${opp.team.name}` : "Bye";
  const f = (n: number) => fmtScore(n, decimals);
  let right: React.ReactNode;
  if (g.game) {
    // a week of a multi-week playoff game: the game's combined score once it has started, its result once decided
    const game = g.game;
    const [a, b] = sides.home ? [game.homeTotal, game.awayTotal] : [game.awayTotal, game.homeTotal];
    const res = gameResultFor(game, teamId);
    const started = game.parts.some((p) => p.status !== "UPCOMING");
    const wp = g.homeWinProb === null ? null : sides.home ? g.homeWinProb : 1 - g.homeWinProb;
    right = res ? (
      <Right label={`Final · ${game.legs} Wks`}>
        <ResultLetter r={res} />
        {f(a)}–{f(b)}
      </Right>
    ) : started ? (
      <Right
        label={
          <>
            {g.status === "LIVE" && <LiveDot />}
            {legLabel(game)}
          </>
        }
      >
        {f(a)}–{f(b)}
      </Right>
    ) : (
      <Right label={wp === null ? legLabel(game) : `${wpPercent(wp)}% To Win`}>
        <span className="text-muted">–</span>
      </Right>
    );
  } else {
    const st = myGameState(g, teamId);
    right =
      st.kind === "final" ? (
        <Right label="Final">
          <ResultLetter r={st.result} />
          {f(st.mine)}–{f(st.theirs)}
        </Right>
      ) : st.kind === "live" ? (
        <Right
          label={
            <>
              <LiveDot />
              Live
            </>
          }
        >
          <span className={st.mine >= st.theirs ? "" : "text-muted"}>{f(st.mine)}</span>–<span className={st.mine >= st.theirs ? "text-muted" : ""}>{f(st.theirs)}</span>
        </Right>
      ) : st.kind === "pre" ? (
        <Right label={st.winProb === null ? "Projected" : `${wpPercent(st.winProb)}% To Win`}>
          <span className="text-muted">
            {fmtScore(st.mine, 1)}–{fmtScore(st.theirs, 1)}
          </span>
        </Right>
      ) : (
        <Right label="Upcoming">
          <span className="text-muted">–</span>
        </Right>
      );
  }
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={`/scoring/${g.id}`} aria-current={current ? "date" : undefined} aria-label={`Week ${g.week}${prefix ? `, ${prefix}` : ""}: ${name} — box score`} className={LINK_ROW}>
        {opp ? <TeamLogo team={opp.team} size={40} /> : <Disc icon={<CalendarDays aria-hidden />} />}
        <span className="min-w-0 flex-1">
          <OppLine prefix={prefix} home={sides.home} opp={opp?.team ?? null} title={opp ? label(opp.team) : undefined} />
          <WeekLine week={g.week} w={w} tz={tz} current={current} />
        </span>
        {right}
      </Link>
    </li>
  );
}

function Disc({ icon, tone }: { icon: React.ReactNode; tone?: "gold" }) {
  return (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken [&>svg]:h-[18px] [&>svg]:w-[18px]", tone === "gold" ? "text-gold-700 dark:text-gold-400" : "text-muted")} aria-hidden>
      {icon}
    </span>
  );
}

/**
 * A game row's headline: "[Semifinals] vs Avery - Gridiron Gang" (or "at …"; "Bye" without an opponent). One line: the
 * round and "vs" / "at" stay whole, the opponent's name is the kit's TeamName (its first name whole, the team name
 * giving way with "…").
 */
function OppLine({ prefix, home, opp, title }: { prefix?: string | null; home: boolean; opp: { id: string; name: string } | null; title?: string }) {
  const lead = prefix ? `${prefix} ` : "";
  if (!opp) return <span className="block truncate text-headline text-ink">{lead}Bye</span>;
  return (
    <span className="flex min-w-0 items-baseline text-headline text-ink" title={title}>
      <span className="shrink-0 whitespace-pre">
        {lead}
        {home ? "vs" : "at"}{" "}
      </span>
      <TeamName team={opp} />
    </span>
  );
}

function ByeRow({ w, tz, current }: { w: WeekInfo; tz: string; current: boolean }) {
  return (
    <li className={cn(ROW, "border-b border-line last:border-b-0")} aria-current={current ? "date" : undefined}>
      <Disc icon={<CalendarDays aria-hidden />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-headline text-muted">Bye Week</span>
        <WeekLine week={w.week} w={w} tz={tz} current={current} />
      </span>
    </li>
  );
}

function RoundRow({ title, sub, lead, href = "/playoffs" }: { title: React.ReactNode; sub: React.ReactNode; lead?: React.ReactNode; href?: string }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={href} className={LINK_ROW}>
        {lead ?? <Disc icon={<Trophy aria-hidden />} tone="gold" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-headline text-ink">{title}</span>
          <span className="block truncate text-footnote text-muted">{sub}</span>
        </span>
        <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
      </Link>
    </li>
  );
}

function ProjectionRow({
  label,
  when,
  projection,
  teamId,
  data,
  teamLabel: tl,
}: {
  label: string;
  when: string;
  projection: PlayoffProjection | null;
  teamId: string;
  data: Data;
  teamLabel: (t: { id: string; name: string }) => string;
}) {
  const tag = projection?.seeded ? "seeded" : "if the season ended today";
  if (!projection || !projection.pairings) return <RoundRow title={label} sub={`${when} · Seeds are set when the regular season ends`} />;
  const out = playoffOutlook(projection.seeds, teamId, projection.pairings);
  if (out.kind === "out") return <RoundRow title={label} sub={`${when} · Outside the top ${projection.seeds.length} ${projection.seeded ? "seeds" : "today"}`} />;
  if (out.kind === "bye") return <RoundRow title={`${label}: Bye`} sub={`${when} · #${out.seed} seed · ${tag}`} />;
  const opp = data.standings.get(out.oppTeamId);
  if (!opp) return <RoundRow title={label} sub={`${when} · ${tag}`} />;
  return (
    <RoundRow
      lead={<TeamLogo team={opp.team} size={40} />}
      title={<OppLine prefix={label} home={out.home} opp={opp.team} title={tl(opp.team)} />}
      sub={`${when} · #${out.seed} vs #${out.oppSeed} · ${tag}`}
    />
  );
}

function ValueRow({ title, sub, label, value }: { title: React.ReactNode; sub: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <li className={cn(ROW, "border-b border-line last:border-b-0")}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-headline text-ink">{title}</span>
        <span className="block truncate text-footnote text-muted">{sub}</span>
      </span>
      <Right label={label}>{value}</Right>
    </li>
  );
}

function KeyDates({ data, currentWeek, tz }: { data: Data; currentWeek: number; tz: string }) {
  return (
    <SectionBar id="key-dates" title="Key Dates" info={<p>From the league settings. Times are in the league&apos;s time zone ({tz.replace(/_/g, " ")}).</p>}>
      <ul>
        {data.keyDates.map((k) => {
          const past = k.week < currentWeek;
          const now = k.week === currentWeek;
          const when = dayText(k.start, tz);
          return (
            <li key={k.key} className={cn(ROW, "border-b border-line last:border-b-0")}>
              <Disc icon={k.key === "championship" ? <Trophy aria-hidden /> : k.key === "trade" ? <CalendarClock aria-hidden /> : <Flag aria-hidden />} tone={k.key === "championship" ? "gold" : undefined} />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-headline", past ? "text-muted" : "text-ink")}>{k.label}</span>
                <span className="block truncate text-footnote text-muted" title={k.detail}>
                  {[`Week ${k.week}`, when, k.detail !== `Week ${k.week}` ? k.detail : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              {past ? (
                <span className="shrink-0 font-label text-label uppercase text-muted">Passed</span>
              ) : now ? (
                <span className="shrink-0 font-label text-label uppercase text-brand-600 dark:text-brand-400">This Week</span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </SectionBar>
  );
}

// ───────── All Games ─────────

async function AllGames({ ctx, data, week: weekParam, myId, tz }: { ctx: Ctx; data: Data; week: string | undefined; myId: string | null; tz: string }) {
  const { settings } = ctx;
  const maxWeek = Math.max(lastFantasyWeek(settings), ctx.week, ...data.weeks.map((w) => w.week));
  const firstWeek = Math.min(settings.general.firstWeek, ctx.week);
  const requested = Number.parseInt(weekParam ?? "", 10);
  const week = Number.isFinite(requested) ? Math.min(maxWeek, Math.max(firstWeek, requested)) : Math.min(maxWeek, Math.max(firstWeek, ctx.week));
  const hrefFor = (w: number) => (w === ctx.week ? "/schedule?view=all" : `/schedule?view=all&week=${w}`);
  const markers: Record<number, string> = {};
  for (let w = settings.playoffs.startWeek; w <= maxWeek; w++) {
    const info = playoffWeekInfo(w, settings);
    if (info) markers[w] = info.label;
  }
  const { cards, games } = await loadScoreboard(ctx, week);
  const playoff = playoffWeekInfo(week, settings);
  const firstKickoff = games.filter((g) => g.state === "pre").sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  const kickoff = firstKickoff ? kickoffText(firstKickoff, tz) : null;
  const prevHref = week > firstWeek ? hrefFor(week - 1) : null;
  const nextHref = week < maxWeek ? hrefFor(week + 1) : null;
  const projection = !cards.length && playoff?.round === 1 ? await loadPlayoffProjection(ctx, data.standings) : null;

  return (
    <>
      <WeekPills weeks={Array.from({ length: maxWeek - firstWeek + 1 }, (_, i) => firstWeek + i)} active={week} current={ctx.week} hrefFor={hrefFor} markers={markers} />
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <div className="min-w-0">
          {cards.length ? (
            <LiveScoreboard leagueId={ctx.league.id} week={week} cards={cards} decimals={settings.scoring.decimals} kickoff={kickoff} prevHref={prevHref} nextHref={nextHref} myTeamId={myId} />
          ) : (
            <section aria-label={`Week ${week} matchups`}>
              <WeekBanner prevHref={prevHref} nextHref={nextHref} prevLabel={`Previous Week (Week ${week - 1})`} nextLabel={`Next Week (Week ${week + 1})`}>
                <span className="truncate">
                  Week {week}
                  {playoff ? ` · ${playoff.label}` : ""}
                </span>
              </WeekBanner>
              {projection?.pairings ? (
                <ProjectedRound projection={projection} data={data} myId={myId} />
              ) : (
                <EmptyRow
                  icon={<Trophy aria-hidden />}
                  title={playoff ? "Matchups Aren’t Set Yet" : `No Games in Week ${week}`}
                  sub={playoff ? `${playoff.label} games are set when the round before ends.` : "There are no fantasy games scheduled this week."}
                />
              )}
              {playoff && (
                <ButtonStack className="mt-4">
                  <ButtonCard href="/playoffs" icon={<Trophy aria-hidden />} title="Open Bracket" subtitle="Seeds, every round and the title odds" />
                </ButtonStack>
              )}
            </section>
          )}
          <SeeAll href={week === ctx.week ? "/scoring" : `/scoring?week=${week}`}>Scores, NFL Games and Big Plays</SeeAll>
        </div>
        <aside className="min-w-0 space-y-6">
          {myId && <NextGames myId={myId} data={data} tz={tz} />}
          <KeyDates data={data} currentWeek={ctx.week} tz={tz} />
        </aside>
      </div>
    </>
  );
}

/** Round 1 before it is set: every pairing the current seeds would give ("if the season ended today"). */
function ProjectedRound({ projection, data, myId }: { projection: PlayoffProjection; data: Data; myId: string | null }) {
  const bySeed = new Map(projection.seeds.map((s) => [s.seed, s]));
  const team = (seed: number | null) => {
    const e = seed === null ? null : bySeed.get(seed);
    const row = e ? data.standings.get(e.teamId) : undefined;
    return e && row ? { e, t: row.team, rec: recordText(row) } : null;
  };
  const line = (x: ReturnType<typeof team>, key: string) =>
    x ? (
      <span key={key} className="flex h-10 min-w-0 items-center gap-3">
        <TeamLogo team={x.t} size={32} />
        <span className="flex min-w-0 flex-1 items-baseline">
          <span className="mr-1.5 shrink-0 font-label text-label text-muted">#{x.e.displaySeed}</span>
          <TeamName team={x.t} className="text-headline text-ink" />
          {x.t.id === myId && <YouTag />}
        </span>
        <span className="numeral shrink-0 text-footnote text-muted">{x.rec}</span>
      </span>
    ) : (
      <span key={key} className="flex h-10 items-center pl-11 text-footnote font-semibold text-muted">
        Bye
      </span>
    );
  return (
    <SectionBar title={projection.seeded ? "Round 1 Seeds" : "If the Season Ended Today"} value={<BarTotal label="Teams" value={projection.seeds.length} />} className="mt-3" sticky={false}>
      <ul>
        {projection.pairings!.map((p, i) => (
          <li key={i} className="border-b border-line py-2 last:border-b-0">
            {line(team(p.home), "h")}
            {line(team(p.away), "a")}
          </li>
        ))}
      </ul>
    </SectionBar>
  );
}

/** My next three games (All Games view; My Games already lists them). */
function NextGames({ myId, data, tz }: { myId: string; data: Data; tz: string }) {
  const weekBy = new Map(data.weeks.map((w) => [w.week, w]));
  const upcoming = data.games.filter((g) => g.status !== "FINAL" && !!sidesFor(g, myId)).slice(0, 3);
  return (
    <SectionBar id="next" title="My Next Games" value={<Link href="/schedule" className="relative text-callout text-brand-600 after:absolute after:inset-x-0 after:-inset-y-3.5 dark:text-brand-400">See All ›</Link>}>
      {upcoming.length ? (
        <ul>
          {upcoming.map((g) => {
            const s = sidesFor(g, myId)!;
            const wp = g.homeWinProb === null ? null : s.home ? g.homeWinProb : 1 - g.homeWinProb;
            const d = dayText(weekBy.get(g.week)?.start ?? null, tz);
            return (
              <li key={g.id} className="border-b border-line last:border-b-0">
                <Link href={`/scoring/${g.id}`} className={LINK_ROW}>
                  {s.opp ? <TeamLogo team={s.opp.team} size={40} /> : <Disc icon={<CalendarDays aria-hidden />} />}
                  <span className="min-w-0 flex-1">
                    <OppLine home={s.home} opp={s.opp?.team ?? null} />
                    <span className="block truncate text-footnote text-muted">{[`Week ${g.week}`, g.label, d, s.opp?.team.record].filter(Boolean).join(" · ")}</span>
                  </span>
                  {g.status === "LIVE" ? (
                    <Right
                      label={
                        <>
                          <LiveDot />
                          Live
                        </>
                      }
                    >
                      {fmtScore(s.me!.score, 1)}
                    </Right>
                  ) : (
                    <Right label={wp === null ? "Upcoming" : "To Win"}>{wp === null ? <span className="text-muted">–</span> : `${wpPercent(wp)}%`}</Right>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyRow icon={<CalendarDays aria-hidden />} title="No Games Left" sub="Your season is complete." />
      )}
    </SectionBar>
  );
}
