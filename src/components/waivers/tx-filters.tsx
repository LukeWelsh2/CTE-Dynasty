"use client";
// Filters for a server-rendered list (Press Box): an optional one-tap chip row (the log's transaction types), then a
// row with the "Filters" chip (a bottom sheet of selects and an optional search), one removable chip per filter that
// is set, an optional "Clear Filters" link and an optional CSV capsule. Every chip is a plain link (works without JS);
// the sheet is a GET form that drops unfiltered values. FilterBar is shared: /transactions (TxFilters: type · team ·
// season · week · q, URL contract unchanged) and /trades/history (team · season · result · asset, I-087).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Download, Search, SlidersHorizontal, X } from "lucide-react";
import { Button, TeamName, buttonClass, chipClass } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { useTeamLabel } from "@/components/ui/manager-names";
import { ScrollRow } from "@/components/ui/scroll-row";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
}

/** One select in the sheet: its URL param, label and options. */
export interface FilterField {
  name: string;
  /** the sheet label, Title Case ("Team") */
  label: string;
  options: FilterOption[];
  /** the unfiltered value: dropped from the URL, and what a removable chip resets to */
  empty: string;
  /** option labels are team names: the options and the chip read "Avery - Gridiron Gang" */
  team?: boolean;
  /** two half-width selects in a row share it */
  half?: boolean;
}

export interface FilterBarProps {
  /** the page the filters apply to ("/transactions") */
  base: string;
  /** a one-tap chip row above the Filters row (the log's types); `label` names it for screen readers */
  chips?: { name: string; label: string; empty: string; options: FilterOption[] };
  fields: FilterField[];
  /** a free-text search in the sheet */
  search?: { name: string; label: string; placeholder: string; ariaLabel: string };
  values: Record<string, string>;
  /** the sheet's sub-line ("Narrow the log by team, season, week or player.") */
  hint: string;
  /** a "Clear Filters" link after the chips while any filter is set */
  clearHref?: string;
  csvHref?: string;
  /** the CSV capsule's accessible name */
  csvLabel?: string;
}

/** `base?…` for these values with `patch` applied: page 1, the params in `order`, unfiltered (empty) values dropped. */
export function filterHref(base: string, order: { name: string; empty: string }[], values: Record<string, string>, patch: Record<string, string> = {}): string {
  const v: Record<string, string> = { ...values, ...patch };
  const p = new URLSearchParams();
  for (const f of order) {
    const raw = (v[f.name] ?? "").trim();
    if (raw && raw !== f.empty) p.set(f.name, raw);
  }
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export function FilterBar({ base, chips, fields, search, values, hint, clearHref, csvHref, csvLabel }: FilterBarProps) {
  const router = useRouter();
  const teamLabel = useTeamLabel();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>(values);
  const order = [...(chips ? [{ name: chips.name, empty: chips.empty }] : []), ...fields.map((f) => ({ name: f.name, empty: f.empty })), ...(search ? [{ name: search.name, empty: "" }] : [])];
  const href = (patch: Record<string, string>, from: Record<string, string> = values) => filterHref(base, order, from, patch);
  const optionLabel = (f: FilterField, v: string) => f.options.find((o) => o.value === v)?.label ?? v;
  // a team option with a team id reads "Avery - Gridiron Gang" (the "All Teams" option has none)
  const optionText = (f: FilterField, o: FilterOption) => (f.team && o.value ? teamLabel({ id: o.value, name: o.label }) : o.label);
  // `name`: a team or a typed search term keeps its own letters on the chip (the name face, H8), not the caps voice
  const set: { key: string; text: string; reset: string; node?: React.ReactNode; name?: boolean }[] = [];
  for (const f of fields) {
    const v = values[f.name] ?? "";
    if (!v || v === f.empty) continue;
    const name = optionLabel(f, v);
    set.push(f.team ? { key: f.name, text: teamLabel({ id: v, name }), reset: f.empty, node: <TeamName team={{ id: v, name }} />, name: true } : { key: f.name, text: name, reset: f.empty });
  }
  const q = search ? (values[search.name] ?? "").trim() : "";
  if (search && q) set.push({ key: search.name, text: `“${q}”`, reset: "", name: true });

  const openSheet = () => {
    setDraft(values);
    setOpen(true);
  };
  const apply = () => {
    setOpen(false);
    router.push(href({}, draft));
  };
  const clearDraft = () => {
    const cleared: Record<string, string> = { ...values };
    for (const f of fields) cleared[f.name] = f.empty;
    if (search) cleared[search.name] = "";
    setDraft(cleared);
  };
  const select = (f: FilterField) => (
    <label key={f.name} className="block min-w-0">
      <span className="label">{f.label}</span>
      <select name={f.name} value={draft[f.name] ?? f.empty} onChange={(e) => setDraft((d) => ({ ...d, [f.name]: e.target.value }))} className="input">
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {optionText(f, o)}
          </option>
        ))}
      </select>
    </label>
  );
  // the sheet's rows: a full-width select, or two half-width ones side by side
  const rows: FilterField[][] = [];
  for (const f of fields) {
    const last = rows[rows.length - 1];
    if (f.half && last && last.length === 1 && last[0]!.half) last.push(f);
    else rows.push([f]);
  }
  const chipValue = chips ? (values[chips.name] ?? chips.empty) : "";

  return (
    <div className="space-y-2">
      {chips && (
        <ScrollRow as="nav" className="-mx-4 scroll-px-4 gap-2 px-4 py-1.5" aria-label={chips.label}>
          {chips.options.map((t) => {
            const on = t.value === chipValue;
            return (
              <Link key={t.value} href={href({ [chips.name]: t.value })} scroll={false} aria-current={on ? "true" : undefined} data-active={on || undefined} className={chipClass(on)}>
                {t.label}
              </Link>
            );
          })}
        </ScrollRow>
      )}
      <div className="flex flex-wrap items-center gap-2 py-1">
        <button type="button" onClick={openSheet} aria-haspopup="dialog" className={chipClass(set.length > 0)}>
          <SlidersHorizontal size={15} aria-hidden />
          Filters{set.length ? ` · ${set.length}` : ""}
        </button>
        {set.map((f) => (
          <Link key={f.key} href={href({ [f.key]: f.reset })} scroll={false} className={chipClass(false, "md", "max-w-[60vw] sm:max-w-xs", { name: f.name })} aria-label={`Remove filter ${f.text}`}>
            {f.node ?? <span className="truncate">{f.text}</span>}
            <X size={14} className="shrink-0 text-muted" aria-hidden />
          </Link>
        ))}
        {clearHref && set.length > 1 && (
          <Link href={clearHref} scroll={false} className="-my-1 inline-flex min-h-9 items-center px-1 text-callout font-semibold text-accent hover:underline">
            Clear Filters
          </Link>
        )}
        {csvHref && (
          <a href={csvHref} download className={buttonClass("secondary", "sm", "ml-auto")} aria-label={csvLabel ?? "Export as a CSV file"}>
            <Download size={15} aria-hidden /> CSV
          </a>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        subtitle={hint}
        footer={
          <>
            <Button variant="secondary" size="lg" type="button" onClick={clearDraft}>
              Clear
            </Button>
            <Button size="lg" type="submit" form={formId}>
              Show Results
            </Button>
          </>
        }
      >
        <form
          id={formId}
          method="get"
          action={base}
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
          className="space-y-3"
        >
          {chips && chipValue !== chips.empty && <input type="hidden" name={chips.name} value={chipValue} />}
          {rows.map((r) =>
            r.length === 2 ? (
              <div key={r[0]!.name} className="grid grid-cols-2 gap-3">
                {r.map(select)}
              </div>
            ) : (
              select(r[0]!)
            ),
          )}
          {search && (
            <label className="block min-w-0">
              <span className="label">{search.label}</span>
              <span className="relative flex items-center">
                <Search size={15} className="pointer-events-none absolute left-3 text-muted" aria-hidden />
                <input
                  type="search"
                  name={search.name}
                  value={draft[search.name] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [search.name]: e.target.value }))}
                  placeholder={search.placeholder}
                  className="input min-w-0 flex-1 pl-9"
                  aria-label={search.ariaLabel}
                />
              </span>
            </label>
          )}
        </form>
      </Modal>
    </div>
  );
}

// ───────── The Transaction Log's filters (/transactions) ─────────

export interface TxFilterOptions {
  types: FilterOption[];
  /** value = the team id, label = the team name (shown as "Avery - Gridiron Gang": the option text and the chip) */
  teams: FilterOption[];
  seasons: FilterOption[];
  weeks: FilterOption[];
}

export interface TxFilterValues {
  type: string;
  team: string;
  season: string;
  week: string;
  q: string;
}

const txOrder = (defaultSeason?: string) => [
  { name: "type", empty: "all" },
  { name: "team", empty: "" },
  { name: "season", empty: defaultSeason ?? "" },
  { name: "week", empty: "" },
  { name: "q", empty: "" },
];

/** "/transactions?…" for these values with `patch` applied (page 1; the default season and "all" types drop out). */
export function txHref(values: TxFilterValues, patch: Partial<TxFilterValues>, defaultSeason?: string, base = "/transactions"): string {
  return filterHref(base, txOrder(defaultSeason), { ...values }, { ...patch } as Record<string, string>);
}

/** The log's filters: the type chips, then Filters (team · season · week · player), the set chips and the CSV capsule. */
export function TxFilters({ options, values, defaultSeason, csvHref }: { options: TxFilterOptions; values: TxFilterValues; defaultSeason?: string; csvHref: string }) {
  return (
    <FilterBar
      base="/transactions"
      chips={{ name: "type", label: "Transaction type", empty: "all", options: options.types.map((t) => ({ value: t.value, label: t.value === "all" ? "All" : t.label })) }}
      fields={[
        { name: "team", label: "Team", options: options.teams, empty: "", team: true },
        { name: "season", label: "Season", options: options.seasons, empty: defaultSeason ?? "", half: true },
        { name: "week", label: "Week", options: options.weeks, empty: "", half: true },
      ]}
      search={{ name: "q", label: "Player", placeholder: "Search players or notes", ariaLabel: "Search transactions by player" }}
      values={{ ...values }}
      hint="Narrow the log by team, season, week or player."
      csvHref={csvHref}
      csvLabel="Export these transactions as a CSV file"
    />
  );
}
