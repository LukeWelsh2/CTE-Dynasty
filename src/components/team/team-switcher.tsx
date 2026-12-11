"use client";
// Commissioner-only: jump to managing another team's lineup/roster (/team?team=<id>, /team/keepers?team=<id>). A
// native select (one tap opens the phone's own picker) with the YOU tag beside it while your own team is the one shown;
// on phones it takes the full row under the title, so a long team name is never cut. Options read "Avery - Gridiron
// Gang" (the manager's first name in front, plain text: an <option> can't style it; docs/DESIGN.md §4.4).
import { usePathname, useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { YouTag } from "@/components/ui/fantasy";
import { useTeamLabel } from "@/components/ui/manager-names";

export function TeamSwitcher({ teams, current, myTeamId }: { teams: { id: string; name: string }[]; current: string | null; myTeamId: string | null }) {
  const router = useRouter();
  const path = usePathname() ?? "/team";
  const label = useTeamLabel();
  return (
    <label className="flex w-full min-w-0 items-center gap-1.5 text-footnote text-muted sm:inline-flex sm:w-auto">
      <Shield size={14} className="shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />
      <span className="hidden sm:inline">Manage</span>
      <select
        aria-label="Commissioner: manage team"
        className="input h-10 w-auto min-w-0 max-w-full flex-1 rounded-full py-0 pl-3.5 text-callout font-semibold sm:h-9 sm:max-w-[280px] sm:flex-none"
        value={current ?? ""}
        onChange={(e) => {
          const id = e.target.value;
          router.push(id && id !== myTeamId ? `${path}?team=${encodeURIComponent(id)}` : path);
        }}
      >
        {!myTeamId && <option value="">Choose a Team…</option>}
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {label(t)}
          </option>
        ))}
      </select>
      {!!current && current === myTeamId && <YouTag className="ml-0.5" />}
    </label>
  );
}
