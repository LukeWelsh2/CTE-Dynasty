// One league import: the dry-run review while it's a draft (resolve or confirm everything, then Import), or the
// result once imported (what was created, open the league, invite links, delete the imported league).
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { switchLeagueAction } from "@/lib/auth/actions";
import { Alert, Badge, buttonClass, ButtonLink, PageHeader, Panel, SummaryStrip } from "@/components/ui/core";
import { StatRow } from "@/components/ui/viz";
import { ImportReview } from "@/components/import/import-review";
import { DeleteImportedLeague, DiscardDraftButton, RosterCsvReplace } from "@/components/import/import-tools";
import { InviteLinksPanel } from "@/components/import/invite-links";
import { buildReview, canAccessRun, canDeleteRunLeague, deleteScope, importActorProblem, type ImportCounts } from "@/lib/import/server";
import { getNflState } from "@/lib/nfl/state";
import { fmtDateTime } from "@/lib/commissioner/time";

export const metadata = { title: "League import" };

export default async function ImportRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireCommissioner();
  const tz = ctx.settings.general.timezone;
  const run = await db.importRun.findUnique({ where: { id } });
  if (!run || !(await canAccessRun(run, { userId: ctx.user.id }))) notFound();

  if (run.status === "DRAFT") {
    const [review, actorProblem] = await Promise.all([buildReview(run), importActorProblem(ctx.user.id)]);
    return (
      <div>
        <PageHeader
          kicker={`${review.bundle.league.season} · Week ${review.bundle.league.currentWeek}`}
          title="Import review"
          subtitle={`${review.bundle.league.name} · nothing is saved until you import`}
          actions={
            <>
              <RosterCsvReplace runId={run.id} />
              <DiscardDraftButton runId={run.id} />
            </>
          }
        />
        <ImportReview
          runId={run.id}
          plan={review.plan}
          initial={review.resolutions}
          chosen={review.chosen}
          serverBlockers={actorProblem ? [actorProblem, ...review.blockers] : review.blockers}
          actorEmail={ctx.user.email}
          warnings={review.warnings}
          nflWeek={review.nflWeek}
          source={review.bundle.source ?? null}
        />
      </div>
    );
  }

  const counts = (run.counts ?? {}) as Partial<ImportCounts> & { deleted?: Record<string, number> };
  const league = run.leagueId ? await db.league.findUnique({ where: { id: run.leagueId }, select: { id: true, name: true, season: true, weekOverride: true } }) : null;
  // only the imported league's commissioner can delete it (co-commissioners see the rest)
  const [scope, canDelete, nfl] = await Promise.all([league ? deleteScope(league.id) : null, canDeleteRunLeague(run, { userId: ctx.user.id }), getNflState()]);
  const inLeague = league?.id === ctx.league.id;
  return (
    <div className="space-y-5">
      <PageHeader
        kicker={`${run.season} season`}
        title={run.leagueName}
        subtitle={run.status === "IMPORTED" ? `Imported ${run.importedAt ? fmtDateTime(run.importedAt, tz) : ""}` : run.status === "DELETED" ? `Deleted ${run.deletedAt ? fmtDateTime(run.deletedAt, tz) : ""}` : run.status.toLowerCase()}
        actions={
          league && !inLeague ? (
            <form action={switchLeagueAction}>
              <input type="hidden" name="leagueId" value={league.id} />
              <button className={buttonClass("primary", "md")}>Open the league</button>
            </form>
          ) : league ? (
            <ButtonLink href="/commissioner/import/accuracy" variant="primary">
              Accuracy report
            </ButtonLink>
          ) : undefined
        }
      />
      {run.status === "IMPORTING" && <Alert tone="warn" icon>This import is running. Refresh in a moment.</Alert>}
      {league?.weekOverride ? (
        <Alert tone="warn" icon>
          {league.name} is pinned to Week {league.weekOverride}
          {nfl.season === league.season ? ` while the NFL is in Week ${nfl.week}` : ""}. It stays on that week until a commissioner unpins it in{" "}
          {inLeague ? (
            <Link href="/commissioner/season" className="link">
              Season tools
            </Link>
          ) : (
            "Season tools"
          )}{" "}
          (Current fantasy week: Follow the NFL). The dashboard&apos;s Week tile reads &quot;pinned&quot; until then.
        </Alert>
      ) : null}
      {run.status === "DISCARDED" && <Alert tone="info" icon>This draft was discarded. Upload the file again to start over.</Alert>}
      {run.status === "DELETED" && (
        <Alert tone="info" icon>
          The imported league was deleted. Upload the file again to import it fresh.
        </Alert>
      )}
      {counts.teams !== undefined && (
        <SummaryStrip
          items={[
            { label: "Teams", value: counts.teams ?? 0, sub: `${counts.invites ?? 0} invites` },
            { label: "Players", value: counts.rosterSpots ?? 0, sub: counts.skipped ? `${counts.skipped} left off` : "on rosters" },
            { label: "Games", value: (counts.matchupsFinal ?? 0) + (counts.matchupsUpcoming ?? 0), sub: `${counts.matchupsFinal ?? 0} final` },
            { label: "Picks", value: counts.picks ?? 0, sub: `${counts.picksToReview ?? 0} to check` },
          ]}
        />
      )}
      {counts.teams !== undefined && (
        <Panel title="What the import created">
          <div className="divide-y divide-line/70">
            <StatRow label="Lineup starters this week" value={counts.lineupSlots ?? 0} />
            <StatRow label="Traded picks" value={counts.picksMoved ?? 0} />
            <StatRow label="Trade history entries" value={counts.tradeHistory ?? 0} sub="Read-only, imported" />
            <StatRow label="Remaining FAB known" value={`${counts.fabKnown ?? 0} of ${(counts.fabKnown ?? 0) + (counts.fabUnknown ?? 0)}`} sub="Set the rest on the accuracy report" />
            <StatRow label="Extended contracts" value={counts.extended ?? 0} />
            {counts.weekPinned ? <StatRow label="League pinned to" value={`Week ${counts.weekPinned}`} sub="The NFL feed differed at import time: unpin in Season tools" /> : null}
          </div>
        </Panel>
      )}
      {league && <InviteLinksPanel leagueId={league.id} />}
      {league && scope && canDelete && (
        <Panel title="Delete the import" subtitle="Removes this league only" info={<p>Deletes the imported league and everything in it, so you can import the file again. The uploaded file is removed too; this page keeps only the counts. Accounts are kept. Every other league is untouched.</p>}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-footnote text-muted">
              {scope.teams} teams · {scope.rosterSpots} roster spots · {scope.matchups} games · {scope.picks} picks · {scope.members} member{scope.members === 1 ? "" : "s"}
            </p>
            <DeleteImportedLeague
              runId={run.id}
              leagueName={run.leagueName}
              scope={[
                { label: "Teams", value: scope.teams },
                { label: "Members", value: scope.members },
                { label: "Invites", value: scope.invites },
                { label: "Roster spots", value: scope.rosterSpots },
                { label: "Games", value: scope.matchups },
                { label: "Picks", value: scope.picks },
                { label: "Transactions", value: scope.transactions },
                { label: "Trades", value: scope.trades },
                { label: "Chat messages", value: scope.chatMessages },
              ]}
            />
          </div>
        </Panel>
      )}
      {counts.deleted && (
        <Panel title="Deleted">
          <p className="text-footnote text-muted">
            {Object.entries(counts.deleted)
              .map(([k, v]) => `${v} ${k}`)
              .join(" · ")}
          </p>
        </Panel>
      )}
      {!league && run.status === "IMPORTED" && <Badge tone="amber">The league no longer exists</Badge>}
    </div>
  );
}
