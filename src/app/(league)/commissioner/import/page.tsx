// Import league — "Move a whole league here from CBS": upload the league file (bundle JSON), review it (dry run),
// import it as a new league. Lists earlier imports; inside an imported league, links to its accuracy report.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Alert, Badge, ListGroup, ListRow, PageHeader, Panel } from "@/components/ui/core";
import { BundleUpload, OwnerSignupLink } from "@/components/import/import-tools";
import { DEMO_IMPORT_ERROR, importRunForLeague } from "@/lib/import/server";
import { openOwnerInvite, ownerSignupLink } from "@/lib/import/owner-invite";
import { isDemoEmail } from "@/lib/site";
import { fmtDateTime } from "@/lib/commissioner/time";

export const metadata = { title: "Import league" };

const STATUS: Record<string, { label: string; tone: "brand" | "green" | "neutral" | "amber" }> = {
  DRAFT: { label: "Review", tone: "brand" },
  IMPORTING: { label: "Importing", tone: "amber" },
  IMPORTED: { label: "Imported", tone: "green" },
  DELETED: { label: "Deleted", tone: "neutral" },
  DISCARDED: { label: "Discarded", tone: "neutral" },
};

export default async function ImportPage() {
  const ctx = await requireCommissioner();
  const tz = ctx.settings.general.timezone;
  // the same reach as canAccessRun: my own drafts and closed runs, and the imports of leagues I'm a commissioner of
  // (site admins see no more: a run holds real names, rosters and invite links)
  const commishOf = ctx.memberships.filter((m) => m.role === "COMMISSIONER" || m.role === "CO_COMMISSIONER").map((m) => m.leagueId);
  const demo = isDemoEmail(ctx.user.email);
  const [runs, here, ownerInvite] = await Promise.all([
    db.importRun.findMany({
      where: { OR: [{ createdById: ctx.user.id, status: { not: "IMPORTED" } }, { status: "IMPORTED", leagueId: { in: commishOf } }] },
      select: { id: true, status: true, leagueName: true, season: true, createdAt: true, importedAt: true, leagueId: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    importRunForLeague(ctx.league.id),
    // a demo commissioner's open "create your own account" link, shown again after a reload
    demo ? openOwnerInvite(ctx.league.id, ctx.user.id) : null,
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Import league" subtitle="Move a league here from another site" />

      {here && (
        <Panel title="This league was imported" subtitle={`Imported · ${here.importedAt ? fmtDateTime(here.importedAt, tz) : ""}`} noPad>
          <ul className="divide-y divide-line/70 border-t border-line/70">
            <ListRow href="/commissioner/import/accuracy" title="Accuracy report" subtitle="Standings, rosters and picks against the league file" chevron />
            <ListRow href="/commissioner/import/accuracy#invites" title="Invite links" subtitle="One link per team" chevron />
            <ListRow href={`/commissioner/import/${here.id}`} title="Import details" subtitle="What was created · delete the import" chevron />
          </ul>
        </Panel>
      )}

      <Panel
        title="Upload a league file"
        subtitle="The league bundle (.json) built from the old site's exports"
        info={
          <>
            <p>
              The league file holds the whole league from the old site: teams with divisions and conferences, every roster with salaries and contracts, the full schedule with final scores, rookie picks, the trade
              history and FAB. Nothing is saved to a league until you review it and tap Import.
            </p>
            <p className="mt-2">The import always creates a new league. The league you&apos;re in now and every other league stay exactly as they are.</p>
          </>
        }
      >
        {demo ? (
          <>
            <Alert tone="warn" icon>
              {DEMO_IMPORT_ERROR}
            </Alert>
            <OwnerSignupLink initial={ownerInvite ? { link: ownerSignupLink(ownerInvite.code), expires: fmtDateTime(ownerInvite.expiresAt, tz) } : null} />
          </>
        ) : (
          <>
            <p className="mb-3 text-footnote text-muted">
              You&apos;re signed in as <span className="font-semibold text-ink">{ctx.user.email}</span>. The account that imports becomes the new league&apos;s commissioner and manages the team you pick.
            </p>
            <BundleUpload />
          </>
        )}
      </Panel>

      {runs.length > 0 && (
        <ListGroup title="Imports" footer="Drafts keep your review choices until you import or discard them.">
          {runs.map((r) => {
            const s = STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
            return (
              <ListRow
                key={r.id}
                href={`/commissioner/import/${r.id}`}
                title={r.leagueName}
                subtitle={`${r.season} season · ${r.importedAt ? `imported ${fmtDateTime(r.importedAt, tz)}` : `uploaded ${fmtDateTime(r.createdAt, tz)}`}`}
                trailing={<Badge tone={s.tone}>{s.label}</Badge>}
                chevron
              />
            );
          })}
        </ListGroup>
      )}
      <p className="px-1 text-footnote text-muted">
        Command line: <code className="font-mono">npm run import:league -- league.json --dry-run</code>, then <code className="font-mono">--user your@email</code> to import with your own account.{" "}
        <Link href="/commissioner/members" className="link">
          Members
        </Link>{" "}
        has every invite.
      </p>
    </div>
  );
}
