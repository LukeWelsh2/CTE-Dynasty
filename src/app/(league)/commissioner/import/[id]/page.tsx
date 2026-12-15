// One league import: the dry-run review while it's a draft (resolve or confirm everything, then Import), or the
// result once imported (what was created, open the league, invite links, delete the imported league). Both states
// keep the commissioner strip under the title, with Import marked.
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { switchLeagueAction } from "@/lib/auth/actions";
import { Alert, Badge, buttonClass, ButtonLink, PageHeader, Panel, SummaryStrip } from "@/components/ui/core";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { StatRow } from "@/components/ui/viz";
import { ImportReview } from "@/components/import/import-review";
import { DeleteImportedLeague, DiscardDraftButton, RosterCsvReplace } from "@/components/import/import-tools";
import { InviteLinksPanel } from "@/components/import/invite-links";
import { buildReview, canAccessRun, canDeleteRunLeague, deleteScope, importActorProblem, type ImportCounts } from "@/lib/import/server";
import { getNflState } from "@/lib/nfl/state";
import { fmtDateTime } from "@/lib/commissioner/time";

export const metadata = { title: "Import Review" };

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
          title="Import Review"
          shortTitle="Review"
          subtitle={`${review.bundle.league.name} · nothing is saved until you import`}
          nav={<CommishNav active="/commissioner/import" />}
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
    <div>
      <PageHeader
        kicker={`${run.season} Season`}
        title={run.leagueName}
        shortTitle="Import"
        subtitle={run.status === "IMPORTED" ? `Imported ${run.importedAt ? fmtDateTime(run.importedAt, tz) : ""}` : run.status === "DELETED" ? `Deleted ${run.deletedAt ? fmtDateTime(run.deletedAt, tz) : ""}` : (STATUS_LINE[run.status] ?? run.status.toLowerCase())}
        nav={<CommishNav active="/commissioner/import" />}
        actions={
          league && !inLeague ? (
            <form action={switchLeagueAction}>
              <input type="hidden" name="leagueId" value={league.id} />
              <button className={buttonClass("primary", "md")}>Open the League</button>
            </form>
          ) : league ? (
            <ButtonLink href="/commissioner/import/accuracy" variant="primary">
              Accuracy Report
            </ButtonLink>
          ) : undefined
        }
      />
      <div className="space-y-8">
        {run.status === "IMPORTING" && <Alert tone="warn" icon>This import is running. Refresh in a moment.</Alert>}
        {league?.weekOverride ? (
          <Alert tone="warn" icon>
            {league.name} is pinned to Week {league.weekOverride}
            {nfl.season === league.season ? ` while the NFL is in Week ${nfl.week}` : ""}. It stays on that week until a commissioner presses Follow the NFL under League Week on{" "}
            {inLeague ? (
              <Link href="/commissioner/season#week" className="link">
                Season
              </Link>
            ) : (
              "Season"
            )}
            . Until then the Week figure on Season reads Pinned.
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
          <Panel variant="bar" title="What the Import Created">
            <div className="divide-y divide-line">
              <StatRow label="Lineup Starters This Week" value={counts.lineupSlots ?? 0} />
              <StatRow label="Traded Picks" value={counts.picksMoved ?? 0} />
              <StatRow label="Trade History Entries" value={counts.tradeHistory ?? 0} sub="Read-only, imported" />
              <StatRow label="Remaining Waiver Budget Known" value={`${counts.fabKnown ?? 0} of ${(counts.fabKnown ?? 0) + (counts.fabUnknown ?? 0)}`} sub="Set the rest on the accuracy report" />
              <StatRow label="Extended Contracts" value={counts.extended ?? 0} />
              {counts.weekPinned ? <StatRow label="League Pinned To" value={`Week ${counts.weekPinned}`} sub="The NFL feed differed at import time" /> : null}
            </div>
          </Panel>
        )}
        {league && <InviteLinksPanel leagueId={league.id} />}
        {league && scope && canDelete && (
          <Panel variant="bar" title="Delete the Import" subtitle="Removes this league only." info={<p>Deletes the imported league and everything in it, so you can import the file again. The uploaded file is removed too; this page keeps only the counts. Accounts are kept. Every other league is untouched.</p>}>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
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
                  { label: "Roster Spots", value: scope.rosterSpots },
                  { label: "Games", value: scope.matchups },
                  { label: "Picks", value: scope.picks },
                  { label: "Transactions", value: scope.transactions },
                  { label: "Trades", value: scope.trades },
                  { label: "Chat Messages", value: scope.chatMessages },
                ]}
              />
            </div>
          </Panel>
        )}
        {counts.deleted && (
          <Panel variant="bar" title="Deleted">
            <p className="py-3 text-footnote text-muted">
              {Object.entries(counts.deleted)
                .map(([k, v]) => `${v} ${k}`)
                .join(" · ")}
            </p>
          </Panel>
        )}
        {!league && run.status === "IMPORTED" && (
          <Badge variant="status" tone="warn">
            The League No Longer Exists
          </Badge>
        )}
      </div>
    </div>
  );
}

// a run's status as the sub-line says it when the run is neither imported nor deleted
const STATUS_LINE: Record<string, string> = { DRAFT: "In review", IMPORTING: "Importing", DISCARDED: "Discarded" };
