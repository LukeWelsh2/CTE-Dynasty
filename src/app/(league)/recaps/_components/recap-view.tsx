// Web version of a weekly recap (server components) rendered from the stored RecapContent (Press Box): the article head
// (headline, "Week 11 · Final · Tue, Nov 24"), the jump chips (under the page's numbers trio), the story, "Matchup of
// the Week" as a grey box, the "Awards" list, then every module as a ruled section bar over flat rows: Final Scores,
// Lineup Efficiency, Top NFL Performers, Standings Movement, Playoff Odds Movers, Transactions (a quiet week says so in
// its row, without a bar count), the next week's preview and Injuries to Watch. Section anchors (#motw, #awards,
// #scores, #efficiency, #performers, #standings, #odds, #transactions, #next, #injuries) are kept. Explanations sit
// behind ⓘ; per-game detail behind a disclosure row. Each fact has one home: the Closest Game award points to Matchup
// of the Week when it is the same game, and a Final Scores row keeps a blurb's score sentence behind its expander (the
// row shows the scores). Stored text (written before records used en dashes) goes through dashRecords().
import { Fragment } from "react";
import Link from "next/link";
import { ArrowLeftRight, HeartPulse, Repeat, UserMinus, UserPlus } from "lucide-react";
import {
  Badge,
  BarTotal,
  Collapsible,
  EmptyState,
  GreyBox,
  InjuryTag,
  MatchupRow,
  MoreLink,
  NflLogo,
  PlayerHeadshot,
  PosBadge,
  SectionBar,
  SectionHeader,
  SeeAll,
  StatGrid,
  TeamName as KitTeamName,
  WinProbBar,
  YouTag,
  chipClass,
} from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { ShowMore } from "@/components/ui/client";
import { Icon } from "@/components/ui/icons";
import { cn, dashRecords, record } from "@/lib/utils";
import { slotWord } from "@/lib/ui/words";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { isMotwRepeat, previewGameParts, recapGameParts, showWinnerLow, splitScoreLead, type RecapLinePart } from "@/lib/recap/compute";
import { teamLabel } from "@/lib/manager-label";
import type { RecapContent, RecapMatchup, RecapSide, RecapTeam } from "@/lib/recap/types";
import { AwardIcon, EffBar, fmtWhen, MoveArrow, pctText, pts, RecapLogo, recapManager, safeColor, TeamName, teamOf, WinProbChart } from "./bits";

type C = RecapContent;

// flat rows on the page, full-width hairlines between them
const FLAT = "[&>li+li]:border-t [&>li+li]:border-line";

// a 44px hit area around a one-line link in a row (not for links inside running text: those would overlap the lines)
const HIT = "relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']";
// the link covers its whole row (the row is `relative`; other links in the row sit above it with `relative z-10`)
const STRETCH = "after:absolute after:inset-0 after:content-['']";

const PLAYER_LINK = "py-[3px] font-bold text-ink hover:text-brand-600 hover:underline dark:hover:text-brand-400";

/** A player's name linking to the player page; `target` widens the tap target (the name then truncates inside, so the
 *  link's hit area is never clipped with it: don't pass `truncate` with a target). */
function PlayerName({ p, className, target }: { p: { id: string; name: string; position: string; nflTeam: string | null }; className?: string; target?: "hit" | "row" }) {
  if (!target)
    return (
      <Link href={`/players/${p.id}`} title={p.name} className={cn(PLAYER_LINK, className)}>
        {p.name}
      </Link>
    );
  return (
    <Link href={`/players/${p.id}`} title={p.name} className={cn(PLAYER_LINK, "inline-flex min-w-0 max-w-full", target === "hit" ? HIT : STRETCH, className)}>
      <span className="truncate">{p.name}</span>
    </Link>
  );
}

/** Jump chips for the recap's modules (under the numbers trio): one row of grey chips that scrolls sideways on phones. */
export function SectionNav({ c }: { c: C }) {
  const items = [
    c.matchupOfWeek && { id: "motw", label: "Matchup of the Week" },
    c.awards.length && { id: "awards", label: "Awards" },
    c.matchups.length && { id: "scores", label: "Scores" },
    c.efficiency.length && { id: "efficiency", label: "Efficiency" },
    c.topPerformers.length && { id: "performers", label: "Top Players" },
    c.standings.length && { id: "standings", label: "Standings" },
    c.playoffOdds?.rows.length && { id: "odds", label: "Playoff Odds" },
    { id: "transactions", label: "Transactions" },
    c.nextWeek && { id: "next", label: `Week ${c.nextWeek.week} Preview` },
    c.nextWeek && !c.nextWeek.historical && { id: "injuries", label: "Injuries" },
  ].filter(Boolean) as { id: string; label: string }[];
  return (
    <nav aria-label="Recap sections" className="-mx-4 mb-6 min-w-0">
      <ScrollRow snap={false} className="-my-1.5 gap-1 px-4 py-1.5">
        {items.map((i) => (
          <a key={i.id} href={`#${i.id}`} className={chipClass(false, "md")}>
            {i.label}
          </a>
        ))}
      </ScrollRow>
    </nav>
  );
}

/** The article head: headline, "Week 11 · Final · Tue, Nov 24", then (after the page's numbers) the story. */
export function RecapHeadline({ c, meta }: { c: C; meta: string }) {
  return (
    <header className="mb-4">
      <h2 className="text-headline-lg text-ink [text-wrap:pretty]">{dashRecords(c.headline)}</h2>
      <p className="mt-1 text-footnote text-muted">{meta}</p>
    </header>
  );
}

export function RecapStory({ c }: { c: C }) {
  return (
    <div className="mb-6">
      <p className="max-w-[70ch] text-body text-article [text-wrap:pretty]">{dashRecords(c.intro)}</p>
      {c.specialNote && (
        <GreyBox className="mt-4" title="Special Note" icon={<Icon name="trophy" size={20} className="text-gold" />}>
          {dashRecords(c.specialNote)}
        </GreyBox>
      )}
    </div>
  );
}

/** Previous / next week and the archive, plus when the recap was written and emailed. */
export function RecapWeekNav({ c, sentAt, prev, next }: { c: C; sentAt: Date | null; prev: number | null; next: number | null }) {
  const href = (w: number) => `/recaps/${w}?season=${c.season}`;
  // a 40px capsule with a 44px hit area
  const pill =
    "relative inline-flex min-h-10 items-center rounded-full bg-pill px-3.5 text-callout text-ink shadow-[inset_0_0_0_1px_rgb(var(--c-line))] after:absolute after:inset-x-0 after:-inset-y-0.5 after:content-[''] active:bg-pressed-fill [@media(hover:hover)]:hover:bg-sunken";
  return (
    <footer className="mt-8">
      <nav aria-label="Other weeks" className="flex items-center justify-between gap-2">
        {prev ? (
          <Link href={href(prev)} className={pill}>
            <Icon name="chevronLeft" size={13} className="mr-1.5 text-muted" />
            Week {prev}
          </Link>
        ) : (
          <span />
        )}
        <MoreLink href={`/recaps?season=${c.season}`}>All Recaps</MoreLink>
        {next ? (
          <Link href={href(next)} className={pill}>
            Week {next}
            <Icon name="chevronRight" size={13} className="ml-1.5 text-muted" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
      <p className="mt-3 text-center text-footnote text-muted">
        Written {fmtWhen(c.generatedAt, c.timezone)}
        {sentAt ? ` · emailed ${fmtWhen(sentAt, c.timezone, false)}` : " · not emailed"}
      </p>
    </footer>
  );
}

/** A multi-week playoff game's standing after this week (combined score), under the week's scores. */
function GameLine({ c, m, className }: { c: C; m: RecapMatchup; className?: string }) {
  const g = m.game;
  if (!g) return null;
  const parts = recapGameParts(g, { id: m.home.teamId, name: teamOf(c.teams, m.home.teamId).name }, { id: m.away.teamId, name: teamOf(c.teams, m.away.teamId).name }, c.decimals);
  return (
    <p className={cn("flex min-w-0 items-baseline gap-1.5 text-footnote", className)}>
      <span className="t-label shrink-0 rounded-sm bg-sunken px-1.5 text-muted">{g.decided ? `${g.legs}-Week Total` : `Week ${g.leg} of ${g.legs}`}</span>
      <span className={cn("min-w-0", g.decided ? "font-bold text-ink" : "text-muted")}>
        <LineParts c={c} parts={parts} nameClassName={g.decided ? undefined : "font-medium"} />
      </span>
    </p>
  );
}

/**
 * A sentence in parts (lib/recap/compute): each team with its manager's first name from the recap's own snapshot.
 * `nameClassName` goes on each team name (`font-medium` in a 12px regular line, §4.4).
 */
function LineParts({ c, parts, nameClassName }: { c: C; parts: readonly RecapLinePart[]; nameClassName?: string }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <KitTeamName key={i} team={p.team} manager={recapManager(teamOf(c.teams, p.team.id))} wrap className={nameClassName} />
        ),
      )}
    </>
  );
}

/** One team line of a matchup: logo · name (YOU) + record · score (the winner's in ink). */
function SideLine({ c, side, won, tie, top, myTeamId }: { c: C; side: RecapSide; won: boolean; tie?: boolean; top?: boolean; myTeamId?: string | null }) {
  const t = teamOf(c.teams, side.teamId);
  return (
    <div className="flex min-h-12 items-center gap-3 py-1.5">
      <RecapLogo team={t} size={32} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline">
          {/* the line below names the manager (docs/DESIGN.md §4.4): no first name before the team here */}
          <TeamName team={{ ...t, owner: null }} logo={false} className="text-subhead" />
          {myTeamId && side.teamId === myTeamId && <YouTag />}
        </div>
        {(t.record || t.owner) && <div className="truncate text-footnote text-muted">{[dashRecords(t.record), t.owner].filter(Boolean).join(" · ")}</div>}
        {top && side.top && (
          <div className="mt-0.5 flex min-w-0 items-baseline gap-1 text-footnote text-muted">
            <span className="shrink-0">Top</span>
            <PlayerName p={side.top} target="hit" className="min-w-0" />
            <span className="numeral shrink-0">{pts(side.top.points, c.decimals)}</span>
          </div>
        )}
      </div>
      {won && <span className="shrink-0 font-voice text-label uppercase text-win">Win</span>}
      {tie && <span className="shrink-0 font-voice text-label uppercase text-muted">Tie</span>}
      <span className={cn("w-[72px] shrink-0 text-right font-score text-score-row", won ? "text-ink" : "text-muted")}>{pts(side.score, c.decimals)}</span>
    </div>
  );
}

export function MatchupOfWeek({ c, myTeamId }: { c: C; myTeamId?: string | null }) {
  const motw = c.matchupOfWeek;
  const m = motw ? c.matchups.find((x) => x.id === motw.matchupId) : null;
  if (!motw || !m) return null;
  const home = teamOf(c.teams, m.home.teamId);
  const away = teamOf(c.teams, m.away.teamId);
  const pre = m.preGameHomeWinProb;
  const winnerPre = pre === null || !m.winnerTeamId ? null : m.winnerTeamId === m.home.teamId ? pre : 1 - pre;
  const margin = m.game ? Math.abs(m.game.homeTotal - m.game.awayTotal) : m.margin;
  return (
    <section className="mb-6" aria-labelledby="motw">
      <SectionHeader id="motw" title="Matchup of the Week" action={<MoreLink href={`/scoring/${m.id}`}>Box Score</MoreLink>} />
      <GreyBox title={motw.reasonLabel} icon={<Icon name="vsBox" size={20} />}>
        <p>{dashRecords(motw.summary)}</p>
        {m.blurb !== motw.summary && <p className="mt-2 text-post text-muted">{dashRecords(m.blurb)}</p>}
      </GreyBox>
      <Collapsible summary="Scores and Win Probability" meta={`Margin ${pts(margin, c.decimals)}`} className="mt-1">
        <div className="[&>div+div]:border-t [&>div+div]:border-line">
          <SideLine c={c} side={m.away} won={m.winnerTeamId === m.away.teamId} top myTeamId={myTeamId} />
          <SideLine c={c} side={m.home} won={m.winnerTeamId === m.home.teamId} top myTeamId={myTeamId} />
        </div>
        <GameLine c={c} m={m} className="pb-2" />
        <div className="space-y-4 rounded-md bg-sunken p-3">
          {m.wpSeries.length >= 2 ? (
            <div>
              <div className="mb-1 flex items-center justify-between text-footnote">
                <span className="font-bold text-ink">Win Probability</span>
                {motw.wpSwing !== null && <span className="text-muted">{pctText(motw.wpSwing)} swing</span>}
              </div>
              <WinProbChart series={m.wpSeries} homeColor={home.primaryColor} awayColor={away.primaryColor} homeName={home.name} awayName={away.name} />
              <div className="mt-1 flex justify-between gap-2 text-footnote text-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: safeColor(home.primaryColor) }} aria-hidden /> {home.abbrev} above the line
                </span>
                {showWinnerLow(m.winnerLowWinProb, winnerPre) && <span>Winner&apos;s low: {pctText(m.winnerLowWinProb!)}</span>}
              </div>
            </div>
          ) : m.game ? (
            <p className="text-footnote text-muted">Week {m.game.leg} of a {m.game.legs}-week game: decided on the combined score, so a single week&apos;s win-probability track isn&apos;t shown.</p>
          ) : (
            <p className="text-footnote text-muted">No live win-probability track was recorded for this game.</p>
          )}
          {pre !== null && (
            <div>
              <div className="t-label mb-1.5 flex justify-between text-muted">
                <span className="numeral">
                  {away.abbrev} {pctText(1 - pre)}
                </span>
                <span>Pre-Game</span>
                <span className="numeral">
                  {home.abbrev} {pctText(pre)}
                </span>
              </div>
              <WinProbBar left={1 - pre} leftColor={safeColor(away.primaryColor)} rightColor={safeColor(home.primaryColor, "#f5b301")} label={`Pre-game: ${away.name} ${pctText(1 - pre)}, ${home.name} ${pctText(pre)}`} />
            </div>
          )}
          <StatGrid
            cols={2}
            items={[
              { label: m.game ? (m.game.decided ? `${m.game.legs}-Week Margin` : "Margin So Far") : "Margin", value: pts(margin, c.decimals) },
              { label: m.game ? "Combined (Week)" : "Combined", value: pts(m.combined, c.decimals) },
            ]}
          />
        </div>
      </Collapsible>
    </section>
  );
}

/** "Alpha beat Bravo 158.94–95.08." → "Alpha beat Bravo." (and "… over 2 weeks."): the score pair at the sentence's end. */
function dropFinalScore(detail: string): string {
  return detail.replace(/ \d[\d,]*(?:\.\d+)?[–-]\d[\d,]*(?:\.\d+)?(?=(?: over \d+ weeks)?\.$)/, "");
}

export function AwardsGrid({ c, isCommish }: { c: C; isCommish: boolean }) {
  if (!c.awards.length) return null;
  return (
    <section className="mb-6" aria-labelledby="awards">
      <SectionHeader id="awards" title="Awards" sub={`${c.awards.length} award${c.awards.length === 1 ? "" : "s"} this week`} action={isCommish ? <MoreLink href="/commissioner/settings?tab=niche">Choose</MoreLink> : undefined} />
      <ul className={cn(FLAT, "border-y border-line")}>
        {c.awards.map((a) => {
          const t = a.teamId ? teamOf(c.teams, a.teamId) : null;
          // the Closest Game award for the Matchup of the Week's own game points there instead of telling it again
          const repeat = isMotwRepeat(a, c.matchupOfWeek);
          // one home per score (FF-15): the week's high and low are the KPI strip's High / Low, so those awards show no
          // points; the Biggest Blowout keeps its margin and its sentence drops the final score (the Scores grid has it)
          const value = a.key === "TOP_SCORE" || a.key === "LOWEST_SCORE" ? null : a.value;
          const detail = a.key === "BIGGEST_BLOWOUT" ? dropFinalScore(a.detail) : a.detail;
          return (
            <li key={a.key} className="flex gap-3 py-3">
              {t && t.id ? <RecapLogo team={t} size={32} className="mt-0.5" /> : <AwardIcon k={a.key} size={16} className="mt-0.5" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-subhead font-bold text-ink">
                    {a.title}
                    {t && t.id && (
                      <span className="font-normal text-muted">
                        {" · "}
                        <Link href={`/teams/${t.id}`} className="hover:underline" title={teamLabel(t.name, recapManager(t))}>
                          {t.abbrev}
                        </Link>
                      </span>
                    )}
                  </span>
                  {value && <span className="numeral shrink-0 text-headline text-ink">{value}</span>}
                </div>
                {repeat ? (
                  <p className="mt-0.5 text-post text-muted">
                    The same game as the Matchup of the Week.{" "}
                    <a href="#motw" className="relative font-medium text-accent after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] [@media(hover:hover)]:hover:underline">
                      Read It
                    </a>
                  </p>
                ) : (
                  <p className="mt-0.5 text-post text-muted">{dashRecords(detail)}</p>
                )}
                {a.player && (
                  <div className="mt-1.5 flex items-center gap-2 text-footnote">
                    <PlayerHeadshot player={{ id: a.player.id, fullName: a.player.name, position: a.player.position }} size={24} />
                    <PlayerName p={a.player} target="hit" className="min-w-0" />
                    <span className="shrink-0 text-muted">
                      {a.player.position}
                      {a.player.nflTeam ? ` · ${a.player.nflTeam}` : ""}
                    </span>
                    <span className="numeral ml-auto shrink-0 font-bold text-ink">{pts(a.player.points, c.decimals)}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SideNotes({ c, side }: { c: C; side: RecapSide }) {
  const t = teamOf(c.teams, side.teamId);
  return (
    <div className="min-w-0 space-y-1 text-footnote">
      <div className="truncate font-bold text-ink" title={teamLabel(t.name, recapManager(t))}>
        {t.abbrev}
      </div>
      {side.top ? (
        <div className="flex min-w-0 items-baseline gap-1">
          <span className="shrink-0 text-muted">Top</span>
          <PlayerName p={side.top} className="min-w-0 truncate" />
          <span className="numeral shrink-0">{pts(side.top.points, c.decimals)}</span>
        </div>
      ) : (
        <div className="text-muted">No starters</div>
      )}
      {side.benchMiss ? (
        <div className="flex min-w-0 items-baseline gap-1" title={`${side.benchMiss.benched.name} (${pts(side.benchMiss.benched.points, c.decimals)}) sat while ${side.benchMiss.started.name} scored ${pts(side.benchMiss.started.points, c.decimals)}`}>
          <span className="shrink-0 text-muted">Bench</span>
          <PlayerName p={side.benchMiss.benched} className="min-w-0 truncate" />
          <span className="numeral shrink-0 font-bold text-loss">+{pts(side.benchMiss.diff, c.decimals)}</span>
        </div>
      ) : (
        <div className="text-muted">No bench misses</div>
      )}
      <EffBar value={side.efficiency} className="pt-0.5" />
    </div>
  );
}

function MatchupItem({ c, m, myTeamId }: { c: C; m: RecapMatchup; myTeamId: string | null }) {
  // a week of a multi-week game that isn't over has no winner, but it isn't a tie either
  const tie = m.winnerTeamId === null && !(m.game && !m.game.decided);
  // the section says "Final Scores": a row's label is its rivalry, its round or Matchup of the Week (no "Final")
  const label = m.rivalry ?? m.label ?? (m.kind === "PLAYOFF" ? "Playoffs" : m.kind === "CONSOLATION" ? "Consolation" : c.matchupOfWeek?.matchupId === m.id ? "Matchup of the Week" : null);
  // the blurb's opening sentence only restates the score shown just above: it waits behind the expander, and the row
  // keeps the rest (the bench story, the loser's star). A multi-week game's blurb (its combined score) stays whole.
  const blurb = dashRecords(m.blurb);
  const { lead, rest } = m.game ? { lead: null, rest: blurb } : splitScoreLead(blurb, [m.home.score, m.away.score], c.decimals);
  return (
    <li className="py-2">
      <div className="flex min-h-8 items-center justify-between gap-2">
        {label ? <span className="t-label truncate text-muted">{label}</span> : <span />}
        <MoreLink href={`/scoring/${m.id}`}>Box Score</MoreLink>
      </div>
      <SideLine c={c} side={m.away} won={m.winnerTeamId === m.away.teamId} tie={tie} myTeamId={myTeamId} />
      <SideLine c={c} side={m.home} won={m.winnerTeamId === m.home.teamId} tie={tie} myTeamId={myTeamId} />
      <GameLine c={c} m={m} className="pb-1" />
      {rest && <p className="pt-1 text-post text-article">{rest}</p>}
      {/* the score sentence, each team's top player, biggest bench miss and lineup efficiency: one tap away */}
      <Collapsible summary={lead ? "Game Story, Top Players and Bench" : "Top Players, Bench and Efficiency"}>
        {lead && <p className="pb-3 text-post text-article">{lead}</p>}
        <div className="grid grid-cols-2 gap-3 rounded-md bg-sunken p-3">
          <SideNotes c={c} side={m.away} />
          <SideNotes c={c} side={m.home} />
        </div>
      </Collapsible>
    </li>
  );
}

export function ScoresGrid({ c, myTeamId = null }: { c: C; myTeamId?: string | null }) {
  if (!c.matchups.length) return null;
  return (
    <SectionBar
      id="scores"
      className="mb-6"
      title="Final Scores"
      value={<BarTotal label="Games" value={c.matchups.length} />}
      info={<p>Every game of the week. Open a game&apos;s details for how it was won, each team&apos;s top performer, biggest bench miss and lineup efficiency.</p>}
    >
      <ul className={FLAT}>
        {c.matchups.map((m) => (
          <MatchupItem key={m.id} c={c} m={m} myTeamId={myTeamId} />
        ))}
      </ul>
    </SectionBar>
  );
}

export function EfficiencyTable({ c, myTeamId }: { c: C; myTeamId: string | null }) {
  if (!c.efficiency.length) return null;
  return (
    <SectionBar
      id="efficiency"
      className="mb-6"
      title="Lineup Efficiency"
      value={<BarTotal label="Avg" value={pctText(c.stats.averageEfficiency)} />}
      info={<p>Points scored ÷ the best possible lineup in hindsight (actual points, players on the roster at lock). “Left” is the points left on the bench.</p>}
    >
      {/* phones: full-bleed like every .tbl (its outer cells carry the 16px gutter), so the team cell gets the room */}
      <div className="-mx-4 overflow-x-auto md:mx-0">
        <table className="tbl table-fixed">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>Team</th>
              <th className="num w-[64px]">Actual</th>
              <th className="num hidden w-[72px] sm:table-cell">Optimal</th>
              <th className="num w-[52px]">Left</th>
              <th className="w-14 text-right sm:w-[34%] sm:text-left">
                <span className="sm:hidden">Eff</span>
                <span className="hidden sm:inline">Efficiency</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {c.efficiency.map((e, i) => {
              const t = teamOf(c.teams, e.teamId);
              return (
                <tr key={e.teamId} className={cn(myTeamId === e.teamId && "row-mine")}>
                  <td className="numeral text-muted">{i + 1}</td>
                  <td className="min-w-0">
                    <RecapTeamCell team={t} />
                  </td>
                  <td className="num">{pts(e.starterPoints, c.decimals)}</td>
                  <td className="num hidden sm:table-cell">{pts(e.optimalPoints, c.decimals)}</td>
                  <td className={cn("num", e.pointsLeft >= 20 && "font-bold text-loss")}>{pts(e.pointsLeft, c.decimals)}</td>
                  <td>
                    <EffBar value={e.efficiency} compact />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionBar>
  );
}

export function TopPerformers({ c }: { c: C }) {
  if (!c.topPerformers.length) return null;
  return (
    <SectionBar id="performers" className="mb-6" title="Top NFL Performers" info={<p>The week&apos;s best players in this league&apos;s scoring, and which team owns each one.</p>}>
      <ShowMore as="ol" initial={5} className={FLAT}>
        {c.topPerformers.map((p, i) => {
          const owner = p.ownerTeamId ? teamOf(c.teams, p.ownerTeamId) : null;
          return (
            // the whole row opens the player; the owner's team link sits above it
            <li key={p.id} className="relative flex min-h-16 items-center gap-3 py-2.5">
              <span className="t-figure w-5 shrink-0 text-center text-rank text-ink">{i + 1}</span>
              <PlayerHeadshot player={{ id: p.id, fullName: p.name, position: p.position }} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <PlayerName p={p} target="row" className="min-w-0 text-subhead" />
                  <PosBadge pos={p.position} />
                  {p.nflTeam && <span className="shrink-0 text-footnote text-muted">{p.nflTeam}</span>}
                </div>
                {p.statLine && <div className="truncate text-footnote text-muted">{p.statLine}</div>}
                {/* the Benched tag drops under the team when the line can't hold both, so the team name keeps its room */}
                <div className="relative z-10 mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-footnote">
                  {owner ? (
                    <>
                      <TeamName team={owner} logo={16} className="min-w-0" />
                      {!p.started && <Badge variant="status" tone="red">Benched</Badge>}
                    </>
                  ) : (
                    <Badge variant="status" tone="green">
                      Free Agent
                    </Badge>
                  )}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-score text-score-row text-ink">{pts(p.points, c.decimals)}</div>
                {p.projected > 0 && <div className="numeral text-footnote text-muted">Proj {pts(p.projected, c.decimals)}</div>}
              </div>
            </li>
          );
        })}
      </ShowMore>
    </SectionBar>
  );
}

/**
 * A team in a recap table: logo (from sm) + "Avery - Gridiron Gang". Phones leave the logo out so the first name and
 * the team name share the whole cell (the numeric columns keep their widths).
 */
function RecapTeamCell({ team }: { team: RecapTeam }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="hidden shrink-0 sm:inline-flex">
        <RecapLogo team={team} size={20} />
      </span>
      <TeamName team={team} logo={false} className="max-w-full" />
    </span>
  );
}

export function StandingsMovement({ c, myTeamId }: { c: C; myTeamId: string | null }) {
  if (!c.standings.length) return null;
  return (
    <SectionBar
      id="standings"
      className="mb-6"
      title="Standings Movement"
      info={<p>The standings after Week {c.week}: each team&apos;s place, its move since the week before, its record and its points for.</p>}
    >
      {/* phones: full-bleed like every .tbl (its outer cells carry the 16px gutter), so the team cell gets the room */}
      <div className="-mx-4 overflow-x-auto md:mx-0">
        <table className="tbl table-fixed">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th className="w-10">
                <span className="sr-only">Change</span>
              </th>
              <th>Team</th>
              <th className="num w-[72px]">W–L</th>
              <th className="num w-[72px]">PF</th>
            </tr>
          </thead>
          <tbody>
            {c.standings.map((s) => {
              const t = teamOf(c.teams, s.teamId);
              return (
                <tr key={s.teamId} className={cn(myTeamId === s.teamId && "row-mine")}>
                  <td className="numeral font-bold">{s.rank}</td>
                  <td>
                    <MoveArrow change={s.change} />
                  </td>
                  <td>
                    <div className="min-w-0">
                      <RecapTeamCell team={t} />
                      {c.lastPlace?.teamId === s.teamId && (
                        <div className="truncate text-footnote font-bold text-warn sm:pl-7" title="Last place trophy holder">
                          {c.lastPlace.trophy}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="num whitespace-nowrap">
                    {s.result && (
                      <span className={cn("mr-1.5 text-footnote font-bold", s.result === "W" ? "text-win" : s.result === "L" ? "text-loss" : "text-muted")} title={`Week ${c.week}: ${s.result === "W" ? "win" : s.result === "L" ? "loss" : "tie"}`}>
                        {s.result}
                      </span>
                    )}
                    {record(s.wins, s.losses, s.ties)}
                  </td>
                  <td className="num">{pts(s.pointsFor, c.decimals)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SeeAll href="/standings">Standings</SeeAll>
    </SectionBar>
  );
}

export function PlayoffOddsMovers({ c }: { c: C }) {
  const o = c.playoffOdds;
  if (!o || !o.rows.length) return null;
  return (
    <SectionBar
      id="odds"
      className="mb-6"
      title="Playoff Odds Movers"
      info={<p>{o.fromWeek ? `Each team's playoff odds after Week ${o.toWeek}, and the change since the odds after Week ${o.fromWeek}, in percentage points.` : `Each team's playoff odds after Week ${o.toWeek}. There is no earlier run to compare against yet.`}</p>}
    >
      <ShowMore as="ul" initial={6} className={FLAT}>
        {o.rows.map((r) => {
          const t = teamOf(c.teams, r.teamId);
          const d = Math.round(r.delta * 100);
          return (
            <li key={r.teamId} className="flex min-h-12 items-center gap-3 py-2">
              <TeamName team={t} logo={24} className="min-w-0 flex-1 text-subhead" />
              <span className="flex shrink-0 items-center gap-2">
                <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-meter sm:block" aria-hidden>
                  <span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.round(r.after * 100)}%` }} />
                </span>
                <span className="numeral w-11 text-right text-headline text-ink">{pctText(r.after)}</span>
              </span>
              <span className={cn("numeral w-10 shrink-0 text-right text-footnote font-bold", d > 0 ? "text-win" : d < 0 ? "text-loss" : "text-muted")}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : "0"}</span>
            </li>
          );
        })}
      </ShowMore>
      <SeeAll href="/playoffs">Playoff Odds</SeeAll>
    </SectionBar>
  );
}

const MOVE_ICON = { ADD: UserPlus, WAIVER: UserPlus, DROP: UserMinus, MOVE: ArrowLeftRight } as const;

export function TransactionsBlock({ c }: { c: C }) {
  const tx = c.transactions;
  const commishMoves = tx.moves.filter((m) => m.byCommissioner).length;
  const summary = `${tx.adds} add${tx.adds === 1 ? "" : "s"} · ${tx.drops} drop${tx.drops === 1 ? "" : "s"} · ${tx.trades.length} trade${tx.trades.length === 1 ? "" : "s"}`;
  if (!tx.trades.length && !tx.moves.length) {
    return (
      <SectionBar id="transactions" className="mb-6" title="Transactions">
        <EmptyState variant="row" title="A Quiet Week on the Wire" icon={<Repeat size={20} />}>
          No trades, adds or drops in Week {c.week}.
        </EmptyState>
      </SectionBar>
    );
  }
  return (
    <SectionBar
      id="transactions"
      className="mb-6"
      title="Transactions"
      // the total as a caps label + figure (V11); the adds · drops · trades split opens from the ⓘ
      value={<BarTotal label="Moves" value={tx.adds + tx.drops + tx.trades.length} />}
      info={
        <p>
          {summary}
          {tx.faabSpent ? ` · $${tx.faabSpent} of waiver budget spent` : ""}
          {commishMoves ? ` · ${commishMoves} by the commissioner` : ""}.
        </p>
      }
    >
      <ul className={FLAT}>
        {tx.trades.map((tr) => (
          <li key={tr.tradeId} className="py-3">
            <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote">
              <ArrowLeftRight size={15} className="text-muted" aria-hidden />
              <span className="t-label text-muted">Trade</span>
              <span className="text-muted">{fmtWhen(tr.at, c.timezone)}</span>
              {tr.status === "REVERSED" && (
                <Badge variant="status" tone="red">
                  Reversed by Commissioner
                </Badge>
              )}
            </div>
            <div className={cn("grid gap-2", tr.sides.length > 1 && "sm:grid-cols-2")}>
              {tr.sides.map((s) => (
                <div key={s.teamId} className="min-w-0 rounded-md bg-sunken p-3">
                  <TeamName team={teamOf(c.teams, s.teamId)} logo={20} className="text-subhead" />
                  <div className="t-label mt-1.5 text-muted">Receives</div>
                  <ul className="mt-0.5 space-y-0.5 text-post text-ink">{s.received.length ? s.received.map((r) => <li key={r}>{budgetWords(r)}</li>) : <li className="text-muted">Nothing</li>}</ul>
                </div>
              ))}
            </div>
          </li>
        ))}
        {tx.moves.length > 0 && (
          <li>
            <ShowMore as="ul" initial={5} className={FLAT}>
              {tx.moves.map((mv, i) => {
                const MoveIcon = MOVE_ICON[mv.type] ?? UserPlus;
                const t = mv.teamId ? teamOf(c.teams, mv.teamId) : null;
                return (
                  <li key={`${mv.at}-${i}`} className="flex items-start gap-3 py-2.5 text-post">
                    <MoveIcon size={16} className={cn("mt-0.5 shrink-0", mv.type === "DROP" ? "text-loss" : mv.type === "MOVE" ? "text-muted" : "text-win")} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {t && <TeamName team={t} logo={16} className="min-w-0 text-footnote" />}
                        {mv.byCommissioner && <Badge variant="status">Commissioner</Badge>}
                      </div>
                      <div className="text-ink">{budgetWords(mv.description)}</div>
                    </div>
                    <span className="shrink-0 text-footnote text-muted">{fmtWhen(mv.at, c.timezone, false)}</span>
                  </li>
                );
              })}
            </ShowMore>
          </li>
        )}
      </ul>
      {(tx.biggestFaab || tx.mostActiveTeamId || tx.faabSpent > 0) && (
        <p className="py-2 text-footnote text-muted">
          {tx.faabSpent > 0 && <>${tx.faabSpent} of waiver budget spent. </>}
          {tx.biggestFaab && (
            <>
              Biggest splash: <RecapTeamText team={teamOf(c.teams, tx.biggestFaab.teamId)} /> paid ${tx.biggestFaab.amount} for {tx.biggestFaab.player?.name ?? "a player"}.{" "}
            </>
          )}
          {tx.mostActiveTeamId && (
            <>
              Most active: <RecapTeamText team={teamOf(c.teams, tx.mostActiveTeamId)} />.
            </>
          )}
          {commishMoves > 0 && <> {commishMoves} move{commishMoves === 1 ? "" : "s"} by the commissioner.</>}
        </p>
      )}
      <SeeAll href="/transactions">Transactions</SeeAll>
    </SectionBar>
  );
}

/** A team named inside a sentence: bold, with its manager's first name from the recap's snapshot. */
function RecapTeamText({ team }: { team: RecapTeam }) {
  return <KitTeamName team={team} manager={recapManager(team)} wrap className="font-bold text-ink" />;
}

function fmtLine(spread: number | null, details: string | null): string {
  if (details) return details;
  if (spread === null) return "—";
  return spread === 0 ? "PK" : spread > 0 ? `+${spread}` : String(spread);
}

export function NextWeekPreview({ c, myTeamId }: { c: C; myTeamId: string | null }) {
  const nw = c.nextWeek;
  if (!nw) return null;
  return (
    // looking ahead is a new topic: 32 above it (the week's modules sit 24 apart)
    <SectionBar
      id="next"
      className="mb-6 mt-8"
      title={`Week ${nw.week} Preview`}
      info={<p>{nw.historical ? `Pre-game projections and win probabilities. This recap was written after Week ${nw.week} kicked off.` : "Projected scores and win probabilities as of this recap."}</p>}
    >
      {nw.matchups.length ? (
        <ul className={FLAT}>
          {nw.matchups.map((m) => {
            const a = teamOf(c.teams, m.away.teamId);
            const h = teamOf(c.teams, m.home.teamId);
            const mine = !!myTeamId && (m.away.teamId === myTeamId || m.home.teamId === myTeamId);
            return (
              <li key={m.id} className="-mx-4">
                <MatchupRow
                  href={`/scoring/${m.id}`}
                  mine={mine}
                  myTeamId={myTeamId}
                  status="UPCOMING"
                  label={m.label}
                  note={m.game ? <LineParts c={c} parts={previewGameParts(c, m)} nameClassName="font-medium" /> : undefined}
                  homeWinProb={m.home.winProb}
                  decimals={c.decimals}
                  away={{ team: { ...a, id: a.id || `away-${m.id}` }, score: 0, projected: m.away.projected, record: dashRecords(a.record), manager: recapManager(a) }}
                  home={{ team: { ...h, id: h.id || `home-${m.id}` }, score: 0, projected: m.home.projected, record: dashRecords(h.record), manager: recapManager(h) }}
                  logo={(t) => <RecapLogo team={t.id === a.id ? a : h} size={24} />}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState variant="row" title="Matchups Not Set Yet">
          Week {nw.week} pairings appear once the schedule or bracket is set.
        </EmptyState>
      )}
      <SeeAll href={`/scoring?week=${nw.week}`}>Week {nw.week} Scoreboard</SeeAll>
      {nw.marquee.length > 0 && (
        <SectionBar title="NFL Games to Watch" info={<p>The NFL games with the most of this league&apos;s starters.</p>} className="mt-6" sticky={false} as="h3">
          <ul className={cn(FLAT, "sm:grid sm:grid-cols-2 sm:gap-x-6 sm:[&>li+li]:border-t-0 sm:[&>li]:border-b sm:[&>li]:border-line")}>
            {nw.marquee.map((g) => (
              <li key={g.id} className="flex flex-col gap-1 py-2.5">
                <div className="flex items-center gap-1.5 text-headline">
                  <NflLogo abbr={g.away} size={22} />
                  {g.away}
                  <span className="font-normal text-muted">@</span>
                  <NflLogo abbr={g.home} size={22} />
                  {g.home}
                </div>
                <div className="text-footnote text-muted">{fmtWhen(g.kickoff, c.timezone)}</div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-footnote">
                  <span>
                    <span className="text-muted">Line </span>
                    <b>{fmtLine(g.spread, g.oddsDetails)}</b>
                  </span>
                  <span>
                    <span className="text-muted">O/U </span>
                    <b>{g.overUnder ?? "—"}</b>
                  </span>
                  <span>
                    <span className="text-muted">Starters </span>
                    <b>{g.starters}</b>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </SectionBar>
      )}
    </SectionBar>
  );
}

export function InjuriesToWatch({ c, myTeamId }: { c: C; myTeamId: string | null }) {
  // a backfilled recap has no injury report for a week that was already being played
  if (!c.nextWeek || c.nextWeek.historical) return null;
  return (
    <SectionBar id="injuries" className="mb-6" title="Injuries to Watch" info={<p>Injured players in this league&apos;s Week {c.nextWeek.week} starting lineups.</p>}>
      {c.injuries.length ? (
        <ShowMore as="ul" initial={5} className={FLAT}>
          {c.injuries.map((r) => {
            const t = teamOf(c.teams, r.teamId);
            return (
              // the whole row opens the player
              <li key={`${r.teamId}-${r.player.id}`} className="relative flex min-h-14 items-center gap-3 py-2">
                <PlayerHeadshot player={{ id: r.player.id, fullName: r.player.name, position: r.player.position }} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <PlayerName p={r.player} target="row" className="min-w-0 text-subhead" />
                    <InjuryTag status={r.status} />
                  </div>
                  <div className="truncate text-footnote text-muted">
                    {slotWord(r.slot)} · {r.player.position}
                    {r.player.nflTeam ? ` ${r.player.nflTeam}` : ""}
                    {r.bodyPart ? ` · ${r.bodyPart}` : ""}
                    {r.practice ? ` · ${r.practice}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {myTeamId === r.teamId ? <YouTag className="ml-0" /> : <span className="max-w-[64px] truncate text-footnote font-bold text-muted">{t.abbrev}</span>}
                  <RecapLogo team={t} size={22} />
                </div>
              </li>
            );
          })}
        </ShowMore>
      ) : (
        <EmptyState variant="row" title="Clean Bill of Health" icon={<HeartPulse size={20} />}>
          No projected starters carry an injury designation right now.
        </EmptyState>
      )}
      <SeeAll href="/research/injuries">Injury Report</SeeAll>
    </SectionBar>
  );
}
