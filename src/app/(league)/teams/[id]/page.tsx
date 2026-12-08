// Any team's page — the prototype's other-team roster (REF/10; docs/DESIGN.md §6.2): S2-A's roster header in its
// "other" variant (disc, name ▾ → Teams sheet, manager · record · place, cap room · division) with the My Team ·
// Message · Trades tiles (+ Manage for a commissioner), then the week row (no Optimize) and the read-only roster rows
// (Starters, Bench, Reserves with IR open when it holds a player, Dead Money). Below the roster, every section the
// page had keeps a grey section bar: Season (record, PF/PA, cap room, waiver budget, roster), This Week's matchup,
// Contracts, Draft Picks and Transactions, each cut to its top rows with a See All where a full page exists.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, BarTotal, KeyChips, MatchupRow, Meter, Note, SeeAll, TeamLogo } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { PosPill, SectionBar } from "@/components/ui/fantasy";
import { db } from "@/lib/db";
import { getLeagueContext, getLeagueContextOrNull } from "@/lib/league";
import { capForSeason } from "@/lib/team/contracts";
import { loadPicks, loadTeamPage, recentTransactions } from "@/lib/team/data";
import { formatDate } from "@/lib/team/format";
import { pickSlotLabel, seasonSpan, txLabel } from "@/lib/team/subpages";
import { cn, fmtMoney, fmtPts, ordinal, timeAgo } from "@/lib/utils";
import { LineupEditor } from "@/components/team/lineup-editor";
import { OtherTeamHeader } from "@/components/team/team-page-header";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const ctx = await getLeagueContextOrNull();
  // scoped to the viewer's league: never reveal another league's team name in the tab title
  const team = ctx ? await db.team.findFirst({ where: { id, leagueId: ctx.league.id }, select: { name: true } }) : null;
  return { title: team?.name ?? "Team" };
}

const dash = (s: string) => s.replace(/(\d)-(\d)/g, "$1–$2");

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getLeagueContext();
  const { id } = await params;
  const team = await db.team.findFirst({ where: { id, leagueId: ctx.league.id }, select: { id: true, ownerId: true } });
  if (!team) notFound();
  const { settings } = ctx;
  const mine = ctx.myTeam?.id === team.id;
  const [data, picks, txs] = await Promise.all([
    loadTeamPage(ctx, team.id, ctx.week, { manage: false, commishEdit: false }),
    loadPicks(ctx, team.id),
    recentTransactions(ctx.league.id, team.id, 12),
  ]);
  const h = data.header;
  const cap = h.cap;
  const rows = data.editor.rows.filter((r) => r.rosterStatus !== "GONE");
  const expiring = rows.filter((r) => (r.contractYears ?? 0) <= 1).sort((a, b) => (b.salary ?? 0) - (a.salary ?? 0));
  const salary = rows.reduce((a, r) => a + (r.salary ?? 0), 0);
  const tz = settings.general.timezone;
  const commishManage = ctx.isCommish && settings.commissioner.canEditLineups;
  const canTrade = settings.trades.enabled && !mine && !!ctx.myTeam;
  const tradeReason = !settings.trades.enabled ? "Trading is turned off in this league." : mine ? "This is your team." : !ctx.myTeam ? "You need a team to propose a trade." : undefined;
  // a full page exists only for a team you manage (or, as commissioner, any team)
  const manageQuery = mine ? "" : commishManage ? `?team=${encodeURIComponent(team.id)}` : null;
  const m = h.matchup;
  const lim = h.limits;
  const budgetOn = h.faab !== null;

  return (
    <div>
      <OtherTeamHeader data={h} teams={data.teams} myTeamId={ctx.myTeam?.id ?? null} manageOthers={commishManage} canTrade={canTrade} tradeReason={tradeReason} mine={mine} />

      <div className="grid grid-cols-1 gap-x-6 gap-y-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <LineupEditor data={data.editor} deadCap={data.deadCap} />
        </div>

        <aside className="min-w-0 space-y-6" aria-label="Team details">
          {/* Season: the numbers the header lines don't carry */}
          <SectionBar title="Season" value={h.streak ? <BarTotal label="Streak" value={h.streak} /> : undefined}>
            <div className="space-y-1 pt-2">
              <KeyChips
                fit="content"
                items={[
                  { label: "Record", value: dash(h.record) },
                  { label: "PF", value: fmtPts(h.pointsFor, 0) },
                  { label: "PA", value: fmtPts(h.pointsAgainst, 0) },
                ]}
              />
              {(cap || budgetOn) && (
                <KeyChips
                  fit="content"
                  items={[
                    ...(cap ? [{ label: "Cap Room", shortLabel: "Room", value: fmtMoney(cap.space), tone: cap.space < 0 ? ("loss" as const) : undefined }] : []),
                    ...(budgetOn ? [{ label: "Waiver Budget", shortLabel: "Budget", value: h.faabUnknown ? "—" : fmtMoney(h.faab ?? 0) }] : []),
                  ]}
                />
              )}
              <KeyChips
                fit="content"
                items={[
                  { label: "Roster", value: `${lim.active}/${lim.maxActive ?? "—"}`, tone: lim.maxActive !== null && lim.active > lim.maxActive ? ("loss" as const) : undefined },
                  ...(lim.irSlots > 0 ? [{ label: "IR", value: `${lim.ir}/${lim.irSlots}`, tone: lim.ir > lim.irSlots ? ("loss" as const) : undefined }] : []),
                  ...(lim.taxiSlots > 0 ? [{ label: "Taxi", value: `${lim.taxi}/${lim.taxiSlots}`, tone: lim.taxi > lim.taxiSlots ? ("loss" as const) : undefined }] : []),
                ]}
              />
            </div>
            {h.team.motto && <Note className="pb-0 italic">“{h.team.motto}”</Note>}
          </SectionBar>

          {m && (
            <SectionBar title="This Week" value={<span className="text-footnote text-muted">{m.label ?? (m.isPlayoff ? "Playoffs" : `Week ${m.week}`)}</span>}>
              <MatchupRow
                className="px-0"
                away={{ team: m.me, score: m.me.score, projected: m.me.projected, record: m.me.record }}
                home={m.opp ? { team: m.opp, score: m.opp.score, projected: m.opp.projected, record: m.opp.record } : null}
                status={m.status}
                homeWinProb={m.opp ? 1 - m.myWinProb : null}
                href={`/scoring/${m.id}`}
                myTeamId={ctx.myTeam?.id ?? null}
                decimals={settings.scoring.decimals ?? 2}
                logo={(t) => <TeamLogo team={t} size={24} />}
              />
            </SectionBar>
          )}

          {cap && (
            <SectionBar title="Contracts" value={<BarTotal label="Salary" value={fmtMoney(salary)} />}>
              <div className="space-y-3 pb-1 pt-3">
                {cap.bySeason.map((s, i) => {
                  const total = i === 0 ? cap.committed : s.committed;
                  const capY = capForSeason(settings, i);
                  return <Meter key={s.season} value={total} max={capY} tone={total > capY ? "bad" : "brand"} caption={String(s.season)} valueText={`${fmtMoney(total)} / ${fmtMoney(capY)}`} />;
                })}
              </div>
              <h3 className="mt-3 flex min-h-8 items-center justify-between border-b border-line font-label text-label uppercase text-muted">
                <span>Expiring</span>
                <span className="numeral">
                  {expiring.length} of {rows.length}
                </span>
              </h3>
              {expiring.length === 0 ? (
                <Note>No contracts end this season.</Note>
              ) : (
                <ShowMore as="ul" initial={3} className="[&>li:last-child]:border-b-0">
                  {expiring.map((r) => (
                    <li key={r.playerId} className="flex min-h-12 items-center gap-2 border-b border-line">
                      <PosPill pos={r.pos} />
                      <Link href={`/players/${r.playerId}`} title={r.name} className="min-w-0 truncate text-headline text-ink hover:underline">
                        {r.name}
                      </Link>
                      <span className="numeral ml-auto shrink-0 text-headline text-ink">{fmtMoney(r.salary)}</span>
                    </li>
                  ))}
                </ShowMore>
              )}
              {manageQuery !== null && <SeeAll href={`/team/contracts${manageQuery}`}>See All Contracts</SeeAll>}
            </SectionBar>
          )}

          <SectionBar title="Draft Picks" value={<span className="text-footnote text-muted">{picks.owned.length} owned · {seasonSpan(picks.seasons)}</span>}>
            {picks.owned.length === 0 ? (
              <Note>No rookie picks owned.</Note>
            ) : (
              <ShowMore as="ul" initial={4} className="[&>li:last-child]:border-b-0">
                {picks.owned.map((p) => (
                  <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 border-b border-line">
                    <span className="text-headline text-ink">
                      {p.season} {ordinal(p.round)}
                      {p.pickInRound && (
                        <span className="numeral ml-1.5 text-footnote font-normal text-muted">
                          {pickSlotLabel(p.round, p.pickInRound)}
                          {p.projected ? " proj" : ""}
                        </span>
                      )}
                    </span>
                    {p.originalTeam.id !== team.id ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                        via <TeamLogo team={p.originalTeam} size={18} /> <span className="truncate">{p.originalTeam.abbrev}</span>
                      </span>
                    ) : (
                      <span className="text-footnote text-muted">Own</span>
                    )}
                  </li>
                ))}
              </ShowMore>
            )}
            {picks.tradedAway.length > 0 && <Note className="border-t border-line">Traded away: {picks.tradedAway.map((p) => `${p.season} ${ordinal(p.round)} (${p.owner.abbrev})`).join(", ")}</Note>}
            {manageQuery !== null && <SeeAll href={`/team/picks${manageQuery}`}>See All Picks</SeeAll>}
          </SectionBar>

          <SectionBar title="Transactions" value={<span className="text-footnote text-muted">{txs.length ? `Last ${txs.length}` : "None"}</span>}>
            {txs.length === 0 ? (
              <Note>No transactions yet.</Note>
            ) : (
              <ShowMore as="ul" initial={3} className="[&>li:last-child]:border-b-0">
                {txs.map((t) => {
                  const tag = txLabel(t.type);
                  return (
                    <li key={t.id} className="border-b border-line py-2.5">
                      <div className="line-clamp-2 text-callout text-ink">{t.description}</div>
                      <div className="mt-1 flex items-center gap-2 text-footnote text-muted" title={formatDate(t.createdAt, tz)}>
                        <Badge variant="status" tone={tag.tone}>
                          {tag.label}
                        </Badge>
                        <span className={cn("numeral")}>
                          {t.week > 0 ? `Week ${t.week} · ` : ""}
                          {timeAgo(t.createdAt)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ShowMore>
            )}
            <SeeAll href={`/transactions?team=${team.id}`}>See All Transactions</SeeAll>
          </SectionBar>
        </aside>
      </div>
    </div>
  );
}
