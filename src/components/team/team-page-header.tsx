"use client";
// Another team's roster header (prototype "other team" branch of renderRoster, REF/10): S2-A's RosterHeader in its
// "other" variant — the team disc, the name ▾ (Teams sheet), "manager · W-L · Nth place", "$X cap room · Division"
// — with the other-team quick tiles: My Team · Message · Trades, plus Manage for a commissioner who can edit lineups.
// Message opens (or creates) a direct-message channel with the team's manager; a tile that can't act stays dimmed
// and says why on tap.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { toast } from "sonner";
import { RosterHeader } from "@/components/team/roster-header";
import type { QuickTile } from "@/components/ui/tiles";
import type { TeamHeaderData, TeamsSheetRow } from "@/lib/team/data";
import { friendlyError } from "@/lib/team/format";

export interface OtherTeamHeaderProps {
  data: TeamHeaderData;
  /** every team in standings order (the Teams sheet) */
  teams: TeamsSheetRow[];
  myTeamId: string | null;
  /** commissioner with commissioner.canEditLineups: the Teams sheet opens rosters as /team?team=<id>, and a Manage tile */
  manageOthers: boolean;
  /** the viewer can propose a trade to this team (trades on, the viewer has a team, not their own) */
  canTrade: boolean;
  /** why the Trades tile is dimmed */
  tradeReason?: string;
  /** the viewer is signed in as this team's manager (this is "my team" seen from /teams/[id]) */
  mine: boolean;
}

export function OtherTeamHeader({ data, teams, myTeamId, manageOthers, canTrade, tradeReason, mine }: OtherTeamHeaderProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const owner = data.owner;
  const teamId = data.team.id;

  const message = async () => {
    if (!owner || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/chat/dm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userIds: [owner.id] }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        // the server's own refusal reads as a sentence; anything else gets the plain fallback
        toast.error(typeof body.error === "string" && body.error ? body.error : "Couldn't open the conversation. Try again.");
        setBusy(false);
        return;
      }
      router.push(`/chat/${body.slug}`);
    } catch (e) {
      toast.error(friendlyError(e, "Couldn't open the conversation — check your connection and try again."));
      setBusy(false);
    }
  };

  const tiles: QuickTile[] = [
    myTeamId
      ? { label: mine ? "Lineup" : "My Team", icon: "jersey", href: "/team" }
      : { label: "My Team", icon: "jersey", disabled: true, disabledReason: "You don't manage a team in this league." },
    owner && !mine
      ? { label: busy ? "Opening…" : "Message", icon: "chatBubble", onClick: message }
      : { label: "Message", icon: "chatBubble", disabled: true, disabledReason: mine ? "This is your team." : "This team has no manager to message yet." },
    canTrade
      ? { label: "Trades", icon: "movesCircle", href: `/trades/new?team=${encodeURIComponent(teamId)}` }
      : { label: "Trades", icon: "movesCircle", disabled: true, disabledReason: tradeReason ?? "You can't propose a trade to this team." },
  ];
  if (manageOthers && !mine) tiles.push({ label: "Manage", icon: <Shield size={20} strokeWidth={1.75} aria-hidden />, href: `/team?team=${encodeURIComponent(teamId)}` });

  return <RosterHeader data={data} teams={teams} myTeamId={myTeamId} manageOthers={manageOthers} variant="other" tiles={tiles} />;
}
