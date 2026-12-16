// Commissioner › Feedback — "Triage feedback reports by status". Kicker (reports · open) + title + sub-line +
// CommishNav → one row of status filter chips, each with its count (Open by default; the statuses use one set of
// words everywhere: New, Planned, Fixed, Won't Fix) → the reports, newest first. Tap a report for both answers, the
// screenshot, the page / screen / device it came from and the status control. Marking a report Fixed notifies its
// sender; every status change is written to the action log.
import { ChevronDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Avatar, Badge, BarTotal, Chip, InfoButton, PageHeader, Panel } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { FeedbackStatusForm } from "@/components/commissioner/feedback-tools";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES, pageName } from "@/components/layout/nav-config";
import {
  FEEDBACK_FILTER_LABEL,
  FEEDBACK_FILTERS,
  FEEDBACK_STATUS_TONE,
  clip,
  feedbackCounts,
  filterStatuses,
  isFeedbackStatus,
  parseFeedbackFilter,
  safeAppPath,
  type FeedbackFilter,
  type FeedbackStatus,
} from "@/lib/feedback/logic";
import { deviceLabel } from "@/lib/profiles/schema";
import { fmtDateTime } from "@/lib/commissioner/time";
import { timeAgo } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner/feedback"];
export const metadata = { title: PAGE.title };

const LIMIT = 200;

// the statuses' words (the same as the status control's), written in Title Case for the chips, badges and bar
const FILTER_TITLE: Record<FeedbackFilter, string> = { open: "Open", new: "New", planned: "Planned", fixed: "Fixed", wont_fix: "Won't Fix", all: "All" };
const STATUS_TITLE: Record<FeedbackStatus, string> = { NEW: "New", PLANNED: "Planned", FIXED: "Fixed", WONT_FIX: "Won't Fix" };

export default async function FeedbackInboxPage({ searchParams }: { searchParams: Promise<{ status?: string; item?: string }> }) {
  const ctx = await requireCommissioner();
  const sp = await searchParams;
  const filter = parseFeedbackFilter(sp.status);
  const statuses = filterStatuses(filter);
  const tz = ctx.settings.general.timezone;
  const leagueId = ctx.league.id;
  const [grouped, rows, members] = await Promise.all([
    db.feedback.groupBy({ by: ["status"], where: { leagueId }, _count: { _all: true } }),
    db.feedback.findMany({
      where: { leagueId, ...(statuses ? { status: { in: statuses } } : {}) },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    }),
    db.leagueMember.findMany({ where: { leagueId }, select: { userId: true, team: { select: { name: true } } } }),
  ]);
  const counts = feedbackCounts(grouped.map((g) => ({ status: g.status, count: g._count._all })));
  const teamOf = new Map(members.map((m) => [m.userId, m.team?.name ?? null]));
  const changerIds = [...new Set(rows.map((r) => r.statusChangedById).filter((x): x is string => !!x))];
  const changers = new Map((changerIds.length ? await db.user.findMany({ where: { id: { in: changerIds } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
  const href = (f: FeedbackFilter) => (f === "open" ? "/commissioner/feedback" : `/commissioner/feedback?status=${f}`);
  const filterCount: Record<FeedbackFilter, number> = { open: counts.open, new: counts.NEW, planned: counts.PLANNED, fixed: counts.FIXED, wont_fix: counts.WONT_FIX, all: counts.total };

  return (
    <div>
      <PageHeader
        kicker={counts.total ? `${counts.total} Report${counts.total === 1 ? "" : "s"} · ${counts.open} Open` : "No Reports Yet"}
        title={PAGE.title}
        subtitle="Reports sent with Send Feedback"
        nav={<CommishNav active="/commissioner/feedback" />}
      />
      <ScrollRow as="nav" aria-label="Filter reports" gutter="sm" className="mb-6 gap-2">
        {FEEDBACK_FILTERS.map((f) => (
          <Chip key={f} href={href(f)} active={f === filter} count={filterCount[f]} scroll={false} title={`${FILTER_TITLE[f]}: ${filterCount[f]}`}>
            {FILTER_TITLE[f]}
          </Chip>
        ))}
      </ScrollRow>

      <Panel
        variant="bar"
        title={`${FILTER_TITLE[filter]} Reports`}
        actions={rows.length ? (rows.length === LIMIT ? <BarTotal label="Latest" value={LIMIT} /> : <BarTotal label="Reports" value={rows.length} />) : undefined}
        info={
          <>
            <p>Members send these with Send Feedback (account menu, phone menu, and the test-site banner). Each report keeps the page it was sent from, the screen size, device, theme and time zone, plus an optional screenshot.</p>
            <p>Newest first{rows.length === LIMIT ? `; the latest ${LIMIT} show` : ""}.</p>
            <p>
              <b>Statuses.</b> New → Planned → Fixed or Won&apos;t Fix. Marking a report Fixed sends its sender an alert (with your note) that links back to the page they reported. Every status change is written to the action log.
            </p>
          </>
        }
      >
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const status = isFeedbackStatus(r.status) ? r.status : "NEW";
              const name = r.user?.name ?? "Former member";
              const team = r.userId ? teamOf.get(r.userId) : null;
              const ctxInfo = (r.context ?? {}) as { theme?: string; standalone?: boolean; timezone?: string };
              const dev = r.userAgent ? deviceLabel(r.userAgent) : null;
              const changedBy = r.statusChangedById ? changers.get(r.statusChangedById) : null;
              // only a same-site path becomes a link (a stored value is never trusted as an href)
              const page = safeAppPath(r.path);
              const pageWord = r.path ? (pageName(r.path)?.title ?? r.path) : null;
              return (
                <li key={r.id} id={`fb-${r.id}`} className="scroll-mt-4">
                  <details className="group" open={sp.item === r.id}>
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 transition-colors duration-press active:bg-pressed active:duration-0 [&::-webkit-details-marker]:hidden">
                      <Avatar name={name} src={r.user?.avatarUrl} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-callout font-semibold text-ink" title={r.trying}>
                          {clip(r.trying, 140)}
                        </span>
                        <span className="mt-0.5 block truncate text-footnote text-muted">
                          {name}
                          {team ? ` · ${team}` : ""} · {timeAgo(r.createdAt, tz)}
                          {pageWord ? ` · ${pageWord}` : ""}
                        </span>
                      </span>
                      <Badge variant="status" tone={FEEDBACK_STATUS_TONE[status]}>
                        {STATUS_TITLE[status]}
                      </Badge>
                      <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="mb-3 space-y-4 rounded-tile bg-sunken px-4 py-3.5">
                      <div className="grid gap-4 md:grid-cols-2">
                        <section>
                          <h3 className="eyebrow mb-1">Trying to Do</h3>
                          <p className="max-w-[70ch] whitespace-pre-wrap break-words text-post text-ink">{r.trying}</p>
                        </section>
                        <section>
                          <h3 className="eyebrow mb-1">What Happened</h3>
                          <p className="max-w-[70ch] whitespace-pre-wrap break-words text-post text-ink">{r.happened}</p>
                        </section>
                      </div>
                      {r.screenshotUrl && (
                        <section>
                          <h3 className="eyebrow mb-1.5">Screenshot</h3>
                          <a href={r.screenshotUrl} target="_blank" rel="noopener" className="inline-block" aria-label="Open the screenshot full size">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={r.screenshotUrl} alt={`Screenshot from ${name}`} loading="lazy" className="max-h-64 max-w-full rounded-tile bg-panel object-contain ring-1 ring-line" />
                          </a>
                        </section>
                      )}
                      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-callout">
                        <dt className="eyebrow pt-0.5">Sent</dt>
                        <dd className="text-ink">{fmtDateTime(r.createdAt, tz)}</dd>
                        <dt className="eyebrow pt-0.5">Page</dt>
                        <dd className="break-all">
                          {page ? (
                            <a href={page} className="link">
                              {pageWord && pageWord !== r.path ? `${pageWord} (${page})` : page}
                            </a>
                          ) : r.path ? (
                            <span className="text-ink">{r.path}</span>
                          ) : (
                            <span className="text-muted">–</span>
                          )}
                        </dd>
                        <dt className="eyebrow pt-0.5">Screen</dt>
                        <dd className="text-ink">
                          {r.viewport ?? "–"}
                          {ctxInfo.theme ? ` · ${ctxInfo.theme} mode` : ""}
                        </dd>
                        <dt className="eyebrow pt-0.5">Device</dt>
                        <dd data-info-anchor="" className="min-w-0 text-ink">
                          {dev ? `${dev.device} · ${dev.browser}${ctxInfo.standalone ? " (installed app)" : ""}` : "–"}
                          {r.userAgent && (
                            <InfoButton title="Browser details" label="The browser's own description" className="ml-1 align-middle">
                              <p className="break-all">{r.userAgent}</p>
                            </InfoButton>
                          )}
                        </dd>
                        {ctxInfo.timezone && (
                          <>
                            <dt className="eyebrow pt-0.5">Time Zone</dt>
                            <dd className="text-ink">{ctxInfo.timezone}</dd>
                          </>
                        )}
                      </dl>
                      <section className="border-t border-line pt-3">
                        <h3 className="eyebrow mb-1.5">Status</h3>
                        {r.statusChangedAt && (
                          <p className="mb-2 text-footnote text-muted">
                            {STATUS_TITLE[status]}
                            {changedBy ? ` by ${changedBy}` : ""} · {timeAgo(r.statusChangedAt, tz)}
                            {r.statusNote ? <span className="mt-0.5 block whitespace-pre-wrap break-words text-ink">“{r.statusNote}”</span> : null}
                          </p>
                        )}
                        <FeedbackStatusForm id={r.id} status={status} sender={r.user ? name : null} notifies={!!r.userId && r.userId !== ctx.user.id} />
                      </section>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-3 text-callout text-muted">
            {counts.total ? `No ${FEEDBACK_FILTER_LABEL[filter].toLowerCase()} reports. Try another filter.` : "No feedback yet. Reports sent with Send Feedback land here."}
          </p>
        )}
      </Panel>
    </div>
  );
}
