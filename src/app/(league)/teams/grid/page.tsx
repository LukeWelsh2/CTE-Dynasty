// Roster grid — "What does every roster look like, side by side?" Every team's players bucketed by position (IR and
// taxi as their own rows), starters first, with NFL team, injury letter, contract and season points in league scoring.
// md+: one wide table (positions down the side, frozen; teams across). Phones: one team per swipe (scroll-snap) with
// team chips to jump straight to a roster.
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, InfoButton, PageHeader, TeamLogo, chipClass } from "@/components/ui/core";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { ScrollRow } from "@/components/ui/scroll-row";
import { TeamTabs } from "@/components/team/team-tabs";
import { shortName } from "@/components/players/research-bits";
import { getLeagueContext } from "@/lib/league";
import { loadRosterGrid, type GridPlayer, type GridTeam } from "@/lib/team/grid-data";
import { cn, fmtMoney, fmtPts } from "@/lib/utils";

export const metadata: Metadata = { title: "Roster Grid" };

export default async function RosterGridPage() {
  const ctx = await getLeagueContext();
  const data = await loadRosterGrid(ctx);
  const capOn = ctx.settings.salaryCap.enabled;
  const sections = data.sections.filter((s) => s.max > 0 || s.key !== "OTHER");

  return (
    <div>
      {ctx.myTeam && <TeamTabs active="grid" keepers={ctx.settings.keepers.enabled} />}
      <PageHeader
        kicker={`${ctx.season} · Week ${ctx.week}`}
        title={
          <span className="inline-flex items-center gap-1.5">
            Roster grid
            <InfoButton title="Reading the roster grid" size={18}>
              <p>Every team&apos;s roster by position. IR and taxi players have their own rows.</p>
              <p>
                <b>Bold</b> names are in that team&apos;s starting lineup for week {ctx.week}. Inside a position, starters come first, then players by
                season fantasy points in this league&apos;s scoring (the number on the right).
              </p>
              {capOn && <p>Under each name: NFL team, salary and contract years left.</p>}
              <p>A red letter is the injury designation (Q, D, O, IR).</p>
            </InfoButton>
          </span>
        }
        subtitle={`${data.teams.length} teams${ctx.myTeam ? " · yours first" : ""}`}
      />

      {data.teams.length === 0 ? (
        <EmptyState title="No teams yet">Rosters appear once the commissioner adds teams.</EmptyState>
      ) : (
        <>
          {/* phones: team chips + one roster per swipe */}
          <div className="md:hidden">
            <ScrollRow aria-label="Jump to a team" className="-mx-4 mb-3 scroll-px-4 gap-2 px-4">
              {data.teams.map((t) => (
                <a key={t.team.id} href={`#grid-${t.team.id}`} className={chipClass(false, "md", cn("gap-1.5", t.mine && "text-brand-600 dark:text-brand-400"))}>
                  <TeamLogo team={t.team} size={18} />
                  {t.team.abbrev}
                </a>
              ))}
            </ScrollRow>
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 scroll-thin">
              {data.teams.map((t) => (
                <section key={t.team.id} id={`grid-${t.team.id}`} className={cn("card w-[86%] max-w-[380px] shrink-0 snap-start overflow-hidden", t.mine && "mine")}>
                  <TeamHead t={t} capOn={capOn} />
                  {sections.map((s) => {
                    const list = t.sections.get(s.key) ?? [];
                    if (!list.length && (s.key === "IR" || s.key === "TAXI")) return null;
                    return (
                      <div key={s.key} className="border-t border-line/70">
                        <h3 className="eyebrow flex items-center justify-between bg-sunken/60 px-4 py-1.5">
                          <span>{s.label}</span>
                          <span className="numeral">{list.length}</span>
                        </h3>
                        {list.length ? (
                          <ul className="divide-y divide-line/50 px-4">
                            {list.map((p) => (
                              <li key={p.id} className="py-1.5">
                                <PlayerLine p={p} capOn={capOn} />
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="px-4 py-1.5 text-footnote text-muted">—</p>
                        )}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          </div>

          {/* md+: positions down the side, teams across */}
          <div className="card scroll-thin hidden overflow-x-auto md:block">
            <table className="tbl text-footnote">
              <thead>
                <tr>
                  <th className="tbl-sticky !z-20 w-16">Pos</th>
                  {data.teams.map((t) => (
                    <th key={t.team.id} className={cn("min-w-[188px] align-bottom normal-case tracking-normal", t.mine && "text-brand-600 dark:text-brand-400")}>
                      <Link href={t.mine ? "/team" : `/teams/${t.team.id}`} className="flex items-center gap-2 hover:underline" title={t.team.name}>
                        <TeamLogo team={t.team} size={24} />
                        <span className="min-w-0">
                          <span className={cn("block truncate text-footnote font-bold", t.mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>{t.team.name}</span>
                          <span className="block text-footnote font-medium text-muted">
                            {t.record} · {t.size} pl{t.capRoom !== null ? ` · ${fmtMoney(t.capRoom)} room` : ""}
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
                      {s.key === "IR" || s.key === "TAXI" || s.key === "OTHER" ? <span className="text-footnote font-bold uppercase text-muted">{s.label}</span> : <PosPill pos={s.key} />}
                    </td>
                    {data.teams.map((t) => {
                      const list = t.sections.get(s.key) ?? [];
                      return (
                        <td key={t.team.id} className={cn("!align-top", t.mine && "bg-brand-600/[0.04] dark:bg-brand-400/[0.07]")}>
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
    <Link href={t.mine ? "/team" : `/teams/${t.team.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/70">
      <TeamLogo team={t.team} size={36} round />
      <span className="min-w-0">
        <span className={cn("block truncate text-headline-lg", t.mine ? "text-brand-600 dark:text-brand-400" : "text-ink")}>{t.team.name}</span>
        <span className="block truncate text-footnote text-muted">
          {[t.owner, t.record, `${t.size} players`, capOn && t.capRoom !== null ? `${fmtMoney(t.capRoom)} room` : null].filter(Boolean).join(" · ")}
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
          <Link href={`/players/${p.id}`} title={`${p.fullName}${p.starter ? " · starting" : ""}`} className={cn("truncate leading-5 hover:underline", p.starter ? "font-bold text-ink" : "font-medium text-ink")}>
            {shortName(p.fullName, p.position)}
          </Link>
          <InjuryLetter status={p.injury} className="text-footnote" />
        </div>
        <div className="truncate text-footnote leading-4 text-muted">
          {(p.status === "IR" || p.status === "TAXI") && `${p.position} · `}
          {p.position === "DEF" ? "DEF" : (p.nflTeam ?? "FA")}
          {capOn ? ` · ${fmtMoney(p.salary)} · ${p.years}y` : ""}
        </div>
      </div>
      <span className="numeral shrink-0 pt-0.5 text-footnote text-muted" title="Season fantasy points">
        {fmtPts(p.seasonPts, 1)}
      </span>
    </div>
  );
}
