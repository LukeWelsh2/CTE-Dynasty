"use client";
// Transaction log filters (v4): the type as a scrolling chip row (one tap), then a second row with the "Filters" chip
// (team · season · week · player, in a bottom sheet), one removable chip per filter that is set, and the CSV export
// capsule. Every chip is a plain link (works without JS); the sheet is a GET form that drops empty / default values.
// URL contract (unchanged): type · team · season ("all" = every season) · week · q · page.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Download, Search, SlidersHorizontal, X } from "lucide-react";
import { Button, TeamName, buttonClass, chipClass } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { useTeamLabel } from "@/components/ui/manager-names";
import { ScrollRow } from "@/components/ui/scroll-row";
import { cn } from "@/lib/utils";

export interface TxFilterOptions {
  types: { value: string; label: string }[];
  /** value = the team id, label = the team name (shown as "Avery - Gridiron Gang": the option text and the chip) */
  teams: { value: string; label: string }[];
  seasons: { value: string; label: string }[];
  weeks: { value: string; label: string }[];
}

export interface TxFilterValues {
  type: string;
  team: string;
  season: string;
  week: string;
  q: string;
}

/** "/transactions?…" for these values with `patch` applied (page 1; the default season and "all" types drop out). */
export function txHref(values: TxFilterValues, patch: Partial<TxFilterValues>, defaultSeason?: string, base = "/transactions"): string {
  const v = { ...values, ...patch };
  const p = new URLSearchParams();
  if (v.type && v.type !== "all") p.set("type", v.type);
  if (v.team) p.set("team", v.team);
  if (v.season && v.season !== defaultSeason) p.set("season", v.season);
  if (v.week) p.set("week", v.week);
  if (v.q.trim()) p.set("q", v.q.trim());
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export function TxFilters({ options, values, defaultSeason, csvHref }: { options: TxFilterOptions; values: TxFilterValues; defaultSeason?: string; csvHref: string }) {
  const router = useRouter();
  const teamLabel = useTeamLabel();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(values);
  const seasonSet = !!values.season && values.season !== defaultSeason;
  const active = [values.team, values.week, values.q, seasonSet ? values.season : ""].filter(Boolean).length;
  const label = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? v;
  // a team option with a team id reads "Avery - Gridiron Gang" (the "All Teams" option has none)
  const teamText = (o: { value: string; label: string }) => (o.value ? teamLabel({ id: o.value, name: o.label }) : o.label);
  const set: { key: keyof TxFilterValues; text: string; node?: React.ReactNode }[] = [
    ...(values.team
      ? [{ key: "team" as const, text: teamText({ value: values.team, label: label(options.teams, values.team) }), node: <TeamName team={{ id: values.team, name: label(options.teams, values.team) }} /> }]
      : []),
    ...(seasonSet ? [{ key: "season" as const, text: label(options.seasons, values.season) }] : []),
    ...(values.week ? [{ key: "week" as const, text: label(options.weeks, values.week) }] : []),
    ...(values.q ? [{ key: "q" as const, text: `“${values.q}”` }] : []),
  ];
  const openSheet = () => {
    setDraft(values);
    setOpen(true);
  };
  const apply = () => {
    setOpen(false);
    router.push(txHref(draft, {}, defaultSeason));
  };
  const select = (name: "team" | "season" | "week", text: string, opts: { value: string; label: string }[], optText: (o: { value: string; label: string }) => string = (o) => o.label) => (
    <label className="block min-w-0">
      <span className="label">{text}</span>
      <select name={name} value={draft[name]} onChange={(e) => setDraft((d) => ({ ...d, [name]: e.target.value }))} className="input">
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {optText(o)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="space-y-2">
      <ScrollRow as="nav" className="-mx-4 scroll-px-4 gap-2 px-4 py-1.5" aria-label="Transaction type">
        {options.types.map((t) => {
          const on = t.value === values.type;
          return (
            <Link key={t.value} href={txHref(values, { type: t.value }, defaultSeason)} scroll={false} aria-current={on ? "true" : undefined} data-active={on || undefined} className={chipClass(on)}>
              {t.value === "all" ? "All" : t.label}
            </Link>
          );
        })}
      </ScrollRow>
      <div className="flex flex-wrap items-center gap-2 py-1">
        <button type="button" onClick={openSheet} aria-haspopup="dialog" className={chipClass(active > 0)}>
          <SlidersHorizontal size={15} aria-hidden />
          Filters{active ? ` · ${active}` : ""}
        </button>
        {set.map((f) => (
          <Link key={f.key} href={txHref(values, { [f.key]: f.key === "season" ? (defaultSeason ?? "") : "" }, defaultSeason)} scroll={false} className={cn(chipClass(false), "max-w-[60vw] sm:max-w-xs")} aria-label={`Remove filter ${f.text}`}>
            {f.node ?? <span className="truncate">{f.text}</span>}
            <X size={14} className="shrink-0 text-muted" aria-hidden />
          </Link>
        ))}
        <a href={csvHref} download className={buttonClass("secondary", "sm", "ml-auto")} aria-label="Export these transactions as a CSV file">
          <Download size={15} aria-hidden /> CSV
        </a>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        subtitle="Narrow the log by team, season, week or player."
        footer={
          <>
            <Button variant="secondary" size="lg" type="button" onClick={() => setDraft({ ...values, team: "", week: "", q: "", season: defaultSeason ?? "" })}>
              Clear
            </Button>
            <Button size="lg" type="submit" form="tx-filter-form">
              Show Results
            </Button>
          </>
        }
      >
        <form
          id="tx-filter-form"
          method="get"
          action="/transactions"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
          className="space-y-3"
        >
          {values.type !== "all" && <input type="hidden" name="type" value={values.type} />}
          {select("team", "Team", options.teams, teamText)}
          <div className="grid grid-cols-2 gap-3">
            {select("season", "Season", options.seasons)}
            {select("week", "Week", options.weeks)}
          </div>
          <label className="block min-w-0">
            <span className="label">Player</span>
            <span className="relative flex items-center">
              <Search size={15} className="pointer-events-none absolute left-3 text-muted" aria-hidden />
              <input
                type="search"
                name="q"
                value={draft.q}
                onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
                placeholder="Search players or notes"
                className="input min-w-0 flex-1 pl-9"
                aria-label="Search transactions by player"
              />
            </span>
          </label>
        </form>
      </Modal>
    </div>
  );
}
