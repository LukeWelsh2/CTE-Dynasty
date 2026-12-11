// Research › Injuries: two segments over today's loaders.
//   Injury Report (default; src/lib/players/injuries.ts): "Which of my players are hurt?" Pills Players · Position, the
//     KPI strip (my injured starters, my injured players, league starters, rostered), the lineup alert, then one bar per
//     designation group (Out, IR / PUP, Doubtful, Questionable, Other): phones get player rows (owner lead, designation
//     · body part · practice, the latest note under it), md+ the full table.
//   Out & Questionable (?view=inactives; src/lib/players/inactives.ts): "Which starters won't play this week?"
//     Pills Players · Position · Group By · Designations, the KPI strip, the alert, then one bar per NFL game (kickoff
//     order) or team, each row with its owner and, for a starter, the lineup slot he fills (the lineup risk).
// Query params keep their names (scope, pos; with view=inactives also by and level), so /injuries and
// /players/inactives redirect here unchanged. Where the data comes from sits in each ⓘ.
import type { Metadata } from "next";
import Link from "next/link";
import { OwnerTag, PracticeTag } from "@/components/players/tags";
import { PlayerCardButton } from "@/components/players/player-card";
import { BarCount, MetaLine, NoMatchRow, ResearchBar, ResearchBody } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { InjuryItem } from "@/components/research/injury-row";
import { LoadFailed } from "@/components/research/load-failed";
import { choicePill, positionPill, whoPill } from "@/components/research/pill-defs";
import { Alert, Badge, InjuryTag, NflLogo, PlayerHeadshot, SegmentedLinks, SummaryStrip, TeamName } from "@/components/ui/core";
import { PosPill } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { teamLabel } from "@/lib/manager-label";
import { fmtCalendarDate, fmtDateTime, fmtKickoff, fmtWeekdayTime } from "@/lib/players/format";
import { inactivesHref, loadInactives, parseInactiveFilters, type InactiveFilters, type InactiveRow, type InactiveSection } from "@/lib/players/inactives";
import { injuriesHref, loadInjuryReport, parseInjuryFilters, type InjuryFilters, type InjuryRow } from "@/lib/players/injuries";
import { INJURY_GROUPS, injurySeverity, positionFilterOptions, type InjuryGroup, type PlayerRowData } from "@/lib/players/logic";
import { lastJobFinished } from "@/lib/players/news";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { cn, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Injuries · Research" };

type Ctx = Awaited<ReturnType<typeof getLeagueContext>>;
type Sp = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Designation groups as section-bar titles (Title Case, written out) */
const GROUP_TITLE: Record<InjuryGroup, string> = {
  OUT: "Out",
  IR: "Injured Reserve / PUP",
  DOUBTFUL: "Doubtful",
  QUESTIONABLE: "Questionable",
  OTHER: "Other Designations",
};

/** The injury positions: the league's fantasy positions without Flex and team defenses (they have no report). */
const INJURY_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DL", "LB", "DB"];

export default async function ResearchInjuriesPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const view = first(sp.view) === "inactives" ? "inactives" : "report";
  return (
    <>
      <SegmentedLinks
        options={[
          { key: "report", label: "Injury Report", href: "/research/injuries" },
          {
            key: "inactives",
            label: "Out & Questionable",
            href: "/research/injuries?view=inactives",
          },
        ]}
        active={view}
        full
        ariaLabel="Injuries"
        scroll={false}
        className="mt-4"
      />
      {view === "inactives" ? <InactivesView ctx={ctx} sp={sp} /> : <ReportView ctx={ctx} sp={sp} />}
    </>
  );
}

/** Line 3's designation colour: Out / Doubtful and worse in the loss colour. */
const severe = (status: string | null | undefined) => injurySeverity(status) >= 2;

function LineupAlert({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <Alert tone="error" className="mt-3">
      <b className="text-loss">Check Your Lineup:</b> {names.join(", ")}.{" "}
      <Link href="/team" className="font-bold text-brand-600 dark:text-brand-400">
        Edit Lineup ›
      </Link>
    </Alert>
  );
}

// ───────────────────────────── Injury Report ─────────────────────────────

async function ReportView({ ctx, sp }: { ctx: Ctx; sp: Sp }) {
  const hasTeam = !!ctx.myTeam;
  const f = parseInjuryFilters(sp, hasTeam);
  const tz = ctx.settings.general.timezone;
  const pills = [
    whoPill(
      [
        ...(ctx.myTeam ? [{ value: "mine", label: "My Roster", sub: ctx.myTeam.name || "Your players", team: { id: ctx.myTeam.id, name: ctx.myTeam.name } }] : []),
        { value: "rostered", label: "Rostered", sub: "On any league roster" },
        { value: "all", label: "All Players", sub: "Adds fantasy-relevant free agents" },
      ],
      f.scope,
      (v) => injuriesHref(f, { scope: v as InjuryFilters["scope"] }),
    ),
    positionPill(ctx.settings, f.pos, (p) => injuriesHref(f, { pos: p }), INJURY_POSITIONS),
  ];

  let data: Awaited<ReturnType<typeof loadInjuryReport>> | null = null;
  let rows: PlayerRowData[] = [];
  try {
    data = await loadInjuryReport(ctx, f);
    rows = await playerRowsFor(
      ctx,
      data.rows.map((r) => r.player.id),
      await loadRowDeps(ctx),
    );
  } catch (e) {
    console.error("[research/injuries]", e);
  }
  const updated = await lastJobFinished("sync-news").catch(() => null);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const info = (
    <>
      <p>Designations from the NFL&apos;s injury report and Sleeper&apos;s player feed, checked every 10 minutes, with practice participation and each player&apos;s fantasy owner.</p>
      <p className="mt-2">
        <b className="text-ink">Rostered</b> shows players on a team in this league; <b className="text-ink">All Players</b> adds fantasy-relevant free agents. A practice
        tag read from a note comes from the latest report text.
      </p>
    </>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="Injuries" />
      <MetaLine info={info} infoTitle="About the Injury Report">
        {updated ? `Week ${ctx.week} · updated ${timeAgo(updated)} · ${fmtWeekdayTime(updated, tz)}` : `Week ${ctx.week} injury report`}
      </MetaLine>
      <ResearchBody sub="injuries">
        {!data ? (
          <LoadFailed what="the injury report" />
        ) : (
          <>
            {ctx.myTeam && (
              <SummaryStrip
                className="max-[379px]:grid-cols-2"
                items={[
                  {
                    label: "Starters",
                    value: data.summary.myInjuredStarters,
                    sub: data.summary.myStartersOut ? `${data.summary.myStartersOut} out` : "none out",
                    tone: data.summary.myInjuredStarters ? "bad" : "good",
                    title: `My injured starters · Week ${ctx.week}`,
                  },
                  { label: "My Team", value: data.summary.myInjured, sub: `${data.summary.myIr} IR / PUP`, title: "My injured players" },
                  { label: "League", value: data.summary.leagueInjuredStarters, sub: `${data.summary.questionableStarters} Q`, title: `Injured starters in the league · Week ${ctx.week}` },
                  { label: "Total", value: data.summary.leagueRosteredInjured, sub: "rostered", title: "Rostered and injured, league-wide" },
                ]}
              />
            )}
            <LineupAlert names={data.rows.filter((r) => r.myStarter).map((r) => `${r.player.fullName} (${r.injury.status})`)} />
            {data.rows.length === 0 ? (
              <section className="mt-4">
                <NoMatchRow
                  icon={<Icon name="check" size={20} />}
                  title={f.scope === "mine" ? "Your Roster Is Healthy" : "No Injured Players"}
                  sub={f.scope === "mine" ? "None of your players has an injury designation." : "Nobody matching these filters is on the injury report."}
                  clearHref="/research/injuries"
                />
              </section>
            ) : (
              INJURY_GROUPS.map((g) => {
                const list = data.rows.filter((r) => r.group === g.key);
                if (!list.length) return null;
                return (
                  <section key={g.key} className="mt-4">
                    <ResearchBar title={GROUP_TITLE[g.key]} value={<BarCount shown={list.length} total={list.length} label="Players" />} />
                    <div className="md:hidden">
                      {list.map((r) => {
                        const row = byId.get(r.player.id);
                        return row ? (
                          <InjuryItem
                            key={r.player.id}
                            row={row}
                            status={r.injury.status ?? "Injured"}
                            severe={severe(r.injury.status)}
                            bodyPart={r.injury.bodyPart}
                            practice={r.practice.value}
                            practiceDerived={r.practice.derived}
                            note={r.injury.note}
                            small={reportSmall(r, ctx.week)}
                          />
                        ) : null;
                      })}
                    </div>
                    <div className="mt-2 hidden md:block">
                      <ReportTable rows={list} week={ctx.week} tz={tz} />
                    </div>
                  </section>
                );
              })
            )}
          </>
        )}
      </ResearchBody>
    </>
  );
}

/** "Updated 3h ago · est. return Dec 14 · Your starter" (who starts him: the owner lead already names the team). */
function reportSmall(r: InjuryRow, week: number): React.ReactNode {
  return (
    <>
      {r.injury.updatedAt ? `Updated ${timeAgo(r.injury.updatedAt)}` : "Official designation"}
      {r.injury.returnDate ? ` · est. return ${fmtCalendarDate(r.injury.returnDate)}` : ""}
      {r.myStarter ? (
        <>
          {" · "}
          <b className="font-bold text-loss">Your starter · Week {week}</b>
        </>
      ) : r.starterFor ? (
        <>
          {" · "}
          <b className="font-bold text-ink" title={`Starting for ${teamLabel(r.starterFor.name, r.starterFor.manager)} in Week ${week}`}>
            Starter
          </b>
        </>
      ) : null}
      {r.rosterStatus && r.rosterStatus !== "ACTIVE" ? ` · ${r.rosterStatus}` : ""}
    </>
  );
}

function ReportTable({ rows, week, tz }: { rows: InjuryRow[]; week: number; tz: string }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <th className="tbl-sticky min-w-[200px]">Player</th>
            <th>Pos</th>
            <th>NFL</th>
            <th>Owner</th>
            <th>Status</th>
            <th>Injury</th>
            <th>Practice</th>
            <th className="min-w-[280px]">Latest Note</th>
            <th>Updated</th>
            <th>Est. Return</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player.id} className={cn(r.myStarter && "row-mine")}>
              <td className="tbl-sticky">
                <div className="flex items-center gap-2">
                  <PlayerCardButton playerId={r.player.id} playerName={r.player.fullName}>
                    <PlayerHeadshot player={r.player} size={28} />
                  </PlayerCardButton>
                  <div className="min-w-0">
                    <Link href={`/players/${r.player.id}`} className="block truncate font-semibold text-ink hover:underline">
                      {r.player.fullName}
                    </Link>
                    {r.myStarter && <Badge tone="red">Your Starter · Wk {week}</Badge>}
                    {!r.myStarter && r.starterFor && (
                      <span className="block text-footnote text-muted">
                        Starting for <TeamName team={r.starterFor} manager={r.starterFor.manager} wrap className="font-medium" />
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td>
                <PosPill pos={r.player.position} />
              </td>
              <td className="whitespace-nowrap">
                {r.player.team ? (
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <NflLogo abbr={r.player.team} size={16} /> {r.player.team}
                  </span>
                ) : (
                  <span className="text-muted">FA</span>
                )}
              </td>
              <td className="whitespace-nowrap">
                <OwnerTag owner={r.owner} />
                {r.rosterStatus && r.rosterStatus !== "ACTIVE" && <span className="ml-1 text-badge font-bold text-muted">{r.rosterStatus}</span>}
              </td>
              <td className="whitespace-nowrap">
                <span className="inline-flex items-center gap-1">
                  <InjuryTag status={r.injury.status} /> <span className="font-semibold">{r.injury.status}</span>
                </span>
              </td>
              <td className="whitespace-nowrap">{r.injury.bodyPart ?? "—"}</td>
              <td>
                <span title={r.practice.derived ? "From the latest injury-report note" : undefined}>
                  <PracticeTag value={r.practice.value} />
                </span>
              </td>
              <td>
                {r.injury.note ? (
                  <>
                    <p>{r.injury.note}</p>
                    {r.injury.detail && (
                      <details className="mt-0.5">
                        <summary className="cursor-pointer text-footnote font-semibold text-brand-600 dark:text-brand-400">More</summary>
                        <p className="mt-0.5 text-muted">{r.injury.detail}</p>
                      </details>
                    )}
                  </>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className="whitespace-nowrap text-muted" title={r.injury.updatedAt ? fmtDateTime(r.injury.updatedAt, tz) : undefined}>
                {r.injury.updatedAt ? timeAgo(r.injury.updatedAt) : "—"}
              </td>
              <td className="whitespace-nowrap">{r.injury.returnDate ? fmtCalendarDate(r.injury.returnDate) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────────── Out & Questionable ─────────────────────────────

function gameLine(s: InactiveSection, tz: string): string | null {
  const g = s.game;
  if (!g) return null;
  if (g.state === "post") return `Final · ${g.awayTeam} ${g.awayScore}–${g.homeTeam} ${g.homeScore}`;
  if (g.state === "in") return `Live · ${g.statusDetail ?? ""} · ${g.awayScore}–${g.homeScore}`;
  return `Kickoff ${fmtKickoff(g.startTime, tz)}`;
}

async function InactivesView({ ctx, sp }: { ctx: Ctx; sp: Sp }) {
  const f = parseInactiveFilters(sp, ctx.settings);
  const tz = ctx.settings.general.timezone;
  const pills = [
    whoPill(
      [
        { value: "rostered", label: "Rostered", sub: "On any league roster" },
        { value: "starters", label: "Starters", sub: `In a Week ${ctx.week} starting lineup` },
        { value: "all", label: "All Players", sub: "Adds every listed player" },
      ],
      f.scope,
      (v) => inactivesHref(f, { scope: v as InactiveFilters["scope"] }),
    ),
    positionPill(
      ctx.settings,
      f.pos,
      (p) => inactivesHref(f, { pos: p }),
      positionFilterOptions(ctx.settings).filter((p) => p !== "DEF"),
    ),
    choicePill("by", "Group By", f.by, [
      { value: "game", label: "By Game", sub: "NFL games in kickoff order", href: inactivesHref(f, { by: "game" }) },
      { value: "team", label: "By Team", sub: "NFL teams A to Z", href: inactivesHref(f, { by: "team" }) },
    ]),
    choicePill("level", "Designations", f.level, [
      { value: "all", label: "All Designations", sub: "Out, IR / PUP, doubtful, suspended, questionable", href: inactivesHref(f, { level: "all" }) },
      { value: "out", label: "Out & Doubtful", sub: "Players unlikely to play", href: inactivesHref(f, { level: "out" }) },
    ]),
  ];

  let data: Awaited<ReturnType<typeof loadInactives>> | null = null;
  let rows: PlayerRowData[] = [];
  try {
    data = await loadInactives(ctx, f);
    rows = await playerRowsFor(
      ctx,
      data.sections.flatMap((s) => s.rows.map((r) => r.player.id)),
      await loadRowDeps(ctx),
    );
  } catch (e) {
    console.error("[research/injuries?view=inactives]", e);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const s = data?.summary;

  const info = data && (
    <>
      <p>
        Every player with an injury designation this week (out, injured reserve / PUP, doubtful, suspended, questionable) from the NFL&apos;s injury report and
        Sleeper&apos;s player feed, synced every 10 minutes{data.reportAt ? `; the latest report entry is from ${fmtDateTime(data.reportAt, tz)}` : ""}.
      </p>
      <p className="mt-2">
        It is <b className="text-ink">not</b> the official game-day inactive list. Teams announce those about 90 minutes before kickoff and none of the feeds the app syncs
        carries them, so a questionable player can still be inactive. Check your lineup again close to kickoff.
      </p>
      <p className="mt-2">
        <b className="text-ink">SLOT</b> is the lineup spot a fantasy team starts him in for Week {ctx.week}
        {data.carried ? `; ${data.carried} team${data.carried === 1 ? " hasn't" : "s haven't"} saved a Week ${ctx.week} lineup yet, so their last lineup is used` : ""}.
      </p>
    </>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="Injuries" fit={2} />
      <MetaLine info={info} infoTitle="What This List Uses">
        {data?.reportAt ? `Week ${ctx.week} · injury report updated ${timeAgo(data.reportAt)}` : `Week ${ctx.week} injury report`}
      </MetaLine>
      <ResearchBody sub="inactives">
        {!data || !s ? (
          <LoadFailed what="this week's designations" />
        ) : (
          <>
            <SummaryStrip
              className="max-[379px]:grid-cols-2"
              items={[
                ...(ctx.myTeam
                  ? [{ label: "Mine", value: s.myAtRisk, sub: s.myOut ? `${s.myOut} ruled out` : "none out", tone: s.myOut ? ("bad" as const) : s.myAtRisk ? undefined : ("good" as const), title: "My starters with a designation" }]
                  : []),
                { label: "Out", value: s.startersOut, sub: "starters", tone: s.startersOut ? ("bad" as const) : undefined, title: "Starters ruled out league-wide" },
                { label: "Q / D", value: s.startersQuestionable, sub: "starters", title: "Questionable or doubtful starters league-wide" },
                { label: "Listed", value: s.listed, sub: "rostered", title: "Rostered players with a designation" },
              ]}
            />
            <LineupAlert names={data.mine.map((r) => `${r.player.fullName} (${r.injury.status})`)} />
            {data.sections.length === 0 ? (
              <section className="mt-4">
                <NoMatchRow
                  icon={<Icon name="check" size={20} />}
                  title={f.scope === "starters" ? "No Starters Are Listed" : "Nobody Is Listed"}
                  sub={f.scope === "starters" ? `No starting-lineup player has an injury designation for Week ${ctx.week}.` : "No player matching these filters has an injury designation."}
                  clearHref="/research/injuries?view=inactives"
                />
              </section>
            ) : (
              <div className="md:max-w-[760px]">
                {data.sections.map((sec) => (
                  <section key={sec.key} className="mt-4">
                    <ResearchBar
                      title={
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          {f.by === "game" && sec.game ? (
                            <>
                              <NflLogo abbr={sec.game.awayTeam} size={18} />
                              <span className="truncate">{sec.title}</span>
                              <NflLogo abbr={sec.game.homeTeam} size={18} />
                            </>
                          ) : (
                            <>
                              {f.by === "team" && <NflLogo abbr={sec.key} size={18} />}
                              <span className="truncate">{sec.title}</span>
                            </>
                          )}
                        </span>
                      }
                      value={<BarCount shown={sec.rows.length} total={sec.rows.length} label="Listed" />}
                    />
                    <p className="py-2 text-footnote text-muted">{gameLine(sec, tz) ?? (f.by === "team" ? "Bye week" : "No game this week")}</p>
                    <div className="border-t border-line">
                      {sec.rows.map((r) => {
                        const row = byId.get(r.player.id);
                        return row ? (
                          <InjuryItem
                            key={r.player.id}
                            row={row}
                            status={r.injury.status ?? "Injured"}
                            severe={r.severity >= 2}
                            bodyPart={r.injury.bodyPart}
                            col={slotCol(r, ctx.week)}
                            note={r.injury.note}
                            small={inactiveSmall(r)}
                          />
                        ) : null;
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </ResearchBody>
    </>
  );
}

/** A starter's lineup risk: SLOT = the spot he fills, red when he is ruled out. */
function slotCol(r: InactiveRow, week: number) {
  if (!r.starter) return null;
  return {
    label: "Slot",
    value: r.starter.slot,
    tone: r.risk === "out" ? ("bad" as const) : undefined,
    title: `${teamLabel(r.starter.name, r.starter.manager)} starts him at ${r.starter.slot} in Week ${week}${r.starter.carried ? " (lineup carried over from an earlier week)" : ""}`,
  };
}

/** "Your starter" / "Starts for ABC" (+ roster status) under the note. */
function inactiveSmall(r: InactiveRow): React.ReactNode {
  const parts: React.ReactNode[] = [];
  if (r.starter)
    parts.push(
      r.starter.isMine ? (
        <b key="s" className="font-bold text-loss">
          Your starter{r.starter.carried ? " (last lineup)" : ""}
        </b>
      ) : (
        <span key="s">
          Starts for <b className="font-bold text-ink">{r.starter.abbrev}</b>
          {r.starter.carried ? " (last lineup)" : ""}
        </span>
      ),
    );
  if (r.rosterStatus) parts.push(<span key="r">{r.rosterStatus}</span>);
  if (!parts.length) return null;
  return parts.flatMap((p, i) => (i ? [" · ", p] : [p]));
}
