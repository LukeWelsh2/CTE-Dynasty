"use client";
// Player card (S4-F) Overview tab, in order: KPI trio + key chips (started, salary · thru, a healthy player's status) ·
// Injury Report (injured players only) · Week N Matchup (+ Lines) — from 1024 the first two sit beside the matchup ·
// Performance by Week · the rest-of-season projection (the full table is on Stats) · Latest News · Salaries &
// Contracts (the dead-money sentence; the contract itself is on Contract) · Player Bio · a healthy player's Injury
// History · how the numbers work (the league's scoring rules) and the scoring note.
import Link from "next/link";
import { Collapsible, GreyBox, InfoButton, KeyChips, NflLogo, SectionHeader, StatTile, type KeyChipItem } from "@/components/ui/core";
import { InjuryLetter } from "@/components/ui/fantasy";
import { ChevronRight } from "@/components/ui/icons";
import { LiveDot } from "@/components/ui/core";
import { ODDS_STYLE } from "@/lib/playoffs/odds-format";
import { cn } from "@/lib/utils";
import { PointsChart } from "../points-chart";
import { KV, TabLink, TeamMark, pts } from "./bits";
import { ord, posPlural } from "./logic";
import type { CardHead, CardOverview, CardTab, NewsLite } from "./types";

const TONE = { tough: "text-loss", easy: "text-win", avg: "text-ink" } as const;
const MATCHUP_WORDS = { tough: "a tough matchup", easy: "an easy matchup", avg: "an average matchup" } as const;

// the KPI trio's cells: a caps label over a 28px readout figure, split by short dividers that lean with the slash (the
// SummaryStrip look, hand-built so the Pos Rank label can carry its ⓘ)
const KPI_DIVIDER = "before:absolute before:left-0 before:top-1.5 before:h-9 before:w-px before:bg-line before:[transform:skewX(var(--lean))]";

function Kpis({ head, data }: { head: CardHead; data: CardOverview }) {
  const k = data.kpi;
  const items = [
    { label: `${head.season} Pts`, value: pts(k.seasonPts), sub: `${k.games} game${k.games === 1 ? "" : "s"}` },
    { label: "Pts/Game", value: pts(k.perGame), sub: k.games ? "league scoring" : "no games yet" },
    { label: "Pos Rank", value: k.rank ? ord(k.rank.rank) : "–", sub: k.rank ? `of ${k.rank.of} ${posPlural(head.player.pos)}` : "no games yet", info: true },
  ];
  const o = head.owner;
  const chips: KeyChipItem[] = [
    data.started
      ? // another team's long "Started by Avery - Gridiron Gang" steps down to "Started" under 375px (the band names him)
        { label: data.started.label, shortLabel: o && !o.isMine ? "Started" : undefined, value: data.started.m ? `${data.started.n} of ${data.started.m}` : "–" }
      : { label: "Games Played", value: String(k.games) },
    // the one cap fact on Overview (the contract itself lives on the Contract tab)
    o ? { label: "Salary", value: `$${o.salary} · thru ${o.thru}` } : { label: "Owner", value: "Free Agent" },
  ];
  // a healthy player's status is a chip; an injured one gets the Injury Report section under the chips
  if (!head.injury.status && !head.player.isDef) chips.push({ label: "Status", value: "Healthy", tone: "win" });
  return (
    <div data-info-anchor="">
      <dl className="grid grid-cols-3">
        {items.map((it, i) => (
          <div key={it.label} className={cn("relative flex min-w-0 flex-col items-center px-2 text-center", i > 0 && KPI_DIVIDER)}>
            <dt className="flex max-w-full items-center justify-center gap-0.5 t-label text-muted">
              <span className="truncate">{it.label}</span>
              {it.info && (
                <InfoButton title="Position Rank" size={14}>
                  {`Every ${head.player.pos === "DEF" ? "team defense" : head.player.pos} with at least one game this season, ranked by season fantasy points under this league's scoring. Players with the same points share a rank.`}
                </InfoButton>
              )}
            </dt>
            <dd className="t-figure max-w-full truncate text-figure-lg text-ink">{it.value}</dd>
            <dd className="max-w-full truncate text-footnote text-muted">{it.sub}</dd>
          </div>
        ))}
      </dl>
      <KeyChips className="mt-3" fit="content" items={chips} />
    </div>
  );
}

function fmtReturn(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

/** An injured player's report (status, body part, return, practice, the note) with his report history under it. */
function InjuryReport({ head, data }: { head: CardHead; data: CardOverview }) {
  const inj = head.injury;
  if (!inj.status) return null;
  return (
    <section aria-label="Injury report">
      <SectionHeader title="Injury Report" />
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 text-headline-lg text-ink">
          <InjuryLetter status={inj.status} />
          <span className="text-loss">{inj.status}</span>
          {inj.bodyPart && <span className="font-normal text-muted">· {inj.bodyPart}</span>}
        </p>
        {(inj.returnDate || inj.practice) && (
          <p className="text-footnote text-muted">
            {inj.returnDate && `Estimated return: ${fmtReturn(inj.returnDate)}`}
            {inj.returnDate && inj.practice ? " · " : ""}
            {inj.practice && `Practice: ${inj.practice === "DNP" ? "did not practice" : inj.practice === "LP" ? "limited" : inj.practice === "FP" ? "full" : inj.practice}`}
          </p>
        )}
        {inj.note && <p className="text-subhead text-ink [text-wrap:pretty]">{inj.note}</p>}
      </div>
      {data.injuryHistory.length > 0 && <InjuryHistory rows={data.injuryHistory} tz={head.tz} className="mt-1" />}
    </section>
  );
}

function InjuryHistory({ rows, tz, className }: { rows: CardOverview["injuryHistory"]; tz: string; className?: string }) {
  return (
    <Collapsible summary="Injury History" meta={`${rows.length} report${rows.length === 1 ? "" : "s"}`} className={className}>
      <InjuryHistoryList rows={rows} tz={tz} />
    </Collapsible>
  );
}

export function InjuryHistoryList({ rows, tz }: { rows: CardOverview["injuryHistory"]; tz: string }) {
  return (
    <ol className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="py-2.5">
          <p className="text-headline text-ink">
            {r.status === "Active" ? "Active / healthy" : r.status}
            {r.bodyPart && <span className="font-normal text-muted"> · {r.bodyPart}</span>}
          </p>
          <p className="text-footnote text-muted">
            {new Date(r.reportedAt).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            {r.returnDate && ` · est. return ${fmtReturn(r.returnDate)}`}
          </p>
          {r.comment && <p className="mt-0.5 text-subhead text-ink [text-wrap:pretty]">{r.comment}</p>}
        </li>
      ))}
    </ol>
  );
}

function Matchup({ head, data }: { head: CardHead; data: CardOverview }) {
  const m = data.matchup;
  const g = m.game;
  const pos = head.player.pos;
  const info = (
    <>
      Opponent rank (OPRK): how many fantasy points the opponent allows to {posPlural(pos)} a game this season, 1 = the fewest, so a low rank (red) is a
      tough matchup and a high one (green) an easy one. The lines are the game&apos;s point spread, total and moneylines
      {ODDS_STYLE === "percent" ? " (as each team's chance)" : ""}, shown just for fun.
    </>
  );
  return (
    <section aria-label={`Week ${m.week} matchup`}>
      <SectionHeader title={`Week ${m.week} Matchup`} info={info} infoTitle="Week Matchup" />
      {m.bye || !g ? (
        <div className="card px-4 py-5 text-center">
          <p className="text-headline-lg text-ink">{m.bye ? "Bye Week" : "No Game"}</p>
          <p className="text-footnote text-muted">{m.bye ? `${head.player.team ?? "His team"} doesn't play in week ${m.week}.` : head.player.team ? `No game found for week ${m.week}.` : "He isn't on an NFL roster."}</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 text-subhead">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">
              {g.state === "in" && <LiveDot />}
              {g.state === "pre" ? g.kickoffLong : g.state === "in" ? `Live · ${g.statusDetail ?? ""}` : `Final · ${g.result ?? ""}`}
            </span>
            {g.venue && <span className="min-w-0 truncate text-muted">{g.venue}</span>}
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <NflLogo abbr={g.opp} size={52} />
            <div className="min-w-0 flex-1">
              <p className="text-headline-lg text-ink">{g.label}</p>
              {m.oppRecord && <p className="text-footnote text-muted">{m.oppRecord}</p>}
              {g.score && (
                <p className="numeral text-footnote text-muted">
                  {head.player.team} {g.score.us} · {g.opp} {g.score.them}
                </p>
              )}
            </div>
            <dl className="w-[132px] shrink-0 border-l border-line pl-3">
              {(g.state === "pre"
                ? [
                    ["Proj", pts(m.proj), ""],
                    ["Oprk", m.oprk ? String(m.oprk.rank) : "–", m.oprk ? TONE[m.oprk.tone] : ""],
                    ["O/U", m.lines?.total ?? "–", ""],
                  ]
                : [
                    ["Pts", pts(m.pts ?? 0), ""],
                    ["Proj", pts(m.proj), ""],
                    ["Oprk", m.oprk ? String(m.oprk.rank) : "–", m.oprk ? TONE[m.oprk.tone] : ""],
                  ]
              ).map(([l, v, tone]) => (
                <div key={l} className="flex items-baseline justify-between">
                  <dt className="t-label text-muted">{l}</dt>
                  <dd className={cn("t-figure text-figure", tone || "text-ink")}>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {m.oprk && (
            <GreyBox className="mx-3 mb-3 px-3 py-2.5 text-subhead">
              {posPlural(pos).replace(/^\w/, (c) => c.toUpperCase())} score <b className="font-semibold">{m.oprk.perGame.toFixed(1)} FPTS/G</b> against {g.opp}:{" "}
              {MATCHUP_WORDS[m.oprk.tone]}.
            </GreyBox>
          )}
        </div>
      )}
      {m.lines && m.teams && (
        <table className="tbl mt-3">
          <thead>
            <tr>
              <th>Lines</th>
              <th className="num">Spread</th>
              {m.lines.moneyline && <th className="num">Moneyline</th>}
              {m.lines.implied && <th className="num">Pts</th>}
            </tr>
          </thead>
          <tbody>
            {m.teams.map((t, i) => (
              <tr key={t}>
                <td>
                  <span className="inline-flex items-center gap-2">
                    <TeamMark abbr={t} size={20} />
                    {t}
                  </span>
                </td>
                <td className="num">{m.lines!.spread[i]}</td>
                {m.lines!.moneyline && <td className="num">{m.lines!.moneyline[i]}</td>}
                {m.lines!.implied && <td className="num">{m.lines!.implied[i]}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** The rest-of-season projection on one ruled line (the YTD, week and ROS stat lines are on the Stats tab). */
function RestOfSeason({ data, onAll }: { data: CardOverview; onAll: () => void }) {
  const ros = data.table.rows.find((r) => r.label === "ROS Proj") ?? data.table.rows[data.table.rows.length - 1];
  return (
    <section aria-label="Rest of season" data-info-anchor="" className="-mx-4 flex min-h-12 items-center gap-2 border-y border-line px-4">
      <span className="flex min-w-0 items-center gap-0.5">
        <span className="truncate t-label text-muted">Rest of Season</span>
        <InfoButton title="Rest of Season" size={14}>
          The fantasy points he is projected to score from this week through the rest of the fantasy regular season and playoffs: each week&apos;s stat
          projection, scored with this league&apos;s settings.
        </InfoButton>
      </span>
      <span className="t-figure text-figure-md text-ink">{pts(ros?.pts)}</span>
      <span className="shrink-0 text-footnote text-muted">projected</span>
      <span className="ml-auto shrink-0">
        <TabLink onClick={onAll}>All Stats</TabLink>
      </span>
    </section>
  );
}

function LatestNews({ items, onStory, onAll }: { items: NewsLite[]; onStory: (id: string) => void; onAll: () => void }) {
  const n = items[0];
  return (
    <section aria-label="Latest news">
      <SectionHeader title="Latest News" action={<TabLink onClick={onAll}>All News</TabLink>} />
      {n ? (
        <button type="button" onClick={() => onStory(n.id)} className="block w-full text-left active:opacity-70">
          <p className="line-clamp-2 text-headline-lg text-ink">{n.headline}</p>
          {(n.analysis || n.summary) && (
            <GreyBox className="mt-2" title="Analysis">
              <p className="line-clamp-4">{n.analysis ?? n.summary}</p>
            </GreyBox>
          )}
          <p className="mt-1.5 text-footnote text-muted">
            {n.ago} · <span className="font-semibold text-accent">Read</span>
          </p>
        </button>
      ) : (
        <p className="text-subhead text-muted">No news yet.</p>
      )}
    </section>
  );
}

function Bio({ head, data }: { head: CardHead; data: CardOverview }) {
  const b = data.bio;
  const def = data.defense;
  const exp = b.since ? `${b.since}${b.exp !== "–" ? ` · ${b.exp === "Rookie" ? "rookie" : `${ord(Number.parseInt(b.exp, 10) + 1)} season`}` : ""}` : null;
  return (
    <section aria-label={def ? "Team" : "Player bio"}>
      <SectionHeader title={def ? "Team" : "Player Bio"} />
      <div className="grid grid-cols-4 gap-1">
        {(def
          ? [
              ["Record", def.record],
              ["Scored/G", def.scored],
              ["Allowed/G", def.allowed],
              ["Bye", def.bye],
            ]
          : [
              ["Height", b.height],
              ["Weight", b.weight],
              ["Age", b.age],
              ["Exp", b.exp],
            ]
        ).map(([l, v]) => (
          <StatTile key={l} label={l!} value={v} size="md" className="px-2 text-center" />
        ))}
      </div>
      {!def && (
        <dl className="mt-1">
          {b.college && <KV label="College" value={b.college} />}
          {b.born && <KV label="Born" value={b.born} />}
          {exp && <KV label="In the NFL Since" value={exp} />}
          {b.depth && <KV label="Depth Chart" value={`${b.depth}${head.player.team ? ` · ${head.player.team}` : ""}`} />}
          {b.status && <KV label="NFL Status" value={b.status} />}
        </dl>
      )}
    </section>
  );
}

export function OverviewTab({
  head,
  data,
  fill,
  onTab,
  onStory,
}: {
  head: CardHead;
  data: CardOverview;
  fill: string;
  onTab: (t: CardTab) => void;
  onStory: (id: string) => void;
}) {
  const healthyHistory = !head.injury.status && data.injuryHistory.length > 0;
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      {/* from 1024: the numbers (and an injured player's report) beside the matchup, so both are on the first screen */}
      <div className="space-y-7 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:space-y-0">
        <div className="min-w-0 space-y-7">
          <Kpis head={head} data={data} />
          <InjuryReport head={head} data={data} />
        </div>
        <div className="min-w-0">
          <Matchup head={head} data={data} />
        </div>
      </div>
      <div>
        <section aria-label="Performance by week">
          <SectionHeader
            title="Performance by Week"
            info="Fantasy points each week under this league's scoring: the team colour for games played, grey for projections. The dashed rule marks the fantasy playoffs."
            infoTitle="Performance by Week"
            action={<TabLink onClick={() => onTab("log")}>Game Log</TabLink>}
          />
          <PointsChart data={data.chart.bars} currentWeek={data.chart.currentWeek} color={fill} playoffFrom={data.chart.playoffFrom} />
        </section>
        <div className="mt-4">
          <RestOfSeason data={data} onAll={() => onTab("stats")} />
        </div>
      </div>
      <LatestNews items={data.news} onStory={onStory} onAll={() => onTab("news")} />
      <section aria-label="Salaries and contracts">
        <SectionHeader
          title="Salaries & Contracts"
          info="Dead money is what a drop would leave on the salary cap under the league's dead-money rules: part of the salary for this season and, on longer contracts, for later seasons too. The Contract tab has the season-by-season amounts."
          infoTitle="Salaries & Contracts"
          action={<TabLink onClick={() => onTab("contract")}>Details</TabLink>}
        />
        {data.contract ? (
          <p className="text-subhead text-ink [text-wrap:pretty]">{data.contract.words}</p>
        ) : (
          <p className="text-subhead text-muted">Not on a roster in this league: no contract.</p>
        )}
      </section>
      <Bio head={head} data={data} />
      <div>
        {/* a healthy player's report history, then the league's scoring rules (the tips live in each section's ⓘ) */}
        <div className="-mx-4 divide-y divide-line border-y border-line">
          {healthyHistory && <InjuryHistory rows={data.injuryHistory} tz={head.tz} className="px-4" />}
          <Link
            href="/rules#scoring"
            className="flex min-h-12 items-center gap-3 px-4 text-callout text-ink transition-colors duration-press hover:text-accent active:bg-pressed active:duration-0"
          >
            <span className="min-w-0 flex-1 truncate">How These Numbers Work</span>
            <ChevronRight size={12} className="shrink-0 text-muted" />
          </Link>
        </div>
        {/* the caveat the old "How These Numbers Work" panel carried stays with the scoring line (FF-10) */}
        <p className="mt-2 text-footnote text-muted">
          League scoring: {data.scoringNote}. Points use this league&apos;s scoring settings, so they can differ from other sites&apos; numbers.
        </p>
      </div>
    </div>
  );
}
