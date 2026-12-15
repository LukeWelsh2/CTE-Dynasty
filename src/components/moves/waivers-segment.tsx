// Moves › Waivers (spec-moves §2.4, §2.7, §2.13; plan §6.4 S4-C). Server component.
//   search field + position control (both narrow every player list here and their counts; URL ?q= / ?pos=)
//   Your Claims      re-rank, edit bid, change drop, cancel (ClaimsSection): first while claims are pending, else after
//                    Free Agents (I-088)
//   Free Agents      players on no league roster (default: free agents + the waiver wire) by this week's projection, with
//                    the old Players page's acquire filters as pills (Available · NFL Team · Health · Rookies · Sort);
//                    the ⊕ adds, or claims with a bid when he's on waivers. The in-page search, Show More and one See All
//                    are the ways in (I-089); the Search Free Agents sheet opens only from the empty states.
//   Watching         only while a watched player is in the filtered list
//   On Waivers Now   the league's waiver wire, soonest to clear first, each row "Dropped by ABBR · clears <time>" (the
//                    one home of the waiver wire: /waivers points here, I-079)
//   Rostered Players every rostered player by this week's projection, with his owner (5 shown, Show More up to 40, See
//                    All → Stats)
import Link from "next/link";
import type { PillDef } from "@/components/research/filter-pills";
import { choicePill, teamPill } from "@/components/research/pill-defs";
import { PlayerDataRow, type PlayerRowCol } from "@/components/players/player-row";
import { WatchStar } from "@/components/players/player-actions";
import { ShowMore } from "@/components/ui/client";
import { BarTotal, EmptyRow, EmptyState, SectionBar, SeeAll } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { db } from "@/lib/db";
import type { LeagueContext } from "@/lib/league";
import { STATS_PATH, filtersToQuery, parsePlayerFilters, type PlayerFilters } from "@/lib/players/filters";
import { nameMatchTier, positionWord, rawPositionsFor, searchPositionOptions, type PlayerRowData } from "@/lib/players/logic";
import { loadRowDeps, playerRowsFor, searchPlayers } from "@/lib/players/search";
import { loadClaimsPanel, loadPlayersOnWaivers } from "@/lib/waivers/data";
import { fmtDateTime } from "@/lib/waivers/format";
import { sortSoonestToClear, waiverOrderRelevant } from "@/lib/waivers/logic";
import { fmtPoints } from "@/components/ui/fantasy";
import { ClaimsSection } from "./claims-section";
import { FaFilterPills } from "./fa-filter-pills";
import { SearchFaPill } from "./search-fa";
import { WaiversControls } from "./waivers-controls";

type RawParams = Record<string, string | string[] | undefined>;

const FA_STATUSES = ["available", "fa", "waivers"] as const;
const FA_SORTS = [
  { value: "proj", label: "Projection", sub: "This week's projected points" },
  { value: "pts", label: "Points", sub: "Fantasy points this season" },
  { value: "avg", label: "Average", sub: "Points per game this season" },
  { value: "rank", label: "Rank", sub: "Best known first" },
  { value: "age", label: "Age", sub: "Youngest first" },
  { value: "name", label: "Name", sub: "A to Z" },
];
const ROSTERED_SHOWN = 40;
const FA_SHOWN = 5;
const ROSTERED_FIRST = 5;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** /moves with some params changed (page always resets; null removes). */
export function movesHref(sp: RawParams, patch: Record<string, string | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const s = first(v);
    if (s != null && s !== "" && k !== "page") p.set(k, s);
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") p.delete(k);
    else p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `/moves?${qs}` : "/moves";
}

/** The free-agent filters from the URL: the Players filters, scoped to unrostered players, this week's projection first. */
export function movesFaFilters(sp: RawParams, ctx: LeagueContext): PlayerFilters {
  const f = parsePlayerFilters(sp, ctx.settings);
  const status = (FA_STATUSES as readonly string[]).includes(f.status) ? f.status : "available";
  const sortGiven = !!first(sp.sort);
  // page 1 always: the segment has no pager (its "Show More" grows the list), so an old bookmark's page (e.g. a
  // redirected /players?status=fa&page=3) must not start the list at row 101
  return { ...f, status, owner: null, tf: "season", wk: null, sort: sortGiven ? f.sort : "proj", dir: sortGiven ? f.dir : "desc", page: 1 };
}

function matches(p: { fullName: string; position: string; team: string | null }, q: string, raw: Set<string>) {
  return raw.has(p.position) && (!q || nameMatchTier(q, p) !== null);
}

export async function WaiversSegment({ ctx, sp }: { ctx: LeagueContext; sp: RawParams }) {
  const { settings, league } = ctx;
  const tz = settings.general.timezone;
  const f = movesFaFilters(sp, ctx);
  const raw = new Set(rawPositionsFor(f.pos, settings));
  const positions = searchPositionOptions(settings);
  if (!positions.some((o) => o.value === f.pos)) positions.push({ value: f.pos, label: f.pos === "FLEX" ? "Flex" : f.pos });

  const [deps, fa, claims, waiverWire] = await Promise.all([loadRowDeps(ctx), searchPlayers(ctx, f), loadClaimsPanel(ctx), loadPlayersOnWaivers(league.id)]);
  const watchIds = [...deps.fc.watch];
  const rosteredIds = [...deps.fc.spots.keys()];
  const basics = await db.player.findMany({ where: { id: { in: [...new Set([...watchIds, ...rosteredIds])] } }, select: { id: true, fullName: true, position: true, team: true } });
  const byId = new Map(basics.map((b) => [b.id, b]));
  const proj = (id: string) => deps.idx.points.proj.get(id)?.get(ctx.week) ?? null;

  // Watching: watched players the search and position let through
  const watchShown = watchIds
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p && matches(p, f.q, raw))
    .sort((a, b) => (proj(b.id) ?? -1) - (proj(a.id) ?? -1) || a.fullName.localeCompare(b.fullName));
  // On Waivers Now: the league's waiver wire, soonest to clear first
  const wireShown = sortSoonestToClear(
    waiverWire.filter((w) => matches(w.player, f.q, raw)),
    (w) => w.clearsAt,
    (w) => w.player.fullName,
  );
  // Rostered Players: every rostered player by this week's projection
  const rostered = rosteredIds
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p && matches(p, f.q, raw))
    .sort((a, b) => (proj(b.id) ?? -1) - (proj(a.id) ?? -1) || a.fullName.localeCompare(b.fullName));

  const [faRows, watchRows, wireRows, rosteredRows] = await Promise.all([
    playerRowsFor(ctx, fa.rows.map((r) => r.player.id), deps),
    playerRowsFor(ctx, watchShown.map((p) => p.id), deps),
    playerRowsFor(ctx, wireShown.map((w) => w.player.id), deps),
    playerRowsFor(ctx, rostered.slice(0, ROSTERED_SHOWN).map((p) => p.id), deps),
  ]);
  const stat = new Map(fa.rows.map((r) => [r.player.id, r]));
  const wireBy = new Map(wireShown.map((w) => [w.player.id, w]));
  const faCols = (row: PlayerRowData): PlayerRowCol[] | "auto" => {
    if (f.sort !== "pts" && f.sort !== "avg") return "auto";
    const s = stat.get(row.id);
    const v = f.sort === "pts" ? s?.pts : s?.avg;
    return [
      { label: f.sort === "pts" ? "Fpts" : "Avg", value: v == null ? "–" : fmtPoints(v), tone: v == null ? "muted" : undefined, title: f.sort === "pts" ? "Fantasy points this season" : "Points per game this season" },
      { label: "Proj", value: row.proj == null ? "–" : row.proj.toFixed(1), tone: row.proj == null ? "muted" : undefined, title: "This week's projection" },
    ];
  };

  const pills: PillDef[] = [
    choicePill("status", "Available", f.status, [
      { value: "available", label: "Available", sub: "Free agents and players on waivers", href: movesHref(sp, { status: null }) },
      { value: "fa", label: "Free Agents Only", sub: "Add now, or claim when locked", href: movesHref(sp, { status: "fa" }) },
      { value: "waivers", label: "On Waivers", sub: "Claim with a bid before they clear", href: movesHref(sp, { status: "waivers" }) },
    ]),
    teamPill(f.nfl, (abbr) => movesHref(sp, { nfl: abbr })),
    choicePill("health", "Health", f.health, [
      { value: "all", label: "Any Health", href: movesHref(sp, { health: null }) },
      { value: "healthy", label: "Healthy", sub: "No injury designation", href: movesHref(sp, { health: "healthy" }) },
      { value: "injured", label: "Injured", sub: "Questionable, doubtful, out or IR", href: movesHref(sp, { health: "injured" }) },
    ]),
    choicePill("rookies", "Rookies", f.rookies ? "1" : "0", [
      { value: "0", label: "All Players", href: movesHref(sp, { rookies: null }) },
      { value: "1", label: "Rookies Only", sub: `First-year players in ${ctx.season}`, href: movesHref(sp, { rookies: "1" }) },
    ]),
    choicePill(
      "sort",
      "Sort",
      FA_SORTS.some((s) => s.value === f.sort) ? f.sort : "proj",
      // the picker lists the bare names (its title already says Sort); the pill reads "Sort: Projection"
      FA_SORTS.map((s) => ({ ...s, pillLabel: `Sort: ${s.label}`, href: movesHref(sp, { sort: s.value === "proj" ? null : s.value, dir: null }) })),
    ),
  ];
  const statusWord = f.status === "waivers" ? "On Waivers" : f.status === "fa" ? "Free Agents" : "Available";
  const seeAllHref = `${STATS_PATH}${filtersToQuery({ ...f, page: 1 })}`;
  const narrowed = !!f.q || f.pos !== "ALL";
  const who = f.pos === "ALL" ? "Nobody" : `No ${positionWord(f.pos)}`;
  const where = (place: string) => (f.q ? `${who} ${place} matches “${f.q}”.` : `${who} is ${place}.`);

  const faInfo = (
    <>
      <p>
        Players on no league roster, by this week&apos;s projection unless you sort them another way. The ⊕ adds a free agent now; with a date under it, it&apos;s a claim that runs then
        {settings.waivers.type === "FAB" ? ", with your bid" : ""}.
      </p>
      <p className="mt-2">The search and position above narrow this list, Watching, On Waivers Now and Rostered Players together.</p>
    </>
  );

  const fab = settings.waivers.type === "FAB";
  const claimsFirst = !!claims && claims.claims.length > 0;
  const claimsBlock = claims ? <ClaimsSection data={claims} season={ctx.season} /> : null;
  // the footnote: what lives on /waivers ("Past results, every team's budget and the waiver order are on …")
  const elsewhere = ["Past results", fab ? "every team\u2019s budget" : null, waiverOrderRelevant(settings) ? "the waiver order" : null].filter((x): x is string => !!x);
  const elsewhereText = elsewhere.length > 1 ? `${elsewhere.slice(0, -1).join(", ")} and ${elsewhere[elsewhere.length - 1]}` : elsewhere[0];

  return (
    <div data-moves-body="waivers">
      <div className="sm:max-w-[560px]">
        <WaiversControls positions={positions} pos={f.pos} q={f.q} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-6">
          {claimsFirst && claimsBlock}

          <SectionBar id="free-agents" title="Free Agents" value={<BarTotal label={statusWord} value={fa.total.toLocaleString("en-US")} />} info={faInfo} infoTitle="Free Agents">
            <FaFilterPills pills={pills} className="mt-1" />
            {faRows.length ? (
              <>
                <ShowMore initial={FA_SHOWN} moreLabel={faRows.length > FA_SHOWN ? `Show ${faRows.length - FA_SHOWN} More` : undefined}>
                  {faRows.map((r) => (
                    <PlayerDataRow key={r.id} row={r} lead="acquire" cols={faCols(r)} bleed rowKey={`fa-${r.id}`} />
                  ))}
                </ShowMore>
                {fa.total > faRows.length && (
                  <SeeAll href={seeAllHref}>
                    See All {fa.total.toLocaleString("en-US")} in Stats <Icon name="chevronRight" size={12} />
                  </SeeAll>
                )}
              </>
            ) : (
              <EmptyRow
                icon={<Icon name="magnifier" size={20} />}
                title="No Players Found"
                sub={f.q ? `No free agent${f.pos === "ALL" ? "" : ` ${positionWord(f.pos)}`} matches “${f.q}”.` : "No free agent matches these filters."}
                action={<SearchFaPill positions={positions} />}
              />
            )}
          </SectionBar>

          {!claimsFirst && claimsBlock}

          {watchRows.length > 0 && (
            <SectionBar id="watching" title="Watching" value={<BarTotal label="Players" value={watchRows.length} />}>
              <ShowMore initial={5} moreLabel={watchRows.length > 5 ? `Show ${watchRows.length - 5} More` : undefined}>
                {watchRows.map((r) => (
                  <PlayerDataRow key={r.id} row={r} lead="acquire" bleed rowKey={`wl-${r.id}`} action={<WatchStar playerId={r.id} watched playerName={r.name} />} />
                ))}
              </ShowMore>
            </SectionBar>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <SectionBar
            id="on-waivers"
            title="On Waivers Now"
            value={wireRows.length ? <BarTotal label="Players" value={wireRows.length} /> : null}
            info={
              <p>
                Players dropped in the last {settings.waivers.waiverPeriodHours} hours. They can only be claimed until they clear; the first to clear is first here. Claims run with the next waiver run
                after you make them.
              </p>
            }
            infoTitle="On Waivers Now"
          >
            {wireRows.length ? (
              <ShowMore initial={5} moreLabel={wireRows.length > 5 ? `Show ${wireRows.length - 5} More` : undefined}>
                {wireRows.map((r) => {
                  const o = wireBy.get(r.id);
                  return (
                    <PlayerDataRow
                      key={r.id}
                      row={r}
                      lead="acquire"
                      bleed
                      rowKey={`ow-${r.id}`}
                      line3={
                        <span className="truncate text-muted">
                          {o?.droppedBy ? `Dropped by ${o.droppedBy.abbrev} · ` : ""}clears {o ? fmtDateTime(o.clearsAt, tz) : "soon"}
                        </span>
                      }
                    />
                  );
                })}
              </ShowMore>
            ) : (
              <EmptyRow
                icon={<Icon name="clock" size={20} />}
                title={narrowed ? "Nobody Matches" : "Nobody on Waivers"}
                sub={narrowed ? where("on waivers") : `Dropped players wait here for ${settings.waivers.waiverPeriodHours} hours.`}
              />
            )}
          </SectionBar>

          <SectionBar
            id="rostered"
            title="Rostered Players"
            value={rostered.length ? <BarTotal label="Players" value={rostered.length.toLocaleString("en-US")} /> : null}
            info={<p>Every player on a league roster, by this week&apos;s projection, with the team that has him. Tap a player for his card and a trade.</p>}
            infoTitle="Rostered Players"
          >
            {rosteredRows.length ? (
              <>
                <ShowMore initial={ROSTERED_FIRST} moreLabel={rosteredRows.length > ROSTERED_FIRST ? `Show ${rosteredRows.length - ROSTERED_FIRST} More` : undefined}>
                  {rosteredRows.map((r) => (
                    <PlayerDataRow key={r.id} row={r} lead="none" bleed rowKey={`pl-${r.id}`} />
                  ))}
                </ShowMore>
                {rostered.length > ROSTERED_FIRST && (
                  <SeeAll href={`${STATS_PATH}${filtersToQuery({ ...f, status: "rostered", nfl: null, health: "all", rookies: false, page: 1 })}`}>
                    See All {rostered.length.toLocaleString("en-US")} in Stats <Icon name="chevronRight" size={12} />
                  </SeeAll>
                )}
              </>
            ) : (
              <EmptyState title="No Players Found" icon={<Icon name="magnifier" size={32} />} className="py-8">
                <p>{where("on a league roster")}</p>
                <div className="mt-3">
                  <SearchFaPill positions={positions} />
                </div>
              </EmptyState>
            )}
          </SectionBar>
        </div>
      </div>
      <p className="mt-8 text-center text-footnote text-muted">
        {elsewhereText} are on{" "}
        <Link href="/waivers" className="text-accent hover:underline">
          {fab ? "Waivers & Budget" : "Waivers"}
        </Link>
        .
      </p>
    </div>
  );
}
