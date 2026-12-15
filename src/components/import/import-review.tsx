"use client";
// The league import's dry-run review (/commissioner/import/[id]): everything the import will create, with a control
// for each thing the commissioner must resolve or confirm — player matches, their own team, remaining waiver budget,
// waiver order, the standings check. Blockers are recomputed live from the pure planner (@/lib/import/plan); "Import
// League" re-validates on the server. Each part is a grey section bar over hairline rows; a team row opens its roster
// in a grey tile.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, ChevronDown, Loader2, Search } from "lucide-react";
import { Alert, Badge, buttonClass, Note, Panel, StickyActionBar, SummaryStrip, type BadgeTone } from "@/components/ui/core";
import { Collapsible, StatRow, YouTag } from "@/components/ui/viz";
import { SlotPill } from "@/components/ui/fantasy";
import { cn, record } from "@/lib/utils";
import { teamLabel } from "@/lib/manager-label";
import { importBlockers, resolveRows, rosterSummaries, SKIP, type ImportPlan, type ImportResolutions, type RosterRowPlan } from "@/lib/import/plan";
import { runImportAction, saveReviewAction, searchPlayersAction } from "@/lib/import/actions";
import type { MatchCandidate } from "@/lib/import/match";

export interface ReviewProps {
  runId: string;
  plan: ImportPlan;
  initial: ImportResolutions;
  /** players chosen by id → display info (automatic matches and saved choices) */
  chosen: Record<string, MatchCandidate>;
  serverBlockers: string[];
  warnings: string[];
  nflWeek: { season: number; week: number };
  source: string | null;
  /** the signed-in account (it becomes the new league's commissioner) */
  actorEmail: string;
}

const GRADE: Record<string, { label: string; tone: BadgeTone }> = {
  SURE: { label: "Sure", tone: "win" },
  PROBABLY: { label: "Probably", tone: "warn" },
  NEEDS_YOU: { label: "Needs You", tone: "loss" },
};

/** a file roster section as the row's sub-line says it */
const SECTION_WORD: Record<string, string> = { ACTIVE: "active", BENCH: "bench", IR: "IR" };

const money = (n: number) => `$${Math.round(n)}`;
/** "Week 5" or "Weeks 1–3" */
const weekSpan = (a: number, b: number) => (a === b ? `Week ${a}` : `Weeks ${a}–${b}`);
const rec = (r: { w: number; l: number; t: number }) => record(r.w, r.l, r.t);

export function ImportReview({ runId, plan, initial, chosen: chosenInit, serverBlockers, warnings, nflWeek, source, actorEmail }: ReviewProps) {
  const router = useRouter();
  const [res, setRes] = useState<ImportResolutions>(initial);
  const [chosen, setChosen] = useState(chosenInit);
  const [pending, start] = useTransition();
  const teamName = useMemo(() => new Map(plan.teams.map((t) => [t.key, t.teamName])), [plan.teams]);
  const resolved = useMemo(() => resolveRows(plan, res), [plan, res]);
  const summaries = useMemo(() => rosterSummaries(plan, resolved), [plan, resolved]);
  const blockers = useMemo(() => {
    const local = importBlockers(plan, res, resolved);
    // server-only checks (duplicate import, unknown player ids) stay until the next save / import
    const extra = serverBlockers.filter((b) => /already imported|doesn't exist|Demo accounts|no longer exists/.test(b));
    return [...extra, ...local];
  }, [plan, res, resolved, serverBlockers]);
  const toCheck = plan.rows.filter((r) => r.match.grade !== "SURE");
  const needs = toCheck.filter((r) => r.match.grade === "NEEDS_YOU");
  const badStandings = plan.standings.filter((s) => !s.recordOk || !s.pointsOk);
  const picksMoved = plan.picks.filter((p) => p.owner !== p.originalTeam);
  const picksReview = plan.picks.filter((p) => p.needsReview);
  const weekPinned = !(nflWeek.season === plan.league.season && nflWeek.week === plan.league.currentWeek);

  const setPlayer = (rowId: string, v: string | null, info?: MatchCandidate) => {
    setRes((r) => {
      const players = { ...r.players };
      if (v === null) delete players[rowId];
      else players[rowId] = v;
      return { ...r, players };
    });
    if (info) setChosen((c) => ({ ...c, [rowId]: info }));
  };

  const save = () =>
    start(async () => {
      const r = await saveReviewAction(runId, res);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(r.message ?? "Saved.");
        router.refresh();
      }
    });
  const doImport = () =>
    start(async () => {
      if (!window.confirm(`Create ${plan.league.name} as a new league now? The demo league and every other league stay as they are.`)) return;
      const r = await runImportAction(runId, res);
      if (!r.ok) toast.error(r.error, { duration: 10_000 });
      else {
        toast.success(r.message ?? "Imported.");
        router.refresh();
      }
    });

  // teams grouped conference → division (file order inside)
  const groups = useMemo(() => {
    const out: { label: string; teams: typeof plan.teams }[] = [];
    for (const t of plan.teams) {
      const label = [t.conferenceName, t.divisionName].filter(Boolean).join(" · ") || "Teams";
      const g = out.find((x) => x.label === label);
      if (g) g.teams.push(t);
      else out.push({ label, teams: [t] });
    }
    return out;
  }, [plan.teams]);

  return (
    <div className="space-y-8">
      <SummaryStrip
        items={[
          { label: "Teams", value: plan.teams.length, sub: `${plan.settings.general.divisions.length} divisions` },
          { label: "Players", value: plan.rows.length, sub: toCheck.length ? `${toCheck.length} to check` : "all matched", tone: needs.length ? "bad" : undefined },
          { label: "Records", value: `${plan.standings.length - badStandings.length}/${plan.standings.length}`, sub: "match", tone: badStandings.length ? "bad" : "good", title: "Standings (W–L–T, PF, PA) that match the file" },
          { label: "Picks", value: plan.picks.length, sub: `${picksReview.length} to check` },
        ]}
      />

      <div className="space-y-3">
        {blockers.length ? (
          <Alert tone="error" icon>
            <p className="font-semibold">Before you can import</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </Alert>
        ) : (
          <Alert tone="success" icon>
            Ready to import. This creates a new league: {plan.league.name}. No other league changes.
          </Alert>
        )}
        {warnings.map((w) => (
          <Alert key={w} tone="warn" icon>
            {w}
          </Alert>
        ))}
      </div>

      {/* who is the importing user */}
      <Panel
        variant="bar"
        title="Which Team Is Yours?"
        subtitle={`${actorEmail} manages it and becomes the commissioner`}
        info={
          <p>
            The account you&apos;re signed in with ({actorEmail}) becomes this team&apos;s manager and the league&apos;s commissioner, and this team gets no invite link. Every other team gets one; the
            file&apos;s other commissioners join as co-commissioners. Import with your own account, never a shared or demo one.
          </p>
        }
      >
        <div className="pb-1 pt-1">
          <select className="input" value={res.myTeamKey ?? ""} onChange={(e) => setRes((r) => ({ ...r, myTeamKey: e.target.value || null }))} aria-label="Your team">
            <option value="">Choose your team…</option>
            {plan.teams.map((t) => (
              <option key={t.key} value={t.key}>
                {teamLabel(t.teamName, t.ownerFirstName)}
              </option>
            ))}
          </select>
        </div>
      </Panel>

      {/* players to check */}
      <Panel
        variant="bar"
        title="Players to Check"
        subtitle={`${plan.matchCounts.sure} sure · ${plan.matchCounts.dst} defenses · ${plan.matchCounts.probably} probably · ${plan.matchCounts.needsYou} need you`}
        info={
          <p>
            Each player in the file is matched to our player list by name (accents, punctuation and Jr/Sr/II–IV ignored, common nicknames allowed), position and NFL team. Sure = all three match. Probably = a
            close match (team changed, last name only, or a two-way player). Needs You = no safe match. Defenses match by NFL team.
          </p>
        }
      >
        {toCheck.length ? (
          <ul className="divide-y divide-line">
            {toCheck.map((r) => (
              <PlayerCheck key={r.id} row={r} team={teamName.get(r.teamKey) ?? r.teamKey} value={res.players[r.id] ?? null} chosen={chosen[r.id] ?? null} onChange={setPlayer} />
            ))}
          </ul>
        ) : (
          <p className="py-3 text-callout text-muted">Every player matched exactly.</p>
        )}
      </Panel>

      {/* teams + rosters */}
      <Panel variant="bar" title="Teams and Rosters" subtitle={`${plan.teams.length} teams · tap one for its roster`}>
        {groups.map((g) => (
          <div key={g.label}>
            <p className="eyebrow pb-1 pt-3">{g.label}</p>
            <ul className="divide-y divide-line">
              {g.teams.map((t) => {
                const s = summaries.find((x) => x.key === t.key)!;
                const salaryOk = Math.round(s.bundleSalary) === s.importSalary;
                const mine = t.key === res.myTeamKey;
                return (
                  <li key={t.key}>
                    <details className="group">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-center">
                            <span className="truncate text-headline text-ink">{t.teamName}</span>
                            {mine && <YouTag />}
                            {t.commissioner && (
                              <Badge variant="status" tone="brand" className="ml-1.5">
                                {mine ? "Commish" : "Co-Commish"}
                              </Badge>
                            )}
                          </span>
                          <span className="block text-footnote text-muted">
                            {mine ? "" : `Manager to invite: ${t.ownerFirstName} · `}
                            <span className="whitespace-nowrap">
                              {s.counts.active} active · {s.counts.bench} bench · {s.counts.ir} IR
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn("numeral block text-headline", salaryOk ? "text-ink" : "text-loss")}>{money(s.importSalary)}</span>
                          <span className="block text-footnote text-muted">{salaryOk ? "= file" : `File ${money(s.bundleSalary)}`}</span>
                        </span>
                        <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <TeamRoster rows={resolved.filter((r) => r.teamKey === t.key)} summary={s} chosen={chosen} />
                    </details>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Panel>

      {/* standings */}
      <Panel
        variant="bar"
        title="Standings Check"
        subtitle={badStandings.length ? `${badStandings.length} differ from the file` : `All ${plan.standings.length} teams match the file`}
        info={
          <p>
            Records and points worked out from the imported Week 1–{plan.schedule.finalWeeks.at(-1) ?? "?"} scores, against each team&apos;s standings in the file. W–L–T must match exactly; points for and
            against within 0.6 (the old site shows one decimal).
          </p>
        }
      >
        <div className="-mx-4 overflow-x-auto md:mx-0">
          <table className="tbl">
            <thead>
              <tr>
                <th>Team</th>
                <th className="num">Record</th>
                <th className="num hidden sm:table-cell">File</th>
                <th className="num">PF</th>
                <th className="num hidden sm:table-cell">File PF</th>
                <th className="num hidden sm:table-cell">PA</th>
                <th className="num hidden sm:table-cell">File PA</th>
                <th className="num">
                  <span aria-hidden>✓</span>
                  <span className="sr-only">Matches</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.standings.map((s) => {
                const ok = s.recordOk && s.pointsOk;
                return (
                  <tr key={s.key}>
                    <td>
                      {teamName.get(s.key)}
                      {/* phones hide the file columns: a row that differs spells out the file's figures under the team */}
                      {!ok && s.bundle && (
                        <span className="block text-footnote text-muted sm:hidden">
                          File {rec(s.bundle)} · {s.bundle.pf.toFixed(1)} PF · {s.bundle.pa.toFixed(1)} PA · app {s.computed.pa.toFixed(1)} PA
                        </span>
                      )}
                    </td>
                    <td className={cn("num whitespace-nowrap", !s.recordOk && "text-loss")}>{rec(s.computed)}</td>
                    <td className="num hidden whitespace-nowrap sm:table-cell">{s.bundle ? rec(s.bundle) : <span className="text-muted">—</span>}</td>
                    <td className={cn("num", !s.pointsOk && "text-loss")}>{s.computed.pf.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.bundle?.pf.toFixed(1) ?? <span className="text-muted">—</span>}</td>
                    <td className="num hidden sm:table-cell">{s.computed.pa.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.bundle?.pa.toFixed(1) ?? <span className="text-muted">—</span>}</td>
                    <td className="num">{ok ? <Check size={16} className="ml-auto text-win" aria-label="Matches" /> : <AlertTriangle size={16} className="ml-auto text-loss" aria-label="Differs" />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {badStandings.length > 0 && (
          <label className="flex min-h-11 items-center gap-2 pt-2 text-callout text-ink">
            <input type="checkbox" className="h-4 w-4 accent-accent" checked={!!res.acceptStandings} onChange={(e) => setRes((r) => ({ ...r, acceptStandings: e.target.checked }))} /> I&apos;ve checked these
            differences: import anyway
          </label>
        )}
      </Panel>

      {/* schedule */}
      <Panel variant="bar" title="Schedule" subtitle={`${plan.schedule.finalGames} final games · ${plan.schedule.upcomingGames} upcoming`}>
        <div className="divide-y divide-line">
          <StatRow label="Final (Scores Locked)" value={plan.schedule.finalWeeks.length ? weekSpan(plan.schedule.finalWeeks[0]!, plan.schedule.finalWeeks.at(-1)!) : "—"} sub="Scores from the file; never rescored" />
          <StatRow label="Scheduled" value={plan.schedule.upcomingWeeks.length ? `${plan.schedule.upcomingWeeks.length === 1 ? "Week" : "Weeks"} ${plan.schedule.upcomingWeeks.join(", ")}` : "—"} sub="Lineups from the roster export" />
          <StatRow label="Playoffs" value={plan.schedule.playoffWeeks.length ? weekSpan(plan.schedule.playoffWeeks[0]!, plan.schedule.playoffWeeks.at(-1)!) : "—"} sub="Seeded after the regular season" />
          <StatRow label="Current Week" value={`Week ${plan.league.currentWeek}`} sub={weekPinned ? `Pinned · the NFL is in Week ${nflWeek.week}` : "Matches the NFL week"} tone={weekPinned ? "bad" : undefined} />
        </div>
        {weekPinned && (
          <Note>
            The NFL feed says {nflWeek.season} Week {nflWeek.week}, so the league is pinned to Week {plan.league.currentWeek}. It stays there until a commissioner presses Follow the NFL under League Week on
            Season.
          </Note>
        )}
      </Panel>

      {/* picks */}
      <Panel
        variant="bar"
        title="Rookie Picks"
        subtitle={`${plan.picks.length} picks · ${picksMoved.length} traded · ${picksReview.length} to confirm`}
        info={<p>Every team gets its own picks for each season and round; the file&apos;s owners replace them. Conditional picks and owners taken only from the trade log are marked to confirm: they show on the accuracy report after the import.</p>}
      >
        {plan.picksUnresolved.length > 0 && (
          <Alert tone="warn" icon className="my-3">
            <p className="font-semibold">Not settled in the file</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {plan.picksUnresolved.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </Alert>
        )}
        <ul className="divide-y divide-line">
          {picksMoved.length === 0 && <li className="py-3 text-callout text-muted">Every team owns its own picks.</li>}
          {plan.picks
            .filter((p) => p.owner !== p.originalTeam || p.needsReview)
            .map((p) => (
              <li key={`${p.season}-${p.round}-${p.originalTeam}`} className="flex min-h-14 items-start gap-2 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout font-semibold text-ink">
                    {p.season} Round {p.round} → {teamName.get(p.owner)}
                  </span>
                  <span className="block truncate text-footnote text-muted">{teamName.get(p.originalTeam)}&apos;s pick</span>
                  {p.note && <span className="mt-0.5 block text-footnote text-muted">{p.note}</span>}
                </span>
                {p.conditional ? (
                  <Badge variant="status" tone="warn" className="shrink-0">
                    Conditional
                  </Badge>
                ) : p.status === "from-trade-log" ? (
                  <Badge variant="status" tone="warn" className="shrink-0">
                    Trade Log
                  </Badge>
                ) : (
                  <Badge variant="status" tone="win" className="shrink-0">
                    Confirmed
                  </Badge>
                )}
              </li>
            ))}
        </ul>
      </Panel>

      {/* trade history */}
      <Panel variant="bar" title="Trade History" subtitle={`${plan.trades.length} trades · read-only, marked imported`}>
        <div className="divide-y divide-line">
          {[...new Set(plan.trades.map((t) => t.section))].map((sec) => {
            const lines = plan.trades.filter((t) => t.section === sec);
            return (
              <Collapsible key={sec} summary={sec || "Trades"} meta={`${lines.length}`}>
                <ul className="space-y-1.5 text-footnote text-ink">
                  {lines.map((l, i) => (
                    <li key={i}>{l.text}</li>
                  ))}
                </ul>
              </Collapsible>
            );
          })}
        </div>
      </Panel>

      {/* waiver budget + waiver order */}
      <Panel
        variant="bar"
        title="Waiver Budget and Waiver Order"
        subtitle={`${money(plan.fab.budget)} budget per team · leave a team's budget blank when you don't know it`}
        info={
          <p>
            Remaining waiver budget this season per team: leave it blank when you don&apos;t know it yet. The app then shows &quot;—&quot; and holds bids at $0 until a commissioner sets it on the accuracy
            report. Waiver priority defaults to reverse standings (worst record first, then fewer points) with the file&apos;s known values kept. This order holds for the rest of the imported week; the
            weekly reset by record starts with the next week&apos;s first waiver run. {plan.fab.note}
          </p>
        }
      >
        <ul className="divide-y divide-line">
          {plan.teams.map((t) => {
            const budget = res.fab[t.key];
            return (
              <li key={t.key} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1.5 py-2">
                <span className="min-w-0 basis-full truncate text-headline text-ink sm:basis-0 sm:flex-1">{t.teamName}</span>
                <label className="flex items-center gap-1.5 text-footnote text-muted">
                  Waiver Budget $
                  <input
                    className="input h-9 w-16 px-2 text-right"
                    inputMode="numeric"
                    value={budget === null || budget === undefined ? "" : String(budget)}
                    placeholder="—"
                    aria-label={`Remaining waiver budget for ${t.teamName}`}
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^0-9]/g, "");
                      setRes((r) => ({ ...r, fab: { ...r.fab, [t.key]: v === "" ? null : Number(v) } }));
                    }}
                  />
                </label>
                <label className="flex items-center gap-1.5 text-footnote text-muted">
                  Waiver Order #
                  <input
                    className="input h-9 w-12 px-2 text-right"
                    inputMode="numeric"
                    value={res.waiver[t.key] ?? ""}
                    placeholder="—"
                    aria-label={`Waiver priority for ${t.teamName}`}
                    aria-invalid={res.waiver[t.key] === undefined || res.waiver[t.key]! < 1 || res.waiver[t.key]! > plan.teams.length}
                    onChange={(e) => {
                      // an empty field is unset (the blocker list asks for a number), never 0
                      const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
                      setRes((r) => {
                        const waiver = { ...r.waiver };
                        if (v === "") delete waiver[t.key];
                        else waiver[t.key] = Number(v);
                        return { ...r, waiver };
                      });
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </Panel>

      {/* settings */}
      <Panel
        variant="bar"
        title="Settings"
        subtitle="CTE rules preset"
        info={<p>The league starts with the CTE rules preset: roster, scoring, cap, contracts, waivers, trades, playoffs and the rookie draft as set up on the old site. Commissioners can change any of it later in Settings.</p>}
      >
        <dl className="divide-y divide-line">
          {plan.settingsLines.map((l) => (
            <div key={l.label} className="flex min-h-12 items-baseline justify-between gap-4 py-3">
              <dt className="shrink-0 text-callout text-ink">{l.label}</dt>
              <dd className="min-w-0 text-right text-callout text-muted">{l.value}</dd>
            </div>
          ))}
        </dl>
        {source && <p className="py-2 text-footnote text-muted">Source: {source}</p>}
      </Panel>

      <StickyActionBar label="Import actions">
        <span className="mr-auto hidden text-footnote text-muted sm:inline">{blockers.length ? `${blockers.length} to resolve` : "Ready"}</span>
        <button type="button" className={buttonClass("secondary", "md")} disabled={pending} onClick={save}>
          Save Review
        </button>
        <button type="button" className={buttonClass("primary", "md")} disabled={pending || blockers.length > 0} onClick={doImport}>
          {pending && <Loader2 size={14} className="animate-spin" />}
          Import League
        </button>
      </StickyActionBar>
    </div>
  );
}

function PlayerCheck({
  row,
  team,
  value,
  chosen,
  onChange,
}: {
  row: RosterRowPlan;
  team: string;
  value: string | null;
  chosen: MatchCandidate | null;
  onChange: (rowId: string, v: string | null, info?: MatchCandidate) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<MatchCandidate[] | null>(null);
  const [searching, start] = useTransition();
  const g = GRADE[row.match.grade]!;
  const current = value ?? (row.match.grade === "NEEDS_YOU" ? "" : row.match.playerId ?? "");
  const options = [...row.match.candidates];
  if (chosen && !options.some((o) => o.id === chosen.id)) options.unshift(chosen);
  const resolved = current === SKIP ? "Left off the roster" : current ? options.find((o) => o.id === current) : null;
  return (
    <li className="py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline text-ink">
            {row.cbsName}{" "}
            <span className="font-normal text-muted">
              {row.pos} · {row.nflTeam ?? "FA"}
            </span>
          </p>
          <p className="truncate text-footnote text-muted">
            {team} · {SECTION_WORD[row.section] ?? row.section} · {money(row.salary)}
          </p>
        </div>
        {value === SKIP ? (
          <Badge variant="status" tone="faint" className="shrink-0">
            Left Off
          </Badge>
        ) : value ? (
          <Badge variant="status" tone="win" className="shrink-0">
            Chosen
          </Badge>
        ) : (
          <Badge variant="status" tone={g.tone} className="shrink-0">
            {g.label}
          </Badge>
        )}
      </div>
      <p className="mt-1 text-footnote text-muted">{row.match.method}</p>
      <select
        className="input mt-2"
        value={current}
        aria-label={`Match for ${row.cbsName}`}
        onChange={(e) => {
          const v = e.target.value;
          const info = options.find((o) => o.id === v);
          onChange(row.id, v === "" ? null : v, info);
        }}
      >
        <option value="">{row.match.grade === "NEEDS_YOU" ? "Choose a player…" : "Use the automatic match"}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.fullName} · {o.position} · {o.team ?? "FA"}
          </option>
        ))}
        <option value={SKIP}>Leave him off the roster</option>
      </select>
      {typeof resolved === "object" && resolved && (
        <p className="mt-1 text-footnote text-muted">
          Imports as {resolved.fullName} ({resolved.position}, {resolved.team ?? "FA"}).
        </p>
      )}
      <details className="mt-1.5">
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-footnote font-semibold text-accent [&::-webkit-details-marker]:hidden">Search Another Player</summary>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setResults(await searchPlayersAction(q)));
          }}
        >
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or player id" aria-label="Search players" />
          <button type="submit" className={buttonClass("secondary", "md")} disabled={searching || q.trim().length < 2} aria-label="Search">
            {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          </button>
        </form>
        {results && (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-tile bg-sunken">
            {results.length === 0 && <li className="px-3 py-2 text-footnote text-muted">No players found.</li>}
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-callout transition-colors duration-press active:bg-pressed"
                  onClick={() => {
                    onChange(row.id, p.id, p);
                    setResults(null);
                  }}
                >
                  <span className="truncate">{p.fullName}</span>
                  <span className="shrink-0 text-footnote text-muted">
                    {p.position} · {p.team ?? "FA"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

function TeamRoster({ rows, summary, chosen }: { rows: ReturnType<typeof resolveRows>; summary: ReturnType<typeof rosterSummaries>[number]; chosen: Record<string, MatchCandidate> }) {
  const slotOf = new Map(summary.lineup.assignments.map((a) => [a.rowId, a.slot]));
  const order = { ACTIVE: 0, BENCH: 1, IR: 2 } as const;
  const sorted = [...rows].sort((a, b) => order[a.section] - order[b.section]);
  return (
    <div className="mb-3 rounded-tile bg-sunken px-4 py-2">
      {summary.warnings.map((w) => (
        <p key={w} className="py-1 text-footnote text-warn">
          {w}
        </p>
      ))}
      <ul className="divide-y divide-line">
        {sorted.map((r) => {
          const p = r.playerId ? chosen[r.id] : null;
          const slot = r.section === "ACTIVE" ? (slotOf.get(r.id) ?? "BN") : r.section === "IR" ? "IR" : "BN";
          return (
            <li key={r.id} className="flex min-h-11 items-center gap-2 py-1.5 text-footnote">
              <SlotPill slot={slot} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate font-semibold", r.skipped || !r.playerId ? "text-loss line-through" : "text-ink")}>{r.cbsName}</span>
                <span className="block truncate text-footnote text-muted">
                  {p && p.fullName !== r.cbsName ? `as ${p.fullName} · ` : ""}
                  {r.pos} · {r.nflTeam ?? "FA"}
                  {r.extended ? " · extended" : ""}
                </span>
              </span>
              <span className="numeral shrink-0 text-right">
                {money(r.salary)} <span className="text-muted">· {r.contractYears ?? "?"}y</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
