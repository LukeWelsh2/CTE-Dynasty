// Roster Grid — "What does every roster look like, side by side?" (v4 sub-page): every team's players bucketed by
// position (IR and taxi as their own rows), starters first, with NFL team, injury letter, contract and season points
// in league scoring. Phones: team chips, then one team per swipe card (a bordered card per team, grey position bars
// inside). md+: one wide table, positions down a frozen first column, teams across. Team names carry the manager's
// first name in front (TeamName, docs/DESIGN.md §4.4), except a phone card whose sub-line already names the manager.
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, InfoButton, PageHeader, TeamLogo, TeamName, YouTag, chipClass } from "@/components/ui/core";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { TeamTabs } from "@/components/team/team-tabs";
import { shortName } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { loadRosterGrid, type GridPlayer, type GridTeam } from "@/lib/team/grid-data";
import { cn, fmtMoney, fmtPts } from "@/lib/utils";

export const metadata: Metadata = { title: "Roster Grid" };

const dash = (s: string) => s.replace(/(\d)-(\d)/g, "$1–$2");

export default async function RosterGridPage() {
  const ctx = await getLeagueContext();
  // the manager first names (the shell's map, cached per request) for the plain-text titles
  const [data, names] = await Promise.all([loadRosterGrid(ctx), loadManagerFirstNames(ctx.league.id)]);
  const capOn = ctx.settings.salaryCap.enabled;
  const sections = data.sections.filter((s) => s.max > 0 || s.key !== "OTHER");
  const label = (key: string, fallback: string) => (key === "TAXI" ? "Taxi Squad" : key === "IR" ? "Injured Reserve" : key === "OTHER" ? "Other" : fallback);

  return (
    <div>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            Roster Grid
            <InfoButton title="Reading the Roster Grid">
              <p>Every team&apos;s roster by position. IR and taxi players have their own rows.</p>
              <p>
                <b>Bold</b> names are in that team&apos;s starting lineup for Week {ctx.week}. Inside a position, starters come first, then players by season fantasy
                points in this league&apos;s scoring (the number on the right).
              </p>
              {capOn && <p>Under each name: NFL team, salary and contract years left.</p>}
              <p>A red letter is the injury designation (Q, D, O, IR).</p>
            </InfoButton>
          </span>
        }
        shortTitle="Roster Grid"
        subtitle={`${ctx.season} · Week ${ctx.week} · ${data.teams.length} teams${ctx.myTeam ? " · yours first" : ""}`}
      />
      {ctx.myTeam && <TeamTabs active="grid" keepers={ctx.settings.keepers.enabled} />}

      {data.teams.length === 0 ? (
        <EmptyState title="No Teams Yet">Rosters appear once the commissioner adds teams.</EmptyState>
      ) : (
        <>
          {/* phones: team chips + one roster per swipe */}
          <div className="md:hidden">
            <ScrollRow aria-label="Jump to a team" className="-mx-4 mb-3 scroll-px-4 gap-2 px-4">
              {data.teams.map((t) => (
                <a key={t.team.id} href={`#grid-${t.team.id}`} className={chipClass(false, "md", "gap-1.5")}>
                  <TeamLogo team={t.team} size={18} />
                  {t.team.abbrev}
                  {t.mine && <YouTag className="ml-0" />}
                </a>
              ))}
            </ScrollRow>
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 scroll-thin" aria-label="Rosters, one team per card">
              {data.teams.map((t) => (
                <section key={t.team.id} id={`grid-${t.team.id}`} aria-label={t.team.name} className={cn("card w-[86%] max-w-[380px] shrink-0 snap-start overflow-hidden", t.mine && "mine")}>
                  <TeamHead t={t} capOn={capOn} />
                  {sections.map((s) => {
                    const list = t.sections.get(s.key) ?? [];
                    if (!list.length && (s.key === "IR" || s.key === "TAXI")) return null;
                    return (
                      <div key={s.key}>
                        <h3 className="flex min-h-8 items-center justify-between gap-2 bg-sunken px-4 text-sbar text-ink">
                          <span>{label(s.key, s.label)}</span>
                          <span className="numeral text-footnote font-normal text-muted">{list.length}</span>
                        </h3>
                        {list.length ? (
                          <ul className="px-4">
                            {list.map((p) => (
                              <li key={p.id} className="border-b border-line py-1.5 last:border-b-0">
                                <PlayerLine p={p} capOn={capOn} />
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="px-4 py-1.5 text-footnote text-muted">None</p>
                        )}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          </div>

          {/* md+: positions down the side, teams across */}
          <div className="scroll-thin hidden overflow-x-auto md:block">
            <table className="tbl text-footnote">
              <thead>
                <tr>
                  <th className="tbl-sticky !z-20 w-16">Pos</th>
                  {data.teams.map((t) => (
                    <th key={t.team.id} className="min-w-[188px] align-bottom normal-case tracking-normal">
                      <Link href={t.mine ? "/team" : `/teams/${t.team.id}`} className="flex items-center gap-2 hover:underline" title={teamLabel(t.team.name, names[t.team.id])}>
                        <TeamLogo team={t.team} size={24} />
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-baseline font-sans text-footnote font-bold text-ink">
                            <TeamName team={t.team} />
                            {t.mine && <YouTag />}
                          </span>
                          <span className="block font-sans text-footnote font-normal text-muted">
                            {dash(t.record)} · {t.size} players{t.capRoom !== null ? ` · ${fmtMoney(t.capRoom)} room` : ""}
                          </span>
                        </span>
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sections.map((s) => (
                  <tr key={s.key}>
                    <td className="tbl-sticky !align-top">
                      {s.key === "IR" || s.key === "TAXI" || s.key === "OTHER" ? <span className="font-label text-label uppercase text-muted">{s.key === "TAXI" ? "Taxi" : s.label}</span> : <PosPill pos={s.key} />}
                    </td>
                    {data.teams.map((t) => {
                      const list = t.sections.get(s.key) ?? [];
                      return (
                        <td key={t.team.id} className="!align-top">
                          {list.length ? (
                            <ul className="space-y-1">
                              {list.map((p) => (
                                <li key={p.id}>
                                  <PlayerLine p={p} capOn={capOn} />
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function TeamHead({ t, capOn }: { t: GridTeam; capOn: boolean }) {
  return (
    <Link href={t.mine ? "/team" : `/teams/${t.team.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors duration-press active:bg-pressed">
      <TeamLogo team={t.team} size={36} />
      <span className="min-w-0">
        <span className="flex min-w-0 items-baseline">
          {/* the sub-line starts with the manager when the team has one: then no first name in front (DESIGN.md §4.4) */}
          <TeamName team={t.team} manager={t.owner ? null : undefined} className="text-headline-lg text-ink" />
          {t.mine && <YouTag />}
        </span>
        <span className="block truncate text-footnote text-muted">
          {[t.owner, dash(t.record), `${t.size} players`, capOn && t.capRoom !== null ? `${fmtMoney(t.capRoom)} room` : null].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
  );
}

function PlayerLine({ p, capOn }: { p: GridPlayer; capOn: boolean }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <Link href={`/players/${p.id}`} title={`${p.fullName}${p.starter ? " · starting" : ""}`} className={cn("truncate text-callout hover:underline", p.starter ? "font-bold text-ink" : "font-normal text-ink")}>
            {shortName(p.fullName, p.position)}
          </Link>
          <InjuryLetter status={p.injury} />
        </div>
        <div className="truncate text-footnote text-muted">
          {(p.status === "IR" || p.status === "TAXI") && `${p.position} · `}
          {p.position === "DEF" ? "DEF" : (p.nflTeam ?? "FA")}
          {capOn ? ` · ${fmtMoney(p.salary)} · ${p.years} yr${p.years === 1 ? "" : "s"}` : ""}
        </div>
      </div>
      <span className="numeral shrink-0 pt-0.5 text-footnote text-muted" title="Season fantasy points">
        {fmtPts(p.seasonPts, 1)}
      </span>
    </div>
  );
}
