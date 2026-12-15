// Research › Stats: every NFL player scored with league rules. Pills Time Frame · Position · Players (+ a Week pill for
// a chosen week) and a Filters pill whose sheet holds name, NFL team, fantasy team, health and rookies; the meta line
// "N players · stats through Week N". Every filter, sort and page lives in the query string under its old name
// (src/lib/players/filters.ts). The Players bar carries the sort (a picker sheet); phones: the S4-A player rows whose
// stat block opens every other column; md+: the sortable table on the page with a following header and a sticky player
// column. Acquiring (budget, cap room, claims) is on Moves, so this sub-tab has no acquire strip.
import type { Metadata } from "next";
import { Pagination } from "@/components/players/pagination";
import { PlayersTable } from "@/components/players/players-table";
import { MetaLine, ResearchBody, ShowAllPill } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { LoadFailed } from "@/components/research/load-failed";
import { choicePill, positionPill, whoPill } from "@/components/research/pill-defs";
import { StatsFiltersPill } from "@/components/research/stats-filters";
import { Alert, EmptyState } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { NFL_TEAMS } from "@/lib/nfl/teams";
import { teamAddBlock } from "@/lib/players/context";
import { STATS_PATH, parsePlayerFilters, playersHref, type PlayerFilters } from "@/lib/players/filters";
import { timeframeLabel, type Timeframe } from "@/lib/players/logic";
import { PER_PAGE, playerRowsFor, searchPlayers } from "@/lib/players/search";

export const metadata: Metadata = { title: "Stats · Research" };

type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;

/** Players: every availability the Stats list knows (status=…), a chosen fantasy team showing as its own value. */
function statsWhoOptions(ctx: Ctx, f: PlayerFilters, teams: { id: string; name: string; abbrev: string }[]) {
  // a league team's sub-line carries `team`: the picker shows it with its manager's first name ("Avery - Gridiron Gang")
  const out: { value: string; label: string; sub: string; team?: { id: string; name: string } }[] = [{ value: "all", label: "All Players", sub: "Rostered or not" }];
  if (ctx.myTeam) out.push({ value: "mine", label: "My Roster", sub: ctx.myTeam.name, team: { id: ctx.myTeam.id, name: ctx.myTeam.name } });
  out.push(
    { value: "available", label: "Available", sub: "Free agents and players on waivers" },
    { value: "fa", label: "Free Agents", sub: "Not on a league roster or on waivers" },
    { value: "waivers", label: "On Waivers", sub: "Dropped, waiting to clear" },
    { value: "rostered", label: "Rostered", sub: "On any league roster" },
    { value: "watch", label: "Watch List", sub: "Players you follow" },
  );
  if (f.status === "team" && f.owner) {
    const t = teams.find((x) => x.id === f.owner);
    out.push({ value: "team", label: t?.abbrev ?? "Team", sub: t?.name ?? "A fantasy team (set in Filters)", ...(t ? { team: { id: t.id, name: t.name } } : {}) });
  }
  return out;
}

/** Time Frame: the six stat windows (Pick a Week opens the last week played; its Week pill picks another). */
function timeframePill(ctx: Ctx, f: PlayerFilters, rosFrom: number, rosTo: number, statsThrough: number) {
  const opt = (tf: Timeframe, label: string, sub: string) => ({
    value: tf,
    label,
    sub,
    href: playersHref(f, { tf, wk: tf === "week" ? (f.wk ?? Math.max(1, statsThrough || ctx.week - 1)) : null }),
  });
  return choicePill("tf", "Time Frame", f.tf, [
    opt("season", "Season", statsThrough > 0 ? `Totals, Weeks 1–${statsThrough}` : "Season totals"),
    opt("avg", "Season Average", "Points per game played"),
    opt("last", "Last Week", `Week ${Math.max(1, ctx.week - 1)}`),
    opt("week", "One Week", "Pick the week with the Week pill"),
    opt("proj", `Week ${ctx.week}`, "This week’s projection"),
    opt("ros", "Rest of Season", rosFrom <= rosTo ? `Projected, Weeks ${rosFrom}–${rosTo}` : "Projected through the fantasy final"),
  ]);
}

export default async function ResearchStatsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const f = parsePlayerFilters(await searchParams, ctx.settings);
  let loaded: Awaited<ReturnType<typeof load>> | null = null;
  try {
    loaded = await load(ctx, f);
  } catch (e) {
    console.error("[research/stats]", e);
  }
  if (!loaded)
    return (
      <div className="mt-6">
        <LoadFailed what="Player stats" />
      </div>
    );
  const { result, addBlock } = loaded;
  // my team knocked out of the playoffs (waivers.eliminatedTeamsCanAdd / playoffs.eliminatedTeamsCanTransact): every
  // free agent shows as locked, so say why
  const fptsLabel = timeframeLabel(f.tf, { week: ctx.week, season: ctx.season, specificWeek: result.window.specificWeek });
  const preset = ctx.settings.scoring.preset === "HALF_PPR" ? "Half-PPR" : ctx.settings.scoring.preset === "CUSTOM" ? "Custom" : ctx.settings.scoring.preset;
  const tz = ctx.settings.general.timezone;

  const teams = result.teams;
  const pills = [
    timeframePill(ctx, f, result.window.rosFrom, result.window.rosTo, result.statsThrough),
    ...(f.tf === "week"
      ? [
          choicePill(
            "wk",
            "Week",
            String(result.window.specificWeek),
            Array.from({ length: result.maxWeek }, (_, i) => i + 1).map((w) => ({ value: String(w), label: `Week ${w}`, href: playersHref(f, { wk: w }) })),
          ),
        ]
      : []),
    // a new position drops a sort by a stat column the new position may not have
    positionPill(ctx.settings, f.pos, (p) => playersHref(f, { pos: p, sort: p !== f.pos && f.sort.startsWith("stat:") ? "pts" : f.sort })),
    whoPill(statsWhoOptions(ctx, f, teams), f.status, (v) => (v === "team" ? playersHref(f, {}) : playersHref(f, { status: v as PlayerFilters["status"], owner: null }))),
  ];

  return (
    <>
      <FilterPills pills={pills} subTab="Stats" fit={pills.length}>
        <StatsFiltersPill filters={f} teams={teams} nflTeams={NFL_TEAMS.map((t) => ({ abbr: t.abbr, name: `${t.city} ${t.name}` }))} />
      </FilterPills>

      <MetaLine
        infoTitle="Stats"
        info={
          <>
            <p>
              <b className="text-ink">FPTS</b> is fantasy points in league scoring ({preset}) for the time frame: {fptsLabel}
              {f.tf === "ros" ? ` (Weeks ${result.window.rosFrom}–${result.window.rosTo})` : ""}. Sort from the Sort button on the Players bar or, on a wider
              screen, by any column; every filter stays in the address, so a view can be shared.
            </p>
            <p className="mt-2">
              <b className="text-ink">Filters</b> narrows the list by name, NFL team, fantasy team, health and rookies. Your Waiver Budget, cap room and claims are on Moves.
            </p>
            <p className="mt-2">
              On a phone, tap a player&apos;s numbers for every other column. The ⊕ adds a free agent now; with a date under it, it&apos;s a claim that runs that day. In the
              table the Add or Claim button sits in the Owner column, your own players carry Drop and other teams&apos; players a trade shortcut.
            </p>
          </>
        }
      >
        {result.total.toLocaleString("en-US")} {result.total === 1 ? "player" : "players"} · {result.statsThrough > 0 ? `stats through Week ${result.statsThrough}` : "no games played yet"}
      </MetaLine>

      {addBlock && (
        <Alert tone="warn" className="mt-3">
          {addBlock}
        </Alert>
      )}

      <ResearchBody wide sub="stats">
        {result.rows.length ? (
          <>
            <PlayersTable rows={result.rows} columns={result.columns} f={f} fptsLabel={fptsLabel} tz={tz} hasTeam={!!ctx.myTeam} rowData={loaded.rowData} />
            <Pagination page={result.page} pages={result.pages} total={result.total} perPage={PER_PAGE} href={(p) => playersHref(f, { page: p })} />
          </>
        ) : (
          <EmptyState title={f.status === "watch" ? "Your Watch List Is Empty" : "No Players Match"} icon={<Icon name="magnifier" size={32} />}>
            {f.status === "watch" ? (
              <p>Tap the star next to any player to follow him here.</p>
            ) : (
              <>
                <p>Try a different position, availability or name.</p>
                <div className="mt-3">
                  <ShowAllPill href={STATS_PATH} />
                </div>
              </>
            )}
          </EmptyState>
        )}
      </ResearchBody>
    </>
  );
}

async function load(ctx: Ctx, f: ReturnType<typeof parsePlayerFilters>) {
  const [result, addBlock] = await Promise.all([searchPlayers(ctx, f), teamAddBlock(ctx)]);
  // the phone rows (S4-A PlayerRow data: owner word, add lead, game line) for this page's players
  const rowData = Object.fromEntries((await playerRowsFor(ctx, result.rows.map((r) => r.player.id))).map((r) => [r.id, r]));
  return { result, addBlock, rowData };
}
