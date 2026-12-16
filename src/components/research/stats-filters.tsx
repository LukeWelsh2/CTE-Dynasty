"use client";
// Research › Stats: the "Filters" pill at the end of the pill row (Time Frame · Position · Players · Filters) and its
// sheet with the filters that have no pill of their own: a name search, NFL team, fantasy team, health and rookies.
// "Show Players" applies them together (one navigation, page 1); every value keeps its query parameter (q, nfl,
// status=team:<id>, health, rookies), so old links and shared views still open the same list.
// Also the phone list's sort (I-161): "SORT FPTS ↓" in the Players bar opens a sheet with every column the table sorts
// by and Descending / Ascending (the md+ table sorts from its column heads).
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ArrowDown, ArrowUp, SlidersHorizontal } from "lucide-react";
import { Modal, SearchField, SegmentedControl, Toggle } from "@/components/ui/client";
import { Button, ButtonCard, ButtonStack, buttonClass } from "@/components/ui/core";
import { useTeamLabel } from "@/components/ui/manager-names";
import { STATS_PATH, filtersToQuery, type PlayerFilters } from "@/lib/players/filters";
import { settleResearchScroll } from "./research-tabs";

export interface StatsSortOption {
  value: string;
  /** the picker's line ("FPTS (Season)") */
  label: string;
  /** the bar's short form ("FPTS", "PaYds") */
  short: string;
  /** the list sorted by this column in its usual direction */
  href: string;
}

/**
 * The Players bar's sort value: "SORT FPTS ↓", a 44px-tall hit area inside the 36px bar. It opens the picker: the
 * direction (applies to the current sort at once) and every sortable column (a pick applies at once, in that column's
 * usual direction). The sheet closes and the list keeps its scroll, like the filter pills.
 */
export function StatsSortButton({
  options,
  current,
  dir,
  dirHrefs,
}: {
  options: StatsSortOption[];
  current: string;
  dir: "asc" | "desc";
  /** the current sort in each direction */
  dirHrefs: { asc: string; desc: string };
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const cur = options.find((o) => o.value === current) ?? options[0];
  const go = (href: string) => {
    setOpen(false);
    router.push(href, { scroll: false });
    settleResearchScroll();
  };
  const Arrow = dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Sort: ${cur?.label ?? current}, ${dir === "asc" ? "ascending" : "descending"}`}
        onClick={() => setOpen(true)}
        className="relative inline-flex items-center gap-1 rounded-sm text-muted transition-opacity duration-press after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:opacity-60 active:duration-0"
      >
        <span className="t-label">Sort</span>
        <b className="t-label text-accent">{cur?.short ?? current}</b>
        <Arrow size={12} aria-hidden className="text-accent" />
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="Sort Players" subtitle="Research · Stats">
          <SegmentedControl
            full
            ariaLabel="Direction"
            value={dir}
            onChange={(v) => (v === dir ? setOpen(false) : go(dirHrefs[v]))}
            options={[
              { value: "desc", label: "Descending" },
              { value: "asc", label: "Ascending" },
            ]}
          />
          <ButtonStack label="Sort by" className="mt-4">
            {options.map((o) => (
              <ButtonCard key={o.value} title={o.label} checked={o.value === current} onClick={() => (o.value === current ? setOpen(false) : go(o.href))} />
            ))}
          </ButtonStack>
        </Modal>
      )}
    </>
  );
}

type Health = PlayerFilters["health"];

interface Draft {
  q: string;
  nfl: string;
  owner: string;
  health: Health;
  rookies: boolean;
}

/** How many of the sheet's filters are set (the pill's count). */
export function statsSheetFilterCount(f: PlayerFilters): number {
  return (f.q ? 1 : 0) + (f.nfl ? 1 : 0) + (f.status === "team" && f.owner ? 1 : 0) + (f.health !== "all" ? 1 : 0) + (f.rookies ? 1 : 0);
}

export function StatsFiltersPill({
  filters,
  nflTeams,
  teams,
}: {
  filters: PlayerFilters;
  nflTeams: { abbr: string; name: string }[];
  teams: { id: string; name: string; abbrev: string }[];
}) {
  const [open, setOpen] = useState(false);
  const count = statsSheetFilterCount(filters);
  return (
    <>
      <button
        type="button"
        data-k="more"
        data-row="rs-pill-more"
        aria-haspopup="dialog"
        aria-label={count ? `Filters: ${count} set` : "Filters"}
        onClick={() => setOpen(true)}
        className={buttonClass(count ? "tinted" : "secondary", "sm", "flex-none gap-1.5 whitespace-nowrap")}
      >
        <SlidersHorizontal size={14} aria-hidden />
        {count ? `Filters · ${count}` : "Filters"}
      </button>
      {open && <StatsFiltersSheet filters={filters} nflTeams={nflTeams} teams={teams} onClose={() => setOpen(false)} />}
    </>
  );
}

function StatsFiltersSheet({
  filters,
  nflTeams,
  teams,
  onClose,
}: {
  filters: PlayerFilters;
  nflTeams: { abbr: string; name: string }[];
  teams: { id: string; name: string; abbrev: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  // an <option> is plain text: the team with its manager's first name as a string ("Avery - Gridiron Gang")
  const teamLabel = useTeamLabel();
  const [d, setD] = useState<Draft>({
    q: filters.q,
    nfl: filters.nfl ?? "",
    owner: filters.status === "team" && filters.owner ? filters.owner : "",
    health: filters.health,
    rookies: filters.rookies,
  });
  // the search field is uncontrolled (kit SearchField); a new key remounts it empty on Clear
  const [qKey, setQKey] = useState(0);
  const set = (patch: Partial<Draft>) => setD((p) => ({ ...p, ...patch }));

  function apply() {
    const team = d.owner ? { status: "team" as const, owner: d.owner } : filters.status === "team" ? { status: "all" as const, owner: null } : {};
    const next: PlayerFilters = { ...filters, page: 1, q: d.q.trim().slice(0, 60), nfl: d.nfl || null, health: d.health, rookies: d.rookies, ...team };
    onClose();
    router.push(`${STATS_PATH}${filtersToQuery(next)}`, { scroll: false });
    settleResearchScroll();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Filters"
      subtitle="Research · Stats"
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={() => {
              setD({ q: "", nfl: "", owner: "", health: "all", rookies: false });
              setQKey((k) => k + 1);
            }}
          >
            Clear
          </Button>
          <Button type="submit" form={formId} className="flex-1">
            Show Players
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        className="space-y-4 pb-1"
      >
        <div>
          <span className="label">Name</span>
          <SearchField key={qKey} name="q" placeholder="Search players" defaultValue={d.q} onChange={(v) => set({ q: v })} />
        </div>
        <label className="block">
          <span className="label">NFL Team</span>
          <select value={d.nfl} onChange={(e) => set({ nfl: e.target.value })} className="input h-11 w-full py-1 pr-8 sm:h-10">
            <option value="">All NFL Teams</option>
            {nflTeams.map((t) => (
              <option key={t.abbr} value={t.abbr}>
                {t.abbr} · {t.name}
              </option>
            ))}
            <option value="FA">No NFL Team</option>
          </select>
        </label>
        {teams.length > 0 && (
          <label className="block">
            <span className="label">Fantasy Team</span>
            <select value={d.owner} onChange={(e) => set({ owner: e.target.value })} className="input h-11 w-full py-1 pr-8 sm:h-10">
              <option value="">Any Team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {teamLabel(t)} ({t.abbrev})
                </option>
              ))}
            </select>
          </label>
        )}
        <div>
          <span className="label">Health</span>
          <SegmentedControl
            full
            ariaLabel="Health"
            value={d.health}
            onChange={(v) => set({ health: v })}
            options={[
              { value: "all", label: "Any" },
              { value: "healthy", label: "Healthy" },
              { value: "injured", label: "Injured" },
            ]}
          />
        </div>
        <Toggle label="Rookies Only" checked={d.rookies} onChange={(v) => set({ rookies: v })} />
      </form>
    </Modal>
  );
}
