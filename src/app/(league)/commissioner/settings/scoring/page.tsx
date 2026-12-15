// Scoring rules — "What does every stat score, and how do I change it?". The head (version + when the rules last
// changed, who saved them) with the commissioner strip under it, then the editor's ruled sections: Basics (preset),
// Points per Stat (how many stats score), Position Overrides, Milestone Bonuses, … — each count sits on its bar.
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { MoreLink, PageHeader } from "@/components/ui/core";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { ScoringEditor } from "@/components/commissioner/scoring-editor";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { changedWords, sectionLock } from "@/lib/commissioner/settings-logic";
import { hasFullPowers } from "@/lib/commissioner/server";
import { fmtDateTime } from "@/lib/commissioner/time";

const PAGE = PAGE_TITLES["/commissioner/settings/scoring"];
export const metadata: Metadata = { title: PAGE.title };

export default async function ScoringSettingsPage() {
  const ctx = await requireCommissioner();
  const { league, settings } = ctx;
  const tz = settings.general.timezone;
  const [last, voters] = await Promise.all([
    db.leagueSettingsHistory.findFirst({ where: { leagueId: league.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true, changedById: true } }),
    db.team.count({ where: { leagueId: league.id } }),
  ]);
  const savedBy = last?.changedById ? await db.user.findUnique({ where: { id: last.changedById }, select: { name: true } }) : null;
  const lock = sectionLock(settings, "scoring", league.phase);
  const savedAt = last ? fmtDateTime(last.createdAt, tz, { withYear: true }) : null;

  return (
    <div>
      <PageHeader
        title={PAGE.title}
        shortTitle={PAGE.short}
        kicker={`Version ${league.settingsVersion} · ${last ? changedWords(last.createdAt, tz) : "Original Settings"}`}
        subtitle={last ? <span title={savedAt ?? undefined}>{savedBy ? `Saved by ${savedBy.name}` : `Saved ${savedAt}`}</span> : undefined}
        actions={
          <span className="flex items-center gap-4">
            <MoreLink href="/commissioner/settings?tab=history">History</MoreLink>
            <MoreLink href="/rules#scoring">Rulebook</MoreLink>
          </span>
        }
        nav={<CommishNav active="/commissioner/settings/scoring" />}
      />
      <ScoringEditor
        key={league.settingsVersion}
        initial={JSON.parse(JSON.stringify(settings.scoring))}
        idpEnabled={settings.roster.idpEnabled}
        version={league.settingsVersion}
        notifyDefault={settings.notifications.settingsChangeNotifyDefault}
        locked={lock.locked}
        requiresVote={lock.requiresVote}
        voters={voters}
        voteThreshold={settings.commissioner.voteThresholdPercent}
        canEdit={hasFullPowers(ctx)}
        week={ctx.week}
      />
    </div>
  );
}
