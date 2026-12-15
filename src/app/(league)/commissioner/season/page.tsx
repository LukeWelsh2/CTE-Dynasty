// Commissioner › Season — "Set the league phase (and run the rollover when the season ends)". Title + CommishNav →
// the KPI trio (Phase · Week · Keepers) → League Phase (numbered steps with Done / Current / Next and the rollover
// line; the radio holds the pending choice) → League Week (the one pin control; Schedule points here) → Keeper Window
// (when keepers are on) → Roll Over (what changes, team by team, then the typed confirmation in a card) → Season Log.
// Phones: one column in that order; xl: League Week and the log sit in the rail beside the phase picker.
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { Alert, PageHeader, Panel, StatGrid, SummaryStrip, TeamLogo, TeamName } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { KeeperWindowForm, PhaseForm, RolloverForm } from "@/components/waivers/season-forms";
import { WeekOverrideForm } from "@/components/commissioner/schedule-tools";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { PHASES, PHASE_INFO, rolloverConfirmText, utcToZonedLocal, type Phase } from "@/lib/season/logic";
import { previewRollover } from "@/lib/season/rollover";
import { loadKeeperWindow, loadLeagueKeeperSummary } from "@/lib/keepers/data";
import { fmtDateTime, tzAbbrev } from "@/lib/waivers/format";
import { cn } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/season"];
export const metadata: Metadata = { title: PAGE.title };

/** Phase names in Title Case: PHASE_INFO's labels (one set of words with the phase actions' messages). */
const PHASE_TITLE: Record<Phase, string> = Object.fromEntries(PHASES.map((p) => [p, PHASE_INFO[p].label])) as Record<Phase, string>;
/** The KPI word: one short word that fits a third of a 360px row. */
const PHASE_WORD: Record<Phase, string> = { PRESEASON: "Preseason", REGULAR: "Regular", PLAYOFFS: "Playoffs", OFFSEASON: "Offseason", KEEPER: "Keeper" };
const NFL_SEASON_TYPE: Record<string, string> = { pre: "Preseason", regular: "Regular Season", post: "Postseason", off: "Offseason" };

const ACTION_LABEL: Record<string, string> = {
  "season.phase": "Phase changed",
  "season.week_override": "League week",
  "league.week_override": "League week",
  "season.rollover": "Season rollover",
  "keepers.window": "Keeper window",
  "keepers.lock": "Keepers locked",
  "keepers.designate": "Keeper designated",
  "keepers.undesignate": "Keeper removed",
  "keepers.clear": "Keepers cleared",
  "waivers.process_now": "Waivers processed",
};

function phaseName(v: unknown): string {
  return PHASE_TITLE[v as Phase] ?? String(v ?? "");
}

function auditText(action: string, d: Record<string, unknown>, tz: string): string {
  switch (action) {
    case "season.phase":
      return `${phaseName(d.from)} → ${phaseName(d.to)}`;
    case "season.week_override":
      return d.to ? `Pinned to Week ${d.to}` : "Following the NFL week";
    case "league.week_override":
      return typeof d.summary === "string" ? d.summary : d.to ? `Pinned to Week ${d.to}` : "Following the NFL calendar";
    case "season.rollover":
      return `${d.from} → ${d.to}: ${d.kept ?? 0} kept, ${d.released ?? 0} released${d.force ? " (forced)" : ""}`;
    case "keepers.window": {
      const a = (d.after ?? {}) as { windowOpens?: string | null; deadline?: string | null };
      return `Opens ${a.windowOpens ? fmtDateTime(a.windowOpens, tz) : "—"} · deadline ${a.deadline ? fmtDateTime(a.deadline, tz) : "—"}`;
    }
    case "keepers.lock":
      return `${d.locked ?? 0} keepers locked for ${d.season}`;
    case "keepers.designate":
    case "keepers.undesignate":
      return `${d.player ?? "Player"}${Array.isArray(d.overrides) && d.overrides.length ? ` (override: ${(d.overrides as string[]).join("; ")})` : ""}`;
    case "waivers.process_now":
      return `${d.awarded ?? 0} won · ${d.lost ?? 0} lost · ${d.invalid ?? 0} invalid`;
    default:
      return "";
  }
}

export default async function SeasonControlPage() {
  const ctx = await requireCommissioner();
  const { league, settings, nfl } = ctx;
  const tz = settings.general.timezone;
  const now = new Date();
  const [preview, window, keeperSummary, audits] = await Promise.all([
    previewRollover(league.id),
    loadKeeperWindow(league, settings, now),
    settings.keepers.enabled ? loadLeagueKeeperSummary(league.id, settings, league.season) : Promise.resolve([]),
    db.auditLog.findMany({
      where: { leagueId: league.id, OR: [{ action: { startsWith: "season." } }, { action: { startsWith: "keepers." } }, { action: "waivers.process_now" }, { action: "league.week_override" }] },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);
  const phase = league.phase as Phase;
  const step = PHASES.indexOf(phase);
  const confirmText = rolloverConfirmText(league.season + 1);
  const designatedTotal = keeperSummary.reduce((a, t) => a + t.view.rows.filter((r) => r.designated).length, 0);
  const teamsNoKeepers = keeperSummary.filter((t) => t.view.rows.some((r) => r.expiring && r.eligible) && !t.view.rows.some((r) => r.designated)).length;
  const keeperProblems = keeperSummary.filter((t) => t.view.check.errors.length > 0);

  const keeperStatus = window.status === "OPEN" ? "Open" : window.status === "LOCKED" ? "Locked" : window.status === "DISABLED" ? "Off" : "Closed";
  const phaseTitle = PHASE_TITLE[phase] ?? phase;
  const nflType = NFL_SEASON_TYPE[nfl.seasonType] ?? nfl.seasonType;
  const pinned = league.weekOverride !== null;

  const phasePanel = (
    <Panel variant="bar" id="phase" title="League Phase" info={<p>The phase controls lineups, waivers, trades and keepers. Each phase&apos;s effect is listed under its name. Pick a phase, then Set Phase.</p>}>
      <PhaseForm current={league.phase} phases={PHASES.map((p) => ({ key: p, label: PHASE_TITLE[p], description: PHASE_INFO[p].description }))} nextSeason={league.season + 1} />
    </Panel>
  );

  const weekPanel = (
    <Panel
      variant="bar"
      id="week"
      title="League Week"
      info={<p>Pin the league to a week (lineups, scoreboard and waivers all follow it) or let it follow the NFL calendar. The rollover clears a pin.</p>}
    >
      <div className="pb-1 pt-1">
        <WeekOverrideForm override={league.weekOverride} nflWeek={nfl.week} maxWeek={lastFantasyWeek(settings)} current={ctx.week} />
      </div>
    </Panel>
  );

  const keepersPanel = settings.keepers.enabled ? (
    <Panel
      variant="bar"
      id="keepers"
      title="Keeper Window"
      subtitle={`Keepers for ${league.season + 1}`}
      info={
        <p>
          The window is open while the league is in the Keeper Window phase, or between the opening time and the deadline. Reminders go out 7 days, 24 hours and 2 hours before the deadline; at the deadline every
          designation locks and the league is notified. Moving the deadline later re-opens locked designations.
        </p>
      }
    >
      <StatGrid
        cols={3}
        className="mb-4 mt-2"
        items={[
          { label: "Kept", value: designatedTotal, sub: "designated" },
          { label: "None Yet", value: teamsNoKeepers, sub: "teams" },
          { label: "Problems", value: keeperProblems.length, tone: keeperProblems.length ? "bad" : undefined, sub: "rule checks" },
        ]}
      />
      {keeperProblems.length > 0 && (
        <ul className="mb-4 divide-y divide-line border-y border-line">
          {keeperProblems.map((t) => (
            <li key={t.team.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-footnote">
              <TeamLogo team={t.team} size={24} />
              <Link href={`/team/keepers?team=${t.team.id}`} className="link font-semibold">
                <TeamName team={t.team} wrap />
              </Link>
              <span className="text-loss">{t.view.check.errors.join(" ")}</span>
            </li>
          ))}
        </ul>
      )}
      <KeeperWindowForm opens={utcToZonedLocal(settings.keepers.windowOpens, tz)} deadline={utcToZonedLocal(settings.keepers.deadline, tz)} tzLabel={tzAbbrev(tz)} canLock={window.status === "OPEN" || (window.status === "NOT_OPEN" && designatedTotal > 0)} />
    </Panel>
  ) : null;

  const rolloverPanel = (
    <Panel
      variant="bar"
      id="rollover"
      title={`Roll Over to ${preview.toSeason}`}
      subtitle="Starts the next league year, and it can't be undone."
      info={<p>Rollover moves every team into the next league year with the changes below. Type the confirmation text to run it.</p>}
    >
      <div className="space-y-4">
        {preview.resumable && <Alert tone="warn">A previous rollover finished the roster moves but not the draft picks or schedule. Run it again to finish.</Alert>}
        {preview.phaseProblem && !preview.resumable && (
          <Alert tone="warn" icon>
            {preview.phaseProblem}
          </Alert>
        )}
        {settings.salaryCap.enabled && (settings.salaryCap.rolloverMode ?? "NONE") !== "NONE" && (
          <Alert tone="info">
            Unused cap room does not carry over. The cap rollover setting (
            {settings.salaryCap.rolloverMode === "FULL_UNUSED" ? "all unused room" : `${settings.salaryCap.rolloverPercent}% of unused room`}) isn&apos;t applied because the league has one cap for every team —
            every team starts {preview.toSeason} with the same ${preview.capNext} cap.
          </Alert>
        )}
        <StatGrid
          cols={4}
          className="pt-2"
          items={[
            { label: "Kept", value: preview.totals.kept, sub: "keepers" },
            { label: "Released", value: preview.totals.released, tone: preview.totals.released ? "bad" : undefined, sub: "contracts" },
            { label: "Rolling", value: preview.totals.rolled, sub: "contracts" },
            { label: "Promoted", value: preview.totals.promoted, sub: "from taxi" },
          ]}
        />
        <dl className="divide-y divide-line border-y border-line">
          <Line label="Season">
            {preview.fromSeason} → {preview.toSeason} · phase becomes Preseason, week pin cleared
          </Line>
          {settings.salaryCap.enabled && (
            <Line label="Salary Cap">
              ${preview.capNow} → ${preview.capNext}
              {settings.salaryCap.annualCapIncrease ? <span className="text-muted"> (+${settings.salaryCap.annualCapIncrease} growth)</span> : null}
            </Line>
          )}
          {settings.contracts.enabled && (
            <Line label="Contracts">
              1 year off every contract{settings.contracts.annualRaisePercent ? `, ${settings.contracts.annualRaisePercent}% raise` : ""}; expiring players {settings.keepers.enabled ? "kept only if designated" : "released"}
            </Line>
          )}
          <Line label="Waiver Budget">
            Reset to ${settings.waivers.faabBudget}
            {settings.waivers.faabRollover ? " + unused balance" : ""}
          </Line>
          <Line label="Waiver Order">Reverse {preview.fromSeason} standings</Line>
          <Line label="Draft Picks">
            {preview.pickSeasons[0]}–{preview.pickSeasons[preview.pickSeasons.length - 1]} for every team ({preview.picksToCreate} new)
          </Line>
          <Line label="Schedule">{preview.scheduleExists ? `${preview.toSeason} schedule already exists (kept)` : `${preview.scheduleWeeks}-week ${preview.toSeason} schedule generated`}</Line>
          <Line label="Clean-Up">
            {preview.pendingClaims} pending claim{preview.pendingClaims === 1 ? "" : "s"} cancelled · ${preview.expiredDeadMoney} expired dead money cleared
            {preview.missingTeamSeasons ? ` · ${preview.missingTeamSeasons} ${preview.fromSeason} history rows saved` : ""}
            {preview.voidDesignations ? ` · ${preview.voidDesignations} void designation${preview.voidDesignations === 1 ? "" : "s"}` : ""}
          </Line>
        </dl>

        {/* phones: one row per team, tap for who is kept / released / promoted, waiver budget and waiver priority */}
        <ul className="divide-y divide-line border-y border-line md:hidden">
          {preview.teams.map((t) => (
            <li key={t.team.id}>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                  <TeamLogo team={t.team} size={32} />
                  <span className="min-w-0 flex-1">
                    <TeamName team={t.team} title={t.team.name} className="block truncate text-headline text-ink" />
                    <span className="block truncate text-footnote text-muted">
                      {t.record} · {t.kept.length} kept · <span className={cn(t.released.length > 0 && "text-loss")}>{t.released.length} cut</span>
                    </span>
                  </span>
                  {settings.salaryCap.enabled && (
                    <span className="shrink-0 text-right">
                      <span className={cn("numeral block text-headline", t.payrollNext > preview.capNext ? "text-loss" : "text-ink")}>${t.payrollNext}</span>
                      <span className="block text-footnote text-muted">payroll</span>
                    </span>
                  )}
                  <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="mb-3 space-y-1.5 rounded-tile bg-sunken p-3 text-footnote">
                  <p>
                    <span className="eyebrow mr-1.5">Kept</span>
                    {t.kept.length ? t.kept.map((k) => `${k.name} ($${k.salary})`).join(", ") : <span className="text-muted">None</span>}
                  </p>
                  <p>
                    <span className="eyebrow mr-1.5">Released</span>
                    {t.released.length ? <span className="text-loss">{t.released.map((k) => `${k.name} ($${k.salary})`).join(", ")}</span> : <span className="text-muted">None</span>}
                  </p>
                  {t.promoted.length > 0 && (
                    <p>
                      <span className="eyebrow mr-1.5">From Taxi</span>
                      {t.promoted.join(", ")}
                    </p>
                  )}
                  <p>
                    <span className="eyebrow mr-1.5">Rolling</span>
                    {t.rolled} contracts
                  </p>
                  <p>
                    <span className="eyebrow mr-1.5">Waiver Budget</span>${t.faabNow} → <b>${t.faabNext.total}</b>
                  </p>
                  <p>
                    <span className="eyebrow mr-1.5">Waiver Priority</span>#{t.priorityNow} → <b>#{t.priorityNext}</b>
                  </p>
                </div>
              </details>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto border-y border-line md:block">
          <table className="tbl">
            <thead>
              <tr>
                <th>Team</th>
                <th className="num">Kept</th>
                <th className="num">Released</th>
                <th className="num">Rolling</th>
                {settings.salaryCap.enabled && <th className="num">{preview.toSeason} Payroll</th>}
                <th className="num">Waiver Budget</th>
                <th className="num">Priority</th>
              </tr>
            </thead>
            <tbody>
              {preview.teams.map((t) => (
                <tr key={t.team.id}>
                  <td>
                    <div className="flex min-w-0 items-center gap-2">
                      <TeamLogo team={t.team} size={24} />
                      <div className="min-w-0">
                        <TeamName team={t.team} className="block truncate font-semibold text-ink" />
                        <div className="text-footnote text-muted">{t.record}</div>
                      </div>
                    </div>
                    {(t.released.length > 0 || t.promoted.length > 0) && (
                      <details className="mt-1 text-footnote text-muted">
                        <summary className="inline-flex min-h-6 cursor-pointer select-none items-center font-semibold text-accent">Details</summary>
                        {t.kept.length > 0 && <p>Kept: {t.kept.map((k) => `${k.name} ($${k.salary})`).join(", ")}</p>}
                        {t.released.length > 0 && <p className="text-loss">Released: {t.released.map((k) => `${k.name} ($${k.salary})`).join(", ")}</p>}
                        {t.promoted.length > 0 && <p>Promoted from taxi: {t.promoted.join(", ")}</p>}
                      </details>
                    )}
                  </td>
                  <td className="num">{t.kept.length}</td>
                  <td className={cn("num", t.released.length > 0 && "text-loss")}>{t.released.length}</td>
                  <td className="num">{t.rolled}</td>
                  {settings.salaryCap.enabled && <td className={cn("num font-semibold", t.payrollNext > preview.capNext && "text-loss")}>${t.payrollNext}</td>}
                  <td className="num">
                    ${t.faabNow} → <b>${t.faabNext.total}</b>
                  </td>
                  <td className="num">
                    #{t.priorityNow} → <b>#{t.priorityNext}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card p-4">
          <RolloverForm toSeason={preview.toSeason} confirmText={confirmText} needsForce={!!preview.phaseProblem} resumable={preview.resumable} />
        </div>
      </div>
    </Panel>
  );

  const logPanel = (
    <Panel variant="bar" title="Season Log" info={<p>Phase changes, league-week pins, keeper actions, waiver runs and rollovers, newest first.</p>}>
      {audits.length ? (
        <ShowMore as="ul" initial={5} className="divide-y divide-line">
          {audits.map((a) => (
            <li key={a.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-callout font-semibold text-ink">{ACTION_LABEL[a.action] ?? a.action}</span>
                <span className="shrink-0 text-footnote text-muted">{fmtDateTime(a.createdAt, tz)}</span>
              </div>
              <div className="text-footnote text-muted">
                {auditText(a.action, (a.details ?? {}) as Record<string, unknown>, tz)}
                {a.actor ? ` · ${a.actor.name}` : " · automatic"}
              </div>
            </li>
          ))}
        </ShowMore>
      ) : (
        <p className="py-3 text-callout text-muted">No season actions yet.</p>
      )}
    </Panel>
  );

  return (
    <div>
      <PageHeader title={PAGE.title} kicker={`${league.season} League Year · NFL ${nfl.season} ${nflType}`} nav={<CommishNav active="/commissioner/season" />} />
      <SummaryStrip
        className="mb-8"
        items={[
          {
            label: "Phase",
            value: PHASE_WORD[phase] ?? phase,
            sub: step >= 0 ? `Step ${step + 1} of ${PHASES.length}` : undefined,
            href: "#phase",
            title: `${phaseTitle} · ${league.season} league year · NFL ${nfl.season} ${nflType}`,
          },
          { label: "Week", value: ctx.week, sub: pinned ? "Pinned" : "Follows the NFL", href: "#week", title: pinned ? `Pinned by the commissioner (the NFL is in Week ${nfl.week})` : `Following the NFL (Week ${nfl.week})` },
          {
            label: "Keepers",
            value: keeperStatus,
            sub: window.deadline ? fmtDateTime(window.deadline, tz).split(",")[0] : "No deadline",
            href: settings.keepers.enabled ? "#keepers" : undefined,
            title: window.deadline ? `Deadline ${fmtDateTime(window.deadline, tz)}` : "No deadline set",
          },
        ]}
      />

      {/* phones: one column in this order; xl: phase, keepers and rollover in the main column, week and log in the rail */}
      <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
          <div className="order-1 min-w-0">{phasePanel}</div>
          {keepersPanel && <div className="order-3 min-w-0">{keepersPanel}</div>}
          <div className="order-4 min-w-0">{rolloverPanel}</div>
        </div>
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
          <div className="order-2 min-w-0">{weekPanel}</div>
          <div className="order-5 min-w-0">{logPanel}</div>
        </div>
      </div>
    </div>
  );
}

/** A rollover line: label over value on phones, side by side from sm. */
function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="t-label text-muted sm:shrink-0">{label}</dt>
      <dd className="mt-0.5 min-w-0 text-callout text-ink sm:mt-0 sm:text-right">{children}</dd>
    </div>
  );
}
