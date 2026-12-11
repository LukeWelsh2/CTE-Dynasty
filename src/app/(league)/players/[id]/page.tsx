// /players/[id] — the player card as a full page (S4-F). The same card body as the sheet that opens from every
// PlayerCardButton: the NFL-team band with the action pill, tabs Overview · Game Log · News · Stats · Contract
// (?tab= overview | log | news | stats | contract; the old values gamelog / projections / transactions land on
// log / stats / contract), each tab's body loaded on first visit. The server renders the head and the asked tab.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { loadCard } from "@/lib/players/profile";
import { cardTabFromParam } from "@/components/players/card/logic";
import { PlayerCardView } from "@/components/players/card/card-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await db.player.findUnique({ where: { id }, select: { fullName: true } });
  return { title: p?.fullName ?? "Player" };
}

export default async function PlayerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getLeagueContext();
  const { id } = await params;
  const sp = await searchParams;
  const tab = cardTabFromParam(sp.tab);
  const card = await loadCard(ctx, id, tab);
  if (!card) notFound();
  return <PlayerCardView key={id} host="page" playerId={id} initial={card} initialTab={tab} />;
}
