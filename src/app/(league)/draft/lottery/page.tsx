// Draft lottery — "Who gets the top pick, and what are my odds?"
// Summary strip (teams in the draw · my seed · my #1 odds · status; a viewer without a seed sees teams · picks in the
// lottery · draw date), then the odds and the draw (reveal / simulate / official run), the draw first once it is
// official. The odds: on phones one row per team with its #1 odds and a row expander for every slot; from md the matrix
// (sticky team column, a neutral heat scale). Rules, the order method and the seeding live behind the title's ⓘ.
import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Alert, EmptyState, PageHeader, Panel, StatGrid, SummaryStrip, TabLinks, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { firstOpenDraftSeason } from "@/lib/picks";
import { computeRookieOrder } from "@/lib/draft/order";
import { lotteryProbabilities, normalizeOdds } from "@/lib/draft/logic";
import { fmtDateTime } from "@/lib/draft/time";
import { LotteryReveal } from "@/components/draft/lottery-reveal";
import { cn, record } from "@/lib/utils";

const PAGE = PAGE_TITLES["/draft/lottery"];
export const metadata: Metadata = { title: PAGE.title };

/** The order method inside a sentence (same words as the Draft Center). */
const METHOD_WORDS = {
  REVERSE_STANDINGS: "reverse standings",
  REVERSE_MAX_PF: "reverse max potential points",
  LOTTERY: "the draft lottery",
  // legacy value, applied exactly like REVERSE_MAX_PF (@/lib/draft/logic)
  REVERSE_POTENTIAL_POINTS: "reverse max potential points",
} as const;
/** The status cell's sub-line while the order isn't a lottery (short enough for a 360px strip). */
const METHOD_SUB = {
  REVERSE_STANDINGS: "by standings",
  REVERSE_MAX_PF: "by max PF",
  LOTTERY: "by lottery",
  REVERSE_POTENTIAL_POINTS: "by max PF",
} as const;

/** The heat behind an odds cell: a neutral token scale (grey steps, no hue — blue means "tap" on this site). */
function heat(p: number) {
  if (p >= 0.25) return "bg-meter";
  if (p >= 0.1) return "bg-track";
  if (p >= 0.02) return "bg-sunken";
  return undefined;
}

export default async function LotteryPage({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const next = firstOpenDraftSeason(ctx.league.season, ctx.league.phase);
  const seasons = [next, next + 1];
  const season = seasons.includes(Number(sp.season)) ? Number(sp.season) : next;
  const settings = ctx.settings;
  const tz = settings.general.timezone;
  const isLottery = settings.draft.rookie.orderMethod === "LOTTERY";
  const [order, draft, managers] = await Promise.all([
    computeRookieOrder(ctx.league.id, season, settings),
    db.draft.findFirst({ where: { leagueId: ctx.league.id, type: "ROOKIE", season } }),
    loadManagerFirstNames(ctx.league.id), // the app shell's map, reused in this request
  ]);
  const teams = new Map(order.rows.map((r) => [r.teamId, r.team]));
  const official = order.lottery?.official ? order.lottery : null;
  const poolIds = official ? [...official.pool] : order.lotteryPool;
  const pool = poolIds
    .map((id) => teams.get(id))
    .filter((t): t is NonNullable<typeof t> => !!t)
    .map((t) => ({ id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor, ownerName: null }));
  const odds = official ? official.odds : normalizeOdds(pool.length, settings.draft.rookie.lottery.odds);
  const lot = settings.draft.rookie.lottery;
  const rules = official ? { picksDrawn: official.picksDrawn ?? null, maxDropSpots: official.maxDropSpots ?? null } : { picksDrawn: lot.picksDrawn ?? null, maxDropSpots: lot.maxDropSpots ?? null };
  const matrix = lotteryProbabilities(pool.length, odds, rules);
  const rulesText = [
    rules.picksDrawn ? `The first ${Math.min(rules.picksDrawn, pool.length)} pick${rules.picksDrawn === 1 ? " is" : "s are"} drawn by weighted odds among the teams still in the pool; the rest of the lottery teams follow in pre-lottery order.` : "Every lottery pick is drawn by weighted odds among the teams still in the pool.",
    rules.maxDropSpots ? `No team falls more than ${rules.maxDropSpots} spot${rules.maxDropSpots === 1 ? "" : "s"} below its pre-lottery seed.` : rules.picksDrawn ? "" : "A team can fall as far as the last lottery pick.",
    "Non-lottery teams follow in draft order.",
  ].filter(Boolean).join(" ");
  const draftStarted = !!draft && draft.status !== "SCHEDULED";
  const canRun = isLottery && order.status !== "NO_RESULTS" && pool.length >= 2 && !draftStarted;
  const warn = !order.regularSeasonComplete ? `The ${order.basisSeason} regular season isn't over, so the lottery teams are based on the current standings.` : null;
  const rowFor = (id: string) => order.rows.find((r) => r.teamId === id);
  const method = settings.draft.rookie.orderMethod;
  const seedsWord = order.status === "FINAL" ? "final" : "projected";
  const picksInLottery = rules.picksDrawn ? Math.min(rules.picksDrawn, pool.length) : pool.length;

  const myIdx = ctx.myTeam ? pool.findIndex((t) => t.id === ctx.myTeam!.id) : -1;
  const myTop = myIdx >= 0 ? matrix[myIdx]?.[0] ?? 0 : null;
  const pct = (p: number) => (p >= 0.9995 ? "100%" : p > 0 && p < 0.001 ? "<0.1%" : `${(p * 100).toFixed(1)}%`);
  const cell = (p: number) => (p >= 0.0005 ? (p * 100).toFixed(1) : null);
  const lotteryInfo = (
    <div className="space-y-2">
      {!isLottery && (
        <p>
          The order is set by <strong>{METHOD_WORDS[method] ?? method}</strong>, so the draw here is a simulation only.
          {ctx.isCommish ? " Switch the order method to Lottery in League Settings → Draft for an official draw." : ""}
        </p>
      )}
      <p>{rulesText}</p>
      <p>
        {lot.teams} lottery teams draw for the top picks of the {season} rookie draft. Seeds are the pre-lottery order ({seedsWord}); each odds cell is the chance of landing that pick. On phones, tap a team for its chance at every pick.
      </p>
      {warn && <p>{warn}</p>}
    </div>
  );

  // the status, in words: drawn (when) · not yet (seeds final / projected) · simulations only (the order method)
  const status = official
    ? { value: "Drawn", sub: fmtShort(official.drawnAt, tz) }
    : isLottery
      ? { value: "Not Yet", sub: `seeds ${seedsWord}` }
      : { value: "Sim Only", sub: METHOD_SUB[method] ?? "" };
  const strip =
    myIdx >= 0
      ? [
          { label: "Teams", value: pool.length, sub: "in the draw" },
          { label: "My Seed", value: `#${myIdx + 1}`, sub: "pre-lottery" },
          { label: "#1 Odds", value: pct(myTop ?? 0), sub: `${pct(odds[myIdx] ?? 0)} weight`, title: "Chance of winning the first pick" },
          { label: "Status", value: status.value, sub: status.sub },
        ]
      : [
          { label: "Teams", value: pool.length, sub: "in the draw" },
          { label: "Lottery Picks", value: picksInLottery, sub: picksInLottery < pool.length ? `then ${pool.length - picksInLottery} by seed` : "drawn by odds" },
          // the status lives here: the date once drawn, else "Not Yet" / "Sim Only"
          { label: "Draw Date", value: official ? fmtShort(official.drawnAt, tz) : status.value, sub: official ? "official" : status.sub },
        ];

  const oddsPanel = (
    <Panel variant="bar" title="Odds" subtitle={`${order.status === "FINAL" ? "Final" : "Projected"} seeds · % chance of each pick`}>
      {/* phones: one row per team (seed · team · #1 odds); the expander holds every slot */}
      <div className="md:hidden">
        <div className="flex items-center gap-2.5 border-b-2 border-rule py-1.5 t-label text-muted">
          <span className="w-6 text-center">Seed</span>
          <span className="w-8" aria-hidden />
          <span className="flex-1">Team</span>
          <span className="text-right">#1 Pick</span>
          <span className="w-4" aria-hidden />
        </div>
        <ul className="divide-y divide-line border-b border-line">
          {pool.map((t, i) => {
            const r = rowFor(t.id);
            const mine = t.id === ctx.myTeam?.id;
            return (
              <li key={t.id}>
                <details className="group">
                  <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-2.5 py-2 [&::-webkit-details-marker]:hidden" title={teamLabel(t.name, managers[t.id])}>
                    <span className="w-6 shrink-0 text-center t-figure text-rank text-muted">{i + 1}</span>
                    <TeamLogo team={t} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center text-headline text-ink">
                        <TeamName team={t} manager={managers[t.id] ?? null} />
                        {mine && <YouTag />}
                      </span>
                      {r && <span className="block text-footnote text-muted">{record(r.wins, r.losses, r.ties)}</span>}
                    </span>
                    <span className="shrink-0 text-right t-figure text-figure text-ink">{pct(matrix[i]?.[0] ?? 0)}</span>
                    <ChevronDown size={16} className="w-4 shrink-0 text-faint transition-transform duration-200 group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mb-3 space-y-3 rounded-tile bg-sunken px-4 py-3">
                    <StatGrid cols={3} items={(matrix[i] ?? []).map((p, k) => ({ key: String(k), label: `#${k + 1}`, value: cell(p) ? `${cell(p)}%` : "—" }))} />
                    <p className="text-footnote text-muted">Lottery weight {pct(odds[i] ?? 0)}</p>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </div>
      {/* md+: the matrix; the #1 column is the team's chance at the first pick (its weight is in the cell's tooltip) */}
      <div className="scroll-thin hidden overflow-x-auto md:block">
        <table className="tbl tbl-compact">
          <thead>
            <tr>
              <th className="tbl-sticky !z-20">Team</th>
              {pool.map((_, k) => (
                <th key={k} className="num">
                  #{k + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pool.map((t, i) => {
              const r = rowFor(t.id);
              const mine = t.id === ctx.myTeam?.id;
              return (
                <tr key={t.id} className={cn(mine && "row-mine")}>
                  <td className="tbl-sticky">
                    <span className="flex min-w-0 items-center gap-2" title={teamLabel(t.name, managers[t.id])}>
                      <span className="w-4 shrink-0 text-right t-figure text-figure-sm text-muted">{i + 1}</span>
                      <TeamLogo team={t} size={24} />
                      <span className="min-w-0 leading-tight">
                        <span className="flex min-w-0 items-center">
                          <TeamName team={t} manager={managers[t.id] ?? null} className="max-w-[190px] font-semibold" />
                          {mine && <YouTag />}
                        </span>
                        {r && <span className="block text-footnote text-muted">{record(r.wins, r.losses, r.ties)}</span>}
                      </span>
                    </span>
                  </td>
                  {(matrix[i] ?? []).map((p, k) => (
                    <td key={k} className={cn("num text-footnote", heat(p))} title={k === 0 ? `Lottery weight ${pct(odds[i] ?? 0)}` : undefined}>
                      {cell(p) ?? <span className="text-muted">—</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );

  const drawPanel = (
    <Panel variant="bar" title={official ? "Lottery Results" : "The Draw"} subtitle={official ? `Drawn ${fmtDateTime(official.drawnAt, tz)}` : "Revealed from the last lottery pick up to #1"}>
      <LotteryReveal
        leagueId={ctx.league.id}
        season={season}
        pool={pool}
        odds={odds}
        official={official?.result ?? null}
        drawnAt={official?.drawnAt ?? null}
        canRun={canRun}
        canClear={isLottery && !draftStarted}
        warn={warn}
        isCommish={ctx.isCommish}
        rules={rules}
        liveReveal={lot.liveReveal !== false}
        myTeamId={ctx.myTeam?.id ?? null}
      />
    </Panel>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`${season} Rookie Draft`}
        title={PAGE.title}
        shortTitle={PAGE.short}
        info={lotteryInfo}
        infoTitle="How the Lottery Works"
        className="!mb-0"
        nav={<TabLinks variant="switch" className="!mb-0" ariaLabel="Lottery season" active={String(season)} tabs={seasons.map((s) => ({ key: String(s), label: `${s} Lottery`, href: `/draft/lottery?season=${s}` }))} />}
      />
      {draftStarted && <Alert tone="warn">The {draft!.name} has started — the lottery result is locked.</Alert>}
      {order.status === "NO_RESULTS" ? (
        <EmptyState title={`No ${order.basisSeason} Results Yet`}>The lottery pool comes from the {order.basisSeason} standings.</EmptyState>
      ) : pool.length < 2 ? (
        <EmptyState title="Not Enough Lottery Teams">Set at least two lottery teams in League Settings → Draft.</EmptyState>
      ) : (
        <>
          <SummaryStrip items={strip} />
          {/* before the draw the odds answer the page's question; once it is official the result does. The odds
              matrix takes the wider column (3:2), so six picks fit beside the draw at 1024 without scrolling */}
          <div className={cn("grid gap-6 lg:gap-8", official ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
            {official ? drawPanel : oddsPanel}
            {official ? oddsPanel : drawPanel}
          </div>
        </>
      )}
    </div>
  );
}

function fmtShort(d: string | Date, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(new Date(d));
}
