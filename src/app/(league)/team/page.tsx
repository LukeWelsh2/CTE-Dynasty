// The Roster tab (/team) — the prototype's landing tab (docs/DESIGN.md §6.2): the team header (disc, name ▾ → Teams
// sheet, manager · record · place, cap room · waiver budget), quick tiles (Contracts · Trades · Waivers · News · More;
// in the header row from lg), the week row (Week ▾ · View ▾ · Optimize), the lineup alert (the top problem, "+N More"),
// Starters / Bench / Reserves with the width-tier columns and the lock-rule footnote.
// ?week=N picks the week (old /team?week= links keep working); ?team=<id> is commissioner mode (staged Save).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ButtonLink, EmptyState, PageHeader, TeamName } from "@/components/ui/core";
import { LineupEditor } from "@/components/team/lineup-editor";
import { RosterHeader } from "@/components/team/roster-header";
import { RosterViewProvider } from "@/components/team/sheets/view-context";
import { TeamSwitcher } from "@/components/team/team-switcher";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { capForSeason } from "@/lib/team/contracts";
import { loadRosterSheets, loadTeamPage, resolveManagedTeam } from "@/lib/team/data";
import { availableViews } from "@/lib/team/format";
import { clamp } from "@/lib/utils";

export const metadata: Metadata = { title: "Roster" };

export default async function MyTeamPage({ searchParams }: { searchParams: Promise<{ week?: string; team?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const resolved = await resolveManagedTeam(ctx, sp.team);
  if (resolved.kind === "redirect") redirect(resolved.to);
  const commishTools = ctx.isCommish && ctx.settings.commissioner.canEditLineups;

  if (resolved.kind === "none") {
    const teams = commishTools ? await db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
    return (
      <div>
        <PageHeader title="Roster" actions={commishTools ? <TeamSwitcher teams={teams} current={null} myTeamId={null} /> : undefined} />
        <EmptyState title="You Don't Manage a Team in This League">
          {commishTools ? "As commissioner you can pick any team above to manage its lineup and roster." : "Ask the commissioner for an invite to an open team, or browse every roster."}
          <div className="mt-3">
            <ButtonLink href="/teams" variant="secondary" size="sm">
              View All Teams
            </ButtonLink>
          </div>
        </EmptyState>
      </div>
    );
  }

  const { settings } = ctx;
  const maxWeek = lastFantasyWeek(settings);
  const requested = Number.parseInt(sp.week ?? "", 10);
  const week = clamp(Number.isFinite(requested) ? requested : ctx.week, 1, maxWeek);
  const [data, sheets] = await Promise.all([
    loadTeamPage(ctx, resolved.teamId, week, { manage: true, commishEdit: resolved.commishEdit, win: true }),
    loadRosterSheets(ctx, resolved.teamId),
  ]);
  const teamQuery: Record<string, string> = resolved.commishEdit ? { team: resolved.teamId } : {};
  const q = resolved.commishEdit ? `?team=${encodeURIComponent(resolved.teamId)}` : "";
  const { header } = data;
  const cap = header.cap;
  const next = cap?.bySeason.find((b) => b.season === ctx.season + 1) ?? null;

  return (
    <RosterViewProvider views={availableViews({ showSalary: data.editor.showSalary, showContracts: data.editor.showContracts })}>
      <RosterHeader
        data={header}
        teams={data.teams}
        myTeamId={ctx.myTeam?.id ?? null}
        manageOthers={commishTools}
        commishNote={
          resolved.commishEdit ? (
            <>
              You&apos;re editing <TeamName team={header.team} wrap />
              &apos;s lineup and roster. Lineup changes save when you tap Save, and every change is logged.
            </>
          ) : undefined
        }
        sheets={{
          waivers: sheets.waivers,
          news: sheets.news,
          timezone: settings.general.timezone,
          live: { leagueId: ctx.league.id, asOf: data.editor.asOf },
          links: {
            insights: `/team/insights${q}`,
            contracts: `/team/contracts${q}`,
            picks: `/team/picks${q}`,
            keepers: settings.keepers.enabled ? `/team/keepers${q}` : null,
            transactions: `/transactions?team=${encodeURIComponent(resolved.teamId)}`,
            matchup: header.matchup ? `/scoring/${header.matchup.id}` : null,
            manageAnother: commishTools,
          },
        }}
      />
      <LineupEditor
        key={`${resolved.teamId}-${week}`}
        data={data.editor}
        deadCap={data.deadCap}
        weekNav={{ basePath: "/team", week, currentWeek: ctx.week, maxWeek, extraQuery: teamQuery }}
        capChips={cap ? { roomNow: cap.space, nextSeason: next ? capForSeason(settings, 1) - next.committed : null } : null}
        win={data.win}
      />
    </RosterViewProvider>
  );
}
