// Trade Block (Press Box) — "Who is shopping what, and what does every team need?"
// Kicker (how many teams are on the block) + large title + the trade pages' tabs (four at most, I-149) → my block editor
// (the form stays first; its card counts mine) → "On the Block", a ruled head whose value counts the league's listings
// and needs (S14: no KPI trio as a tab page's first block) → position chips → one card per team: the players / picks it
// is shopping (Roster-style rows with value + Offer) and what it needs.
// My team is bold with the YOU tag (never link blue); "listed …" times are in the league time zone (I-044).
import { Fragment } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { Badge, BarTotal, ButtonLink, Chip, Collapsible, EmptyState, PageHeader, PosBadge, SectionBar, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { PickIcon } from "@/components/trades/trade-card";
import { TradesNav } from "@/components/trades/trade-nav";
import { TeamText } from "@/components/trades/value-display";
import { BlockEditor, RemoveBlockEntry } from "@/components/trades/block-editor";
import { loadTradeAssets } from "@/lib/trades/assets";
import { OUTLOOK_LABEL, fmtValue } from "@/lib/value/model";
import { cn, fmtMoney, timeAgo } from "@/lib/utils";
import { teamLabel } from "@/lib/manager-label";

export const metadata = { title: "Trade Block" };

export default async function TradeBlockPage({ searchParams }: { searchParams: Promise<{ pos?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const { league, settings, myTeam } = ctx;
  const tz = settings.general.timezone;
  const header = (kicker: string) => <PageHeader kicker={kicker} title="Trade Block" nav={<TradesNav active="block" showBlock={settings.trades.showTradeBlock} className="mb-0" />} />;
  if (!settings.trades.showTradeBlock)
    return (
      <div>
        {header(`${ctx.season} Season`)}
        <EmptyState title="The Trade Block Is Turned Off">The commissioner has disabled the trade block for this league.</EmptyState>
      </div>
    );

  const [teams, entries, openOffers] = await Promise.all([
    loadTradeAssets(league.id),
    db.tradeBlockEntry.findMany({ where: { leagueId: league.id }, orderBy: { createdAt: "desc" } }),
    db.tradeTeam.groupBy({ by: ["teamId"], where: { trade: { leagueId: league.id, status: "PROPOSED" } }, _count: true }),
  ]);
  const offersBy = new Map(openOffers.map((o) => [o.teamId, o._count]));
  const playerBy = new Map(teams.flatMap((t) => t.players.map((p) => [p.id, { p, teamId: t.id }] as const)));
  const pickBy = new Map(teams.flatMap((t) => t.picks.map((p) => [p.id, { p, teamId: t.id }] as const)));
  const positions = [...new Set(settings.roster.slots.flatMap((s) => s.eligible))];
  const posFilter = positions.includes(sp.pos ?? "") || sp.pos === "PICKS" ? sp.pos! : "";

  // only entries whose asset is still on that team
  const live = entries.filter((e) => {
    if (e.kind === "SEEKING") return true;
    if (e.playerId) return playerBy.get(e.playerId)?.teamId === e.teamId;
    if (e.pickId) return pickBy.get(e.pickId)?.teamId === e.teamId;
    return false;
  });
  const byTeam = teams
    .map((t) => {
      const mine = live.filter((e) => e.teamId === t.id);
      const offering = mine.filter((e) => e.kind === "OFFERING");
      const seeking = mine.filter((e) => e.kind === "SEEKING");
      const matches = !posFilter
        ? true
        : posFilter === "PICKS"
          ? offering.some((e) => e.pickId) || seeking.some((e) => e.position === "PICKS")
          : offering.some((e) => e.playerId && playerBy.get(e.playerId)?.p.position === posFilter) || seeking.some((e) => e.position === posFilter);
      return { team: t, offering, seeking, matches, latest: mine[0]?.createdAt ?? null };
    })
    .filter((x) => (x.offering.length || x.seeking.length) && x.matches)
    .sort((a, b) => (a.team.id === myTeam?.id ? -1 : b.team.id === myTeam?.id ? 1 : (b.latest?.getTime() ?? 0) - (a.latest?.getTime() ?? 0)));
  const quiet = teams.filter((t) => !live.some((e) => e.teamId === t.id));
  const me = myTeam ? teams.find((t) => t.id === myTeam.id) : null;
  const myEntries = me ? live.filter((e) => e.teamId === me.id) : [];

  const offeringCount = live.filter((e) => e.kind === "OFFERING").length;
  const seekingCount = live.filter((e) => e.kind === "SEEKING").length;
  const chipHref = (p: string) => (p ? `/trades/block?pos=${encodeURIComponent(p)}` : "/trades/block");

  return (
    <div>
      {header(`${teams.length - quiet.length} of ${teams.length} Teams on the Block`)}
      {me && (
        <section className="card mb-4 px-4">
          <Collapsible
            summary="Your Trade Block"
            meta={`${myEntries.filter((e) => e.kind === "OFFERING").length} listed · ${myEntries.filter((e) => e.kind === "SEEKING").length} need${myEntries.filter((e) => e.kind === "SEEKING").length === 1 ? "" : "s"}`}
            defaultOpen={!myEntries.some((e) => e.kind === "OFFERING") || !myEntries.some((e) => e.kind === "SEEKING")}
          >
            <BlockEditor
              players={me.players.map((p) => ({ id: p.id, label: p.fullName, sub: `${p.position} · $${p.salary} × ${p.contractYears}y`, value: p.value }))}
              picks={me.picks.map((p) => ({ id: p.id, label: p.shortLabel, sub: p.pickInRound ? `Pick ${p.slotLabel}` : `Proj. ${p.slotLabel}`, value: p.value }))}
              positions={[...positions, ...(settings.trades.allowDraftPickTrading ? ["PICKS"] : [])]}
              allowPicks={settings.trades.allowDraftPickTrading}
            />
          </Collapsible>
        </section>
      )}

      {/* the league's listings: players and picks listed, and the needs */}
      <SectionBar
        title="On the Block"
        sticky={false}
        className="mb-3"
        value={offeringCount || seekingCount ? <BarTotal label="Listed" value={offeringCount} second={{ label: "Needs", value: seekingCount }} /> : undefined}
      />
      <ScrollRow className="-mx-4 mb-3 gap-2 px-4 scroll-px-4 sm:mx-0 sm:px-0 sm:scroll-px-0" aria-label="Filter by position">
        <Chip href={chipHref("")} active={!posFilter} scroll={false}>
          All
        </Chip>
        {positions.map((p) => (
          <Chip key={p} href={chipHref(p)} active={posFilter === p} scroll={false}>
            {p === "DEF" ? "DST" : p}
          </Chip>
        ))}
        {settings.trades.allowDraftPickTrading && (
          <Chip href={chipHref("PICKS")} active={posFilter === "PICKS"} scroll={false}>
            Picks
          </Chip>
        )}
      </ScrollRow>

      {byTeam.length ? (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {byTeam.map(({ team: t, offering, seeking }) => {
            const isMe = t.id === myTeam?.id;
            const offers = offersBy.get(t.id) ?? 0;
            return (
              <section key={t.id} className="card overflow-hidden">
                <header className="flex items-center gap-3 px-4 pb-2 pt-3">
                  <TeamLogo team={t} size={40} />
                  <div className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline">
                      <Link href={`/teams/${t.id}`} title={teamLabel(t.name, t.manager)} className={cn("flex min-w-0 text-headline leading-5 text-ink hover:underline", isMe && "font-bold")}>
                        <TeamName team={t} manager={t.manager} />
                      </Link>
                      {isMe && <YouTag />}
                    </span>
                    <div className="flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                      <span className="numeral shrink-0">{t.record}</span>
                      <Badge tone={t.outlook === "contender" ? "green" : "neutral"}>{OUTLOOK_LABEL[t.outlook]}</Badge>
                      <span className="truncate">
                        {settings.salaryCap.enabled ? `${fmtMoney(t.cap.space)} room` : ""}
                        {offers > 0 ? `${settings.salaryCap.enabled ? " · " : ""}${offers} open offer${offers === 1 ? "" : "s"}` : ""}
                      </span>
                    </div>
                  </div>
                  {!isMe && myTeam && (
                    <ButtonLink href={`/trades/new?team=${t.id}`} variant="tinted" aria-label={`Make an offer to ${t.name}`}>
                      <ArrowLeftRight size={15} /> Offer
                    </ButtonLink>
                  )}
                </header>
                {offering.length > 0 && (
                  <ul className="divide-y divide-line/70 border-t border-line/70">
                    {offering.map((e) => {
                      const pl = e.playerId ? playerBy.get(e.playerId)?.p : undefined;
                      const pk = e.pickId ? pickBy.get(e.pickId)?.p : undefined;
                      const href = `/trades/new?team=${t.id}&${pl ? `player=${pl.id}` : `pick=${pk?.id}`}`;
                      const label = pl?.fullName ?? pk?.label ?? "entry";
                      return (
                        <li key={e.id} className="flex min-h-[68px] items-center gap-3 px-4 py-2.5">
                          {pl ? <HeadshotBadge player={{ id: pl.id, fullName: pl.fullName, position: pl.position }} nflTeam={pl.nflTeam} size={40} /> : <PickIcon round={pk?.round} />}
                          <div className="min-w-0 flex-1">
                            {pl ? (
                              <>
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <Link href={`/players/${pl.id}`} title={pl.fullName} className="truncate text-headline leading-5 text-ink hover:underline">
                                    {pl.fullName}
                                  </Link>
                                  <InjuryLetter status={pl.injuryStatus} className="text-footnote" />
                                </div>
                                <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                                  <PosPill pos={pl.position} />
                                  <span className="min-w-0 truncate">
                                    {pl.nflTeam ?? "FA"} · <span className="numeral font-medium text-ink">${pl.salary} · {pl.contractYears} yr{pl.contractYears === 1 ? "" : "s"}</span>
                                    {pl.age ? ` · ${pl.age}y` : ""} · {pl.seasonPoints.toFixed(1)} pts
                                  </span>
                                </div>
                              </>
                            ) : (
                              <>
                                <TeamText text={pk?.label ?? ""} teams={teams} className="text-headline leading-5 text-ink" />
                                <div className="text-footnote text-muted">{pk?.pickInRound ? `Pick ${pk.slotLabel}` : `Projected ${pk?.slotLabel}`}</div>
                              </>
                            )}
                            <div className="mt-0.5 truncate text-footnote leading-4 text-muted" title={e.note ?? undefined}>
                              {e.note ? <span className="text-ink">“{e.note}” · </span> : null}
                              listed {timeAgo(e.createdAt, tz)}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="t-figure text-figure text-ink">{fmtValue(pl?.value ?? pk?.value ?? 0)}</div>
                            <div className="t-label text-muted">Value</div>
                          </div>
                          {isMe ? (
                            <RemoveBlockEntry id={e.id} label={label} />
                          ) : (
                            myTeam && (
                              <ButtonLink href={href} variant="secondary" size="sm" aria-label={`Make an offer for ${label}`} className="px-2.5">
                                Offer
                              </ButtonLink>
                            )
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {seeking.length > 0 && (
                  <div className="border-t border-line/70 px-4 py-3">
                    <div className="eyebrow mb-2">Looking For</div>
                    <ul className="flex flex-wrap gap-2">
                      {seeking.map((e) => (
                        <li key={e.id} className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-sunken py-1 pl-1.5 pr-2.5 text-footnote">
                          {e.position === "PICKS" ? <Badge tone="brand">Picks</Badge> : <PosBadge pos={e.position} />}
                          {e.note && (
                            <span className="min-w-0 truncate text-ink" title={e.note}>
                              {e.note}
                            </span>
                          )}
                          {isMe && <RemoveBlockEntry id={e.id} label={`${e.position} need`} className="-my-1 -mr-1.5" />}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState title={posFilter ? "Nobody Is Shopping or Seeking That Position" : "The Trade Block Is Empty"}>
          {posFilter ? "Try another position." : me ? "List a player or pick you'd move, or the positions you need." : "Listed players and needs show up here."}
        </EmptyState>
      )}

      {quiet.length > 0 && byTeam.length > 0 && !posFilter && (
        <p className="mt-4 px-1 text-footnote text-muted">
          Nothing listed:{" "}
          {quiet.map((t, i) => (
            <Fragment key={t.id}>
              {i > 0 && ", "}
              <TeamName team={t} manager={t.manager} wrap />
            </Fragment>
          ))}
          .{" "}
          <Link href="/trades/new" className="link">
            Send an offer
          </Link>
        </p>
      )}
    </div>
  );
}
