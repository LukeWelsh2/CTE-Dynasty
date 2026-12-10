// League navigation config, shared by the desktop section bar (MAIN_NAV), the phone ⋯ sheet and the phone tab bar
// (PHONE_TABS). Pure data and helpers only (no React), so it can be unit tested and imported from server code.

/** A desktop section's child link. `key` is stable across wording / href changes (tests pin the keys, not labels). */
export interface NavChild {
  key: string;
  label: string;
  href: string;
  description?: string;
}

export interface NavItem {
  /** Stable id (e.g. "players"); children use "<section>.<child>" (e.g. "players.free-agents"). */
  key: string;
  label: string;
  href: string;
  /** path prefixes that mark this tab active */
  match?: string[];
  children?: NavChild[];
  commishOnly?: boolean;
  /** phone menu: label of the section's own page when it isn't one of its children (e.g. the League Hub) */
  overviewLabel?: string;
}

/**
 * Where "/" sends a signed-in manager (src/app/(landing)/page.tsx → landingFor in @/lib/hub/landing): the Roster tab.
 * A viewer without a team, or with an unread recent announcement, goes to the League hub instead.
 */
export const LANDING = "/team";

/** The League hub (Stage 3): the desktop "Home" item and the phone League tab open it. */
export const LEAGUE_HUB = "/league";

export const MAIN_NAV: NavItem[] = [
  // "Home" is the League hub (the label stays "Home" on desktop); it lights on /league exactly ("$" = exact)
  { key: "home", label: "Home", href: LEAGUE_HUB, match: ["/league$"] },
  {
    key: "roster",
    label: "Roster",
    href: "/team",
    match: ["/team"],
    children: [
      { key: "roster.lineup", label: "Roster & Lineup", href: "/team", description: "Set your starters, view stats" },
      { key: "roster.insights", label: "Lineup Insights", href: "/team/insights", description: "Start/sit help, injury & bye alerts" },
      { key: "roster.contracts", label: "Contracts & Cap", href: "/team/contracts", description: "Salaries, years, cap space" },
      { key: "roster.picks", label: "Draft Picks", href: "/team/picks", description: "Your rookie picks (3 years)" },
      { key: "roster.keepers", label: "Keepers", href: "/team/keepers", description: "End-of-year keeper designations" },
      { key: "roster.all-teams", label: "All Teams", href: "/teams", description: "Every roster in the league" },
      { key: "roster.grid", label: "Roster Grid", href: "/teams/grid", description: "Every roster side by side" },
    ],
  },
  {
    key: "players",
    label: "Players",
    href: "/players",
    match: ["/players", "/news", "/injuries", "/rookies"],
    children: [
      { key: "players.all", label: "All Players", href: "/players", description: "Search every NFL player" },
      { key: "players.free-agents", label: "Free Agents", href: "/players?status=available", description: "Add players & place FAB bids" },
      { key: "players.rankings", label: "Player Rankings", href: "/players/rankings", description: "Dynasty, rest-of-season and weekly ranks" },
      { key: "players.trends", label: "Roster Trends", href: "/players/trends", description: "Most added / dropped, hot & cold" },
      { key: "players.depth-charts", label: "Depth Charts", href: "/players/depth-charts", description: "Every NFL team's depth chart" },
      { key: "players.news", label: "Player News", href: "/news", description: "Latest headlines and analysis" },
      { key: "players.injuries", label: "Injury Report", href: "/injuries", description: "League-wide injury tracker" },
      { key: "players.inactives", label: "Ruled Out & Questionable", href: "/players/inactives", description: "This week's injury designations and lineup risk" },
      { key: "players.rookies", label: "Rookie Rankings", href: "/rookies", description: "Updated through the offseason" },
    ],
  },
  {
    key: "scoring",
    label: "Scoring",
    href: "/scoring",
    match: ["/scoring", "/schedule"],
    children: [
      { key: "scoring.scoreboard", label: "Live Scoreboard", href: "/scoring", description: "Every matchup this week" },
      { key: "scoring.my-matchup", label: "My Matchup", href: "/scoring/my", description: "Head-to-head live scoring" },
      { key: "scoring.nfl", label: "NFL Games", href: "/scoring/nfl", description: "Kickoffs, live scores and finals by week" },
      { key: "scoring.schedule", label: "Schedule", href: "/schedule", description: "Full season schedule" },
    ],
  },
  {
    key: "standings",
    label: "Standings",
    href: "/standings",
    match: ["/standings", "/playoffs"],
    children: [
      { key: "standings.standings", label: "Standings", href: "/standings" },
      { key: "standings.breakdown", label: "Standings Breakdown", href: "/standings/breakdown", description: "Division tables and the schedule grid" },
      { key: "standings.power", label: "Power Rankings", href: "/standings/power" },
      { key: "standings.playoffs", label: "Playoff Bracket & Odds", href: "/playoffs", description: "Updated daily" },
    ],
  },
  {
    key: "trades",
    label: "Trades",
    href: "/trades",
    match: ["/trades"],
    children: [
      { key: "trades.center", label: "Trade Center", href: "/trades", description: "Offers sent & received" },
      { key: "trades.propose", label: "Propose a Trade", href: "/trades/new" },
      { key: "trades.calculator", label: "Trade Calculator", href: "/trades/calculator", description: "Value with salary, picks & injuries" },
      { key: "trades.block", label: "Trade Block", href: "/trades/block" },
      { key: "trades.history", label: "Trade History", href: "/trades/history" },
    ],
  },
  {
    key: "transactions",
    label: "Transactions",
    href: "/transactions",
    match: ["/transactions", "/waivers"],
    children: [
      { key: "transactions.log", label: "Transaction Log", href: "/transactions" },
      { key: "transactions.waivers", label: "Waivers & FAB", href: "/waivers", description: "Pending claims and FAB budgets" },
    ],
  },
  {
    key: "draft",
    label: "Draft",
    href: "/draft",
    match: ["/draft"],
    children: [
      { key: "draft.center", label: "Draft Center", href: "/draft" },
      { key: "draft.rookie", label: "Rookie Draft Room", href: "/draft/rookie" },
      { key: "draft.auction", label: "Salary Auction Room", href: "/draft/auction" },
      { key: "draft.board", label: "My Big Board", href: "/draft/board" },
      { key: "draft.results", label: "Draft Results", href: "/draft/results" },
    ],
  },
  {
    key: "league",
    label: "League",
    href: "/league",
    overviewLabel: "League Hub",
    // the hub itself lights "Home"; the section lights on its sub-pages
    match: ["/league/", "/chat", "/managers", "/rules", "/recaps", "/history"],
    children: [
      { key: "league.chat", label: "League Chat", href: "/chat", description: "Live chat with the league" },
      { key: "league.managers", label: "Managers", href: "/managers", description: "Profiles & in-depth stats" },
      { key: "league.rules", label: "League Rules", href: "/rules" },
      { key: "league.suggestions", label: "Rule Suggestions", href: "/rules/suggestions", description: "Propose & vote on changes" },
      { key: "league.recaps", label: "Weekly Recaps", href: "/recaps" },
      { key: "league.history", label: "History & Records", href: "/history" },
    ],
  },
  {
    key: "commish",
    label: "Commish",
    href: "/commissioner",
    match: ["/commissioner"],
    commishOnly: true,
    children: [
      { key: "commish.home", label: "Commissioner Home", href: "/commissioner" },
      { key: "commish.settings", label: "League Settings", href: "/commissioner/settings" },
      { key: "commish.scoring", label: "Scoring Rules", href: "/commissioner/settings/scoring" },
      { key: "commish.members", label: "Members & Invites", href: "/commissioner/members" },
      { key: "commish.import", label: "Import League", href: "/commissioner/import", description: "Bring in rosters, scores and picks from a league file" },
      { key: "commish.rosters", label: "Rosters & Contracts", href: "/commissioner/rosters" },
      { key: "commish.trades", label: "Trades Review", href: "/commissioner/trades" },
      { key: "commish.schedule", label: "Schedule & Scores", href: "/commissioner/schedule" },
      { key: "commish.season", label: "Season & Phases", href: "/commissioner/season" },
      { key: "commish.system", label: "Emails & Jobs", href: "/commissioner/system" },
      { key: "commish.feedback", label: "Feedback Inbox", href: "/commissioner/feedback", description: "Reports sent with Send feedback" },
    ],
  },
];

/**
 * Whether a top-level section is the current one (its tab is highlighted). Query, hash and a trailing slash are
 * ignored; a match ending in "$" is exact, any other match is a path prefix.
 */
export function navItemActive(item: NavItem, path: string): boolean {
  const p = normalizePath(path);
  if (item.href === "/" && !item.match) return p === "/";
  return (item.match ?? [item.href]).some((m) => (m.endsWith("$") ? p === m.slice(0, -1) : p.startsWith(m)));
}

/**
 * The child link that matches the current path best (exact path, else the longest prefix), for highlighting
 * in the phone menu. Hrefs with a query string never win over their plain path (no search params here).
 */
export function activeChildHref(links: { href: string }[], path: string): string | null {
  let best: string | null = null;
  for (const l of links) {
    if (l.href.includes("?")) continue;
    const hit = l.href === "/" ? path === "/" : path === l.href || path.startsWith(l.href + "/");
    if (hit && (!best || l.href.length > best.length)) best = l.href;
  }
  return best;
}

/** Nav items visible to this user: commissioner-only items filtered, plus any child links the league disabled. */
export function visibleNav(isCommish: boolean, hiddenHrefs: string[] = []): NavItem[] {
  return MAIN_NAV.filter((i) => !i.commishOnly || isCommish).map((i) =>
    i.children && hiddenHrefs.length ? { ...i, children: i.children.filter((c) => !hiddenHrefs.includes(c.href)) } : i,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Phone tab bar (below md): Roster · Matchup · Players · Trades · League. The League tab opens the League hub (/league,
// Stage 3) and lights on it and every League sub-page. "/" is a redirect (LANDING), so it lights no tab; /settings/**
// lights no tab either.

export type TabKey = "roster" | "matchup" | "players" | "trades" | "league";

export interface PhoneTab {
  key: TabKey;
  label: string;
  /** where tapping the tab goes (also the tab's root page) */
  href: string;
  /** path prefixes owned by the tab, matched on whole segments (/team lights /team/picks but not /teams) */
  match: string[];
  /** paths owned only when they match exactly (e.g. "/" for the League tab) */
  exact?: string[];
}

export const PHONE_TABS: PhoneTab[] = [
  { key: "roster", label: "Roster", href: "/team", match: ["/team", "/teams"] },
  { key: "matchup", label: "Matchup", href: "/scoring/my", match: ["/scoring"] },
  { key: "players", label: "Players", href: "/players", match: ["/players", "/news", "/injuries"] },
  { key: "trades", label: "Trades", href: "/trades", match: ["/trades", "/waivers"] },
  {
    key: "league",
    label: "League",
    href: LEAGUE_HUB,
    match: [
      "/league",
      "/standings",
      "/schedule",
      "/playoffs",
      "/draft",
      "/rookies",
      "/managers",
      "/history",
      "/transactions",
      "/rules",
      "/recaps",
      "/chat",
      "/notifications",
      "/commissioner",
    ],
  },
];

/** Path without query, hash or trailing slash ("/" stays "/"). */
export function normalizePath(path: string): string {
  let p = (path || "/").split(/[?#]/)[0] || "/";
  if (!p.startsWith("/")) p = "/" + p;
  while (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

type TabLike = { href: string; match: string[]; exact?: string[] };

function ownsPath(tab: TabLike, p: string): boolean {
  // Legacy shape ({ href: "/", match: [] }) meant "/ exactly".
  const exact = tab.exact ?? (tab.href === "/" ? ["/"] : []);
  if (exact.includes(p)) return true;
  return tab.match.some((m) => m !== "/" && (p === m || p.startsWith(m + "/")));
}

/**
 * Whether a phone tab owns the path: whole path segments only, so /teams/… doesn't light "Trades" via /trades and
 * /x never lights the League tab through "/". Accepts (path, tab) and, for older callers, (tab, path).
 */
export function tabActive(path: string, tab: TabLike): boolean;
export function tabActive(tab: TabLike, path: string): boolean;
export function tabActive(a: string | TabLike, b: string | TabLike): boolean {
  const [path, tab] = typeof a === "string" ? [a, b as TabLike] : [b as string, a];
  return ownsPath(tab, normalizePath(path));
}

/** The tab the path belongs to (the longest matching prefix wins), or null (e.g. /settings/**). */
export function activeTabKey(path: string): TabKey | null {
  const p = normalizePath(path);
  let best: { key: TabKey; len: number } | null = null;
  for (const t of PHONE_TABS) {
    if ((t.exact ?? []).includes(p)) return t.key;
    for (const m of t.match) {
      if (m !== "/" && (p === m || p.startsWith(m + "/")) && (!best || m.length > best.len)) best = { key: t.key, len: m.length };
    }
  }
  return best?.key ?? null;
}

/** Each tab's root page: where the back circle goes on a cold load, and where a tab tap lands. */
export const BACK_ROOTS: Record<TabKey, string> = Object.fromEntries(PHONE_TABS.map((t) => [t.key, t.href])) as Record<TabKey, string>;

/** Pages that are tab roots besides the tab hrefs themselves ("/" only redirects, see LANDING). */
const EXTRA_ROOTS = ["/"];

/**
 * Whether the path is a tab root (the top bar shows the Message Board circle there instead of a back circle).
 * `/league`, `/team`, `/scoring/my`, `/players` and `/trades` always are (and "/", which redirects); pass
 * `myMatchupId` so the viewer's own matchup (`/scoring/<id>`, where /scoring/my lands) counts as the Matchup root too.
 */
export function isTabRoot(path: string, opts: { myMatchupId?: string | null } = {}): boolean {
  const p = normalizePath(path);
  if (PHONE_TABS.some((t) => t.href === p) || EXTRA_ROOTS.includes(p)) return true;
  return !!opts.myMatchupId && p === `/scoring/${opts.myMatchupId}`;
}

/** The root of the tab the path belongs to, else "/" (e.g. /settings/profile; "/" redirects to the landing page). */
export function backRootFor(path: string): string {
  const key = activeTabKey(path);
  return key ? BACK_ROOTS[key] : "/";
}
