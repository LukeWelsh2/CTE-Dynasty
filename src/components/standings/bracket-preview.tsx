/**
 * The League hub's Playoff Bracket pieces (bracket-spec §1; for S3-A). Server component + loader; no client code.
 *
 * Frozen exports:
 *   loadBracketPreview(ctx: LeagueContext): Promise<BracketPreviewData | null>   — null when the league has < 2 teams
 *   BracketPreview({ data, show? })   show: ("card" | "odds")[] (default both)
 *     - "card": a ButtonCard "Playoff Bracket" → /playoffs with the trailing value (bracketHubValue): "Week 15",
 *        a live dot + "Quarterfinals · Live", or the gold trophy + the champion's abbreviation
 *     - "odds": "Title Odds" — three grey tiles (abbreviation over the odds and the chance) for the top three, or once
 *        the title is decided "Playoff Results" (Champion · Runner-up · 3rd Place); a "Bracket" link
 *   BracketHubValueText({ value })   the trailing value alone (for a hub card the hub draws itself)
 *   hubViewOf(view: PlayoffsView): HubViewLike   → pass to bracketHubValue (@/lib/playoffs/structure)
 *   bracketHubValue is re-exported from here for convenience.
 */
import Link from "next/link";
import { ButtonCard } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import type { LeagueContext } from "@/lib/league";
import { formatOdds, ODDS_STYLE, oddsWords, pctText } from "@/lib/playoffs/odds-format";
import { bracketHubValue, type BracketHubValue, type HubViewLike } from "@/lib/playoffs/structure";
import { loadOdds, loadPlayoffsView, type PlayoffsView } from "@/lib/playoffs/view";
import { cn } from "@/lib/utils";

export { bracketHubValue };

export interface PreviewTeam {
  id: string;
  name: string;
  abbrev: string;
}

export interface BracketPreviewData {
  hub: BracketHubValue;
  /** top three title chances (alive, with a price), best first */
  odds: { team: PreviewTeam; p: number; mine: boolean }[];
  /** once the title is decided */
  results: { label: "Champion" | "Runner-up" | "3rd Place"; team: PreviewTeam; mine: boolean }[] | null;
}

/** The structural view bracketHubValue / bracketStateLine read, from the page's PlayoffsView. */
export function hubViewOf(view: Pick<PlayoffsView, "mode" | "champion" | "schedule" | "brackets" | "third">): HubViewLike {
  const w = view.brackets.find((b) => b.kind === "WINNERS");
  return {
    mode: view.mode,
    champion: view.champion ? { abbrev: view.champion.abbrev, name: view.champion.name } : null,
    schedule: { firstWeek: view.schedule.firstWeek },
    rounds: (w?.rounds ?? []).map((r) => ({ heading: r.heading, weeks: r.weeks, games: r.games.filter((g) => !(r === w!.rounds[w!.rounds.length - 1] && g.slot > 1)) })),
    third: view.third ? { status: view.third.status } : null,
  };
}

export async function loadBracketPreview(ctx: LeagueContext): Promise<BracketPreviewData | null> {
  const odds = await loadOdds(ctx.league.id, ctx.season);
  const view = await loadPlayoffsView(ctx, odds);
  if (!view) return null;
  const myId = ctx.myTeam?.id ?? null;
  const team = (id: string): PreviewTeam | null => {
    const t = view.teams.get(id);
    return t ? { id: t.id, name: t.name, abbrev: t.abbrev } : null;
  };
  let results: BracketPreviewData["results"] = null;
  if (view.champion) {
    const w = view.brackets.find((b) => b.kind === "WINNERS")!;
    const fin = w.rounds[w.rounds.length - 1]?.games.find((g) => !g.bye);
    const runner = fin && fin.status === "FINAL" ? (fin.home.lost ? fin.home : fin.away.lost ? fin.away : null) : null;
    const third = view.third && view.third.status === "FINAL" ? (view.third.home.won ? view.third.home : view.third.away.won ? view.third.away : null) : null;
    results = [
      { label: "Champion" as const, id: view.champion.id },
      ...(runner?.team ? [{ label: "Runner-up" as const, id: runner.team.id }] : []),
      ...(third?.team ? [{ label: "3rd Place" as const, id: third.team.id }] : []),
    ].flatMap((r) => {
      const t = team(r.id);
      return t ? [{ label: r.label, team: t, mine: r.id === myId }] : [];
    });
  }
  const top = [...odds.odds.values()]
    .filter((o) => o.champPct > 0 && o.clinch?.playoffs !== "eliminated")
    .sort((a, b) => b.champPct - a.champPct)
    .slice(0, 3)
    .flatMap((o) => {
      const t = team(o.teamId);
      return t ? [{ team: t, p: o.champPct, mine: o.teamId === myId }] : [];
    });
  return { hub: bracketHubValue(hubViewOf(view)), odds: top, results };
}

/** The hub card's trailing value: "Week 15" · ● "Quarterfinals · Live" · 🏆 "TA" (the trophy is the gold glyph). */
export function BracketHubValueText({ value, className }: { value: BracketHubValue; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)} aria-label={value.label}>
      {value.kind === "live" && <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-live-dot" />}
      {value.kind === "champion" && <Icon name="trophy" size={14} filled className="shrink-0 text-gold" />}
      <span aria-hidden className="truncate">
        <span className="max-[374px]:hidden">{value.text}</span>
        <span className="hidden max-[374px]:inline">{value.short}</span>
      </span>
    </span>
  );
}

function Tiles({ items, label }: { items: { key: string; label: React.ReactNode; value: React.ReactNode; aria: string; mine: boolean }[]; label: string }) {
  return (
    <div role="list" aria-label={label} className="grid grid-cols-3 gap-1">
      {items.map((it) => (
        <div key={it.key} role="listitem" aria-label={it.aria} className="flex h-14 min-w-0 flex-col items-center justify-center rounded-chip bg-sunken px-1 text-center first:rounded-l-bcard last:rounded-r-bcard">
          <span aria-hidden className={cn("flex min-w-0 items-center gap-1 truncate font-label text-label uppercase", it.mine ? "text-brand-600 dark:text-brand-400" : "text-muted")}>
            {it.label}
          </span>
          <span aria-hidden className={cn("numeral truncate text-title-2", it.mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>
            {it.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function BracketPreview({ data, show = ["card", "odds"] }: { data: BracketPreviewData; show?: ("card" | "odds")[] }) {
  const style = ODDS_STYLE;
  // Title Odds → "All Odds" (the bracket page's Championship Odds, #odds); Playoff Results → "Bracket"
  const head = (title: string, link: { href: string; label: string }) => (
    <div className="mb-2 flex min-h-6 items-center justify-between gap-3">
      <h2 className="truncate text-title-2 text-ink">{title}</h2>
      <Link href={link.href} className="-my-2.5 inline-flex min-h-11 shrink-0 items-center text-callout text-brand-600 hover:underline dark:text-brand-400">
        {link.label}
      </Link>
    </div>
  );
  return (
    <div className="space-y-4">
      {show.includes("card") && <ButtonCard href="/playoffs" title="Playoff Bracket" detail={<BracketHubValueText value={data.hub} />} />}
      {show.includes("odds") && data.results && data.results.length > 0 && (
        <section>
          {head("Playoff Results", { href: "/playoffs", label: "Bracket" })}
          <Tiles
            label="Playoff results"
            items={data.results.map((r) => ({
              key: r.label,
              label: (
                <>
                  {r.label === "Champion" && <Icon name="trophy" size={12} filled className="shrink-0 text-gold" />}
                  {r.label}
                </>
              ),
              value: r.team.abbrev,
              aria: `${r.label}: ${r.team.name}`,
              mine: r.mine,
            }))}
          />
        </section>
      )}
      {show.includes("odds") && !data.results && data.odds.length > 0 && (
        <section>
          {head("Title Odds", { href: "/playoffs#odds", label: "All Odds" })}
          <Tiles
            label="Shortest title odds"
            items={data.odds.map((o) => {
              const text = formatOdds(o.p, style);
              return {
                key: o.team.id,
                label: o.team.abbrev,
                value: (
                  <>
                    {text}
                    {style === "american" && <small className="ml-1 text-footnote text-muted">{pctText(o.p)}</small>}
                  </>
                ),
                aria: `${o.team.name}${o.mine ? ", your team" : ""}: ${style === "american" ? `${oddsWords(text)}, ` : ""}${pctText(o.p).replace("<", "under ").replace(">", "over ")} to win the title`,
                mine: o.mine,
              };
            })}
          />
        </section>
      )}
    </div>
  );
}
