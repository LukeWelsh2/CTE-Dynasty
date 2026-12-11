// Rulebook building blocks (server-safe): the label/value rows under a section bar, a rulebook chapter (a collapsed
// row that a URL hash like /rules#scoring opens), plain-language prose and the "every setting" table.
import { TeamMentions } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { SECTION_BY_KEY, formatFieldValue, getAt, type EditableSection, type FieldDef, type FormatLookups } from "@/lib/commissioner/settings-meta";
import type { LeagueSettings } from "@/lib/settings/schema";
import { cn } from "@/lib/utils";

/** Display words for rule text: the waiver budget is never "FAB" in the UI (the stored prose stays as written). */
export function ruleWords(text: string): string {
  return budgetWords(text.replace(/\ba free agent budget \(FA{1,2}B\)/g, "a waiver budget"));
}

/** Label/value rows under a section bar, split by full-width hairlines. */
export function SetList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <dl className={cn("[&>div+div]:border-t [&>div+div]:border-line", className)}>{children}</dl>;
}

/** One setting: the grey label at the left, the value in bold at the right (wraps under the label when long). */
export function SetRow({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-x-4 py-2">
      <dt className="min-w-0 shrink-0 text-callout text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-callout font-bold text-ink [text-wrap:pretty]">
        {value}
        {sub != null && <span className="block text-footnote font-normal text-muted">{sub}</span>}
      </dd>
    </div>
  );
}

/** A rule written out: a grey label over the rule in bold (the Scoring summary). */
export function RuleRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="py-3">
      <dt className="text-callout text-muted">{label}</dt>
      <dd className="mt-0.5 text-callout font-bold text-ink [text-wrap:pretty]">{children}</dd>
    </div>
  );
}

/** A rulebook chapter: a collapsed row (title + short value) that expands in place; `id` is its #hash. */
export function Chapter({ id, title, meta, children }: { id: string; title: string; meta?: React.ReactNode; children: React.ReactNode }) {
  return (
    <details id={id} className="group/ch scroll-mt-3 border-t border-line first:border-t-0">
      <summary className="-mx-4 flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 transition-colors duration-press active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate text-headline text-ink">{title}</span>
        {meta != null && meta !== "" && <span className="numeral max-w-[45%] shrink-0 truncate text-callout text-muted">{meta}</span>}
        <Icon name="chevronDown" size={12} className="shrink-0 text-muted transition-transform duration-quick group-open/ch:rotate-180" />
      </summary>
      <div className="pb-5 pt-1">{children}</div>
    </details>
  );
}

/** Plain-language rule paragraphs (≤70ch). */
export function Prose({ lines, className }: { lines: string[]; className?: string }) {
  return (
    <div className={cn("max-w-[70ch] space-y-2 text-body text-article", className)}>
      {lines.map((l, i) => (
        <p key={i}>{ruleWords(l)}</p>
      ))}
    </div>
  );
}

/** A small caps heading inside a chapter ("STARTING LINEUP"). */
export function ChapterLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("mb-1.5 font-label text-label uppercase text-muted", className)}>{children}</h3>;
}

const HIDDEN_FIELDS: Partial<Record<EditableSection, string[]>> = {
  general: ["commissionerMessage", "constitution", "duesPaidTeamIds"],
  niche: ["custom"],
};

/** A setting whose value names teams (a team list, rival pairs, rows with a team): shown with TeamMentions. */
const namesTeams = (f: FieldDef) => f.kind === "teams" || f.kind === "rivalries" || (f.kind === "list" && f.item.some((i) => i.kind === "team"));

/**
 * Every setting of a section (one more tap inside a chapter): a compact table grouped like the settings editor. `lk`
 * names teams plainly; with `teams`, a value that names them shows each as "Avery - Gridiron Gang" (§4.4).
 */
export function AllSettings({
  section,
  value,
  lk,
  only,
  teams,
}: {
  section: EditableSection;
  value: unknown;
  lk: FormatLookups;
  only?: string[];
  teams?: readonly { id: string; name: string; manager?: string | null }[];
}) {
  const meta = SECTION_BY_KEY[section];
  const hidden = new Set(HIDDEN_FIELDS[section] ?? []);
  const groups = meta.groups.filter((g) => !only || only.includes(g.id));
  return (
    <details className="group/set mt-3">
      <summary className="flex min-h-11 cursor-pointer select-none list-none items-center gap-2 text-callout font-bold text-brand-600 dark:text-brand-400 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate">Every {ruleWords(meta.label)} Setting</span>
        <Icon name="chevronDown" size={12} className="shrink-0 transition-transform duration-quick group-open/set:rotate-180" />
      </summary>
      <div className="overflow-x-auto">
        <table className="tbl tbl-compact">
          <tbody>
            {groups.map((g) => {
              // settings nothing applies yet (catalog `notEnforced`) aren't league rules, so the rulebook leaves them out
              const fields = g.fields.filter((f) => !hidden.has(f.path) && !f.notEnforced && !["slots", "positionLimits", "rookieScale"].includes(f.kind));
              if (!fields.length) return null;
              return (
                <GroupRows key={g.id} title={ruleWords(g.title)}>
                  {fields.map((f) => (
                    <tr key={f.path}>
                      <td className="w-1/2 text-muted">{ruleWords(f.label)}</td>
                      <td className="font-medium">
                        {teams && namesTeams(f) ? <TeamMentions text={formatFieldValue(f, getAt(value, f.path), lk)} teams={teams} /> : ruleWords(formatFieldValue(f, getAt(value, f.path), lk))}
                      </td>
                    </tr>
                  ))}
                </GroupRows>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function GroupRows({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="group-row">
        <td colSpan={2}>{title}</td>
      </tr>
      {children}
    </>
  );
}

// ───────── Generated summaries (all from settings) ─────────

export function presetLabel(s: LeagueSettings): string {
  return s.scoring.preset === "HALF_PPR" ? "Half PPR" : s.scoring.preset === "STANDARD" ? "Standard" : s.scoring.preset === "PPR" ? "PPR" : "Custom";
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));

/** One line that sums up the scoring ("PPR (TE 1.5 per catch), 4-pt pass TD, FG by distance, …"). */
export function scoringSummary(s: LeagueSettings): string {
  const sc = s.scoring;
  const parts: string[] = [];
  const rec = sc.rules.rec ?? 0;
  const recOverrides = Object.entries(sc.positionOverrides)
    .filter(([, m]) => typeof m.rec === "number" && m.rec !== rec)
    .map(([pos, m]) => `${pos === "DEF" ? "DST" : pos} ${num(m.rec)} per catch`);
  const head = sc.preset === "CUSTOM" ? (rec ? `${num(rec)} per catch` : "No points per catch") : presetLabel(s);
  parts.push(recOverrides.length ? `${head} (${recOverrides.join(", ")})` : head);
  const passTd = sc.rules.pass_td;
  if (typeof passTd === "number" && passTd !== 0) parts.push(`${num(passTd)}-pt pass TD`);
  if (sc.useFieldGoalDistance) parts.push("FG by distance");
  const tiers = [sc.pointsAllowedTiers.length && "points", sc.yardsAllowedTiers.length && "yards"].filter(Boolean) as string[];
  if (tiers.length) parts.push(`DST ${tiers.join("/")}-allowed tiers`);
  if (sc.bonuses.length) {
    const yardish = sc.bonuses.every((b) => /_yd$/.test(b.stat));
    const steps = [...new Set(sc.bonuses.map((b) => b.threshold))].sort((a, b) => a - b);
    parts.push(yardish ? `${steps.join("/")}-yd bonuses` : `${sc.bonuses.length} milestone bonus${sc.bonuses.length === 1 ? "" : "es"}`);
  }
  for (const b of [...sc.longTdBonuses].sort((a, b) => a.minYards - b.minYards)) parts.push(`+${num(b.points)} for ${b.minYards}+ yd TDs`);
  if (sc.decimals === 0) parts.push("whole points");
  return parts.join(", ");
}

const DAY_SHORT: Record<string, string> = { SUN: "Sun", MON: "Mon", TUE: "Tue", WED: "Wed", THU: "Thu", FRI: "Fri", SAT: "Sat" };

/** "Wed, Sat" */
export function weekdays(days: readonly string[]): string {
  return days.map((d) => DAY_SHORT[d] ?? d).join(", ");
}

/** "first come, first served" style list: "A, B and C" */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
