// Draft Results — "Who went where, and for how much?" The one home of a completed draft's results (a finished
// /draft/auction points here).
// Large title under the draft's name and date as the kicker; other drafts in a switch under it (?id= picks one).
// Auction: [Biggest Prices · First Sales] (?view=price | order; the old nomination / team / spending views still open),
// the KPI trio (Players · Budget · Avg Price), "Most Expensive · Top 12" (or "First Sales") as roster-style rows (photo,
// name, position + NFL team · fantasy team, PRICE / YRS) with the dense table from md, then "By Team": a row per team
// with its spending by position as a stacked bar; tap for the dollars at each position and its buys (league totals
// close the list).
// Rookie draft: one switch per round (+ All), KPI four (Picks · Salary · Auto · Traded), the round's picks as rows
// (pick, photo, player, team, SAL / YRS) with the table from md, then "By Team". Money is fmtMoney ($3,015) throughout.
import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, ListOrdered } from "lucide-react";
import { getLeagueContext } from "@/lib/league";
import { BarTotal, ButtonCard, ButtonStack, EmptyRow, PageHeader, SectionBar, SegmentedLinks, SummaryStrip, TabLinks, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { ShowMore } from "@/components/ui/client";
import { HeadshotBadge, InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { auctionResults, POSITION_ORDER, resultDrafts, rookieResults, spendingByPosition, type AuctionResultRow, type RookieResultRow } from "@/lib/draft/results";
import { roundPickLabel } from "@/lib/draft/logic";
import { auctionRules } from "@/lib/draft/data";
import { shortName } from "@/lib/team/format";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { cn, fmtMoney } from "@/lib/utils";
import { PlayerCell, typeLabel } from "@/components/draft/bits";
import type { Team } from "@prisma/client";

const PAGE = PAGE_TITLES["/draft/results"];
export const metadata: Metadata = { title: PAGE.title };

// position colours for the spending bars (same hues as PosPill, written out for Tailwind's JIT)
const POS_BAR: Record<string, string> = {
  QB: "bg-posfill-qb",
  RB: "bg-posfill-rb",
  WR: "bg-posfill-wr",
  TE: "bg-posfill-te",
  K: "bg-posfill-k",
  DEF: "bg-posfill-def",
  DL: "bg-posfill-flex",
  LB: "bg-posfill-flex/70",
  DB: "bg-posfill-flex/45",
};

const STATUS_WORD: Record<string, string> = { LIVE: "Live", PAUSED: "Paused", SCHEDULED: "Scheduled", COMPLETE: "Complete" };

type SP = { id?: string; view?: string; round?: string };
/** teamId → manager first name (loadManagerFirstNames): team names read "Avery - Gridiron Gang" */
type Managers = Readonly<Record<string, string>>;
const labelIn = (m: Managers, t: { id: string; name: string }) => teamLabel(t.name, m[t.id]);

function dateText(d: Date | null | undefined, tz: string, withYear: boolean) {
  return d ? new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", ...(withYear ? { year: "numeric" as const } : {}) }).format(d) : null;
}

export default async function DraftResultsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const tz = ctx.settings.general.timezone;
  const drafts = await resultDrafts(ctx.league.id);
  const draft = drafts.find((d) => d.id === sp.id) ?? drafts[0];
  if (!draft) {
    return (
      <div>
        <PageHeader kicker="Draft History" title={PAGE.title} shortTitle={PAGE.short} />
        <SectionBar title="Results">
          <EmptyRow icon={<ListOrdered aria-hidden />} title="No Draft Results Yet" sub="Results appear as soon as the first pick is made or an auction lot is sold." />
        </SectionBar>
      </div>
    );
  }
  const base = `/draft/results?id=${draft.id}`;
  const kind = draft.type === "AUCTION" ? auctionRules(draft, ctx.settings).kind : undefined;
  const when = dateText(draft.completedAt ?? draft.startTime, tz, (draft.completedAt ?? draft.startTime)?.getUTCFullYear() !== draft.season);
  // the kicker: "2026 Salary Auction · Aug 20" (+ the status word while the draft isn't complete)
  const kicker = [draft.name, when, draft.status !== "COMPLETE" ? (STATUS_WORD[draft.status] ?? draft.status) : null].filter(Boolean).join(" · ");
  const myTeamId = ctx.myTeam?.id ?? null;
  const managers = await loadManagerFirstNames(ctx.league.id);

  return (
    <div>
      <PageHeader
        kicker={kicker}
        title={PAGE.title}
        shortTitle={PAGE.short}
        nav={drafts.length > 1 ? <TabLinks variant="switch" className="!mb-0" ariaLabel="Draft" active={draft.id} tabs={drafts.map((d) => ({ key: d.id, label: d.name, href: `/draft/results?id=${d.id}` }))} /> : undefined}
      />
      {draft.type === "AUCTION" ? (
        <AuctionResults data={await auctionResults(draft, ctx.league.season)} view={sp.view} base={base} myTeamId={myTeamId} managers={managers} budget={auctionRules(draft, ctx.settings).budget} typeText={typeLabel(draft.type, kind)} />
      ) : (
        <RookieResults rows={await rookieResults(draft)} round={sp.round} view={sp.view} base={base} myTeamId={myTeamId} managers={managers} />
      )}
      <ButtonStack label="Draft links" className="mt-8 sm:grid-cols-2 lg:max-w-3xl">
        <ButtonCard href="/draft" icon={<Gavel aria-hidden />} title="Draft Center" subtitle="Upcoming drafts, the order and the rooms" />
        {draft.type === "ROOKIE" && <ButtonCard href="/rookies" icon={<ListOrdered aria-hidden />} title="Rookie Rankings" subtitle="This year's class, ranked" />}
      </ButtonStack>
    </div>
  );
}

// ───────── shared rows ─────────

const ROW = "flex min-h-16 items-center gap-3 border-b border-line py-2 last:border-b-0";

function TeamLine({ team, myTeamId, managers }: { team: Team; myTeamId: string | null; managers: Managers }) {
  return team.id === myTeamId ? (
    <>
      {team.abbrev}
      <YouTag />
    </>
  ) : (
    <TeamName team={team} manager={managers[team.id] ?? null} className="font-medium" />
  );
}

/** Photo · short name · position pill, NFL team · fantasy team (YOU) — the roster-style player block. */
function PlayerBlock({ player, position, team, myTeamId, managers }: { player: RookieResultRow["player"]; position: string; team: Team; myTeamId: string | null; managers: Managers }) {
  return (
    <>
      <HeadshotBadge player={{ ...player, position }} nflTeam={player.team} variant="cutout" size={48} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <Link href={`/players/${player.id}`} title={player.fullName} className="min-w-0 truncate text-headline text-ink hover:underline">
            {shortName(player.fullName, position)}
          </Link>
          <InjuryLetter status={player.injuryStatus} className="text-footnote" />
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
          <PosPill pos={position} />
          {/* the NFL team and the first name keep their width; only the team name truncates. Under 375px the NFL
              abbreviation steps aside (the headshot carries its logo) so the team name keeps a few letters */}
          <span className="flex min-w-0 items-baseline" title={labelIn(managers, team)}>
            {position !== "DEF" && player.team ? <span className="shrink-0 whitespace-pre max-[374px]:hidden">{player.team} · </span> : null}
            <TeamLine team={team} myTeamId={myTeamId} managers={managers} />
          </span>
        </span>
      </span>
    </>
  );
}

/** One team's row in "By Team": tap to open its players (native disclosure; works without JS). `bar` sits under the
 *  sub-line (the auction's spending split); `detail` opens above the players (the dollars at each position). */
function TeamDisclosure({ team, myTeamId, managers, sub, stat, bar, detail, children }: { team: Team; myTeamId: string | null; managers: Managers; sub: React.ReactNode; stat: React.ReactNode; bar?: React.ReactNode; detail?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press active:bg-pressed-fill [&::-webkit-details-marker]:hidden">
          <TeamLogo team={team} size={40} />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center">
              <TeamName team={team} manager={managers[team.id] ?? null} title={labelIn(managers, team)} className="text-headline text-ink" />
              {team.id === myTeamId && <YouTag />}
            </span>
            <span className="block truncate text-footnote text-muted">{sub}</span>
            {bar}
          </span>
          {stat}
          <Icon name="chevronDown" size={13} className="shrink-0 text-faint transition-transform duration-quick group-open:rotate-180" />
        </summary>
        <div className="mb-2 rounded-tile bg-sunken px-3">
          {detail && <div className="border-b border-line py-3">{detail}</div>}
          <ul>{children}</ul>
        </div>
      </details>
    </li>
  );
}

function MiniRow({ player, position, left, right }: { player: RookieResultRow["player"]; position: string; left?: React.ReactNode; right: React.ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
      {left}
      <PosPill pos={position} />
      <Link href={`/players/${player.id}`} className="min-w-0 flex-1 truncate text-callout text-ink hover:underline" title={player.fullName}>
        {player.fullName}
      </Link>
      <span className="numeral shrink-0 text-right text-footnote text-muted">{right}</span>
    </li>
  );
}

// ───────── Auction ─────────

function AuctionResults({ data, view, base, myTeamId, managers, budget, typeText }: { data: Awaited<ReturnType<typeof auctionResults>>; view: string | undefined; base: string; myTeamId: string | null; managers: Managers; budget: number; typeText: string }) {
  const { rows, source, passed } = data;
  if (!rows.length)
    return (
      <SectionBar title="Results">
        <EmptyRow icon={<Gavel aria-hidden />} title="No Sales Yet" sub="Sold players show up here live during the auction." />
      </SectionBar>
    );
  const order = view === "order" || view === "nomination";
  const total = rows.reduce((a, r) => a + r.price, 0);
  const byPrice = [...rows].sort((a, b) => b.price - a.price || a.player.fullName.localeCompare(b.player.fullName));
  // first sales: the room's nomination order; an imported auction keeps the order its sales were recorded in
  const byOrder = [...rows].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0) || a.at.getTime() - b.at.getTime());
  const list = order ? byOrder : byPrice;
  const top = byPrice[0]!;
  const spend = spendingByPosition(rows);
  const positions = POSITION_ORDER.filter((p) => rows.some((r) => r.position === p));
  const biggest = Math.max(1, ...spend.map((s) => s.total));
  // the league's dollars at each position (the line under By Team)
  const league = positions.map((p) => {
    const v = rows.filter((r) => r.position === p);
    return { p, amount: v.reduce((a, r) => a + r.price, 0), count: v.length };
  });
  const imported = source === "TRANSACTIONS";
  const shown = Math.min(12, list.length);
  const about = (
    <p>
      {typeText}. {order ? (imported ? "First Sales lists the sales in the order the league recorded them." : "First Sales lists the lots in nomination order.") : "Biggest Prices lists every sale, highest first."}
      {imported ? " This auction was recorded before the live auction room existed: prices come from the transaction log and contract years from current contracts, so nominations and bids aren't available." : ""}
    </p>
  );

  return (
    <>
      <SegmentedLinks
        full
        variant="switch"
        active={order ? "order" : "price"}
        ariaLabel="Results view"
        options={[
          { key: "price", label: "Biggest Prices", href: `${base}&view=price` },
          { key: "order", label: "First Sales", href: `${base}&view=order` },
        ]}
        className="mb-4 md:max-w-sm"
      />
      <SummaryStrip
        items={[
          { label: "Players", value: rows.length, sub: passed ? `${passed} passed` : undefined },
          { label: "Budget", value: fmtMoney(budget), title: `${fmtMoney(budget)} per team · ${fmtMoney(total)} spent in all` },
          // the average, a figure the list doesn't show (the top price is Biggest Prices' first row; First Sales
          // keeps it as the sub-line), FF-13
          {
            label: "Avg Price",
            value: fmtMoney(total / rows.length),
            sub: order ? `top ${fmtMoney(top.price)}` : undefined,
            title: `${fmtMoney(total)} spent on ${rows.length} players · top price ${fmtMoney(top.price)}, ${top.player.fullName} · ${labelIn(managers, top.team)}`,
          },
        ]}
      />

      <SectionBar
        id="sales"
        title={order ? "First Sales" : "Most Expensive"}
        // phones list the first 12 (Show All for the rest): the bar says the list's own fact, "Top 12" / "First 12";
        // from md the table holds every sale in its scroll box and the Players KPI above counts them (FF-13)
        value={
          <span className="md:hidden">
            <BarTotal label={order ? "First" : "Top"} value={shown} />
          </span>
        }
        info={about}
        infoTitle={order ? "First Sales" : "Most Expensive"}
        className="mt-6"
      >
        <ShowMore as="ul" initial={12} moreLabel={`Show All ${rows.length}`} className="md:hidden" buttonClassName="md:hidden">
          {list.map((r, i) => (
            <li key={r.key} className={ROW}>
              {order && <span className="numeral w-6 shrink-0 text-center text-footnote text-muted">{r.sequence ?? i + 1}</span>}
              <PlayerBlock player={r.player} position={r.position} team={r.team} myTeamId={myTeamId} managers={managers} />
              <RosterStat label="Price" value={fmtMoney(r.price)} />
              <RosterStat label="Yrs" value={r.years ?? "–"} className="w-9 max-[374px]:w-8 sm:w-10" />
            </li>
          ))}
        </ShowMore>
        <SalesTable rows={list} byNomination={order && !imported} myTeamId={myTeamId} managers={managers} />
      </SectionBar>

      <SectionBar
        id="by-team"
        title="By Team"
        value={<BarTotal label="Spent" value={fmtMoney(total)} />}
        info={<p>What each team spent, biggest spender first. Each bar splits a team&apos;s spending by position, scaled to the biggest spender. Tap a team for its dollars at each position and its buys; the league&apos;s totals by position close the list.</p>}
        className="mt-8"
      >
        {positions.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-footnote text-muted" aria-hidden>
            {positions.map((p) => (
              <span key={p} className="inline-flex items-center gap-1.5">
                <span className={cn("h-2.5 w-2.5 rounded-sm", POS_BAR[p] ?? "bg-muted")} /> {p}
              </span>
            ))}
          </div>
        )}
        <ul className="border-y border-line">
          {spend.map((s) => {
            const buys = rows.filter((r) => r.team.id === s.team.id).sort((a, b) => b.price - a.price);
            const best = buys[0];
            return (
              <TeamDisclosure
                key={s.team.id}
                team={s.team}
                myTeamId={myTeamId}
                managers={managers}
                sub={`${s.count} ${s.count === 1 ? "player" : "players"}${best ? ` · top: ${shortName(best.player.fullName, best.position)} ${fmtMoney(best.price)}` : ""}`}
                bar={<SpendBar spend={s} positions={positions} biggest={biggest} />}
                stat={<RosterStat label="Spent" value={fmtMoney(s.total)} />}
                detail={<PositionSpend spend={s} positions={positions} />}
              >
                {buys.map((r) => (
                  <MiniRow key={r.key} player={r.player} position={r.position} right={`${fmtMoney(r.price)}${r.years ? ` · ${r.years} yr` : ""}`} />
                ))}
              </TeamDisclosure>
            );
          })}
        </ul>
        <p className="py-3 text-footnote text-muted">
          <span className="t-label">League</span> {league.map((l) => `${l.p} ${fmtMoney(l.amount)} (${l.count})`).join(" · ")} · {fmtMoney(total)} for {rows.length} {rows.length === 1 ? "player" : "players"}
        </p>
      </SectionBar>
    </>
  );
}

function SalesTable({ rows, byNomination, myTeamId, managers }: { rows: AuctionResultRow[]; byNomination: boolean; myTeamId: string | null; managers: Managers }) {
  return (
    <div className="hidden md:block">
      <div className="scroll-thin max-h-[75vh] overflow-auto">
        <table className="tbl">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr>
              <th className="num w-10">#</th>
              <th>Player</th>
              <th>Team</th>
              {byNomination && <th className="hidden lg:table-cell">Nominated By</th>}
              <th className="num">Price</th>
              <th className="num">Yrs</th>
              {byNomination && <th>Bids</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={cn(r.team.id === myTeamId && "row-mine")}>
                <td className="num text-muted">{byNomination ? r.sequence : i + 1}</td>
                <td className="max-w-[260px]">
                  <PlayerCell player={{ ...r.player, position: r.position }} size={30} />
                </td>
                <td className="max-w-[220px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <TeamLogo team={r.team} size={24} />
                    <TeamName team={r.team} manager={managers[r.team.id] ?? null} title={labelIn(managers, r.team)} className="font-semibold" />
                    {r.team.id === myTeamId && <YouTag />}
                  </span>
                </td>
                {byNomination && <td className="hidden lg:table-cell">{r.nominatedBy ? <TeamName team={r.nominatedBy} manager={managers[r.nominatedBy.id] ?? null} wrap /> : "—"}</td>}
                <td className="num font-semibold">{fmtMoney(r.price)}</td>
                <td className="num">{r.years ?? "—"}</td>
                {byNomination && (
                  <td>
                    {r.bids.length ? (
                      <details>
                        <summary className="inline-flex min-h-8 cursor-pointer items-center text-accent">{r.bids.length} Bids</summary>
                        <ol className="mt-1 space-y-0.5">
                          {r.bids.map((b, j) => (
                            <li key={j} className="tabular-nums">
                              {b.team} {fmtMoney(b.amount)}
                            </li>
                          ))}
                        </ol>
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A team's spending split by position, as a thin stacked bar scaled to the biggest spender (the By Team rows). */
function SpendBar({ spend: s, positions, biggest }: { spend: ReturnType<typeof spendingByPosition>[number]; positions: string[]; biggest: number }) {
  return (
    // the scale tops out at 28rem, so a wide screen doesn't stretch the bars across the page
    <span className="mt-1.5 block max-w-md">
      <span
        className="flex h-2 overflow-hidden rounded-full bg-track"
        style={{ width: `${Math.max(8, (s.total / biggest) * 100)}%` }}
        role="img"
        aria-label={positions.map((p) => `${p} ${fmtMoney(s.byPos[p]?.amount ?? 0)}`).join(", ")}
      >
        {positions.map((p) =>
          s.byPos[p] ? <span key={p} className={cn("h-full border-r border-surface last:border-r-0", POS_BAR[p] ?? "bg-muted")} style={{ width: `${s.total ? (s.byPos[p].amount / s.total) * 100 : 0}%` }} /> : null,
        )}
      </span>
    </span>
  );
}

/** A team's dollars at each position (+ the total), opened from its By Team row. */
function PositionSpend({ spend: s, positions }: { spend: ReturnType<typeof spendingByPosition>[number]; positions: string[] }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {positions.map((p) => (
        <div key={p} className="min-w-0">
          <div className="flex h-5 items-center">
            <PosPill pos={p} />
          </div>
          <div className="mt-1 t-figure text-figure text-ink">{s.byPos[p] ? fmtMoney(s.byPos[p].amount) : "—"}</div>
          <div className="text-footnote text-muted">{s.byPos[p] ? `${s.byPos[p].count} ${s.byPos[p].count === 1 ? "player" : "players"}` : "none"}</div>
        </div>
      ))}
      <div className="min-w-0">
        <div className="flex h-5 items-center t-label text-muted">Total</div>
        <div className="mt-1 t-figure text-figure text-ink">{fmtMoney(s.total)}</div>
        <div className="text-footnote text-muted">
          {s.count} {s.count === 1 ? "player" : "players"}
        </div>
      </div>
    </div>
  );
}

// ───────── Rookie draft ─────────

function RookieResults({ rows, round: roundParam, view, base, myTeamId, managers }: { rows: RookieResultRow[]; round: string | undefined; view: string | undefined; base: string; myTeamId: string | null; managers: Managers }) {
  if (!rows.length)
    return (
      <SectionBar title="Results">
        <EmptyRow icon={<ListOrdered aria-hidden />} title="No Picks Yet" sub="Picks show up here live as they're made." />
      </SectionBar>
    );
  const rounds = [...new Set(rows.map((r) => r.round))].sort((a, b) => a - b);
  const salary = rows.reduce((a, r) => a + r.salary, 0);
  // ?round=n picks one round; "all" (or the old ?view=round) lists every round
  const requested = Number.parseInt(roundParam ?? "", 10);
  const active = roundParam === "all" || (!roundParam && view === "round") ? "all" : rounds.includes(requested) ? String(requested) : String(rounds[0]);
  const shown = active === "all" ? rounds : [Number(active)];
  const teams = [...new Map(rows.map((r) => [r.team.id, r.team])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const tabs = [...rounds.map((r) => ({ key: String(r), label: `Round ${r}`, href: `${base}&round=${r}` })), { key: "all", label: "All Rounds", href: `${base}&round=all` }];

  return (
    <>
      <TabLinks variant="switch" ariaLabel="Round" active={active} tabs={tabs} />
      <SummaryStrip
        items={[
          { label: "Picks", value: rows.length, sub: `${rounds.length} ${rounds.length === 1 ? "round" : "rounds"}` },
          { label: "Salary", value: fmtMoney(salary), sub: "committed" },
          { label: "Auto", value: rows.filter((r) => r.isAutopick).length, sub: "autopicks" },
          { label: "Traded", value: rows.filter((r) => r.via).length, sub: "picks used", title: "Traded picks used" },
        ]}
      />

      <div className="mt-6 space-y-6">
        {shown.map((round) => {
          const picks = rows.filter((r) => r.round === round);
          return (
            <SectionBar key={round} id={`round-${round}`} title={`Round ${round}`} value={<BarTotal label="Picks" value={picks.length} />}>
              <ul className="md:hidden">
                {picks.map((r) => (
                  <li key={r.overall} className={ROW}>
                    <span className="w-9 shrink-0 leading-tight">
                      <span className="numeral block text-headline text-ink">{roundPickLabel(r.round, r.pickInRound)}</span>
                      <span className="block text-footnote text-muted">#{r.overall}</span>
                    </span>
                    <PlayerBlock player={r.player} position={r.player.position} team={r.team} myTeamId={myTeamId} managers={managers} />
                    <RosterStat label="Sal" value={fmtMoney(r.salary)} />
                    <RosterStat label="Yrs" value={r.contractYears} className="w-9 max-[374px]:w-8 sm:w-10" />
                  </li>
                ))}
              </ul>
              <RookieTable rows={picks} myTeamId={myTeamId} managers={managers} />
            </SectionBar>
          );
        })}

        <SectionBar id="by-team" title="By Team" value={<BarTotal label="Salary" value={fmtMoney(salary)} />} info={<p>Every team&apos;s picks. Tap a team to open them; &ldquo;via&rdquo; names the team a traded pick came from.</p>}>
          <ul>
            {teams.map((t) => {
              const mine = rows.filter((r) => r.team.id === t.id);
              const total = mine.reduce((a, r) => a + r.salary, 0);
              return (
                <TeamDisclosure key={t.id} team={t} myTeamId={myTeamId} managers={managers} sub={`${mine.length} ${mine.length === 1 ? "pick" : "picks"}${mine[0] ? ` · first: ${roundPickLabel(mine[0].round, mine[0].pickInRound)}` : ""}`} stat={<RosterStat label="Salary" value={fmtMoney(total)} />}>
                  {mine.map((r) => (
                    <MiniRow
                      key={r.overall}
                      player={r.player}
                      position={r.player.position}
                      left={<span className="numeral w-9 shrink-0 text-footnote font-semibold text-ink">{roundPickLabel(r.round, r.pickInRound)}</span>}
                      right={`${fmtMoney(r.salary)} · ${r.contractYears} yr${r.via ? ` · via ${r.via.abbrev}` : ""}`}
                    />
                  ))}
                </TeamDisclosure>
              );
            })}
          </ul>
        </SectionBar>
      </div>
    </>
  );
}

function RookieTable({ rows, myTeamId, managers }: { rows: RookieResultRow[]; myTeamId: string | null; managers: Managers }) {
  return (
    <div className="scroll-thin hidden overflow-x-auto md:block">
      <table className="tbl">
        <thead>
          <tr>
            <th className="w-14">Pick</th>
            <th className="num w-10">#</th>
            <th>Team</th>
            <th>Player</th>
            <th className="hidden lg:table-cell">College</th>
            <th className="num">Salary</th>
            <th className="num">Yrs</th>
            <th className="hidden lg:table-cell">Now With</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.overall} className={cn(r.team.id === myTeamId && "row-mine")}>
              <td className="numeral font-semibold">{roundPickLabel(r.round, r.pickInRound)}</td>
              <td className="num text-muted">{r.overall}</td>
              <td className="max-w-[220px]">
                <span className="flex min-w-0 items-center gap-2">
                  <TeamLogo team={r.team} size={24} />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center">
                      <TeamName team={r.team} manager={managers[r.team.id] ?? null} title={labelIn(managers, r.team)} className="font-semibold" />
                      {r.team.id === myTeamId && <YouTag />}
                    </span>
                    {r.via && (
                      <span className="flex min-w-0 items-baseline text-footnote text-muted" title={`via ${labelIn(managers, r.via)}`}>
                        <span className="shrink-0 whitespace-pre">via </span>
                        <TeamName team={r.via} manager={managers[r.via.id] ?? null} className="font-medium" />
                      </span>
                    )}
                  </span>
                </span>
              </td>
              <td className="max-w-[260px]">
                <PlayerCell player={r.player} size={30} sub={r.isAutopick ? <span className="t-label text-muted">Auto</span> : null} />
              </td>
              <td className="hidden text-muted lg:table-cell">{r.player.college ?? "—"}</td>
              <td className="num font-semibold">{fmtMoney(r.salary)}</td>
              <td className="num">{r.contractYears}</td>
              <td className="hidden lg:table-cell">{r.nowWith ? r.nowWith.id === r.team.id ? <span className="text-muted">Same Team</span> : <TeamName team={r.nowWith} manager={managers[r.nowWith.id] ?? null} wrap /> : <span className="text-muted">Released</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

