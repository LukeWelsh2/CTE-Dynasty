// /managers — every manager, grouped by division: the team disc, the manager's name (YOU tag, commissioner shield,
// titles), the team in the grey line and this season's record as context. Standings owns the ranks and points (I-173:
// no division place, no PF here). An open team reads as its team name with an OPEN TEAM tag and its former manager
// (or "No manager") in the grey line. A row opens the manager's profile (an open team: the team page); the chat
// bubble opens a DM.
import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { loadLeagueHistory, loadStandings, managerSummaries } from "@/lib/stats/load";
import type { StandingRow } from "@/lib/standings";
import { Avatar, EmptyState, PageFrame, PageHeader, SectionBar, TeamLogo, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { DiscRow, NumCol } from "@/components/community/bits";
import { DmButton } from "@/components/community/dm-button";
import { record } from "@/lib/utils";

export const metadata: Metadata = { title: "Managers" };

const FLAT = "[&>li+li]:border-t [&>li+li]:border-line";

export default async function ManagersPage() {
  const ctx = await getLeagueContext();
  const [members, summaries, standings, history] = await Promise.all([
    db.leagueMember.findMany({
      where: { leagueId: ctx.league.id },
      include: { user: { include: { profile: true } }, team: true },
      orderBy: { joinedAt: "asc" },
    }),
    managerSummaries(ctx),
    loadStandings(ctx.league.id, ctx.season, ctx.settings),
    loadLeagueHistory(ctx.league.id, ctx.season),
  ]);
  const trophy = ctx.settings.general.championTrophyName || "Championship";
  const divisions = ctx.settings.general.divisions;
  const divName = (id: string | null | undefined) => divisions.find((d) => d.id === id)?.name ?? null;
  const memberByTeam = new Map(members.filter((m) => m.teamId).map((m) => [m.teamId!, m]));
  const managersWithoutTeam = members.filter((m) => !m.teamId || !standings.some((s) => s.team.id === m.teamId));
  // an open team's former manager: the latest archived season's owner who is no longer in the league
  const formerManager = (teamId: string): string | null => {
    const last = history.teamSeasons.filter((ts) => ts.teamId === teamId && ts.ownerId).sort((a, b) => b.season - a.season)[0];
    const who = last?.ownerId ? history.managers.get(last.ownerId) : undefined;
    return who && !who.isMember ? who.name : null;
  };

  // division groups in the settings' order (by standing inside each, as the league reads them); teams outside every
  // division last
  const groups: { key: string; title: string; rows: StandingRow[] }[] = [];
  for (const d of divisions) {
    const rows = standings.filter((s) => s.team.division === d.id).sort((a, b) => (a.divisionRank || 99) - (b.divisionRank || 99) || a.rank - b.rank);
    if (rows.length) groups.push({ key: d.id, title: /division$/i.test(d.name) ? d.name : `${d.name} Division`, rows });
  }
  const rest = standings.filter((s) => !divName(s.team.division)).sort((a, b) => a.rank - b.rank);
  if (rest.length) groups.push({ key: "_all", title: groups.length ? "Other Teams" : "Teams", rows: rest });
  const played = standings.some((s) => s.wins + s.losses + s.ties > 0);

  return (
    <PageFrame width="reading">
      <PageHeader title="Managers" kicker={`${members.length} ${members.length === 1 ? "Manager" : "Managers"} · ${ctx.season} Season`} />
      {standings.length === 0 && members.length === 0 ? (
        <EmptyState title="No Managers Yet">Managers appear here once they join with the league invite code.</EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <SectionBar key={g.key} title={g.title}>
              <ul className={FLAT}>
                {g.rows.map((s) => {
                  const m = memberByTeam.get(s.team.id);
                  // this season's record as context (Standings owns the ranks and points)
                  const right = played ? <NumCol label="Record" value={record(s.wins, s.losses, s.ties)} /> : null;
                  if (!m) {
                    const former = formerManager(s.team.id);
                    return (
                      <li key={s.team.id} className="flex items-center">
                        <DiscRow
                          href={`/teams/${s.team.id}`}
                          className="min-w-0 flex-1"
                          lead={<TeamLogo team={s.team} size={40} round />}
                          title={<TeamName team={s.team} wrap />}
                          titleText={s.team.name}
                          tag="Open Team"
                          sub={former ? `Former manager: ${former}` : "No manager"}
                          right={right}
                        />
                        <span className="w-10 shrink-0" aria-hidden />
                      </li>
                    );
                  }
                  const name = m.user.profile?.displayName?.trim() || m.user.name;
                  const sum = summaries.get(m.userId);
                  const me = m.userId === ctx.user.id;
                  const commish = m.role === "COMMISSIONER" || m.role === "CO_COMMISSIONER";
                  const titles = sum?.titles ?? 0;
                  const allTime = sum && sum.seasons > 1 ? `${record(sum.allTime.wins, sum.allTime.losses, sum.allTime.ties)} all-time` : null;
                  return (
                    <li key={s.team.id} className="flex items-center">
                      <DiscRow
                        href={`/managers/${m.userId}`}
                        className="min-w-0 flex-1"
                        lead={<TeamLogo team={s.team} size={40} round />}
                        titleText={name}
                        title={
                          <>
                            {name}
                            {commish && <ShieldCheck size={14} className="ml-1 inline-block shrink-0 align-[-2px] text-muted" aria-label={m.role === "COMMISSIONER" ? "Commissioner" : "Co-commissioner"} />}
                          </>
                        }
                        mine={me}
                        tag={
                          titles > 0 ? (
                            <span className="numeral inline-flex items-center gap-0.5 text-ink" title={`${titles} × ${trophy}`}>
                              <Icon name="trophy" size={12} className="text-gold" /> {titles}
                            </span>
                          ) : undefined
                        }
                        sub={allTime ? `${s.team.name} · ${allTime}` : s.team.name}
                        right={right}
                      />
                      <span className="flex w-10 shrink-0 justify-end">{!me && <DmButton userId={m.userId} iconOnly label={`Message ${name}`} className="-mr-2" />}</span>
                    </li>
                  );
                })}
              </ul>
            </SectionBar>
          ))}

          {managersWithoutTeam.length > 0 && (
            <SectionBar title="Without a Team">
              <ul className={FLAT}>
                {managersWithoutTeam.map((m) => {
                  const name = m.user.profile?.displayName?.trim() || m.user.name;
                  const me = m.userId === ctx.user.id;
                  return (
                    <li key={m.id} className="flex items-center">
                      <DiscRow
                        href={`/managers/${m.userId}`}
                        className="min-w-0 flex-1"
                        lead={<Avatar name={name} src={m.user.avatarUrl} size={40} />}
                        title={name}
                        mine={me}
                        sub={m.role === "COMMISSIONER" ? "Commissioner" : m.role === "CO_COMMISSIONER" ? "Co-commissioner" : "No team"}
                      />
                      <span className="flex w-10 shrink-0 justify-end">{!me && <DmButton userId={m.userId} iconOnly label={`Message ${name}`} className="-mr-2" />}</span>
                    </li>
                  );
                })}
              </ul>
            </SectionBar>
          )}
        </div>
      )}
    </PageFrame>
  );
}
