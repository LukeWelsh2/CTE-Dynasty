// The Standings page's tables and list rows (server components; Press Box):
//   phoneStandingsRows  the phone list's rows (StandingsList in ./standings-list): every column of the md+ table, the
//                       seed and the clinch tag (the one standings list, I-049)
//   FullStandingsTable  md+ "Full Standings" (.tbl: Team (+ clinch letter) · Seed · W–L · PF · PA · Strk · Last 5 ·
//                       Div · All-Play · Pwr · GB · Diff · Median · Playoff % + Pct, Div Rec, Hi Wk, Avg), the bye
//                       and playoff lines between the rows. Below xl the four low-value columns sit behind the
//                       column switcher (StandingsColumns), so the table fits a 992px window without scrolling.
//   DivisionTables / AllPlayTable   the Divisions and All-Play views of Full Standings (md+)
// Settings decide the playoff team count, byes, divisions and conferences (through the StandingsView). The playoff
// odds live on /playoffs?view=odds; this page shows only the optional Playoff % column (I-070).
import { Fragment } from "react";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { StandingRow } from "@/lib/standings";
import type { StandingsView } from "@/lib/playoffs/view";
import { MARKER_INFO, type Marker } from "@/lib/sim/clinch";
import { pctText } from "@/lib/playoffs/odds-format";
import { BarTotal, SectionBar } from "@/components/ui/fantasy";
import { TeamLogo, TeamName } from "@/components/ui/core";
import { cn, fmtPts, record } from "@/lib/utils";
import { divisionsByConference } from "@/lib/conferences";
import { ClinchBadge, fmtProb, LastFive, Streak } from "./bits";
import { CutLine, cutLineIndex } from "./cut-line";
import type { PhoneAllPlayRow, PhoneStandingsRow } from "./standings-list";

/**
 * Division ids in display order (grouped by conference when the league has conferences; "" = no division last) and
 * the conference heading to show before the first division of each conference.
 */
export function divisionDisplayOrder(settings: LeagueSettings, present: Iterable<string>): { order: string[]; headings: Map<string, string> } {
  const ids = [...present];
  const groups = divisionsByConference(settings, ids.filter((k) => k));
  const order = groups.flatMap((g) => g.divisionIds);
  if (ids.includes("")) order.push("");
  const headings = new Map<string, string>();
  for (const g of groups) if (g.conference && g.divisionIds[0]) headings.set(g.divisionIds[0], `${g.conference.name} Conference`);
  return { order, headings };
}

/** Shortest unique upper-case prefix (up to 6 letters) of each division's name ("East" → "E"), for the "Div" place column ("E2"). */
export function divisionShortNames(divisions: readonly { id: string; name: string }[]): Map<string, string> {
  const clean = divisions.map((d) => ({ id: d.id, s: (d.name.replace(/[^A-Za-z0-9]/g, "") || d.id).toUpperCase() }));
  for (let len = 1; len <= 6; len++) {
    const labels = clean.map((d) => d.s.slice(0, len));
    if (new Set(labels).size === labels.length) return new Map(clean.map((d, i) => [d.id, labels[i]!]));
  }
  // names that only differ after six letters: number them in settings order
  return new Map(clean.map((d, i) => [d.id, `D${i + 1}`]));
}

/** Games back for a list cell: "–" for the leader, "1", "1½", "½". */
export function gbText(n: number): string {
  if (n <= 0) return "–";
  const whole = Math.floor(n);
  const half = n - whole >= 0.25;
  return half ? `${whole || ""}½` : String(whole);
}

function signed(n: number) {
  const v = Math.round(n * 100) / 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

const pct3 = (p: number) => p.toFixed(3).replace(/^0/, "");

/** "won" / "out" for pctText from a clinch status. */
const decided = (s: "clinched" | "eliminated" | null | undefined) => (s === "clinched" ? ("won" as const) : s === "eliminated" ? ("out" as const) : null);

const teamLite = (t: StandingRow["team"]) => ({ id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor });

/** The clinch tag words in a standings row (the marker letter's meaning, short). */
const TAG_WORDS: Record<Marker, string> = { z: "Bye Clinched", y: "Clinched", x: "Clinched", e: "Eliminated" };

/** "Seed 2 · Bye" / "Seed 5" / "Seed N1" for a seeded team (null otherwise); a clinched bye ("z") already says Bye. */
function seedText(seed: number | null, label: string | null, bye: boolean, marker: Marker | null): string | null {
  if (!seed) return null;
  return `Seed ${label ?? seed}${bye && marker !== "z" ? " · Bye" : ""}`;
}

/** Serializable rows for the phone Full Standings list (StandingsList): every column of the md+ table. */
export function phoneStandingsRows(view: StandingsView, settings: LeagueSettings, myTeamId: string | null): PhoneStandingsRow[] {
  const hasDivs = view.standings.some((r) => r.team.division);
  const showAllPlay = settings.standings.showAllPlayRecord !== false;
  const showPower = settings.standings.showPowerRankings;
  const short = divisionShortNames(settings.general.divisions);
  const B = view.schedule.plan.byes;
  return view.standings.map((r) => {
    const seed = view.seedOf.get(r.team.id) ?? null;
    const o = view.odds.odds.get(r.team.id);
    const prev = view.odds.previous.get(r.team.id);
    const st = view.clinch.get(r.team.id);
    const ex = view.extras.get(r.team.id);
    const mk = view.markers.get(r.team.id) ?? null;
    const delta = o && prev ? Math.round((o.playoffPct - prev.playoffPct) * 100) : null;
    const label = view.seedLabel.get(r.team.id) ?? null;
    const byeSeed = !!seed && seed <= B;
    return {
      team: teamLite(r.team),
      rank: r.rank,
      owner: view.owners.get(r.team.id) ?? null,
      mine: r.team.id === myTeamId,
      marker: mk ? { code: mk, title: MARKER_INFO[mk].description } : null,
      tag: mk ? { text: TAG_WORDS[mk], out: mk === "e", title: MARKER_INFO[mk].description } : null,
      seed,
      seedLabel: label,
      seedText: seedText(seed, label, byeSeed, mk),
      byeSeed,
      record: record(r.wins, r.losses, r.ties),
      pct: pct3(r.pct),
      gb: gbText(r.gamesBack),
      div: hasDivs ? record(r.divWins, r.divLosses, r.divTies) : null,
      divPlace: hasDivs && r.team.division ? `${short.get(r.team.division) ?? ""}${r.divisionRank}` : null,
      pf: fmtPts(r.pointsFor),
      pa: fmtPts(r.pointsAgainst),
      diff: Math.round((r.pointsFor - r.pointsAgainst) * 100) / 100,
      streak: r.streak,
      last5: r.last5,
      allPlay: showAllPlay ? record(r.allPlayWins, r.allPlayLosses, r.allPlayTies) : null,
      median: view.medianGame ? record(r.medianWins, r.medianLosses) : null,
      power: showPower ? r.powerRank : null,
      hiWk: ex?.highWeeks ?? 0,
      avg: fmtPts(ex?.avgPF ?? 0, 1),
      odds: o ? fmtProb(o.playoffPct, st?.playoffs) : null,
      oddsDelta: delta,
      oddsClinched: st?.playoffs === "clinched",
      oddsOut: st?.playoffs === "eliminated",
      title: o ? pctText(o.champPct, st?.playoffs === "eliminated" ? "out" : null) : null,
      tieNote: view.tieNotes.get(r.team.id) ?? null,
    };
  });
}

/** Phone division view: one StandingsList per division, ranked by division rank with games back from its leader. */
export function phoneDivisionGroups(view: StandingsView, settings: LeagueSettings, myTeamId: string | null): { key: string; title: string; conferenceHeading: string | null; rows: PhoneStandingsRow[] }[] {
  const names = new Map(settings.general.divisions.map((d) => [d.id, d.name]));
  const all = new Map(phoneStandingsRows(view, settings, myTeamId).map((r) => [r.team.id, r]));
  const groups = groupByDivision(view.standings);
  const { order, headings } = divisionDisplayOrder(settings, groups.keys());
  const hasOdds = view.odds.odds.size > 0;
  return order.map((k) => {
    const rows = groups.get(k)!;
    const leader = rows[0]!;
    return {
      key: k || "none",
      title: k ? `${names.get(k) ?? k} Division` : "No Division",
      conferenceHeading: headings.get(k) ?? null,
      rows: rows.map((r) => {
        const base = all.get(r.team.id)!;
        const st = view.clinch.get(r.team.id);
        return {
          ...base,
          rank: r.divisionRank,
          gb: gbText((leader.wins - r.wins + (r.losses - leader.losses)) / 2),
          divOdds: hasOdds ? fmtProb(view.odds.odds.get(r.team.id)?.divisionPct, st?.division) : null,
          tieNote: view.divisionTieNotes.get(r.team.id) ?? null,
        };
      }),
    };
  });
}

function groupByDivision(standings: StandingRow[]): Map<string, StandingRow[]> {
  const groups = new Map<string, StandingRow[]>();
  for (const r of standings) {
    const k = r.team.division ?? "";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  for (const g of groups.values()) g.sort((a, b) => a.divisionRank - b.divisionRank);
  return groups;
}

/** Phone all-play rows (same order and columns as AllPlayTable). */
export function phoneAllPlayRows(view: StandingsView, myTeamId: string | null): PhoneAllPlayRow[] {
  return allPlaySorted(view).map(({ r, apPct, expW, luck }, i) => {
    const ex = view.extras.get(r.team.id);
    return {
      team: teamLite(r.team),
      rank: i + 1,
      owner: view.owners.get(r.team.id) ?? null,
      mine: r.team.id === myTeamId,
      allPlay: record(r.allPlayWins, r.allPlayLosses, r.allPlayTies),
      apPct: pct3(apPct),
      actual: record(ex?.h2hWins ?? 0, ex?.h2hLosses ?? 0, ex?.h2hTies ?? 0),
      expW: expW.toFixed(1),
      luck: Math.round(luck * 10) / 10,
      pf: fmtPts(r.pointsFor),
      hiWk: ex?.highWeeks ?? 0,
      loWk: ex?.lowWeeks ?? 0,
      best: fmtPts(ex?.bestWeek ?? 0),
    };
  });
}

function allPlaySorted(view: StandingsView) {
  return [...view.standings]
    .map((r) => {
      const g = r.allPlayWins + r.allPlayLosses + r.allPlayTies;
      const apPct = g ? (r.allPlayWins + r.allPlayTies * 0.5) / g : 0;
      const ex = view.extras.get(r.team.id);
      const games = ex?.games ?? 0;
      const expW = apPct * games;
      return { r, apPct, expW, luck: (ex?.h2hWins ?? 0) + (ex?.h2hTies ?? 0) * 0.5 - expW, games };
    })
    .sort((a, b) => b.apPct - a.apPct || b.r.pointsFor - a.r.pointsFor);
}

/** Where the lists and tables in standings order draw the bye / playoff lines (cutLineIndex over the view). */
export function standingsCuts(view: Pick<StandingsView, "standings" | "seedOf" | "schedule">): { playoffAfter: number | null; byeAfter: number | null } {
  return cutLineIndex({ order: view.standings.map((r) => r.team.id), seedOf: view.seedOf, playoffTeams: view.schedule.plan.teams, byes: view.schedule.plan.byes });
}

// ───────── Tables ─────────

interface TableProps {
  view: StandingsView;
  settings: LeagueSettings;
  myTeamId: string | null;
}

/** A dense table that scrolls sideways inside its own box (full-bleed on phones), never the page. */
function TableBox({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("scroll-thin relative -mx-4 overflow-x-auto md:mx-0", className)}>{children}</div>;
}

/**
 * The Team cell: rank + abbreviation on phones ("1 ABC"), rank + logo + the team name from md up (the manager's first
 * name in front, docs/DESIGN.md §4.4), then the clinch letter (x / y / z / e; its meaning in the title and the legend).
 */
function TeamTd({ rank, team, mine, note, marker }: { rank: number | string; team: StandingRow["team"]; mine: boolean; note?: string; marker?: Marker | null }) {
  return (
    <td className="tbl-sticky">
      <span className="flex min-w-0 items-center gap-2" title={note}>
        <span className={cn("numeral min-w-4 shrink-0 text-right text-muted", note && "underline decoration-dotted underline-offset-2")}>{rank}</span>
        <span className="hidden md:inline-flex">
          <TeamLogo team={team} size={24} />
        </span>
        <span className="md:hidden">{team.abbrev}</span>
        <TeamName team={team} className="hidden max-w-[220px] md:inline-flex" />
        {marker && <ClinchBadge marker={marker} />}
        {mine && <span className="sr-only">, your team</span>}
      </span>
    </td>
  );
}

// The column groups of Full Standings below xl (StandingsColumns sets data-cols on the wrapper): "main" shows the
// standings columns, "more" swaps them for the low-value ones (Pct, Div Rec, Hi Wk, Avg). From xl every column shows.
const MAIN_COL = "max-xl:group-data-[cols=more]/cols:hidden";
const MORE_COL = "max-xl:hidden max-xl:group-data-[cols=more]/cols:table-cell";

type Col = { key: string; head: string; title?: string; group: "both" | "main" | "more"; num?: boolean; cell: (r: StandingRow, i: number) => React.ReactNode; tdClass?: (r: StandingRow) => string | undefined };

/** md+ Full Standings: the standings columns first, then the rest of the league table, with the bye and playoff lines. */
export function FullStandingsTable({ view, settings, myTeamId }: TableProps) {
  const rows = view.standings;
  const hasDivs = rows.some((r) => r.team.division);
  const showAllPlay = settings.standings.showAllPlayRecord !== false;
  const showPower = settings.standings.showPowerRankings;
  const hasOdds = view.odds.odds.size > 0;
  const B = view.schedule.plan.byes;
  const short = divisionShortNames(settings.general.divisions);
  const { playoffAfter, byeAfter } = standingsCuts(view);
  const cols: Col[] = [
    {
      key: "seed",
      head: "Seed",
      title: "Seed if the season ended today",
      group: "main",
      num: true,
      cell: (r) => {
        const seed = view.seedOf.get(r.team.id);
        if (!seed) return <span className="text-muted">–</span>;
        const label = view.seedLabel.get(r.team.id) ?? String(seed);
        return <span title={seed <= B ? `Seed ${label} (a first-round bye) if the season ended today` : `Seed ${label} if the season ended today`}>{seed <= B ? `${label} · Bye` : label}</span>;
      },
    },
    { key: "wl", head: "W–L", group: "both", num: true, cell: (r) => record(r.wins, r.losses, r.ties) },
    { key: "pf", head: "PF", title: "Points for", group: "main", num: true, cell: (r) => fmtPts(r.pointsFor) },
    { key: "pa", head: "PA", title: "Points against", group: "main", num: true, cell: (r) => fmtPts(r.pointsAgainst) },
    { key: "strk", head: "Strk", title: "Current streak", group: "main", cell: (r) => <Streak value={r.streak} /> },
    { key: "l5", head: "Last 5", group: "main", cell: (r) => <LastFive results={r.last5} /> },
    ...(hasDivs ? [{ key: "div", head: "Div", title: "Place in the division", group: "main" as const, cell: (r: StandingRow) => (r.team.division ? `${short.get(r.team.division) ?? ""}${r.divisionRank}` : "–") }] : []),
    ...(showAllPlay
      ? [{ key: "ap", head: "All-Play", title: "Record if every team played every other team each week", group: "main" as const, num: true, cell: (r: StandingRow) => record(r.allPlayWins, r.allPlayLosses, r.allPlayTies) }]
      : []),
    ...(showPower ? [{ key: "pwr", head: "Pwr", title: "Power ranking", group: "main" as const, num: true, cell: (r: StandingRow) => r.powerRank || "–" }] : []),
    { key: "gb", head: "GB", title: "Games behind the leader", group: "main", num: true, cell: (r) => gbText(r.gamesBack), tdClass: () => "text-muted" },
    {
      key: "diff",
      head: "Diff",
      title: "Point differential",
      group: "main",
      num: true,
      cell: (r) => signed(r.pointsFor - r.pointsAgainst),
      tdClass: (r) => (r.pointsFor - r.pointsAgainst >= 0 ? "text-win" : "text-loss"),
    },
    ...(view.medianGame ? [{ key: "med", head: "Median", title: "Record against the weekly league median", group: "main" as const, num: true, cell: (r: StandingRow) => record(r.medianWins, r.medianLosses) }] : []),
    ...(hasOdds
      ? [
          {
            key: "odds",
            head: "Playoff %",
            title: "Chance to make the playoffs (all the odds: All Odds)",
            group: "main" as const,
            num: true,
            cell: (r: StandingRow) => pctText(view.odds.odds.get(r.team.id)?.playoffPct, decided(view.clinch.get(r.team.id)?.playoffs)),
          },
        ]
      : []),
    { key: "pct", head: "Pct", title: "Win percentage", group: "more", num: true, cell: (r) => pct3(r.pct) },
    ...(hasDivs ? [{ key: "divrec", head: "Div Rec", title: "Division record", group: "more" as const, num: true, cell: (r: StandingRow) => record(r.divWins, r.divLosses, r.divTies) }] : []),
    { key: "hiwk", head: "Hi Wk", title: "Weeks with the league's highest score", group: "more", num: true, cell: (r) => view.extras.get(r.team.id)?.highWeeks ?? 0 },
    { key: "avg", head: "Avg", title: "Average points per game", group: "more", num: true, cell: (r) => fmtPts(view.extras.get(r.team.id)?.avgPF ?? 0, 1) },
  ];
  // the Team column + every column above (the cut lines span them all; a hidden column's cells take no room)
  const span = 1 + cols.length;
  const groupClass = (g: Col["group"]) => (g === "main" ? MAIN_COL : g === "more" ? MORE_COL : undefined);
  return (
    <TableBox>
      <table className="tbl [&_td]:whitespace-nowrap">
        <caption className="sr-only">Full standings</caption>
        <thead>
          <tr>
            <th className="tbl-sticky min-w-[200px]">Team</th>
            {cols.map((c) => (
              <th key={c.key} title={c.title} className={cn(c.num && "num", groupClass(c.group))}>
                {c.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const mine = r.team.id === myTeamId;
            return (
              <Fragment key={r.team.id}>
                {byeAfter !== null && i === byeAfter && <CutLine as="tr" colSpan={span} label="Bye Line" tone="bye" />}
                {playoffAfter !== null && i === playoffAfter && <CutLine as="tr" colSpan={span} />}
                <tr className={cn(mine && "row-mine")}>
                  <TeamTd rank={r.rank} team={r.team} mine={mine} note={view.tieNoteTitles.get(r.team.id)} marker={view.markers.get(r.team.id) ?? null} />
                  {cols.map((c) => (
                    <td key={c.key} className={cn(c.num && "num", groupClass(c.group), c.tdClass?.(r))}>
                      {c.cell(r, i)}
                    </td>
                  ))}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </TableBox>
  );
}

/** md+ Divisions view: one table per division under its SectionBar, games back from the division leader. */
export function DivisionTables({ view, settings, myTeamId }: TableProps) {
  const names = new Map(settings.general.divisions.map((d) => [d.id, d.name]));
  const groups = groupByDivision(view.standings);
  const { order, headings } = divisionDisplayOrder(settings, groups.keys());
  const hasOdds = view.odds.odds.size > 0;
  return (
    <div className="space-y-4">
      {order.map((k) => {
        const rows = groups.get(k)!;
        const leader = rows[0]!;
        const title = k ? `${names.get(k) ?? k} Division` : "No Division";
        const heading = headings.get(k);
        return (
          <Fragment key={k || "none"}>
            {heading && <h3 className="pt-1 eyebrow">{heading}</h3>}
            <SectionBar title={title} value={<BarTotal label="Teams" value={rows.length} />} sticky={false} as="h3">
              <TableBox>
                <table className="tbl min-w-[720px] [&_td]:whitespace-nowrap">
                  <thead>
                    <tr>
                      <th className="tbl-sticky min-w-[220px]">Team</th>
                      <th className="num">W–L</th>
                      <th className="num">Pct</th>
                      <th className="num" title="Games behind the division leader">GB</th>
                      <th className="num" title="Division record">Div Rec</th>
                      <th className="num">PF</th>
                      <th className="num">PA</th>
                      <th>Strk</th>
                      <th>Last 5</th>
                      {hasOdds && <th className="num" title="Chance to win the division">Div %</th>}
                      {hasOdds && <th className="num" title="Chance to make the playoffs">Playoffs</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const mine = r.team.id === myTeamId;
                      const o = view.odds.odds.get(r.team.id);
                      const st = view.clinch.get(r.team.id);
                      const back = (leader.wins - r.wins + (r.losses - leader.losses)) / 2;
                      return (
                        <tr key={r.team.id} className={cn(mine && "row-mine")}>
                          <TeamTd rank={r.divisionRank} team={r.team} mine={mine} note={view.divisionTieNotes.get(r.team.id)} marker={view.markers.get(r.team.id) ?? null} />
                          <td className="num">{record(r.wins, r.losses, r.ties)}</td>
                          <td className="num">{pct3(r.pct)}</td>
                          <td className="num text-muted">{gbText(back)}</td>
                          <td className="num">{record(r.divWins, r.divLosses, r.divTies)}</td>
                          <td className="num">{fmtPts(r.pointsFor)}</td>
                          <td className="num">{fmtPts(r.pointsAgainst)}</td>
                          <td>
                            <Streak value={r.streak} />
                          </td>
                          <td>
                            <LastFive results={r.last5} />
                          </td>
                          {hasOdds && <td className="num">{pctText(o?.divisionPct, decided(st?.division))}</td>}
                          {hasOdds && <td className="num">{pctText(o?.playoffPct, decided(st?.playoffs))}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableBox>
            </SectionBar>
          </Fragment>
        );
      })}
    </div>
  );
}

/** md+ All-Play view: every team vs every team every week, with luck vs the actual record. */
export function AllPlayTable({ view, myTeamId }: Omit<TableProps, "settings">) {
  const rows = allPlaySorted(view);
  return (
    <TableBox>
      <table className="tbl min-w-[820px] [&_td]:whitespace-nowrap">
        <caption className="sr-only">All-play standings</caption>
        <thead>
          <tr>
            <th className="tbl-sticky min-w-[220px]">Team</th>
            <th className="num" title="Record against every team, every week">All-Play</th>
            <th className="num">AP Pct</th>
            <th className="num" title="Actual head-to-head record">Actual</th>
            <th className="num" title="Wins expected from the all-play win rate">Exp W</th>
            <th className="num" title="Actual head-to-head wins minus expected wins">Luck</th>
            <th className="num">PF</th>
            <th className="num" title="Weeks with the league's highest score">Hi Wk</th>
            <th className="num" title="Weeks with the league's lowest score">Lo Wk</th>
            <th className="num" title="Best single-week score">Best</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ r, apPct, expW, luck }, i) => {
            const mine = r.team.id === myTeamId;
            const ex = view.extras.get(r.team.id);
            return (
              <tr key={r.team.id} className={cn(mine && "row-mine")}>
                <TeamTd rank={i + 1} team={r.team} mine={mine} />
                <td className="num">{record(r.allPlayWins, r.allPlayLosses, r.allPlayTies)}</td>
                <td className="num">{pct3(apPct)}</td>
                <td className="num">{record(ex?.h2hWins ?? 0, ex?.h2hLosses ?? 0, ex?.h2hTies ?? 0)}</td>
                <td className="num">{expW.toFixed(1)}</td>
                <td className={cn("num", luck >= 0.5 ? "text-win" : luck <= -0.5 ? "text-loss" : "text-muted")}>
                  {luck > 0 ? "+" : ""}
                  {luck.toFixed(1)}
                </td>
                <td className="num">{fmtPts(r.pointsFor)}</td>
                <td className="num">{ex?.highWeeks ?? 0}</td>
                <td className="num">{ex?.lowWeeks ?? 0}</td>
                <td className="num">{fmtPts(ex?.bestWeek ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableBox>
  );
}
