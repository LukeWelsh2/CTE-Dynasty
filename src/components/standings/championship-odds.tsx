/**
 * Championship Odds (bracket-spec §5; REF/56, 56b): every team's chance to win the title as fair odds (`formatOdds`,
 * ODDS_STYLE in @/lib/playoffs/odds-format) and as a percent, the Standings odds-row grammar — logo 40, name (+ YOU,
 * or the gold trophy for the champion), a sub-line ("FAVORITE · 2 seed · ▲ from +1150", "6 seed · 6–5 · ▼ from +570"),
 * then ODDS · TITLE columns. Alive teams by chance; the knocked-out teams under a grey "Eliminated" bar. Once the title
 * is decided the main list is the final four in finish order. The ⓘ says what the numbers mean and that they're just
 * for fun (no sportsbook names, no bet wording).
 *
 * Also: LastPlaceOdds (the Toilet Bowl segment) — who finishes last, by the same rules.
 *
 * Exports (frozen for the hub / standings packages):
 *   championshipRows(input: ChampRowsInput): { main: ChampRow[]; out: ChampRow[] }   (pure)
 *   ChampionshipOdds({ main, out, asOf, info?, style?, id? })
 *   LastPlaceOdds({ rows, trophyName, info, asOf?, style? })
 */
import Link from "next/link";
import { TeamLogo } from "@/components/ui/core";
import { SectionBar, YouTag } from "@/components/ui/fantasy";
import { SectionHeader } from "@/components/ui/viz";
import { Icon } from "@/components/ui/icons";
import { formatOdds, ODDS_STYLE, oddsLabel, oddsMove, oddsWords, pctText, type OddsStyle } from "@/lib/playoffs/odds-format";
import type { BracketGameView, BracketSide, PlayoffsView } from "@/lib/playoffs/view";
import { cn, ordinal } from "@/lib/utils";

export interface ChampTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

export interface ChampRow {
  team: ChampTeam;
  /** chance to win the title (0–1) */
  p: number;
  /** the chance in the run before (▲ ▼), null when there was none */
  prev: number | null;
  mine: boolean;
  champion: boolean;
  /** knocked out (the Eliminated group) */
  out: boolean;
  /** the one tag: FAVORITE (grey) or a clinch tag (green) */
  tag: "favorite" | "clinched" | "bye" | "division" | null;
  /** "2 seed" · "7th place" */
  where: string;
  /** "8–3" */
  record: string;
  /** finish / exit words: "Runner-up", "Lost in the Quarterfinals", "Missed the playoffs", "Eliminated" */
  lead: string | null;
}

export interface ChampRowsInput {
  teams: readonly ChampTeam[];
  /** title chance by team id (the latest odds snapshot) */
  odds: ReadonlyMap<string, number>;
  prev: ReadonlyMap<string, number>;
  myTeamId: string | null;
  /** seed shown in the sub-line (today's seed before the bracket is set; the bracket seed after) */
  seedOf: ReadonlyMap<string, number | null>;
  rankOf: ReadonlyMap<string, number>;
  recordOf: ReadonlyMap<string, string>;
  /** clinch marker by team id (x / y / z / e) */
  markerOf: ReadonlyMap<string, string | null>;
  /** knocked out of the title race and why ("Lost in the Quarterfinals", "Missed the playoffs", "Eliminated") */
  exitOf: ReadonlyMap<string, string>;
  /** the decided finish (champion first) once the title is decided: [teamId, words] */
  finish: readonly [string, string | null][] | null;
  championId: string | null;
  /** the championship round's name for the champion's line ("Championship") */
  finalName: string;
}

const join = (...a: (string | null | undefined | false)[]) => a.filter(Boolean).join(" · ");

type ViewLike = Pick<PlayoffsView, "mode" | "brackets" | "third" | "champion" | "stored">;

const loserOf = (g: BracketGameView | null | undefined): BracketSide | null => (g && g.status === "FINAL" ? (g.home.lost ? g.home : g.away.lost ? g.away : null) : null);
const winnerOf = (g: BracketGameView | null | undefined): BracketSide | null => (g && g.status === "FINAL" ? (g.home.won ? g.home : g.away.won ? g.away : null) : null);

/**
 * Who is out of the title race and why: before the bracket is set, the teams the standings eliminate ("Eliminated");
 * once it is set, the teams outside it ("Missed the playoffs") and each championship-bracket loser ("Lost in the
 * Quarterfinals").
 */
export function titleExits(view: ViewLike, eliminated: ReadonlySet<string>, allTeamIds: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  if (view.mode === "PROJECTED") {
    for (const id of eliminated) out.set(id, "Eliminated");
    return out;
  }
  const inBracket = new Set(view.stored.winners.map((e) => e.teamId));
  for (const id of allTeamIds) if (!inBracket.has(id)) out.set(id, "Missed the playoffs");
  const w = view.brackets.find((b) => b.kind === "WINNERS");
  for (const rd of w?.rounds ?? []) {
    for (const g of rd.games) {
      const l = loserOf(g);
      if (l?.team) out.set(l.team.id, `Lost in the ${rd.heading}`);
    }
  }
  return out;
}

/** The final four in finish order once the championship is decided: [teamId, words] (the champion's words null). */
export function titleFinish(view: ViewLike, seedOf: ReadonlyMap<string, number | null>): [string, string | null][] | null {
  const w = view.brackets.find((b) => b.kind === "WINNERS");
  if (!w || !view.champion) return null;
  const finalRound = w.rounds[w.rounds.length - 1];
  const fin = finalRound?.games.find((g) => !g.bye);
  const out: [string, string | null][] = [[view.champion.id, null]];
  const runner = loserOf(fin);
  if (runner?.team) out.push([runner.team.id, "Runner-up"]);
  const third = view.third;
  const tw = winnerOf(third);
  const tl = loserOf(third);
  if (tw?.team && tl?.team) {
    out.push([tw.team.id, "Won the 3rd place game"], [tl.team.id, "Lost the 3rd place game"]);
  } else if (w.rounds.length > 1) {
    const semis = w.rounds[w.rounds.length - 2]!.games.map(loserOf).filter((x): x is BracketSide => !!x?.team);
    semis.sort((a, b) => (seedOf.get(a.team!.id) ?? 99) - (seedOf.get(b.team!.id) ?? 99)).forEach((s) => out.push([s.team!.id, "Lost in the Semifinals"]));
  }
  return out;
}

/** Rows for the list: the main group (alive by chance; or the final four once decided) and the Eliminated group. */
export function championshipRows(input: ChampRowsInput): { main: ChampRow[]; out: ChampRow[] } {
  const rows: ChampRow[] = input.teams.map((t) => {
    const p = input.odds.get(t.id) ?? 0;
    const seed = input.seedOf.get(t.id) ?? null;
    const rank = input.rankOf.get(t.id);
    const m = input.markerOf.get(t.id) ?? null;
    return {
      team: t,
      p: t.id === input.championId ? 1 : p,
      prev: input.prev.get(t.id) ?? null,
      mine: t.id === input.myTeamId,
      champion: t.id === input.championId,
      out: input.exitOf.has(t.id) && t.id !== input.championId,
      tag: m === "z" ? "bye" : m === "y" ? "division" : m === "x" ? "clinched" : null,
      where: seed ? `${seed} seed` : rank ? `${ordinal(rank)} place` : "",
      record: input.recordOf.get(t.id) ?? "",
      lead: input.exitOf.get(t.id) ?? null,
    };
  });
  const byId = new Map(rows.map((r) => [r.team.id, r]));
  const rankOf = (id: string) => input.rankOf.get(id) ?? 99;
  const seedOf = (id: string) => input.seedOf.get(id) ?? 99;
  if (input.finish && input.championId) {
    const ids = new Set(input.finish.map(([id]) => id));
    const main = input.finish.map(([id, words]) => ({ ...byId.get(id)!, out: false, lead: words })).filter((r) => r.team);
    const out = rows.filter((r) => !ids.has(r.team.id)).sort((a, b) => seedOf(a.team.id) - seedOf(b.team.id) || rankOf(a.team.id) - rankOf(b.team.id));
    return { main, out };
  }
  const alive = rows.filter((r) => !r.out).sort((a, b) => b.p - a.p || rankOf(a.team.id) - rankOf(b.team.id));
  const fav = alive[0] && alive[0].p > 0 ? alive[0] : null;
  if (fav) fav.tag = "favorite";
  const out = rows.filter((r) => r.out).sort((a, b) => seedOf(a.team.id) - seedOf(b.team.id) || rankOf(a.team.id) - rankOf(b.team.id));
  return { main: alive, out };
}

const FINISH_SHORT: Record<string, string> = {
  "Runner-up": "Runner-up",
  "Won the 3rd place game": "3rd place",
  "Lost the 3rd place game": "4th place",
  "Lost in the Semifinals": "Semifinalist",
};

const TAG_TEXT: Record<NonNullable<ChampRow["tag"]>, string> = { favorite: "Favorite", clinched: "Clinched", bye: "Bye clinched", division: "Division" };

function Tag({ tag }: { tag: NonNullable<ChampRow["tag"]> }) {
  return <span className={cn("font-label text-label uppercase", tag === "favorite" ? "text-muted" : "text-win")}>{TAG_TEXT[tag]}</span>;
}

function Move({ dir, from }: { dir: "up" | "down"; from: string }) {
  // the 8px ▲ / ▼ of bracket-spec §5.1, drawn (a glyph would need a hand-typed font size)
  return (
    <span className="whitespace-nowrap">
      <svg aria-hidden viewBox="0 0 8 8" className={cn("mr-0.5 inline-block h-2 w-2 align-[0px]", dir === "up" ? "text-win" : "text-loss")}>
        <path d={dir === "up" ? "M4 1 8 7H0z" : "M0 1h8L4 7z"} fill="currentColor" />
      </svg>
      from {from}
    </span>
  );
}

/** A label-over-value column: 48 wide and flush with the next one (bracket-spec §5.1), so every row keeps one column edge. */
function Col({ label, value, none, wide }: { label: string; value: string; none?: boolean; wide?: boolean }) {
  return (
    <span className={cn("flex shrink-0 flex-col items-end justify-center text-right", wide ? "min-w-14" : "w-12 max-[339px]:w-10")}>
      <span className="whitespace-nowrap font-label text-label uppercase text-muted">{label}</span>
      <span className={cn("numeral whitespace-nowrap text-headline", none ? "text-muted" : "text-ink")}>{value}</span>
    </span>
  );
}

function OddsRowView({ r, style, compareWhen }: { r: ChampRow; style: OddsStyle; compareWhen: string | null }) {
  const odds = r.champion ? formatOdds(1, style, { decided: "won" }) : formatOdds(r.p, style, { decided: r.out ? "out" : null });
  const title = r.champion ? "100%" : pctText(r.p, r.out ? "out" : null);
  const dash = odds === "—";
  const mv = !r.champion && !r.out ? oddsMove(r.p, r.prev, style) : null;
  const prevText = r.prev !== null ? formatOdds(r.prev, style) : "";
  let sub: React.ReactNode;
  // the final four once the title is decided: under 430 the whole group takes the short form together
  // ("Champion · 1 seed", "Runner-up · 6 seed", "3rd place · 4 seed", "4th place · 2 seed"; bracket-spec §5.1)
  const finishGroup = (long: string, short: string) => (
    <>
      <span className="max-[429px]:hidden">{long}</span>
      <span className="min-[430px]:hidden">{short}</span>
    </>
  );
  if (r.champion) sub = finishGroup(join("Won the Championship", r.where, r.record), join("Champion", r.where));
  else if (r.lead && !r.out) sub = finishGroup(join(r.lead, r.where, r.record), join(FINISH_SHORT[r.lead] ?? r.lead, r.where));
  else if (r.out) sub = join(r.lead ?? "Eliminated", r.record);
  else {
    const parts: React.ReactNode[] = [];
    if (r.tag) parts.push(<Tag key="t" tag={r.tag} />);
    if (r.where) parts.push(r.where);
    if (!r.tag && r.record) parts.push(r.record);
    if (mv === "up" || mv === "down") parts.push(<Move key="m" dir={mv} from={prevText} />);
    sub = parts.map((p, i) => (
      <span key={i}>
        {i > 0 && " · "}
        {p}
      </span>
    ));
  }
  const spokenTitle = title.replace("<", "under ").replace(">", "over ");
  const label = [
    `${r.team.name}${r.mine ? ", your team" : ""}: ${r.champion ? "champion" : style === "american" ? `${oddsWords(odds)}, ${spokenTitle} to win the title` : `${spokenTitle} to win the title`}`,
    r.tag === "favorite" && !r.champion && !r.out ? "the favorite" : null,
    r.lead ? r.lead.toLowerCase() : null,
    mv === "up" || mv === "down" ? `${mv} from ${style === "american" ? oddsWords(prevText) : prevText}${compareWhen ? ` ${compareWhen}` : ""}` : mv === "same" && compareWhen ? `unchanged since ${compareWhen.replace(/^after /, "")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <li>
      <Link
        href={`/teams/${r.team.id}`}
        aria-label={label}
        className="flex min-h-16 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
      >
        <TeamLogo team={r.team} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center">
            <span className="truncate text-headline text-ink">{r.team.name}</span>
            {r.champion && <Icon name="trophy" size={14} filled className="ml-1.5 shrink-0 text-gold" />}
            {r.mine && <YouTag />}
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted max-[339px]:whitespace-normal">{sub}</span>
        </span>
        <span className="flex shrink-0">
          {style === "american" && <Col label={oddsLabel(style)} value={odds} none={dash || r.out} wide={r.champion} />}
          <Col label="Title" value={title} none={(dash && style === "american") || r.out} />
        </span>
      </Link>
    </li>
  );
}

const LIST = "[&>li+li]:border-t [&>li+li]:border-line";

export function ChampionshipOdds({
  main,
  out,
  asOf,
  info,
  style = ODDS_STYLE,
  id = "odds",
  compareWhen = null,
}: {
  main: ChampRow[];
  out: ChampRow[];
  /** the bar's right value: "After Week 13" · "Live" */
  asOf: React.ReactNode;
  info?: React.ReactNode;
  style?: OddsStyle;
  id?: string;
  /** what ▲ ▼ compare with, for the spoken names ("after Week 12") */
  compareWhen?: string | null;
}) {
  if (!main.length && !out.length) return null;
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title="Championship Odds" action={asOf ?? undefined} info={info} infoTitle="About the odds" className="mb-0" />
      <ul className={LIST}>
        {main.map((r) => (
          <OddsRowView key={r.team.id} r={r} style={style} compareWhen={compareWhen} />
        ))}
      </ul>
      {out.length > 0 && (
        <div className="mt-4">
          <SectionBar title="Eliminated" value={`${out.length} ${out.length === 1 ? "team" : "teams"}`} sticky={false} as="h3">
            <ul className={LIST}>
              {out.map((r) => (
                <OddsRowView key={r.team.id} r={r} style={style} compareWhen={compareWhen} />
              ))}
            </ul>
          </SectionBar>
        </div>
      )}
    </section>
  );
}

/** The ⓘ text for Championship Odds. */
export function ChampionshipOddsInfo({ style = ODDS_STYLE, simulations, previousThrough, bracketMode }: { style?: OddsStyle; simulations: number | null; previousThrough: number | null; bracketMode: boolean }) {
  // the run's size when it is known; otherwise no number (never a guessed one)
  const sims = simulations ? `${simulations.toLocaleString("en-US")} simulations` : "simulations";
  return (
    <>
      {style === "american" ? (
        <p>
          <b>Title</b> is each team&apos;s chance to win the championship; <b>Odds</b> say the same thing the American way. <b>+250</b> is an underdog, about 2 in 7 (29%);{" "}
          <b>{"−"}125</b> is a favorite, about 5 in 9 (56%). The bigger the + number, the longer the shot; a {"−"} number is better than even. The odds are fair: nothing is added,
          so every team&apos;s chances add up to 100%.
        </p>
      ) : (
        <p>
          <b>Title</b> is each team&apos;s chance to win the championship. Every team&apos;s chances add up to 100%.
        </p>
      )}
      <p>
        They come from {sims} of {bracketMode ? "the rest of the bracket" : "the rest of the season and the bracket"}, updated daily
        {previousThrough ? `. ▲ ▼ compare with the odds after Week ${previousThrough}` : ""}. A dash means the team won the title in none of the simulations. Just for fun.
      </p>
    </>
  );
}

export interface LastPlaceRow {
  team: ChampTeam;
  p: number;
  mine: boolean;
  record: string;
  /** decided: this team finished last */
  last: boolean;
  decided: boolean;
}

/** Last Place Odds (the Toilet Bowl segment): who loses the toilet bowl and finishes last. */
export function LastPlaceOdds({ rows, trophyName, info, asOf }: { rows: LastPlaceRow[]; trophyName: string | null; info: React.ReactNode; asOf?: React.ReactNode }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="last-place">
      <SectionHeader id="last-place" title="Last Place Odds" action={asOf ?? trophyName ?? undefined} info={info} infoTitle="About last place" className="mb-0" />
      <ul className={LIST}>
        {rows.map((r) => {
          const v = r.decided ? (r.last ? "Last" : "—") : pctText(r.p);
          return (
            <li key={r.team.id}>
              <Link
                href={`/teams/${r.team.id}`}
                aria-label={`${r.team.name}${r.mine ? ", your team" : ""}: ${r.decided ? (r.last ? "finished last" : "safe") : `${v.replace("<", "under ").replace(">", "over ")} to finish last`}`}
                className="flex min-h-16 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
              >
                <TeamLogo team={r.team} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center">
                    <span className="truncate text-headline text-ink">{r.team.name}</span>
                    {r.mine && <YouTag />}
                  </span>
                  <span className="mt-0.5 block truncate text-footnote text-muted">{join(r.last && trophyName ? trophyName : null, r.record)}</span>
                </span>
                <Col label="Last" value={v} none={r.decided && !r.last} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
