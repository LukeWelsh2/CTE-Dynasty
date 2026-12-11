// GET /api/players/search — the player search sheet's results (components/players/player-search-sheet).
//   ?q=     name or NFL team code (≤ 60 characters; empty = everyone, in the mode's order)
//   ?pos=   a position filter (ALL · QB · RB · WR · TE · K · DEF · DL · LB · DB; "DST" reads as DEF)
//   ?mode=  all (every player) | fa (players on no league roster: free agents and the waiver wire)
//   ?limit= 0–50 (default 25; 0 = the count only, for the empty sheet's "Search 603 players") · ?offset= for "Show 25 More"
// Returns { rows: PlayerRowData[], total, offset, limit, mode, pos, week, positions } — rows in searchRank order
// (@/lib/players/logic), each with its owner word, claim date and the viewer's action. League members only; never
// cached. This is not /api/search (the global search of players, teams, managers and pages).
import { NextResponse } from "next/server";
import { z } from "zod";
import { assertLeagueMember } from "@/lib/league";
import { parsePositionFilter, searchPositionOptions } from "@/lib/players/logic";
import { searchPlayerSheet } from "@/lib/players/search";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

const querySchema = z.object({
  q: z.string().max(200).catch("").default(""),
  pos: z.string().max(8).catch("ALL").default("ALL"),
  mode: z.enum(["all", "fa"]).catch("all").default("all"),
  limit: z.coerce.number().int().min(0).max(50).catch(25).default(25),
  offset: z.coerce.number().int().min(0).max(5000).catch(0).default(0),
});

export async function GET(req: Request) {
  let ctx;
  try {
    ctx = await assertLeagueMember();
  } catch {
    return NextResponse.json({ error: "Not signed in to a league." }, { status: 401, headers: NO_STORE });
  }
  const sp = new URL(req.url).searchParams;
  const parsed = querySchema.safeParse({
    q: sp.get("q") ?? undefined,
    pos: sp.get("pos") ?? undefined,
    mode: sp.get("mode") ?? undefined,
    limit: sp.get("limit") ?? undefined,
    offset: sp.get("offset") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid search" }, { status: 400, headers: NO_STORE });
  const { q, mode, limit, offset } = parsed.data;
  const pos = parsePositionFilter(parsed.data.pos, ctx.settings);
  try {
    const result = await searchPlayerSheet(ctx, { q: q.slice(0, 60), pos: pos === "FLEX" ? "ALL" : pos, mode, limit, offset });
    return NextResponse.json({ ...result, positions: searchPositionOptions(ctx.settings) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Couldn't load players." }, { status: 500, headers: NO_STORE });
  }
}
