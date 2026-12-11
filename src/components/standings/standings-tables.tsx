// The Standings page's sections and tables (server components; v4, REF 52 / 53 / 53b):
//   PlayoffSpots       "Playoff Spots" + "Outside the Playoffs" SectionBars over ranked rows (RankRow), standings or odds
//                      columns, with the bye / playoff lines
//   FullStandingsTable md+ "Full Standings" (.tbl: Team · W-L · PF · PA · Strk · Last 5 · Div · All-play · Pwr + the
//                      rest of the old table's columns); phones use StandingsList (./standings-list) with phoneStandingsRows
//   DivisionTables / AllPlayTable   the Divisions and All-Play views of Full Standings (md+)
//   AllOddsTable       odds mode's "All Odds" (Team · Playoffs · Bye · Final · Title · Odds · Proj W · Avg Seed, + Div % and
//                      the next week's swing), every width: scrolls sideways inside its own box with a frozen Team column
// Settings decide the playoff team count, byes, divisions and conferences (through the StandingsView).
import { Fragment } from "react";
import type { LeagueSettings } from "@/lib/settings/schema";
import type { StandingRow } from "@/lib/standings";
import type { StandingsView } from "@/lib/playoffs/view";
import type { ClinchStatus } from "@/lib/sim/clinch";
import { MARKER_INFO } from "@/lib/sim/clinch";
import { formatOdds, ODDS_STYLE, oddsLabel, pctText } from "@/lib/playoffs/odds-format";
import { BarTotal, SectionBar } from "@/components/ui/fantasy";
import { TeamLogo, TeamName } from "@/components/ui/core";
import { cn, fmtPts } from "@/lib/utils";
import { divisionsByConference } from "@/lib/conferences";
import { ClinchTag, fmtProb, LastFive, NumCol, rec, RankRow, ROWS, Streak } from "./bits";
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
    return {
      team: teamLite(r.team),
      rank: r.rank,
      owner: view.owners.get(r.team.id) ?? null,
      mine: r.team.id === myTeamId,
      marker: mk ? { code: mk, title: MARKER_INFO[mk].description } : null,
      seed,
      seedLabel: view.seedLabel.get(r.team.id) ?? null,
      byeSeed: !!seed && seed <= B,
      record: rec(r.wins, r.losses, r.ties),
      pct: pct3(r.pct),
      gb: gbText(r.gamesBack),
      div: hasDivs ? rec(r.divWins, r.divLosses, r.divTies) : null,
      divPlace: hasDivs && r.team.division ? `${short.get(r.team.division) ?? ""}${r.divisionRank}` : null,
      pf: fmtPts(r.pointsFor),
      pa: fmtPts(r.pointsAgainst),
      diff: Math.round((r.pointsFor - r.pointsAgainst) * 100) / 100,
      streak: r.streak,
      last5: r.last5,
      allPlay: showAllPlay ? rec(r.allPlayWins, r.allPlayLosses, r.allPlayTies) : null,
      median: view.medianGame ? rec(r.medianWins, r.medianLosses) : null,
      power: showPower ? r.powerRank : null,
      hiWk: ex?.highWeeks ?? 0,
      avg: fmtPts(ex?.avgPF ?? 0, 1),
      odds: o ? fmtProb(o.playoffPct, st?.playoffs) : null,
      oddsDelta: delta,
      oddsClinched: st?.playoffs === "clinched",
      oddsOut: st?.playoffs === "eliminated",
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
      allPlay: rec(r.allPlayWins, r.allPlayLosses, r.allPlayTies),
      apPct: pct3(apPct),
      actual: rec(ex?.h2hWins ?? 0, ex?.h2hLosses ?? 0, ex?.h2hTies ?? 0),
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

// ───────── Playoff Spots / Outside the Playoffs (REF 52, 53) ─────────

/**
 * The two ranked sections at the top of /standings. Playoff Spots = the seeded teams in seed order (with the standings
 * seeding they are simply the top N); Outside the Playoffs = everyone else in standings order. Standings columns:
 * RECORD · GB, sub-line "clinch tag · Bye seed · manager · streak" (the manager's full name there, so the team name
 * carries no first name: docs/DESIGN.md §4.4). Odds columns: PLAYOFFS · BYE (TITLE without byes), sub-line "Title n% ·
 * Final n%"; the manager is the first name in front of the team name ("Avery - Gridiron Gang") at every width.
 */
export function PlayoffSpots({ view, myTeamId, odds, info, infoTitle }: { view: StandingsView; myTeamId: string | null; odds: boolean; info: React.ReactNode; infoTitle: string }) {
  const N = view.schedule.plan.teams;
  const B = view.schedule.plan.byes;
  const byId = new Map(view.standings.map((r) => [r.team.id, r]));
  const spots = view.seeds
    .slice(0, N)
    .map((id) => byId.get(id))
    .filter((r): r is StandingRow => !!r);
  const inSpots = new Set(spots.map((r) => r.team.id));
  const outside = view.standings.filter((r) => !inSpots.has(r.team.id));
  const row = (r: StandingRow, i: number, list: "in" | "out") => {
    const id = r.team.id;
    const mine = id === myTeamId;
    const seed = view.seedOf.get(id) ?? null;
    const marker = view.markers.get(id) ?? null;
    const st: ClinchStatus | undefined = view.clinch.get(id);
    const o = view.odds.odds.get(id);
    const owner = view.owners.get(id) ?? "No manager";
    const label = list === "in" ? (view.seedLabel.get(id) ?? String(seed ?? r.rank)) : String(r.rank);
    const titleOut = st?.playoffs === "eliminated" ? ("out" as const) : null;
    let sub: React.ReactNode;
    let cols: React.ReactNode;
    if (odds) {
      const title = o ? pctText(o.champPct, titleOut) : "—";
      const final = o ? pctText(o.finalsPct, titleOut) : "—";
      // the manager rides in front of the team name here (TeamName), so the odds words keep the whole line
      sub = `Title ${title} · Final ${final}`;
      cols = (
        <>
          <NumCol label="Playoffs" value={o ? pctText(o.playoffPct, decided(st?.playoffs)) : "—"} none={!o} wide />
          {B > 0 ? <NumCol label="Bye" value={o ? pctText(o.byePct, decided(st?.bye)) : "—"} none={!o} wide /> : <NumCol label="Title" value={title} none={!o} wide />}
        </>
      );
    } else {
      const bye = !!seed && seed <= B && marker !== "z";
      sub = (
        <SubLine
          lead={
            marker || bye ? (
              <>
                {marker && (
                  <>
                    <ClinchTag marker={marker} /> ·{" "}
                  </>
                )}
                {bye && <span className={cn(marker && "max-[374px]:hidden")}>Bye seed · </span>}
              </>
            ) : null
          }
          owner={owner}
          tail={r.streak ? ` · ${r.streak}` : null}
        />
      );
      cols = (
        <>
          <NumCol label="Record" value={rec(r.wins, r.losses, r.ties)} />
          <NumCol label="GB" value={gbText(r.gamesBack)} none={r.gamesBack <= 0} />
        </>
      );
    }
    const seedWords = list === "in" ? `Seed ${label}` : `${r.rank}`;
    return (
      <Fragment key={id}>
        <RankRow
          rank={label}
          team={teamLite(r.team)}
          // standings columns: the sub-line names the manager in full, so no first name before the team name
          manager={odds ? undefined : null}
          mine={mine}
          sub={sub}
          cols={cols}
          title={view.tieNoteTitles.get(id)}
          label={`${seedWords}. ${r.team.name}${mine ? " (your team)" : ""}, ${rec(r.wins, r.losses, r.ties)}${marker ? `, ${MARKER_INFO[marker].description}` : ""}`}
          className={cn(i > 0 && "border-t border-line")}
        />
      </Fragment>
    );
  };
  return (
    <>
      <SectionBar
        id="spots"
        title="Playoff Spots"
        value={
          <>
            <BarTotal label="Top" value={N} />
            {B > 0 && (
              <>
                <span className="mx-1">·</span>
                <BarTotal label="Byes" value={B} />
              </>
            )}
          </>
        }
        info={info}
        infoTitle={infoTitle}
      >
        <ul aria-label="Playoff spots">{spots.map((r, i) => row(r, i, "in"))}</ul>
      </SectionBar>
      {outside.length > 0 && (
        <SectionBar id="outside" title="Outside the Playoffs" className="mt-4">
          <ul aria-label="Outside the playoffs">{outside.map((r, i) => row(r, i, "out"))}</ul>
        </SectionBar>
      )}
    </>
  );
}

/** A row sub-line whose manager name takes the ellipsis while the lead (tags) and the tail (streak) stay whole. */
function SubLine({ lead, owner, tail }: { lead?: React.ReactNode; owner: string; tail?: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-baseline">
      {lead && <span className="shrink-0 whitespace-pre">{lead}</span>}
      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{owner}</span>
      {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
    </span>
  );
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

/** The Team cell: rank + abbreviation on phones ("1 ABC"), rank + logo + "Avery - Gridiron Gang" from md up. */
function TeamTd({ rank, team, mine, note }: { rank: number | string; team: StandingRow["team"]; mine: boolean; note?: string }) {
  return (
    <td className="tbl-sticky">
      <span className="flex min-w-0 items-center gap-2" title={note}>
        <span className={cn("numeral min-w-4 shrink-0 text-right text-muted", note && "underline decoration-dotted underline-offset-2")}>{rank}</span>
        <span className="hidden md:inline-flex">
          <TeamLogo team={team} size={24} />
        </span>
        <span className="md:hidden">{team.abbrev}</span>
        <TeamName team={team} className="hidden max-w-[220px] md:inline-flex" />
        {mine && <span className="sr-only"> (your team)</span>}
      </span>
    </td>
  );
}

/** md+ Full Standings: the REF columns first, then the rest of the league table, with the bye and playoff lines. */
export function FullStandingsTable({ view, settings, myTeamId }: TableProps) {
  const rows = view.standings;
  const hasDivs = rows.some((r) => r.team.division);
  const showAllPlay = settings.standings.showAllPlayRecord !== false;
  const showPower = settings.standings.showPowerRankings;
  const short = divisionShortNames(settings.general.divisions);
  const { playoffAfter, byeAfter } = standingsCuts(view);
  const cols = 10 + (hasDivs ? 2 : 0) + (showAllPlay ? 1 : 0) + (showPower ? 1 : 0) + (view.medianGame ? 1 : 0);
  return (
    <TableBox>
      <table className="tbl min-w-[1040px] [&_td]:whitespace-nowrap">
        <caption className="sr-only">Full standings</caption>
        <thead>
          <tr>
            <th className="tbl-sticky min-w-[220px]">Team</th>
            <th className="num">W-L</th>
            <th className="num" title="Points for">PF</th>
            <th className="num" title="Points against">PA</th>
            <th title="Current streak">Strk</th>
            <th>Last 5</th>
            {hasDivs && <th title="Place in the division">Div</th>}
            {showAllPlay && <th className="num" title="Record if every team played every other team each week">All-Play</th>}
            {showPower && <th className="num" title="Power ranking">Pwr</th>}
            <th className="num" title="Win percentage">Pct</th>
            <th className="num" title="Games behind the leader">GB</th>
            {hasDivs && <th className="num" title="Division record">Div Rec</th>}
            <th className="num" title="Point differential">Diff</th>
            {view.medianGame && <th className="num" title="Record against the weekly league median">Median</th>}
            <th className="num" title="Weeks with the league's highest score">Hi Wk</th>
            <th className="num" title="Average points per game">Avg</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const mine = r.team.id === myTeamId;
            const ex = view.extras.get(r.team.id);
            return (
              <Fragment key={r.team.id}>
                {byeAfter !== null && i === byeAfter && <CutLine as="tr" colSpan={cols} label="Bye Line" tone="bye" />}
                {playoffAfter !== null && i === playoffAfter && <CutLine as="tr" colSpan={cols} />}
                <tr className={cn(mine && "row-mine")}>
                  <TeamTd rank={r.rank} team={r.team} mine={mine} note={view.tieNoteTitles.get(r.team.id)} />
                  <td className="num">{rec(r.wins, r.losses, r.ties)}</td>
                  <td className="num">{fmtPts(r.pointsFor)}</td>
                  <td className="num">{fmtPts(r.pointsAgainst)}</td>
                  <td>
                    <Streak value={r.streak} />
                  </td>
                  <td>
                    <LastFive results={r.last5} />
                  </td>
                  {hasDivs && <td>{r.team.division ? `${short.get(r.team.division) ?? ""}${r.divisionRank}` : "–"}</td>}
                  {showAllPlay && <td className="num">{rec(r.allPlayWins, r.allPlayLosses, r.allPlayTies)}</td>}
                  {showPower && <td className="num">{r.powerRank || "–"}</td>}
                  <td className="num">{pct3(r.pct)}</td>
                  <td className="num text-muted">{gbText(r.gamesBack)}</td>
                  {hasDivs && <td className="num">{rec(r.divWins, r.divLosses, r.divTies)}</td>}
                  <td className={cn("num", r.pointsFor - r.pointsAgainst >= 0 ? "text-win" : "text-loss")}>{signed(r.pointsFor - r.pointsAgainst)}</td>
                  {view.medianGame && <td className="num">{rec(r.medianWins, r.medianLosses)}</td>}
                  <td className="num">{ex?.highWeeks ?? 0}</td>
                  <td className="num">{fmtPts(ex?.avgPF ?? 0, 1)}</td>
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
            {heading && <h3 className="pt-1 font-label text-label uppercase text-muted">{heading}</h3>}
            <SectionBar title={title} value={`${rows.length} teams`} sticky={false} as="h3">
              <TableBox>
                <table className="tbl min-w-[720px] [&_td]:whitespace-nowrap">
                  <thead>
                    <tr>
                      <th className="tbl-sticky min-w-[220px]">Team</th>
                      <th className="num">W-L</th>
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
                          <TeamTd rank={r.divisionRank} team={r.team} mine={mine} note={view.divisionTieNotes.get(r.team.id)} />
                          <td className="num">{rec(r.wins, r.losses, r.ties)}</td>
                          <td className="num">{pct3(r.pct)}</td>
                          <td className="num text-muted">{gbText(back)}</td>
                          <td className="num">{rec(r.divWins, r.divLosses, r.divTies)}</td>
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
                <td className="num">{rec(r.allPlayWins, r.allPlayLosses, r.allPlayTies)}</td>
                <td className="num">{pct3(apPct)}</td>
                <td className="num">{rec(ex?.h2hWins ?? 0, ex?.h2hLosses ?? 0, ex?.h2hTies ?? 0)}</td>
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

/**
 * Odds mode's "All Odds" table (REF 53b), in standings order. Odds = fair title odds in the league's odds style
 * (formatOdds). Proj W / Avg Seed come from the same run; Div % with divisions; the swing column while games remain.
 */
export function AllOddsTable({ view, myTeamId, leverageWeek }: { view: StandingsView; myTeamId: string | null; leverageWeek: number | null }) {
  const hasDivs = view.standings.some((r) => r.team.division);
  const B = view.schedule.plan.byes;
  const style = ODDS_STYLE;
  return (
    <TableBox>
      <table className="tbl [&_td]:whitespace-nowrap md:min-w-[860px]">
        <caption className="sr-only">Every team&apos;s playoff, bye, final and title chances</caption>
        <thead>
          <tr>
            <th className="tbl-sticky md:min-w-[220px]">Team</th>
            <th className="num">Playoffs</th>
            {B > 0 && <th className="num" title="First-round bye">Bye</th>}
            <th className="num" title="Reach the championship game">Final</th>
            <th className="num" title="Win the championship">Title</th>
            <th className="num" title="Fair title odds">{oddsLabel(style)}</th>
            <th className="num" title="Average projected wins">Proj W</th>
            <th className="num" title="Average seed when making the playoffs">Avg Seed</th>
            {hasDivs && <th className="num" title="Win the division">Div %</th>}
            {leverageWeek !== null && (
              <th className="num" title={`Playoff odds if they win in Week ${leverageWeek} minus if they lose`}>
                Wk {leverageWeek} Swing
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {view.standings.map((r) => {
            const id = r.team.id;
            const mine = id === myTeamId;
            const o = view.odds.odds.get(id);
            const st = view.clinch.get(id);
            const out = st?.playoffs === "eliminated" ? ("out" as const) : null;
            return (
              <tr key={id} className={cn(mine && "row-mine")}>
                <TeamTd rank={r.rank} team={r.team} mine={mine} />
                <td className="num">{pctText(o?.playoffPct, decided(st?.playoffs))}</td>
                {B > 0 && <td className="num">{pctText(o?.byePct, decided(st?.bye))}</td>}
                <td className="num">{pctText(o?.finalsPct, out)}</td>
                <td className="num">{pctText(o?.champPct, out)}</td>
                <td className="num">{formatOdds(o?.champPct, style, { decided: out })}</td>
                <td className="num">{o ? o.projWins.toFixed(1) : "–"}</td>
                <td className="num">{o?.avgSeed != null ? o.avgSeed.toFixed(1) : "–"}</td>
                {hasDivs && <td className="num">{pctText(o?.divisionPct, decided(st?.division))}</td>}
                {leverageWeek !== null && <td className="num">{!o || o.leverage === null || st?.playoffs ? <span className="text-muted">–</span> : `±${Math.round(Math.abs(o.leverage) * 100)}`}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableBox>
  );
}

/** The teams whose playoff odds swing most on next week's result (odds mode's "Week N Swing"). */
export function swingRows(view: StandingsView, limit = 5) {
  return view.standings
    .flatMap((r) => {
      const o = view.odds.odds.get(r.team.id);
      const st = view.clinch.get(r.team.id);
      if (!o || o.leverage === null || st?.playoffs) return [];
      return [{ r, swing: Math.abs(o.leverage), playoffPct: o.playoffPct }];
    })
    .sort((a, b) => b.swing - a.swing)
    .slice(0, limit);
}

/** "Week N Swing" rows: rank · disc · name · "Playoffs n% now" · ±pts. */
export function SwingList({ view, myTeamId, week }: { view: StandingsView; myTeamId: string | null; week: number }) {
  const rows = swingRows(view);
  if (!rows.length) return <p className="py-3 text-footnote text-muted">No playoff race left to swing.</p>;
  return (
    <ul className={ROWS} aria-label={`Biggest Week ${week} swings`}>
      {rows.map(({ r, swing, playoffPct }) => {
        const mine = r.team.id === myTeamId;
        return (
          <RankRow
            key={r.team.id}
            rank={r.rank}
            team={teamLite(r.team)}
            mine={mine}
            sub={`Playoffs ${pctText(playoffPct)} now · ${rec(r.wins, r.losses, r.ties)}`}
            cols={<NumCol label="Swing" value={`±${Math.round(swing * 100)}`} wide title={`Playoff odds with a Week ${week} win minus with a loss`} />}
            label={`${r.team.name}${mine ? " (your team)" : ""}: Week ${week} swing ${Math.round(swing * 100)} points`}
          />
        );
      })}
    </ul>
  );
}

