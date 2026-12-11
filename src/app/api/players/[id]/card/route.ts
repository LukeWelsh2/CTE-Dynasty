// Player card data (S4-F). GET /api/players/[id]/card                → { head, tab } with the Overview
//                          GET /api/players/[id]/card?tab=log|news|…   → { head, tab } with that tab's body
//                          GET /api/players/[id]/card?tab=…&only=1     → { tab } (a lazy tab switch in the open card)
//                          GET /api/players/[id]/card?tab=move         → { editor } — the viewer's lineup editor for
//                                                                        the card's Move sheet (own players only)
// Old tab values map as the page does (gamelog → log, projections → stats, transactions → contract).
import { getLeagueContextOrNull } from "@/lib/league";
import { cardTabFromParam } from "@/components/players/card/logic";
import { loadCard, loadCardMove, loadCardTab } from "@/lib/players/profile";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getLeagueContextOrNull();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return Response.json({ error: "Invalid player id" }, { status: 400 });
  const url = new URL(req.url);
  const rawTab = url.searchParams.get("tab");
  if (rawTab === "move") {
    const env = await loadCardMove(ctx, id);
    return Response.json(env, { status: "error" in env ? 409 : 200, headers: NO_STORE });
  }
  if (url.searchParams.get("only") === "1") {
    const tab = await loadCardTab(ctx, id, cardTabFromParam(rawTab));
    if (!tab) return Response.json({ error: "Player not found" }, { status: 404 });
    return Response.json({ tab }, { headers: NO_STORE });
  }
  const card = await loadCard(ctx, id, rawTab);
  if (!card) return Response.json({ error: "Player not found" }, { status: 404 });
  return Response.json(card, { headers: NO_STORE });
}
