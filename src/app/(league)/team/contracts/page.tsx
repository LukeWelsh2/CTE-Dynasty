// Contracts & Cap — "How much cap room do I have, now and later, and which contracts can I act on?" (Press Box
// sub-page): the large title under the team kicker, the My Team chips, the KPI four (room, used, next season,
// expiring → Keepers) over one cap meter, then ruled sections: Contracts (phones: one row per player with salary and
// years and the Extend · Tag · Option buttons; md+: the table with salary, years, later seasons, acquisition and cut
// cost), Future Commitments (chart + table + years remaining), Dead Money (each charge), Roster Age, and the league's
// contract rules collapsed at the end. The cap is stated once (I-060): totals live in the KPI strip, the by-season
// view in Future Commitments.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, ButtonLink, Collapsible, EmptyState, Note, PageHeader, SectionBar, StatGrid, StatRow, SummaryStrip } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { loadRosterAge } from "@/lib/insights/data";
import { getLeagueContext } from "@/lib/league";
import { loadContracts, loadTeamHeader, resolveManagedTeam, type ContractRow } from "@/lib/team/data";
import { formatDate } from "@/lib/team/format";
import { cn, fmtMoney } from "@/lib/utils";
import { BarCountWord, CapMeter, CommishMode, ContractBadges, TeamSubtitle } from "@/components/team/bits";
import { ContractActions } from "@/components/team/contract-actions";
import { ContractsChart } from "@/components/team/contracts-chart";
import { TeamTabs } from "@/components/team/team-tabs";

export const metadata: Metadata = { title: "Contracts & Cap" };

const VIA: Record<string, string> = {
  AUCTION: "Auction",
  ROOKIE_DRAFT: "Rookie draft",
  DRAFT: "Draft",
  WAIVER: "Waivers",
  FREE_AGENT: "Free agent",
  TRADE: "Trade",
  KEEPER: "Keeper",
  COMMISSIONER: "Commissioner",
};

const STATUS_WORD: Record<string, string> = { IR: "IR", TAXI: "Taxi" };

/** Whether InjuryLetter shows "IR" for this NFL status (mirrors its mapping): then an IR roster slot needs no second
 *  IR mark. An Out player in the IR slot keeps both marks (I-060). */
function nflSaysIR(status: string | null | undefined): boolean {
  if (!status) return false;
  const s = status.toLowerCase();
  return !s.startsWith("q") && !s.startsWith("d") && s !== "out" && s !== "o" && (s.includes("ir") || s.includes("reserve"));
}

/** The roster-slot mark (IR / Taxi) unless the NFL status already says IR. */
function SlotMark({ r }: { r: ContractRow }) {
  if (r.status === "ACTIVE" || (r.status === "IR" && nflSaysIR(r.injuryStatus))) return null;
  return (
    <Badge variant="status" tone={r.status === "IR" ? "red" : "neutral"}>
      {STATUS_WORD[r.status] ?? r.status}
    </Badge>
  );
}

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const resolved = await resolveManagedTeam(ctx, sp.team);
  if (resolved.kind === "redirect") redirect(resolved.to);
  if (resolved.kind === "none") {
    return (
      <div>
        <PageHeader title="Contracts & Cap" />
        <TeamTabs active="contracts" keepers={ctx.settings.keepers.enabled} />
        <EmptyState title="No Team">You need a team in this league to manage contracts.</EmptyState>
      </div>
    );
  }
  const { settings, season } = ctx;
  const teamId = resolved.teamId;
  const [header, data, age] = await Promise.all([loadTeamHeader(ctx, teamId), loadContracts(ctx, teamId, { manage: true }), loadRosterAge(ctx, teamId)]);
  const { cap } = data;
  const capOn = settings.salaryCap.enabled;
  const contractsOn = settings.contracts.enabled;
  // a row shows its action buttons when one of them can be taken now; the others on that row dim and explain on tap
  const rowActs = (r: ContractRow) => !!(r.extension?.ok || r.tag?.ok || r.option?.ok);
  const anyActions = data.rows.some(rowActs);
  const expiring = data.rows.filter((r) => r.contractYears <= 1);
  const chart = data.seasons.map((s, i) => ({
    season: s,
    contracts: i === 0 ? cap.committed - cap.deadMoney : (cap.bySeason[i]?.committed ?? 0),
    dead: data.deadBySeason[i] ?? 0,
    cap: data.caps[i],
  }));
  const ft = settings.contracts.franchiseTag;
  const c = settings.contracts;
  const windowLabel =
    c.extensionWindow === "ANY_TIME" ? "any time" : c.extensionWindow === "ANY_OFFSEASON" ? "in the offseason" : "in the offseason before the final year";
  const offseason = data.window === "OFFSEASON";
  const actionNote = !contractsOn
    ? null
    : offseason
      ? `The ${season} season is over: contract changes count against the ${data.capSeason} cap. Franchise tags and rookie options are open now.`
      : `Extensions: ${windowLabel}.${ft.enabled || c.rookieFourthYearOption ? ` Franchise tags and rookie options open in the offseason, after the ${season} season ends.` : ""}`;
  const next = chart[1];
  const underFloor = settings.salaryCap.floor > 0 && cap.committed < settings.salaryCap.floor;
  const q = resolved.commishEdit ? `?team=${teamId}` : "";
  const contractsNow = cap.committed - cap.deadMoney;
  const maxHist = Math.max(1, ...age.histogram.map((h) => h.count));

  return (
    <div>
      <PageHeader
        title="Contracts & Cap"
        shortTitle="Contracts"
        kicker={<TeamSubtitle team={header.team} />}
        subtitle={resolved.commishEdit ? <CommishMode /> : undefined}
        info={!capOn ? <p>This league plays without a salary cap: salaries and room are shown for reference only.</p> : undefined}
        infoTitle={!capOn ? "No Salary Cap" : undefined}
      />
      <TeamTabs active="contracts" teamId={resolved.commishEdit ? teamId : null} keepers={settings.keepers.enabled} />

      {/* the one home for the totals: room, used (contracts + dead), next season and expiring (→ Keepers) */}
      <SummaryStrip
        items={[
          { label: "Room", value: fmtMoney(cap.space), tone: cap.space < 0 ? "bad" : "good", sub: `of ${fmtMoney(cap.cap)}` },
          {
            label: "Used",
            value: fmtMoney(cap.committed),
            sub: <span className={cap.deadMoney > 0 ? "text-loss" : undefined}>{fmtMoney(cap.deadMoney)} dead</span>,
            title: `Committed against the cap: ${fmtMoney(contractsNow)} in contracts + ${fmtMoney(cap.deadMoney)} dead money (${fmtMoney(cap.totalSalary)} total salary)`,
          },
          next
            ? {
                label: String(next.season),
                value: fmtMoney(next.contracts + next.dead),
                // the cap is stated once, under Room: a next season on the same cap shows its space instead (FF-16)
                sub: next.cap === cap.cap ? `${fmtMoney(next.cap - next.contracts - next.dead)} space` : `of ${fmtMoney(next.cap)}`,
                title: `${next.season} commitments (contracts + dead money) against a ${fmtMoney(next.cap)} cap`,
              }
            : { label: "Dead", value: fmtMoney(cap.deadMoney), sub: `${data.deadCap.length} players`, tone: cap.deadMoney > 0 ? "bad" : undefined },
          {
            label: "Expiring",
            value: expiring.length,
            sub: `${fmtMoney(expiring.reduce((a, r) => a + r.salary, 0))} off`,
            href: settings.keepers.enabled ? `/team/keepers${q}` : undefined,
            title: settings.keepers.enabled ? "Contracts ending after this season: choose keepers" : "Contracts ending after this season",
          },
        ]}
      />
      {capOn && (
        <div className="mt-4">
          {underFloor && <p className="mb-1.5 text-footnote font-bold text-loss">{fmtMoney(settings.salaryCap.floor - cap.committed)} under the cap floor</p>}
          <CapMeter committed={cap.committed} deadMoney={cap.deadMoney} cap={cap.cap} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <SectionBar
          title="Contracts"
          value={<BarCountWord n={data.rows.length} word={data.rows.length === 1 ? "Player" : "Players"} />}
          className="min-w-0"
          info={
            <>
              <p>Salary is this season&apos;s contract amount; &quot;hit&quot; is what counts against the cap when it differs (IR and taxi rules).</p>
              <p>Cut cost is the dead money you&apos;d take if you dropped the player today. Badges: R rookie contract · FT franchise tag · EXT already extended · EXP ends after this season.</p>
              {actionNote && <p>{actionNote}</p>}
            </>
          }
          infoTitle="Reading Contracts"
        >
          {data.rows.length === 0 ? (
            <EmptyState variant="row" title="No Players Under Contract" />
          ) : (
            <>
              {/* phones: one row per contract, salary and years right-aligned, then the action buttons */}
              <ul className="md:hidden">
                {data.rows.map((r) => (
                  <ContractListRow key={r.playerId} r={r} teamId={teamId} capSeason={data.capSeason} season={season} showActions={rowActs(r)} />
                ))}
              </ul>
              <div className="scroll-thin -mx-4 hidden overflow-x-auto md:block lg:mx-0">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th className="tbl-sticky">Player</th>
                      <th className="num">Salary</th>
                      <th className="num">Yrs</th>
                      {/* later seasons only: this season's salary (and cap hit) is the Salary column */}
                      {data.seasons.slice(1).map((s) => (
                        <th key={s} className="num">
                          {s}
                        </th>
                      ))}
                      <th className="hidden xl:table-cell">Acquired</th>
                      <th className="num" title="Dead money if dropped today">
                        Cut Cost
                      </th>
                      {anyActions && <th className="text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => {
                      const cut = r.cutCost.reduce((a, d) => a + d.amount, 0);
                      return (
                        <tr key={r.playerId}>
                          <td className="tbl-sticky">
                            <div className="flex min-w-[170px] items-center gap-1.5">
                              <Link href={`/players/${r.playerId}`} title={r.name} className="truncate font-bold text-ink hover:underline">
                                {r.name}
                              </Link>
                              <InjuryLetter status={r.injuryStatus} />
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-footnote text-muted">
                              <PosPill pos={r.position} />
                              {r.nflTeam ?? "FA"}
                              {r.age ? ` · ${r.age}y` : ""}
                              <SlotMark r={r} />
                              <ContractBadges isRookie={r.isRookie} isTagged={r.isTagged} isExtended={r.isExtended} years={r.contractYears} />
                            </div>
                          </td>
                          <td className="num whitespace-nowrap">
                            <b className="font-bold">{fmtMoney(r.salary)}</b>
                            {r.capHit !== r.salary && <span className="block text-footnote text-muted">hit {fmtMoney(r.capHit)}</span>}
                          </td>
                          <td className="num whitespace-nowrap">
                            {r.contractYears}
                            <span className="block text-footnote text-muted">thru {r.contractEnd}</span>
                          </td>
                          {r.bySeason.slice(1).map((v, j) => (
                            <td key={j} className={cn("num", v === null && "text-muted", j + 1 === r.contractYears - 1 && "font-bold")}>
                              {v === null ? "—" : fmtMoney(v)}
                            </td>
                          ))}
                          <td className="hidden whitespace-nowrap text-footnote xl:table-cell">
                            {VIA[r.acquiredVia] ?? r.acquiredVia}
                            <span className="block text-footnote text-muted">{formatDate(r.acquiredAt, settings.general.timezone)}</span>
                          </td>
                          <td className={cn("num whitespace-nowrap", cut > 0 ? "text-loss" : "text-muted")} title={r.cutCost.map((d) => `${d.season}: ${fmtMoney(d.amount)}`).join(", ") || "No dead money"}>
                            {cut > 0 ? fmtMoney(cut) : "—"}
                          </td>
                          {anyActions && <td className="text-right">{rowActs(r) && <ContractActions teamId={teamId} row={r} capSeason={data.capSeason} season={season} />}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </SectionBar>

        <div className="min-w-0 space-y-6">
          <SectionBar
            title="Future Commitments"
            info={
              <p>
                Contracts already on the books for each season plus dead money, against that season&apos;s cap. Room = cap − contracts − dead money.
                {settings.contracts.annualRaisePercent ? ` Later seasons include the ${settings.contracts.annualRaisePercent}% annual raise.` : ""}
              </p>
            }
          >
            <div className="pb-2 pt-3">
              <ContractsChart data={chart} />
            </div>
            <table className="tbl -mx-4 w-[calc(100%+2rem)] lg:mx-0 lg:w-full">
              <thead>
                <tr>
                  <th>Season</th>
                  <th className="num">Contracts</th>
                  <th className="num">Dead</th>
                  <th className="num">Room</th>
                </tr>
              </thead>
              <tbody>
                {chart.map((row, i) => (
                  <tr key={row.season}>
                    <td className="font-bold">
                      {row.season}
                      <span className="block text-footnote font-normal text-muted">{data.rows.filter((r) => r.contractYears > i).length} players</span>
                    </td>
                    <td className="num">{fmtMoney(row.contracts)}</td>
                    <td className={cn("num", row.dead > 0 ? "text-loss" : "text-muted")}>{row.dead > 0 ? fmtMoney(row.dead) : "—"}</td>
                    <td className="num">
                      <b className={cn("font-bold", row.cap - row.contracts - row.dead < 0 ? "text-loss" : "text-win")}>{fmtMoney(row.cap - row.contracts - row.dead)}</b>
                      <span className="block text-footnote text-muted">of {fmtMoney(row.cap)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Collapsible summary="Years Remaining" meta={`${age.rookieCount} rookie deal${age.rookieCount === 1 ? "" : "s"}`} className="border-b border-line">
              <ul className="space-y-2">
                {age.histogram.map((h, i) => (
                  <li key={h.years} className="grid grid-cols-[52px_1fr_28px] items-center gap-2 text-footnote">
                    <span className="text-muted">
                      {h.years}
                      {i === age.histogram.length - 1 ? "+" : ""} yr{h.years === 1 && i !== age.histogram.length - 1 ? "" : "s"}
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-meter">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${(h.count / maxHist) * 100}%` }} />
                    </span>
                    <span className="numeral text-right font-bold">{h.count}</span>
                  </li>
                ))}
              </ul>
            </Collapsible>
          </SectionBar>

          {/* each charge; the by-season totals are Future Commitments' Dead column */}
          <SectionBar title="Dead Money">
            {data.deadCap.length === 0 ? (
              <Note>No dead money: no released contracts are still on the books.</Note>
            ) : (
              <ul>
                {data.deadCap.map((d) => {
                  const later = d.bySeason.filter((x) => x.amount && x.season !== data.seasons[0]);
                  const now = d.bySeason.find((x) => x.season === data.seasons[0])?.amount ?? 0;
                  return (
                    <li key={d.playerId} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
                      <span className="min-w-0 flex-1">
                        <Link href={`/players/${d.playerId}`} className="block truncate text-headline text-ink hover:underline">
                          {d.name}
                        </Link>
                        <span className="mt-0.5 flex items-center gap-1.5 text-footnote text-muted">
                          <PosPill pos={d.position} /> {d.nflTeam ?? "FA"} · released
                        </span>
                      </span>
                      <span className="max-w-[55%] shrink-0 text-right">
                        <span className={cn("numeral block text-headline", now ? "text-loss" : "text-muted")}>{now ? fmtMoney(now) : "—"}</span>
                        {later.length > 0 && <span className="block text-footnote tabular-nums text-muted">+{later.map((x) => `${fmtMoney(x.amount)} in ${x.season}`).join(", ")}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionBar>

          <SectionBar
            title="Roster Age"
            info={<p>Average age of your rostered players by position vs the league average. Red is more than 1.5 years older than the league, green more than 1.5 years younger.</p>}
            className="min-w-0"
          >
            <StatGrid
              cols={2}
              className="py-3"
              items={[
                { label: "Your Team", value: age.avgAge ?? "—", sub: "avg age" },
                { label: "League", value: age.leagueAvgAge ?? "—", sub: "avg age" },
              ]}
            />
            <div className="-mx-4 lg:mx-0">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th className="num">Players</th>
                    <th className="num">Yours</th>
                    <th className="num">League</th>
                  </tr>
                </thead>
                <tbody>
                  {age.ages.map((a) => (
                    <tr key={a.pos}>
                      <td>
                        <PosPill pos={a.pos} />
                      </td>
                      <td className="num">{a.count}</td>
                      <td className={cn("num font-bold", a.mine !== null && a.league !== null && a.mine > a.league + 1.5 && "text-loss", a.mine !== null && a.league !== null && a.mine < a.league - 1.5 && "text-win")}>{a.mine ?? "—"}</td>
                      <td className="num text-muted">{a.league ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionBar>

          {/* no bar value: its first row (Contracts) says the length (FF-16) */}
          <Collapsible variant="bar" summary="Contract Rules" bodyClassName="pt-0">
            <div>
              <Collapsible summary="Contracts" meta={contractsOn ? `${settings.contracts.minYears}–${settings.contracts.maxYears} yrs` : "Off"} className="border-b border-line">
                <div>
                  <StatRow label="Contract length" value={contractsOn ? `${settings.contracts.minYears}–${settings.contracts.maxYears} years` : "Contracts off"} />
                  <StatRow label="Annual raise" value={`${settings.contracts.annualRaisePercent}%`} />
                  {c.lengthLimits.length > 0 && <StatRow label="Long deals" value={c.lengthLimits.map((l) => `≤ ${l.maxCount} of ${l.years}+ yrs`).join(" · ")} />}
                  <StatRow
                    label="Dead money"
                    value={settings.salaryCap.deadMoney.enabled ? `${settings.salaryCap.deadMoney.currentSeasonPercent}% now · ${settings.salaryCap.deadMoney.futureSeasonPercent}%/yr` : "None"}
                    sub={settings.salaryCap.deadMoney.enabled && settings.salaryCap.deadMoney.rookieContractsExempt ? "Rookie contracts exempt" : undefined}
                  />
                  <StatRow label="IR / taxi cap hit" value={`IR ${settings.roster.irCountsAgainstCap ? "counts" : "exempt"} · taxi ${settings.roster.taxiCountsAgainstCap ? "counts" : `${settings.roster.taxiCapPercent}%`}`} />
                </div>
              </Collapsible>
              <Collapsible summary="Extensions" meta={c.extensionsAllowed ? (c.extensionsPerTeamPerSeason !== null ? `${data.extensionsUsed} of ${c.extensionsPerTeamPerSeason} used` : "Allowed") : "Off"} className="border-b border-line">
                <p className="text-footnote text-muted">
                  {c.extensionsAllowed
                    ? `Up to +${c.extensionMaxYearsAdded} years at +${c.extensionRaisePercent}% per year, ${windowLabel}${c.extensionsPerTeamPerSeason !== null ? ` · ${c.extensionsPerTeamPerSeason} per team per season` : ""}.`
                    : "Not allowed in this league."}
                </p>
              </Collapsible>
              <Collapsible summary="Franchise Tag" meta={ft.enabled ? `${data.tagsUsed} of ${ft.perTeam} used` : "Off"} className="border-b border-line">
                <p className="text-footnote text-muted">
                  {ft.enabled
                    ? `${ft.perTeam} per season · ${ft.years} year · ${ft.costMethod === "TOP5_AVG_AT_POSITION" ? `average of the top ${ft.topN} salaries at the position` : `+${ft.raisePercent}% raise`}${ft.eligibility === "ANY_PLAYER" ? " · any player" : ""} · repeat tags ×${ft.consecutiveMultiplier} (max ${ft.maxConsecutive}).`
                    : "Not used in this league."}
                </p>
              </Collapsible>
              <Collapsible summary="Rookie Option" meta={c.rookieFourthYearOption ? `+${c.rookieOptionRaisePercent}%` : "Off"} className="border-b border-line">
                <p className="text-footnote text-muted">
                  {c.rookieFourthYearOption ? `An extra year at +${c.rookieOptionRaisePercent}% for round ${c.rookieOptionRounds.join("/") || "none"} rookie picks.` : "Not used in this league."}
                </p>
              </Collapsible>
              {actionNote && (
                <Collapsible summary="When You Can Act" meta={offseason ? "Offseason" : "In season"} className="border-b border-line">
                  <p className="text-footnote text-muted">{actionNote}</p>
                </Collapsible>
              )}
              <ButtonLink href="/rules" variant="secondary" size="md" className="mt-3 w-full">
                Full League Rules
              </ButtonLink>
            </div>
          </Collapsible>
        </div>
      </div>
    </div>
  );
}

/** Phone contract row: headshot · name / position + team + badges / "Cut $8" · salary + years · actions. The final
 *  season stays in the desktop Yrs column and on the player card. */
function ContractListRow({ r, teamId, capSeason, season, showActions }: { r: ContractRow; teamId: string; capSeason: number; season: number; showActions: boolean }) {
  const cut = r.cutCost.reduce((a, d) => a + d.amount, 0);
  return (
    <li className="border-b border-line py-2.5 last:border-b-0">
      <div className="flex min-h-12 items-center gap-3">
        <HeadshotBadge player={{ id: r.playerId, fullName: r.name, position: r.position }} nflTeam={r.nflTeam} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <Link href={`/players/${r.playerId}`} title={r.name} className="truncate text-headline text-ink hover:underline">
              {r.name}
            </Link>
            <InjuryLetter status={r.injuryStatus} />
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
            <PosPill pos={r.position} />
            <span className="shrink-0">
              {r.nflTeam ?? "FA"}
              {r.age ? ` · ${r.age}y` : ""}
            </span>
            <SlotMark r={r} />
            <ContractBadges isRookie={r.isRookie} isTagged={r.isTagged} isExtended={r.isExtended} years={r.contractYears} className="shrink-0" />
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted" title={r.cutCost.map((d) => `${d.season}: ${fmtMoney(d.amount)}`).join(", ") || "No dead money"}>
            {cut > 0 ? <span className="text-loss">Cut {fmtMoney(cut)}</span> : "No cut cost"}
            {r.capHit !== r.salary ? ` · hit ${fmtMoney(r.capHit)}` : ""}
          </span>
        </span>
        <div className="flex shrink-0 gap-1">
          <RosterStat label="Salary" value={fmtMoney(r.salary)} />
          <RosterStat label="Yrs" value={r.contractYears} className="w-9 max-[374px]:w-9 max-[339px]:w-9 sm:w-9" />
        </div>
      </div>
      {showActions && (
        <div className="mt-1.5 pl-[52px]">
          <ContractActions teamId={teamId} row={r} capSeason={capSeason} season={season} />
        </div>
      )}
    </li>
  );
}
