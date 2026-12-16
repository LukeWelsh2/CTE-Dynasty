// Research › Injuries: one view of this week's injury designations (src/lib/players/injuries.ts; I-050 merged the old
// Injury Report and Out & Questionable segments). "Which of my players are hurt, and who won't play this week?"
//   Pills Players (My Roster · Starters · Rostered · All Players, each with its count in the picker) · Position ·
//   Group By (Designation · Game · Team) · Designations (All · Out & Doubtful), the meta line (when the report was
//   checked; the sources, the "not the official inactive list" note and SLOT behind ⓘ), the lineup alert (my listed
//   starters by designation, then Edit Lineup; one quiet line when none is listed; no KPI strip: I-051), then one bar
//   per group: designation (IR / PUP folded), NFL game (live, then upcoming by kickoff; played games last, folded
//   under "Played") or NFL team. Phones get player rows (the first 10 of a group, then Show More), md+ the table.
// /injuries, /players/inactives and an old ?view=inactives address all land here (next.config.ts); a leftover `view`
// is dropped below.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlayerCardButton } from "@/components/players/player-card";
import { shortName } from "@/components/players/research-bits";
import { OwnerTag, PracticeTag } from "@/components/players/tags";
import { MetaLine, NoMatchRow, ResearchBar, ResearchBody } from "@/components/research/bits";
import { FilterPills } from "@/components/research/filter-pills";
import { InjuryItem } from "@/components/research/injury-row";
import { LoadFailed } from "@/components/research/load-failed";
import { choicePill, positionPill, whoPill } from "@/components/research/pill-defs";
import { ShowMore } from "@/components/ui/client";
import { Alert, Badge, BarTotal, Collapsible, InjuryTag, NflLogo, PlayerHeadshot } from "@/components/ui/core";
import { PosPill, slotKey } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { teamLabel } from "@/lib/manager-label";
import { fmtCalendarDate, fmtDateTime, fmtKickoff, fmtWeekdayTime } from "@/lib/players/format";
import {
  INJURY_POSITIONS,
  injuriesHref,
  loadInjuries,
  parseInjuryFilters,
  type InjuryData,
  type InjuryFilters,
  type InjuryGame,
  type InjuryRow,
  type InjuryScope,
  type InjurySection,
} from "@/lib/players/injuries";
import type { PlayerRowData } from "@/lib/players/logic";
import { lastJobFinished } from "@/lib/players/news";
import { loadRowDeps, playerRowsFor } from "@/lib/players/search";
import { slotWord } from "@/lib/ui/words";
import { cn, scoreline, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Injuries · Research" };

type Sp = Record<string, string | string[] | undefined>;

/** Phone rows shown per group before "Show N More" */
const FIRST_ROWS = 10;

export default async function ResearchInjuriesPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const f = parseInjuryFilters(sp, !!ctx.myTeam);
  // an old Out & Questionable address arrives as ?by=game&view=inactives: keep its filters, drop the view
  if (sp.view !== undefined) redirect(injuriesHref(f));
  const tz = ctx.settings.general.timezone;
  const href = (patch: Partial<InjuryFilters>) => injuriesHref(f, patch);

  let data: InjuryData | null = null;
  let rows: PlayerRowData[] = [];
  try {
    data = await loadInjuries(ctx, f);
    rows = await playerRowsFor(
      ctx,
      data.sections.flatMap((s) => s.rows.map((r) => r.player.id)),
      await loadRowDeps(ctx),
    );
  } catch (e) {
    console.error("[research/injuries]", e);
  }
  const checked = (await lastJobFinished("sync-news").catch(() => null)) ?? data?.reportAt ?? null;
  const byId = new Map(rows.map((r) => [r.id, r]));

  // each scope's count (under the Position and Designations filters) sits in the picker: what picking it would list
  const listed = (scope: InjuryScope) => (data ? `${data.counts[scope]} listed` : undefined);
  const pills = [
    whoPill(
      [
        ...(ctx.myTeam
          ? [{ value: "mine", label: "My Roster", sub: ctx.myTeam.name || "Your players", team: { id: ctx.myTeam.id, name: ctx.myTeam.name }, detail: listed("mine") }]
          : []),
        { value: "starters", label: "Starters", sub: `Week ${ctx.week} lineups, any team`, detail: listed("starters") },
        { value: "rostered", label: "Rostered", sub: "On any league roster", detail: listed("rostered") },
        { value: "all", label: "All Players", sub: "Rostered plus free agents", detail: listed("all") },
      ],
      f.scope,
      (v) => href({ scope: v as InjuryScope }),
    ),
    positionPill(ctx.settings, f.pos, (p) => href({ pos: p }), INJURY_POSITIONS),
    choicePill("by", "Group By", f.by, [
      { value: "status", label: "By Designation", sub: "Out, IR / PUP, doubtful, questionable, other", href: href({ by: "status" }) },
      { value: "game", label: "By Game", sub: "Live and upcoming games first, played games last", href: href({ by: "game" }) },
      { value: "team", label: "By Team", sub: "NFL teams A to Z", href: href({ by: "team" }) },
    ]),
    choicePill("level", "Designations", f.level, [
      { value: "all", label: "All Designations", sub: "Out, IR / PUP, doubtful, suspended, questionable", href: href({ level: "all" }) },
      { value: "out", label: "Out & Doubtful", sub: "Players unlikely to play", href: href({ level: "out" }) },
    ]),
  ];

  const info = (
    <>
      <p>
        Every player with an injury designation this week (out, injured reserve / PUP, doubtful, suspended, questionable) from the NFL&apos;s injury report and
        Sleeper&apos;s player feed, checked every 10 minutes{data?.reportAt ? `; the latest report entry is from ${fmtDateTime(data.reportAt, tz)}` : ""}, with practice
        participation and each player&apos;s fantasy owner. A row without an update time carries the designation from the player feed; a practice tag read from a
        note comes from the latest report text.
      </p>
      <p className="mt-2">
        It is <b className="text-ink">not</b> the official game-day inactive list. Teams announce those about 90 minutes before kickoff and none of the feeds the app syncs
        carries them, so a questionable player can still be inactive. Check your lineup again close to kickoff.
      </p>
      <p className="mt-2">
        <b className="text-ink">SLOT</b> is the lineup spot a fantasy team starts him in for Week {ctx.week}
        {data?.carried ? `; ${data.carried} team${data.carried === 1 ? " hasn't" : "s haven't"} saved a Week ${ctx.week} lineup yet, so their last lineup is used` : ""}.{" "}
        <b className="text-ink">Starters</b> lists the players in any team&apos;s Week {ctx.week} lineup; <b className="text-ink">Rostered</b>, the players on a team in this
        league; <b className="text-ink">All Players</b> adds fantasy-relevant free agents. The Players picker shows how many each would list.
      </p>
    </>
  );

  return (
    <>
      <FilterPills pills={pills} subTab="Injuries" fit={2} />
      <MetaLine info={info} infoTitle="Injuries">
        {checked ? `Week ${ctx.week} · updated ${timeAgo(checked, tz)} · ${fmtWeekdayTime(checked, tz)}` : `Week ${ctx.week} injury report`}
      </MetaLine>
      <ResearchBody sub="injuries">
        {!data ? (
          <LoadFailed what="the injury report" />
        ) : (
          <>
            {ctx.myTeam && <LineupAlert mine={data.mine} byId={byId} />}
            {data.total === 0 ? (
              <section className="mt-6">
                <NoMatchRow
                  icon={<Icon name="check" size={20} />}
                  title={f.scope === "mine" ? "Your Roster Is Healthy" : f.scope === "starters" ? "No Starters Are Listed" : "No Injured Players"}
                  sub={
                    f.scope === "mine"
                      ? "None of your players has an injury designation."
                      : f.scope === "starters"
                        ? `No Week ${ctx.week} starter matching these filters has an injury designation.`
                        : "Nobody matching these filters is on the injury report."
                  }
                  clearHref="/research/injuries"
                />
              </section>
            ) : (
              <Sections data={data} f={f} byId={byId} week={ctx.week} tz={tz} />
            )}
          </>
        )}
      </ResearchBody>
    </>
  );
}

// ───────────────────────────── The lineup alert ─────────────────────────────

/** "Out", "Questionable", "on IR": how a designation reads after "1 Starter". */
function statusPhrase(status: string): string {
  if (status === "IR" || status === "PUP") return `on ${status}`;
  if (status === "Sus") return "Suspended";
  return status;
}

/**
 * My listed starters, one line per designation (the most severe first): "1 Starter Out: K. Walker III", "4 Starters
 * Questionable: D. Henry, S. Barkley, … · Edit Lineup ›" (the link ends the last line). The loss tone only when one of
 * them is Out or Doubtful (or worse); none listed is one quiet line. It replaces the old Starters KPI (I-051).
 */
function LineupAlert({ mine, byId }: { mine: InjuryRow[]; byId: Map<string, PlayerRowData> }) {
  if (!mine.length)
    return (
      <p className="mt-3 flex items-center gap-1.5 text-footnote text-muted">
        <Icon name="check" size={14} className="shrink-0 text-win" />
        None of your starters is listed.
      </p>
    );
  const lines: { status: string; severity: number; names: string[] }[] = [];
  for (const r of mine) {
    const status = r.injury.status ?? "Injured";
    let line = lines.find((l) => l.status === status);
    if (!line) lines.push((line = { status, severity: r.severity, names: [] }));
    line.names.push(byId.get(r.player.id)?.short ?? shortName(r.player.fullName, r.player.position));
  }
  lines.sort((a, b) => b.severity - a.severity);
  const severe = lines.some((l) => l.severity >= 2);
  return (
    <Alert tone={severe ? "error" : "warn"} className="mt-3 md:max-w-[720px]">
      {lines.map((l, i) => (
        <p key={l.status}>
          <b className={cn("font-bold", l.severity >= 2 ? "text-loss" : "text-ink")}>
            {l.names.length} {l.names.length === 1 ? "Starter" : "Starters"} {statusPhrase(l.status)}:
          </b>{" "}
          {l.names.join(", ")}
          {i === lines.length - 1 && (
            <>
              {" · "}
              {/* a 44px-tall hit area around the inline link (nothing else in the alert is tappable) */}
              <Link href="/team" className="relative whitespace-nowrap font-bold text-accent after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']">
                Edit Lineup ›
              </Link>
            </>
          )}
        </p>
      ))}
    </Alert>
  );
}

// ───────────────────────────── The groups ─────────────────────────────

function Sections({ data, f, byId, week, tz }: { data: InjuryData; f: InjuryFilters; byId: Map<string, PlayerRowData>; week: number; tz: string }) {
  const open = data.sections.filter((s) => !s.played);
  const played = data.sections.filter((s) => s.played);
  const block = (s: InjurySection) => <SectionBlock key={s.key} sec={s} f={f} byId={byId} week={week} tz={tz} />;
  return (
    <div className="mt-6 space-y-6">
      {open.map(block)}
      {played.length > 0 && (
        <Collapsible
          variant="bar"
          summary="Played"
          meta={<BarTotal label="Games" value={played.length} second={{ label: "Players", value: played.reduce((n, s) => n + s.rows.length, 0) }} />}
          bodyClassName="space-y-6 pt-3"
        >
          {played.map(block)}
        </Collapsible>
      )}
    </div>
  );
}

/** A game's line under its bar: "Kickoff Sun 1:00 PM", "Live · Q3 8:17 · 10–9", "Final · MIN 10–NE 9". */
function gameLine(g: InjuryGame | null, tz: string, matchup: boolean): React.ReactNode {
  if (!g) return null;
  const vs = matchup ? `${g.awayTeam} @ ${g.homeTeam} · ` : "";
  if (g.state === "post") return `${vs}Final · ${g.awayTeam} ${g.awayScore}–${g.homeTeam} ${g.homeScore}`;
  if (g.state === "in")
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {/* a static dot in the live colour: one per live game section, so no ping (C7) */}
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-live-dot" />
        <span className="truncate">
          {vs}Live{g.statusDetail ? ` · ${g.statusDetail}` : ""} · {scoreline(g.awayScore, g.homeScore)}
        </span>
      </span>
    );
  return `${vs}Kickoff ${fmtKickoff(g.startTime, tz)}`;
}

function SectionBlock({ sec, f, byId, week, tz }: { sec: InjurySection; f: InjuryFilters; byId: Map<string, PlayerRowData>; week: number; tz: string }) {
  const title =
    f.by === "game" && sec.game ? (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <NflLogo abbr={sec.game.awayTeam} size={18} />
        <span className="truncate">{sec.title}</span>
        <NflLogo abbr={sec.game.homeTeam} size={18} />
      </span>
    ) : f.by === "team" && sec.key !== "none" ? (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <NflLogo abbr={sec.key} size={18} />
        <span className="truncate">{sec.title}</span>
      </span>
    ) : (
      sec.title
    );
  const line = f.by === "status" ? null : (gameLine(sec.game, tz, f.by === "team") ?? (f.by === "team" && sec.key !== "none" ? "Bye week" : "On a bye or without an NFL team"));
  const items = sec.rows.map((r) => {
    const row = byId.get(r.player.id);
    return row ? (
      <InjuryItem
        key={r.player.id}
        row={row}
        status={r.injury.status ?? "Injured"}
        severe={r.severity >= 2}
        showStatus={sec.mixed}
        bodyPart={r.injury.bodyPart}
        practice={r.practice.value}
        practiceDerived={r.practice.derived}
        col={slotCol(r, week)}
        note={r.injury.note}
        small={rowSmall(r, tz)}
      />
    ) : null;
  });
  const body = (
    <>
      {line != null && <p className="py-2 text-footnote text-muted">{line}</p>}
      <div className={cn("-mx-4 px-4 md:hidden", line != null && "border-t border-line")}>
        <ShowMore initial={FIRST_ROWS} buttonClassName="-mx-4 w-[calc(100%+2rem)]">
          {items}
        </ShowMore>
      </div>
      <div className={cn("hidden md:block", line == null && "mt-2")}>
        <InjuryTable rows={sec.rows} showStatus={sec.mixed} tz={tz} week={week} />
      </div>
    </>
  );
  // IR / PUP is folded: long-term absences, one tap away
  if (sec.group === "IR")
    return (
      <Collapsible variant="bar" summary={title} meta={<BarTotal label="Players" value={sec.rows.length} />} bodyClassName="pb-0 pt-0">
        {body}
      </Collapsible>
    );
  return (
    <section>
      <ResearchBar title={title} value={<BarTotal label="Players" value={sec.rows.length} />} />
      {body}
    </section>
  );
}

/** A starter's lineup risk: SLOT = the spot he fills, red when he is ruled out. */
function slotCol(r: InjuryRow, week: number) {
  if (!r.starter) return null;
  return {
    label: "Slot",
    value: slotKey(r.starter.slot),
    tone: r.risk === "out" ? ("bad" as const) : undefined,
    title: `${teamLabel(r.starter.name, r.starter.manager)} starts him at ${slotWord(r.starter.slot)} in Week ${week}${r.starter.carried ? " (lineup carried over from an earlier week)" : ""}`,
  };
}

/** "Your starter · Updated 3h ago · est. return Dec 14 · IR": the flag first (the meta line already names the week). */
/** Non-breaking spaces inside a part, so the small print wraps only after a " · " ("est. return Dec 14" stays whole). */
const keep = (s: string) => s.replace(/ /g, "\u00a0");

function rowSmall(r: InjuryRow, tz: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  if (r.starter?.isMine)
    parts.push(
      <b key="s" className="font-bold text-loss">
        {keep(`Your starter${r.starter.carried ? " (last lineup)" : ""}`)}
      </b>,
    );
  if (r.injury.updatedAt) parts.push(keep(`Updated ${timeAgo(r.injury.updatedAt, tz)}`));
  if (r.injury.returnDate) parts.push(keep(`est. return ${fmtCalendarDate(r.injury.returnDate)}`));
  if (r.rosterStatus) parts.push(r.rosterStatus);
  if (!parts.length) return null;
  return parts.flatMap((p, i) => (i ? ["\u00a0· ", p] : [p]));
}

// ───────────────────────────── md+ table ─────────────────────────────

function InjuryTable({ rows, showStatus, tz, week }: { rows: InjuryRow[]; showStatus: boolean; tz: string; week: number }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <th className="tbl-sticky min-w-[240px]">Player</th>
            <th>Pos</th>
            <th>NFL</th>
            <th>Owner</th>
            {showStatus && <th>Status</th>}
            <th>Injury</th>
            <th>Practice</th>
            <th className="min-w-[280px]">Latest Note</th>
            <th>Updated</th>
            <th>Est. Return</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player.id} className={cn(r.starter?.isMine && "row-mine")}>
              <td className="tbl-sticky">
                <div className="flex items-center gap-2">
                  <PlayerCardButton playerId={r.player.id} playerName={r.player.fullName} className="relative z-[1]">
                    <PlayerHeadshot player={r.player} size={28} />
                  </PlayerCardButton>
                  <div className="min-w-0">
                    {/* the whole cell opens the player page (the photo opens the quick card) */}
                    <Link href={`/players/${r.player.id}`} className="block truncate font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline">
                      {r.player.fullName}
                    </Link>
                    {r.starter && (
                      <Badge
                        tone={r.starter.isMine ? "red" : "neutral"}
                        title={`${teamLabel(r.starter.name, r.starter.manager)} starts him at ${slotWord(r.starter.slot)} in Week ${week}${r.starter.carried ? " (last lineup)" : ""}`}
                      >
                        {r.starter.isMine ? "Your Starter" : "Starter"} · {slotKey(r.starter.slot)}
                      </Badge>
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
                  <span className="font-voice text-label uppercase text-muted">FA</span>
                )}
              </td>
              <td className="whitespace-nowrap">
                <OwnerTag owner={r.owner} />
                {r.rosterStatus && <span className="ml-1 font-voice text-label uppercase text-muted">{r.rosterStatus}</span>}
              </td>
              {showStatus && (
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    <InjuryTag status={r.injury.status} /> <span className="font-semibold">{r.injury.status}</span>
                  </span>
                </td>
              )}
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
                        <summary className="cursor-pointer text-footnote font-semibold text-accent">More</summary>
                        <p className="mt-0.5 text-muted">{r.injury.detail}</p>
                      </details>
                    )}
                  </>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className="whitespace-nowrap text-muted" title={r.injury.updatedAt ? fmtDateTime(r.injury.updatedAt, tz) : undefined}>
                {r.injury.updatedAt ? timeAgo(r.injury.updatedAt, tz) : "—"}
              </td>
              <td className="whitespace-nowrap">{r.injury.returnDate ? fmtCalendarDate(r.injury.returnDate) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
