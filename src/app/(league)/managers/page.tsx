// /managers — every manager, grouped by division like the standings: the team disc, the manager's name (YOU tag,
// commissioner shield, titles), "Team · 1st in East" and this season's RECORD and PF. An open team reads "Open Team"
// with a NO MANAGER tag. A row opens the manager's profile (an open team: the team page); the chat bubble opens a DM.
import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { loadStandings, managerSummaries } from "@/lib/stats/load";
import type { StandingRow } from "@/lib/standings";
import { Avatar, EmptyState, PageHeader, SectionBar, TeamLogo, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { DiscRow, NumCol, fmtRecord } from "@/components/community/bits";
import { DmButton } from "@/components/community/dm-button";
import { fmtPts, ordinal } from "@/lib/utils";

export const metadata: Metadata = { title: "Managers" };

const FLAT = "[&>li+li]:border-t [&>li+li]:border-line";

export default async function ManagersPage() {
  const ctx = await getLeagueContext();
  const [members, summaries, standings] = await Promise.all([
    db.leagueMember.findMany({
      where: { leagueId: ctx.league.id },
      include: { user: { include: { profile: true } }, team: true },
      orderBy: { joinedAt: "asc" },
    }),
    managerSummaries(ctx),
    loadStandings(ctx.league.id, ctx.season, ctx.settings),
  ]);
  const trophy = ctx.settings.general.championTrophyName || "Championship";
  const divisions = ctx.settings.general.divisions;
  const divName = (id: string | null | undefined) => divisions.find((d) => d.id === id)?.name ?? null;
  const memberByTeam = new Map(members.filter((m) => m.teamId).map((m) => [m.teamId!, m]));
  const managersWithoutTeam = members.filter((m) => !m.teamId || !standings.some((s) => s.team.id === m.teamId));

  // division groups in the settings' order; teams outside every division last
  const groups: { key: string; title: string; short: string | null; rows: StandingRow[] }[] = [];
  for (const d of divisions) {
    const rows = standings.filter((s) => s.team.division === d.id).sort((a, b) => (a.divisionRank || 99) - (b.divisionRank || 99) || a.rank - b.rank);
    if (rows.length) groups.push({ key: d.id, title: /division$/i.test(d.name) ? d.name : `${d.name} Division`, short: d.name, rows });
  }
  const rest = standings.filter((s) => !divName(s.team.division)).sort((a, b) => a.rank - b.rank);
  if (rest.length) groups.push({ key: "_all", title: groups.length ? "Other Teams" : "Teams", short: null, rows: rest });
  const played = standings.some((s) => s.wins + s.losses + s.ties > 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Managers" subtitle={`${members.length} managers · ${ctx.season} season`} />
      {standings.length === 0 && members.length === 0 ? (
        <EmptyState title="No Managers Yet">Managers appear here once they join with the league invite code.</EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <SectionBar key={g.key} title={g.title}>
              <ul className={FLAT}>
                {g.rows.map((s) => {
                  const m = memberByTeam.get(s.team.id);
                  // "Team · 1st in East" (phones under 430px drop "in East": the bar above already names the division).
                  // A manager's row names the manager above, so the team carries no first name; an open team's line
                  // shows the manager to invite's first name when the commissioner set one (§4.4)
                  const sub = (
                    <>
                      {m ? s.team.name : <TeamName team={s.team} wrap />}
                      {played && (
                        <>
                          {" · "}
                          {ordinal(g.short ? s.divisionRank : s.rank)}
                          {g.short && <span className="max-[429px]:hidden"> in {g.short}</span>}
                        </>
                      )}
                    </>
                  );
                  const right = (
                    <>
                      <NumCol label="Record" value={fmtRecord(s.wins, s.losses, s.ties)} />
                      <NumCol label="PF" value={fmtPts(s.pointsFor, 1)} wide />
                    </>
                  );
                  if (!m)
                    return (
                      <li key={s.team.id} className="flex items-center">
                        <DiscRow href={`/teams/${s.team.id}`} className="min-w-0 flex-1" lead={<TeamLogo team={s.team} size={40} round />} title="Open Team" tag="No Manager" sub={sub} right={right} />
                        <span className="w-10 shrink-0" aria-hidden />
                      </li>
                    );
                  const name = m.user.profile?.displayName?.trim() || m.user.name;
                  const sum = summaries.get(m.userId);
                  const me = m.userId === ctx.user.id;
                  const commish = m.role === "COMMISSIONER" || m.role === "CO_COMMISSIONER";
                  const titles = sum?.titles ?? 0;
                  const allTime = sum && sum.seasons > 1 ? `${fmtRecord(sum.allTime.wins, sum.allTime.losses, sum.allTime.ties)} all-time` : null;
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
                        sub={
                          <>
                            {sub}
                            {allTime && ` · ${allTime}`}
                          </>
                        }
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
    </div>
  );
}
