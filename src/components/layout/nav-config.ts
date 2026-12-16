// League navigation config, shared by the desktop section bar (MAIN_NAV), the phone ⋯ sheet and the phone tab bar
// (PHONE_TABS), plus the one route → page name map (PAGE_TITLES) that the menus, CommishNav, ResearchTabs, PageHeader
// titles and page metadata read, so a destination has one name everywhere. Pure data and helpers only (no React),
// so it can be unit tested and imported from server code.

// ───────── Page names ─────────

/**
 * A page's one name. `title`: its PageHeader title, its metadata title and its label in every menu. `short`: the
 * scrolled phone top bar's title when the full one is wider than the bar's centred slot (114px at 360 in 17px caps),
 * and the label in a tab row of sibling pages (CommishNav: "League Settings" → "Settings").
 */
export interface PageName {
  title: string;
  short?: string;
}

/**
 * Every fixed route's name, by path (no query, no trailing slash). Pages named by their data — a team (the Roster
 * switcher, /teams/<id>), a player, a manager, a trade, a draft room, the League hub (the league's name) — are not
 * listed; Research's sub-tabs are in RESEARCH_PAGES (the section page itself is "Research").
 */
export const PAGE_TITLES = {
  // Roster
  "/team": { title: "Roster" },
  "/team/insights": { title: "Lineup Insights", short: "Insights" },
  "/team/contracts": { title: "Contracts & Cap", short: "Contracts" },
  "/team/picks": { title: "Draft Picks", short: "Picks" },
  "/team/keepers": { title: "Keepers" },
  "/teams": { title: "All Teams" },
  "/teams/grid": { title: "Roster Grid" },
  // Research (one PageHeader over its seven sub-tabs)
  "/research": { title: "Research" },
  // Scoring
  "/scoring": { title: "Scores" },
  "/scoring/my": { title: "My Matchup", short: "Matchup" },
  "/scoring/nfl": { title: "NFL Games" },
  "/schedule": { title: "Schedule" },
  // Standings
  "/standings": { title: "Standings" },
  "/standings/breakdown": { title: "Standings Breakdown", short: "Breakdown" },
  "/standings/power": { title: "Power Rankings", short: "Power" },
  "/playoffs": { title: "Playoff Bracket", short: "Bracket" },
  // Moves, trades and transactions
  "/moves": { title: "Moves" },
  "/trades/new": { title: "Propose a Trade", short: "Propose" },
  "/trades/calculator": { title: "Trade Calculator", short: "Calculator" },
  "/trades/block": { title: "Trade Block", short: "Block" },
  "/trades/history": { title: "Trade History", short: "History" },
  "/transactions": { title: "Transactions" },
  "/waivers": { title: "Waivers & Budget", short: "Waivers" },
  // Draft
  "/draft": { title: "Draft Center" },
  "/draft/rookie": { title: "Rookie Draft Room", short: "Draft Room" },
  "/draft/auction": { title: "Auction Room" },
  "/draft/board": { title: "My Big Board" },
  "/draft/results": { title: "Draft Results", short: "Results" },
  "/draft/lottery": { title: "Draft Lottery", short: "Lottery" },
  "/rookies": { title: "Rookie Rankings", short: "Rookies" },
  // League
  "/chat": { title: "Message Board" },
  "/managers": { title: "Managers" },
  "/rules": { title: "Rules" },
  "/rules/suggestions": { title: "Rule Suggestions", short: "Suggestions" },
  "/recaps": { title: "Weekly Recaps", short: "Recaps" },
  "/history": { title: "History" },
  "/notifications": { title: "Notifications" },
  // Account (outside every tab and section)
  "/settings/profile": { title: "Profile & Team", short: "Profile" },
  "/settings/notifications": { title: "Alert Settings", short: "Alerts" },
  // Commissioner (CommishNav shows the short names, in COMMISH_PAGES order)
  "/commissioner": { title: "Commissioner", short: "Home" },
  "/commissioner/settings": { title: "League Settings", short: "Settings" },
  "/commissioner/settings/scoring": { title: "Scoring Rules", short: "Scoring" },
  "/commissioner/members": { title: "Members" },
  "/commissioner/rosters": { title: "Rosters" },
  "/commissioner/trades": { title: "Trade Review", short: "Trades" },
  "/commissioner/schedule": { title: "Schedule" },
  "/commissioner/season": { title: "Season" },
  "/commissioner/system": { title: "System" },
  "/commissioner/feedback": { title: "Feedback" },
  "/commissioner/import": { title: "Import League", short: "Import" },
  "/commissioner/import/accuracy": { title: "Import Accuracy", short: "Accuracy" },
} as const satisfies Record<string, PageName>;

export type PagePath = keyof typeof PAGE_TITLES;

/** The page name for a path (query, hash and a trailing slash ignored), or null for a page named by its data. */
export function pageName(path: string): PageName | null {
  return (PAGE_TITLES as Record<string, PageName>)[normalizePath(path)] ?? null;
}

/** One page of an ordered family (Research's sub-tabs, the commissioner's pages): its menu key, address and name. */
export interface FamilyPage extends PageName {
  key: string;
  href: string;
  /** what the page holds (menu sub-line) */
  description?: string;
}

/**
 * Research's seven sub-tabs, in strip order (ResearchTabs and the desktop Research menu read this). The section
 * itself is "Research" (PAGE_TITLES["/research"]); a sub-page's metadata title is "<tab> · Research". Keys keep the
 * desktop menu's old "players.*" ids.
 */
export const RESEARCH_PAGES: readonly FamilyPage[] = [
  { key: "players.news", title: "News", href: "/research", description: "Latest headlines and analysis" },
  { key: "players.injuries", title: "Injuries", href: "/research/injuries", description: "League-wide injury tracker" },
  { key: "players.all", title: "Stats", href: "/research/stats", description: "Search every NFL player" },
  { key: "players.rankings", title: "Rankings", href: "/research/rankings", description: "Dynasty, rest-of-season and weekly ranks" },
  { key: "players.trends", title: "Trends", href: "/research/trends", description: "Most added / dropped, hot & cold" },
  { key: "players.adp", title: "ADP", href: "/research/adp", description: "Where dynasty startup drafts take each player" },
  { key: "players.depth-charts", title: "Depth Charts", href: "/research/depth-charts", description: "Every NFL team's depth chart" },
];

/** Injuries grouped by game: this week's Out, Doubtful and Questionable players (the old Inactives view). */
export const OUT_AND_QUESTIONABLE = "/research/injuries?by=game";

const commish = (key: string, href: PagePath, description: string): FamilyPage => ({ key, href, description, ...PAGE_TITLES[href] });

/** The commissioner's pages in one order everywhere (CommishNav's strip shows `short ?? title`; the desktop menu `title`). */
export const COMMISH_PAGES: readonly FamilyPage[] = [
  commish("commish.home", "/commissioner", "Needs attention, shortcuts and recent actions"),
  commish("commish.settings", "/commissioner/settings", "Every league rule, with version history"),
  commish("commish.scoring", "/commissioner/settings/scoring", "Points for every stat, bonuses and presets"),
  commish("commish.members", "/commissioner/members", "Managers, invites and dues"),
  commish("commish.rosters", "/commissioner/rosters", "Contracts, adds, drops and picks for any team"),
  commish("commish.trades", "/commissioner/trades", "Approve, veto or reverse trades · every action is logged"),
  commish("commish.schedule", "/commissioner/schedule", "Matchups and score adjustments"),
  commish("commish.season", "/commissioner/season", "League phase, league week, keeper window and rollover"),
  commish("commish.system", "/commissioner/system", "Jobs, data feeds, email and the action log"),
  commish("commish.feedback", "/commissioner/feedback", "Reports sent with Send Feedback"),
  commish("commish.import", "/commissioner/import", "Bring in rosters, scores and picks from a league file"),
];

// ───────── Desktop sections ─────────

/** A desktop section's child link. `key` is stable across wording / href changes (tests pin the keys, not labels). */
export interface NavChild {
  key: string;
  label: string;
  href: string;
  description?: string;
}

export interface NavItem {
  /** Stable id (e.g. "players"); children use "<section>.<child>" (e.g. "players.news"). */
  key: string;
  label: string;
  href: string;
  /** path prefixes that mark this tab active ("…$" = that path exactly) */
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

/** The League hub (Stage 3): the desktop League section, the logo / wordmark and the phone League tab open it. */
export const LEAGUE_HUB = "/league";

/** A child named by the title map: its label is the page's title. */
const page = (key: string, href: PagePath, description?: string): NavChild => ({ key, label: PAGE_TITLES[href].title, href, ...(description ? { description } : {}) });
const family = (p: FamilyPage): NavChild => ({ key: p.key, label: p.title, href: p.href, ...(p.description ? { description: p.description } : {}) });

export const MAIN_NAV: NavItem[] = [
  // no "Home": the League section and the logo own the League hub (/league)
  {
    key: "roster",
    label: "Roster",
    href: "/team",
    match: ["/team"],
    children: [
      page("roster.lineup", "/team", "Set your lineup, view stats"),
      page("roster.insights", "/team/insights", "Start/sit help, injury & bye alerts"),
      page("roster.contracts", "/team/contracts", "Salaries, years, cap space"),
      page("roster.picks", "/team/picks", "Your rookie picks (3 years)"),
      page("roster.keepers", "/team/keepers", "End-of-year keeper designations"),
      page("roster.all-teams", "/teams", "Every roster in the league"),
      page("roster.grid", "/teams/grid", "Every roster side by side"),
    ],
  },
  {
    // the Research tab's seven sub-tabs (the key stays "players" for tests); Free Agents lives under Transactions and
    // Rookie Rankings under Draft
    key: "players",
    label: PAGE_TITLES["/research"].title,
    href: "/research",
    match: ["/research", "/players", "/news", "/injuries"],
    children: [
      ...RESEARCH_PAGES.map(family),
      { key: "players.inactives", label: "Out & Questionable", href: OUT_AND_QUESTIONABLE, description: "This week's injury designations and lineup risk" },
    ],
  },
  {
    // the phone Matchup tab: Scores, my matchup, NFL games and the schedule
    key: "scoring",
    label: "Scoring",
    href: "/scoring",
    match: ["/scoring", "/schedule"],
    children: [
      page("scoring.scoreboard", "/scoring", "Every matchup this week, live"),
      page("scoring.my-matchup", "/scoring/my", "Head-to-head live scoring"),
      page("scoring.nfl", "/scoring/nfl", "Kickoffs, live scores and finals by week"),
      page("scoring.schedule", "/schedule", "Full season schedule"),
    ],
  },
  {
    key: "standings",
    label: "Standings",
    href: "/standings",
    match: ["/standings", "/playoffs"],
    children: [
      page("standings.standings", "/standings"),
      page("standings.breakdown", "/standings/breakdown", "Division tables and the schedule grid"),
      page("standings.power", "/standings/power"),
      page("standings.playoffs", "/playoffs", "Seeds, bracket and playoff odds, updated daily"),
    ],
  },
  {
    // the Trade Center is Moves › Trades. /moves lights this section only on its Trades segment (activeSectionKey)
    key: "trades",
    label: "Trades",
    href: "/moves?seg=trades",
    match: ["/trades", "/moves"],
    children: [
      { key: "trades.center", label: "Trades", href: "/moves?seg=trades", description: "Offers sent & received" },
      page("trades.propose", "/trades/new"),
      page("trades.calculator", "/trades/calculator", "Value with salary, picks & injuries"),
      page("trades.block", "/trades/block"),
      page("trades.history", "/trades/history"),
    ],
  },
  {
    // Moves › Waivers (/moves, /moves?seg=waivers) lights this section too, like /waivers (activeSectionKey)
    key: "transactions",
    label: "Transactions",
    href: "/transactions",
    match: ["/transactions", "/waivers"],
    children: [
      page("transactions.log", "/transactions", "Every add, drop, trade and claim"),
      page("transactions.waivers", "/waivers", "Pending claims and waiver budgets"),
      // the free-agent list on Moves › Waivers
      { key: "transactions.free-agents", label: "Free Agents", href: "/moves?seg=waivers", description: "Add players & place waiver bids" },
    ],
  },
  {
    key: "draft",
    label: "Draft",
    href: "/draft",
    match: ["/draft", "/rookies"],
    children: [
      page("draft.center", "/draft"),
      page("draft.rookie", "/draft/rookie"),
      page("draft.auction", "/draft/auction", "The salary auction"),
      page("draft.board", "/draft/board"),
      page("draft.results", "/draft/results"),
      page("draft.rookies", "/rookies", "Updated through the offseason"),
    ],
  },
  {
    key: "league",
    label: "League",
    href: LEAGUE_HUB,
    overviewLabel: "League Hub",
    // the hub exactly ("$") and its sub-pages, never /leagues
    match: ["/league$", "/league/", "/chat", "/managers", "/rules", "/recaps", "/history"],
    children: [
      page("league.chat", "/chat", "Live chat with the league"),
      page("league.managers", "/managers", "Profiles & in-depth stats"),
      page("league.rules", "/rules", "The league's rulebook"),
      page("league.suggestions", "/rules/suggestions", "Propose & vote on changes"),
      page("league.recaps", "/recaps", "Every week's recap by the League Journalist"),
      page("league.history", "/history", "Champions, records and past seasons"),
    ],
  },
  {
    key: "commish",
    label: "Commish",
    href: "/commissioner",
    match: ["/commissioner"],
    commishOnly: true,
    children: COMMISH_PAGES.map(family),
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
 * `/research/injuries?by=game`) matches only with `search` given, on its exact path with every one of its params
 * present in the page's query, and then beats its plain path. Without `search`, query hrefs never win (older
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
      if (q && hp === p && queryHas(q, hq)) score = 100_000 + l.href.length;
    } else if (hp === "/" ? p === "/" : p === hp || p.startsWith(hp + "/")) score = hp.length;
    if (score > bestScore) {
      best = l.href;
      bestScore = score;
    }
  }
  return best;
}

/** Whether every param of the query string `want` ("a=1&b=2") is in `q` with that value. */
function queryHas(q: URLSearchParams, want: string): boolean {
  return [...new URLSearchParams(want)].every(([k, v]) => q.get(k) === v);
}

/** The page's query: the one inside `path` (if any) plus `search`, with the Moves default segment filled in. */
function pageQuery(path: string, search = ""): URLSearchParams {
  const inPath = path.split("#")[0].split("?")[1] ?? "";
  const q = new URLSearchParams(inPath);
  for (const [k, v] of new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)) q.set(k, v);
  if (normalizePath(path) === MOVES && q.get("seg") !== "trades") q.set("seg", "waivers");
  return q;
}

/** The Moves tab (Stage 4): one page, two segments (`?seg=waivers` = the default, `?seg=trades`). */
export const MOVES = "/moves";

/**
 * The desktop section that is current (its tab underlined; the ⋯ sheet opens it), reading the query too:
 * `/moves?seg=trades` → Trades; `/moves` on Waivers (`seg=waivers` or no `seg`, the default segment) → Transactions,
 * the same section as /waivers (Free Agents lives there); every other page by the sections' `match` lists
 * (`navItemActive`), so `/research/**` → Research ("players") and `/rookies` → Draft. `items` defaults to every
 * section; null when none matches (e.g. /settings/profile).
 */
export function activeSectionKey(path: string, search = "", items: NavItem[] = MAIN_NAV): string | null {
  const p = normalizePath(path);
  if (p === MOVES) {
    const want = pageQuery(path, search).get("seg") === "trades" ? "trades" : "transactions";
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

// ───────── Shell exceptions ─────────

/**
 * Pages that already show this week's league games, so the desktop score ticker hides there (I-027): the Scores page,
 * the schedule's All Games view and the League hub (its This Week module). Exact paths; a query must match too. The
 * matchup pages (/scoring/my, /scoring/<id>) keep the ticker as their game switcher.
 */
export const TICKER_HIDDEN: readonly string[] = ["/scoring", "/schedule?view=all", "/schedule?view=league", LEAGUE_HUB];

/** Whether the score ticker hides on this page (`path` may carry its query; `search` adds to it). */
export function tickerHidden(path: string, search = ""): boolean {
  const p = normalizePath(path);
  const q = pageQuery(path, search);
  return TICKER_HIDDEN.some((h) => {
    const [hp, hq] = h.split("?");
    return hp === p && (hq === undefined || queryHas(q, hq));
  });
}

/**
 * Pages whose header already shows the viewer's own team, so the desktop top bar's team chip hides there (I-032):
 * the Roster and its sub-pages, the viewer's /teams/<id>, Moves, the viewer's matchup (/scoring/my lands on
 * /scoring/<myMatchupId>), the schedule on the viewer's own games (/schedule without `view=all|league` and without
 * another `team`: its season bar has the record) and the viewer's manager profile (/managers/<myUserId>: its KPI has
 * the record) — FF-18. `path` may carry its query; `search` adds to it.
 */
export function isOwnTeamPage(
  path: string,
  opts: { myTeamId?: string | null; myMatchupId?: string | null; myUserId?: string | null; search?: string } = {},
): boolean {
  const p = normalizePath(path);
  if (p === "/team" || p.startsWith("/team/") || p === MOVES || p === "/scoring/my") return true;
  if (opts.myTeamId && p === `/teams/${opts.myTeamId}`) return true;
  if (opts.myUserId && p === `/managers/${opts.myUserId}`) return true;
  if (opts.myTeamId && p === "/schedule") {
    const q = pageQuery(path, opts.search);
    const view = q.get("view");
    const team = q.get("team");
    if (view !== "all" && view !== "league" && (!team || team === opts.myTeamId)) return true;
  }
  return !!opts.myMatchupId && p === `/scoring/${opts.myMatchupId}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Phone tab bar (below md), Stage 4: Roster · Matchup · Research · Moves · League. Research (/research: News,
// Injuries, Stats, Rankings, Trends, ADP, Depth Charts) also owns the player pages and the old list addresses that
// redirect there; Moves (/moves: Waivers · Trades) owns the trade and waiver pages; Matchup owns the scoring pages and
// the schedule (the desktop Scoring section). The League tab opens the League hub (/league) and lights on it and every
// League sub-page. "/" is a redirect (LANDING), so it lights no tab; /settings/** lights no tab either.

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
  { key: "matchup", label: "Matchup", href: "/scoring/my", match: ["/scoring", "/schedule"] },
  { key: "research", label: "Research", href: RESEARCH, match: [RESEARCH, "/players", "/news", "/injuries"] },
  { key: "moves", label: "Moves", href: MOVES, match: [MOVES, "/trades", "/waivers"] },
  {
    key: "league",
    label: "League",
    href: LEAGUE_HUB,
    match: [
      "/league",
      "/standings",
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
