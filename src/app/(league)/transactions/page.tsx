// Transactions (v4) — "What moves has the league made?"
// Large title → KPI four for the trades in the current filter (Completed · Reversed · Players · Picks) → "League Trades"
// (compact TradeRows, tap → /trades/[id]) → the full Transaction Log: type chips + Filters sheet (team · season · week ·
// player) + CSV capsule, then one flat list per day under a sticky grey day bar. Every filter, the CSV export and the
// pagination keep their old URL contract. Stored descriptions say "FAB"; they are shown as "Waiver budget" here only
// (budgetWords) — the rows and the CSV are untouched.
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Badge, BarTotal, ButtonCard, ButtonLink, ButtonStack, EmptyRow, Note, PageHeader, SectionBar, SectionHeader, SummaryStrip, TeamLogo, TeamName, YouTag, statusTone } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { LiveRefresh } from "@/components/waivers/countdown";
import { TxFilters } from "@/components/waivers/tx-filters";
import { TradeRow, tradeStatusWord } from "@/components/trades/trade-row";
import { loadTradeRows, parseTxQuery, queryTransactions, txFilterOptions, type LogEntry, type LogRow, type TxQuery } from "@/lib/waivers/transactions";
import { TX_FILTERS, budgetWords, txTone, txTypeLabel } from "@/lib/waivers/tx-logic";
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

/** gold is for trophies only — draft / auction rows read purple. */
function typeTone(type: string) {
  const t = txTone(type);
  return t === "gold" ? "purple" : t;
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const q = parseTxQuery(sp, { season: league.season });
  const [teams, opts, result, trades, firstNames] = await Promise.all([
    db.team.findMany({ where: { leagueId: league.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    txFilterOptions(league.id),
    queryTransactions(league.id, q),
    loadTradeRows(league.id, tz, { season: q.season, teamId: q.teamId, week: q.week, q: q.q }),
    loadManagerFirstNames(league.id),
  ]);
  const seasons = [...new Set([league.season, ...opts.seasons])].sort((a, b) => b - a);
  const filtered = q.type !== "all" || !!q.teamId || q.week !== null || !!q.q || q.season !== league.season;
  // the filtered team, shown as "Avery - Gridiron Gang" in the subtitle and the count line
  const filterTeam = q.teamId ? (teams.find((t) => t.id === q.teamId) ?? null) : null;
  /** the plain "Avery - Gridiron Gang" of a title attribute */
  const label = (t: { id: string; name: string }) => teamLabel(t.name, firstNames[t.id]);
  const reveal = (teamId: string | null | undefined, won: boolean) => bidVisible(settings, { teamId: teamId ?? "", won }, { teamId: myTeam?.id ?? null, isCommish: ctx.isCommish });
  const budget = settings.waivers.type === "FAB";
  const myTeamId = myTeam?.id ?? null;
  const scope = q.season === null ? "All Seasons" : q.season === league.season ? "This Season" : String(q.season);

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
      Completed and reversed trades for the team, season, week and player filters below (the type chips only narrow the log). Players and picks count what moved in
      completed trades. A trade &ldquo;In Review&rdquo; has been accepted and is waiting for the review period or the commissioner.
    </p>
  );

  return (
    <div>
      <LiveRefresh leagueId={league.id} types={["transaction", "waivers.processed", "season.rollover"]} />
      <PageHeader
        title="Transactions"
        subtitle={
          <>
            {q.season === null ? "All seasons" : `${q.season} season`}
            {filterTeam && (
              <>
                {" · "}
                <TeamName team={filterTeam} wrap />
              </>
            )}
          </>
        }
      />

      <SummaryStrip
        items={[
          { label: "Completed", value: trades.kpis.completed, title: "Completed trades" },
          { label: "Reversed", value: trades.kpis.reversed, title: "Trades the commissioner reversed" },
          { label: "Players", value: trades.kpis.players, title: "Players moved in completed trades" },
          { label: "Picks", value: trades.kpis.picks, title: "Draft picks moved in completed trades" },
        ]}
      />

      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        {/* rail (first on phones): League Trades + waiver links */}
        <div className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1">
          <SectionBar id="trades" title="League Trades" value={<BarTotal label={scope} value={trades.total} />} info={tradesInfo} infoTitle="League Trades">
            {trades.rows.length ? (
              <ShowMore as="ul" initial={5} moreLabel={trades.rows.length > 5 ? `Show All ${trades.rows.length} Trades` : undefined}>
                {trades.rows.map((t) => (
                  <TradeRow key={t.id} trade={t} myTeamId={myTeamId} />
                ))}
              </ShowMore>
            ) : (
              <EmptyRow icon={<ArrowLeftRight aria-hidden />} title="No Trades Yet" sub={filtered ? "No trades match these filters." : `No trades in ${league.season} yet.`} />
            )}
          </SectionBar>
          <ButtonStack label="Waiver links">
            <ButtonCard href="/waivers" icon={<ClipboardList aria-hidden />} title="Waiver Claims" subtitle="Pending claims, results and the waiver order" />
            {budget && <ButtonCard href="/waivers#budget" icon={<Wallet aria-hidden />} title="Waiver Budget" subtitle="Every team's remaining budget" />}
          </ButtonStack>
        </div>

        {/* the full log */}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <SectionHeader
            id="log"
            title="Transaction Log"
            action={
              filtered ? (
                <Link href="/transactions" className="-my-2 inline-flex min-h-11 items-center px-1 text-callout font-semibold text-brand-600 dark:text-brand-400">
                  Reset
                </Link>
              ) : undefined
            }
          />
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

          <Note className="numeral">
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
          </Note>

          {result.entries.length ? (
            <div className="space-y-4">
              {groups.map((g) => (
                <SectionBar key={g.day} title={g.day} as="h3" value={<span className="numeral">{g.entries.length}</span>}>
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
      <span className="relative mt-0.5 h-9 w-9 shrink-0" aria-hidden>
        {a && <TeamLogo team={a.team} size={26} className="absolute left-0 top-0" />}
        {b && <TeamLogo team={b.team} size={26} className="absolute bottom-0 right-0 ring-2 ring-surface" />}
      </span>
    );
  }
  if (!entry.team) return <span className="mt-0.5 h-9 w-9 shrink-0 rounded-full bg-sunken" aria-hidden />;
  return <TeamLogo team={entry.team} size={36} className="mt-0.5" />;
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

/** "$17 BID", "$4 SAL", "$2 DEAD": a quiet grey pill, tabular, never wraps. */
function Money({ amount, kind }: { amount: number; kind: "bid" | "sal" | "dead" }) {
  const title = kind === "bid" ? "Winning waiver budget bid" : kind === "dead" ? "Dead money this season" : "Salary";
  return (
    <span title={title} className={cn("numeral inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-sunken px-2 text-footnote font-semibold", kind === "dead" ? "text-loss" : "text-ink")}>
      ${amount}
      <span className="font-label text-label uppercase text-muted">{kind}</span>
    </span>
  );
}

function RowLine({ row, budget, reveal }: { row: LogRow; budget: boolean; reveal: Reveal }) {
  const dead = row.type === "DROP" && Array.isArray(row.details.deadMoney) ? deadNow(row.details.deadMoney) : 0;
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-callout">
        <Badge tone={typeTone(row.type)}>{txTypeLabel(row.type)}</Badge>
        {row.player && (
          <span className="flex min-w-0 max-w-full items-center gap-1.5">
            <PosPill pos={row.player.position} />
            <PlayerName p={row.player} />
            <span className="shrink-0 text-footnote text-muted">{row.player.position === "DEF" ? "" : (row.player.team ?? "FA")}</span>
            <InjuryLetter status={row.player.injuryStatus} className="text-footnote" />
          </span>
        )}
        {budget && row.faabAmount !== null && row.type === "WAIVER" && reveal(row.team?.id, true) && <Money amount={row.faabAmount} kind="bid" />}
        {row.salary !== null && row.type !== "DROP" && row.type !== "TRADE" && <Money amount={row.salary} kind="sal" />}
        {dead > 0 && <Money amount={dead} kind="dead" />}
      </div>
      {row.description && <p className="mt-1 line-clamp-2 text-footnote text-muted">{budgetWords(row.description)}</p>}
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
        <div className="flex min-w-0 items-center gap-1.5 text-callout">
          <Badge tone="red">Drop</Badge>
          <PosPill pos={entry.declaredDrop.position} />
          <PlayerName p={entry.declaredDrop} />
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
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">
          <ArrowLeftRight size={11} aria-hidden /> Trade
        </Badge>
        {t.status !== "COMPLETED" && (
          <Badge variant="status" tone={statusTone(t.status)}>
            {tradeStatusWord(t.status)}
          </Badge>
        )}
        <Link
          href={`/trades/${t.id}`}
          className="relative -my-1 inline-flex min-h-8 items-center text-footnote font-semibold text-brand-600 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] hover:underline dark:text-brand-400"
        >
          View Trade
        </Link>
      </div>
      <ul className="mt-1.5 space-y-1">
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
