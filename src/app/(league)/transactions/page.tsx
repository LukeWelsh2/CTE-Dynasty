// Transactions (Press Box) — "What moves has the league made?"
// Kicker (the season, and the filtered team) → large title → the log, first at every width (no head repeating the
// title, S13; #log lands on the filters): type chips + Filters sheet (team · season · week · player) + CSV capsule,
// the count note (with Reset while a filter is on), then one flat list per day under a ruled day bar. Each
// row states the move once (I-080, I-181): the type as a label eyebrow, then the player, the bid / salary / years /
// dead-money chips and a roster move ("Active → IR"); the stored sentence only for what that line can't say
// (txRowNote: a commissioner note, an extra clause, a row with no player), shown through budgetWords. The trade
// counts live on /trades/history (I-081): below lg "League Trades" is one pointer row after the log, from lg the
// compact rows sit in a rail beside it, and one "Waivers & Budget" card points to /waivers (I-030). Every filter, the
// CSV export and the pagination keep their URL contract; the stored rows and the CSV are untouched.
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Badge, BarTotal, ButtonCard, ButtonLink, ButtonStack, EmptyRow, Note, PageHeader, SectionBar, SeeAll, TeamLogo, TeamName, YouTag, statusTone } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { LiveRefresh } from "@/components/waivers/countdown";
import { TxFilters } from "@/components/waivers/tx-filters";
import { TradeRow, tradeStatusWord } from "@/components/trades/trade-row";
import { countHistoryTrades, loadTradeRows, parseTxQuery, queryTransactions, txFilterOptions, type LogEntry, type LogRow, type TxQuery } from "@/lib/waivers/transactions";
import { TX_FILTERS, budgetWords, txRowNote, txStatusMove, txTypeLabel, txYears } from "@/lib/waivers/tx-logic";
import { fmtTime } from "@/lib/waivers/format";
import { bidVisible } from "@/lib/waivers/logic";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Transactions" };

type SP = { type?: string; team?: string; season?: string; week?: string; q?: string; page?: string };

function qs(q: TxQuery, page: number, base = "/transactions", defaultSeason?: number) {
  const p = new URLSearchParams();
  if (q.type !== "all") p.set("type", q.type);
  if (q.teamId) p.set("team", q.teamId);
  if (q.season === null) p.set("season", "all");
  else if (q.season !== defaultSeason) p.set("season", String(q.season));
  if (q.week !== null) p.set("week", String(q.week));
  if (q.q) p.set("q", q.q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

function weekLabel(w: number) {
  return w === 0 ? "Preseason" : `Week ${w}`;
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const q = parseTxQuery(sp, { season: league.season });
  const [teams, opts, result, trades, history, firstNames] = await Promise.all([
    db.team.findMany({ where: { leagueId: league.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    txFilterOptions(league.id),
    queryTransactions(league.id, q),
    loadTradeRows(league.id, tz, { season: q.season, teamId: q.teamId, week: q.week, q: q.q }),
    countHistoryTrades(league.id, { season: q.season, teamId: q.teamId }),
    loadManagerFirstNames(league.id),
  ]);
  const seasons = [...new Set([league.season, ...opts.seasons])].sort((a, b) => b - a);
  const filtered = q.type !== "all" || !!q.teamId || q.week !== null || !!q.q || q.season !== league.season;
  // the filtered team, shown as "Avery - Gridiron Gang" in the kicker and the count line
  const filterTeam = q.teamId ? (teams.find((t) => t.id === q.teamId) ?? null) : null;
  /** the plain "Avery - Gridiron Gang" of a title attribute */
  const label = (t: { id: string; name: string }) => teamLabel(t.name, firstNames[t.id]);
  const reveal = (teamId: string | null | undefined, won: boolean) => bidVisible(settings, { teamId: teamId ?? "", won }, { teamId: myTeam?.id ?? null, isCommish: ctx.isCommish });
  const budget = settings.waivers.type === "FAB";
  const myTeamId = myTeam?.id ?? null;
  const scope = q.season === null ? "All Seasons" : q.season === league.season ? "This Season" : String(q.season);
  const scopeWords = q.season === null ? "in all seasons" : q.season === league.season ? "this season" : `in ${q.season}`;

  // League Trades on /trades/history for the same season and team (its own filters; week and player stay here)
  const hp = new URLSearchParams();
  if (q.teamId) hp.set("team", q.teamId);
  if (q.season !== null) hp.set("season", String(q.season));
  const historyHref = hp.toString() ? `/trades/history?${hp.toString()}` : "/trades/history";
  const historyTotal = history.trades + history.imported;

  // day groups (league time zone)
  const dayKey = (d: Date) => d.toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const groups: { day: string; entries: LogEntry[] }[] = [];
  for (const e of result.entries) {
    const k = dayKey(e.at);
    const last = groups[groups.length - 1];
    if (last && last.day === k) last.entries.push(e);
    else groups.push({ day: k, entries: [e] });
  }

  const tradesInfo = (
    <p>
      Completed and reversed trades for the team, season, week and player filters (the type chips only narrow the log). A trade &ldquo;In Review&rdquo; has been
      accepted and is waiting for the review period or the commissioner. Every trade, with the players and picks each one moved, is on Trade History.
    </p>
  );

  return (
    <div>
      <LiveRefresh leagueId={league.id} types={["transaction", "waivers.processed", "season.rollover"]} />
      <PageHeader
        kicker={
          <span className="flex min-w-0 items-baseline">
            <span className="shrink-0 whitespace-pre">
              {q.season === null ? "All Seasons" : `${q.season} Season`}
              {filterTeam ? " · " : ""}
            </span>
            {filterTeam && <TeamName team={filterTeam} className="min-w-0" />}
          </span>
        }
        title="Transactions"
      />

      <div className="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        {/* the full log: first at every width (I-081) */}
        {/* id="log": the #log anchor lands on the filters (the page title already names the log, S13) */}
        <div id="log" className="min-w-0 scroll-mt-3 lg:col-start-1 lg:row-start-1">
          <TxFilters
            key={`${q.type}|${q.teamId ?? ""}|${q.season ?? "all"}|${q.week ?? ""}|${q.q}`}
            options={{
              types: TX_FILTERS.map((f) => ({ value: f.key, label: f.label })),
              teams: [{ value: "", label: "All Teams" }, ...teams.map((t) => ({ value: t.id, label: t.name }))],
              seasons: [...seasons.map((s) => ({ value: String(s), label: String(s) })), { value: "all", label: "All Seasons" }],
              weeks: [{ value: "", label: "All Weeks" }, ...Array.from(new Set([0, ...opts.weeks, ctx.week])).sort((a, b) => a - b).map((w) => ({ value: String(w), label: weekLabel(w) }))],
            }}
            values={{ type: q.type, team: q.teamId ?? "", season: q.season === null ? "all" : String(q.season), week: q.week === null ? "" : String(q.week), q: q.q }}
            defaultSeason={String(league.season)}
            csvHref={qs(q, 1, "/transactions/export", league.season)}
          />

          <Note className="numeral flex flex-wrap items-baseline gap-x-1">
            <span className="min-w-0">
            {result.total} {result.total === 1 ? "entry" : "entries"}
            {filterTeam && (
              <>
                {" · "}
                <TeamName team={filterTeam} wrap />
              </>
            )}
            {q.season !== null ? ` · ${q.season}` : " · all seasons"}
            {q.week !== null ? ` · ${weekLabel(q.week).toLowerCase()}` : ""}
            {result.truncated ? " · most recent" : ""}
            </span>
            {filtered && (
              <Link href="/transactions" className="-my-3 ml-auto inline-flex min-h-11 items-center px-1 text-callout font-semibold text-accent">
                Reset
              </Link>
            )}
          </Note>

          {result.entries.length ? (
            <div className="space-y-4">
              {groups.map((g) => (
                <SectionBar key={g.day} title={g.day} as="h3" value={<span className="t-figure text-figure-md text-ink">{g.entries.length}</span>}>
                  <ul>
                    {g.entries.map((e) => (
                      <LogItem key={e.key} entry={e} tz={tz} myTeamId={myTeamId} budget={budget} reveal={reveal} label={label} />
                    ))}
                  </ul>
                </SectionBar>
              ))}
            </div>
          ) : (
            <SectionBar title="No Moves" as="h3">
              <EmptyRow icon={<ClipboardList aria-hidden />} title="No Transactions for This Period" sub={filtered ? "Nothing matches these filters." : `No moves in ${league.season} yet.`} />
            </SectionBar>
          )}

          {result.pages > 1 && (
            <nav className="mt-4 flex items-center justify-center gap-2" aria-label="Pages">
              {result.page > 1 && (
                <ButtonLink href={qs(q, result.page - 1, "/transactions", league.season)} variant="secondary">
                  Newer
                </ButtonLink>
              )}
              <span className="numeral text-footnote text-muted">
                Page {result.page} of {result.pages}
              </span>
              {result.page < result.pages && (
                <ButtonLink href={qs(q, result.page + 1, "/transactions", league.season)} variant="secondary">
                  Older
                </ButtonLink>
              )}
            </nav>
          )}
        </div>

        {/* below lg: two pointer rows after the log; from lg: League Trades as compact rows beside it */}
        <aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1" aria-label="League trades and waivers">
          <SectionBar id="trades" className="hidden lg:block" title="League Trades" value={<BarTotal label={scope} value={trades.total} />} info={tradesInfo} infoTitle="League Trades">
            {trades.rows.length ? (
              <ShowMore as="ul" initial={5} moreLabel={trades.rows.length > 5 ? `Show All ${trades.rows.length} Trades` : undefined}>
                {trades.rows.map((t) => (
                  <TradeRow key={t.id} trade={t} myTeamId={myTeamId} />
                ))}
              </ShowMore>
            ) : (
              <EmptyRow icon={<ArrowLeftRight aria-hidden />} title="No Trades Yet" sub={filtered ? "No trades match these filters." : `No trades in ${league.season} yet.`} />
            )}
            <SeeAll href={historyHref}>Every League Trade</SeeAll>
          </SectionBar>
          <ButtonStack label="Related pages">
            <ButtonCard
              href={historyHref}
              className="lg:hidden"
              icon={<ArrowLeftRight aria-hidden />}
              title="League Trades"
              subtitle={
                <>
                  {historyTotal ? historyTotal : "None"} {scopeWords}
                  {filterTeam && (
                    <>
                      {" · "}
                      <TeamName team={filterTeam} />
                    </>
                  )}
                </>
              }
            />
            <ButtonCard
              href="/waivers"
              icon={<ClipboardList aria-hidden />}
              title={budget ? "Waivers & Budget" : "Waivers"}
              subtitle={budget ? "Results, every team's budget and the order" : "Results and the waiver order"}
            />
          </ButtonStack>
        </aside>
      </div>
    </div>
  );
}

type Reveal = (teamId: string | null | undefined, won: boolean) => boolean;
/** a team's plain "Avery - Gridiron Gang" (title attributes) */
type Label = (t: { id: string; name: string }) => string;

function LogItem({ entry: e, tz, myTeamId, budget, reveal, label }: { entry: LogEntry; tz: string; myTeamId: string | null; budget: boolean; reveal: Reveal; label: Label }) {
  const trade = e.kind === "trade" && e.trade ? e.trade : null;
  const mine = !!myTeamId && (e.team?.id === myTeamId || !!trade?.sides.some((s) => s.team.id === myTeamId));
  return (
    <li className="flex gap-3 border-b border-line py-3 last:border-b-0" data-mine={mine || undefined}>
      <EntryLogo entry={e} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <EntryTeam entry={e} myTeamId={myTeamId} label={label} />
          <span className="numeral shrink-0 whitespace-nowrap text-footnote text-muted" title={`${e.season} · ${weekLabel(e.week)}`}>
            {fmtTime(e.at, tz)}
            {" · "}
            {e.week === 0 ? "Pre" : `Wk ${e.week}`}
          </span>
        </div>
        <div className="mt-1">{trade ? <TradeEntry trade={trade} myTeamId={myTeamId} /> : <SingleEntry entry={e} budget={budget} reveal={reveal} />}</div>
      </div>
    </li>
  );
}

function EntryLogo({ entry }: { entry: LogEntry }) {
  if (entry.kind === "trade" && entry.trade) {
    const [a, b] = entry.trade.sides;
    return (
      <span className="relative mt-0.5 h-10 w-10 shrink-0" aria-hidden>
        {a && <TeamLogo team={a.team} size={24} className="absolute left-0 top-0" />}
        {b && <TeamLogo team={b.team} size={24} className="absolute bottom-0 right-0 ring-2 ring-surface" />}
      </span>
    );
  }
  if (!entry.team) return <span className="mt-0.5 h-10 w-10 shrink-0 rounded-full bg-sunken" aria-hidden />;
  return <TeamLogo team={entry.team} size={40} className="mt-0.5" />;
}

function EntryTeam({ entry, myTeamId, label }: { entry: LogEntry; myTeamId: string | null; label: Label }) {
  const cls = "min-w-0 truncate text-headline text-ink";
  if (entry.kind === "trade" && entry.trade) {
    const mine = !!myTeamId && entry.trade.sides.some((s) => s.team.id === myTeamId);
    return (
      <span className="flex min-w-0 items-baseline">
        <span className={cls} title={entry.trade.sides.map((s) => label(s.team)).join(" ⇄ ")}>
          {entry.trade.sides.map((s) => s.team.abbrev).join(" ⇄ ")}
        </span>
        {mine && <YouTag />}
      </span>
    );
  }
  if (!entry.team) return <span className="text-headline text-muted">League</span>;
  return (
    <span className="flex min-w-0 items-baseline">
      <Link href={`/teams/${entry.team.id}`} title={label(entry.team)} className={cn(cls, "hover:underline")}>
        <TeamName team={entry.team} />
      </Link>
      {entry.team.id === myTeamId && <YouTag />}
    </span>
  );
}

function PlayerName({ p }: { p: NonNullable<LogRow["player"]> }) {
  return (
    <Link href={`/players/${p.id}`} title={p.fullName} className="min-w-0 truncate font-semibold text-ink hover:underline">
      {p.fullName}
    </Link>
  );
}

/** "$17 BID", "$4 SAL", "2 YRS", "$2 DEAD": a quiet grey chip, a tabular figure and a label word, never wraps. */
function Chip({ value, kind }: { value: number; kind: "bid" | "sal" | "yrs" | "dead" }) {
  const title = kind === "bid" ? "Winning waiver budget bid" : kind === "dead" ? "Dead money this season" : kind === "yrs" ? "Contract years" : "Salary";
  const word = kind === "bid" ? "Bid" : kind === "dead" ? "Dead" : kind === "yrs" ? (value === 1 ? "Yr" : "Yrs") : "Sal";
  return (
    <span title={title} className="inline-flex shrink-0 items-baseline whitespace-nowrap rounded-full bg-sunken px-2 py-px">
      <span className={cn("t-figure text-figure-sm", kind === "dead" ? "text-loss" : "text-ink")}>{kind === "yrs" ? value : `$${value}`}</span>
      <span className="ml-1 t-label text-muted">{word}</span>
    </span>
  );
}

/**
 * One transaction row, stated once (I-080): the type as the eyebrow, then the player (position, NFL team, injury), the
 * money and years chips and the roster move; the stored sentence only for what that line can't say.
 */
function RowLine({ row, budget, reveal }: { row: LogRow; budget: boolean; reveal: Reveal }) {
  const dead = row.type === "DROP" && Array.isArray(row.details.deadMoney) ? deadNow(row.details.deadMoney) : 0;
  const note = txRowNote({ type: row.type, description: row.description ?? "", hasPlayer: !!row.player });
  // the years chip only when the printed note doesn't already say them
  const years = row.player ? txYears(row.description ?? "") : null;
  const showYears = years !== null && (note === null || txYears(note) === null);
  const move = txStatusMove(row.details);
  const bid = budget && row.faabAmount !== null && row.type === "WAIVER" && reveal(row.team?.id, true) ? row.faabAmount : null;
  const salary = row.salary !== null && row.type !== "DROP" && row.type !== "TRADE" ? row.salary : null;
  const line = !!row.player || bid !== null || salary !== null || showYears || dead > 0 || !!move;
  return (
    <div className="min-w-0">
      <div className="eyebrow">{txTypeLabel(row.type)}</div>
      {line && (
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-callout">
          {row.player && (
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <PosPill pos={row.player.position} />
              <PlayerName p={row.player} />
              <span className="shrink-0 text-footnote text-muted">{row.player.position === "DEF" ? "" : (row.player.team ?? "FA")}</span>
              <InjuryLetter status={row.player.injuryStatus} className="text-footnote" />
            </span>
          )}
          {bid !== null && <Chip value={bid} kind="bid" />}
          {salary !== null && <Chip value={salary} kind="sal" />}
          {showYears && years !== null && <Chip value={years} kind="yrs" />}
          {dead > 0 && <Chip value={dead} kind="dead" />}
          {move && <span className="shrink-0 whitespace-nowrap text-footnote text-muted">{move}</span>}
        </div>
      )}
      {note && <p className="mt-0.5 text-footnote text-muted">{budgetWords(note)}</p>}
    </div>
  );
}

function deadNow(entries: unknown[]): number {
  const list = entries as { season: number; amount: number }[];
  if (!list.length) return 0;
  const first = Math.min(...list.map((d) => d.season));
  return list.filter((d) => d.season === first).reduce((a, d) => a + d.amount, 0);
}

function SingleEntry({ entry, budget, reveal }: { entry: LogEntry; budget: boolean; reveal: Reveal }) {
  return (
    <div className="space-y-2">
      {entry.rows.map((r) => (
        <RowLine key={r.id} row={r} budget={budget} reveal={reveal} />
      ))}
      {entry.declaredDrop && (
        <div className="min-w-0">
          <div className="eyebrow">{txTypeLabel("DROP")}</div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-callout">
            <PosPill pos={entry.declaredDrop.position} />
            <PlayerName p={entry.declaredDrop} />
          </div>
        </div>
      )}
      {entry.waiver && (entry.waiver.competing.length > 0 || entry.waiver.priority) && (
        <p className="text-footnote text-muted">
          {entry.waiver.priority ? <>Waiver priority #{entry.waiver.priority}. </> : null}
          {entry.waiver.tiebreak ? "Won on the tiebreaker. " : null}
          {entry.waiver.competing.length > 0 && (
            <>
              Other {budget ? "bids" : "claims"}:{" "}
              {entry.waiver.competing.map((c, i) => (
                <span key={i}>
                  {i > 0 && ", "}
                  {c.team ? <TeamName team={c.team} wrap className="font-medium text-ink" /> : <span className="font-medium text-ink">Unknown team</span>}
                  {budget && reveal(c.team?.id, false) && <span className="numeral"> ${c.bid}</span>}
                </span>
              ))}
            </>
          )}
        </p>
      )}
    </div>
  );
}

function TradeEntry({ trade: t, myTeamId }: { trade: NonNullable<LogEntry["trade"]>; myTeamId: string | null }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="eyebrow">{txTypeLabel("TRADE")}</span>
        {t.status !== "COMPLETED" && (
          <Badge variant="status" tone={statusTone(t.status)}>
            {tradeStatusWord(t.status)}
          </Badge>
        )}
        <Link
          href={`/trades/${t.id}`}
          className="relative -my-1 inline-flex min-h-8 items-center text-footnote font-semibold text-accent after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] hover:underline"
        >
          View Trade
        </Link>
      </div>
      <ul className="mt-1 space-y-1">
        {t.sides.map((s) => (
          <li key={s.team.id} className="min-w-0 text-footnote leading-6 text-muted">
            <span className="font-semibold text-ink">{s.team.abbrev}</span>
            {s.team.id === myTeamId && <YouTag />} gets{" "}
            {s.receives.length ? (
              s.receives.map((a, i) => (
                <span key={a.key}>
                  {i > 0 && " + "}
                  {a.kind === "PLAYER" && a.player ? (
                    <span className="inline-flex max-w-full items-center gap-1 align-[-2px]">
                      <PosPill pos={a.player.position} />
                      <PlayerName p={a.player} />
                      {a.salary !== null && <span className="numeral whitespace-nowrap">${a.salary}</span>}
                    </span>
                  ) : (
                    <span className="whitespace-nowrap font-medium text-ink">{a.label}</span>
                  )}
                </span>
              ))
            ) : (
              <span>nothing</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
