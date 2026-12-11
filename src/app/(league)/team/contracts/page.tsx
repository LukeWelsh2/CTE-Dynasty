// Contracts & Cap — "How much cap room do I have, now and later, and which contracts can I act on?" (v4 sub-page):
// the large title and team line, the My Team chip row, the KPI four (room, used, next season, expiring) over the cap
// meter, then grey section bars: Contracts (phones: one row per player with salary and years and the Extend · Tag ·
// Option buttons; md+: the full table with cap hit by season, acquisition and cut cost), Future Commitments (chart +
// table), Dead Money by season, and the league's contract rules collapsed at the end.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, BarTotal, ButtonLink, Collapsible, EmptyState, Note, PageHeader, SectionBar, StatRow, SummaryStrip } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { getLeagueContext } from "@/lib/league";
import { loadContracts, loadTeamHeader, resolveManagedTeam, type ContractRow } from "@/lib/team/data";
import { formatDate } from "@/lib/team/format";
import { cn, fmtMoney } from "@/lib/utils";
import { CapMeter, ContractBadges, TeamSubtitle } from "@/components/team/bits";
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
  const [header, data] = await Promise.all([loadTeamHeader(ctx, teamId), loadContracts(ctx, teamId, { manage: true })]);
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
  const salaryTotal = data.rows.reduce((a, r) => a + r.salary, 0);
  const deadNow = data.deadBySeason[0] ?? 0;
  const commishLine = resolved.commishEdit ? "Commissioner mode · changes are logged" : null;

  return (
    <div>
      <PageHeader
        title="Contracts & Cap"
        shortTitle="Contracts"
        subtitle={<TeamSubtitle team={header.team} parts={[!capOn ? "no salary cap · salaries for reference" : null, commishLine]} />}
      />
      <TeamTabs active="contracts" teamId={resolved.commishEdit ? teamId : null} keepers={settings.keepers.enabled} />

      <SummaryStrip
        items={[
          { label: "Room", value: fmtMoney(cap.space), tone: cap.space < 0 ? "bad" : "good", sub: `of ${fmtMoney(cap.cap)}` },
          { label: "Used", value: fmtMoney(cap.committed), sub: cap.deadMoney > 0 ? <span className="text-loss">{fmtMoney(cap.deadMoney)} dead</span> : `${data.rows.length} players`, title: `Committed against the cap · ${fmtMoney(cap.totalSalary)} total salary` },
          next
            ? { label: String(next.season), value: fmtMoney(next.contracts + next.dead), sub: `of ${fmtMoney(next.cap)}`, title: `${next.season} commitments (contracts + dead money)` }
            : { label: "Dead", value: fmtMoney(cap.deadMoney), sub: `${data.deadCap.length} players`, tone: cap.deadMoney > 0 ? "bad" : undefined },
          { label: "Expiring", value: expiring.length, sub: `${fmtMoney(expiring.reduce((a, r) => a + r.salary, 0))} off` },
        ]}
      />
      {capOn && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-footnote">
            <span className="text-muted">
              Cap used
              {underFloor && <span className="font-bold text-loss"> · {fmtMoney(settings.salaryCap.floor - cap.committed)} under the floor</span>}
            </span>
            <span className="numeral shrink-0 font-bold text-ink">
              {fmtMoney(cap.committed)} / {fmtMoney(cap.cap)}
            </span>
          </div>
          <CapMeter committed={cap.committed} deadMoney={cap.deadMoney} cap={cap.cap} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <SectionBar
          title="Contracts"
          value={<BarTotal label="Salary" value={fmtMoney(salaryTotal)} />}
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
              {!anyActions && actionNote && <Note className="border-b border-line">{actionNote}</Note>}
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
                      {data.seasons.map((s) => (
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
                              {r.status !== "ACTIVE" && (
                                <Badge variant="status" tone={r.status === "IR" ? "red" : "neutral"}>
                                  {STATUS_WORD[r.status] ?? r.status}
                                </Badge>
                              )}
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
                          {r.bySeason.map((v, i) => (
                            <td key={i} className={cn("num", v === null && "text-muted", i === r.contractYears - 1 && "font-bold")}>
                              {v === null ? "—" : fmtMoney(i === 0 ? r.capHit : v)}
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
            value={<span className="text-footnote text-muted">{settings.contracts.annualRaisePercent ? `${settings.contracts.annualRaisePercent}% raises` : `${data.seasons.length} seasons`}</span>}
            info={<p>Contracts already on the books for each season plus dead money, against that season&apos;s cap. Room = cap − contracts − dead money.</p>}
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
          </SectionBar>

          <SectionBar title="Dead Money" value={data.deadCap.length ? <BarTotal label={String(data.seasons[0])} value={<span className={deadNow > 0 ? "text-loss" : undefined}>{fmtMoney(deadNow)}</span>} /> : <span className="text-footnote text-muted">None</span>}>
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
                <li className="flex min-h-11 items-center justify-between gap-3 py-2 text-footnote">
                  <span className="shrink-0 font-bold text-ink">By Season</span>
                  {/* one unbreakable "$x in yyyy" per season, wrapping as a group on narrow phones */}
                  <span className="flex min-w-0 flex-wrap justify-end gap-x-2.5 gap-y-0.5 text-muted">
                    {data.deadBySeason.map((v, i) => (
                      <span key={data.seasons[i]} className="numeral">
                        {fmtMoney(v)} in {data.seasons[i]}
                        {i < data.deadBySeason.length - 1 && <span className="sr-only">,</span>}
                      </span>
                    ))}
                  </span>
                </li>
              </ul>
            )}
          </SectionBar>

          <Collapsible variant="bar" summary="Contract Rules" meta={contractsOn ? `${settings.contracts.minYears}–${settings.contracts.maxYears} yrs` : "Off"} bodyClassName="pt-0">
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

/** Phone contract row: headshot · name / position + team + badges / "thru 2027 · cut $8" · salary + years · actions */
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
            {r.status !== "ACTIVE" && (
              <Badge variant="status" tone={r.status === "IR" ? "red" : "neutral"}>
                {STATUS_WORD[r.status] ?? r.status}
              </Badge>
            )}
            <ContractBadges isRookie={r.isRookie} isTagged={r.isTagged} isExtended={r.isExtended} years={r.contractYears} className="shrink-0" />
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted">
            Through {r.contractEnd}
            {cut > 0 ? <span className="text-loss"> · cut {fmtMoney(cut)}</span> : " · no cut cost"}
            {r.capHit !== r.salary ? ` · hit ${fmtMoney(r.capHit)}` : ""}
          </span>
        </span>
        <span className="flex shrink-0 gap-2 text-right">
          <span className="flex w-12 flex-col items-end">
            <span className="font-label text-label uppercase text-muted">Salary</span>
            <span className="numeral text-headline-lg text-ink">{fmtMoney(r.salary)}</span>
          </span>
          <span className="flex w-8 flex-col items-end">
            <span className="font-label text-label uppercase text-muted">Yrs</span>
            <span className="numeral text-headline-lg text-ink">{r.contractYears}</span>
          </span>
        </span>
      </div>
      {showActions && (
        <div className="mt-1.5 pl-[52px]">
          <ContractActions teamId={teamId} row={r} capSeason={capSeason} season={season} />
        </div>
      )}
    </li>
  );
}
