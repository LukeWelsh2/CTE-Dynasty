// Draft Picks — "Which rookie picks do I own?" (Press Box sub-page): the large title under the team · seasons kicker,
// the My Team chips, the KPI four (owned, firsts, acquired, traded away), then one ruled section per season (owned
// picks — named once: the slot tile "1.12", the title "Late 1st" — traded ones dimmed with the new owner), Traded
// Away, and last the button cards to the next draft, the rookie rankings and the trade builder (I-126). The draft
// format and order rules sit behind each season's ⓘ.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ListOrdered, Repeat, Trophy } from "lucide-react";
import { Badge, BarTotal, ButtonCard, ButtonStack, EmptyState, Note, PageHeader, SectionBar, SummaryStrip, TeamLogo, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { getLeagueContext } from "@/lib/league";
import { teamLabel } from "@/lib/manager-label";
import { loadManagerFirstNames } from "@/lib/manager-names";
import { loadPicks, loadTeamHeader, resolveManagedTeam, type PickRow } from "@/lib/team/data";
import { formatDate } from "@/lib/team/format";
import { orderMethodLabel } from "@/lib/team/picks";
import { pickSlotLabel, seasonSpan } from "@/lib/team/subpages";
import { cn, fmtMoney, ordinal } from "@/lib/utils";
import { CommishMode, TeamSubtitle } from "@/components/team/bits";
import { TeamTabs } from "@/components/team/team-tabs";

export const metadata: Metadata = { title: "Draft Picks" };

export default async function PicksPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const ctx = await getLeagueContext();
  const sp = await searchParams;
  const resolved = await resolveManagedTeam(ctx, sp.team);
  if (resolved.kind === "redirect") redirect(resolved.to);
  if (resolved.kind === "none") {
    return (
      <div>
        <PageHeader title="Draft Picks" shortTitle="Picks" />
        <TeamTabs active="picks" keepers={ctx.settings.keepers.enabled} />
        <EmptyState title="No Team">Join a team to see its rookie draft picks.</EmptyState>
      </div>
    );
  }
  const { settings } = ctx;
  const teamId = resolved.teamId;
  // the manager first names (the shell's map, cached per request) for the plain-text titles
  const [header, data, names] = await Promise.all([loadTeamHeader(ctx, teamId), loadPicks(ctx, teamId), loadManagerFirstNames(ctx.league.id)]);
  const rounds = settings.draft.rookie.rounds;
  const firsts = data.owned.filter((p) => p.round === 1).length;
  const acquired = data.owned.filter((p) => p.originalTeam.id !== teamId).length;
  const ownOriginal = data.owned.length - acquired;
  const tz = settings.general.timezone;
  const canTradePicks = settings.trades.enabled && settings.trades.allowDraftPickTrading;
  const nd = data.nextDraft;
  const style = settings.draft.rookie.style === "SNAKE" ? "snake" : "linear";
  const orderInfo = (
    <p>
      {style === "snake" ? "Snake" : "Linear"} order by {orderMethodLabel(settings.draft.rookie.orderMethod)}, {rounds} round{rounds === 1 ? "" : "s"}. Slots for the next draft are projected from the
      current standings; later drafts are set by that season&apos;s standings.
    </p>
  );

  return (
    <div>
      {/* the kicker is the team and the seasons; rounds and the draft style are each season's ⓘ (P2.10) */}
      <PageHeader title="Draft Picks" shortTitle="Picks" kicker={<TeamSubtitle team={header.team} parts={[seasonSpan(data.seasons)]} />} subtitle={resolved.commishEdit ? <CommishMode logged={false} /> : undefined} />
      <TeamTabs active="picks" teamId={resolved.commishEdit ? teamId : null} keepers={settings.keepers.enabled} />

      <SummaryStrip
        items={[
          { label: "Owned", value: data.owned.length, sub: `${ownOriginal} own · ${acquired} in` },
          { label: "1sts", value: firsts, sub: `${data.seasons.length} drafts`, title: `First-round picks in the next ${data.seasons.length} drafts` },
          { label: "Acquired", value: acquired, sub: "via trade", tone: acquired > 0 ? "good" : undefined },
          { label: "Traded", value: data.tradedAway.length, sub: "away", tone: data.tradedAway.length > 0 ? "bad" : undefined },
        ]}
      />

      <div className="mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-6 lg:grid-cols-2 xl:grid-cols-3">
        {data.seasons.map((season) => {
          const mine = data.owned.filter((p) => p.season === season);
          const gone = data.tradedAway.filter((p) => p.season === season);
          return (
            <SectionBar
              key={season}
              id={`season-${season}`}
              title={`${season} Rookie Draft`}
              value={<BarTotal label="Owned" value={mine.length} second={gone.length ? { label: "Traded", value: gone.length } : null} />}
              info={orderInfo}
              infoTitle="Draft Order"
              className="min-w-0"
            >
              {mine.length === 0 && gone.length === 0 ? (
                <Note>No picks in the {season} draft.</Note>
              ) : (
                <ul>
                  {Array.from({ length: rounds }, (_, i) => i + 1).flatMap((round) => [
                    ...mine.filter((p) => p.round === round).map((p) => <PickItem key={p.id} p={p} myTeamId={teamId} tz={tz} names={names} />),
                    ...gone.filter((p) => p.round === round).map((p) => <TradedItem key={p.id} p={p} />),
                  ])}
                </ul>
              )}
            </SectionBar>
          );
        })}

        {/* the count is the Traded KPI's; a grid cell so it lines up with the draft columns */}
        <SectionBar id="traded" title="Traded Away" className="min-w-0">
          {data.tradedAway.length === 0 ? (
            <Note>You still own all of your picks.</Note>
          ) : (
            <ul>
              {data.tradedAway.map((p) => (
                <li key={p.id} className="border-b border-line last:border-b-0">
                  <Link href={`/teams/${p.owner.id}`} className="flex min-h-14 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed-fill">
                    <TeamLogo team={p.owner} size={32} round />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-headline text-ink">
                        {p.season} {ordinal(p.round)}
                      </span>
                      <span className="block truncate text-footnote text-muted">
                        <TeamName team={p.owner} wrap className="font-medium" />
                        {p.acquiredAt ? ` · ${formatDate(p.acquiredAt, tz)}` : ""}
                      </span>
                    </span>
                    <span className="numeral shrink-0 text-right text-footnote text-muted">{p.pickInRound ? pickSlotLabel(p.round, p.pickInRound) : "TBD"}</span>
                    <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionBar>
      </div>

      {/* where to go next, after the lists (I-126) */}
      <ButtonStack label="Draft links" className="mt-6 sm:grid-cols-2 lg:grid-cols-3">
        {nd && (
          <ButtonCard
            href="/draft/rookie"
            icon={<Trophy aria-hidden />}
            title={nd.name}
            subtitle={nd.status === "LIVE" ? <span className="font-bold text-live">Live now · open the draft room</span> : nd.status === "COMPLETE" ? "Complete · see the results" : nd.startTime ? `Starts ${formatDate(nd.startTime, tz)}` : "Date to be announced"}
          />
        )}
        <ButtonCard href="/rookies" icon={<ListOrdered aria-hidden />} title="Rookie Rankings" subtitle="This year's class, ranked" />
        {canTradePicks && <ButtonCard href="/trades/new" icon={<Repeat aria-hidden />} title="Trade Picks" subtitle="Build a trade with picks" />}
      </ButtonStack>
    </div>
  );
}

/** A pick's name, said once: "Late 1st" when the slot is known (the tile shows "1.12"), else "1st Round". */
function pickTitle(p: PickRow): string {
  return p.pickInRound ? p.tier : `${ordinal(p.round)} Round`;
}

/** The slot tile: "1.12" over Proj / Set (or Traded), "TBD" over Slot while the slot is unknown. */
function PickSquare({ p, dim }: { p: PickRow; dim?: boolean }) {
  return (
    <span className={cn("flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-tile", dim ? "border border-dashed border-line text-muted" : "bg-sunken text-ink")}>
      <span className="t-figure text-figure-lg">{p.pickInRound ? pickSlotLabel(p.round, p.pickInRound) : "TBD"}</span>
      <span className="t-label text-muted">{dim ? "Traded" : p.pickInRound ? (p.projected ? "Proj" : "Set") : "Slot"}</span>
    </span>
  );
}

function PickItem({ p, myTeamId, tz, names }: { p: PickRow; myTeamId: string; tz: string; names: Record<string, string> }) {
  const via = p.originalTeam.id !== myTeamId;
  return (
    <li className="flex min-h-16 items-center gap-3 border-b border-line py-2 last:border-b-0">
      <PickSquare p={p} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-headline text-ink">{pickTitle(p)}</span>
          {via && <Badge tone="brand">via {p.originalTeam.abbrev}</Badge>}
          {p.conditional ? (
            <Badge tone="warn" title={p.note ?? undefined}>
              Conditional
            </Badge>
          ) : p.needsReview ? (
            <Badge tone="warn" title={p.note ?? "A commissioner is confirming this pick's owner"}>
              To Confirm
            </Badge>
          ) : null}
        </span>
        {p.pickInRound && (p.overall || p.salary !== null) ? (
          <span className="block truncate text-footnote text-muted">{[p.overall ? `#${p.overall} overall` : null, p.salary !== null ? `${fmtMoney(p.salary)} scale` : null].filter(Boolean).join(" · ")}</span>
        ) : null}
        {via && (
          <span className="block truncate text-footnote text-muted" title={teamLabel(p.originalTeam.name, names[p.originalTeam.id])}>
            From <TeamName team={p.originalTeam} wrap className="font-medium" />
            {p.acquiredAt && <> · {formatDate(p.acquiredAt, tz)}</>}
          </span>
        )}
        {(p.conditional || p.needsReview) && p.note && <span className="mt-0.5 block text-footnote text-muted">{p.note}</span>}
      </span>
    </li>
  );
}

function TradedItem({ p }: { p: PickRow }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={`/teams/${p.owner.id}`} className="flex min-h-16 items-center gap-3 py-2 text-muted transition-colors duration-press active:bg-pressed-fill">
        <PickSquare p={p} dim />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-headline">{pickTitle(p)}</span>
            {p.conditional ? (
              <Badge tone="warn">Conditional</Badge>
            ) : p.needsReview ? (
              <Badge tone="warn">To Confirm</Badge>
            ) : null}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-footnote">
            <span className="shrink-0">Owned by</span>
            <TeamLogo team={p.owner} size={16} />
            <TeamName team={p.owner} className="font-medium text-ink" />
          </span>
        </span>
        <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
      </Link>
    </li>
  );
}
