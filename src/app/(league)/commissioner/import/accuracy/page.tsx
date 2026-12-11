// Accuracy report for an imported league — "Does the app match CBS?": standings (W-L-T exact, PF / PA within 0.6)
// and roster counts / salary totals against the import file, the picks a commissioner still has to confirm, teams
// whose remaining FAB isn't set yet, and the invite links.
import Link from "next/link";
import { Check, TriangleAlert } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Alert, Badge, ButtonLink, EmptyState, PageHeader, Panel, SummaryStrip, TeamName } from "@/components/ui/core";
import { SectionHeader } from "@/components/ui/viz";
import { FabSetter, PickReview } from "@/components/import/import-tools";
import { InviteLinksPanel } from "@/components/import/invite-links";
import { accuracyReport } from "@/lib/import/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Import accuracy" };

const rec = (r: { w: number; l: number; t: number }) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`;
const Ok = ({ ok }: { ok: boolean }) => (ok ? <Check size={14} className="ml-auto text-win" aria-label="matches" /> : <TriangleAlert size={14} className="ml-auto text-loss" aria-label="differs" />);

export default async function AccuracyPage() {
  const ctx = await requireCommissioner();
  const report = await accuracyReport(ctx.league.id, ctx.settings);
  if (!report) {
    return (
      <div>
        <PageHeader title="Import accuracy" />
        <EmptyState title="This league wasn't imported">
          The accuracy report compares an imported league with its league file.{" "}
          <a className="link" href="/commissioner/import">
            Import a league
          </a>
        </EmptyState>
      </div>
    );
  }
  const teams = await db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, name: true, faabBalance: true, faabUnknown: true }, orderBy: { name: "asc" } });
  const standOk = report.standings.filter((s) => s.recordOk && s.pointsOk).length;
  const rosterOk = report.rosters.filter((r) => r.ok).length;
  const pickRows = await db.draftPick.findMany({ where: { id: { in: report.picks.map((p) => p.id) } }, select: { id: true, ownerTeamId: true, originalTeamId: true } });
  const ownerOf = new Map(pickRows.map((p) => [p.id, p.ownerTeamId]));
  const originalOf = new Map(pickRows.map((p) => [p.id, p.originalTeamId]));
  return (
    <div className="space-y-5">
      <PageHeader kicker={`${ctx.season} · imported`} title="Import accuracy" subtitle="This league against the league file" actions={<ButtonLink href={`/commissioner/import/${report.run.id}`} variant="secondary">Import details</ButtonLink>} />
      {ctx.league.weekOverride ? (
        <Alert tone="warn" icon>
          This league is pinned to Week {ctx.league.weekOverride}
          {ctx.nfl.season === ctx.season ? ` while the NFL is in Week ${ctx.nfl.week}` : ""}: it won&apos;t move to the next week on its own.{" "}
          <Link href="/commissioner/season" className="link">
            Unpin it in Season tools
          </Link>{" "}
          (Current fantasy week: Follow the NFL) once the league should follow the NFL calendar.
        </Alert>
      ) : null}
      <SummaryStrip
        items={[
          { label: "Records", value: `${standOk}/${report.standings.length}`, sub: "match the file", tone: standOk === report.standings.length ? "good" : "bad", href: "#standings" },
          { label: "Rosters", value: `${rosterOk}/${report.rosters.length}`, sub: "match the file", tone: rosterOk === report.rosters.length ? "good" : "bad", href: "#rosters" },
          { label: "Picks", value: report.picks.length, sub: "to check", tone: report.picks.length ? "bad" : "good", href: "#picks" },
          { label: "FAB", value: report.fabUnknown.length, sub: "not set", tone: report.fabUnknown.length ? "bad" : "good", href: "#fab" },
        ]}
      />

      <section id="standings">
        <SectionHeader title="Standings" sub="W-L-T exact · PF / PA within 0.6" info={<p>The app works out the standings from the imported game scores. Records must equal the file exactly; points can differ by up to 0.6 because the old site shows one decimal.</p>} />
        <div className="card scroll-thin overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Team</th>
                <th className="num">App</th>
                <th className="num">File</th>
                <th className="num">PF</th>
                <th className="num hidden sm:table-cell">File PF</th>
                <th className="num hidden sm:table-cell">PA</th>
                <th className="num hidden sm:table-cell">File PA</th>
                <th className="num">✓</th>
              </tr>
            </thead>
            <tbody>
              {report.standings.map((s) => (
                <tr key={s.teamId}>
                  <td className="max-w-[8.5rem] truncate sm:max-w-none">
                    <TeamName team={{ id: s.teamId, name: s.name }} wrap />
                  </td>
                  <td className={cn("num", !s.recordOk && "text-loss")}>{rec(s.app)}</td>
                  <td className="num">{s.cbs ? rec(s.cbs) : "—"}</td>
                  <td className={cn("num", !s.pointsOk && "text-loss")}>{s.app.pf.toFixed(1)}</td>
                  <td className="num hidden sm:table-cell">{s.cbs?.pf.toFixed(1) ?? "—"}</td>
                  <td className="num hidden sm:table-cell">{s.app.pa.toFixed(1)}</td>
                  <td className="num hidden sm:table-cell">{s.cbs?.pa.toFixed(1) ?? "—"}</td>
                  <td className="num">
                    <Ok ok={s.recordOk && s.pointsOk} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="rosters">
        <SectionHeader title="Rosters" sub="Players and salary vs the league file" info={<p>Counts and salary totals of each roster now, against the roster export in the file. Moves made since the import show up here as differences.</p>} />
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {report.rosters.map((r) => (
            <li key={r.key} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                {/* a file team that matched no team here has no id: its name alone */}
                <TeamName team={{ id: r.teamId || null, name: r.name }} className="block truncate text-headline leading-5 text-ink sm:text-sm" />
                <span className="block truncate text-footnote text-muted">
                  {r.app.total} players ({r.app.ir} IR) · file {r.cbs.total} ({r.cbs.ir} IR)
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={cn("numeral block text-headline", r.app.salary === r.cbs.salary ? "text-ink" : "text-loss")}>${r.app.salary}</span>
                <span className="block text-footnote text-muted">File ${r.cbs.salary}</span>
              </span>
              <span className="w-4 shrink-0">
                <Ok ok={r.ok} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section id="picks">
        <SectionHeader title="Picks to confirm" sub={report.picks.length ? `${report.picks.length} conditional or from the trade log` : "Every pick owner is confirmed"} />
        {report.picksUnresolved.length > 0 && (
          <Alert tone="warn" icon className="mb-2">
            <p className="font-semibold">Not settled in the league file</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {report.picksUnresolved.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          </Alert>
        )}
        {report.picks.length > 0 && (
          <ul className="card divide-y divide-line/70 overflow-hidden">
            {report.picks.map((p) => (
              <li key={p.id} className="space-y-2 px-4 py-3">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-headline leading-5 text-ink sm:text-sm">
                      {p.season} round {p.round} · <TeamName team={{ id: originalOf.get(p.id) ?? null, name: p.originalTeam }} wrap />
                      &apos;s
                    </span>
                    <span className="block text-footnote text-muted">
                      Owner now: <TeamName team={{ id: ownerOf.get(p.id) ?? null, name: p.owner }} wrap className="font-medium" />
                    </span>
                  </span>
                  {p.conditional ? <Badge tone="amber">Conditional</Badge> : <Badge tone="amber">Trade log</Badge>}
                </div>
                {p.note && <p className="text-footnote leading-[18px] text-ink/85">{p.note}</p>}
                <PickReview pickId={p.id} ownerId={ownerOf.get(p.id) ?? ""} teams={teams.map((t) => ({ id: t.id, name: t.name }))} note={p.note} conditional={p.conditional} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="fab">
        <SectionHeader title="Remaining FAB" sub={report.fabUnknown.length ? `${report.fabUnknown.length} teams not set: they show "—"` : "Set for every team"} info={<p>A team whose remaining FAB isn&apos;t set can only make $0 bids. Enter what it has left on the old site (at most the ${ctx.settings.waivers.faabBudget} budget): the difference goes to its FAB ledger as a commissioner move and the team is told. Each team is set once; after that, change FAB in Commissioner › Rosters. Your own team needs a co-commissioner when the league requires it.</p>} />
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {[...teams]
            .sort((a, b) => Number(b.faabUnknown) - Number(a.faabUnknown) || a.name.localeCompare(b.name))
            .map((t) => (
              <li key={t.id} className="flex min-h-[52px] items-center gap-2 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <TeamName team={t} className="block truncate text-headline leading-5 text-ink sm:text-sm" />
                  <span className="block truncate text-footnote text-muted">{t.faabUnknown ? "Not set" : `$${t.faabBalance} left`}</span>
                </span>
                {t.faabUnknown ? <FabSetter teamId={t.id} value={t.faabBalance} unknown max={ctx.settings.waivers.faabBudget} /> : <Badge tone="green">Set</Badge>}
              </li>
            ))}
        </ul>
      </section>

      <InviteLinksPanel leagueId={ctx.league.id} id="invites" />
    </div>
  );
}
