// /notifications — my inbox (design system v4, REF/60), a reading-width page. Main question: "What's new for me?"
// Large title, the All / Unread switch (the unread count once, on Unread: I-100) with the ⋯ sheet (Mark All Read, Mark
// Read or Unread, Delete Read, Alert Settings), the type chips ("All Types" is the reset; the group names are the
// ones Alert Settings uses, NOTIFICATION_GROUP_TITLES), then one ruled day bar per day over flat rows; a tap opens the
// target and marks it read. "Showing N of M" and "Load Older" appear only while there is more to page in.
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { NOTIFICATION_DEFAULTS, NOTIFICATION_GROUP_TITLES } from "@/lib/notify";
import { groupNotificationTypes } from "@/lib/profiles/schema";
import { budgetWords } from "@/lib/waivers/tx-logic";
import { ButtonLink, Chip, EmptyState, PageFrame, PageHeader, SegmentedLinks } from "@/components/ui/core";
import { ScrollRow } from "@/components/ui/scroll-row";
import { Icon } from "@/components/ui/icons";
import { NotificationList, type InboxDay } from "@/components/community/notification-list";
import { timeAgo } from "@/lib/utils";
import { PAGE_TITLES } from "@/components/layout/nav-config";

export const metadata: Metadata = { title: PAGE_TITLES["/notifications"].title };
export const dynamic = "force-dynamic";

const PAGE = 40;

// the groups' names in Title Case, shared with Alert Settings (I-103)
const GROUP_TITLE: Record<string, string> = NOTIFICATION_GROUP_TITLES;

function zoned(tz: string, opts: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz });
  } catch {
    return new Intl.DateTimeFormat("en-US", opts);
  }
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ group?: string; unread?: string; page?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const tz = ctx.settings.general.timezone;

  // every type we know about plus any legacy types present in the inbox
  const [typeCounts, unreadCounts] = await Promise.all([
    db.notification.groupBy({ by: ["type"], where: { userId: ctx.user.id }, _count: { _all: true } }),
    db.notification.groupBy({ by: ["type"], where: { userId: ctx.user.id, readAt: null }, _count: { _all: true } }),
  ]);
  const allTypes = [...new Set([...Object.keys(NOTIFICATION_DEFAULTS), ...typeCounts.map((t) => t.type)])];
  const groups = groupNotificationTypes(allTypes);
  const countOf = (types: string[], src: typeof typeCounts) => src.filter((t) => types.includes(t.type)).reduce((a, t) => a + t._count._all, 0);
  const total = typeCounts.reduce((a, t) => a + t._count._all, 0);
  const totalUnread = unreadCounts.reduce((a, t) => a + t._count._all, 0);

  const group = groups.find((g) => g.key === sp.group) ?? null;
  const unreadOnly = sp.unread === "1";
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const where = { userId: ctx.user.id, ...(group ? { type: { in: group.types } } : {}), ...(unreadOnly ? { readAt: null } : {}) };
  const [rows, matching] = await Promise.all([db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE * page }), db.notification.count({ where })]);

  const labelOf = (t: string) => budgetWords((NOTIFICATION_DEFAULTS as Record<string, { label: string }>)[t]?.label ?? t.replace(/_/g, " ").toLowerCase());
  const keyFmt = zoned(tz, { year: "numeric", month: "2-digit", day: "2-digit" });
  const dayFmt = zoned(tz, { weekday: "short", month: "short", day: "numeric" });
  const dayYearFmt = zoned(tz, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const clockFmt = zoned(tz, { hour: "numeric", minute: "2-digit" });
  const fullFmt = zoned(tz, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const now = Date.now();
  const today = keyFmt.format(now);
  const yesterday = keyFmt.format(now - 86_400_000);
  const days: InboxDay[] = [];
  for (const n of rows) {
    const k = keyFmt.format(n.createdAt);
    const label = k === today ? "Today" : k === yesterday ? "Yesterday" : (k.slice(-4) === today.slice(-4) ? dayFmt : dayYearFmt).format(n.createdAt);
    let day = days[days.length - 1];
    if (!day || day.key !== k) days.push((day = { key: k, label, items: [] }));
    day.items.push({
      id: n.id,
      type: n.type,
      typeLabel: labelOf(n.type),
      title: n.title,
      body: n.body,
      url: n.url && n.url.startsWith("/") ? n.url : null,
      read: !!n.readAt,
      time: fullFmt.format(n.createdAt),
      clock: clockFmt.format(n.createdAt),
      ago: timeAgo(n.createdAt, tz, now),
    });
  }

  const href = (o: { group?: string | null; unread?: boolean; page?: number }) => {
    const q = new URLSearchParams();
    const g = o.group === undefined ? group?.key : o.group;
    const u = o.unread === undefined ? unreadOnly : o.unread;
    if (g) q.set("group", g);
    if (u) q.set("unread", "1");
    if (o.page && o.page > 1) q.set("page", String(o.page));
    const s = q.toString();
    return s ? `/notifications?${s}` : "/notifications";
  };
  const unreadCount = group ? countOf(group.types, unreadCounts) : totalUnread;
  const paging = rows.length < matching || page > 1;
  const groupWords = group ? (GROUP_TITLE[group.key] ?? group.label).toLowerCase() : "";

  return (
    <PageFrame width="reading">
      <PageHeader kicker={ctx.league.name} title={PAGE_TITLES["/notifications"].title} />
      <NotificationList
        days={days}
        userId={ctx.user.id}
        unreadTotal={totalUnread}
        readTotal={total - totalUnread}
        toolbar={
          <SegmentedLinks
            variant="switch"
            ariaLabel="Read state"
            scroll={false}
            active={unreadOnly ? "unread" : "all"}
            options={[
              { key: "all", label: "All", href: href({ unread: false, page: 1 }) },
              { key: "unread", label: unreadCount ? `Unread · ${unreadCount}` : "Unread", href: href({ unread: true, page: 1 }) },
            ]}
          />
        }
        filters={
          <ScrollRow as="nav" aria-label="Filter by type" snap={false} className="-mx-4 gap-2 px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            <Chip href={href({ group: null, page: 1 })} active={!group} scroll={false}>
              All Types
            </Chip>
            {groups.map((g) => {
              const n = countOf(g.types, unreadOnly ? unreadCounts : typeCounts);
              return (
                <Chip key={g.key} href={href({ group: g.key, page: 1 })} active={group?.key === g.key} count={n || null} scroll={false}>
                  {GROUP_TITLE[g.key] ?? g.label}
                </Chip>
              );
            })}
          </ScrollRow>
        }
        empty={
          <EmptyState title={unreadOnly ? "You're All Caught Up" : total ? "Nothing Here" : "No Notifications Yet"} icon={<Icon name="bell" size={32} />}>
            {unreadOnly
              ? "No unread notifications" + (group ? ` in ${groupWords}.` : ".")
              : total
                ? `No ${group ? groupWords + " " : ""}notifications to show.`
                : "Trade offers, waiver results, touchdown alerts, @mentions and league news will show up here."}
            {(group || unreadOnly) && (
              <div className="mt-3 flex justify-center">
                <ButtonLink href="/notifications" variant="secondary" size="md">
                  Show All
                </ButtonLink>
              </div>
            )}
          </EmptyState>
        }
        footer={
          // only while there is more to page in (or older pages are loaded): the count and Load Older (I-100);
          // Alert Settings lives in the ⋯ sheet
          rows.length > 0 && paging ? (
            <div className="mt-2 flex min-h-12 items-center justify-between gap-3 text-footnote text-muted">
              <span>
                Showing {rows.length} of {matching}
              </span>
              {rows.length < matching && (
                <ButtonLink href={href({ page: page + 1 })} variant="secondary" size="md">
                  Load Older
                </ButtonLink>
              )}
            </div>
          ) : null
        }
      />
    </PageFrame>
  );
}
