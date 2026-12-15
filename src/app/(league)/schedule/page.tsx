// Schedule (Press Box) — "Who do I play, when, and how have I done?"
// Kicker: the page's own fact (My Games: the team's place, streak and games played; All Games: weeks played) → large
// title → the [My Games · All Games] switch.
// My Games: the team chooser (any team); This Week (the current game pinned on top — the live score, the odds over the
// projections, or the result — or, in a bye week, the Next Game); Regular Season (its bar value is the Record ·
// Points For · Against trio; one row per week: opponent disc, vs / at, Week n + date; right: W/L + score, Live, the
// odds over the projections, or Upcoming; the current week marked); Playoffs (each round with its real first game
// day: real games once set, round 1 a pointer to the bracket — "Your Path: Bye, Then the 4/5 Winner" — later rounds
// "Set when the round before ends"); Strength of Schedule and the Key Dates shown nowhere else on the page.
// All Games: the compact season schedule. Week chips jump to a week; one block per week ("Week n · Quarterfinals",
// its first game day and "Scores ›" to that week's scoreboard), one line per game (away score–score home, my game
// tagged; a tap opens the box score). The current week carries the status-only banner (weekState: "Live · 2 NFL
// Games", "Next Mon 8:15 PM", "Final"). Key Dates beside it.
// URL: ?team=<id> (another team) · ?view=all (or the old ?view=league) · &week=n (All Games: that week's chip marked
// and its block scrolled into view).
import Link from "next/link";
import { CalendarClock, CalendarDays, Flag, Trophy } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { loadPlayoffProjection, loadSchedule, type PlayoffProjection, type ScheduleGame, type ScheduleSide, type WeekInfo } from "@/lib/live/schedule";
import { fmtScore, matchupsStatus, wpPercent } from "@/lib/live/format";
import { playoffSchedule, roundHeading } from "@/lib/playoffs/structure";
import { BarTotal, EmptyRow, LiveDot, PageHeader, SectionBar, SegmentedLinks, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { Icon } from "@/components/ui/icons";
import { WeekStatusBanner } from "@/components/scoring/live-scoreboard";
import { WeekPills } from "@/components/scoring/bits";
import { gameResultFor, legLabel } from "@/components/scoring/playoff-game";
import { cn, ordinal, record } from "@/lib/utils";
import { myGameState, pctText, playoffOutlook, sidesFor, sosRanks, strengthOfSchedule } from "./logic";
import { TeamPicker, WeekIntoView } from "./team-picker";

export const metadata = { title: "Schedule" };

type Data = Awaited<ReturnType<typeof loadSchedule>>;
type SP = { team?: string; view?: string; week?: string };
type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;

function dayText(d: string | null, tz: string, weekday = true) {
  return d ? new Intl.DateTimeFormat("en-US", { ...(weekday ? { weekday: "short" as const } : {}), month: "short", day: "numeric", timeZone: tz }).format(new Date(d)) : null;
}

/** "Week 15 · Thu, Dec 17" / "Weeks 16–17 · Thu, Dec 24": a round's weeks with the real first game day. */
function weeksWhen(weeks: number[], weekBy: Map<number, WeekInfo>, tz: string) {
  const first = weeks[0]!;
  const last = weeks[weeks.length - 1]!;
  return [weeks.length > 1 ? `Weeks ${first}–${last}` : `Week ${first}`, dayText(weekBy.get(first)?.start ?? null, tz)].filter(Boolean).join(" · ");
}

/** My Games kicker: the team's place, streak and regular-season games played ("1st place · W5 · 11 of 14 played"). */
function teamLine(data: Data, teamId: string): string {
  const s = data.standings.get(teamId);
  const games = data.games.filter((g) => !g.isPlayoff && !!sidesFor(g, teamId));
  const played = games.filter((g) => g.status === "FINAL").length;
  if (!s || played === 0) return games.length ? `${games.length} regular-season games` : "";
  return [`${ordinal(s.rank)} place`, s.streak || null, `${played} of ${games.length} played`].filter(Boolean).join(" · ");
}

/** All Games kicker: how much of the season is played ("13 of 17 weeks played"). */
function seasonLineAll(data: Data): string {
  const done = data.weeks.filter((w) => {
    const games = data.games.filter((g) => g.week === w.week);
    return games.length > 0 && games.every((g) => g.status === "FINAL");
  }).length;
  return data.weeks.length ? `${done} of ${data.weeks.length} weeks played` : "";
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const tz = ctx.settings.general.timezone;
  const myId = ctx.myTeam?.id ?? null;
  const data = await loadSchedule(ctx);
  const teamParam = sp.team && data.standings.has(sp.team) ? sp.team : null;
  const allView = sp.view === "all" || sp.view === "league" || (!teamParam && !myId);
  const teamId = allView ? null : (teamParam ?? myId);
  const firstTeam = data.teams[0]?.id ?? null;
  const views = [
    { key: "team", label: myId ? "My Games" : "Team Games", href: myId ? "/schedule" : firstTeam ? `/schedule?team=${firstTeam}` : "/schedule" },
    { key: "all", label: "All Games", href: "/schedule?view=all" },
  ];
  const kicker = data.games.length === 0 ? "" : allView ? seasonLineAll(data) : teamLine(data, teamId!);

  return (
    <div>
      <PageHeader title="Schedule" subtitle={kicker || undefined} />
      <SegmentedLinks ariaLabel="Schedule view" variant="switch" options={views} active={allView ? "all" : "team"} className="mb-4" />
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
  const pf = data.pfRank.get(teamId);
  const pctOf = (id: string) => data.standings.get(id)?.pct;
  const sos = strengthOfSchedule(data.games, teamId, pctOf);
  const sosRank = sosRanks(data.games, [...data.standings.keys()], pctOf).get(teamId) ?? null;
  const ps = playoffSchedule(settings, data.standings.size);
  const showPlayoffs = ps.plan.rounds > 0;
  // the current game in any state; in a bye week (or once the week has no game) the next one still to play
  const pinned = games.find((g) => g.week === ctx.week) ?? games.find((g) => g.week > ctx.week && g.status !== "FINAL") ?? null;
  const rec = record(s.wins, s.losses, s.ties);
  const byes = Math.min(settings.playoffs.byes ?? 0, settings.playoffs.teams);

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

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <div className="min-w-0 space-y-6">
          {pinned && (
            <SectionBar id="this-week" title={pinned.week === ctx.week ? "This Week" : "Next Game"} sticky={false}>
              <ul>
                <GameRow g={pinned} teamId={teamId} w={weekBy.get(pinned.week)} tz={tz} current={false} decimals={decimals} prefix={pinned.isPlayoff ? pinned.label : null} label={label} />
              </ul>
            </SectionBar>
          )}

          <SectionBar
            id="regular-season"
            // the record trio needs the room on a phone: "Season" there, "Regular Season" from sm
            title={
              <>
                <span className="sm:hidden">Season</span>
                <span className="max-sm:hidden">Regular Season</span>
              </>
            }
            infoTitle="Regular Season"
            value={
              <span
                className="whitespace-nowrap"
                title={`Record ${rec} (${ordinal(s.rank)}) · Points for ${fmtScore(s.pointsFor)}${pf ? ` (${ordinal(pf)})` : ""} · Points against ${fmtScore(s.pointsAgainst)}`}
              >
                <BarTotal label="Rec" value={rec} second={{ label: "PF", value: fmtScore(s.pointsFor, 1) }} />
                <span aria-hidden className="text-footnote text-muted">
                  {" · "}
                </span>
                <BarTotal label="PA" value={fmtScore(s.pointsAgainst, 1)} />
              </span>
            }
            info={
              <>
                <p>
                  Rec is the record ({ordinal(s.rank)} in the league), PF the points for ({fmtScore(s.pointsFor)}
                  {pf ? `, ${ordinal(pf)} most` : ""}) and PA the points against ({fmtScore(s.pointsAgainst)}).
                </p>
                <p>Tap a week for its box score. Before kickoff a row shows the win chance over both lineups&apos; projected points; dates are in the league&apos;s time zone.</p>
              </>
            }
          >
            <ul>
              {regular.flatMap((w) => {
                const list = byWeek.get(w.week) ?? [];
                if (!list.length) return [<ByeRow key={w.week} w={w} tz={tz} current={w.week === ctx.week} />];
                return list.map((g) => <GameRow key={g.id} g={g} teamId={teamId} w={w} tz={tz} current={w.week === ctx.week} decimals={decimals} label={label} />);
              })}
            </ul>
          </SectionBar>

          {showPlayoffs && (
            <SectionBar
              id="playoffs"
              title="Playoffs"
              value={<BarTotal label="Weeks" value={ps.firstWeek === ps.lastWeek ? ps.firstWeek : `${ps.firstWeek}–${ps.lastWeek}`} />}
              info={
                <p>
                  The top {Math.min(settings.playoffs.teams, data.standings.size)} teams make the playoffs
                  {byes > 0 ? `, and the top ${byes === 1 ? "seed sits" : `${byes} seeds sit`} out the first round` : ""}. Until the bracket is seeded, the path shows
                  where today&apos;s standings would put {mine ? "you" : "this team"}; the bracket has every game.
                </p>
              }
            >
              <ul>
                {ps.roundWeeks.flatMap((weeks, i) => {
                  const round = i + 1;
                  const roundName = roundHeading(round, ps.plan.rounds);
                  const when = weeksWhen(weeks, weekBy, tz);
                  const mineIn = weeks.flatMap((wk) => byWeek.get(wk) ?? []);
                  if (mineIn.length) return mineIn.map((g) => <GameRow key={g.id} g={g} teamId={teamId} w={weekBy.get(g.week)} tz={tz} current={g.week === ctx.week} decimals={decimals} prefix={g.label ?? roundName} label={label} />);
                  const leagueHas = data.games.some((g) => weeks.includes(g.week));
                  if (leagueHas) return [<RoundRow key={round} title={roundName} sub={`${when} · No game for ${mine ? "you" : s.team.abbrev}`} />];
                  if (round === 1)
                    return [<PathRow key={round} who={mine ? "Your Path" : "Path"} round={roundName} when={when} projection={projection} teamId={teamId} data={data} reseed={settings.playoffs.reseed} teamLabel={label} />];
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
          {/* the playoff dates (and the field size) live in the Playoffs rows and their ⓘ */}
          <KeyDates data={data} currentWeek={ctx.week} tz={tz} omit={showPlayoffs ? ["playoffs", "championship"] : []} />
        </aside>
      </div>
    </>
  );
}

const ROW = "flex min-h-16 items-center gap-3 py-2";
const LINK_ROW = cn(ROW, "transition-colors duration-press active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken/60");

/** The right column: a caps label (live, odds, a playoff game's weeks) over a condensed number, or the number alone. */
function Right({ label, children }: { label?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      {label != null && <span className="t-label flex items-center gap-1 whitespace-nowrap text-muted">{label}</span>}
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
  let result = "";
  if (g.game) {
    // a week of a multi-week playoff game: the game's combined score once it has started, its result once decided
    const game = g.game;
    const [a, b] = sides.home ? [game.homeTotal, game.awayTotal] : [game.awayTotal, game.homeTotal];
    const res = gameResultFor(game, teamId);
    const started = game.parts.some((p) => p.status !== "UPCOMING");
    const wp = g.homeWinProb === null ? null : sides.home ? g.homeWinProb : 1 - g.homeWinProb;
    if (res) result = `, ${res === "W" ? "won" : res === "L" ? "lost" : "tied"} ${f(a)}–${f(b)}`;
    right = res ? (
      <Right label={`${game.legs} Wks`}>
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
    if (st.kind === "final") result = `, ${st.result === "W" ? "won" : st.result === "L" ? "lost" : "tied"} ${f(st.mine)}–${f(st.theirs)}`;
    // a final game needs no caps label: the W / L already says it
    right =
      st.kind === "final" ? (
        <Right>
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
      <Link
        href={`/scoring/${g.id}`}
        aria-current={current ? "date" : undefined}
        aria-label={`Week ${g.week}${prefix ? `, ${prefix}` : ""}: ${name}${result} — box score`}
        className={LINK_ROW}
      >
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

/** A playoff round without a game for this team yet: a pointer to the bracket (the sub-line wraps rather than cut). */
function RoundRow({ title, sub, lead, href = "/playoffs" }: { title: React.ReactNode; sub: React.ReactNode; lead?: React.ReactNode; href?: string }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={href} className={LINK_ROW}>
        {lead ?? <Disc icon={<Trophy aria-hidden />} tone="gold" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-headline text-ink">{title}</span>
          <span className="block text-footnote text-muted">{sub}</span>
        </span>
        <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
      </Link>
    </li>
  );
}

/**
 * Round 2 for a team on its round-1 path (a fixed bracket pairs neighbouring round-1 slots): the winner of the
 * neighbouring game ("the 4/5 Winner") or the team with the neighbouring bye ("#2"). With reseeding a bye team meets
 * the lowest seed left; a team that plays in round 1 then has no fixed next opponent.
 */
function pathNext(p: PlayoffProjection, teamId: string, reseed: boolean): string | null {
  if (!p.pairings || p.rounds < 2) return null;
  const me = p.seeds.find((s) => s.teamId === teamId);
  if (!me) return null;
  const i = p.pairings.findIndex((x) => x.home === me.seed || x.away === me.seed);
  if (i < 0) return null;
  const own = p.pairings[i]!;
  const bye = own.home === null || own.away === null;
  if (reseed) return bye ? "the Lowest Seed Left" : null;
  const nb = p.pairings[i ^ 1];
  if (!nb) return null;
  const shown = (seed: number) => p.seeds.find((s) => s.seed === seed)?.displaySeed ?? seed;
  if (nb.home !== null && nb.away !== null) return `the ${shown(nb.home)}/${shown(nb.away)} Winner`;
  const solo = nb.home ?? nb.away;
  return solo !== null ? `#${shown(solo)}` : null;
}

/** Round 1 before it is set: this team's path as a pointer to the bracket ("Your Path: Bye, Then the 4/5 Winner ›"). */
function PathRow({
  who,
  round,
  when,
  projection,
  teamId,
  data,
  reseed,
  teamLabel: tl,
}: {
  who: string;
  round: string;
  when: string;
  projection: PlayoffProjection | null;
  teamId: string;
  data: Data;
  reseed: boolean;
  teamLabel: (t: { id: string; name: string }) => string;
}) {
  const tag = projection?.seeded ? "seeded" : "if the season ended today";
  const head = `${round} · ${when}`;
  if (!projection || !projection.pairings) return <RoundRow title={who} sub={`${head} · Seeds are set when the regular season ends`} />;
  const out = playoffOutlook(projection.seeds, teamId, projection.pairings);
  if (out.kind === "out") return <RoundRow title={`${who}: Outside the Field`} sub={`${head} · Outside the top ${projection.seeds.length} ${projection.seeded ? "seeds" : "today"}`} />;
  const then = pathNext(projection, teamId, reseed);
  if (out.kind === "bye") return <RoundRow title={`${who}: Bye${then ? `, Then ${then}` : ""}`} sub={`${head} · #${out.seed} seed · ${tag}`} />;
  const opp = data.standings.get(out.oppTeamId);
  if (!opp) return <RoundRow title={who} sub={`${head} · ${tag}`} />;
  return (
    <RoundRow
      lead={<TeamLogo team={opp.team} size={40} />}
      title={<OppLine prefix={`${who}:`} home={out.home} opp={opp.team} title={tl(opp.team)} />}
      sub={`${head} · #${out.seed} vs #${out.oppSeed}${then ? ` · then ${then.toLowerCase()}` : ""} · ${tag}`}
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

function KeyDates({ data, currentWeek, tz, omit = [] }: { data: Data; currentWeek: number; tz: string; omit?: string[] }) {
  const dates = data.keyDates.filter((k) => !omit.includes(k.key));
  if (!dates.length) return null;
  return (
    <SectionBar id="key-dates" title="Key Dates" info={<p>From the league settings. Times are in the league&apos;s time zone ({tz.replace(/_/g, " ")}).</p>}>
      <ul>
        {dates.map((k) => {
          const past = k.week < currentWeek;
          const now = k.week === currentWeek;
          const when = dayText(k.start, tz);
          return (
            <li key={k.key} className={cn(ROW, "border-b border-line last:border-b-0")}>
              <Disc icon={k.key === "championship" ? <Trophy aria-hidden /> : k.key === "trade" ? <CalendarClock aria-hidden /> : <Flag aria-hidden />} tone={k.key === "championship" ? "gold" : undefined} />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-headline", past ? "text-muted" : "text-ink")}>{k.label}</span>
                {/* the detail wraps: a phone never shows a title tooltip */}
                <span className="block text-footnote text-muted">{[`Week ${k.week}`, when, k.detail !== `Week ${k.week}` ? k.detail : null].filter(Boolean).join(" · ")}</span>
              </span>
              {past ? (
                <span className="t-label shrink-0 text-muted">Passed</span>
              ) : now ? (
                <span className="t-label shrink-0 text-brand-600 dark:text-brand-400">This Week</span>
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
  const weekNums = data.weeks.map((w) => w.week);
  const first = weekNums[0] ?? settings.general.firstWeek;
  const last = weekNums[weekNums.length - 1] ?? first;
  const clamp = (w: number) => Math.min(last, Math.max(first, w));
  const requested = Number.parseInt(weekParam ?? "", 10);
  const active = Number.isFinite(requested) ? clamp(requested) : clamp(ctx.week);
  const markers: Record<number, string> = {};
  for (const w of data.weeks) if (w.playoffLabel) markers[w.week] = w.playoffLabel;
  const byWeek = new Map<number, ScheduleGame[]>();
  for (const g of data.games) byWeek.set(g.week, [...(byWeek.get(g.week) ?? []), g]);
  const [managerNames, nfl] = await Promise.all([
    loadManagerFirstNames(ctx.league.id),
    weekNums.includes(ctx.week)
      ? db.nflGame.findMany({ where: { season: ctx.season, seasonType: "REG", week: ctx.week }, select: { state: true, startTime: true, statusDetail: true } })
      : Promise.resolve([]),
  ]);
  // the current week's state comes from its NFL games (weekState), like every other banner
  const nflGames = nfl.map((g) => ({ state: g.state, startTime: g.startTime.toISOString(), statusDetail: g.statusDetail }));
  // a row names a team by its manager's first name (the abbreviation when two managers share one)
  const firstCount = new Map<string, number>();
  for (const f of Object.values(managerNames)) firstCount.set(f, (firstCount.get(f) ?? 0) + 1);
  const short = (t: { id: string; abbrev: string }) => {
    const f = managerNames[t.id];
    return f && firstCount.get(f) === 1 ? f : t.abbrev;
  };
  const full = (t: { id: string; name: string }) => teamLabel(t.name, managerNames[t.id]);
  const asOf = Date.now();

  return (
    <>
      {weekParam && <WeekIntoView id={`week-${active}`} />}
      <WeekPills weeks={weekNums} active={active} current={ctx.week} hrefFor={(w) => `#week-${w}`} hash markers={markers} />
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <div className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 xl:items-start">
          {data.weeks.map((w) => {
            const games = byWeek.get(w.week) ?? [];
            const current = w.week === ctx.week;
            const unset = !games.length && !!w.playoffLabel;
            const d = dayText(w.start, tz, false);
            return (
              <SectionBar
                key={w.week}
                id={`week-${w.week}`}
                title={[`Week ${w.week}`, w.playoffLabel].filter(Boolean).join(" · ")}
                value={
                  <span className="flex items-center gap-3">
                    {d && <span className="font-voice text-label uppercase">{d}</span>}
                    <Link
                      href={unset ? "/playoffs" : current ? "/scoring" : `/scoring?week=${w.week}`}
                      aria-label={unset ? `Week ${w.week}: open the bracket` : `Week ${w.week} scores`}
                      className="relative text-callout text-brand-600 after:absolute after:inset-x-0 after:-inset-y-3.5 dark:text-brand-400"
                    >
                      {unset ? "Bracket ›" : "Scores ›"}
                    </Link>
                  </span>
                }
              >
                {current && <WeekStatusBanner games={nflGames} asOf={asOf} tz={tz} fallback={matchupsStatus(games.map((g) => g.status))} className="mt-2" />}
                <ul>
                  {games.length ? (
                    games.map((g) => <CompactGame key={g.id} g={g} myId={myId} decimals={settings.scoring.decimals} short={short} full={full} />)
                  ) : (
                    <li className="flex min-h-11 items-center gap-2 py-1.5 text-footnote text-muted">
                      {unset ? (
                        <>
                          <Trophy aria-hidden size={15} className="shrink-0 text-gold-700 dark:text-gold-400" />
                          {w.week === settings.playoffs.startWeek ? "Set when the regular season ends" : "Set when the round before ends"}
                        </>
                      ) : (
                        "No games this week"
                      )}
                    </li>
                  )}
                </ul>
              </SectionBar>
            );
          })}
        </div>
        <aside className="min-w-0 space-y-6">
          <KeyDates data={data} currentWeek={ctx.week} tz={tz} />
        </aside>
      </div>
    </>
  );
}

/**
 * One game of the season schedule on one line: away (disc + first name) · the score (Saira, the loser muted; "vs"
 * before kickoff) · home. A playoff game's round sits above it; my team carries the YOU tag. A tap opens the box score.
 */
function CompactGame({
  g,
  myId,
  decimals,
  short,
  full,
}: {
  g: ScheduleGame;
  myId: string | null;
  decimals: number;
  short: (t: { id: string; abbrev: string }) => string;
  full: (t: { id: string; name: string }) => string;
}) {
  const a = g.away;
  const h = g.home;
  const final = g.status === "FINAL";
  const started = final || g.status === "LIVE";
  const winner = final ? (g.winnerTeamId ?? (a && h ? (a.score > h.score ? a.team.id : h.score > a.score ? h.team.id : null) : null)) : null;
  const f = (n: number) => fmtScore(n, decimals);
  const lost = (s: ScheduleSide) => !!winner && winner !== s.team.id;
  const state = final ? "final" : g.status === "LIVE" ? "live" : "upcoming";
  const aria = [
    `Week ${g.week}`,
    g.label,
    a ? `${full(a.team)}${started ? ` ${f(a.score)}` : ""}` : "bye",
    h ? `${full(h.team)}${started ? ` ${f(h.score)}` : ""}` : "bye",
    state,
  ]
    .filter(Boolean)
    .join(", ");
  const side = (s: ScheduleSide | null, end: boolean) => {
    if (!s) return <span className={cn("min-w-0 truncate text-callout text-muted", end && "text-right")}>Bye</span>;
    const name = (
      <span className={cn("min-w-0 truncate text-callout", lost(s) ? "text-muted" : "text-ink", winner === s.team.id && "font-semibold")}>{short(s.team)}</span>
    );
    const you = s.team.id === myId ? <YouTag className="ml-0" /> : null;
    const logo = <TeamLogo team={s.team} size={24} />;
    return (
      <span className={cn("flex min-w-0 items-center gap-2", end && "justify-end")} title={full(s.team)}>
        {end ? (
          <>
            {name}
            {you}
            {logo}
          </>
        ) : (
          <>
            {logo}
            {name}
            {you}
          </>
        )}
      </span>
    );
  };
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={`/scoring/${g.id}`}
        aria-label={`${aria} — box score`}
        className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 py-1.5 transition-colors duration-press active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken/60"
      >
        {g.label && <span className="t-label col-span-3 truncate text-muted">{g.label}</span>}
        {side(a, false)}
        <span className="whitespace-nowrap text-center font-score text-score-tile">
          {started && a && h ? (
            <>
              <span className={lost(a) ? "text-muted" : "text-ink"}>{f(a.score)}</span>
              <span className="text-muted">–</span>
              <span className={lost(h) ? "text-muted" : "text-ink"}>{f(h.score)}</span>
            </>
          ) : (
            <span className="font-voice text-label uppercase text-muted">vs</span>
          )}
        </span>
        {side(h, true)}
      </Link>
    </li>
  );
}
