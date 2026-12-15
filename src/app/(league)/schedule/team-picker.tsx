"use client";
// My Games team chooser: a grey name chip ("TEAM Avery - Gridiron Gang ▾"; blue when another team is picked) with the
// phone's own picker laid over it (a native <select>), so any team's schedule is one tap away. Your own team goes back
// to /schedule. WeekIntoView: All Games opened for one week (?week=n, the League hub's "every game of the week")
// brings that week's block into view once.
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { chipClass, TeamName } from "@/components/ui/core";
import { useTeamLabel } from "@/components/ui/manager-names";
import { cn } from "@/lib/utils";

export function TeamPicker({ value, myTeamId, teams }: { value: string; myTeamId: string | null; teams: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // the <option>s cannot style text: the plain "Avery - Gridiron Gang"
  const label = useTeamLabel();
  const ordered = [...teams.filter((t) => t.id === myTeamId), ...teams.filter((t) => t.id !== myTeamId)];
  const picked = teams.find((t) => t.id === value);
  const other = !!picked && picked.id !== myTeamId;
  return (
    // a name chip: the team reads in Figtree as written; only the TEAM label is voice caps
    <label className={cn(chipClass(other, "md", undefined, { name: true }), "max-w-full cursor-pointer pr-2")}>
      <span className={cn("font-voice text-label uppercase", other ? "text-white/80" : "text-muted")}>Team</span>
      {picked ? <TeamName team={picked} /> : <span className="min-w-0 truncate">Choose a Team</span>}
      {pending ? <Loader2 size={15} className="shrink-0 animate-spin" aria-hidden /> : <ChevronDown size={15} className="shrink-0" aria-hidden />}
      <select
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        value={picked?.id ?? ""}
        aria-label="Show another team's schedule"
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return;
          start(() => router.push(v === myTeamId ? "/schedule" : `/schedule?team=${encodeURIComponent(v)}`));
        }}
      >
        {!picked && (
          <option value="" disabled>
            Choose a team…
          </option>
        )}
        {ordered.map((t) => (
          <option key={t.id} value={t.id}>
            {t.id === myTeamId ? `${label(t)} · My Team` : label(t)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Scrolls the element with this id into view once after the page lands (unless the URL already names an anchor). */
export function WeekIntoView({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash) return;
    // after the router's own scroll-to-top on arrival
    const r = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(r);
  }, [id]);
  return null;
}
