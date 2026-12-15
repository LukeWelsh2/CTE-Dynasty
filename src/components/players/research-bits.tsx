// Shared pieces of the player research pages (Research's md+ tables, the roster grid, NFL scores): shortName and the
// player identity cell (headshot → quick card, name → profile, position pill, NFL team, injury letter). Research's
// sub-tab strip is src/components/research/research-tabs.tsx. Server-safe (PlayerCardButton is a client island).
import Link from "next/link";
import { PlayerHeadshot } from "@/components/ui/core";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { PlayerCardButton } from "@/components/players/player-card";
import { cn } from "@/lib/utils";

/** "J. Allen" (team defenses keep their name) */
export function shortName(name: string, position?: string) {
  if (position === "DEF") return name;
  const parts = name.split(" ");
  return parts.length > 1 ? `${parts[0]![0]}. ${parts.slice(1).join(" ")}` : name;
}

export interface CellPlayer {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
}

/**
 * Player identity: headshot (opens the quick card) · name (links to the profile) · position pill + NFL team + red
 * injury letter, then an optional extra line. `badge` uses the NFL-logo headshot of the Roster pattern (phone rows).
 * The name's link stretches over the whole cell (I-164): give the table cell `relative` so the hit area is the row's
 * height; the photo button and anything interactive in `extra` / `sub` sit above it (`relative z-[1]`).
 */
export function PlayerCell({
  player,
  injury,
  extra,
  sub,
  size = 32,
  badge,
  mine,
  short,
  className,
}: {
  player: CellPlayer;
  injury?: string | null;
  /** after the NFL team on the second line (owner tag, rookie mark…) */
  extra?: React.ReactNode;
  /** a third line */
  sub?: React.ReactNode;
  size?: number;
  badge?: boolean;
  mine?: boolean;
  /** abbreviate the first name ("J. Allen") */
  short?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("group/cell flex min-w-0 items-center gap-2.5", className)}>
      <PlayerCardButton playerId={player.id} playerName={player.fullName} className="relative z-[1]">
        {badge ? <HeadshotBadge player={player} nflTeam={player.team} size={size} /> : <PlayerHeadshot player={player} size={size} />}
      </PlayerCardButton>
      <div className="min-w-0 flex-1">
        <Link
          href={`/players/${player.id}`}
          title={player.fullName}
          className={cn(
            "block truncate font-semibold leading-5 after:absolute after:inset-0 after:content-[''] group-hover/cell:underline focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent",
            badge ? "text-headline font-bold" : "text-callout",
            mine ? "text-accent" : "text-ink",
          )}
        >
          {short ? shortName(player.fullName, player.position) : player.fullName}
        </Link>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote leading-4 text-ink">
          <PosPill pos={player.position} />
          {player.position !== "DEF" && <span className="shrink-0 font-medium">{player.team ?? "FA"}</span>}
          <InjuryLetter status={injury} />
          {extra}
        </div>
        {sub && <div className="mt-1 flex min-w-0 text-footnote leading-4 text-muted">{sub}</div>}
      </div>
    </div>
  );
}
