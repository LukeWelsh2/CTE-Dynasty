// Where a stored notification opens (pure, client-safe: the inbox and the bell's sheet / dropdown both use it).
//
// FROZEN CONTRACT (S3-E → S3-A, used by src/components/layout/top-bar.tsx and the /notifications inbox):
//   notificationHref(n: { type: string; url?: string | null }): string | null
//   - a COMMISSIONER notification whose stored url is exactly "/" (league announcements sent before the League hub
//     existed) opens the hub's notes: "/league#notes";
//   - every other url comes back unchanged (null / undefined → null). It never invents a link for a url-less row.

export type NotificationLinkInput = { type: string; url?: string | null };

/** The League hub's commissioner notes, where announcements now live. */
export const COMMISSIONER_NOTES_HREF = "/league#notes";

export function notificationHref(n: NotificationLinkInput): string | null {
  if (n.type === "COMMISSIONER" && n.url === "/") return COMMISSIONER_NOTES_HREF;
  return n.url ?? null;
}
