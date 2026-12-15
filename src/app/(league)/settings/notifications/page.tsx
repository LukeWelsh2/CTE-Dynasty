// /settings/notifications (Alert Settings) — the page name first (kicker "Account Settings", the two settings tabs
// under it), then phone alerts on this device, registered devices, test alert, per-type channel toggles, touchdown
// alert scope, quiet hours, weekly recap email and the text-message fallback. The mobile number is edited on Profile;
// this page shows it read-only. Device times render in the league time zone (I-044).
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { NOTIFICATION_DEFAULTS, NOTIFICATION_GROUP_TITLES, pushEnabled, type NotificationType } from "@/lib/notify";
import { resolvePrefs, TD_SCOPES, type TdScope } from "@/lib/profiles/schema";
import { PageFrame, PageHeader } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { SettingsTabs } from "@/components/community/settings-tabs";
import { NotificationSettings } from "@/components/community/notification-settings";

const PAGE = PAGE_TITLES["/settings/notifications"];
export const metadata: Metadata = { title: PAGE.title };
export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const ctx = await getLeagueContext();
  const [user, pref, devices] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { phone: true, timezone: true } }),
    db.notificationPreference.findUnique({ where: { userId: ctx.user.id } }),
    db.pushSubscription.findMany({ where: { userId: ctx.user.id }, orderBy: { createdAt: "desc" } }),
  ]);
  const prefs = resolvePrefs(NOTIFICATION_DEFAULTS, pref?.prefs);
  const types = (Object.keys(NOTIFICATION_DEFAULTS) as NotificationType[]).map((k) => {
    const { label, ...defaults } = NOTIFICATION_DEFAULTS[k];
    return { key: k, label, defaults };
  });
  const scopes = TD_SCOPES.map((s) => s.value as string);
  const tdScope = (pref && scopes.includes(pref.tdScope) ? pref.tdScope : ctx.settings.notifications.touchdownAlertsDefault) as TdScope;
  const smsAvailable = !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);

  return (
    <PageFrame width="reading">
      <PageHeader kicker="Account Settings" title={PAGE.title} shortTitle={PAGE.short} subtitle="Phone, email and in-app alerts" nav={<SettingsTabs active="notifications" />} />
      <NotificationSettings
        key={pref?.updatedAt.getTime() ?? 0}
        types={types}
        groupTitles={NOTIFICATION_GROUP_TITLES}
        prefs={prefs}
        tdScope={tdScope}
        quietStart={pref?.quietStart ?? null}
        quietEnd={pref?.quietEnd ?? null}
        weeklyRecapEmail={pref?.weeklyRecapEmail ?? true}
        smsEnabled={pref?.smsEnabled ?? false}
        phone={user.phone ?? ""}
        devices={devices.map((d) => ({ id: d.id, endpoint: d.endpoint, userAgent: d.userAgent, createdAt: d.createdAt.toISOString(), lastUsedAt: d.lastUsedAt?.toISOString() ?? null }))}
        serverPush={pushEnabled()}
        smsAvailable={smsAvailable}
        leagueRecapsOn={ctx.settings.notifications.weeklyRecapEnabled}
        timezone={user.timezone}
        leagueTimezone={ctx.settings.general.timezone}
        isCommish={ctx.isCommish}
      />
    </PageFrame>
  );
}
