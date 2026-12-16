// League settings editor — "What are the league's rules, and how do I change one?". The head (version + when it
// changed, who saved it) with the commissioner strip under it; the sections as a switch row on phones and tablets
// (locked sections carry a lock) or a left rail from lg, the section's description as a note, then one collapsible
// bar per group (SettingsSectionForm); History lists every saved version with a revert.
// General also carries the League Logo bar (League.logoUrl, not a settings field: saved at once, audit-logged; read-only
// without full powers, like the settings).
import Link from "next/link";
import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { BarTotal, Collapsible, MoreLink, Note, PageHeader, TabLinks } from "@/components/ui/core";
import { ImageUpload } from "@/components/community/image-upload";
import { CteMark, LeagueMark } from "@/components/ui/league-mark";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { SettingsSectionForm } from "@/components/commissioner/settings-form";
import { SettingsHistory } from "@/components/commissioner/settings-history";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { SECTIONS, SECTION_BY_KEY, isEditableSection } from "@/lib/commissioner/settings-meta";
import { changedWords, sectionLock } from "@/lib/commissioner/settings-logic";
import { hasFullPowers } from "@/lib/commissioner/server";
import { fmtDateTime } from "@/lib/commissioner/time";
import { cn } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/settings"];
export const metadata: Metadata = { title: PAGE.title };

const PAGE_SIZE = 20;

export default async function CommissionerSettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const ctx = await requireCommissioner();
  const sp = await searchParams;
  const tab = sp.tab === "history" ? "history" : sp.tab && isEditableSection(sp.tab) ? sp.tab : "general";
  const page = Math.max(1, Number(sp.page) || 1);
  const { league, settings } = ctx;
  const tz = settings.general.timezone;

  const [teams, latest, undroppable] = await Promise.all([
    db.team.findMany({ where: { leagueId: league.id }, orderBy: { name: "asc" }, select: { id: true, name: true, abbrev: true } }),
    db.leagueSettingsHistory.findFirst({ where: { leagueId: league.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true, changedById: true } }),
    settings.waivers.undroppablePlayerIds.length
      ? db.player.findMany({ where: { id: { in: settings.waivers.undroppablePlayerIds } }, select: { id: true, fullName: true, position: true, team: true } })
      : Promise.resolve([]),
  ]);
  const latestBy = latest?.changedById ? await db.user.findUnique({ where: { id: latest.changedById }, select: { name: true } }) : null;
  const canEdit = hasFullPowers(ctx);
  const playerNames = Object.fromEntries(undroppable.map((p) => [p.id, `${p.fullName} (${p.position}${p.team ? ` ${p.team}` : ""})`]));

  // scoring has its own page in the commissioner strip, so it isn't repeated here
  const sections = [
    ...SECTIONS.map((s) => ({ key: s.key as string, label: s.label, href: `/commissioner/settings?tab=${s.key}`, locked: sectionLock(settings, s.key, league.phase).locked })),
    { key: "history", label: "History", href: "/commissioner/settings?tab=history", locked: false },
  ];
  const tabs = sections.map((s) => ({
    key: s.key,
    href: s.href,
    label: s.locked ? (
      <span className="inline-flex items-center gap-1">
        {s.label}
        <Lock size={12} aria-label="locked" />
      </span>
    ) : (
      s.label
    ),
  }));

  let history = null;
  if (tab === "history") {
    const rows = await db.leagueSettingsHistory.findMany({
      where: { leagueId: league.id },
      orderBy: { version: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
    });
    const userIds = [...new Set(rows.map((r) => r.changedById).filter((x): x is string => !!x))];
    const users = userIds.length ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    history = {
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, changedBy: r.changedById ? names.get(r.changedById) ?? "Former member" : null })),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  const sectionMeta = tab !== "history" ? SECTION_BY_KEY[tab] : null;
  const savedAt = latest ? fmtDateTime(latest.createdAt, tz, { withYear: true }) : null;

  return (
    <div>
      <PageHeader
        title={PAGE.title}
        shortTitle={PAGE.short}
        kicker={`Version ${league.settingsVersion} · ${latest ? changedWords(latest.createdAt, tz) : "Original Settings"}`}
        subtitle={latest ? <span title={savedAt ?? undefined}>{latestBy ? `Saved by ${latestBy.name}` : `Saved ${savedAt}`}</span> : undefined}
        actions={<MoreLink href="/rules">Rulebook</MoreLink>}
        nav={<CommishNav active="/commissioner/settings" />}
      />
      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        {/* from lg: the sections as a left rail (History always in view) */}
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-4 space-y-0.5">
            {sections.map((s) => (
              <li key={s.key} className={cn(s.key === "history" && "mt-2 border-t border-line pt-2")}>
                <Link
                  href={s.href}
                  aria-current={s.key === tab ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-tile px-3 text-callout transition-colors duration-press active:bg-pressed active:duration-0",
                    s.key === tab ? "bg-sunken font-semibold text-ink" : "text-muted [@media(hover:hover)]:hover:bg-sunken [@media(hover:hover)]:hover:text-ink",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  {s.locked && <Lock size={12} aria-label="locked" className="shrink-0" />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          {/* below lg: the sections as a switch (a chip row when they don't fit) */}
          <TabLinks tabs={tabs} active={tab} variant="switch" ariaLabel="Settings sections" className="mb-1 lg:hidden" />
          <Note className="mb-2">
            {sectionMeta ? (
              <>
                {sectionMeta.description} Every save is a new version you can revert under{" "}
                <Link href="/commissioner/settings?tab=history" className="link">
                  History
                </Link>
                .
              </>
            ) : (
              "Every saved version, newest first, with what changed. A revert is saved as a new version, so it can be undone too."
            )}
          </Note>

          {history ? (
            <SettingsHistory
              rows={history.rows}
              currentVersion={league.settingsVersion}
              lookups={{ teams: new Map(teams.map((t) => [t.id, t.name])), players: new Map(Object.entries(playerNames)), tz }}
              tz={tz}
              canRevert={canEdit}
              page={page}
              hasMore={history.hasMore}
              current={JSON.parse(JSON.stringify(settings))}
              voteSections={(["scoring", ...SECTIONS.map((s) => s.key)] as const).filter((s) => sectionLock(settings, s, league.phase).requiresVote)}
              voters={teams.length}
            />
          ) : (
            <>
              {tab === "general" && (
                <section id="g-league-logo" className="mb-2 scroll-mt-3">
                  <Collapsible variant="bar" summary="League Logo" meta={<BarTotal label="Showing" value={league.logoUrl ? "Custom Logo" : "League Mark"} />} bodyClassName="pb-4 pt-2">
                    <p className="pb-3 text-footnote text-muted">
                      Shown next to the league name: in the top bar on computers, at the top of the League page and in the ⋯ menu on phones. Without one, the blue
                      CTE mark shows (the trophy disc on the League page). Saved as soon as you pick an image.
                    </p>
                    {canEdit ? (
                      <ImageUpload target={{ kind: "league" }} current={league.logoUrl} label="Current Logo" hint="A square image looks best · PNG, JPEG, WebP or GIF · up to 2 MB" fallback={<CteMark size={64} />} size={80} />
                    ) : (
                      // like the league name: co-commissioners without full powers see the logo but can't change it
                      <div className="flex items-center gap-3">
                        <LeagueMark logoUrl={league.logoUrl} size={80} />
                        <div className="min-w-0">
                          <div className="text-headline">Current Logo</div>
                          <p className="mt-1 text-footnote text-muted">Only the commissioner, or a co-commissioner with full powers, can change the league logo.</p>
                        </div>
                      </div>
                    )}
                  </Collapsible>
                </section>
              )}
              <SettingsSectionForm
                key={`${tab}-${league.settingsVersion}`}
                section={tab as Exclude<typeof tab, "history">}
                initial={JSON.parse(JSON.stringify(settings[tab as Exclude<typeof tab, "history">]))}
                settings={JSON.parse(JSON.stringify(settings))}
                teams={teams}
                players={playerNames}
                version={league.settingsVersion}
                lock={sectionLock(settings, tab as Exclude<typeof tab, "history">, league.phase)}
                notifyDefault={settings.notifications.settingsChangeNotifyDefault}
                canEdit={canEdit}
                readOnlyReason="Co-commissioners can view but not change league settings (the commissioner can grant full powers under Commissioner)."
                week={ctx.week}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
