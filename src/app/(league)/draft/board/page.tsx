// My big board — "How do I rank this rookie class?" (private; autopick's fallback when the queue is empty).
// Title (how the board works behind its ⓘ) with the class switch under it (the next draft's class first, the same
// labels as Rookie Rankings), a live-draft note, then the board and Add Players.
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Alert, ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { firstOpenDraftSeason } from "@/lib/picks";
import { getAdpMap, positionFilters, rookieEligibleWhere } from "@/lib/draft/data";
import { rookieRankMap, ROOM_PLAYER_SELECT } from "@/lib/draft/state";
import { getTierBreaks } from "@/lib/draft/board";
import { normalizePosition } from "@/lib/settings/stat-catalog";
import { BigBoard, type BoardPlayer, type BoardRow } from "@/components/draft/big-board";

const PAGE = PAGE_TITLES["/draft/board"];
export const metadata: Metadata = { title: PAGE.title };

/** One class label on /draft/board and /rookies: "2027 Class (Next)" for the next draft's class, then "2028 Class". */
const classLabel = (year: number, i: number) => (i === 0 ? `${year} Class (Next)` : `${year} Class`);

export default async function BigBoardPage({ searchParams }: { searchParams: Promise<{ class?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const next = firstOpenDraftSeason(ctx.league.season, ctx.league.phase);
  const classes = [next, next + 1];
  const requested = Number(sp.class);
  const classYear = classes.includes(requested) ? requested : next;
  const usedForAutopick = ctx.settings.draft.rookie.autopickSource === "BIG_BOARD";
  // the class switch sits under the title (no switch without a team: there's no board to switch)
  const header = (withNav: boolean) => (
    <PageHeader
      kicker="Draft Prep"
      className="!mb-0"
      title={PAGE.title}
      infoTitle={PAGE.title}
      info={
        <>
          <p>Your private rookie rankings and notes — only you see them.</p>
          {usedForAutopick && <p className="mt-2">If you&apos;re away when you&apos;re on the clock, autopick takes your queue first, then this board.</p>}
          <p className="mt-2">Use the arrows (or drag on desktop) to reorder; ⋯ adds a note, starts a new tier or removes a player. Changes save automatically.</p>
        </>
      }
      actions={
        <ButtonLink href={`/rookies?class=${classYear}`} variant="secondary" size="md">
          Rookie Rankings
        </ButtonLink>
      }
      nav={withNav ? <TabLinks variant="switch" className="!mb-0" ariaLabel="Rookie class" active={String(classYear)} tabs={classes.map((c, i) => ({ key: String(c), label: classLabel(c, i), href: `/draft/board?class=${c}` }))} /> : undefined}
    />
  );
  if (!ctx.myTeam) {
    return (
      <div className="space-y-4">
        {header(false)}
        <EmptyState title="You Don't Manage a Team">Big boards belong to teams. Ask the commissioner to assign you a team.</EmptyState>
      </div>
    );
  }
  const teamId = ctx.myTeam.id;
  const [entries, breaks, pool, ranks, adp, rankingsCount, draft] = await Promise.all([
    db.bigBoardEntry.findMany({ where: { teamId, classYear }, orderBy: { rank: "asc" }, include: { player: { select: ROOM_PLAYER_SELECT } } }),
    getTierBreaks(teamId, classYear),
    db.player.findMany({ where: rookieEligibleWhere(ctx.league.id, classYear, ctx.settings, "ROOKIES_ONLY"), select: ROOM_PLAYER_SELECT }),
    rookieRankMap(ctx.league.id, classYear),
    getAdpMap(Math.min(classYear, ctx.league.season)),
    db.rookieRanking.count({ where: { leagueId: ctx.league.id, classYear: { in: [classYear, classYear - 1] }, playerId: { not: null } } }),
    db.draft.findFirst({ where: { leagueId: ctx.league.id, type: "ROOKIE", season: classYear } }),
  ]);
  const spots = entries.length ? await db.rosterSpot.findMany({ where: { leagueId: ctx.league.id, playerId: { in: entries.map((e) => e.playerId) } }, select: { playerId: true, team: { select: { abbrev: true } } } }) : [];
  const rosteredBy = new Map(spots.map((s) => [s.playerId, s.team.abbrev]));
  const toBoard = (p: (typeof pool)[number]): BoardPlayer => ({
    id: p.id,
    fullName: p.fullName,
    position: normalizePosition(p.position),
    team: p.team,
    college: p.college,
    age: p.age,
    injuryStatus: p.injuryStatus,
    adp: adp.get(p.id) ?? null,
    leagueRank: ranks.get(p.id)?.rank ?? null,
    rosteredBy: rosteredBy.get(p.id) ?? null,
  });
  const rows: BoardRow[] = entries.map((e) => ({ ...toBoard(e.player), note: e.note }));
  const poolRows = pool
    .map(toBoard)
    .sort((a, b) => (a.leagueRank ?? 1e6) - (b.leagueRank ?? 1e6) || (a.adp ?? 1e6) - (b.adp ?? 1e6) || a.fullName.localeCompare(b.fullName))
    .slice(0, 400);
  return (
    <div className="space-y-4">
      {header(true)}
      {draft && (draft.status === "LIVE" || draft.status === "PAUSED") && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              The {draft.name} is {draft.status.toLowerCase()} — drafted players drop off.
            </span>
            <ButtonLink href={`/draft/rookie?id=${draft.id}`} size="sm">
              Draft Room
            </ButtonLink>
          </div>
        </Alert>
      )}
      <BigBoard classYear={classYear} initialRows={rows} initialBreaks={breaks} pool={poolRows} positions={positionFilters(ctx.settings, { includeDef: false }).filter((p) => p !== "K")} rankingsCount={rankingsCount} usedForAutopick={usedForAutopick} />
    </div>
  );
}
