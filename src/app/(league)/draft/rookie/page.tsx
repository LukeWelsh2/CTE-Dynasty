// Rookie Draft Room — the live rookie draft (on the clock, the board, my queue); other rookie drafts sit in a switch
// under the room's title (?id= picks one). Before the draft is created: an empty state pointing to the Draft Center and
// My Big Board.
import type { Metadata } from "next";
import { getLeagueContext } from "@/lib/league";
import { ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { firstOpenDraftSeason } from "@/lib/picks";
import { pickRoomDraft } from "@/lib/draft/pick";
import { getRookieRoomState } from "@/lib/draft/state";
import { RookieRoom } from "@/components/draft/rookie-room";

const PAGE = PAGE_TITLES["/draft/rookie"];
export const metadata: Metadata = { title: PAGE.title };

export default async function RookieDraftRoomPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const ctx = await getLeagueContext();
  const { id } = await searchParams;
  const { draft, all } = await pickRoomDraft(ctx.league.id, "ROOKIE", id);
  if (!draft) {
    const next = firstOpenDraftSeason(ctx.league.season, ctx.league.phase);
    return (
      <div className="space-y-4">
        <PageHeader kicker="Draft" title={PAGE.title} shortTitle={PAGE.short} className="!mb-0" />
        <EmptyState title={`The ${next} Rookie Draft Isn't Set Up Yet`}>
          {ctx.isCommish ? "Create it from the Draft Center — the order comes from the league's draft settings." : "The commissioner creates it from the Draft Center. Build your big board meanwhile."}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <ButtonLink href="/draft" size="md">
              Draft Center
            </ButtonLink>
            <ButtonLink href={`/draft/board?class=${next}`} size="md" variant="secondary">
              My Big Board
            </ButtonLink>
          </div>
        </EmptyState>
      </div>
    );
  }
  const state = await getRookieRoomState(draft.id, { teamId: ctx.myTeam?.id ?? null, isCommish: ctx.isCommish });
  if (!state) return <EmptyState title="Draft Not Found" />;
  // the other rookie drafts: a switch directly under the room's title
  const nav = all.length > 1 ? <TabLinks variant="switch" className="!mb-0" ariaLabel="Rookie draft" active={draft.id} tabs={all.map((d) => ({ key: d.id, label: d.name, href: `/draft/rookie?id=${d.id}` }))} /> : undefined;
  return <RookieRoom initial={state} nav={nav} />;
}
