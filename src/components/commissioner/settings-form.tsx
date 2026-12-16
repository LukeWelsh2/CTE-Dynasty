"use client";
// Generic settings section editor driven by the settings catalog: live client validation (same zod schema +
// cross-field checks the server uses), change tracking and the floating save bar (→ review sheet with the list
// of changes, the league vote when one is needed, a history note and "notify managers").
// Layout (docs/DESIGN.md, I-119/I-120): one collapsible ruled bar per group (its value summarises the group, or
// counts its issues / unsaved edits; the first group starts open; its description opens the body), then the fields
// in two columns with one stacked grammar: the label (+ its help ⓘ) above, the control below, left aligned. A group
// with one field keeps that field's label for screen readers only (the bar names it).
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, Badge, BarTotal, Collapsible, InfoButton } from "@/components/ui/core";
import type { LeagueSettings, RosterSlotDef } from "@/lib/settings/schema";
import { canonical, describeChange, groupChanges, settingsChanges, slotsStructureChanged } from "@/lib/commissioner/settings-logic";
import { SECTION_BY_KEY, fieldEnabled, formatFieldValue, getAt, setAt, type EditableSection, type FieldDef, type GroupMeta } from "@/lib/commissioner/settings-meta";
import { crossFieldIssues, parseSection, type Issue } from "@/lib/commissioner/settings-validate";
import { saveSettingsSection } from "@/lib/commissioner/settings-actions";
import { FieldControl, type TeamLite } from "./fields";
import { VoteFields, voteReady, type VoteValue } from "./vote-fields";
import { SaveChangesBar } from "./save-changes";

const WIDE = new Set(["list", "slots", "positionLimits", "rookieScale", "rivalries", "players", "teams", "numberList", "ordered"]);

/** A group bar's value: its first field's setting in words ("CTE Dynasty", "12 teams"), cut to fit the bar. */
function groupSummary(g: GroupMeta, value: unknown, lk: Parameters<typeof formatFieldValue>[2]): string {
  const f = g.fields[0];
  if (!f) return "";
  let text = "";
  try {
    text = formatFieldValue(f, getAt(value, f.path), lk);
  } catch {
    return "";
  }
  if (!text || text === "—") return "";
  if (f.kind === "toggle") text = `${f.label}: ${text}`;
  return text.length > 26 ? `${text.slice(0, 25).trimEnd()}…` : text;
}

export function SettingsSectionForm({
  section,
  initial,
  settings,
  teams,
  players,
  version,
  lock,
  notifyDefault,
  canEdit,
  readOnlyReason,
  week,
}: {
  section: EditableSection;
  initial: unknown;
  settings: LeagueSettings;
  teams: TeamLite[];
  players: Record<string, string>;
  version: number;
  lock: { locked: boolean; requiresVote: boolean };
  notifyDefault: boolean;
  canEdit: boolean;
  readOnlyReason?: string;
  week: number;
}) {
  const meta = SECTION_BY_KEY[section];
  const router = useRouter();
  const [value, setValue] = useState<unknown>(initial);
  const [note, setNote] = useState("");
  const [vote, setVote] = useState<VoteValue>({ yes: 0, no: 0 });
  const voters = teams.length;
  const threshold = settings.commissioner.voteThresholdPercent;
  const [notifyManagers, setNotify] = useState(notifyDefault);
  const [pending, start] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const editable = canEdit && !lock.locked;

  const full = useMemo(() => ({ ...settings, [section]: value }) as LeagueSettings, [settings, section, value]);
  const fields = useMemo(() => meta.groups.flatMap((g) => g.fields), [meta]);

  const { errors, warnings } = useMemo(() => {
    const parsed = parseSection(section, value);
    if (!parsed.ok) return { errors: parsed.issues, warnings: [] as string[] };
    return crossFieldIssues(section, { ...settings, [section]: parsed.data } as LeagueSettings, { teamIds: teams.map((t) => t.id) });
  }, [section, value, settings, teams]);

  const errorFor = useMemo(() => {
    const map = new Map<string, string>();
    const loose: Issue[] = [];
    for (const e of errors) {
      const f = [...fields].sort((a, b) => b.path.length - a.path.length).find((x) => e.path === x.path || e.path.startsWith(`${x.path}.`));
      if (f && !map.has(f.path)) map.set(f.path, e.message);
      else if (!f) loose.push(e);
    }
    return { map, loose };
  }, [errors, fields]);

  const changes = useMemo(() => settingsChanges(initial, value), [initial, value]);
  const dirty = changes.length > 0;
  const changedFields = useMemo(() => new Set(fields.filter((f) => JSON.stringify(canonical(getAt(initial, f.path))) !== JSON.stringify(canonical(getAt(value, f.path)))).map((f) => f.path)), [fields, initial, value]);
  // readable "Field: old → new" lines for the review sheet (one per catalog field, like the history); the sheet shows
  // the teams they name as "Avery - Gridiron Gang" (SaveChangesBar `teams`, §4.4)
  const described = useMemo(() => {
    if (!dirty) return [];
    const before = { ...settings, [section]: initial } as LeagueSettings;
    const raw = settingsChanges({ [section]: initial }, { [section]: value });
    const lk = { teams: new Map(teams.map((t) => [t.id, t.name])), players: new Map(Object.entries(players)), tz: settings.general.timezone };
    return groupChanges(raw, before, full).map((c) => describeChange(c, lk));
  }, [dirty, settings, section, initial, value, full, teams, players]);

  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  const lookups = { teams, tz: settings.general.timezone, players, full };
  const summaryLookups = useMemo(() => ({ teams: new Map(teams.map((t) => [t.id, t.name])), players: new Map(Object.entries(players)), tz: settings.general.timezone }), [teams, players, settings.general.timezone]);

  const save = () => {
    setServerError(null);
    if (errors.length) {
      toast.error(errors[0].message);
      return;
    }
    if (lock.requiresVote && !voteReady(vote, voters, threshold)) {
      toast.error(`In-season ${meta.label.toLowerCase()} changes need a league vote: at least ${threshold}% of managers must vote yes.`);
      return;
    }
    start(async () => {
      const res = await saveSettingsSection({ section, value, note: note.trim() || undefined, vote: lock.requiresVote ? vote : undefined, notifyManagers, expectedVersion: version });
      if (!res.ok) {
        setServerError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saved");
      setNote("");
      router.refresh();
    });
  };

  const renderField = (f: FieldDef, groupId: string, only: boolean) => {
    const enabled = editable && fieldEnabled(f, value);
    const id = `f-${section}-${f.path.replace(/\./g, "-")}`;
    const err = errorFor.map.get(f.path);
    const changed = changedFields.has(f.path);
    const wide = WIDE.has(f.kind) || (f.kind === "text" && f.multiline);
    // the label (+ changed dot, help ⓘ, "Not enforced") above the control; a group's only field keeps its label for
    // screen readers but not on screen (the group bar names it)
    const head = (
      <span className="mb-1.5 block min-w-0">
        <span className="flex min-w-0 items-center gap-1">
          <label htmlFor={f.kind === "toggle" ? undefined : id} className={cn("inline-flex min-h-6 min-w-0 items-center text-callout font-semibold text-ink", only && "sr-only")}>
            {f.label}
          </label>
          {changed && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" title="Unsaved change" aria-label="changed" />}
          {f.help && (
            <InfoButton title={f.label} label={`About ${f.label}`}>
              <p>{f.help}</p>
            </InfoButton>
          )}
        </span>
        {/* on its own line so it never squeezes the label */}
        {f.notEnforced && (
          <Badge variant="status" tone="warn" className="mt-1" title="Nothing on the site applies this setting yet (see ⓘ)">
            Not Enforced
          </Badge>
        )}
      </span>
    );
    const showHead = !only || changed || f.help || f.notEnforced;
    return (
      <div key={`${groupId}-${f.path}`} className={cn("min-w-0", wide && "sm:col-span-2", !fieldEnabled(f, value) && "opacity-dim")}>
        {showHead ? head : <label htmlFor={id} className="sr-only">{f.label}</label>}
        <div className={cn(f.kind === "number" && "w-[10rem] max-w-full", f.kind === "toggle" && "flex min-h-11 items-center")}>
          <FieldControl field={f} value={getAt(value, f.path)} onChange={(v) => setValue((cur: unknown) => setAt(cur, f.path, v))} disabled={!enabled} lookups={lookups} id={id} inline={f.kind === "number" ? true : undefined} />
        </div>
        {f.kind === "slots" && slotsStructureChanged((getAt(initial, f.path) as RosterSlotDef[]) ?? [], (getAt(value, f.path) as RosterSlotDef[]) ?? []) && (
          <Alert tone="warn" icon className="mt-2 text-footnote">
            Saving rebuilds every team&apos;s lineup for Week {week} (or Week {week + 1} if Week {week} games have kicked off) and all later weeks. Each team&apos;s last lineup carries forward into matching slots; new
            slots start empty, so remind managers to check their lineups.
          </Alert>
        )}
        {err && (
          <p role="alert" className="mt-1 text-footnote font-semibold text-loss">
            {err}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="pb-4">
      {(lock.locked || lock.requiresVote || !canEdit) && (
        <Alert tone={lock.locked || !canEdit ? "error" : "warn"} icon className="mb-3">
          {!canEdit
            ? readOnlyReason
            : lock.locked
              ? `${meta.label} settings are locked during the season. Unlock them under Commissioner › Setting Locks.`
              : `In-season changes need a league vote: record it when you save (${threshold}% of ${voters} managers must vote yes).`}
        </Alert>
      )}

      <div className="space-y-2">
        {meta.groups.map((g, gi) => {
          // the bar's value: what needs a look first (issues, unsaved edits), else the group's first setting in words
          const issuesHere = g.fields.filter((f) => errorFor.map.has(f.path)).length;
          const changedHere = g.fields.filter((f) => changedFields.has(f.path)).length;
          const summary = issuesHere ? (
            <BarTotal label={issuesHere === 1 ? "Issue" : "Issues"} value={<span className="text-loss">{issuesHere}</span>} />
          ) : changedHere ? (
            <BarTotal label="Unsaved" value={<span className="text-warn">{changedHere}</span>} />
          ) : (
            groupSummary(g, value, summaryLookups)
          );
          return (
            <section key={g.id} id={`g-${g.id}`} className="scroll-mt-3">
              <Collapsible variant="bar" summary={g.title} meta={summary || undefined} defaultOpen={gi === 0} bodyClassName="pb-4 pt-2">
                {g.description && <p className="pb-3 text-footnote text-muted">{g.description}</p>}
                <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">{g.fields.map((f) => renderField(f, g.id, g.fields.length === 1))}</div>
              </Collapsible>
            </section>
          );
        })}
      </div>

      {(warnings.length > 0 || errorFor.loose.length > 0 || serverError) && (
        <Alert tone="warn" className="mt-4 space-y-1.5">
          {serverError && <p className="font-semibold text-loss">{serverError}</p>}
          {errorFor.loose.map((e, i) => (
            <p key={`e${i}`} className="font-semibold text-loss">
              {e.message}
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
          count={changes.length}
          issues={errors.length}
          pending={pending}
          title={`Save ${meta.label} Settings`}
          saveLabel={`Save ${meta.label}`}
          changes={described}
          teams={teams}
          note={note}
          onNote={setNote}
          notify={notifyManagers}
          onNotify={setNotify}
          onReset={() => setValue(initial)}
          onSave={save}
          saveDisabled={lock.requiresVote && !voteReady(vote, voters, threshold)}
        >
          {lock.requiresVote && <VoteFields value={vote} onChange={setVote} voters={voters} threshold={threshold} />}
        </SaveChangesBar>
      )}
    </div>
  );
}
