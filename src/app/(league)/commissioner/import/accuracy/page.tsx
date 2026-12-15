// Import Accuracy — does the app match the league file? Kicker (season · Imported) + title + sub-line + CommishNav →
// a warning while the league's week is pinned (it names Follow the NFL under League Week on Season) → the KPI strip
// (records, rosters, picks, budgets not set; each jumps to its section) → Standings (W–L–T exact, PF / PA within 0.6)
// → Rosters (players and salary) → Picks to Confirm → Remaining Waiver Budget (teams whose budget isn't set) → the
// invite links.
import Link from "next/link";
import { AlertTriangle, Check } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Alert, Badge, ButtonLink, EmptyState, PageHeader, Panel, SummaryStrip, TeamName } from "@/components/ui/core";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { FabSetter, PickReview } from "@/components/import/import-tools";
import { InviteLinksPanel } from "@/components/import/invite-links";
import { accuracyReport } from "@/lib/import/server";
import { cn, record } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/import/accuracy"];
export const metadata = { title: PAGE.title };

const rec = (r: { w: number; l: number; t: number }) => record(r.w, r.l, r.t);
const Ok = ({ ok }: { ok: boolean }) => (ok ? <Check size={16} className="ml-auto text-win" aria-label="Matches" /> : <AlertTriangle size={16} className="ml-auto text-loss" aria-label="Differs" />);

export default async function AccuracyPage() {
  const ctx = await requireCommissioner();
  const report = await accuracyReport(ctx.league.id, ctx.settings);
  const nav = <CommishNav active="/commissioner/import" />;
  if (!report) {
    return (
      <div>
        <PageHeader kicker="Commissioner" title={PAGE.title} shortTitle={PAGE.short} nav={nav} />
        <EmptyState title="This League Wasn't Imported">
          The accuracy report compares an imported league with its league file.{" "}
          <Link className="link" href="/commissioner/import">
            Import a League
          </Link>
        </EmptyState>
      </div>
    );
  }
  const budget = ctx.settings.waivers.faabBudget;
  const teams = await db.team.findMany({ where: { leagueId: ctx.league.id }, select: { id: true, name: true, faabBalance: true, faabUnknown: true }, orderBy: { name: "asc" } });
  const standOk = report.standings.filter((s) => s.recordOk && s.pointsOk).length;
  const rosterOk = report.rosters.filter((r) => r.ok).length;
  const unset = report.fabUnknown.length;
  const pickRows = await db.draftPick.findMany({ where: { id: { in: report.picks.map((p) => p.id) } }, select: { id: true, ownerTeamId: true, originalTeamId: true } });
  const ownerOf = new Map(pickRows.map((p) => [p.id, p.ownerTeamId]));
  const originalOf = new Map(pickRows.map((p) => [p.id, p.originalTeamId]));
  return (
    <div>
      <PageHeader
        kicker={`${ctx.season} · Imported`}
        title={PAGE.title}
        shortTitle={PAGE.short}
        subtitle="This league against the league file"
        nav={nav}
        actions={
          <ButtonLink href={`/commissioner/import/${report.run.id}`} variant="secondary">
            Import Details
          </ButtonLink>
        }
      />
      <div className="space-y-8">
        {ctx.league.weekOverride ? (
          <Alert tone="warn" icon>
            This league is pinned to Week {ctx.league.weekOverride}
            {ctx.nfl.season === ctx.season ? ` while the NFL is in Week ${ctx.nfl.week}` : ""}: it won&apos;t move to the next week on its own. Once it should follow the NFL calendar, press Follow the NFL under
            League Week on{" "}
            <Link href="/commissioner/season#week" className="link">
              Season
            </Link>
            .
          </Alert>
        ) : null}
        <SummaryStrip
          items={[
            { label: "Records", value: `${standOk}/${report.standings.length}`, sub: "match", tone: standOk === report.standings.length ? "good" : "bad", href: "#standings", title: "Team records and points that match the league file" },
            { label: "Rosters", value: `${rosterOk}/${report.rosters.length}`, sub: "match", tone: rosterOk === report.rosters.length ? "good" : "bad", href: "#rosters", title: "Rosters whose players and salary match the league file" },
            { label: "Picks", value: report.picks.length, sub: "to check", tone: report.picks.length ? "bad" : "good", href: "#picks" },
            // "Waiver Budget" is wider than a quarter of a phone row: "Budgets" below sm (the full words are its tooltip)
            { label: "Waiver Budget", shortLabel: "Budgets", value: unset, sub: "not set", tone: unset ? "bad" : "good", href: "#fab", title: "Teams whose remaining waiver budget isn't set" },
          ]}
        />

        <Panel
          variant="bar"
          id="standings"
          title="Standings"
          subtitle="W–L–T exact · PF / PA within 0.6"
          info={<p>The app works out the standings from the imported game scores. Records must equal the file exactly; points for (PF) and against (PA) can differ by up to 0.6 because the old site shows one decimal.</p>}
        >
          <div className="-mx-4 overflow-x-auto md:mx-0">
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
                  <th className="num">
                    <span aria-hidden>✓</span>
                    <span className="sr-only">Matches</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.standings.map((s) => (
                  <tr key={s.teamId}>
                    <td>
                      <TeamName team={{ id: s.teamId, name: s.name }} wrap />
                      {/* phones hide the points columns: a row that differs spells out the file's points under the team */}
                      {!s.pointsOk && s.cbs && (
                        <span className="block text-footnote text-muted sm:hidden">
                          File {s.cbs.pf.toFixed(1)} PF · {s.cbs.pa.toFixed(1)} PA · app {s.app.pa.toFixed(1)} PA
                        </span>
                      )}
                    </td>
                    <td className={cn("num whitespace-nowrap", !s.recordOk && "text-loss")}>{rec(s.app)}</td>
                    <td className="num whitespace-nowrap">{s.cbs ? rec(s.cbs) : <span className="text-muted">—</span>}</td>
                    <td className={cn("num", !s.pointsOk && "text-loss")}>{s.app.pf.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.cbs?.pf.toFixed(1) ?? <span className="text-muted">—</span>}</td>
                    <td className="num hidden sm:table-cell">{s.app.pa.toFixed(1)}</td>
                    <td className="num hidden sm:table-cell">{s.cbs?.pa.toFixed(1) ?? <span className="text-muted">—</span>}</td>
                    <td className="num">
                      <Ok ok={s.recordOk && s.pointsOk} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          variant="bar"
          id="rosters"
          title="Rosters"
          subtitle="Players and salary against the league file"
          info={<p>Counts and salary totals of each roster now, against the roster export in the file. Moves made since the import show up here as differences.</p>}
        >
          <ul className="divide-y divide-line">
            {report.rosters.map((r) => (
              <li key={r.key} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  {/* a file team that matched no team here has no id: its name alone */}
                  <TeamName team={{ id: r.teamId || null, name: r.name }} className="block truncate text-headline text-ink" />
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
        </Panel>

        <Panel variant="bar" id="picks" title="Picks to Confirm" subtitle={report.picks.length ? `${report.picks.length} conditional or from the trade log` : "Every pick owner is confirmed"}>
          {report.picksUnresolved.length > 0 && (
            <Alert tone="warn" icon className="my-3">
              <p className="font-semibold">Not settled in the league file</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {report.picksUnresolved.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </Alert>
          )}
          {report.picks.length > 0 && (
            <ul className="divide-y divide-line">
              {report.picks.map((p) => (
                <li key={p.id} className="space-y-2 py-3">
                  <div className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-headline text-ink">
                        {p.season} Round {p.round} · <TeamName team={{ id: originalOf.get(p.id) ?? null, name: p.originalTeam }} wrap />
                        &apos;s
                      </span>
                      <span className="block text-footnote text-muted">
                        Owner now: <TeamName team={{ id: ownerOf.get(p.id) ?? null, name: p.owner }} wrap className="font-medium" />
                      </span>
                    </span>
                    <Badge variant="status" tone="warn">
                      {p.conditional ? "Conditional" : "Trade Log"}
                    </Badge>
                  </div>
                  {p.note && <p className="text-footnote text-ink">{p.note}</p>}
                  <PickReview pickId={p.id} ownerId={ownerOf.get(p.id) ?? ""} teams={teams.map((t) => ({ id: t.id, name: t.name }))} note={p.note} conditional={p.conditional} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          variant="bar"
          id="fab"
          title="Remaining Waiver Budget"
          subtitle={unset ? `${unset} ${unset === 1 ? "team" : "teams"} not set: ${unset === 1 ? "it shows" : "they show"} "—"` : "Set for every team"}
          info={
            <p>
              A team whose remaining waiver budget isn&apos;t set can only make $0 bids. Enter what it has left on the old site (at most the ${budget} budget): the difference goes to its waiver budget ledger as a
              commissioner move and the team is told. Each team is set once; after that, change its waiver budget in Commissioner › Rosters. Your own team needs a co-commissioner when the league requires it.
            </p>
          }
        >
          <ul className="divide-y divide-line">
            {[...teams]
              .sort((a, b) => Number(b.faabUnknown) - Number(a.faabUnknown) || a.name.localeCompare(b.name))
              .map((t) => (
                <li key={t.id} className="flex min-h-14 items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <TeamName team={t} className="block truncate text-headline text-ink" />
                    <span className="block truncate text-footnote text-muted">{t.faabUnknown ? "Not set" : `$${t.faabBalance} left`}</span>
                  </span>
                  {t.faabUnknown ? (
                    <FabSetter teamId={t.id} value={t.faabBalance} unknown max={budget} />
                  ) : (
                    <Badge variant="status" tone="win">
                      Set
                    </Badge>
                  )}
                </li>
              ))}
          </ul>
        </Panel>

        <InviteLinksPanel leagueId={ctx.league.id} id="invites" />
      </div>
    </div>
  );
}
