// Feedback inbox — "What are members telling us, and what's left to do?". Summary strip (New · To do (Planned) ·
// Fixed · Closed (Won't fix): short labels so all four fit at 360px; each opens that filter) → filter chips (Open by
// default) → reports, newest first. Tap a report for both answers, the screenshot, the page / screen / device it came
// from and the status control. Marking a report Fixed notifies its sender; every status change is written to the
// action log.
import { ChevronDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireCommissioner } from "@/lib/league";
import { Avatar, Badge, Chip, EmptyState, PageHeader, Panel, SummaryStrip } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { FeedbackStatusForm } from "@/components/commissioner/feedback-tools";
import {
  FEEDBACK_FILTER_LABEL,
  FEEDBACK_FILTERS,
  FEEDBACK_STATUS_LABEL,
  FEEDBACK_STATUS_TONE,
  clip,
  feedbackCounts,
  filterStatuses,
  isFeedbackStatus,
  parseFeedbackFilter,
  safeAppPath,
  type FeedbackFilter,
} from "@/lib/feedback/logic";
import { deviceLabel } from "@/lib/profiles/schema";
import { fmtDateTime } from "@/lib/commissioner/time";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Feedback" };

const LIMIT = 200;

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
      <PageHeader title="Feedback" subtitle={counts.total ? `${counts.total} report${counts.total === 1 ? "" : "s"} · ${counts.open} open` : "From Send feedback"} />
      <SummaryStrip
        className="mb-4"
        items={[
          { label: "New", value: counts.NEW, tone: counts.NEW ? "brand" : undefined, sub: "to triage", href: href("new") },
          { label: "To do", value: counts.PLANNED, sub: "planned", href: href("planned"), title: "Planned" },
          { label: "Fixed", value: counts.FIXED, sub: "done", href: href("fixed") },
          { label: "Closed", value: counts.WONT_FIX, sub: "won't fix", href: href("wont_fix"), title: "Won't fix" },
        ]}
      />
      <ScrollRow as="nav" aria-label="Filter reports" className="-mx-3 mb-3 gap-2 px-3 sm:mx-0 sm:px-0">
        {FEEDBACK_FILTERS.map((f) => (
          <Chip key={f} href={href(f)} active={f === filter} count={f === "open" || f === "all" ? filterCount[f] : undefined} scroll={false}>
            {FEEDBACK_FILTER_LABEL[f]}
          </Chip>
        ))}
      </ScrollRow>

      <Panel
        title={filter === "all" ? "All reports" : `${FEEDBACK_FILTER_LABEL[filter]} reports`}
        subtitle={rows.length ? `${rows.length}${rows.length === LIMIT ? "+" : ""} · newest first` : undefined}
        info={
          <>
            <p>Members send these with Send feedback (account menu, phone menu, and the test-site banner). Each report keeps the page it was sent from, the screen size, device, theme and time zone, plus an optional screenshot.</p>
            <p>
              <b>Statuses.</b> New → Planned → Fixed or Won&apos;t fix. Marking a report Fixed sends its sender an alert (with your note) that links back to the page they reported. Every status change is written to the action log.
            </p>
          </>
        }
        noPad
      >
        {rows.length ? (
          <ul className="divide-y divide-line/70 border-t border-line/70">
            {rows.map((r) => {
              const status = isFeedbackStatus(r.status) ? r.status : "NEW";
              const name = r.user?.name ?? "Former member";
              const team = r.userId ? teamOf.get(r.userId) : null;
              const ctxInfo = (r.context ?? {}) as { theme?: string; standalone?: boolean; timezone?: string };
              const dev = r.userAgent ? deviceLabel(r.userAgent) : null;
              const changedBy = r.statusChangedById ? changers.get(r.statusChangedById) : null;
              // only a same-site path becomes a link (a stored value is never trusted as an href)
              const page = safeAppPath(r.path);
              return (
                <li key={r.id} id={`fb-${r.id}`} className="scroll-mt-4">
                  <details className="group" open={sp.item === r.id}>
                    <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 transition-colors hover:bg-sunken/70 [&::-webkit-details-marker]:hidden">
                      <Avatar name={name} src={r.user?.avatarUrl} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold leading-5 text-ink sm:text-sm" title={r.trying}>
                          {clip(r.trying, 140)}
                        </span>
                        <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-muted">
                          {name}
                          {team ? ` · ${team}` : ""} · <span suppressHydrationWarning>{timeAgo(r.createdAt)}</span>
                          {r.path ? ` · ${r.path}` : ""}
                        </span>
                      </span>
                      <Badge tone={FEEDBACK_STATUS_TONE[status]} className="shrink-0">
                        {FEEDBACK_STATUS_LABEL[status]}
                      </Badge>
                      <ChevronDown size={16} className="shrink-0 text-faint transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="space-y-4 bg-sunken px-4 py-3.5">
                      <div className="grid gap-4 md:grid-cols-2">
                        <section>
                          <h3 className="eyebrow mb-1">Trying to do</h3>
                          <p className="max-w-[70ch] whitespace-pre-wrap break-words text-[15px] leading-6 text-ink sm:text-sm">{r.trying}</p>
                        </section>
                        <section>
                          <h3 className="eyebrow mb-1">What happened</h3>
                          <p className="max-w-[70ch] whitespace-pre-wrap break-words text-[15px] leading-6 text-ink sm:text-sm">{r.happened}</p>
                        </section>
                      </div>
                      {r.screenshotUrl && (
                        <section>
                          <h3 className="eyebrow mb-1.5">Screenshot</h3>
                          <a href={r.screenshotUrl} target="_blank" rel="noopener" className="inline-block" aria-label="Open the screenshot full size">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={r.screenshotUrl} alt={`Screenshot from ${name}`} loading="lazy" className="max-h-64 max-w-full rounded-lg bg-panel object-contain ring-1 ring-line" />
                          </a>
                        </section>
                      )}
                      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[14px]">
                        <dt className="eyebrow pt-0.5">Sent</dt>
                        <dd className="text-ink">{fmtDateTime(r.createdAt, tz)}</dd>
                        <dt className="eyebrow pt-0.5">Page</dt>
                        <dd className="break-all">
                          {page ? (
                            <a href={page} className="link">
                              {page}
                            </a>
                          ) : r.path ? (
                            <span className="text-ink">{r.path}</span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </dd>
                        <dt className="eyebrow pt-0.5">Screen</dt>
                        <dd className="text-ink">
                          {r.viewport ?? "—"}
                          {ctxInfo.theme ? ` · ${ctxInfo.theme} mode` : ""}
                        </dd>
                        <dt className="eyebrow pt-0.5">Device</dt>
                        <dd className="min-w-0 text-ink">
                          {dev ? `${dev.device} · ${dev.browser}${ctxInfo.standalone ? " (installed app)" : ""}` : "—"}
                          {r.userAgent && <span className="mt-0.5 block break-all text-[12px] leading-4 text-muted">{r.userAgent}</span>}
                        </dd>
                        {ctxInfo.timezone && (
                          <>
                            <dt className="eyebrow pt-0.5">Time zone</dt>
                            <dd className="text-ink">{ctxInfo.timezone}</dd>
                          </>
                        )}
                      </dl>
                      <section className="border-t border-line/70 pt-3">
                        <h3 className="eyebrow mb-1.5">Status</h3>
                        {r.statusChangedAt && (
                          <p className="mb-2 text-[13px] text-muted">
                            {FEEDBACK_STATUS_LABEL[status]}
                            {changedBy ? ` by ${changedBy}` : ""} · <span suppressHydrationWarning>{timeAgo(r.statusChangedAt)}</span>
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
          <div className="px-4 pb-4">
            <EmptyState title={counts.total ? `No ${FEEDBACK_FILTER_LABEL[filter].toLowerCase()} reports` : "No feedback yet"}>
              {counts.total ? "Try another filter." : "Reports from Send feedback land here."}
            </EmptyState>
          </div>
        )}
      </Panel>
    </div>
  );
}
