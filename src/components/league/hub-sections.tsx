// The League hub's content modules (REF/50b, 51; proto renderLeague, newsBlock, tradeRowCompact; lt-spec §4.4–4.8),
// all server components:
//   HubLineupLine     the lineup pointer under the score strip: the Roster's top lineup problem (lineupAlerts, I-039)
//                     with "+N more", or the week's lineup state, → /team
//   HubComingUp       my next three opponents (record, place, points-for rank), then the key dates
//   HubMyNews         my players' injuries and news: a grey section bar, three rows (+ Show More), one exit (See All)
//   HubRecap          Latest Recap: the recap news block + "All Recaps"
//   HubTrades         Recent Trades: four compact trade rows + "See All" → /transactions
//   HubChampions      League Champions: champions by season (or "To be decided"), the trophy, the points leader; the
//                     prize amounts live in Rules › Prizes (R23) behind a "Prizes" link, the Prize Race on /standings
//   HubDraftResults   Draft Results: the top five sales / picks + "See All", a note with the draft's name and size
//   LeagueInfoBody    League Info (behind the Rules card's ⓘ in the directory, I-052): every fact the old /league page
//                     listed, dues and payouts
import Link from "next/link";
import { ArrowLeftRight, CalendarDays, Clock, Gavel, Hourglass, ListChecks, Newspaper, ShieldCheck, Trophy, Users, Wallet } from "lucide-react";
import { Badge, BarTotal, EmptyRow, Meter, MoreLink, Note, PlayerHeadshot, SectionBar, SectionHeader, StatRow, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { HeadshotBadge, InjuryLetter, PosPill, fmtPoints } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { FlatList, GlyphDisc, NumCol } from "@/components/community/bits";
import { PlayerCardButton } from "@/components/players/player-card";
import { TradeRow, type TradeRowData } from "@/components/trades/trade-row";
import { RecapTeaser } from "@/app/(league)/recaps/_components/teaser";
import { PayoutRace } from "@/components/standings/payout-race";
import { countdownLabel, formatWhen, tzAbbrev, type KeyDate } from "@/components/home/logic";
import type { InjuryLite, NewsLite, NewsModule, UpcomingData } from "@/components/home/types";
import type { LineupAlert } from "@/lib/team/lineup-alert";
import type { RecapTeaserData } from "@/lib/recap/queries";
import { fmtDateTime } from "@/lib/commissioner/time";
import { playoffEndWeek } from "@/lib/commissioner/settings-validate";
import { prizePot } from "@/lib/payouts";
import { shortName } from "@/lib/team/format";
import { countWords, phaseWords } from "@/lib/hub/values";
import { cn, fmtMoney, ordinal, timeAgo } from "@/lib/utils";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { HubChampions, HubDraft, HubInfo } from "@/lib/hub/load";

// ───────── Lineup pointer (under This Week's score strip) ─────────

/**
 * The lineup pointer (I-039, R14): the Roster's one ordered problem list (lineupAlerts in @/lib/team/lineup-alert) —
 * its top item with "+N more" — as one row linking to /team, where the alert card fixes it. With nothing to fix, the
 * week's lineup state ("Week 14 lineup set", or "lineups locked" once every game has started).
 * `alerts`: the list (null: the lineup can't be set this week, e.g. a best-ball league or a team without a game).
 */
export function HubLineupLine({
  alerts,
  week,
  open,
  href = "/team",
  className,
}: {
  alerts: LineupAlert[] | null;
  week: number;
  open: boolean;
  /** the Roster at that week: /team, or /team?week=N+1 once this week is final (C2) */
  href?: string;
  className?: string;
}) {
  if (!alerts) return null;
  const top = alerts[0];
  const wk = `Week ${week}`;
  let icon: React.ReactNode;
  let title: string;
  let sub: string | null = null;
  let action: string;
  if (top) {
    // the Roster card's glyphs: a must-fix in the warning tone, a watch item or a suggestion in grey
    icon = <Icon name={top.level === "must" ? "warn" : top.level === "watch" ? "clock" : "info"} size={18} className={top.level === "must" ? "text-warn" : "text-muted"} />;
    title = top.title;
    sub = top.more > 0 ? `${top.sub} · +${top.more} more` : top.sub;
    action = top.level === "must" ? "Fix" : "Review";
  } else if (open) {
    icon = <Icon name="checkCircle" size={18} className="text-win" />;
    title = `${wk} lineup set`;
    action = "Review";
  } else {
    icon = <Icon name="lock" size={16} className="text-muted" />;
    title = `${wk} lineups locked`;
    action = "View";
  }
  return (
    <Link
      href={href}
      className={cn(
        "-mx-4 flex min-h-12 items-center gap-2.5 px-4 py-2 transition-colors duration-press active:bg-pressed active:duration-0 md:mx-0 md:px-0 [@media(hover:hover)]:hover:bg-sunken",
        className,
      )}
    >
      <span aria-hidden className="grid w-5 shrink-0 place-items-center">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-subhead font-bold text-ink">{title}</span>
        {sub && <span className="block truncate text-footnote text-muted">{sub}</span>}
      </span>
      <span className="shrink-0 text-callout text-accent">{action}</span>
      <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
    </Link>
  );
}

// ───────── Coming Up ─────────

const DATE_ICONS: Record<string, typeof Clock> = {
  "lineup-lock": Clock,
  waivers: Hourglass,
  "trade-deadline": ArrowLeftRight,
  "taxi-deadline": Users,
  playoffs: ListChecks,
  championship: Trophy,
  "rookie-draft": ListChecks,
  auction: Gavel,
  "keeper-window": ShieldCheck,
  "keeper-deadline": ShieldCheck,
  cutdown: Users,
  "cap-compliance": Wallet,
  dues: Wallet,
};

function KeyDateRow({ k, timezone, now }: { k: KeyDate; timezone: string; now: Date }) {
  const Glyph = DATE_ICONS[k.key] ?? CalendarDays;
  const soon = k.status === "upcoming" && !!k.at && new Date(k.at).getTime() - now.getTime() < 48 * 3600_000;
  const when = k.at
    ? formatWhen(k.at, timezone, now, { time: k.key === "waivers" || k.key === "lineup-lock" || k.key.includes("draft") || k.key === "auction" || soon })
    : k.week
      ? `Week ${k.week}`
      : null;
  const past = k.status === "past";
  const body = (
    <>
      <GlyphDisc className={cn(k.status === "live" && "bg-live text-white", past && "text-faint")}>
        <Glyph aria-hidden />
      </GlyphDisc>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-subhead font-bold", past ? "text-muted" : "text-ink")}>{k.label}</span>
        {k.detail && <span className="mt-0.5 block truncate text-footnote text-muted">{k.detail}</span>}
      </span>
      <span className="shrink-0 text-right">
        {when && (
          <span className={cn("numeral block text-footnote font-bold", past ? "text-muted" : "text-ink")} suppressHydrationWarning>
            {when}
          </span>
        )}
        {k.status === "live" ? (
          <span className="t-label block text-live">Now</span>
        ) : k.status === "upcoming" && k.at ? (
          <span className={cn("block text-footnote", soon ? "font-bold text-warn" : "text-muted")} suppressHydrationWarning>
            {countdownLabel(k.at, now)}
          </span>
        ) : past ? (
          <span className="block text-footnote text-muted">Passed</span>
        ) : null}
      </span>
      {k.href && <Icon name="chevronRight" size={13} className="-mr-0.5 shrink-0 text-faint" />}
    </>
  );
  const cls = "flex min-h-16 items-center gap-3 py-2.5";
  return (
    <li>
      {k.href ? (
        <Link href={k.href} className={cn(cls, "-mx-4 px-4 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken")}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

export function HubComingUp({ data, now, className }: { data: UpcomingData; now: Date; className?: string }) {
  const tz = data.timezone;
  return (
    <section aria-labelledby="coming-up-title" className={className}>
      <SectionHeader
        id="coming-up-title"
        title="Coming Up"
        info={<p>Times are in the league time zone ({tzAbbrev(tz, now) || tz}). Deadlines and draft dates come from the league settings; ranks are the current standings.</p>}
        infoTitle="About Coming Up"
        action={<MoreLink href="/schedule">Schedule</MoreLink>}
        className="mb-1"
      />
      {data.hasTeam && (
        <>
          <SectionBar title="Next Opponents" sticky={false} as="h3" />
          {data.opponents.length ? (
            <FlatList>
              {data.opponents.map((o) => (
                <li key={o.matchupId}>
                  <Link
                    href={`/scoring/${o.matchupId}`}
                    className="-mx-4 flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
                  >
                    <span className="flex w-9 shrink-0 flex-col items-center">
                      <span className="t-label text-muted">Wk</span>
                      <span className="t-figure text-figure-lg text-ink">{o.week}</span>
                    </span>
                    {o.team ? (
                      <>
                        <TeamLogo team={o.team} size={40} />
                        <span className="min-w-0 flex-1">
                          <TeamName team={o.team} className="block truncate text-subhead font-bold text-ink" />
                          <span className="numeral mt-0.5 block truncate text-footnote text-muted">
                            {o.record ?? "0–0"}
                            {o.rank ? ` · ${ordinal(o.rank)}` : ""}
                            {o.pfRank ? ` · ${ordinal(o.pfRank)} in points` : ""}
                          </span>
                        </span>
                      </>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-subhead font-bold text-muted">{o.isPlayoff ? "Playoff Bye" : "Bye Week"}</span>
                    )}
                    {o.label && <Badge variant="status">{o.label}</Badge>}
                    <Icon name="chevronRight" size={13} className="-mr-0.5 shrink-0 text-faint" />
                  </Link>
                </li>
              ))}
            </FlatList>
          ) : (
            <Note>No more scheduled matchups. Playoff games appear once the bracket is seeded.</Note>
          )}
        </>
      )}
      <SectionBar title="Key Dates" sticky={false} as="h3" className={data.hasTeam ? "mt-2" : undefined} />
      {data.keyDates.length ? (
        <ShowMore as="ul" initial={3} className="[&>li+li]:border-t [&>li+li]:border-line">
          {data.keyDates.slice(0, 8).map((k) => (
            <KeyDateRow key={k.key} k={k} timezone={tz} now={now} />
          ))}
        </ShowMore>
      ) : (
        <Note>No upcoming deadlines.</Note>
      )}
    </section>
  );
}

// ───────── My Players' News ─────────

function InjuryRow({ i }: { i: InjuryLite }) {
  return (
    <li className="flex min-h-16 items-center gap-3 py-2.5">
      <PlayerCardButton playerId={i.player.id} playerName={i.player.fullName}>
        <PlayerHeadshot player={i.player} size={40} />
      </PlayerCardButton>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <Link href={`/players/${i.player.id}`} title={i.player.fullName} className="min-w-0 truncate text-subhead font-bold text-ink hover:underline">
            {shortName(i.player.fullName, i.player.position)}
          </Link>
          <InjuryLetter status={i.player.injuryStatus} className="text-footnote" />
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
          <PosPill pos={i.player.position} />
          <span className="min-w-0 truncate">{[i.player.injuryStatus, i.player.team, i.bodyPart, i.practice ? `Practice: ${i.practice}` : null].filter(Boolean).join(" · ")}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {i.starting && <Badge variant="status" tone="loss">Starting</Badge>}
        {i.rosterStatus !== "ACTIVE" && <Badge variant="status">{i.rosterStatus}</Badge>}
      </span>
    </li>
  );
}

function NewsRow({ n, timezone }: { n: NewsLite; timezone: string }) {
  const external = !!n.url && /^https?:\/\//i.test(n.url);
  const p = n.players[0];
  const headline = <span className="line-clamp-2 text-subhead font-bold text-ink group-hover:underline [text-wrap:pretty]">{n.headline}</span>;
  return (
    <li className="flex min-h-16 items-start gap-3 py-2.5">
      {p ? (
        <PlayerCardButton playerId={p.id} playerName={p.fullName}>
          <PlayerHeadshot player={p} size={40} />
        </PlayerCardButton>
      ) : (
        <GlyphDisc>
          <Newspaper aria-hidden />
        </GlyphDisc>
      )}
      <span className="min-w-0 flex-1">
        {external ? (
          <a href={n.url!} target="_blank" rel="noopener noreferrer" className="group block">
            {headline}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <Link href={p ? `/players/${p.id}` : "/research?scope=mine"} className="group block">
            {headline}
          </Link>
        )}
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
          {n.category === "INJURY" && (
            <Badge variant="status" tone="loss">
              Injury
            </Badge>
          )}
          <span className="truncate">
            {n.players
              .slice(0, 2)
              .map((x) => x.fullName)
              .join(", ")}
          </span>
          <span className="shrink-0" suppressHydrationWarning>
            · {timeAgo(n.publishedAt, timezone)}
          </span>
        </span>
      </span>
    </li>
  );
}

export function HubMyNews({ data, timezone, className }: { data: NewsModule; timezone: string; className?: string }) {
  if (!data.hasTeam) return null;
  const startingHurt = data.injuries.filter((i) => i.starting).length;
  // a caps label + figure like every bar value (V11): "INJURED: 8 · STARTING: 3", "INJURED: 0" when nobody is hurt
  const value = <BarTotal label="Injured" value={data.injuries.length} second={startingHurt ? { label: "Starting", value: startingHurt } : null} />;
  const rows = [...data.injuries.slice(0, 6).map((i) => <InjuryRow key={`i-${i.player.id}`} i={i} />), ...data.news.map((n) => <NewsRow key={`n-${n.id}`} n={n} timezone={timezone} />)];
  return (
    <section aria-label="My Players' News" className={className}>
      <SectionBar title="My Players' News" value={value} sticky={false} />
      {rows.length ? (
        <ShowMore as="ul" initial={3} className="[&>li+li]:border-t [&>li+li]:border-line">
          {rows}
        </ShowMore>
      ) : (
        <Note>No recent news about your players.</Note>
      )}
      {/* one exit (I-052): Research › My Players, whose Injuries view holds the injury report */}
      <Link
        href="/research?scope=mine"
        className="flex min-h-12 items-center justify-center border-t border-line text-callout text-accent transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
      >
        See All
      </Link>
    </section>
  );
}

// ───────── Latest Recap · Recent Trades ─────────

export function HubRecap({ teaser, className }: { teaser: RecapTeaserData | null; className?: string }) {
  return (
    <section aria-labelledby="recap-title" className={className}>
      <SectionHeader id="recap-title" title="Latest Recap" action={<MoreLink href="/recaps">All Recaps</MoreLink>} />
      {teaser ? (
        <RecapTeaser teaser={teaser} headingLevel="h3" />
      ) : (
        <EmptyRow icon={<Icon name="newsDoc" size={20} />} title="No Recaps Yet" sub="The League Journalist writes one after each week's games are final." />
      )}
    </section>
  );
}

export function HubTrades({ rows, myTeamId, className }: { rows: TradeRowData[]; myTeamId: string | null; className?: string }) {
  return (
    <section aria-labelledby="trades-title" className={className}>
      <SectionHeader id="trades-title" title="Recent Trades" action={<MoreLink href="/transactions">See All</MoreLink>} className="mb-1" />
      {rows.length ? (
        <ul>
          {rows.map((t) => (
            <TradeRow key={t.id} trade={t} myTeamId={myTeamId} />
          ))}
        </ul>
      ) : (
        <EmptyRow icon={<ArrowLeftRight aria-hidden />} title="No Trades Yet" sub="Completed trades show up here." />
      )}
    </section>
  );
}

// ───────── League Champions ─────────

export function HubChampions({ data, season, myTeamAbbrev, className }: { data: HubChampions; season: number; myTeamAbbrev: string | null; className?: string }) {
  const champs = [...data.champions].sort((a, b) => b.season - a.season);
  const thisYear = champs.some((c) => c.season === season);
  const row = "flex min-h-12 items-center justify-between gap-3 py-2";
  return (
    <section aria-labelledby="champions-title" className={className}>
      <SectionHeader
        id="champions-title"
        title="League Champions"
        info={
          <p>
            The champion is decided in Week {data.finalWeek}.{data.pointsPrize ? " The points prize goes to the most regular-season points." : ""}
            {data.payouts.length ? " The prize amounts are in the Rules, under Prizes." : ""}
          </p>
        }
        infoTitle="About League Champions"
        // the prize amounts live once, in Rules › Prizes (R23)
        action={data.payouts.length ? <MoreLink href="/rules#prizes">Prizes</MoreLink> : undefined}
      />
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {!thisYear && (
          <li className={row}>
            <span className="numeral text-callout text-ink">{season}</span>
            <span className="text-headline text-ink">To be decided</span>
          </li>
        )}
        {champs.slice(0, 5).map((c) => (
          <li key={c.season} className={row}>
            <span className="numeral flex shrink-0 items-center gap-1.5 text-callout text-ink">
              <Icon name="trophy" size={14} filled className="text-gold" />
              {c.season}
            </span>
            <span className="min-w-0 text-right">
              <TeamName team={{ name: c.teamName }} manager={c.first} className="block truncate text-headline text-ink" />
              {c.owner && <span className="block truncate text-footnote text-muted">{c.owner}</span>}
            </span>
          </li>
        ))}
        {data.trophy && (
          <li className={row}>
            <span className="text-callout text-ink">Trophy</span>
            <span className="min-w-0 truncate text-right text-headline text-ink">{data.trophy}</span>
          </li>
        )}
        {data.leader && (
          <li className={row}>
            <span className="text-callout text-ink">Points Leader</span>
            <span className="flex min-w-0 items-center justify-end gap-1 text-headline text-ink">
              <TeamName team={data.leader} />
              {myTeamAbbrev === data.leader.abbrev && <YouTag />}
              <span className="numeral shrink-0">{fmtPoints(data.leader.pointsFor, 1)}</span>
            </span>
          </li>
        )}
      </ul>
      {(data.prizeRace || champs.length > 5) && (
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {data.prizeRace && <MoreLink href="/standings#prizes">Prize Race</MoreLink>}
          {champs.length > 5 && <MoreLink href="/history">All {champs.length} Champions</MoreLink>}
        </div>
      )}
    </section>
  );
}

// ───────── Draft Results ─────────

export function HubDraftResults({ data, myTeamId, timezone, className }: { data: HubDraft; myTeamId: string | null; timezone: string; className?: string }) {
  const { teaser } = data;
  const auction = teaser.kind === "AUCTION";
  const note = [data.name, data.completedAt ? fmtDateTime(data.completedAt, timezone, { dateOnly: true }) : null, countWords(teaser.total, auction ? "player" : "pick")].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="draft-title" className={className}>
      <SectionHeader id="draft-title" title="Draft Results" action={<MoreLink href="/draft/results">See All</MoreLink>} className="mb-1" />
      <ul className="[&>li+li]:border-t [&>li+li]:border-line">
        {teaser.rows.map((r) => {
          const mine = r.team.id === myTeamId;
          return (
            <li key={r.key} className="flex min-h-16 items-center gap-3 py-2">
              <HeadshotBadge player={{ ...r.player, position: r.position }} nflTeam={r.player.team} variant="cutout" size={48} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1">
                  <Link href={`/players/${r.player.id}`} title={r.player.fullName} className="min-w-0 truncate text-headline text-ink hover:underline">
                    {shortName(r.player.fullName, r.position)}
                  </Link>
                  <InjuryLetter status={r.player.injuryStatus} className="text-footnote" />
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                  <PosPill pos={r.position} />
                  <span className="min-w-0 truncate" title={r.team.name}>
                    {r.position !== "DEF" && r.player.team ? `${r.player.team} · ` : ""}
                    {mine ? r.team.abbrev : <TeamName team={r.team} wrap className="font-medium" />}
                  </span>
                  {mine && <YouTag className="ml-0" />}
                </span>
              </span>
              {r.pick && <NumCol label="Pick" value={r.pick} />}
              <NumCol label={auction ? "Price" : "Salary"} value={fmtMoney(r.price)} />
              {r.years != null && <NumCol label="Yrs" value={r.years} className="min-w-[32px]" />}
            </li>
          );
        })}
      </ul>
      <Note>{note}</Note>
    </section>
  );
}

// ───────── League Info ─────────

const LEAGUE_TYPE: Record<string, string> = { DYNASTY: "Dynasty", KEEPER: "Keeper", REDRAFT: "Redraft" };
const SCORING: Record<string, string> = { PPR: "PPR", HALF_PPR: "Half PPR", STANDARD: "Standard", CUSTOM: "Custom scoring" };

/**
 * League Info's facts (the old /league page's list, dues and payouts), shown behind the Rules card's ⓘ in the hub's
 * directory (I-052): a compact list inside the grey tip. The rulebook and the recaps have their own entries, so only
 * Trade History stays as a link here.
 */
export function LeagueInfoBody({
  data,
  settings: s,
  season,
  week,
  phase,
  myTeamId,
}: {
  data: HubInfo;
  settings: LeagueSettings;
  season: number;
  week: number;
  phase: string;
  myTeamId: string | null;
}) {
  const tz = s.general.timezone || "America/New_York";
  const inSeason = phase === "REGULAR" || phase === "PLAYOFFS";
  const lastReg = s.general.firstWeek + s.general.regularSeasonWeeks - 1;
  const finalWeek = playoffEndWeek(s.playoffs);
  const pot = prizePot(s.general, data.teamCount);
  const payoutTotal = s.general.payouts.reduce((a, p) => a + p.amount, 0);
  const hasDues = s.general.leagueDues > 0 || s.general.payouts.length > 0;
  const format = `${LEAGUE_TYPE[s.general.leagueType] ?? "Redraft"} · ${s.salaryCap.enabled ? "salary cap" : "no cap"} · ${SCORING[s.scoring.preset] ?? s.scoring.preset}`;
  const rows = "-my-1 [&>*+*]:border-t [&>*+*]:border-line [&>*]:min-h-10";
  return (
    <span className="block">
      <span className={cn("block", rows)}>
        <StatRow label="Season" value={`${season}${inSeason ? ` · Week ${week}` : ""}`} />
        <StatRow label="Phase" value={phaseWords(phase)} />
        <StatRow label="Format" value={<span className="block max-w-[11rem] truncate text-right" title={format}>{format}</span>} />
        <StatRow
          label={data.commissioners.length > 1 ? "Commissioners" : "Commissioner"}
          value={
            <span className="flex flex-wrap justify-end gap-x-2">
              {data.commissioners.map((m) => (
                <Link key={m.userId} href={`/managers/${m.userId}`} className="hover:underline">
                  {m.name}
                  {m.co ? " (co)" : ""}
                </Link>
              ))}
            </span>
          }
        />
        <StatRow label="Teams" value={`${data.teamCount} of ${s.general.teamCount}`} />
        <StatRow label="Regular Season" value={`Week ${s.general.firstWeek}–${lastReg}`} />
        <StatRow label="Playoffs" value={s.playoffs.teams ? `${s.playoffs.teams} teams · Week ${s.playoffs.startWeek}–${finalWeek ?? s.playoffs.startWeek}` : "None"} />
        {s.salaryCap.enabled && <StatRow label="Salary Cap" value={`${fmtMoney(s.salaryCap.cap)}${s.salaryCap.floor ? ` · floor ${fmtMoney(s.salaryCap.floor)}` : ""}`} />}
        {s.waivers.type === "FAB" && <StatRow label="Waiver Budget" value={fmtMoney(s.waivers.faabBudget)} />}
        <StatRow label="Trade Deadline" value={s.trades.enabled ? (s.trades.deadlineWeek ? `Week ${s.trades.deadlineWeek}` : "None") : "Trading off"} />
        <StatRow label="Adds, Drops & Claims" value={`${data.moves} in ${season}`} />
        <StatRow label="Weekly Recaps" value={`${data.recaps} published`} />
      </span>

      <span className="t-label mt-3 block text-ink">
        Dues &amp; Payouts{hasDues ? <span className="numeral text-muted"> · {fmtMoney(pot)} pot</span> : null}
      </span>
      {hasDues ? (
        <span className={cn("mt-1 block", rows)}>
          <StatRow label="Dues per Team" value={fmtMoney(s.general.leagueDues)} sub={s.general.platformFeePerTeam > 0 ? `${fmtMoney(s.general.platformFeePerTeam)} to the site host` : undefined} />
          <StatRow label="Total Pot" value={fmtMoney(pot)} />
          {s.general.leagueDues > 0 && (
            <Meter
              className="py-3"
              value={data.paidCount}
              max={Math.max(1, data.teamCount)}
              tone="good"
              caption={s.general.duesDueDate ? `Paid · due ${fmtDateTime(s.general.duesDueDate, tz, { dateOnly: true, withYear: true })}` : "Paid"}
              valueText={`${data.paidCount} of ${data.teamCount}`}
            />
          )}
          {s.general.payouts.length > 0 &&
            (data.payouts.length ? (
              <PayoutRace payouts={data.payouts} teams={new Map(data.teams.map((t) => [t.id, t]))} myTeamId={myTeamId} bare />
            ) : (
              s.general.payouts.map((p) => <StatRow key={p.place} label={p.place} value={fmtMoney(p.amount)} />)
            ))}
        </span>
      ) : (
        <span className="mt-1 block">This league doesn&apos;t collect dues.</span>
      )}
      {pot > 0 && payoutTotal !== pot && s.general.payouts.length > 0 && (
        <span className="mt-2 block">
          Payouts total {fmtMoney(payoutTotal)} of {fmtMoney(pot)}
          {payoutTotal < pot ? ` · ${fmtMoney(pot - payoutTotal)} unassigned` : ""}
        </span>
      )}
      {s.niche.weeklyHighScorePrize > 0 && <span className="mt-2 block">Weekly high score prize: {fmtMoney(s.niche.weeklyHighScorePrize)}</span>}
      <Link href="/trades/history" className="relative mt-2 inline-flex min-h-6 items-center text-callout after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-['']">
        Trade History
      </Link>
    </span>
  );
}
