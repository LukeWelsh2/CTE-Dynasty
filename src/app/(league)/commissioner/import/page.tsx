// Commissioner › Import League — "Upload a league export file to import". Kicker + title + sub-line + CommishNav →
// (inside an imported league) This League Was Imported: links to its accuracy report, invite links and import details
// → Upload a League File: the upload itself (a demo account sees why it can't import and the steps to make its own
// account, flat on the page) → Imports: earlier runs. The command-line route sits behind the upload bar's ⓘ.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Alert, Badge, BarTotal, ListRow, PageHeader, Panel, type BadgeTone } from "@/components/ui/core";
import { BundleUpload, OwnerSignupLink } from "@/components/import/import-tools";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { DEMO_IMPORT_ERROR, importRunForLeague } from "@/lib/import/server";
import { openOwnerInvite, ownerSignupLink } from "@/lib/import/owner-invite";
import { isDemoEmail } from "@/lib/site";
import { fmtDateTime } from "@/lib/commissioner/time";

const PAGE = PAGE_TITLES["/commissioner/import"];
export const metadata = { title: PAGE.title };

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: "Review", tone: "brand" },
  IMPORTING: { label: "Importing", tone: "warn" },
  IMPORTED: { label: "Imported", tone: "win" },
  DELETED: { label: "Deleted", tone: "faint" },
  DISCARDED: { label: "Discarded", tone: "faint" },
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
    <div>
      <PageHeader kicker="Commissioner" title={PAGE.title} shortTitle={PAGE.short} subtitle="Move a league here from another site" nav={<CommishNav active="/commissioner/import" />} />

      <div className="space-y-8">
        {here && (
          <Panel variant="bar" title="This League Was Imported" actions={here.importedAt ? <BarTotal label="On" value={fmtDateTime(here.importedAt, tz, { dateOnly: true })} /> : undefined}>
            <ul className="divide-y divide-line">
              <ListRow className="px-0" href="/commissioner/import/accuracy" title="Accuracy Report" subtitle="Standings, rosters and picks against the league file" chevron />
              <ListRow className="px-0" href="/commissioner/import/accuracy#invites" title="Invite Links" subtitle="One link per team" chevron />
              <ListRow className="px-0" href={`/commissioner/import/${here.id}`} title="Import Details" subtitle="What was created · delete the import" chevron />
            </ul>
          </Panel>
        )}

        <Panel
          variant="bar"
          title="Upload a League File"
          subtitle="The league bundle (.json) built from the old site's exports."
          info={
            <>
              <p>
                The league file holds the whole league from the old site: teams with divisions and conferences, every roster with salaries and contracts, the full schedule with final scores, rookie picks, the trade
                history and waiver budget. Nothing is saved to a league until you review it and tap Import.
              </p>
              <p>The import always creates a new league. The league you&apos;re in now and every other league stay exactly as they are.</p>
              <p>
                From the command line: <code className="font-mono">npm run import:league -- league.json --dry-run</code>, then <code className="font-mono">--user your@email</code> to import with your own account.{" "}
                <Link href="/commissioner/members">Members</Link> has every invite.
              </p>
            </>
          }
        >
          <div className="pt-3">
            {demo ? (
              <div className="space-y-5">
                <Alert tone="warn" icon>
                  {DEMO_IMPORT_ERROR}
                </Alert>
                <OwnerSignupLink initial={ownerInvite ? { link: ownerSignupLink(ownerInvite.code), expires: fmtDateTime(ownerInvite.expiresAt, tz) } : null} />
              </div>
            ) : (
              <>
                <p className="mb-3 text-callout text-muted">
                  You&apos;re signed in as <span className="font-semibold text-ink">{ctx.user.email}</span>. The account that imports becomes the new league&apos;s commissioner and manages the team you pick.
                </p>
                <BundleUpload />
              </>
            )}
          </div>
        </Panel>

        {runs.length > 0 && (
          <Panel variant="bar" title="Imports" subtitle="Drafts keep your review choices until you import or discard them.">
            <ul className="divide-y divide-line">
              {runs.map((r) => {
                const s = STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
                return (
                  <ListRow
                    key={r.id}
                    className="px-0"
                    href={`/commissioner/import/${r.id}`}
                    title={r.leagueName}
                    subtitle={`${r.season} season · ${r.importedAt ? `imported ${fmtDateTime(r.importedAt, tz, { dateOnly: true })}` : `uploaded ${fmtDateTime(r.createdAt, tz, { dateOnly: true })}`}`}
                    trailing={
                      <Badge variant="status" tone={s.tone}>
                        {s.label}
                      </Badge>
                    }
                    chevron
                  />
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
