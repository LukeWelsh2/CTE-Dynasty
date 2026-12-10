// Notification counts for other pages (server-only: it reads the database).
//
// FROZEN CONTRACT (S3-E → S3-A, the League hub's Notifications button card and any other badge):
//   notificationsUnreadCount(userId: string): Promise<number>
//   - the number of the user's in-app notifications with no readAt (the same count the bell starts from);
//   - 0 when there are none. It never throws for an unknown user (that is simply 0).
// Links to the inbox are "/notifications" (all) and "/notifications?unread=1" (unread only).
import { db } from "@/lib/db";

export async function notificationsUnreadCount(userId: string): Promise<number> {
  if (!userId) return 0;
  return db.notification.count({ where: { userId, readAt: null } });
}

/** The inbox, filtered to unread when `unreadOnly`. */
export function notificationsHref(unreadOnly = false): string {
  return unreadOnly ? "/notifications?unread=1" : "/notifications";
}
