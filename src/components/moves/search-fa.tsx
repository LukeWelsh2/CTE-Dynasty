"use client";
// The way into Search Free Agents from Moves › Waivers (spec-moves §2.13.1): the "Search Free Agents" button card under
// the Free Agents list and the tint pill of the "No Players Found" row. Both open S4-A's PlayerSearchSheet in
// free-agent mode with the page's current search text and position, so the sheet opens narrowed the way the page is.
// Hook: [data-search-fa].
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { PlayerSearchSheet } from "@/components/players/player-search-sheet";
import { ButtonCard, buttonClass } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";

function useSheetSeed() {
  const sp = useSearchParams();
  return { q: sp.get("q") ?? "", pos: (sp.get("pos") ?? "ALL").toUpperCase() };
}

export function SearchFaCard({ positions, subtitle }: { positions: { value: string; label: string }[]; subtitle?: string }) {
  const [open, setOpen] = useState(false);
  const seed = useSheetSeed();
  return (
    <div data-search-fa="">
      <ButtonCard
        title="Search Free Agents"
        subtitle={subtitle ?? "Sort by projection, then add or claim in one tap"}
        icon={<Icon name="magnifier" size={20} />}
        onClick={() => setOpen(true)}
      />
      {open && <PlayerSearchSheet open onClose={() => setOpen(false)} mode="fa" initialQuery={seed.q} initialPos={seed.pos} positions={positions} />}
    </div>
  );
}

export function SearchFaPill({ positions }: { positions: { value: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const seed = useSheetSeed();
  return (
    <>
      <button type="button" data-search-fa="" aria-haspopup="dialog" onClick={() => setOpen(true)} className={buttonClass("tinted", "sm")}>
        <Icon name="magnifier" size={14} /> Search Free Agents
      </button>
      {open && <PlayerSearchSheet open onClose={() => setOpen(false)} mode="fa" initialQuery={seed.q} initialPos={seed.pos} positions={positions} />}
    </>
  );
}
