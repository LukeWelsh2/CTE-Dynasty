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
    // Stage 4: the Players section opens Research (/research/stats = every player); Free Agents opens Moves › Waivers
    key: "players",
    label: "Players",
    href: "/research/stats",
    match: ["/research", "/players", "/news", "/injuries", "/rookies"],
    children: [
      { key: "players.all", label: "All Players", href: "/research/stats", description: "Search every NFL player" },
      { key: "players.free-agents", label: "Free Agents", href: "/moves?seg=waivers", description: "Add players & place waiver bids" },
      { key: "players.rankings", label: "Player Rankings", href: "/research/rankings", description: "Dynasty, rest-of-season and weekly ranks" },
      { key: "players.trends", label: "Roster Trends", href: "/research/trends", description: "Most added / dropped, hot & cold" },
      { key: "players.depth-charts", label: "Depth Charts", href: "/research/depth-charts", description: "Every NFL team's depth chart" },
      { key: "players.news", label: "Player News", href: "/research", description: "Latest headlines and analysis" },
      { key: "players.injuries", label: "Injury Report", href: "/research/injuries", description: "League-wide injury tracker" },
      { key: "players.inactives", label: "Out & Questionable", href: "/research/injuries?view=inactives", description: "This week's injury designations and lineup risk" },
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
    // Stage 4: the Trade Center is Moves › Trades. /moves lights this section only on its Trades segment (activeSectionKey)
    key: "trades",
    label: "Trades",
    href: "/moves?seg=trades",
    match: ["/trades", "/moves"],
    children: [
      { key: "trades.center", label: "Trade Center", href: "/moves?seg=trades", description: "Offers sent & received" },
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
      { key: "transactions.waivers", label: "Waivers & Budget", href: "/waivers", description: "Pending claims and waiver budgets" },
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
 * The child link that matches the current page best, for highlighting in the desktop menus and the phone ⋯ sheet:
 * the exact path, else the longest path prefix. A child whose href carries a query (`/moves?seg=trades`,
 * `/research/injuries?view=inactives`) matches only with `search` given, on its exact path with every one of its
 * params present in the page's query, and then beats its plain path. Without `search`, query hrefs never win (older
 * callers). `path` may carry its own query; `search` adds to it. The Moves page's default segment counts as given
 * (`/moves` = `/moves?seg=waivers`).
 */
export function activeChildHref(links: { href: string }[], path: string, search?: string): string | null {
  const p = normalizePath(path);
  const q = search === undefined ? null : pageQuery(path, search);
  let best: string | null = null;
  let bestScore = -1;
  for (const l of links) {
    const [hp, hq] = l.href.split("?");
    let score = -1;
    if (hq !== undefined) {
      if (q && hp === p && [...new URLSearchParams(hq)].every(([k, v]) => q.get(k) === v)) score = 100_000 + l.href.length;
    } else if (hp === "/" ? p === "/" : p === hp || p.startsWith(hp + "/")) score = hp.length;
    if (score > bestScore) {
      best = l.href;
      bestScore = score;
    }
  }
  return best;
}

/** The page's query: the one inside `path` (if any) plus `search`, with the Moves default segment filled in. */
function pageQuery(path: string, search = ""): URLSearchParams {
  const inPath = (path.split("#")[0].split("?")[1] ?? "");
  const q = new URLSearchParams(inPath);
  for (const [k, v] of new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)) q.set(k, v);
  if (normalizePath(path) === MOVES && q.get("seg") !== "trades") q.set("seg", "waivers");
  return q;
}

/** The Moves tab (Stage 4): one page, two segments (`?seg=waivers` = the default, `?seg=trades`). */
export const MOVES = "/moves";

/**
 * The desktop section that is current (its tab underlined; the ⋯ sheet opens it), reading the query too:
 * `/moves?seg=trades` → Trades; `/moves` on Waivers (`seg=waivers` or no `seg`, the default segment) → Players (Free
 * Agents lives there); every other page by the sections' `match` lists (`navItemActive`), so `/research/**` → Players and
 * `/waivers` → Transactions. `items` defaults to every section; null when none matches (e.g. /settings/profile).
 */
export function activeSectionKey(path: string, search = "", items: NavItem[] = MAIN_NAV): string | null {
  const p = normalizePath(path);
  if (p === MOVES) {
    const want = pageQuery(path, search).get("seg") === "trades" ? "trades" : "players";
    if (items.some((i) => i.key === want)) return want;
  }
  return items.find((i) => navItemActive(i, p))?.key ?? null;
}

/** Nav items visible to this user: commissioner-only items filtered, plus any child links the league disabled. */
export function visibleNav(isCommish: boolean, hiddenHrefs: string[] = []): NavItem[] {
  return MAIN_NAV.filter((i) => !i.commishOnly || isCommish).map((i) =>
    i.children && hiddenHrefs.length ? { ...i, children: i.children.filter((c) => !hiddenHrefs.includes(c.href)) } : i,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Phone tab bar (below md), Stage 4: Roster · Matchup · Research · Moves · League. Research (/research: News, Stats,
// Rankings, Depth Charts, Trends, ADP, Injuries) also owns the player pages and the old list addresses that redirect
// there; Moves (/moves: Waivers · Trades) owns the trade and waiver pages. The League tab opens the League hub
// (/league) and lights on it and every League sub-page. "/" is a redirect (LANDING), so it lights no tab; /settings/**
// lights no tab either.

export type TabKey = "roster" | "matchup" | "research" | "moves" | "league";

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

/** Research's root page (News); its sub-tabs (/research/<sub>) are roots of the same tab. */
export const RESEARCH = "/research";

export const PHONE_TABS: PhoneTab[] = [
  { key: "roster", label: "Roster", href: "/team", match: ["/team", "/teams"] },
  { key: "matchup", label: "Matchup", href: "/scoring/my", match: ["/scoring"] },
  { key: "research", label: "Research", href: RESEARCH, match: [RESEARCH, "/players", "/news", "/injuries"] },
  { key: "moves", label: "Moves", href: MOVES, match: [MOVES, "/trades", "/waivers"] },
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

/** Research's sub-tabs (/research/stats, /research/rankings, …): one segment under /research, siblings of News. */
export function isResearchRoot(path: string): boolean {
  const p = normalizePath(path);
  return p === RESEARCH || /^\/research\/[^/]+$/.test(p);
}

/**
 * Whether the path is a tab root (the top bar shows the Message Board circle there instead of a back circle).
 * `/league`, `/team`, `/scoring/my`, `/research` (and each Research sub-tab) and `/moves` always are (and "/", which
 * redirects); pass `myMatchupId` so the viewer's own matchup (`/scoring/<id>`, where /scoring/my lands) counts as the
 * Matchup root too.
 */
export function isTabRoot(path: string, opts: { myMatchupId?: string | null } = {}): boolean {
  const p = normalizePath(path);
  if (PHONE_TABS.some((t) => t.href === p) || EXTRA_ROOTS.includes(p) || isResearchRoot(p)) return true;
  return !!opts.myMatchupId && p === `/scoring/${opts.myMatchupId}`;
}

/** The root of the tab the path belongs to, else "/" (e.g. /settings/profile; "/" redirects to the landing page). */
export function backRootFor(path: string): string {
  const key = activeTabKey(path);
  return key ? BACK_ROOTS[key] : "/";
}
