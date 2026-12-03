"use client";
// The league import's dry-run review (/commissioner/import/[id]): everything the import will create, with a control
// for each thing the commissioner must resolve or confirm — player matches, their own team, remaining FAB, waiver
// order, the standings check. Blockers are recomputed live from the pure planner (@/lib/import/plan); "Import league"
// re-validates on the server.
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, Loader2, Search, TriangleAlert } from "lucide-react";
import { Alert, Badge, buttonClass, Panel, StickyActionBar, SummaryStrip } from "@/components/ui/core";
import { Collapsible, SectionHeader, StatRow } from "@/components/ui/viz";
import { cn } from "@/lib/utils";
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

const GRADE: Record<string, { label: string; tone: "green" | "amber" | "red" }> = {
  SURE: { label: "Sure", tone: "green" },
  PROBABLY: { label: "Probably", tone: "amber" },
  NEEDS_YOU: { label: "Needs you", tone: "red" },
};

const money = (n: number) => `$${Math.round(n)}`;
const rec = (r: { w: number; l: number; t: number }) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`;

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
    <div className="space-y-5">
      <SummaryStrip
        items={[
          { label: "Teams", value: plan.teams.length, sub: `${plan.settings.general.divisions.length} divisions` },
          { label: "Players", value: plan.rows.length, sub: toCheck.length ? `${toCheck.length} to check` : "all matched", tone: needs.length ? "bad" : undefined },
          { label: "Records", value: `${plan.standings.length - badStandings.length}/${plan.standings.length}`, sub: "match the file", tone: badStandings.length ? "bad" : "good", title: "Standings (W-L-T, PF, PA) that match the file" },
          { label: "Picks", value: plan.picks.length, sub: `${picksReview.length} to check` },
        ]}
      />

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

      {/* who is the importing user */}
      <Panel
        title="Which team is yours?"
        subtitle={`${actorEmail} manages it and becomes the commissioner`}
        info={
          <p>
            The account you&apos;re signed in with ({actorEmail}) becomes this team&apos;s manager and the league&apos;s commissioner, and this team gets no invite link. Every other team gets one; the
            file&apos;s other commissioners join as co-commissioners. Import with your own account, never a shared or demo one.
          </p>
        }
      >
        <select className="input" value={res.myTeamKey ?? ""} onChange={(e) => setRes((r) => ({ ...r, myTeamKey: e.target.value || null }))} aria-label="Your team">
          <option value="">Choose your team…</option>
          {plan.teams.map((t) => (
            <option key={t.key} value={t.key}>
              {t.teamName} ({t.ownerFirstName})
            </option>
          ))}
        </select>
      </Panel>

      {/* players to check */}
      <section>
        <SectionHeader
          title="Players to check"
          sub={`${plan.matchCounts.sure} sure · ${plan.matchCounts.dst} defenses · ${plan.matchCounts.probably} probably · ${plan.matchCounts.needsYou} need you`}
          info={
            <p>
              Each player in the file is matched to our player list by name (accents, punctuation and Jr/Sr/II-IV ignored, common nicknames allowed), position and NFL team. Sure = all three match. Probably = a
              close match (team changed, last name only, or a two-way player). Needs you = no safe match. Defenses match by NFL team.
            </p>
          }
        />
        {toCheck.length ? (
          <ul className="card divide-y divide-line/70 overflow-hidden">
            {toCheck.map((r) => (
              <PlayerCheck key={r.id} row={r} team={teamName.get(r.teamKey) ?? r.teamKey} value={res.players[r.id] ?? null} chosen={chosen[r.id] ?? null} onChange={setPlayer} />
            ))}
          </ul>
        ) : (
          <p className="card px-4 py-3 text-sm text-muted">Every player matched exactly.</p>
        )}
      </section>

      {/* teams + rosters */}
      <section>
        <SectionHeader title="Teams and rosters" sub={`${plan.teams.length} teams · tap one for its roster`} />
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="eyebrow mb-1.5 px-1">{g.label}</p>
              <ul className="card divide-y divide-line/70 overflow-hidden">
                {g.teams.map((t) => {
                  const s = summaries.find((x) => x.key === t.key)!;
                  const salaryOk = Math.round(s.bundleSalary) === s.importSalary;
                  return (
                    <li key={t.key}>
                      <details className="group">
                        <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate text-headline leading-5 sm:text-sm", t.key === res.myTeamKey ? "text-brand-600 dark:text-brand-400" : "text-ink")}>
                              {t.teamName}
                              {t.commissioner && (
                                <Badge tone="brand" className="ml-1.5 align-middle">
                                  {t.key === res.myTeamKey ? "Commish" : "Co-commish"}
                                </Badge>
                              )}
                            </span>
                            <span className="block truncate text-footnote text-muted">
                              {t.key === res.myTeamKey ? "You" : `Manager to invite: ${t.ownerFirstName}`} · {s.counts.active} active · {s.counts.bench} bench · {s.counts.ir} IR
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className={cn("numeral block text-headline", salaryOk ? "text-ink" : "text-loss")}>{money(s.importSalary)}</span>
                            <span className="block text-footnote text-muted">{salaryOk ? "= file" : `File ${money(s.bundleSalary)}`}</span>
                          </span>
                          <ChevronDown size={16} className="shrink-0 text-faint transition-transform group-open:rotate-180" aria-hidden />
                        </summary>
                        <TeamRoster rows={resolved.filter((r) => r.teamKey === t.key)} summary={s} chosen={chosen} />
                      </details>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* standings */}
      <section>
        <SectionHeader
          title="Standings check"
          sub={badStandings.length ? `${badStandings.length} differ from the file` : `All ${plan.standings.length} teams match the file`}
          info={<p>Records and points worked out from the imported Week 1-{plan.schedule.finalWeeks.at(-1) ?? "?"} scores, against each team&apos;s standings in the file. W-L-T must match exactly; points for and against within 0.6 (the old site shows one decimal).</p>}
        />
        <div className="card overflow-x-auto scroll-thin">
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
                <th className="num">✓</th>
              </tr>
            </thead>
            <tbody>
              {plan.standings.map((s) => {
                const ok = s.recordOk && s.pointsOk;
                return (
                  <tr key={s.key}>
                    <td className="max-w-[9rem] truncate sm:max-w-none">{teamName.get(s.key)}</td>
                    <td className={cn("num", !s.recordOk && "text-loss")}>{rec(s.computed)}</td>
                    <td className="num hidden sm:table-cell">{s.bundle ? rec(s.bundle) : "—"}</td>
                    <td className={cn("num", !s.pointsOk && "text-loss")}>{s.computed.pf.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.bundle?.pf.toFixed(1) ?? "—"}</td>
                    <td className="num hidden sm:table-cell">{s.computed.pa.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.bundle?.pa.toFixed(1) ?? "—"}</td>
                    <td className="num">{ok ? <Check size={14} className="ml-auto text-win" aria-label="matches" /> : <TriangleAlert size={14} className="ml-auto text-loss" aria-label="differs" />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {badStandings.length > 0 && (
          <label className="mt-2 flex items-center gap-2 text-callout">
            <input type="checkbox" checked={!!res.acceptStandings} onChange={(e) => setRes((r) => ({ ...r, acceptStandings: e.target.checked }))} /> I&apos;ve checked these differences: import anyway
          </label>
        )}
      </section>

      {/* schedule */}
      <Panel title="Schedule" subtitle={`${plan.schedule.finalGames} final games · ${plan.schedule.upcomingGames} upcoming`}>
        <div className="divide-y divide-line/70">
          <StatRow label="Final (scores locked)" value={plan.schedule.finalWeeks.length ? `Weeks ${plan.schedule.finalWeeks[0]}-${plan.schedule.finalWeeks.at(-1)}` : "—"} sub="Stored scores from the file; live scoring never changes them" />
          <StatRow label="Scheduled" value={plan.schedule.upcomingWeeks.length ? `Weeks ${plan.schedule.upcomingWeeks.join(", ")}` : "—"} sub="This week's lineups come from the roster export" />
          <StatRow label="Playoffs" value={plan.schedule.playoffWeeks.length ? `Weeks ${plan.schedule.playoffWeeks[0]}-${plan.schedule.playoffWeeks.at(-1)}` : "—"} sub="Seeded by the app after the regular season" />
          <StatRow
            label="Current week"
            value={`Week ${plan.league.currentWeek}`}
            sub={weekPinned ? `The NFL feed says ${nflWeek.season} Week ${nflWeek.week}: the league is pinned to Week ${plan.league.currentWeek} (unpin in Season tools)` : "Matches the NFL week"}
            tone={weekPinned ? "bad" : undefined}
          />
        </div>
      </Panel>

      {/* picks */}
      <section>
        <SectionHeader
          title="Rookie picks"
          sub={`${plan.picks.length} picks · ${picksMoved.length} traded · ${picksReview.length} to confirm`}
          info={<p>Every team gets its own picks for each season and round; the file&apos;s owners replace them. Conditional picks and owners taken only from the trade log are marked to confirm: they show on the accuracy report after the import.</p>}
        />
        {plan.picksUnresolved.length > 0 && (
          <Alert tone="warn" icon className="mb-2">
            <p className="font-semibold">Not settled in the file</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {plan.picksUnresolved.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </Alert>
        )}
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {picksMoved.length === 0 && <li className="px-4 py-3 text-sm text-muted">Every team owns its own picks.</li>}
          {plan.picks
            .filter((p) => p.owner !== p.originalTeam || p.needsReview)
            .map((p) => (
              <li key={`${p.season}-${p.round}-${p.originalTeam}`} className={cn("px-4 py-2.5", p.needsReview && "bg-amber-400/[0.07]")}>
                <div className="flex items-start gap-2">
                  <span className="numeral w-16 shrink-0 pt-0.5 text-footnote font-semibold text-muted">
                    {p.season} R{p.round}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-footnote text-muted">{teamName.get(p.originalTeam)}&apos;s pick</span>
                    <span className="block truncate text-callout font-semibold text-ink">→ {teamName.get(p.owner)}</span>
                  </span>
                  {p.conditional ? <Badge tone="amber">Conditional</Badge> : p.status === "from-trade-log" ? <Badge tone="amber">Trade log</Badge> : <Badge tone="green">Confirmed</Badge>}
                </div>
                {p.note && <p className="mt-0.5 pl-[4.5rem] text-footnote leading-4 text-muted">{p.note}</p>}
              </li>
            ))}
        </ul>
      </section>

      {/* trade history */}
      <Panel title="Trade history" subtitle={`${plan.trades.length} trades · read-only, marked imported`} noPad>
        <div className="border-t border-line/70 px-4">
          {[...new Set(plan.trades.map((t) => t.section))].map((sec) => {
            const lines = plan.trades.filter((t) => t.section === sec);
            return (
              <Collapsible key={sec} summary={sec || "Trades"} meta={`${lines.length}`}>
                <ul className="space-y-1.5 pb-3 text-footnote text-ink/85">
                  {lines.map((l, i) => (
                    <li key={i}>{l.text}</li>
                  ))}
                </ul>
              </Collapsible>
            );
          })}
        </div>
      </Panel>

      {/* FAB + waivers */}
      <section>
        <SectionHeader
          title="FAB and waiver order"
          sub={`$${plan.fab.budget} budget · blank FAB = unknown`}
          info={
            <p>
              Remaining FAB this season per team: leave it blank when you don&apos;t know it yet — the app shows &quot;—&quot; and holds bids at $0 until a commissioner sets it on the accuracy report. Waiver
              priority defaults to reverse standings (worst record first, then fewer points) with the file&apos;s known values kept. This order holds for the rest of the imported week; the
              weekly reset by record starts with the next week&apos;s first waiver run. {plan.fab.note}
            </p>
          }
        />
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {plan.teams.map((t) => {
            const fab = res.fab[t.key];
            return (
              <li key={t.key} className="flex min-h-[52px] items-center gap-2 px-4 py-2">
                <span className="min-w-0 flex-1 truncate text-callout font-semibold text-ink">{t.teamName}</span>
                <label className="flex items-center gap-1 text-footnote text-muted">
                  FAB $
                  <input
                    className="input h-9 w-14 px-2 text-right"
                    inputMode="numeric"
                    value={fab === null || fab === undefined ? "" : String(fab)}
                    placeholder="—"
                    aria-label={`Remaining FAB for ${t.teamName}`}
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^0-9]/g, "");
                      setRes((r) => ({ ...r, fab: { ...r.fab, [t.key]: v === "" ? null : Number(v) } }));
                    }}
                  />
                </label>
                <label className="flex items-center gap-1 text-footnote text-muted">
                  #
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
      </section>

      {/* settings */}
      <Panel title="Settings" subtitle="CTE rules preset" info={<p>The league starts with the CTE rules preset: roster, scoring, cap, contracts, waivers, trades, playoffs and the rookie draft as set up on the old site. Commissioners can change any of it later in Settings.</p>}>
        <div className="divide-y divide-line/70">
          {plan.settingsLines.map((l) => (
            <StatRow key={l.label} label={l.label} value={<span className="whitespace-normal text-right text-footnote font-medium">{l.value}</span>} />
          ))}
        </div>
        {source && <p className="mt-2 text-footnote text-muted">Source: {source}</p>}
      </Panel>

      <StickyActionBar label="Import actions">
        <span className="mr-auto hidden text-footnote text-muted sm:inline">{blockers.length ? `${blockers.length} to resolve` : "Ready"}</span>
        <button type="button" className={buttonClass("secondary", "md")} disabled={pending} onClick={save}>
          Save review
        </button>
        <button type="button" className={buttonClass("primary", "md")} disabled={pending || blockers.length > 0} onClick={doImport}>
          {pending && <Loader2 size={14} className="animate-spin" />}
          Import league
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
    <li className="px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline leading-5 text-ink sm:text-sm">
            {row.cbsName} <span className="font-normal text-muted">{row.pos} · {row.nflTeam ?? "FA"}</span>
          </p>
          <p className="truncate text-footnote text-muted">
            {team} · {row.section.toLowerCase()} · {money(row.salary)}
          </p>
        </div>
        {value === SKIP ? <Badge tone="neutral">Left off</Badge> : value ? <Badge tone="green">Chosen</Badge> : <Badge tone={g.tone}>{g.label}</Badge>}
      </div>
      <p className="mt-1 text-footnote leading-4 text-muted">{row.match.method}</p>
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
      {typeof resolved === "object" && resolved && <p className="mt-1 text-footnote text-muted">Imports as {resolved.fullName} ({resolved.position}, {resolved.team ?? "FA"}).</p>}
      <details className="mt-1.5">
        <summary className="cursor-pointer text-footnote font-semibold text-brand-600 dark:text-brand-400">Search another player</summary>
        <form
          className="mt-2 flex gap-2"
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
          <ul className="mt-2 divide-y divide-line/70 rounded-lg ring-1 ring-line">
            {results.length === 0 && <li className="px-3 py-2 text-footnote text-muted">No players found.</li>}
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-callout hover:bg-sunken"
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
    <div className="bg-sunken px-4 py-2">
      {summary.warnings.map((w) => (
        <p key={w} className="py-1 text-footnote text-amber-800 dark:text-amber-300">
          {w}
        </p>
      ))}
      <ul className="divide-y divide-line/70">
        {sorted.map((r) => {
          const p = r.playerId ? chosen[r.id] : null;
          const slot = r.section === "ACTIVE" ? (slotOf.get(r.id) ?? "BN") : r.section === "IR" ? "IR" : "BN";
          return (
            <li key={r.id} className="flex min-h-11 items-center gap-2 py-1.5 text-footnote">
              <span className={cn("w-11 shrink-0 rounded px-1 py-0.5 text-center text-badge font-semibold", slot === "IR" ? "bg-loss/10 text-loss" : slot === "BN" ? "bg-ink/[0.06] text-muted" : "bg-brand-600/10 text-brand-700 dark:text-brand-300")}>
                {slot === "DEF" ? "DST" : slot}
              </span>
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
