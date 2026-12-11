"use client";
// Player card (S4-F) Overview tab, in order: KPI trio + chips · Injury Report · Week N Matchup (+ Lines) · Performance
// by Week · Stats & Projections · Latest News · Salaries & Contracts · Player Bio · How These Numbers Work · the
// league's scoring.
import { Collapsible, GreyBox, InfoButton, KeyChips, NflLogo, SectionHeader, StatTile } from "@/components/ui/core";
import { InjuryLetter } from "@/components/ui/fantasy";
import { LiveDot } from "@/components/ui/core";
import { ODDS_STYLE } from "@/lib/playoffs/odds-format";
import { cn } from "@/lib/utils";
import { PointsChart } from "../points-chart";
import { KV, TabLink, TeamMark, pts, statText } from "./bits";
import { ord, posPlural } from "./logic";
import type { CardHead, CardOverview, CardTab, NewsLite } from "./types";

const TONE = { tough: "text-loss", easy: "text-win", avg: "text-ink" } as const;

function Kpis({ head, data }: { head: CardHead; data: CardOverview }) {
  const k = data.kpi;
  const items = [
    { label: `${head.season} Pts`, value: pts(k.seasonPts), sub: `${k.games} game${k.games === 1 ? "" : "s"}` },
    { label: "Pts/Game", value: pts(k.perGame), sub: k.games ? "league scoring" : "no games yet" },
    { label: "Pos Rank", value: k.rank ? ord(k.rank.rank) : "–", sub: k.rank ? `of ${k.rank.of} ${posPlural(head.player.pos)}` : "no games yet", info: true },
  ];
  return (
    <div data-info-anchor="">
      <dl className="grid grid-cols-3 divide-x divide-line py-1">
        {items.map((it) => (
          <div key={it.label} className="min-w-0 px-2 text-center">
            <dt className="flex items-center justify-center gap-0.5 font-label text-label uppercase text-muted">
              <span className="truncate">{it.label}</span>
              {it.info && (
                <InfoButton title="Position Rank" size={14}>
                  {`Every ${head.player.pos === "DEF" ? "team defense" : head.player.pos} with at least one game this season, ranked by season fantasy points under this league's scoring. Players with the same points share a rank.`}
                </InfoButton>
              )}
            </dt>
            <dd className="numeral mt-0.5 text-title-2 text-ink">{it.value}</dd>
            <dd className="truncate text-footnote text-muted">{it.sub}</dd>
          </div>
        ))}
      </dl>
      <KeyChips
        className="mt-3"
        fit="content"
        items={[
          data.started ? { label: data.started.label, value: data.started.m ? `${data.started.n} of ${data.started.m}` : "–" } : { label: "Games Played", value: String(k.games) },
          head.owner ? { label: "Salary", value: `$${head.owner.salary}` } : { label: "Owner", value: "Free Agent" },
        ]}
      />
    </div>
  );
}

function InjuryReport({ head, data }: { head: CardHead; data: CardOverview }) {
  const inj = head.injury;
  if (!inj.status && !data.injuryHistory.length) return null;
  return (
    <section aria-label="Injury report">
      <SectionHeader title="Injury Report" />
      {inj.status ? (
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 text-headline-lg text-ink">
            <InjuryLetter status={inj.status} />
            <span className="text-loss">{inj.status}</span>
            {inj.bodyPart && <span className="font-normal text-muted">· {inj.bodyPart}</span>}
          </p>
          {(inj.returnDate || inj.practice) && (
            <p className="text-footnote text-muted">
              {inj.returnDate && `Estimated return: ${new Date(inj.returnDate).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}`}
              {inj.returnDate && inj.practice ? " · " : ""}
              {inj.practice && `Practice: ${inj.practice === "DNP" ? "did not practice" : inj.practice === "LP" ? "limited" : inj.practice === "FP" ? "full" : inj.practice}`}
            </p>
          )}
          {inj.note && <p className="text-subhead text-ink [text-wrap:pretty]">{inj.note}</p>}
        </div>
      ) : (
        <p className="text-headline text-win">Healthy · no designation</p>
      )}
      {data.injuryHistory.length > 0 && (
        <Collapsible summary="Injury History" meta={`${data.injuryHistory.length} report${data.injuryHistory.length === 1 ? "" : "s"}`} className="mt-1">
          <InjuryHistoryList rows={data.injuryHistory} tz={head.tz} />
        </Collapsible>
      )}
    </section>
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
            {r.returnDate && ` · est. return ${new Date(r.returnDate).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}`}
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
      Opponent rank (OPRK): how many fantasy points the opponent allows to {posPlural(pos)} a game this season, 1 = the fewest. The lines are the game&apos;s
      point spread, total and moneylines{ODDS_STYLE === "percent" ? " (as each team's chance)" : ""}, shown just for fun.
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
          <div className="relative flex items-center gap-3 px-4 py-3">
            <span aria-hidden className="pointer-events-none absolute left-[96px] top-1/2 origin-left -translate-y-1/2 scale-150 font-score text-score uppercase text-faint opacity-30">
              {g.opp}
            </span>
            <NflLogo abbr={g.opp} size={52} className="relative" />
            <div className="relative min-w-0 flex-1">
              <p className="text-headline-lg text-ink">{g.label}</p>
              {m.oppRecord && <p className="text-footnote text-muted">{m.oppRecord}</p>}
              {g.score && (
                <p className="numeral text-footnote text-muted">
                  {head.player.team} {g.score.us} · {g.opp} {g.score.them}
                </p>
              )}
            </div>
            <dl className="relative w-[136px] shrink-0 border-l border-line pl-3">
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
                  <dt className="font-label text-label uppercase text-muted">{l}</dt>
                  <dd className={cn("numeral text-title-2", tone || "text-ink")}>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {m.oprk && (
            <GreyBox className="mx-3 mb-3 px-3 py-2.5 text-subhead">
              {posPlural(pos).replace(/^\w/, (c) => c.toUpperCase())} score <b className="font-semibold">{m.oprk.perGame.toFixed(1)} FPTS/G</b> against {g.opp} ({m.oprk.allowed}).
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

export function StatsTable({ cols, rows, first = "Stats" }: { cols: CardOverview["table"]["cols"]; rows: CardOverview["table"]["rows"]; first?: string }) {
  return (
    <div className="scroll-thin -mx-4 overflow-x-auto" data-no-sheet-drag="">
      <table className="tbl min-w-full whitespace-nowrap">
        <thead>
          <tr>
            <th className="tbl-sticky pl-4">{first}</th>
            <th className="num">Fpts</th>
            {cols.map((c) => (
              <th key={c.key} className="num" title={c.label}>
                {c.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={cn(r.proj && "text-muted")}>
              <td className="tbl-sticky pl-4 text-ink">{r.label}</td>
              <td className="num font-semibold text-ink">{pts(r.pts)}</td>
              {r.values.map((v, i) => (
                <td key={cols[i]!.key} className="num">
                  {statText(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
            {n.ago} · <span className="font-semibold text-brand-600 dark:text-brand-400">Read</span>
          </p>
        </button>
      ) : (
        <p className="text-subhead text-muted">No news yet.</p>
      )}
    </section>
  );
}

function OutlinedChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex h-12 min-w-[132px] flex-none shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-card px-3 shadow-[inset_0_0_0_1px_rgb(var(--c-line))]">
      <span className="text-subhead text-muted">{label}</span>
      <span className="numeral rounded-md bg-sunken px-2 py-1 text-headline-lg text-ink">{value}</span>
    </div>
  );
}

export function ContractChips({ salary, years, thru }: { salary: number; years: number; thru: number }) {
  return (
    <div className="scroll-thin -mx-4 flex gap-2 overflow-x-auto px-4" data-no-sheet-drag="">
      <OutlinedChip label="Salary" value={`$${salary}`} />
      <OutlinedChip label="Years Left" value={String(years)} />
      <OutlinedChip label="Through" value={String(thru)} />
    </div>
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
          <StatTile key={l} label={l!} value={<span className="text-headline-lg">{v}</span>} className="px-2 text-center" />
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
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      <Kpis head={head} data={data} />
      <InjuryReport head={head} data={data} />
      <Matchup head={head} data={data} />
      <section aria-label="Performance by week">
        <SectionHeader
          title="Performance by Week"
          info="Fantasy points each week under this league's scoring: the team colour for games played, grey for projections. The dashed rule marks the fantasy playoffs."
          infoTitle="Performance by Week"
          action={<TabLink onClick={() => onTab("log")}>Full Schedule</TabLink>}
        />
        <PointsChart data={data.chart.bars} currentWeek={data.chart.currentWeek} color={fill} playoffFrom={data.chart.playoffFrom} />
      </section>
      <section aria-label="Stats and projections">
        <SectionHeader title="Stats & Projections" action={<TabLink onClick={() => onTab("stats")}>All Stats</TabLink>} />
        <StatsTable cols={data.table.cols} rows={data.table.rows} />
      </section>
      <LatestNews items={data.news} onStory={onStory} onAll={() => onTab("news")} />
      <section aria-label="Salaries and contracts">
        <SectionHeader title="Salaries & Contracts" action={<TabLink onClick={() => onTab("contract")}>Details</TabLink>} />
        {data.contract ? (
          <>
            <ContractChips salary={data.contract.salary} years={data.contract.years} thru={data.contract.thru} />
            <p className="mt-2 text-footnote text-muted [text-wrap:pretty]">{data.contract.words}</p>
          </>
        ) : (
          <p className="text-subhead text-muted">Not on a roster in this league: no contract.</p>
        )}
      </section>
      <Bio head={head} data={data} />
      <Collapsible summary="How These Numbers Work">
        <div className="space-y-2 pb-2 text-subhead text-ink [text-wrap:pretty]">
          <p>Points use this league&apos;s scoring settings, so they can differ from other sites&apos; numbers.</p>
          <p>Projections are the week&apos;s stat projections scored the same way. ROS = the rest of the fantasy regular season and playoffs.</p>
          <p>Position rank counts every player at the position with at least one game this season; ties share a rank.</p>
          <p>Dead money is what a drop would leave on the cap under the league&apos;s dead-money rules.</p>
        </div>
      </Collapsible>
      <p className="text-footnote text-muted">League Scoring: {data.scoringNote}</p>
    </div>
  );
}
