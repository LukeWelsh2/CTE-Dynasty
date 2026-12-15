/**
 * The playoff picture pieces (server components, no client code).
 *
 * Exports (props frozen for the League hub, S3-A):
 *   standingsHubValue(rows, myTeamId): string | null                                                        (pure)
 *     rows: { team: { id }, rank, wins, losses, ties }[] (StandingsView.standings) → "6th · 6–5"; null without a team
 *   playoffRaceRows(view: RaceView, myTeamId): RaceRow[]                                                    (pure)
 *     seeds 1..N (settings.playoffs through view.schedule.plan) and then the first team out (`out: true`)
 *   PlayoffRace({ view, myTeamId, href?, linkLabel?, id?, title? })
 *     REF 51 / lt-spec §4.5: SectionHeader "Playoff Race" (ⓘ, "Standings" link) over flat rows — seed · disc ·
 *     name (+ YOU) · "Bye seed" / "QF vs ABC" / clinch tag · streak — RECORD and TITLE columns (GB when no odds have
 *     been run), the Playoff Line (CutLine) and the first team out ("1 game out"). `view` is loadStandingsView(ctx)
 *     (@/lib/playoffs/view); `href` defaults to "/standings", `linkLabel` to "Standings".
 *   playoffPathText(view, myTeamId, reseed): string | null                                                  (pure)
 *     the viewer's way through the bracket if the season ended today ("a bye, then the 4/5 winner"), for the
 *     /standings pointer to the bracket (the bracket is the one "if the season ended today" view, I-070)
 */
import { MoreLink } from "@/components/ui/core";
import { SectionHeader } from "@/components/ui/viz";
import type { Marker } from "@/lib/sim/clinch";
import { roundHeading, roundPairings, type Pairing } from "@/lib/playoffs/structure";
import type { StandingsView } from "@/lib/playoffs/view";
import { cn, ordinal, record } from "@/lib/utils";
import { ClinchTag, fmtProb, NumCol, RankRow, type RankRowTeam } from "./bits";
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
  return me ? `${ordinal(me.rank)} · ${record(me.wins, me.losses, me.ties)}` : null;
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
      record: record(r.wins, r.losses, r.ties),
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
      record: record(first.wins, first.losses, first.ties),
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

// ───────── the viewer's path (the /standings pointer to the bracket) ─────────

export type PathView = Pick<StandingsView, "standings" | "seeds" | "seedOf" | "seedLabel" | "schedule" | "clinch">;

/**
 * The viewer's way through the championship bracket if the season ended today, in sentence case: "a bye, then the 4/5
 * winner" (with reseeding: "a bye, then the lowest seed left"), "Quarterfinals vs ABC, the 5th seed", "1½ games out
 * of a playoff spot", "out of the playoff race". Null without a team in the table or a bracket of two or more.
 */
export function playoffPathText(view: PathView, myTeamId: string | null, reseed: boolean): string | null {
  if (!myTeamId) return null;
  const plan = view.schedule.plan;
  const N = plan.teams;
  const byId = new Map(view.standings.map((r) => [r.team.id, r]));
  const me = byId.get(myTeamId);
  if (!me || N < 2 || !view.seeds.length) return null;
  const seed = view.seedOf.get(myTeamId) ?? null;
  const labelOf = (s: number) => {
    const id = view.seeds[s - 1];
    return (id && view.seedLabel.get(id)) || String(s);
  };
  if (seed === null || seed > N) {
    if (view.clinch.get(myTeamId)?.playoffs === "eliminated") return "out of the playoff race";
    const last = byId.get(view.seeds[Math.min(N, view.seeds.length) - 1] ?? "");
    if (!last) return null;
    const gb = (last.wins - me.wins + (me.losses - last.losses)) / 2;
    // level with the last seed: out on a tiebreaker; ahead of it: a division (or points) place took the spot
    return gb > 0 ? `${gamesOutText(gb)} of a playoff spot` : gb === 0 ? "out of a playoff spot on a tiebreaker" : "outside the playoff spots today";
  }
  const r1 = roundPairings(plan, 1, false, new Map()) ?? [];
  const p = r1.find((x) => x.home === seed || x.away === seed);
  if (!p) return null;
  if (p.home === null || p.away === null) {
    if (reseed) return "a bye, then the lowest seed left";
    const q = r1.find((x) => x.slot === (p.slot % 2 === 1 ? p.slot + 1 : p.slot - 1));
    if (q && q.home !== null && q.away !== null) return `a bye, then the ${labelOf(q.home)}/${labelOf(q.away)} winner`;
    return "a first-round bye";
  }
  const opp = p.home === seed ? p.away : p.home;
  const oppRow = byId.get(view.seeds[opp - 1] ?? "");
  const oppLabel = view.seedLabel.get(view.seeds[opp - 1] ?? "");
  const oppSeed = oppLabel ? `${oppLabel} seed` : `${ordinal(opp)} seed`;
  const round = roundHeading(1, plan.rounds);
  return oppRow ? `${round} vs ${oppRow.team.abbrev}, the ${oppSeed}` : `${round} vs the ${oppSeed}`;
}
