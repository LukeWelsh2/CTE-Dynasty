// Draft Results (v4) — "Who went where, and for how much?"
// Large title + the draft's name and date (other drafts as chips, ?id= picks one).
// Auction: [Biggest Prices · First Sales] (?view=price | order; the old nomination / team / spending views still open),
// the KPI trio (Players · Budget · Top Price), "Most Expensive 12 of N" (or "First Sales") as roster-style rows (photo,
// name, position + NFL team · fantasy team, PRICE / YRS) with the dense table from md, then "By Team" (a row per team,
// tap to open its buys) and "Spending by Position" (stacked bars; the table from md).
// Rookie draft: one segment per round (+ All), KPI four (Picks · Salary · Auto · Traded), the round's picks as rows
// (pick, photo, player, team, SAL / YRS) with the table from md, then "By Team".
import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, ListOrdered } from "lucide-react";
import { getLeagueContext } from "@/lib/league";
import { BarTotal, ButtonCard, ButtonStack, EmptyRow, PageHeader, SectionBar, SegmentedLinks, SummaryStrip, TabLinks, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { HeadshotBadge, InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { auctionResults, POSITION_ORDER, resultDrafts, rookieResults, spendingByPosition, type AuctionResultRow, type RookieResultRow } from "@/lib/draft/results";
import { roundPickLabel } from "@/lib/draft/logic";
import { auctionRules } from "@/lib/draft/data";
import { shortName } from "@/lib/team/format";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { cn } from "@/lib/utils";
import { PlayerCell, typeLabel } from "@/components/draft/bits";
import type { Team } from "@prisma/client";

export const metadata: Metadata = { title: "Draft Results" };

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

const STATUS_WORD: Record<string, string> = { LIVE: "Live now", PAUSED: "Paused", SCHEDULED: "Scheduled", COMPLETE: "Complete" };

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
        <PageHeader title="Draft Results" subtitle="Draft history" />
        <SectionBar title="Results">
          <EmptyRow icon={<ListOrdered aria-hidden />} title="No Draft Results Yet" sub="Results appear as soon as the first pick is made or an auction lot is sold." />
        </SectionBar>
      </div>
    );
  }
  const base = `/draft/results?id=${draft.id}`;
  const kind = draft.type === "AUCTION" ? auctionRules(draft, ctx.settings).kind : undefined;
  const when = dateText(draft.completedAt ?? draft.startTime, tz, (draft.completedAt ?? draft.startTime)?.getUTCFullYear() !== draft.season);
  const subtitle = [draft.name, when, draft.status !== "COMPLETE" ? (STATUS_WORD[draft.status] ?? draft.status) : null].filter(Boolean).join(" · ");
  const myTeamId = ctx.myTeam?.id ?? null;
  const managers = await loadManagerFirstNames(ctx.league.id);

  return (
    <div>
      <PageHeader title="Draft Results" subtitle={subtitle} shortTitle="Results" />
      {drafts.length > 1 && <TabLinks active={draft.id} tabs={drafts.map((d) => ({ key: d.id, label: d.name, href: `/draft/results?id=${d.id}` }))} />}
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

/** One team's row in "By Team": tap to open its players (native disclosure; works without JS). */
function TeamDisclosure({ team, myTeamId, managers, sub, stat, children }: { team: Team; myTeamId: string | null; managers: Managers; sub: React.ReactNode; stat: React.ReactNode; children: React.ReactNode }) {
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
          </span>
          {stat}
          <Icon name="chevronDown" size={13} className="shrink-0 text-faint transition-transform duration-quick group-open:rotate-180" />
        </summary>
        <ul className="mb-2 rounded-md bg-sunken px-3">{children}</ul>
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
          { label: "Budget", value: `$${budget}`, title: `$${budget} per team · $${total.toLocaleString()} spent in all` },
          { label: "Top Price", value: `$${top.price}`, title: `${top.player.fullName} · ${labelIn(managers, top.team)}` },
        ]}
      />

      <SectionBar id="sales" title={order ? "First Sales" : "Most Expensive"} value={
          <span className="whitespace-nowrap text-footnote text-muted">
            <b className="numeral font-bold text-ink">{shown}</b> <span className="font-label text-label uppercase">of</span> <span className="numeral">{rows.length}</span>
          </span>
        } info={about} infoTitle={order ? "First Sales" : "Most Expensive"} className="mt-6">
        <ShowMore as="ul" initial={12} moreLabel={`Show All ${rows.length}`} className="md:hidden">
          {list.map((r, i) => (
            <li key={r.key} className={ROW}>
              {order && <span className="numeral w-6 shrink-0 text-center text-footnote text-muted">{r.sequence ?? i + 1}</span>}
              <PlayerBlock player={r.player} position={r.position} team={r.team} myTeamId={myTeamId} managers={managers} />
              <RosterStat label="Price" value={`$${r.price}`} />
              <RosterStat label="Yrs" value={r.years ?? "–"} className="w-9 max-[374px]:w-8 sm:w-10" />
            </li>
          ))}
        </ShowMore>
        <SalesTable rows={list} byNomination={order && !imported} myTeamId={myTeamId} managers={managers} />
      </SectionBar>

      <SectionBar id="by-team" title="By Team" value={<BarTotal label="Spent" value={`$${total.toLocaleString()}`} />} info={<p>What each team spent, biggest spender first. Tap a team for its buys.</p>} className="mt-8">
        <ul>
          {spend.map((s) => {
            const buys = rows.filter((r) => r.team.id === s.team.id).sort((a, b) => b.price - a.price);
            const best = buys[0];
            return (
              <TeamDisclosure
                key={s.team.id}
                team={s.team}
                myTeamId={myTeamId}
                managers={managers}
                sub={`${s.count} ${s.count === 1 ? "player" : "players"}${best ? ` · top: ${shortName(best.player.fullName, best.position)} $${best.price}` : ""}`}
                stat={<RosterStat label="Spent" value={`$${s.total}`} />}
              >
                {buys.map((r) => (
                  <MiniRow key={r.key} player={r.player} position={r.position} right={`$${r.price}${r.years ? ` · ${r.years} yr` : ""}`} />
                ))}
              </TeamDisclosure>
            );
          })}
        </ul>
      </SectionBar>

      <SpendingSection spend={spend} rows={rows} positions={positions} total={total} myTeamId={myTeamId} managers={managers} />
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
                    <TeamLogo team={r.team} size={22} />
                    <TeamName team={r.team} manager={managers[r.team.id] ?? null} title={labelIn(managers, r.team)} className="font-semibold" />
                    {r.team.id === myTeamId && <YouTag />}
                  </span>
                </td>
                {byNomination && <td className="hidden lg:table-cell">{r.nominatedBy ? <TeamName team={r.nominatedBy} manager={managers[r.nominatedBy.id] ?? null} wrap /> : "—"}</td>}
                <td className="num font-semibold">${r.price}</td>
                <td className="num">{r.years ?? "—"}</td>
                {byNomination && (
                  <td>
                    {r.bids.length ? (
                      <details>
                        <summary className="inline-flex min-h-8 cursor-pointer items-center text-brand-600 dark:text-brand-400">{r.bids.length} Bids</summary>
                        <ol className="mt-1 space-y-0.5">
                          {r.bids.map((b, j) => (
                            <li key={j} className="tabular-nums">
                              {b.team} ${b.amount}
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

function SpendingSection({ spend, rows, positions, total, myTeamId, managers }: { spend: ReturnType<typeof spendingByPosition>; rows: AuctionResultRow[]; positions: string[]; total: number; myTeamId: string | null; managers: Managers }) {
  const top = Math.max(1, ...spend.map((s) => s.total));
  const league = positions.map((p) => {
    const v = rows.filter((r) => r.position === p);
    return { p, amount: v.reduce((a, r) => a + r.price, 0), count: v.length };
  });
  return (
    <SectionBar
      id="spending"
      title="Spending by Position"
      value={<span className="hidden sm:inline">Dollars Won at Each Position</span>}
      info={<p>Each bar is one team&apos;s spending, split by position and scaled to the biggest spender. Tap a team for its dollars by position.</p>}
      className="mt-8"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-footnote text-muted" aria-hidden>
        {positions.map((p) => (
          <span key={p} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-sm", POS_BAR[p] ?? "bg-muted")} /> {p}
          </span>
        ))}
      </div>
      {/* phones: one stacked bar per team, tap for the dollars */}
      <ul className="border-t border-line md:hidden">
        {spend.map((s) => (
          <li key={s.team.id} className="border-b border-line last:border-b-0">
            <details className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press active:bg-pressed-fill [&::-webkit-details-marker]:hidden">
                <TeamLogo team={s.team} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center">
                      <TeamName team={s.team} manager={managers[s.team.id] ?? null} title={labelIn(managers, s.team)} className="text-headline text-ink" />
                      {s.team.id === myTeamId && <YouTag />}
                    </span>
                    <span className="numeral shrink-0 text-headline text-ink">${s.total}</span>
                  </span>
                  <span
                    className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-track"
                    style={{ width: `${Math.max(8, (s.total / top) * 100)}%` }}
                    role="img"
                    aria-label={positions.map((p) => `${p} $${s.byPos[p]?.amount ?? 0}`).join(", ")}
                  >
                    {positions.map((p) =>
                      s.byPos[p] ? <span key={p} className={cn("h-full border-r border-surface last:border-r-0", POS_BAR[p] ?? "bg-muted")} style={{ width: `${(s.byPos[p].amount / s.total) * 100}%` }} /> : null,
                    )}
                  </span>
                </span>
              </summary>
              <div className="mb-2 grid grid-cols-3 gap-3 rounded-md bg-sunken px-3 py-3">
                {positions.map((p) => (
                  <div key={p} className="min-w-0">
                    <PosPill pos={p} />
                    <div className="numeral mt-1 text-headline text-ink">{s.byPos[p] ? `$${s.byPos[p].amount}` : "—"}</div>
                    <div className="text-footnote text-muted">{s.byPos[p] ? `${s.byPos[p].count} ${s.byPos[p].count === 1 ? "player" : "players"}` : "none"}</div>
                  </div>
                ))}
                <div className="min-w-0">
                  <span className="font-label text-label uppercase text-muted">Total</span>
                  <div className="numeral mt-1 text-headline text-ink">${s.total}</div>
                  <div className="text-footnote text-muted">{s.count} players</div>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <p className="py-3 text-footnote text-muted md:hidden">League: {league.map((l) => `${l.p} $${l.amount}`).join(" · ")}</p>
      {/* md+: the table */}
      <div className="scroll-thin hidden overflow-x-auto border-t border-line md:block">
        <table className="tbl">
          <thead>
            <tr>
              <th>Team</th>
              {positions.map((p) => (
                <th key={p} className="num">
                  {p}
                </th>
              ))}
              <th className="num">Total</th>
              <th className="num">Players</th>
            </tr>
          </thead>
          <tbody>
            {spend.map((s) => (
              <tr key={s.team.id} className={cn(s.team.id === myTeamId && "row-mine")}>
                <td>
                  <span className="flex items-center gap-2">
                    <TeamLogo team={s.team} size={22} /> <TeamName team={s.team} manager={managers[s.team.id] ?? null} className="font-semibold" />
                    {s.team.id === myTeamId && <YouTag />}
                  </span>
                </td>
                {positions.map((p) => (
                  <td key={p} className="num">
                    {s.byPos[p] ? (
                      <>
                        ${s.byPos[p].amount}
                        <span className="text-footnote text-muted"> ({s.byPos[p].count})</span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                ))}
                <td className="num font-bold">${s.total}</td>
                <td className="num">{s.count}</td>
              </tr>
            ))}
            <tr className="bg-sunken font-semibold">
              <td>League</td>
              {league.map((l) => (
                <td key={l.p} className="num">
                  ${l.amount}
                  <span className="text-footnote font-semibold text-muted"> ({l.count})</span>
                </td>
              ))}
              <td className="num">${total}</td>
              <td className="num">{rows.length}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionBar>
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
      <TabLinks active={active} tabs={tabs} />
      <SummaryStrip
        items={[
          { label: "Picks", value: rows.length, sub: `${rounds.length} ${rounds.length === 1 ? "round" : "rounds"}` },
          { label: "Salary", value: `$${salary}`, sub: "committed" },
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
                    <RosterStat label="Sal" value={`$${r.salary}`} />
                    <RosterStat label="Yrs" value={r.contractYears} className="w-9 max-[374px]:w-8 sm:w-10" />
                  </li>
                ))}
              </ul>
              <RookieTable rows={picks} myTeamId={myTeamId} managers={managers} />
            </SectionBar>
          );
        })}

        <SectionBar id="by-team" title="By Team" value={<BarTotal label="Salary" value={`$${salary}`} />} info={<p>Every team&apos;s picks. Tap a team to open them; &ldquo;via&rdquo; names the team a traded pick came from.</p>}>
          <ul>
            {teams.map((t) => {
              const mine = rows.filter((r) => r.team.id === t.id);
              const total = mine.reduce((a, r) => a + r.salary, 0);
              return (
                <TeamDisclosure key={t.id} team={t} myTeamId={myTeamId} managers={managers} sub={`${mine.length} ${mine.length === 1 ? "pick" : "picks"}${mine[0] ? ` · first: ${roundPickLabel(mine[0].round, mine[0].pickInRound)}` : ""}`} stat={<RosterStat label="Salary" value={`$${total}`} />}>
                  {mine.map((r) => (
                    <MiniRow
                      key={r.overall}
                      player={r.player}
                      position={r.player.position}
                      left={<span className="numeral w-9 shrink-0 text-footnote font-semibold text-ink">{roundPickLabel(r.round, r.pickInRound)}</span>}
                      right={`$${r.salary} · ${r.contractYears} yr${r.via ? ` · via ${r.via.abbrev}` : ""}`}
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
                  <TeamLogo team={r.team} size={22} />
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
                <PlayerCell player={r.player} size={30} sub={r.isAutopick ? <span className="font-label text-label uppercase text-muted">Auto</span> : null} />
              </td>
              <td className="hidden text-muted lg:table-cell">{r.player.college ?? "—"}</td>
              <td className="num font-semibold">${r.salary}</td>
              <td className="num">{r.contractYears}</td>
              <td className="hidden lg:table-cell">{r.nowWith ? r.nowWith.id === r.team.id ? <span className="text-muted">Same Team</span> : <TeamName team={r.nowWith} manager={managers[r.nowWith.id] ?? null} wrap /> : <span className="text-muted">Released</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

