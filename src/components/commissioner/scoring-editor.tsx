"use client";
// Scoring rules editor: presets, every stat in the catalog with position overrides, milestone and long-TD
// bonuses, FG distance tiers, missed FG exact-distance ranges, yards that count from zero, DST points/yards allowed
// tiers, preview impact, save (+ optional re-score).
// Phones: the per-stat table becomes a list with a column switcher (Base / QB / RB …: which value the boxes edit);
// md+ keeps the full grid. Each section is a ruled bar (its count or state as the bar's value, its explanation and
// the stat codes in the ⓘ), the content flat below; one stacked label-over-control grammar; saving goes through the
// review sheet.
import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, BarChart3, ChevronDown, Loader2, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, Badge, BarTotal, buttonClass, chipClass, Note, Panel, StatGrid } from "@/components/ui/core";
import { SegmentedControl, ShowMore, Toggle } from "@/components/ui/client";
import { DEFAULT_SETTINGS, type BonusRule, type DistanceRule, type LeagueSettings } from "@/lib/settings/schema";
import { STAT_CATALOG, STAT_GROUPS, type StatGroup } from "@/lib/settings/stat-catalog";
import { COMBO_STATS, detectPreset, MISSED_FG_MAX_YARDS, parseScoring, scoringIssues } from "@/lib/commissioner/settings-validate";
import { applyScoringPreset, describeChange, groupChanges, settingsChanges, uniqueId } from "@/lib/commissioner/settings-logic";
import { previewScoringImpact, saveScoringSettings } from "@/lib/commissioner/settings-actions";
import type { ScoringPreview } from "@/lib/commissioner/scoring-preview";
import { addBtnClass, Chips, NumberInput } from "./fields";
import { VoteFields, voteReady, type VoteValue } from "./vote-fields";
import { SaveChangesBar } from "./save-changes";

type Scoring = LeagueSettings["scoring"];

const GROUP_POSITIONS: Record<StatGroup, string[]> = {
  Passing: ["QB", "RB", "WR", "TE"],
  Rushing: ["QB", "RB", "WR", "TE"],
  Receiving: ["RB", "WR", "TE"],
  "Misc Offense": ["QB", "RB", "WR", "TE"],
  Kicking: ["K"],
  "Team Defense": ["DEF"],
  "Special Teams": ["RB", "WR", "TE", "DEF"],
  IDP: ["DL", "LB", "DB"],
};
const TIER_KEYS = new Set(["pts_allow", "yds_allow"]);
const ALL_POS = ["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB"];
const posLabel = (p: string) => (p === "DEF" ? "DST" : p);
/** The yards that count from zero with the "Negative yards count as 0" switch (CBS "0+ PaYds / RuYds / ReYds") */
const YARD_KEYS = ["pass_yd", "rush_yd", "rec_yd"];
const statName = (k: string) => STAT_CATALOG.find((s) => s.key === k)?.label ?? COMBO_STATS.find((c) => c.key === k)?.label ?? k;
/** Per-stat missed-FG buckets → the exact-distance ranges that score the same (a miss also scores the flat fgmiss) */
const MISS_BUCKETS: [number, number, string][] = [
  [0, 19, "fgmiss_0_19"],
  [20, 29, "fgmiss_20_29"],
  [30, 39, "fgmiss_30_39"],
  [40, 49, "fgmiss_40_49"],
  [50, MISSED_FG_MAX_YARDS, "fgmiss_50p"],
];
// 36px on phones, 28px from sm
const iconBtn = "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel text-muted ring-1 ring-inset ring-line transition-colors hover:bg-sunken hover:text-loss sm:h-7 sm:w-7";
const presetName = (p: string) => (p === "HALF_PPR" ? "Half PPR" : p === "PPR" ? "PPR" : p === "CUSTOM" ? "Custom" : "Standard");

/** A scoring section: a ruled bar (its value at the right, its explanation in the ⓘ), the content flat below. */
function Section({ title, info, children, value, id }: { title: string; info?: React.ReactNode; children: React.ReactNode; value?: React.ReactNode; id?: string }) {
  return (
    <Panel variant="bar" id={id} title={title} info={info ? typeof info === "string" ? <p>{info}</p> : info : undefined} actions={value} className="scroll-mt-4">
      <div className="pt-3">{children}</div>
    </Panel>
  );
}

/** One setting: its label (+ a grey sub-line) above the control, left aligned (the settings pages' one grammar). */
function Item({ label, sub, children, className }: { label: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1.5">
        <span className="block text-callout font-semibold text-ink">{label}</span>
        {sub && <span className="block text-footnote text-muted">{sub}</span>}
      </div>
      {children}
    </div>
  );
}

/** Range rows (DST points / yards allowed): "0–6 · up to [6] · [10] pts · ×" — fits a 360px phone. */
function TierEditor({
  tiers,
  onChange,
  unit,
  disabled,
}: {
  tiers: { max: number; points: number }[];
  onChange: (t: { max: number; points: number }[]) => void;
  unit: string;
  disabled?: boolean;
}) {
  const sorted = tiers.map((t, i) => ({ ...t, i })).sort((a, b) => a.max - b.max);
  return (
    <div className="space-y-2">
      <div className="eyebrow grid grid-cols-[4.25rem_minmax(0,1fr)_minmax(0,1fr)_2.25rem] gap-2 sm:grid-cols-[5rem_8rem_7rem_1.75rem]" aria-hidden>
        <span>Range</span>
        <span>Up To</span>
        <span>Points</span>
        <span />
      </div>
      <ul className="space-y-1.5">
        {sorted.map((t, idx) => {
          const lo = idx === 0 ? 0 : sorted[idx - 1].max + 1;
          return (
            <li key={t.i} className="grid grid-cols-[4.25rem_minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-2 sm:grid-cols-[5rem_8rem_7rem_1.75rem]">
              <span className="numeral truncate text-footnote text-muted">{idx === sorted.length - 1 && t.max >= 999 ? `${lo}+` : `${lo}–${t.max}`}</span>
              <NumberInput ariaLabel={`${unit} up to`} value={t.max} min={0} max={99999} int disabled={disabled} onChange={(n) => onChange(tiers.map((x, j) => (j === t.i ? { ...x, max: n } : x)))} />
              <NumberInput ariaLabel={`${unit} tier points`} value={t.points} min={-100} max={100} step={0.5} disabled={disabled} onChange={(n) => onChange(tiers.map((x, j) => (j === t.i ? { ...x, points: n } : x)))} />
              {!disabled ? (
                <button type="button" className={iconBtn} onClick={() => onChange(tiers.filter((_, j) => j !== t.i))} aria-label="Remove tier">
                  <X size={13} />
                </button>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
      {!disabled && tiers.length < 20 && (
        <button type="button" className={addBtnClass} onClick={() => onChange([...tiers, { max: (sorted[sorted.length - 1]?.max ?? 0) + 7, points: 0 }])}>
          <Plus size={13} /> Add Tier
        </button>
      )}
    </div>
  );
}

/** Distance rows (made / missed field goals): "From · To · Points · ×" — fits a 360px phone. */
function DistanceEditor({
  rows,
  onChange,
  what,
  maxYards,
  nextPoints,
  disabled,
}: {
  rows: DistanceRule[];
  onChange: (r: DistanceRule[]) => void;
  /** aria label prefix ("Field goal", "Missed field goal") */
  what: string;
  maxYards: number;
  /** points of a newly added range, from the longest range so far */
  nextPoints: (last: DistanceRule | undefined) => number;
  disabled?: boolean;
}) {
  const edit = (i: number, patch: Partial<DistanceRule>) => onChange(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  // the range reaching furthest; when it already ends at the limit, Add Range splits it so no two rows overlap
  const lastIdx = rows.reduce((best, r, i) => (best < 0 || r.max > rows[best]!.max ? i : best), -1);
  const last = lastIdx >= 0 ? rows[lastIdx] : undefined;
  const atLimit = !!last && last.max >= maxYards;
  const canAdd = rows.length < 12 && (!last || !atLimit || last.max > last.min);
  const add = () => {
    if (last && atLimit) {
      const cut = Math.min(last.min + 9, last.max - 1);
      onChange([...rows.map((x, j) => (j === lastIdx ? { ...x, max: cut } : x)), { min: cut + 1, max: last.max, points: nextPoints(last) }]);
      return;
    }
    const min = (last?.max ?? -1) + 1;
    onChange([...rows, { min, max: Math.min(maxYards, min + 9), points: nextPoints(last) }]);
  };
  return (
    <div className="space-y-2">
      <div className="eyebrow grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem] gap-2 sm:grid-cols-[6rem_6rem_7rem_1.75rem]" aria-hidden>
        <span>From</span>
        <span>To</span>
        <span>Points</span>
        <span />
      </div>
      <ul className="space-y-1.5">
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-2 sm:grid-cols-[6rem_6rem_7rem_1.75rem]">
            <NumberInput ariaLabel={`${what} from yards`} value={r.min} min={0} max={maxYards} int disabled={disabled} onChange={(n) => edit(i, { min: n })} />
            <NumberInput ariaLabel={`${what} to yards`} value={r.max} min={0} max={maxYards} int disabled={disabled} onChange={(n) => edit(i, { max: n })} />
            <NumberInput ariaLabel={`${what} points`} value={r.points} min={-100} max={100} step={0.5} disabled={disabled} onChange={(n) => edit(i, { points: n })} />
            {!disabled ? (
              <button type="button" className={iconBtn} onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove ${what} range`}>
                <X size={13} />
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
      {!disabled && canAdd && (
        <button type="button" className={addBtnClass} onClick={add}>
          <Plus size={13} /> Add Range
        </button>
      )}
    </div>
  );
}

export function ScoringEditor({
  initial,
  idpEnabled,
  version,
  notifyDefault,
  locked,
  requiresVote,
  voters,
  voteThreshold,
  canEdit,
  week,
}: {
  initial: Scoring;
  idpEnabled: boolean;
  version: number;
  notifyDefault: boolean;
  locked: boolean;
  requiresVote: boolean;
  /** managers eligible to vote on in-season rule changes */
  voters: number;
  voteThreshold: number;
  canEdit: boolean;
  week: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState<Scoring>(initial);
  const [group, setGroup] = useState<StatGroup>("Passing");
  // phones: which column the per-stat boxes edit (the base value or one position's override)
  const [col, setCol] = useState<string>("base");
  const [applyMode, setApplyMode] = useState<"CURRENT_AND_FUTURE" | "WHOLE_SEASON">("CURRENT_AND_FUTURE");
  const [note, setNote] = useState("");
  const [vote, setVote] = useState<VoteValue>({ yes: 0, no: 0 });
  const [notifyManagers, setNotify] = useState(notifyDefault);
  const [preview, setPreview] = useState<ScoringPreview | null>(null);
  const [previewing, startPreview] = useTransition();
  const [saving, startSave] = useTransition();
  const [newOverride, setNewOverride] = useState({ pos: "TE", stat: "rec", value: 1.5 });
  // phones: Basics folds to one line until opened, so Points per Stat (the page's main job) starts on the first screen
  // (FF-19); from md its fields always show
  const [basicsOpen, setBasicsOpen] = useState(false);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  // the last exact-distance missed FG ranges, so switching the table off and on again brings them back
  const [missMemo, setMissMemo] = useState<DistanceRule[]>(initial.missedFieldGoalsByDistance ?? []);
  const editable = canEdit && !locked;

  const groups = STAT_GROUPS.filter((g) => g !== "IDP" || idpEnabled);
  const positions = ALL_POS.filter((p) => idpEnabled || !["DL", "LB", "DB"].includes(p));

  const set = (patch: Partial<Scoring>) =>
    setValue((cur) => {
      const next = { ...cur, ...patch };
      if (patch.rules) next.preset = detectPreset(next.rules, DEFAULT_SETTINGS.scoring.rules);
      return next;
    });

  const setRule = (key: string, n: number) => set({ rules: { ...value.rules, [key]: n } });
  const setOverride = (pos: string, key: string, n: number | null) => {
    const po = { ...value.positionOverrides };
    const m = { ...(po[pos] ?? {}) };
    if (n === null || Number.isNaN(n)) delete m[key];
    else m[key] = n;
    if (Object.keys(m).length) po[pos] = m;
    else delete po[pos];
    set({ positionOverrides: po });
  };

  const { errors, warnings } = useMemo(() => {
    const parsed = parseScoring(value);
    if (!parsed.ok) return { errors: parsed.issues.map((i) => i.message), warnings: [] as string[] };
    const r = scoringIssues(parsed.data);
    return { errors: r.errors.map((e) => e.message), warnings: r.warnings };
  }, [value]);
  // compare canonical forms (empty bonus positions, overrides equal to the base value) so no-op edits don't count
  const changeList = useMemo(() => {
    const a = parseScoring(initial);
    const b = parseScoring(value);
    const before = a.ok ? a.data : initial;
    const after = b.ok ? b.data : value;
    const raw = settingsChanges({ scoring: before }, { scoring: after });
    return groupChanges(raw, { scoring: before } as unknown as LeagueSettings, { scoring: after } as unknown as LeagueSettings).map((c) => describeChange(c));
  }, [initial, value]);
  const changes = useMemo(() => {
    const a = parseScoring(initial);
    const b = parseScoring(value);
    return settingsChanges(a.ok ? a.data : initial, b.ok ? b.data : value).length;
  }, [initial, value]);
  const dirty = changes > 0;

  useEffect(() => {
    setPreview(null);
  }, [value]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const runPreview = () =>
    startPreview(async () => {
      const r = await previewScoringImpact({ scoring: value });
      if (!r.ok) toast.error(r.error);
      else {
        setPreview(r.data ?? null);
        setTimeout(() => document.getElementById("preview")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      }
    });

  const save = () => {
    if (errors.length) return toast.error(errors[0]);
    if (requiresVote && !voteReady(vote, voters, voteThreshold)) return toast.error(`In-season scoring changes need a league vote: at least ${voteThreshold}% of managers must vote yes.`);
    if (applyMode === "WHOLE_SEASON" && !window.confirm("Re-score every completed week with the new rules? Final scores, results and standings can change.")) return;
    startSave(async () => {
      const r = await saveScoringSettings({ scoring: value, applyMode, note: note.trim() || undefined, vote: requiresVote ? vote : undefined, notifyManagers, expectedVersion: version });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Scoring saved");
      setNote("");
      router.refresh();
    });
  };

  const stats = STAT_CATALOG.filter((s) => s.group === group);
  const groupPositions = GROUP_POSITIONS[group].filter((p) => positions.includes(p));
  const nonZero = (g: StatGroup) => STAT_CATALOG.filter((s) => s.group === g && !TIER_KEYS.has(s.key) && (value.rules[s.key] ?? 0) !== 0).length;
  // the stats that score anything (the old "Stats scored" figure, now the Points per Stat bar's value)
  const scoredCount = Object.values(value.rules).filter((v) => v !== 0).length;
  const overrideList = Object.entries(value.positionOverrides).flatMap(([pos, m]) => Object.entries(m).map(([k, v]) => ({ pos, k, v })));
  const bonusStatOptions = [...COMBO_STATS.map((c) => ({ value: c.key, label: `${c.label} (combined)` })), ...STAT_CATALOG.filter((s) => !TIER_KEYS.has(s.key)).map((s) => ({ value: s.key, label: `${s.group}: ${s.label}` }))];

  const setBonus = (i: number, patch: Partial<BonusRule>) => set({ bonuses: value.bonuses.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const longTd = (yards: 40 | 50) => value.longTdBonuses.find((l) => l.minYards === yards);
  const setLongTd = (yards: 40 | 50, pts: number | null) => {
    const rest = value.longTdBonuses.filter((l) => l.minYards !== yards);
    set({ longTdBonuses: pts === null ? rest : [...rest, { minYards: yards, points: pts }].sort((a, b) => a.minYards - b.minYards) });
  };

  // count from zero: the switch covers passing / rushing / receiving yards; any other listed stat shows as a chip
  const fromZero = value.countFromZero ?? [];
  const yardsFromZero = YARD_KEYS.every((k) => fromZero.includes(k));
  const fromZeroOthers = yardsFromZero ? fromZero.filter((k) => !YARD_KEYS.includes(k)) : fromZero;
  const setYardsFromZero = (on: boolean) =>
    set({ countFromZero: on ? [...fromZero, ...YARD_KEYS.filter((k) => !fromZero.includes(k))] : fromZero.filter((k) => !YARD_KEYS.includes(k)) });
  // missed field goals by exact distance: on = at least one range; switching on starts from the last ranges, else
  // from the per-stat bucket values (fgmiss + fgmiss_<range>), so scoring doesn't change until a range is edited
  const missRows = value.missedFieldGoalsByDistance ?? [];
  const setMissByDistance = (on: boolean) => {
    if (!on) {
      setMissMemo(missRows);
      return set({ missedFieldGoalsByDistance: [] });
    }
    const fromBuckets = MISS_BUCKETS.map(([min, max, k]) => ({ min, max, points: Math.round(((value.rules.fgmiss ?? 0) + (value.rules[k] ?? 0)) * 100) / 100 }));
    set({ missedFieldGoalsByDistance: missMemo.length ? missMemo : fromBuckets });
  };

  // phones: the column switcher (Base + this group's positions); a stale choice falls back to Base
  const phoneCol = col === "base" || groupPositions.includes(col) ? col : "base";

  return (
    <div className="space-y-8 pb-4">
      {(locked || requiresVote || !canEdit) && (
        <Alert tone={locked || !canEdit ? "error" : "warn"} icon>
          {!canEdit
            ? "Co-commissioners can view but not change scoring."
            : locked
              ? "Scoring is locked during the season (Settings › Commissioner › Setting Locks)."
              : `In-season scoring changes need a league vote: record it when you save (${voteThreshold}% of ${voters} managers must vote yes).`}
        </Alert>
      )}

      <Section title="Basics" value={<BarTotal label="Preset" value={presetName(value.preset)} />} info="Start from a preset, then fine-tune any value below. Applying a preset resets every per-stat value; bonuses, tiers and position overrides are kept.">
        <button
          type="button"
          onClick={() => setBasicsOpen(true)}
          aria-expanded={false}
          aria-controls="scoring-basics"
          className={cn("flex min-h-12 w-full items-center gap-3 border-b border-line text-left md:hidden", basicsOpen && "hidden")}
        >
          <span className="min-w-0 flex-1 text-callout text-muted">
            {value.decimals} decimal{value.decimals === 1 ? "" : "s"} · {value.negativePointsFloor === null ? "no floor" : `floor ${value.negativePointsFloor}`} ·{" "}
            {value.fieldGoalYardBonusMax == null ? "no field goal bonus cap" : `field goal bonus cap ${value.fieldGoalYardBonusMax}`}
          </span>
          <span className="shrink-0 text-callout font-semibold text-accent">{editable ? "Edit" : "Show"}</span>
          <ChevronDown size={14} aria-hidden className="shrink-0 text-accent" />
        </button>
        <div id="scoring-basics" className={cn("space-y-5", !basicsOpen && "max-md:hidden")}>
          <Item label="Preset">
            <div className="flex flex-wrap items-center gap-2">
              {(["PPR", "HALF_PPR", "STANDARD"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={!editable}
                  aria-pressed={value.preset === p}
                  onClick={() => window.confirm(`Reset every per-stat value to the ${p === "HALF_PPR" ? "Half PPR" : p} preset? Bonuses, tiers and position overrides are kept.`) && setValue(applyScoringPreset(value, p))}
                  className={chipClass(value.preset === p, "md", "disabled:opacity-dim")}
                >
                  {p === "HALF_PPR" ? "Half PPR" : p === "PPR" ? "PPR" : "Standard"}
                </button>
              ))}
              {value.preset === "CUSTOM" && (
                <Badge variant="status" tone="accent">
                  Custom
                </Badge>
              )}
            </div>
          </Item>
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <Item label="Decimal places">
              <NumberInput ariaLabel="Decimal places" value={value.decimals} min={0} max={3} int disabled={!editable} className="w-[10rem] max-w-full" onChange={(n) => set({ decimals: n })} />
            </Item>
            <Item label="Round player totals">
              <span className={cn("flex min-h-11 items-center", !editable && "pointer-events-none opacity-dim")}>
                <Toggle checked={value.roundToDecimals} onChange={(v) => set({ roundToDecimals: v })} label={<span className="sr-only">Round player totals to {value.decimals} decimals</span>} />
              </span>
            </Item>
            <Item label="Field goal yardage bonus cap" sub="Most a made field goal earns from “FG Yards Past 30” (e.g. 2 = +2 at 50+ yards)">
              <div className="w-[10rem] max-w-full space-y-1">
                <NumberInput ariaLabel="Field goal yardage bonus cap" value={value.fieldGoalYardBonusMax ?? null} min={0} max={50} step={0.5} disabled={!editable || value.fieldGoalYardBonusMax == null} className="w-full" onChange={(n) => set({ fieldGoalYardBonusMax: n })} />
                <label className="flex min-h-11 items-center gap-2 text-footnote text-muted">
                  <input type="checkbox" className="h-4 w-4 accent-accent" checked={value.fieldGoalYardBonusMax == null} disabled={!editable} onChange={(e) => set({ fieldGoalYardBonusMax: e.target.checked ? null : 2 })} />
                  No cap
                </label>
              </div>
            </Item>
            <Item label="Negative points floor">
              <div className="w-[10rem] max-w-full space-y-1">
                <NumberInput ariaLabel="Negative points floor" value={value.negativePointsFloor} min={-100} max={0} step={0.5} disabled={!editable || value.negativePointsFloor === null} className="w-full" onChange={(n) => set({ negativePointsFloor: n })} />
                <label className="flex min-h-11 items-center gap-2 text-footnote text-muted">
                  <input type="checkbox" className="h-4 w-4 accent-accent" checked={value.negativePointsFloor === null} disabled={!editable} onChange={(e) => set({ negativePointsFloor: e.target.checked ? null : 0 })} />
                  No floor
                </label>
              </div>
            </Item>
            <Item label="Negative yards count as 0" sub="Passing, rushing or receiving yards below 0 in a game score 0">
              <span className={cn("flex min-h-11 items-center", !editable && "pointer-events-none opacity-dim")}>
                <Toggle checked={yardsFromZero} onChange={setYardsFromZero} label={<span className="sr-only">Negative passing, rushing and receiving yards count as 0</span>} />
              </span>
            </Item>
            {fromZeroOthers.length > 0 && (
              <div className="sm:col-span-2">
                <div className="mb-1.5 text-callout font-semibold text-ink">{yardsFromZero ? "Also counted from 0" : "Counted from 0"}</div>
                <div className="flex flex-wrap gap-2">
                  {fromZeroOthers.map((k) => (
                    <span key={k} className="chip chip-sm max-w-full py-1">
                      <span className="min-w-0 truncate">{statName(k)}</span>
                      {editable && (
                        <button
                          type="button"
                          className="-my-1 -mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-loss"
                          onClick={() => set({ countFromZero: fromZero.filter((x) => x !== k) })}
                          aria-label={`Stop counting ${statName(k)} from 0`}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section
        title="Points per Stat"
        id="stats"
        value={<BarTotal label="Scored" value={scoredCount} />}
        info={
          <>
            <p>
              Base points for every stat. A position column overrides the base for that position only (blank = use the base). Decimals and negatives are allowed. On a phone, pick the
              column to edit with the Base / position switch.
            </p>
            <p className="font-semibold">{group} stat codes (as in league files)</p>
            <ul className="space-y-0.5">
              {stats.map((s) => (
                <li key={s.key}>
                  {s.label}: <span className="font-mono">{s.key}</span>
                </li>
              ))}
            </ul>
          </>
        }
      >
        <div className="scroll-thin -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:px-0" role="group" aria-label="Stat group">
          {groups.map((g) => (
            <button key={g} type="button" onClick={() => setGroup(g)} className={chipClass(g === group, "sm")} aria-pressed={g === group}>
              {g}
              <span className={cn("t-figure inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-count", g === group ? "bg-white/20 text-white" : "bg-track text-muted")}>{nonZero(g)}</span>
            </button>
          ))}
        </div>
        {group === "Kicking" && (
          <p className="mb-2 text-footnote text-muted">
            {value.useFieldGoalDistance ? "Field goals are scored by distance (table below); the flat “Field Goals Made” value only applies without a distance." : "Distance scoring is off: every made field goal earns the flat “Field Goals Made” value plus any distance-bucket values."}
            {missRows.length > 0 && " Misses with an exact distance use the Missed Field Goals table below; the “FG Missed” values only apply without one."}
          </p>
        )}
        {group === "Team Defense" && <p className="mb-2 text-footnote text-muted">Points and yards allowed are scored with the tier tables below.</p>}

        {/* phones: one value column at a time */}
        <div className="md:hidden">
          {groupPositions.length > 0 && (
            <SegmentedControl
              ariaLabel="Column to edit"
              full
              className="mb-2"
              value={phoneCol}
              onChange={setCol}
              options={[{ value: "base", label: "Base" }, ...groupPositions.map((p) => ({ value: p, label: posLabel(p), title: `${posLabel(p)} override` }))]}
            />
          )}
          <ul className="divide-y divide-line border-y border-line">
            {stats.map((s) => {
              const isTier = TIER_KEYS.has(s.key);
              const base = value.rules[s.key] ?? 0;
              const ov = phoneCol === "base" ? undefined : value.positionOverrides[phoneCol]?.[s.key];
              const overrides = groupPositions.filter((p) => value.positionOverrides[p]?.[s.key] !== undefined);
              return (
                <li key={s.key} className="flex min-h-14 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-headline leading-5 text-ink">{s.label}</span>
                    {(phoneCol !== "base" || overrides.length > 0) && (
                      <span className="block truncate text-footnote leading-4 text-muted">{phoneCol === "base" ? `${overrides.map(posLabel).join(", ")} override` : `Base ${base}`}</span>
                    )}
                  </span>
                  {isTier ? (
                    <a href="#def-tiers" className="link shrink-0 text-footnote font-medium">
                      Tiers ↓
                    </a>
                  ) : phoneCol === "base" ? (
                    <NumberInput ariaLabel={`${s.label} points`} value={base} min={-100} max={100} step={0.01} disabled={!editable} className="w-28 shrink-0" onChange={(n) => setRule(s.key, n)} />
                  ) : (
                    <NumberInput
                      ariaLabel={`${posLabel(phoneCol)} ${s.label} override`}
                      value={ov ?? null}
                      min={-100}
                      max={100}
                      step={0.01}
                      placeholder={String(base)}
                      disabled={!editable}
                      className={cn("w-28 shrink-0", ov !== undefined && "ring-2 ring-inset ring-accent")}
                      onChange={(n) => setOverride(phoneCol, s.key, Number.isNaN(n) ? null : n)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {/* md+: the whole grid */}
        <div className="hidden overflow-x-auto md:block">
          <table className="tbl tbl-compact min-w-[560px]">
            <thead>
              <tr>
                <th className="tbl-sticky">Stat</th>
                <th className="w-28">Base</th>
                {groupPositions.map((p) => (
                  <th key={p} className="w-24">
                    {posLabel(p)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => {
                const isTier = TIER_KEYS.has(s.key);
                return (
                  <tr key={s.key}>
                    <td className="tbl-sticky">
                      <div className="text-footnote font-semibold text-ink">{s.label}</div>
                    </td>
                    {isTier ? (
                      <td colSpan={1 + groupPositions.length} className="text-footnote text-muted">
                        <a href="#def-tiers" className="link">
                          Scored by tiers ↓
                        </a>
                      </td>
                    ) : (
                      <>
                        <td>
                          <NumberInput ariaLabel={`${s.label} points`} value={value.rules[s.key] ?? 0} min={-100} max={100} step={0.01} disabled={!editable} onChange={(n) => setRule(s.key, n)} />
                        </td>
                        {groupPositions.map((p) => {
                          const ov = value.positionOverrides[p]?.[s.key];
                          return (
                            <td key={p}>
                              <NumberInput
                                ariaLabel={`${posLabel(p)} ${s.label} override`}
                                value={ov ?? null}
                                min={-100}
                                max={100}
                                step={0.01}
                                placeholder={String(value.rules[s.key] ?? 0)}
                                disabled={!editable}
                                className={cn(ov !== undefined && "ring-2 ring-inset ring-accent")}
                                onChange={(n) => setOverride(p, s.key, Number.isNaN(n) ? null : n)}
                              />
                            </td>
                          );
                        })}
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Position Overrides"
        value={<BarTotal label="Overrides" value={overrideList.length} />}
        info="Every position-specific value in one place (TE premium, 6-point QB touchdowns, RB carry points…)."
      >
        {overrideList.length ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {overrideList.map((o) => (
              <span key={`${o.pos}-${o.k}`} className="chip chip-sm max-w-full py-1">
                <span className="min-w-0 truncate">
                  <b>{posLabel(o.pos)}</b> {STAT_CATALOG.find((s) => s.key === o.k)?.label ?? o.k}: <span className="numeral">{o.v}</span> <span className="numeral text-muted">(base {value.rules[o.k] ?? 0})</span>
                </span>
                {editable && (
                  <button
                    type="button"
                    className="-my-1 -mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-loss"
                    onClick={() => setOverride(o.pos, o.k, null)}
                    aria-label={`Remove ${posLabel(o.pos)} ${STAT_CATALOG.find((s) => s.key === o.k)?.label ?? o.k} override`}
                  >
                    <X size={13} />
                  </button>
                )}
              </span>
            ))}
          </div>
        ) : (
          <p className="mb-3 text-callout text-muted">None: every position scores the base values.</p>
        )}
        {editable && (
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:flex sm:flex-wrap sm:items-end">
            <label className="block">
              <span className="label">Position</span>
              <select className="input py-1.5" value={newOverride.pos} onChange={(e) => setNewOverride((o) => ({ ...o, pos: e.target.value }))}>
                {positions.map((p) => (
                  <option key={p} value={p}>
                    {posLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0 sm:w-64">
              <span className="label">Stat</span>
              <select className="input py-1.5" value={newOverride.stat} onChange={(e) => setNewOverride((o) => ({ ...o, stat: e.target.value, value: value.rules[e.target.value] ?? 0 }))}>
                {STAT_CATALOG.filter((s) => !TIER_KEYS.has(s.key)).map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.group}: {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Points</span>
              <NumberInput ariaLabel="Override points" value={newOverride.value} min={-100} max={100} step={0.01} className="sm:w-28" onChange={(n) => setNewOverride((o) => ({ ...o, value: n }))} />
            </label>
            <button type="button" className={buttonClass("secondary", "md", "self-end")} disabled={Number.isNaN(newOverride.value)} onClick={() => setOverride(newOverride.pos, newOverride.stat, newOverride.value)}>
              <Plus size={14} /> Add Override
            </button>
          </div>
        )}
      </Section>

      <Section
        title="Milestone Bonuses"
        value={<BarTotal label="Bonuses" value={value.bonuses.length} />}
        info="One-time (or repeating) bonuses for reaching a stat threshold in a game. Combined stats like rushing + receiving yards are supported. With no positions selected a bonus applies to every position. Tap a bonus to edit it."
      >
        {value.bonuses.length ? (
          <div className="space-y-2">
            {value.bonuses.map((b, i) => (
              // one summary row per bonus; tap to edit it (a new bonus opens straight away)
              <details key={b.id} className="group rounded-tile bg-sunken" open={b.id === justAdded || undefined}>
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-headline leading-5 text-ink">{b.label || "Untitled bonus"}</span>
                    {/* the rule; a bonus for every position (the default) says nothing more */}
                    <span className="block truncate text-footnote text-muted">
                      {bonusStatOptions.find((o) => o.value === b.stat)?.label.replace(/^[^:]+: /, "") ?? b.stat} ≥ {b.threshold}
                      {b.repeatEvery ? ` · every ${b.repeatEvery}` : ""}
                      {b.positions?.length ? ` · ${b.positions.map(posLabel).join(", ")}` : ""}
                    </span>
                  </span>
                  <span className="numeral shrink-0 text-headline text-ink">
                    {b.points > 0 ? "+" : ""}
                    {b.points}
                  </span>
                  <ChevronDown size={16} className="shrink-0 text-faint transition-transform group-open:rotate-180" aria-hidden />
                </summary>
              <div className="grid grid-cols-3 gap-2 border-t border-line p-2.5 sm:grid-cols-[1.2fr_1.4fr_6.5rem_6rem_7rem_auto]">
                <label className="col-span-3 block min-w-0 sm:col-span-1">
                  <span className="eyebrow mb-1 block">Label</span>
                  <input className="input py-1.5" value={b.label} maxLength={60} disabled={!editable} onChange={(e) => setBonus(i, { label: e.target.value })} />
                </label>
                <label className="col-span-3 block min-w-0 sm:col-span-1">
                  <span className="eyebrow mb-1 block">Stat</span>
                  <select className="input py-1.5" value={b.stat} disabled={!editable} onChange={(e) => setBonus(i, { stat: e.target.value })}>
                    {bonusStatOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block min-w-0">
                  <span className="eyebrow mb-1 block truncate">Threshold</span>
                  <NumberInput ariaLabel={`${b.label} threshold`} value={b.threshold} min={0} max={10000} step={1} disabled={!editable} onChange={(n) => setBonus(i, { threshold: n })} />
                </label>
                <label className="block min-w-0">
                  <span className="eyebrow mb-1 block truncate">Points</span>
                  <NumberInput ariaLabel={`${b.label} points`} value={b.points} min={-100} max={100} step={0.5} disabled={!editable} onChange={(n) => setBonus(i, { points: n })} />
                </label>
                <label className="block min-w-0">
                  <span className="eyebrow mb-1 block truncate" title="Repeat every">
                    Repeat
                  </span>
                  <NumberInput ariaLabel={`${b.label} repeat every`} value={b.repeatEvery ?? null} min={0} max={10000} placeholder="Once" disabled={!editable} onChange={(n) => setBonus(i, { repeatEvery: Number.isNaN(n) || n === 0 ? null : n })} />
                </label>
                <div className="order-last flex items-end justify-end sm:order-none">
                  {editable && (
                    <button type="button" className={iconBtn} onClick={() => set({ bonuses: value.bonuses.filter((_, j) => j !== i) })} aria-label={`Remove bonus ${b.label}`}>
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className="col-span-2 sm:col-span-6">
                  <span className="eyebrow mb-1 block">Positions</span>
                  <Chips options={positions.map((p) => ({ value: p, label: posLabel(p) }))} value={b.positions ?? []} disabled={!editable} onChange={(v) => setBonus(i, { positions: v })} ariaLabel={`${b.label} positions`} />
                </div>
              </div>
              </details>
            ))}
          </div>
        ) : (
          <p className="text-callout text-muted">No milestone bonuses.</p>
        )}
        {editable && value.bonuses.length < 60 && (
          <button
            type="button"
            className={cn(addBtnClass, "mt-3")}
            onClick={() => {
              const id = uniqueId("bonus", value.bonuses.map((b) => b.id));
              setJustAdded(id);
              set({ bonuses: [...value.bonuses, { id, label: "100+ rush + rec yards", stat: "rush_rec_yd", threshold: 100, points: 1, positions: [], repeatEvery: null }] });
            }}
          >
            <Plus size={13} /> Add Bonus
          </button>
        )}
      </Section>

      <Section
        title="Long Touchdown Bonuses"
        value={value.longTdBonuses.length ? <BarTotal label="On" value={value.longTdBonuses.length} /> : <BarTotal label="Status" value="Off" />}
        info="Extra points for any offensive touchdown of 40+ or 50+ yards, on top of the touchdown itself. A 55-yard touchdown earns both bonuses when both are on."
      >
        <div className="divide-y divide-line">
          {([40, 50] as const).map((y) => {
            const lt = longTd(y);
            return (
              <div key={y} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                <span className={cn("flex items-center gap-3", !editable && "pointer-events-none opacity-dim")}>
                  <Toggle checked={!!lt} onChange={(v) => setLongTd(y, v ? 1 : null)} label={<span className="text-callout font-semibold text-ink">{y}+ yard touchdown</span>} />
                </span>
                {lt && <NumberInput ariaLabel={`${y}+ yard touchdown bonus`} value={lt.points} min={-100} max={100} step={0.5} suffix="pts" className="w-32 shrink-0" disabled={!editable} onChange={(n) => setLongTd(y, n)} />}
              </div>
            );
          })}
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Section
          title="Field Goal Distance"
          value={value.useFieldGoalDistance ? <BarTotal label="Ranges" value={value.fieldGoalsByDistance.length} /> : <BarTotal label="Status" value="Off" />}
          info="Points for made field goals by distance. When off, every made field goal earns the flat “Field Goals Made” value."
        >
          <div className={cn("mb-3 flex min-h-11 items-center", !editable && "pointer-events-none opacity-dim")}>
            <Toggle checked={value.useFieldGoalDistance} onChange={(v) => set({ useFieldGoalDistance: v })} label={<span className="text-callout font-semibold text-ink">Score field goals by distance</span>} />
          </div>
          {value.useFieldGoalDistance && (
            <DistanceEditor
              rows={value.fieldGoalsByDistance}
              onChange={(rows) => set({ fieldGoalsByDistance: rows })}
              what="Field goal"
              maxYards={99}
              nextPoints={(last) => (last?.points ?? 2) + 1}
              disabled={!editable}
            />
          )}
        </Section>

        <Section
          title="Missed Field Goals"
          value={missRows.length ? <BarTotal label="Ranges" value={missRows.length} /> : <BarTotal label="Status" value="Off" />}
          info="Score each missed field goal by its exact distance, taken from the NFL play-by-play; a miss outside every range scores 0. Without an exact distance (projections, or a game the play-by-play doesn't fully account for) misses score the per-stat “FG Missed” values under Kicking instead."
        >
          <div className={cn("mb-3 flex min-h-11 items-center", !editable && "pointer-events-none opacity-dim")}>
            <Toggle checked={missRows.length > 0} onChange={setMissByDistance} label={<span className="text-callout font-semibold text-ink">Score misses by exact distance</span>} />
          </div>
          {missRows.length > 0 ? (
            <>
              <DistanceEditor
                rows={missRows}
                onChange={(rows) => set({ missedFieldGoalsByDistance: rows })}
                what="Missed field goal"
                maxYards={MISSED_FG_MAX_YARDS}
                nextPoints={(last) => Math.min(0, (last?.points ?? -4) + 1)}
                disabled={!editable}
              />
              <p className="mt-2 text-footnote text-muted">Other distances score 0.</p>
            </>
          ) : (
            <p className="text-callout text-muted">Off: misses score the per-stat “FG Missed” values.</p>
          )}
        </Section>
      </div>

      <div id="def-tiers" className="grid scroll-mt-4 grid-cols-1 gap-8 lg:grid-cols-2">
        <Section title="DST Points Allowed" value={<BarTotal label="Tiers" value={value.pointsAllowedTiers.length} />} info="Points awarded to a team defense based on points allowed (inclusive upper bounds).">
          <TierEditor tiers={value.pointsAllowedTiers} unit="Points allowed" disabled={!editable} onChange={(t) => set({ pointsAllowedTiers: t })} />
        </Section>
        <Section title="DST Yards Allowed" value={<BarTotal label="Tiers" value={value.yardsAllowedTiers.length} />} info="Points awarded to a team defense based on total yards allowed (inclusive upper bounds).">
          <TierEditor tiers={value.yardsAllowedTiers} unit="Yards allowed" disabled={!editable} onChange={(t) => set({ yardsAllowedTiers: t })} />
        </Section>
      </div>

      <Section
        title="Preview Impact"
        id="preview"
        info={`Re-scores this season's real stats (Weeks 1–${week}) under the current and proposed rules: top players, every position and completed matchups.`}
        value={
          <button type="button" className={buttonClass("secondary", "sm")} onClick={runPreview} disabled={previewing || errors.length > 0}>
            {previewing ? <Loader2 size={13} className="animate-spin" /> : <BarChart3 size={13} />} {preview ? "Refresh" : "Preview"}
          </button>
        }
      >
        {!preview ? <p className="text-callout text-muted">{dirty ? "See how your changes move players and results before saving." : "Change a value to compare against the current rules."}</p> : <PreviewResults p={preview} />}
      </Section>

      {(errors.length > 0 || warnings.length > 0) && (
        <Alert tone="warn" className="space-y-1">
          {errors.map((e, i) => (
            <p key={`e${i}`} className="font-semibold text-loss">
              {e}
            </p>
          ))}
          {warnings.map((w, i) => (
            <p key={i} className="flex gap-1.5">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> {w}
            </p>
          ))}
        </Alert>
      )}

      {editable && (
        <SaveChangesBar
          count={changes}
          issues={errors.length}
          pending={saving}
          title="Save Scoring"
          saveLabel={applyMode === "WHOLE_SEASON" ? "Save & Re-Score" : "Save Scoring"}
          changes={changeList}
          note={note}
          onNote={setNote}
          notify={notifyManagers}
          onNotify={setNotify}
          onReset={() => setValue(initial)}
          onSave={save}
          saveDisabled={requiresVote && !voteReady(vote, voters, voteThreshold)}
        >
          <fieldset>
            <legend className="label">Apply to</legend>
            <SegmentedControl
              full
              ariaLabel="Apply to"
              value={applyMode}
              onChange={setApplyMode}
              options={[
                { value: "CURRENT_AND_FUTURE", label: "This Week On" },
                { value: "WHOLE_SEASON", label: "Re-Score Season" },
              ]}
            />
            <p className="mt-1.5 text-footnote text-muted">
              {applyMode === "WHOLE_SEASON" ? "Every completed week is re-scored: final scores, results and standings can change." : `Week ${week} and later use the new rules; completed weeks keep their results.`}
            </p>
          </fieldset>
          {requiresVote && <VoteFields value={vote} onChange={setVote} voters={voters} threshold={voteThreshold} />}
        </SaveChangesBar>
      )}
    </div>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;

function PreviewResults({ p }: { p: ScoringPreview }) {
  return (
    <div className="space-y-5">
      <StatGrid
        cols={3}
        items={[
          { label: "Weeks", value: p.weeks, sub: "of stats" },
          { label: "Flips", value: p.flips.length, tone: p.flips.length ? "bad" : undefined, sub: `of ${p.matchupsCompared} games` },
          { label: "Average Swing", value: p.avgMatchupSwing.toFixed(2), sub: "points per game" },
        ]}
      />

      <div>
        <h3 className="eyebrow mb-1.5">By Position · Top Players&apos; Season Average</h3>
        <div className="overflow-x-auto">
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th>Position</th>
                <th className="num">Now</th>
                <th className="num">New</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {p.positions.map((r) => (
                <tr key={r.position}>
                  <td className="font-semibold">
                    {posLabel(r.position)} <span className="text-footnote font-normal text-muted">top {r.depth}</span>
                  </td>
                  <td className="num">{r.current.toFixed(2)}</td>
                  <td className="num">{r.proposed.toFixed(2)}</td>
                  <td className={cn("num whitespace-nowrap font-semibold", r.delta > 0 ? "text-win" : r.delta < 0 ? "text-loss" : "text-muted")}>
                    {signed(r.delta)} <span className="text-footnote font-normal">({r.pct > 0 ? "+" : ""}{r.pct}%)</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="eyebrow mb-1.5">Top {p.players.length} Under the New Rules</h3>
        <ShowMore as="ol" initial={10} className="divide-y divide-line border-t border-line">
          {p.players.map((r) => (
            <li key={r.playerId} className="flex min-h-14 items-center gap-3 py-2">
              <span className="numeral w-6 shrink-0 text-center text-footnote font-semibold text-muted">{r.proposedRank}</span>
              <span className="min-w-0 flex-1">
                <a href={`/players/${r.playerId}`} className="block truncate text-headline text-ink hover:text-accent hover:underline">
                  {r.name}
                </a>
                <span className="block truncate text-footnote text-muted">
                  {posLabel(r.position)} · {r.nflTeam ?? "FA"} · {r.fantasyTeam ?? "Free agent"}
                  {r.currentRank !== r.proposedRank && (
                    <span className={r.proposedRank < r.currentRank ? "text-win" : "text-loss"}>
                      {" "}
                      · rank {r.currentRank} → {r.proposedRank}
                    </span>
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="numeral block text-headline leading-5 text-ink">{r.proposed.toFixed(2)}</span>
                <span className={cn("numeral block text-footnote leading-4", r.delta > 0 ? "text-win" : r.delta < 0 ? "text-loss" : "text-muted")} title={`Now ${r.current.toFixed(2)}`}>
                  {signed(r.delta)}
                </span>
              </span>
            </li>
          ))}
        </ShowMore>
      </div>

      <div>
        <h3 className="eyebrow mb-1.5">Completed Games With a Different Winner</h3>
        {p.flips.length ? (
          <div>
            <ul className="divide-y divide-line border-y border-line">
              {p.flips.map((f, i) => (
                <Fragment key={i}>
                  <li className="flex min-h-14 items-center gap-3 py-2 text-callout">
                    <span className="numeral w-16 shrink-0 text-footnote text-muted">Week {f.week}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                      {f.away} @ {f.home}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="numeral block font-semibold">
                        {f.proposedAway.toFixed(2)}–{f.proposedHome.toFixed(2)}
                      </span>
                      <span className="numeral block text-footnote text-muted">
                        now {f.currentAway.toFixed(2)}–{f.currentHome.toFixed(2)}
                      </span>
                    </span>
                  </li>
                </Fragment>
              ))}
            </ul>
            <Note>Results only change if you save with “Re-Score Season”.</Note>
          </div>
        ) : (
          <p className="text-callout text-muted">No completed game would change winner.</p>
        )}
      </div>
    </div>
  );
}
