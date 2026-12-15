// The week navigation the team pages share: a WeekNav (base path, chosen and current week, last week, extra query)
// and the URL of a week. The pickers themselves are the Roster's week row (week-row.tsx: WeekRow on /team with the
// Week sheet, WeekRowLinks on Insights); the old select pickers (WeekPicker, WeekTitle) are gone (I-009, H40).

export interface WeekNav {
  basePath: string;
  week: number;
  currentWeek: number;
  maxWeek: number;
  extraQuery?: Record<string, string>;
}

/** The URL of week `w` for a WeekNav (`?week=` is dropped for the current week; other query params are kept). */
export function weekHref({ basePath, currentWeek, extraQuery = {} }: WeekNav, w: number): string {
  const q = new URLSearchParams(extraQuery);
  if (w !== currentWeek) q.set("week", String(w));
  const s = q.toString();
  return `${basePath}${s ? `?${s}` : ""}`;
}
