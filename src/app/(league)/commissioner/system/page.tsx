// Commissioner › System — "Background job and data-feed health: what failed, and run a job". Kicker + title +
// sub-line + CommishNav → KPI trio (Jobs on schedule, or Paused when this server's scheduler is off · Errors in the
// last 24 hours · Emails logged) → Background Jobs (failing and overdue jobs first, each opening to its details and
// Run Now; the rest folded under one row) → Data Feeds → Delivery Tests → Email Log → Post an Announcement ·
// Announcements → Action Log. From xl the feeds, delivery tests and announcements sit in a rail. Job ids, cron
// patterns, raw job output and environment variables stay behind ⓘ (I-113); every time is in the league time zone
// except the jobs' schedules, which run on Eastern time.
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { JOBS, jobOverdue, jobTitle } from "@/lib/jobs/registry";
import { pushEnabled } from "@/lib/notify";
import { Badge, BarTotal, chipClass, Collapsible, InfoButton, PageHeader, Panel, SummaryStrip, type BadgeTone } from "@/components/ui/core";
import { ActionButton, ShowMore } from "@/components/ui/client";
import { ScrollRow } from "@/components/ui/scroll-row";
import { AnnouncementForm, EmailPreviewButton, RunJobButton } from "@/components/commissioner/system-tools";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { deleteAnnouncement, sendTestEmail, sendTestPush, toggleAnnouncementPin } from "@/lib/commissioner/system-actions";
import { auditDetail, auditLabel } from "@/lib/commissioner/dashboard";
import { jobOutputWords } from "@/lib/commissioner/audit-labels";
import { describeCron } from "@/lib/commissioner/cron";
import { fmtDateTime } from "@/lib/commissioner/time";
import { cn, timeAgo } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/system"];
export const metadata = { title: PAGE.title };

const HEAVY = new Set(["sync-players", "sync-stat-corrections", "sync-season-stats", "sync-projections", "playoff-odds", "rookie-rankings", "sync-news", "sync-games"]);
const EMAIL_PAGE = 25;
const AUDIT_PAGE = 30;

// the email log's stored types and statuses in words (the filter chips, the table and the rows use the same words)
const EMAIL_TYPE_WORD: Record<string, string> = { INVITE: "Invite", RECAP: "Recap", TRADE: "Trade", GENERIC: "Other" };
const EMAIL_STATUS_WORD: Record<string, string> = { SENT: "Sent", PREVIEW: "Preview", FAILED: "Failed" };
const EMAIL_STATUS_TONE: Record<string, BadgeTone> = { SENT: "win", PREVIEW: "faint", FAILED: "loss" };
const emailTypeWord = (t: string) => EMAIL_TYPE_WORD[t] ?? t.charAt(0) + t.slice(1).toLowerCase();
const emailStatusWord = (s: string) => EMAIL_STATUS_WORD[s] ?? s.charAt(0) + s.slice(1).toLowerCase();

// the action log's filter chips: each action family ("trade.veto" → "trade") in words
const SCOPE_WORD: Record<string, string> = {
  announcement: "Announcements",
  chat: "Chat",
  contract: "Contracts",
  draft: "Draft",
  dues: "Dues",
  faab: "Waiver Budget",
  feedback: "Feedback",
  job: "Jobs",
  keepers: "Keepers",
  league: "League",
  lineup: "Lineups",
  live: "Live Scoring",
  member: "Members",
  pick: "Draft Picks",
  playoffs: "Playoffs",
  proposal: "Rule Suggestions",
  recap: "Recaps",
  rookies: "Rookies",
  roster: "Rosters",
  schedule: "Schedule",
  score: "Scores",
  scoring: "Scoring",
  season: "Season",
  settings: "Settings",
  system: "System",
  team: "Teams",
  trade: "Trades",
  waivers: "Waivers",
};
const scopeWord = (s: string) => SCOPE_WORD[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

/** A job's schedule in words ("Daily at 4:15 AM ET", "Tuesdays at 6:10 AM ET"); never the cron pattern itself. */
function scheduleWords(pattern: string): string {
  const words = describeCron(pattern);
  return words !== pattern ? words : "On a custom schedule";
}

type JobState = "failed" | "overdue" | "running" | "ok" | "idle" | "quiet";
const STATE_WORD: Record<JobState, string> = { failed: "Failed", overdue: "Overdue", running: "Running", ok: "OK", idle: "No Runs", quiet: "Not Logged" };
const STATE_TONE: Record<JobState, BadgeTone> = { failed: "loss", overdue: "warn", running: "brand", ok: "win", idle: "faint", quiet: "faint" };

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return `/commissioner/system${s ? `?${s}` : ""}`;
}

export default async function SystemPage({ searchParams }: { searchParams: Promise<{ etype?: string; estatus?: string; epage?: string; apage?: string; ascope?: string }> }) {
  const ctx = await requireCommissioner();
  const { league, settings, season } = ctx;
  const tz = settings.general.timezone;
  const sp = await searchParams;
  const epage = Math.max(1, Number(sp.epage) || 1);
  const apage = Math.max(1, Number(sp.apage) || 1);
  const since = new Date(Date.now() - 24 * 3600_000);
  const emailWhere = {
    leagueId: league.id,
    type: sp.etype && sp.etype !== "PASSWORD_RESET" ? sp.etype : { not: "PASSWORD_RESET" },
    ...(sp.estatus ? { status: sp.estatus } : {}),
  };
  const auditWhere = { leagueId: league.id, ...(sp.ascope ? { action: { startsWith: `${sp.ascope}.` } } : {}) };

  const [runs, errors24, syncKv, nflKv, players, activePlayers, stats, projections, games, news, injuries, emails, emailCount, announcements, auditRows, auditCount, mySubs, auditActions] = await Promise.all([
    db.jobRun.findMany({ where: { startedAt: { gte: new Date(Date.now() - 14 * 864e5) } }, orderBy: { startedAt: "desc" }, take: 600 }),
    db.jobRun.groupBy({ by: ["name"], where: { status: "ERROR", startedAt: { gte: since } }, _count: true }),
    db.keyValue.findUnique({ where: { key: "sync_players" } }),
    db.keyValue.findUnique({ where: { key: "nfl_state" } }),
    db.player.count(),
    db.player.count({ where: { active: true } }),
    db.playerWeekStat.aggregate({ where: { season }, _count: true, _max: { updatedAt: true, week: true } }),
    db.playerWeekProjection.aggregate({ where: { season }, _count: true, _max: { updatedAt: true, week: true } }),
    db.nflGame.aggregate({ where: { season }, _count: true, _max: { updatedAt: true } }),
    db.newsItem.aggregate({ _count: true, _max: { publishedAt: true, createdAt: true } }),
    db.injuryReport.aggregate({ _count: true, _max: { reportedAt: true } }),
    db.emailLog.findMany({ where: emailWhere, orderBy: { createdAt: "desc" }, skip: (epage - 1) * EMAIL_PAGE, take: EMAIL_PAGE, select: { id: true, to: true, subject: true, type: true, status: true, error: true, createdAt: true } }),
    db.emailLog.count({ where: emailWhere }),
    db.leagueAnnouncement.findMany({ where: { leagueId: league.id }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 30, include: { author: { select: { name: true } } } }),
    db.auditLog.findMany({ where: auditWhere, orderBy: { createdAt: "desc" }, skip: (apage - 1) * AUDIT_PAGE, take: AUDIT_PAGE, include: { actor: { select: { name: true } } } }),
    db.auditLog.count({ where: auditWhere }),
    db.pushSubscription.count({ where: { userId: ctx.user.id } }),
    db.auditLog.findMany({ where: { leagueId: league.id }, distinct: ["action"], select: { action: true } }),
  ]);

  const lastRun = new Map<string, (typeof runs)[number]>();
  const lastOk = new Map<string, (typeof runs)[number]>();
  for (const r of runs) {
    if (!lastRun.has(r.name)) lastRun.set(r.name, r);
    if (r.status === "OK" && !lastOk.has(r.name)) lastOk.set(r.name, r);
  }
  const errCount = new Map(errors24.map((e) => [e.name, e._count]));
  const sync = (syncKv?.value ?? null) as { at?: string; count?: number } | null;
  const nfl = (nflKv?.value ?? null) as { season?: number; week?: number; fetchedAt?: string; seasonType?: string } | null;
  const schedulerOn = process.env.JOBS_ENABLED !== "false";
  const push = pushEnabled();
  const smtpHost = process.env.SMTP_HOST;
  const base = { etype: sp.etype, estatus: sp.estatus, epage: sp.epage, apage: sp.apage, ascope: sp.ascope };
  // filter chips for every action family that appears in this league's log (all modules), plus the current one
  const scopes = [...new Set([...auditActions.map((a) => a.action.split(".")[0]), ...(sp.ascope ? [sp.ascope] : [])])].sort((a, b) => scopeWord(a).localeCompare(scopeWord(b)));

  // each job's state: failed (last run errored) · overdue (the scheduler is on and it hasn't started within about two
  // of its intervals) · running · ok · idle (no run in 14 days while the scheduler is off) · quiet (never logged)
  const now = new Date();
  const jobs = JOBS.map((j) => {
    const r = lastRun.get(j.name) ?? null;
    const state: JobState =
      r?.status === "ERROR" ? "failed" : schedulerOn && jobOverdue(j, r?.startedAt, now) ? "overdue" : r?.status === "RUNNING" ? "running" : r ? "ok" : j.quiet ? "quiet" : "idle";
    return { job: j, run: r, ok: lastOk.get(j.name) ?? null, state, errors: errCount.get(j.name) ?? 0 };
  });
  const problems = jobs.filter((x) => x.state === "failed" || x.state === "overdue");
  const settled = jobs.filter((x) => x.state !== "failed" && x.state !== "overdue");
  const errorsDay = [...errCount.values()].reduce((a, b) => a + b, 0);

  const dataRows: { label: string; value: string; sub: string; stale?: boolean }[] = [
    { label: "NFL Players", value: players.toLocaleString("en-US"), sub: `${activePlayers.toLocaleString("en-US")} active · synced ${sync?.at ? timeAgo(sync.at, tz) : "never"}`, stale: !sync?.at || Date.now() - new Date(sync.at).getTime() > 3 * 864e5 },
    { label: `${season} Weekly Stats`, value: stats._count.toLocaleString("en-US"), sub: `through Week ${stats._max.week ?? "—"} · updated ${stats._max.updatedAt ? timeAgo(stats._max.updatedAt, tz) : "never"}` },
    { label: `${season} Projections`, value: projections._count.toLocaleString("en-US"), sub: `through Week ${projections._max.week ?? "—"} · updated ${projections._max.updatedAt ? timeAgo(projections._max.updatedAt, tz) : "never"}` },
    { label: `${season} NFL Games`, value: games._count.toLocaleString("en-US"), sub: `scores and lines updated ${games._max.updatedAt ? timeAgo(games._max.updatedAt, tz) : "never"}` },
    { label: "News Items", value: news._count.toLocaleString("en-US"), sub: `latest ${news._max.publishedAt ? timeAgo(news._max.publishedAt, tz) : "never"}` },
    { label: "Injury Reports", value: injuries._count.toLocaleString("en-US"), sub: `latest ${injuries._max.reportedAt ? timeAgo(injuries._max.reportedAt, tz) : "never"}` },
  ];

  const chip = (active: boolean) => chipClass(active, "sm");

  const jobRow = ({ job: j, run: r, ok, state, errors }: (typeof jobs)[number]) => {
    const dur = r?.finishedAt ? ((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000).toFixed(1) : null;
    const words = r?.message ? jobOutputWords(r.message) : "";
    return (
      <li key={j.name}>
        <details className="group" open={state === "failed" ? true : undefined}>
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-callout font-semibold text-ink">{j.title}</span>
              <span className="block truncate text-footnote text-muted">
                {scheduleWords(j.schedule)} · {r ? `ran ${timeAgo(r.startedAt, tz)}${dur ? ` · ${dur}s` : ""}` : j.quiet ? "not logged" : "no runs in 14 days"}
                {errors ? (
                  <span className="font-semibold text-loss">
                    {" "}
                    · {errors} error{errors === 1 ? "" : "s"} in 24h
                  </span>
                ) : null}
              </span>
            </span>
            <Badge variant="status" tone={STATE_TONE[state]}>
              {STATE_WORD[state]}
            </Badge>
            <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mb-3 space-y-3 rounded-tile bg-sunken px-4 py-3 text-callout">
            <p className="text-ink">{j.description}</p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
              <dt className="eyebrow pt-0.5">Schedule</dt>
              <dd className="text-ink">{scheduleWords(j.schedule)}</dd>
              <dt className="eyebrow pt-0.5">Last Run</dt>
              <dd className="text-ink">
                {r ? (
                  <>
                    {fmtDateTime(r.startedAt, tz)}
                    {dur && <span className="text-muted"> · {dur}s</span>}
                  </>
                ) : j.quiet ? (
                  "Not logged (it runs too often to log)"
                ) : (
                  "No runs in 14 days"
                )}
              </dd>
              {state === "failed" && (
                <>
                  <dt className="eyebrow pt-0.5">Last Success</dt>
                  <dd className="text-ink">{ok ? fmtDateTime(ok.startedAt, tz) : "None in 14 days"}</dd>
                </>
              )}
              {r?.message && (
                <>
                  <dt className="eyebrow pt-0.5">Result</dt>
                  <dd className={cn("break-words", state === "failed" ? "font-semibold text-loss" : "text-ink")}>{words || "Done"}</dd>
                </>
              )}
            </dl>
            <div data-info-anchor="" className="flex flex-wrap items-center gap-2">
              <RunJobButton name={j.name} title={jobTitle(j.name)} heavy={HEAVY.has(j.name)} size="sm" />
              <InfoButton title={`${j.title} technical details`} label={`Technical details for ${j.title}`}>
                <p>
                  Job id <code className="font-mono">{j.name}</code> (npm run job -- {j.name}); cron <code className="font-mono">{j.schedule}</code> in Eastern time.
                </p>
                {r?.message && <pre className="mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono text-footnote text-muted">{r.message}</pre>}
              </InfoButton>
            </div>
          </div>
        </details>
      </li>
    );
  };

  const jobsPanel = (
    <Panel
      variant="bar"
      id="jobs"
      title="Background Jobs"
      className="scroll-mt-4"
      subtitle={schedulerOn ? undefined : "Background jobs are paused on this server: a job runs only when you press Run Now."}
      info={
        <>
          <p>
            Each job runs on its schedule (Eastern time). A job is overdue when it hasn&apos;t started within about two of its usual gaps. Tap a job for its description, last result and a Run Now button. Data feed jobs call outside
            providers and can take a minute.
          </p>
          {!schedulerOn && <p>The scheduler is off because this server sets JOBS_ENABLED=false.</p>}
        </>
      }
    >
      {problems.length ? (
        <ul className="divide-y divide-line">{problems.map(jobRow)}</ul>
      ) : (
        <p className="py-3 text-callout text-muted">{schedulerOn ? "Every job is on schedule and its last run worked." : "No job failed its last run."}</p>
      )}
      <Collapsible className="border-t border-line" summary={problems.length ? `Show ${settled.length} More Jobs` : `Show All ${settled.length} Jobs`}>
        <ul className="divide-y divide-line border-t border-line">{settled.map(jobRow)}</ul>
      </Collapsible>
    </Panel>
  );

  const feedsPanel = (
    <Panel
      variant="bar"
      title="Data Feeds"
      subtitle={nfl ? `NFL ${nfl.season} season, Week ${nfl.week} · checked ${nfl.fetchedAt ? timeAgo(nfl.fetchedAt, tz) : "—"}` : "The NFL season hasn't been fetched yet."}
      info={<p>Run the matching job in Background Jobs to refresh a feed now. A count in the warning colour hasn&apos;t synced for more than 3 days.</p>}
    >
      <dl className="grid sm:grid-cols-2 sm:gap-x-8 xl:grid-cols-1">
        {dataRows.map((d) => (
          <div key={d.label} className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-2">
            <dt className="min-w-0">
              <span className="block t-label text-ink">{d.label}</span>
              <span className="block truncate text-footnote text-muted">{d.sub}</span>
            </dt>
            <dd className={cn("t-figure shrink-0 text-figure-lg", d.stale ? "text-warn" : "text-ink")}>{d.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );

  const deliveryPanel = (
    <Panel
      variant="bar"
      title="Delivery Tests"
      info={
        <>
          <p>Send yourself a test to check email and phone alerts.</p>
          <p>{smtpHost ? `Mail server: ${smtpHost}.` : "No mail server (SMTP_HOST) is set, so emails are saved to the Email Log as previews."}</p>
          {!push && <p>Phone push needs this server&apos;s VAPID keys, and they&apos;re missing.</p>}
        </>
      }
    >
      <div className="divide-y divide-line">
        <section className="py-3">
          <h3 className="eyebrow mb-1">Email</h3>
          <p className="mb-2 text-footnote text-muted">{smtpHost ? "Sent through the league's mail server." : "No mail server: emails are saved to the log as previews."}</p>
          <ActionButton action={sendTestEmail} size="md">
            Send Test Email
          </ActionButton>
        </section>
        <section className="py-3">
          <h3 className="eyebrow mb-1">Phone Push</h3>
          <p className="mb-2 text-footnote text-muted">
            {push ? `On · ${mySubs} device${mySubs === 1 ? "" : "s"} subscribed for you · ` : "Off · not set up on this server · "}
            <Link href="/settings/notifications" className="link">
              Alert Settings
            </Link>
          </p>
          <ActionButton action={sendTestPush} size="md" disabled={!push}>
            Send Test Push
          </ActionButton>
        </section>
      </div>
    </Panel>
  );

  const emailPanel = (
    <Panel variant="bar" id="emails" title="Email Log" className="scroll-mt-4" info={<p>Every email sent for this league, newest first. Password resets are never shown.</p>}>
      <ScrollRow gutter="md" className="gap-2 py-2.5" aria-label="Email filters">
        {["", "INVITE", "RECAP", "TRADE", "GENERIC"].map((t) => (
          <Link key={t || "all"} href={qs(base, { etype: t || undefined, epage: undefined })} scroll={false} aria-current={(sp.etype ?? "") === t ? "page" : undefined} className={chip((sp.etype ?? "") === t)}>
            {t ? emailTypeWord(t) : "All Types"}
          </Link>
        ))}
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-line" aria-hidden />
        {["", "SENT", "PREVIEW", "FAILED"].map((x) => (
          <Link key={x || "any"} href={qs(base, { estatus: x || undefined, epage: undefined })} scroll={false} aria-current={(sp.estatus ?? "") === x ? "page" : undefined} className={chip((sp.estatus ?? "") === x)}>
            {x ? emailStatusWord(x) : "Any Status"}
          </Link>
        ))}
      </ScrollRow>
      {emails.length ? (
        <>
          <div className="md:hidden">
            <ShowMore as="ul" initial={8} className="divide-y divide-line border-t border-line">
              {emails.map((e) => (
                <li key={e.id} className="flex min-h-14 items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-callout font-semibold text-ink" title={e.subject}>
                      {e.subject}
                    </span>
                    <span className="block truncate text-footnote text-muted" title={e.error ?? undefined}>
                      <span className={cn("font-semibold", e.status === "SENT" ? "text-win" : e.status === "FAILED" ? "text-loss" : "text-muted")}>{emailStatusWord(e.status)}</span> · {timeAgo(e.createdAt, tz)} · {e.to}
                    </span>
                  </span>
                  <EmailPreviewButton id={e.id} iconOnly />
                </li>
              ))}
            </ShowMore>
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="tbl min-w-[720px]">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>To</th>
                  <th>Subject</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Preview</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {emails.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap text-footnote text-muted" title={fmtDateTime(e.createdAt, tz)}>
                      {timeAgo(e.createdAt, tz)}
                    </td>
                    <td className="text-footnote">{e.to}</td>
                    <td className="max-w-[22rem] truncate text-callout">{e.subject}</td>
                    <td className="text-footnote">{emailTypeWord(e.type)}</td>
                    <td>
                      <Badge variant="status" tone={EMAIL_STATUS_TONE[e.status] ?? "neutral"} title={e.error ?? undefined}>
                        {emailStatusWord(e.status)}
                      </Badge>
                    </td>
                    <td className="text-right">
                      <EmailPreviewButton id={e.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="border-t border-line py-3 text-callout text-muted">{sp.etype || sp.estatus ? "No emails match these filters." : "No emails yet. Invites, recaps, trade alerts and test emails show up here."}</p>
      )}
      {emailCount > EMAIL_PAGE && (
        <div className="flex justify-between border-t border-line text-callout">
          {epage > 1 ? (
            <Link className="link inline-flex min-h-11 items-center" href={qs(base, { epage: String(epage - 1) })}>
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          {epage * EMAIL_PAGE < emailCount && (
            <Link className="link inline-flex min-h-11 items-center" href={qs(base, { epage: String(epage + 1) })}>
              Older →
            </Link>
          )}
        </div>
      )}
    </Panel>
  );

  const pinned = announcements.filter((a) => a.pinned).length;
  const announcePanels = (
    <>
      <Panel variant="bar" id="announce" title="Post an Announcement" className="scroll-mt-4">
        <div className="pt-3">
          <AnnouncementForm notifyDefault={settings.notifications.announcementsNotify} chatDefault={settings.notifications.announcementsToChat} />
        </div>
      </Panel>
      <Panel variant="bar" title="Announcements" actions={announcements.length ? <BarTotal label="Pinned" value={pinned} /> : undefined} info={<p>Pinned announcements show on League Home. The list keeps the latest 30.</p>}>
        {announcements.length ? (
          <ShowMore as="ul" initial={4} className="divide-y divide-line">
            {announcements.map((a) => (
              <li key={a.id} className="py-3">
                <div className="flex min-w-0 items-center gap-1.5">
                  {a.pinned && (
                    <Badge variant="status" tone="brand">
                      Pinned
                    </Badge>
                  )}
                  <span className="truncate text-callout font-semibold text-ink" title={a.title}>
                    {a.title}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-footnote text-muted">{a.body}</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-footnote text-muted">
                    {a.author?.name ?? "Commissioner"} · {timeAgo(a.createdAt, tz)}
                  </span>
                  <span className="flex gap-1.5">
                    <ActionButton action={toggleAnnouncementPin.bind(null, { id: a.id })} size="sm">
                      {a.pinned ? "Unpin" : "Pin"}
                    </ActionButton>
                    <ActionButton action={deleteAnnouncement.bind(null, { id: a.id })} size="sm" variant="ghost" confirm={`Delete "${a.title}"?`}>
                      Delete
                    </ActionButton>
                  </span>
                </div>
              </li>
            ))}
          </ShowMore>
        ) : (
          <p className="py-3 text-callout text-muted">No announcements yet.</p>
        )}
      </Panel>
    </>
  );

  const auditPanel = (
    <Panel
      variant="bar"
      id="audit"
      title="Action Log"
      actions={<BarTotal label="Actions" value={auditCount.toLocaleString("en-US")} />}
      className="scroll-mt-4"
      info={<p>Every commissioner action, newest first.{settings.commissioner.auditLogVisibleToLeague ? " Recent actions are also shown to the league in the rulebook." : ""}</p>}
    >
      <ScrollRow gutter="md" className="gap-2 py-2.5" aria-label="Action filters">
        <Link href={qs(base, { ascope: undefined, apage: undefined })} scroll={false} aria-current={!sp.ascope ? "page" : undefined} className={chip(!sp.ascope)}>
          All
        </Link>
        {scopes.map((x) => (
          <Link key={x} href={qs(base, { ascope: x, apage: undefined })} scroll={false} aria-current={sp.ascope === x ? "page" : undefined} className={chip(sp.ascope === x)}>
            {scopeWord(x)}
          </Link>
        ))}
      </ScrollRow>
      {auditRows.length ? (
        <>
          <ul className="divide-y divide-line border-t border-line md:hidden">
            {auditRows.map((a) => {
              const detail = auditDetail(a.details, { jobTitle });
              return (
                <li key={a.id} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-callout font-semibold text-ink">{auditLabel(a.action)}</span>
                    <span className="shrink-0 text-footnote text-muted" title={fmtDateTime(a.createdAt, tz)}>
                      {timeAgo(a.createdAt, tz)}
                    </span>
                  </div>
                  <div className="break-words text-footnote text-muted">
                    {a.actor?.name ?? "System"}
                    {detail ? ` · ${detail}` : ""}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="tbl min-w-[680px]">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {auditRows.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap text-footnote text-muted">{fmtDateTime(a.createdAt, tz)}</td>
                    <td className="whitespace-nowrap text-footnote">{a.actor?.name ?? "System"}</td>
                    <td className="whitespace-nowrap text-callout font-semibold">{auditLabel(a.action)}</td>
                    <td className="break-words text-footnote text-muted">{auditDetail(a.details, { jobTitle })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="border-t border-line py-3 text-callout text-muted">No matching actions.</p>
      )}
      {auditCount > AUDIT_PAGE && (
        <div className="flex justify-between border-t border-line text-callout">
          {apage > 1 ? (
            <Link className="link inline-flex min-h-11 items-center" href={qs(base, { apage: String(apage - 1) })}>
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          {apage * AUDIT_PAGE < auditCount && (
            <Link className="link inline-flex min-h-11 items-center" href={qs(base, { apage: String(apage + 1) })}>
              Older →
            </Link>
          )}
        </div>
      )}
    </Panel>
  );

  const onSchedule = jobs.length - problems.length;
  return (
    <div>
      <PageHeader kicker="Commissioner" title={PAGE.title} subtitle="Jobs, data feeds, email and the action log" nav={<CommishNav active="/commissioner/system" />} />
      <SummaryStrip
        className="mb-8"
        items={[
          schedulerOn
            ? { label: "Jobs", value: `${onSchedule}/${jobs.length}`, tone: problems.length ? "bad" : "good", sub: "on schedule", href: "#jobs" }
            : { label: "Jobs", value: "Paused", tone: "muted", sub: "scheduler off", href: "#jobs", title: "This server's background scheduler is off" },
          { label: "Errors", value: errorsDay, tone: errorsDay ? "bad" : undefined, sub: "last 24 hours", href: "#jobs" },
          { label: "Emails", value: emailCount.toLocaleString("en-US"), sub: sp.etype || sp.estatus ? "match the filters" : "logged", href: "#emails" },
        ]}
      />

      {/* phones: one column in this order; xl: jobs, email and the action log in the main column, the rest in a rail */}
      <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start">
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
          <div className="order-1 min-w-0">{jobsPanel}</div>
          <div className="order-4 min-w-0">{emailPanel}</div>
          <div className="order-6 min-w-0">{auditPanel}</div>
        </div>
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
          <div className="order-2 min-w-0">{feedsPanel}</div>
          <div className="order-3 min-w-0">{deliveryPanel}</div>
          <div className="order-5 flex min-w-0 flex-col gap-8">{announcePanels}</div>
        </div>
      </div>
    </div>
  );
}

