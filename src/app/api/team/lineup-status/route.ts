// GET /api/team/lineup-status — the Roster tab's red dot: does the viewer's lineup for the current week need fixing
// (an empty spot, a starter who can't play or one on bye)? It is the "must" part of the Roster's one ordered problem
// list (lineupMustFix = the first must-fix item of lineupAlerts, I-039), so the dot, the Roster's alert card and the
// hub's lineup line never disagree. League members only; a viewer without a team always gets { mustFix: false }.
// Never cached.
import { NextResponse } from "next/server";
import { assertLeagueMember } from "@/lib/league";
import { loadLineupStatus } from "@/lib/team/data";
import type { LineupStatus } from "@/lib/realtime/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  let ctx;
  try {
    ctx = await assertLeagueMember();
  } catch {
    return NextResponse.json({ error: "Not signed in to a league." }, { status: 401, headers: NO_STORE });
  }
  if (!ctx.myTeam) return NextResponse.json({ mustFix: false, reason: null } satisfies LineupStatus, { headers: NO_STORE });
  try {
    const status = await loadLineupStatus(ctx, ctx.myTeam.id);
    return NextResponse.json(status, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ mustFix: false, reason: null } satisfies LineupStatus, { status: 500, headers: NO_STORE });
  }
}
