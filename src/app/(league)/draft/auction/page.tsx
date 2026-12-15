// Auction Room — the live salary auction while it runs; once complete, a compact pointer to Draft Results (the one
// home of every sale and the spending), so the recap isn't repeated here. Other auctions sit in a switch under the
// title (?id= picks one).
import type { Metadata } from "next";
import { getLeagueContext } from "@/lib/league";
import { ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { pickRoomDraft } from "@/lib/draft/pick";
import { getAuctionRoomState } from "@/lib/draft/state";
import { AuctionRoom } from "@/components/draft/auction-room";
import { CompletedAuction } from "@/components/draft/completed-auction";
import { auctionResults } from "@/lib/draft/results";
import { loadManagerFirstNames } from "@/lib/manager-names";

const PAGE = PAGE_TITLES["/draft/auction"];
export const metadata: Metadata = { title: PAGE.title };

export default async function AuctionRoomPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const ctx = await getLeagueContext();
  const { id } = await searchParams;
  const { draft, all } = await pickRoomDraft(ctx.league.id, "AUCTION", id);
  if (!draft) {
    return (
      <div className="space-y-4">
        <PageHeader kicker="Draft" title={PAGE.title} className="!mb-0" />
        <EmptyState title="No Auction Is Set Up">
          {ctx.isCommish ? "Create a startup or free-agent auction from the Draft Center." : "The commissioner hasn't scheduled an auction yet."}
          <div className="mt-4">
            <ButtonLink href="/draft" size="md">
              Draft Center
            </ButtonLink>
          </div>
        </EmptyState>
      </div>
    );
  }
  // the other auctions: a switch directly under the title (the room's head or the recap's)
  const nav = all.length > 1 ? <TabLinks variant="switch" className="!mb-0" ariaLabel="Auction" active={draft.id} tabs={all.map((d) => ({ key: d.id, label: d.name, href: `/draft/auction?id=${d.id}` }))} /> : undefined;
  if (draft.status === "COMPLETE") {
    const [results, managers] = await Promise.all([auctionResults(draft, ctx.league.season), loadManagerFirstNames(ctx.league.id)]);
    return <CompletedAuction draft={draft} results={results} isCommish={ctx.isCommish} timezone={ctx.settings.general.timezone} myTeamId={ctx.myTeam?.id ?? null} managers={managers} nav={nav} />;
  }
  const state = await getAuctionRoomState(draft.id, { teamId: ctx.myTeam?.id ?? null, isCommish: ctx.isCommish });
  if (!state) return <EmptyState title="Auction Not Found" />;
  return <AuctionRoom initial={state} timezone={ctx.settings.general.timezone} nav={nav} />;
}
