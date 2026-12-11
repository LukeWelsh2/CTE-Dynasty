"use client";
// Moves › Waivers' search field and position control (spec-moves §2.7). Both live in the URL (?q=, ?pos=) and narrow
// every player list on the segment (Free Agents, Watching, On Waivers Now, Rostered Players) and their counts; Your
// Claims is not a filtered list. Typing waits a moment before it updates the page; Return applies it at once and
// closes the keyboard. The paging of the free-agent list starts again on any change.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { SearchField, SegmentedControl } from "@/components/ui/client";
import { cn } from "@/lib/utils";

export function useMovesParams() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const apply = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    p.delete("page");
    const qs = p.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { apply, pending, sp };
}

export function WaiversControls({ positions, pos, q }: { positions: { value: string; label: string }[]; pos: string; q: string }) {
  const { apply, pending } = useMovesParams();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(q);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const flush = (value: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = value.trim().slice(0, 60);
    if (v === q) return;
    apply({ q: v || null });
  };
  return (
    <div data-moves-controls="" aria-busy={pending || undefined} className="space-y-4">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          flush(latest.current);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <SearchField
          name="q"
          placeholder="Search players"
          ariaLabel="Search players by name or NFL team"
          defaultValue={q}
          className="h-10"
          onChange={(v) => {
            latest.current = v;
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => flush(v), 300);
          }}
        />
      </form>
      <SegmentedControl
        full={positions.length <= 8}
        ariaLabel="Position"
        options={positions}
        value={pos}
        onChange={(v) => apply({ pos: v === "ALL" ? null : v })}
        className={cn(pending && "opacity-90")}
      />
    </div>
  );
}
