"use client";
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Player card entry points (S4-F). Frozen props:
//   <PlayerCardButton playerId playerName className? tab?>children</PlayerCardButton>
//       a button (aria-label "Open player card for {name}", data-player-card) that opens the full-height card sheet.
//   <PlayerCardModal playerId onClose tab? story? />
//       the card sheet itself, for a host that keeps its own open state (e.g. the matchup view). `story` (a NewsItem
//       id, with tab "news") opens the card at that story's article (Research › News).
// Both render PlayerCardSheet (@/components/players/card/card-view). `tab` takes a CardTab key
// (overview | log | news | stats | contract). The same card body is the /players/[id] page.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import { useState } from "react";
import { PlayerCardSheet } from "@/components/players/card/card-view";
import type { CardTab } from "@/components/players/card/logic";
import { cn } from "@/lib/utils";

/** Wrap a headshot, a name or a whole row to open the player's card */
export function PlayerCardButton({
  playerId,
  playerName,
  children,
  className,
  tab,
}: {
  playerId: string;
  playerName: string;
  children: React.ReactNode;
  className?: string;
  tab?: CardTab;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-player-card=""
        onClick={() => setOpen(true)}
        className={cn("shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500", className)}
        aria-label={`Open player card for ${playerName}`}
        aria-haspopup="dialog"
      >
        {children}
      </button>
      {open && <PlayerCardSheet playerId={playerId} initialTab={tab} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The card sheet, opened and closed by its host */
export function PlayerCardModal({ playerId, onClose, tab, story }: { playerId: string; onClose: () => void; tab?: CardTab; story?: string | null }) {
  return <PlayerCardSheet playerId={playerId} initialTab={tab} initialStory={story} onClose={onClose} />;
}
