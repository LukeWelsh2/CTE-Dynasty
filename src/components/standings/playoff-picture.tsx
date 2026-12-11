/**
 * The playoff picture pieces (server components, no client code).
 *
 * Exports (props frozen for the League hub, S3-A):
 *   standingsHubValue(rows, myTeamId): string | null                                                        (pure)
 *     rows: { team: { id }, rank, wins, losses, ties }[] (StandingsView.standings) → "6th · 6–5"; null without a team
 *   playoffRaceRows(view: RaceView, myTeamId): RaceRow[]                                                    (pure)
 *     seeds 1..N (settings.playoffs through view.schedule.plan) and then the first team out (`out: true`)
 *   PlayoffRace({ view, myTeamId, href?, linkLabel?, id?, title? })
 *     REF 51 / lt-spec §4.5: SectionHeader "Playoff Race" (ⓘ, "Standings ›" link) over flat rows — seed · disc ·
 *     name (+ YOU) · "Bye seed" / "QF vs ABC" / clinch tag · streak — RECORD and TITLE columns (GB when no odds have
 *     been run), the Playoff Line (CutLine) and the first team out ("1 game out"). `view` is loadStandingsView(ctx)
 *     (@/lib/playoffs/view); `href` defaults to "/standings", `linkLabel` to "Standings".
 *   PlayoffPicture({ view, myTeamId, title? })   "If the Season Ended Today" on /standings: byes, first-round games, in the hunt
 */
import Link from "next/link";
import { MoreLink, TeamLogo, TeamName } from "@/components/ui/core";
import { SectionBar, YouTag } from "@/components/ui/fantasy";
import { SectionHeader } from "@/components/ui/viz";
import type { Marker } from "@/lib/sim/clinch";
import { roundHeading, roundPairings, type Pairing } from "@/lib/playoffs/structure";
import type { StandingsView } from "@/lib/playoffs/view";
import { cn, ordinal } from "@/lib/utils";
import { ClinchTag, fmtProb, NumCol, rec, RankRow, type RankRowTeam } from "./bits";
import { CutLine } from "./cut-line";

export interface HubStandingRow {
  team: { id: string };
  rank: number;
  wins: number;
  losses: number;
  ties: number;
}

/** The hub's Standings card value: "6th · 6–5" for the viewer's team; null when the viewer has no team in the table. */
export function standingsHubValue(rows: readonly HubStandingRow[], myTeamId: string | null): string | null {
  if (!myTeamId) return null;
  const me = rows.find((r) => r.team.id === myTeamId);
  return me ? `${ordinal(me.rank)} · ${rec(me.wins, me.losses, me.ties)}` : null;
}

/** "Quarterfinals" → "QF", "Semifinals" → "SF", "Championship" → "Final", "Round of 16" → "R16". */
export function roundShort(name: string): string {
  if (/^championship$/i.test(name)) return "Final";
  const m = /^round of (\d+)$/i.exec(name);
  if (m) return `R${m[1]}`;
  return name
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .replace(/^(\w)$/, "$1F");
}

/** "1 game out", "1½ games out", "2 games out"; "Out on tiebreaker" when level. */
export function gamesOutText(gb: number): string {
  if (gb <= 0) return "Out on tiebreaker";
  const whole = Math.floor(gb);
  const half = gb - whole >= 0.5;
  const n = half ? `${whole || ""}½` : String(whole);
  return `${n} ${gb === 1 ? "game" : "games"} out`;
}

export type RaceView = Pick<StandingsView, "standings" | "seeds" | "seedLabel" | "odds" | "clinch" | "markers" | "schedule">;

export interface RaceRow {
  team: RankRowTeam;
  /** the number at the left: the seed (or its conference label) for seeded teams, the rank for the first team out */
  num: string;
  seed: number | null;
  mine: boolean;
  marker: Marker | null;
  /** "Bye seed" · "QF vs ABC" · "QF at ABC" · "1 game out" (may be empty) */
  what: string;
  streak: string;
  record: string;
  /** title chance ("18%"), null when no odds have been run */
  title: string | null;
  /** games behind the leader ("–" for none) */
  gb: string;
  out: boolean;
}

const gbText = (n: number) => (n <= 0 ? "–" : Number.isInteger(n) ? String(n) : n.toFixed(1));

export function playoffRaceRows(view: RaceView, myTeamId: string | null): RaceRow[] {
  const plan = view.schedule.plan;
  const N = plan.teams;
  const B = plan.byes;
  const byId = new Map(view.standings.map((r) => [r.team.id, r]));
  const seeded = view.seeds.slice(0, N).filter((id) => byId.has(id));
  const pairings: Pairing[] = N >= 2 ? (roundPairings(plan, 1, false, new Map()) ?? []) : [];
  const r0 = roundShort(roundHeading(1, plan.rounds));
  const hasOdds = view.odds.odds.size > 0;
  const team = (id: string): RankRowTeam => {
    const t = byId.get(id)!.team;
    return { id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor };
  };
  const title = (id: string) => (hasOdds ? fmtProb(view.odds.odds.get(id)?.champPct ?? 0, view.clinch.get(id)?.playoffs === "eliminated" ? "eliminated" : null) : null);
  const rows: RaceRow[] = seeded.map((id, i) => {
    const r = byId.get(id)!;
    const seed = i + 1;
    const marker = view.markers.get(id) ?? null;
    let what = "";
    if (seed <= B) what = marker === "z" ? "" : "Bye seed";
    else {
      const p = pairings.find((x) => x.home === seed || x.away === seed);
      const oppSeed = p ? (p.home === seed ? p.away : p.home) : null;
      const opp = oppSeed ? byId.get(view.seeds[oppSeed - 1] ?? "") : undefined;
      if (p && opp) what = `${r0} ${p.home === seed ? "vs" : "at"} ${opp.team.abbrev}`;
    }
    return {
      team: team(id),
      num: view.seedLabel.get(id) ?? String(seed),
      seed,
      mine: id === myTeamId,
      marker,
      what,
      streak: r.streak,
      record: rec(r.wins, r.losses, r.ties),
      title: title(id),
      gb: gbText(r.gamesBack),
      out: false,
    };
  });
  const last = seeded.length ? byId.get(seeded[seeded.length - 1]!) : undefined;
  const first = view.standings.find((r) => !seeded.includes(r.team.id));
  if (first && last && seeded.length) {
    const gb = (last.wins - first.wins + (first.losses - last.losses)) / 2;
    rows.push({
      team: team(first.team.id),
      num: String(first.rank),
      seed: null,
      mine: first.team.id === myTeamId,
      marker: view.markers.get(first.team.id) ?? null,
      what: gamesOutText(gb),
      streak: first.streak,
      record: rec(first.wins, first.losses, first.ties),
      title: title(first.team.id),
      gb: gbText(first.gamesBack),
      out: true,
    });
  }
  return rows;
}

const dot = (...parts: React.ReactNode[]) =>
  parts
    .filter((p) => p !== null && p !== undefined && p !== false && p !== "")
    .map((p, i) => (
      <span key={i}>
        {i > 0 && " · "}
        {p}
      </span>
    ));

/** The race explained (ⓘ): through which week, the tags, what TITLE means. */
function RaceInfo({ view }: { view: Pick<StandingsView, "lastFinalWeek" | "odds" | "schedule"> }) {
  const B = view.schedule.plan.byes;
  const sims = view.odds.latest?.simulations;
  return (
    <>
      <p>
        If the season ended today{view.lastFinalWeek ? `: standings through Week ${view.lastFinalWeek}` : ""}. <b>CLINCHED</b> means a playoff spot is locked
        {B > 0 ? (
          <>
            ; <b>Bye seed</b>: seeds 1{B > 1 ? `–${B}` : ""} skip the {roundHeading(1, view.schedule.plan.rounds)} if the season ended today
          </>
        ) : null}
        .
      </p>
      {sims ? (
        <p>
          <b>Title</b> is the chance to win the championship in {sims.toLocaleString()} simulations of the rest of the season. Just for fun.
        </p>
      ) : (
        <p>
          <b>GB</b> is games behind the leader. Title chances appear once the commissioner (or the daily run) works out the playoff odds.
        </p>
      )}
    </>
  );
}

export function PlayoffRace({
  view,
  myTeamId,
  href = "/standings",
  linkLabel = "Standings",
  id = "playoff-race",
  title = "Playoff Race",
}: {
  view: StandingsView;
  myTeamId: string | null;
  href?: string;
  linkLabel?: string;
  id?: string;
  title?: string;
}) {
  const rows = playoffRaceRows(view, myTeamId);
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} info={<RaceInfo view={view} />} infoTitle="About the Playoff Race" action={<MoreLink href={href}>{linkLabel}</MoreLink>} className="mb-0" />
      <ul>
        {rows.map((r, i) => {
          const afterCut = r.out;
          return [
            afterCut ? <CutLine key="cut" as="li" /> : null,
            <RankRow
              key={r.team.id}
              className={cn(i > 0 && !afterCut && "border-t border-line")}
              rank={r.num}
              team={r.team}
              mine={r.mine}
              sub={(() => {
                // pass the tag only when there is one: an element is always truthy, so dot() would lead with "·"
                const marker = r.marker === "e" && !r.out ? null : r.marker;
                return dot(marker ? <ClinchTag key="t" marker={marker} /> : null, r.what, r.streak);
              })()}
              cols={
                <>
                  <NumCol label="Record" value={r.record} />
                  {r.title !== null ? <NumCol label="Title" value={r.title} none={r.title === "0%" || r.title === "<1%"} /> : <NumCol label="GB" value={r.gb} none={r.gb === "–"} />}
                </>
              }
              label={`${r.out ? "First team out" : `Seed ${r.num}`}: ${r.team.name}${r.mine ? ", your team" : ""}, ${r.record}${r.what ? `, ${r.what}` : ""}${r.title !== null ? `, title ${r.title}` : ""}`}
            />,
          ];
        })}
      </ul>
    </section>
  );
}

// ───────── "If the Season Ended Today" (/standings) ─────────

function PictureLine({ seedText, team, mine, record, odds, oddsTitle }: { seedText: string; team: RankRowTeam; mine: boolean; record: string; odds: string | null; oddsTitle: string }) {
  return (
    <Link
      href={mine ? "/team" : `/teams/${team.id}`}
      className="flex min-h-11 items-center gap-2.5 py-1 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
    >
      <span className="numeral min-w-5 shrink-0 text-right text-footnote font-bold text-muted">{seedText}</span>
      <TeamLogo team={team} size={24} />
      <span className="flex min-w-0 flex-1 items-center">
        <TeamName team={team} className="text-callout text-ink" />
        {mine && <YouTag />}
      </span>
      <span className="numeral shrink-0 text-footnote text-muted">{record}</span>
      {odds !== null && (
        <span className="numeral w-11 shrink-0 text-right text-headline text-ink" title={oddsTitle}>
          {odds}
        </span>
      )}
    </Link>
  );
}

export function PlayoffPicture({ view, myTeamId, title }: { view: StandingsView; myTeamId: string | null; title?: string }) {
  const byId = new Map(view.standings.map((r) => [r.team.id, r]));
  const plan = view.schedule.plan;
  const r1 = plan.teams >= 2 ? (roundPairings(plan, 1, false, new Map()) ?? []) : [];
  const teamAt = (seed: number) => byId.get(view.seeds[seed - 1] ?? "");
  const byes = r1.filter((p) => p.away === null && p.home !== null).map((p) => p.home!);
  const games = r1.filter((p) => p.home !== null && p.away !== null);
  const roundName = roundHeading(1, plan.rounds);
  // conference playoffs: each conference's opening games under its own bar
  const gameGroups: { label: string; games: typeof games }[] = [];
  for (const g of games) {
    const conf = view.seedLabel.size ? view.conferenceOf.get(view.seeds[g.home! - 1] ?? "") : undefined;
    const label = conf ? `${conf} · ${roundName}` : roundName;
    const grp = gameGroups.find((x) => x.label === label);
    if (grp) grp.games.push(g);
    else gameGroups.push({ label, games: [g] });
  }
  const hasOdds = view.odds.odds.size > 0;
  const bubble = view.playoffsStarted ? [] : view.standings.filter((r) => !view.seedOf.has(r.team.id) && view.clinch.get(r.team.id)?.playoffs !== "eliminated").slice(0, 3);
  const lite = (t: (typeof view.standings)[number]["team"]): RankRowTeam => ({ id: t.id, name: t.name, abbrev: t.abbrev, logoUrl: t.logoUrl, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor });
  const line = (seed: number) => {
    const r = teamAt(seed);
    if (!r) return null;
    const o = view.odds.odds.get(r.team.id);
    return (
      <PictureLine
        key={seed}
        seedText={view.seedLabel.get(r.team.id) ?? String(seed)}
        team={lite(r.team)}
        mine={r.team.id === myTeamId}
        record={rec(r.wins, r.losses, r.ties)}
        odds={hasOdds ? fmtProb(o?.champPct ?? 0) : null}
        oddsTitle="Title chance"
      />
    );
  };
  const col = (label: string) => (hasOdds ? <span className="font-label text-label uppercase">{label}</span> : undefined);
  const heading = title ?? (view.playoffsStarted ? "Final Seeds" : "If the Season Ended Today");
  return (
    <section aria-labelledby="playoff-picture">
      <SectionHeader
        id="playoff-picture"
        title={heading}
        action={<MoreLink href="/playoffs">Bracket</MoreLink>}
        info={hasOdds ? <p>Seeded teams show their chance to win the title; teams in the hunt show their chance to make the playoffs.</p> : undefined}
        infoTitle={heading}
        className="mb-2"
      />
      {!view.seeds.length ? (
        <p className="text-footnote text-muted">Seeds appear once games have been played.</p>
      ) : (
        <div className="space-y-3">
          {byes.length > 0 && (
            <SectionBar title="First-Round Bye" value={col("Title")} sticky={false} as="h3">
              <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                {byes.map((s) => (
                  <li key={s}>{line(s)}</li>
                ))}
              </ul>
            </SectionBar>
          )}
          {gameGroups.map((grp) => (
            <SectionBar key={grp.label} title={grp.label} value={col("Title")} sticky={false} as="h3">
              <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                {grp.games.map((g) => (
                  <li key={g.slot} className="py-1">
                    {line(g.home!)}
                    {line(g.away!)}
                  </li>
                ))}
              </ul>
            </SectionBar>
          ))}
          {bubble.length > 0 && (
            <SectionBar title="In the Hunt" value={col("Playoffs")} sticky={false} as="h3">
              <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                {bubble.map((r) => (
                  <li key={r.team.id}>
                    <PictureLine
                      seedText=""
                      team={lite(r.team)}
                      mine={r.team.id === myTeamId}
                      record={rec(r.wins, r.losses, r.ties)}
                      odds={hasOdds ? fmtProb(view.odds.odds.get(r.team.id)?.playoffPct) : null}
                      oddsTitle="Playoff chance"
                    />
                  </li>
                ))}
              </ul>
            </SectionBar>
          )}
        </div>
      )}
    </section>
  );
}
