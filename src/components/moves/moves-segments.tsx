"use client";
// Moves' segmented control [Waivers · Trades] (spec-moves §2.3, §3.4). Switching is by URL (?seg=, other params kept)
// and each segment keeps its own place: the scroll position is saved per segment in sessionStorage together with the
// view it belongs to (`viewKey`: the search, position and filters on Waivers, the chip on Trades). Coming back to a
// segment whose view is unchanged lands where you left it; otherwise the page stays put, so the control stays under
// the finger.
import { useEffect, useRef } from "react";
import { SegmentedLinks } from "@/components/ui/core";

export type MovesSeg = "waivers" | "trades";

const storeKey = (seg: MovesSeg) => `cte-moves-y:${seg}`;

function readPlace(seg: MovesSeg): { y: number; k: string } | null {
  try {
    const raw = sessionStorage.getItem(storeKey(seg));
    if (!raw) return null;
    const v = JSON.parse(raw) as { y?: unknown; k?: unknown };
    return typeof v.y === "number" && typeof v.k === "string" ? { y: v.y, k: v.k } : null;
  } catch {
    return null;
  }
}

function writePlace(seg: MovesSeg, y: number, k: string) {
  try {
    sessionStorage.setItem(storeKey(seg), JSON.stringify({ y: Math.max(0, Math.round(y)), k }));
  } catch {
    /* private mode: no memory */
  }
}

export function MovesSegments({ seg, hrefs, viewKey }: { seg: MovesSeg; hrefs: Record<MovesSeg, string>; viewKey: string }) {
  const shown = useRef<MovesSeg>(seg);

  // a segment switch (not the first paint): go to the new segment's saved place when its view is the same
  useEffect(() => {
    if (shown.current === seg) return;
    shown.current = seg;
    const saved = readPlace(seg);
    if (!saved || saved.k !== viewKey) return;
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: Math.min(saved.y, max) });
  }, [seg, viewKey]);

  // remember this segment's place as you scroll
  useEffect(() => {
    let raf = 0;
    const save = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => writePlace(seg, window.scrollY, viewKey));
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => {
      window.removeEventListener("scroll", save);
      cancelAnimationFrame(raf);
    };
  }, [seg, viewKey]);

  return (
    <div
      data-moves-seg=""
      onClickCapture={() => writePlace(seg, window.scrollY, viewKey)}
      className="mb-4 mt-[9px]"
    >
      <SegmentedLinks
        full
        scroll={false}
        ariaLabel="Moves view"
        active={seg}
        options={[
          { key: "waivers", label: "Waivers", href: hrefs.waivers },
          { key: "trades", label: "Trades", href: hrefs.trades },
        ]}
      />
    </div>
  );
}
