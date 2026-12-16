// Navigation config (src/components/layout/nav-config.ts): which phone tab every route family lights (Stage 4:
// Roster · Matchup · Research · Moves · League), the tab roots the back circle falls back to, a pin of every desktop
// MAIN_NAV section and child by its stable key (not its label, so wording can change without losing an entry), the
// one route → page name map that the menus read (PAGE_TITLES, RESEARCH_PAGES, COMMISH_PAGES: a destination has one
// name everywhere), the desktop section that lights with the query (activeSectionKey), the shell's exceptions (the
// score ticker's hidden pages, the team chip's own-team pages), and where the old list addresses redirect
// (src/lib/players/links.ts, plan §3.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACK_ROOTS,
  COMMISH_PAGES,
  LANDING,
  MOVES,
  OUT_AND_QUESTIONABLE,
  PAGE_TITLES,
  RESEARCH,
  RESEARCH_PAGES,
  LEAGUE_HUB,
  MAIN_NAV,
  PHONE_TABS,
  TICKER_HIDDEN,
  activeChildHref,
  activeSectionKey,
  activeTabKey,
  backRootFor,
  isOwnTeamPage,
  isResearchRoot,
  isTabRoot,
  navItemActive,
  normalizePath,
  pageName,
  tabActive,
  tickerHidden,
  visibleNav,
  type TabKey,
} from "@/components/layout/nav-config";
import { ACQUIRE_STATUSES, isAcquireStatus, playersRedirectTarget, tradesRedirectTarget } from "@/lib/players/links";
import nextConfig from "../next.config";

// Every route family in the app (one representative path each) → the one tab it lights, or null for none.
const ROUTES: [string, TabKey | null][] = [
  // League (opens the hub, /league; "/" only redirects — to the Roster or the hub — and lights nothing)
  ["/", null],
  ["/league", "league"],
  ["/standings", "league"],
  ["/standings/breakdown", "league"],
  ["/standings/power", "league"],
  ["/playoffs", "league"],
  ["/draft", "league"],
  ["/draft/rookie", "league"],
  ["/draft/auction", "league"],
  ["/draft/board", "league"],
  ["/draft/results", "league"],
  ["/draft/lottery", "league"],
  ["/rookies", "league"],
  ["/managers", "league"],
  ["/managers/u1", "league"],
  ["/history", "league"],
  ["/transactions", "league"],
  ["/transactions/export", "league"],
  ["/rules", "league"],
  ["/rules/suggestions", "league"],
  ["/rules/suggestions/s1", "league"],
  ["/recaps", "league"],
  ["/recaps/7", "league"],
  ["/chat", "league"],
  ["/notifications", "league"],
  ["/commissioner", "league"],
  ["/commissioner/settings", "league"],
  ["/commissioner/settings/scoring", "league"],
  ["/commissioner/members", "league"],
  ["/commissioner/import", "league"],
  ["/commissioner/import/x1", "league"],
  ["/commissioner/import/accuracy", "league"],
  ["/commissioner/rosters", "league"],
  ["/commissioner/trades", "league"],
  ["/commissioner/schedule", "league"],
  ["/commissioner/season", "league"],
  ["/commissioner/system", "league"],
  ["/commissioner/feedback", "league"],
  // Roster
  ["/team", "roster"],
  ["/team/insights", "roster"],
  ["/team/contracts", "roster"],
  ["/team/picks", "roster"],
  ["/team/keepers", "roster"],
  ["/teams", "roster"],
  ["/teams/t1", "roster"],
  ["/teams/grid", "roster"],
  // Matchup
  ["/scoring", "matchup"],
  ["/scoring/my", "matchup"],
  ["/scoring/m1", "matchup"],
  ["/scoring/nfl", "matchup"],
  // the schedule sits with the scoring pages, as in the desktop Scoring section
  ["/schedule", "matchup"],
  // Research (the tab root and its sub-tabs; the player pages and the old list addresses that redirect here)
  ["/research", "research"],
  ["/research/stats", "research"],
  ["/research/rankings", "research"],
  ["/research/depth-charts", "research"],
  ["/research/trends", "research"],
  ["/research/adp", "research"],
  ["/research/injuries", "research"],
  ["/players", "research"],
  ["/players/p1", "research"],
  ["/players/rankings", "research"],
  ["/players/trends", "research"],
  ["/players/depth-charts", "research"],
  ["/players/inactives", "research"],
  ["/news", "research"],
  ["/injuries", "research"],
  // Moves (both segments live on /moves; the trade and waiver pages)
  ["/moves", "moves"],
  ["/trades", "moves"],
  ["/trades/tr1", "moves"],
  ["/trades/new", "moves"],
  ["/trades/calculator", "moves"],
  ["/trades/block", "moves"],
  ["/trades/history", "moves"],
  ["/waivers", "moves"],
  ["/waivers/fab/x", "moves"],
  // none
  ["/settings", null],
  ["/settings/profile", null],
  ["/settings/notifications", null],
  ["/preview", null],
  ["/login", null],
  ["/x", null],
  ["/researchx", null],
  ["/movesx", null],
];

test("phone tabs: the Stage-4 set, in order, with their labels and roots", () => {
  assert.deepEqual(
    PHONE_TABS.map((t) => [t.key, t.label, t.href]),
    [
      ["roster", "Roster", "/team"],
      ["matchup", "Matchup", "/scoring/my"],
      ["research", "Research", "/research"],
      ["moves", "Moves", "/moves"],
      ["league", "League", "/league"],
    ],
  );
  assert.equal(RESEARCH, "/research");
  assert.equal(MOVES, "/moves");
  assert.deepEqual(BACK_ROOTS, { roster: "/team", matchup: "/scoring/my", research: "/research", moves: "/moves", league: "/league" });
});

test("phone tabs: every route family lights exactly the expected tab (or none)", () => {
  for (const [path, want] of ROUTES) {
    const lit = PHONE_TABS.filter((t) => tabActive(path, t)).map((t) => t.key);
    assert.deepEqual(lit, want ? [want] : [], `${path} lights ${JSON.stringify(lit)}`);
    assert.equal(activeTabKey(path), want, `activeTabKey(${path})`);
  }
});

test("phone tabs: whole segments only, '/' lights nothing, queries / hashes / trailing slashes ignored", () => {
  const tab = (k: TabKey) => PHONE_TABS.find((t) => t.key === k)!;
  // "/" redirects (Roster or the hub), so no tab owns it; the hub and its hash do
  assert.equal(tabActive("/", tab("league")), false);
  assert.equal(tabActive("/league", tab("league")), true);
  assert.equal(tabActive("/league#notes", tab("league")), true);
  assert.equal(tabActive("/x", tab("league")), false);
  assert.equal(tabActive("/settings/profile", tab("league")), false);
  // a prefix that isn't a whole segment doesn't count
  assert.equal(tabActive("/teamsx", tab("roster")), false);
  assert.equal(tabActive("/tradesy", tab("moves")), false);
  assert.equal(tabActive("/movesx", tab("moves")), false);
  assert.equal(tabActive("/researchers", tab("research")), false);
  assert.equal(tabActive("/leagues", tab("league")), false);
  assert.equal(activeTabKey("/scoringx"), null);
  // normalisation
  assert.equal(normalizePath("/team/?week=3#x"), "/team");
  assert.equal(normalizePath(""), "/");
  assert.equal(activeTabKey("/waivers#results"), "moves");
  assert.equal(activeTabKey("/team/keepers#league"), "roster");
  assert.equal(activeTabKey("/players?status=available"), "research");
  assert.equal(activeTabKey("/moves?seg=trades&tab=sent"), "moves");
  assert.equal(activeTabKey("/research/injuries?view=inactives"), "research");
  assert.equal(activeTabKey("/?tab=x"), null);
  assert.equal(activeTabKey("/league?x=1#notes"), "league");
  // the legacy argument order (tab, path) still works
  assert.equal(tabActive(tab("roster"), "/team/picks"), true);
  assert.equal(tabActive({ href: "/", match: [] }, "/"), true);
  assert.equal(tabActive({ href: "/", match: [] }, "/team"), false);
});

test("tab roots and the back circle's fallback", () => {
  for (const p of ["/", "/league", "/team", "/scoring/my", "/research", "/moves", "/moves?seg=trades", "/team/", "/team?week=4"]) assert.equal(isTabRoot(p), true, p);
  // Research's sub-tabs are roots of the same tab (the strip switches them; no back circle)
  for (const p of ["/research/stats", "/research/rankings", "/research/depth-charts", "/research/trends", "/research/adp", "/research/injuries?view=inactives"])
    assert.equal(isTabRoot(p), true, p);
  for (const p of ["/standings", "/team/contracts", "/trades/history", "/trades/tr1", "/waivers", "/scoring", "/scoring/m1", "/players/p1", "/settings/profile", "/chat"])
    assert.equal(isTabRoot(p), false, p);
  // the old tab roots only redirect now
  for (const p of ["/players", "/trades"]) assert.equal(isTabRoot(p), false, p);
  assert.equal(isResearchRoot("/research/stats/"), true);
  assert.equal(isResearchRoot("/research/x/y"), false);
  assert.equal(isResearchRoot("/researchx"), false);
  // the viewer's own matchup is the Matchup root (where /scoring/my lands); another game is not
  assert.equal(isTabRoot("/scoring/m1", { myMatchupId: "m1" }), true);
  assert.equal(isTabRoot("/scoring/m2", { myMatchupId: "m1" }), false);
  assert.equal(isTabRoot("/scoring/m1", { myMatchupId: null }), false);

  assert.equal(backRootFor("/standings"), "/league");
  assert.equal(backRootFor("/commissioner/import/accuracy"), "/league");
  assert.equal(backRootFor("/chat"), "/league");
  assert.equal(backRootFor("/team/contracts"), "/team");
  assert.equal(backRootFor("/teams/grid"), "/team");
  assert.equal(backRootFor("/trades/history"), "/moves");
  assert.equal(backRootFor("/waivers/fab/x"), "/moves");
  assert.equal(backRootFor("/scoring/nfl"), "/scoring/my");
  assert.equal(backRootFor("/schedule"), "/scoring/my");
  assert.equal(backRootFor("/players/p1"), "/research");
  assert.equal(backRootFor("/players/inactives"), "/research");
  assert.equal(backRootFor("/settings/profile"), "/");
  // every route's fallback is its tab's root
  for (const [path, key] of ROUTES) assert.equal(backRootFor(path), key ? BACK_ROOTS[key] : "/", path);
});

// The desktop MAIN_NAV, pinned by key: sections in order, each with its children in order. A wording change keeps
// these; removing or reordering an entry fails here on purpose.
// No "Home" section (the League section and the logo own the hub); the Research section keeps the key "players" with
// the seven sub-tabs plus Out & Questionable; Free Agents sits under Transactions and Rookie Rankings under Draft.
const MAIN_NAV_KEYS: [string, string[]][] = [
  ["roster", ["roster.lineup", "roster.insights", "roster.contracts", "roster.picks", "roster.keepers", "roster.all-teams", "roster.grid"]],
  [
    "players",
    ["players.news", "players.injuries", "players.all", "players.rankings", "players.trends", "players.adp", "players.depth-charts", "players.inactives"],
  ],
  ["scoring", ["scoring.scoreboard", "scoring.my-matchup", "scoring.nfl", "scoring.schedule"]],
  ["standings", ["standings.standings", "standings.breakdown", "standings.power", "standings.playoffs"]],
  ["trades", ["trades.center", "trades.propose", "trades.calculator", "trades.block", "trades.history"]],
  ["transactions", ["transactions.log", "transactions.waivers", "transactions.free-agents"]],
  ["draft", ["draft.center", "draft.rookie", "draft.auction", "draft.board", "draft.results", "draft.rookies"]],
  ["league", ["league.chat", "league.managers", "league.rules", "league.suggestions", "league.recaps", "league.history"]],
  [
    "commish",
    [
      "commish.home",
      "commish.settings",
      "commish.scoring",
      "commish.members",
      "commish.rosters",
      "commish.trades",
      "commish.schedule",
      "commish.season",
      "commish.system",
      "commish.feedback",
      "commish.import",
    ],
  ],
];

test("MAIN_NAV: every section and child, by stable key", () => {
  assert.deepEqual(
    MAIN_NAV.map((s) => [s.key, (s.children ?? []).map((c) => c.key)]),
    MAIN_NAV_KEYS,
  );
  const keys = MAIN_NAV.flatMap((s) => [s.key, ...(s.children ?? []).map((c) => c.key)]);
  assert.equal(new Set(keys).size, keys.length, "no key repeats");
  for (const s of MAIN_NAV) {
    assert.ok(s.label.trim() && s.href.startsWith("/"), `${s.key} has a label and an href`);
    for (const c of s.children ?? []) {
      assert.ok(c.label.trim() && c.href.startsWith("/"), `${c.key} has a label and an href`);
      assert.ok(c.key.startsWith(`${s.key}.`), `${c.key} is namespaced under ${s.key}`);
    }
  }
});

test("MAIN_NAV: commissioner-only and hidden entries filter, nothing else drops", () => {
  const all = MAIN_NAV.length;
  assert.equal(visibleNav(true).length, all);
  assert.deepEqual(
    visibleNav(false).map((s) => s.key),
    MAIN_NAV.filter((s) => s.key !== "commish").map((s) => s.key),
  );
  const hidden = visibleNav(true, ["/standings/power"]);
  const standings = hidden.find((s) => s.key === "standings")!;
  assert.deepEqual(
    standings.children!.map((c) => c.key),
    ["standings.standings", "standings.breakdown", "standings.playoffs"],
  );
  // the source list is untouched
  assert.equal(MAIN_NAV.find((s) => s.key === "standings")!.children!.length, 4);
});

test("MAIN_NAV: no Home section; League opens the hub and lights on it and its sub-pages, never on /leagues", () => {
  assert.equal(LEAGUE_HUB, "/league");
  assert.equal(LANDING, "/team");
  assert.equal(MAIN_NAV.some((s) => s.key === "home" || s.label === "Home"), false);
  const league = MAIN_NAV.find((s) => s.key === "league")!;
  assert.equal(league.label, "League");
  assert.equal(league.href, "/league");
  assert.equal(league.overviewLabel, "League Hub");
  for (const p of ["/league", "/league/", "/league?x=1", "/league#notes", "/chat", "/chat/general", "/managers/u1", "/rules/suggestions", "/recaps/7", "/history"])
    assert.equal(navItemActive(league, p), true, `League on ${p}`);
  for (const p of ["/", "/team", "/leagues", "/standings"]) assert.equal(navItemActive(league, p), false, `League not on ${p}`);
  // exactly one section lights on the hub
  assert.deepEqual(
    MAIN_NAV.filter((s) => navItemActive(s, "/league")).map((s) => s.key),
    ["league"],
  );
});

test("MAIN_NAV: Research, Moves and Draft hrefs with every label, and no FAB wording", () => {
  const href = (key: string) => MAIN_NAV.flatMap((s) => [s, ...(s.children ?? [])]).find((x) => x.key === key)!.href;
  const research = MAIN_NAV.find((s) => s.key === "players")!;
  assert.equal(research.label, "Research");
  assert.equal(research.href, "/research");
  assert.deepEqual(
    ["players.news", "players.injuries", "players.all", "players.rankings", "players.trends", "players.adp", "players.depth-charts", "players.inactives", "transactions.free-agents", "trades.center"].map(href),
    [
      "/research",
      "/research/injuries",
      "/research/stats",
      "/research/rankings",
      "/research/trends",
      "/research/adp",
      "/research/depth-charts",
      "/research/injuries?by=game",
      "/moves?seg=waivers",
      "/moves?seg=trades",
    ],
  );
  // Out & Questionable is Injuries grouped by game (the old ?view=inactives redirects there)
  assert.equal(OUT_AND_QUESTIONABLE, "/research/injuries?by=game");
  const oq = research.children!.find((c) => c.key === "players.inactives")!;
  assert.equal(oq.label, "Out & Questionable");
  assert.equal(oq.href, OUT_AND_QUESTIONABLE);
  // unchanged addresses
  assert.equal(href("draft.rookies"), "/rookies");
  assert.equal(href("trades.propose"), "/trades/new");
  assert.equal(href("trades.history"), "/trades/history");
  assert.equal(href("transactions.waivers"), "/waivers");
  // no entry links an old list address any more
  const all = MAIN_NAV.flatMap((s) => [s.href, ...(s.children ?? []).map((c) => c.href)]);
  for (const h of all) {
    const path = h.split("?")[0];
    assert.ok(!["/players", "/trades", "/news", "/injuries"].includes(path) && !/^\/players\/(rankings|trends|depth-charts|inactives)$/.test(path), `${h} is not an old list address`);
  }
  // D-words: the waiver budget is never "FAB" in a label or description
  for (const s of MAIN_NAV) for (const x of [s, ...(s.children ?? [])]) assert.ok(!/\bFAB\b/.test(`${x.label} ${"description" in x ? (x.description ?? "") : ""}`), `${x.key} has no FAB wording`);
  const tx = MAIN_NAV.find((s) => s.key === "transactions")!.children!;
  const waivers = tx.find((c) => c.key === "transactions.waivers")!;
  assert.equal(waivers.label, "Waivers & Budget");
  assert.equal(waivers.description, "Pending claims and waiver budgets");
  const fa = tx.find((c) => c.key === "transactions.free-agents")!;
  assert.equal(fa.label, "Free Agents");
  assert.equal(fa.description, "Add players & place waiver bids");
  // the names the audit asked for
  const label = (key: string) => MAIN_NAV.flatMap((s) => s.children ?? []).find((c) => c.key === key)!.label;
  assert.equal(label("league.chat"), "Message Board");
  assert.equal(label("league.recaps"), "Weekly Recaps");
  assert.equal(label("draft.rookies"), "Rookie Rankings");
  assert.equal(label("scoring.scoreboard"), "Scores");
  assert.equal(label("trades.center"), "Trades");
  // the League Journalist is only the recaps' byline
  for (const s of MAIN_NAV) for (const x of [s, ...(s.children ?? [])]) assert.ok(!/League Chat|League Journalist$/.test(x.label), `${x.key} says Message Board / Weekly Recaps`);
});

// The one route → page name map (I-029): the menus, CommishNav, ResearchTabs, PageHeader titles and page metadata read
// it, so these pins are the names on screen.
const TITLES: [string, string, string?][] = [
  ["/team", "Roster"],
  ["/team/insights", "Lineup Insights", "Insights"],
  ["/team/contracts", "Contracts & Cap", "Contracts"],
  ["/team/picks", "Draft Picks", "Picks"],
  ["/team/keepers", "Keepers"],
  ["/teams", "All Teams"],
  ["/teams/grid", "Roster Grid"],
  ["/research", "Research"],
  ["/scoring", "Scores"],
  ["/scoring/my", "My Matchup", "Matchup"],
  ["/scoring/nfl", "NFL Games"],
  ["/schedule", "Schedule"],
  ["/standings", "Standings"],
  ["/standings/breakdown", "Standings Breakdown", "Breakdown"],
  ["/standings/power", "Power Rankings", "Power"],
  ["/playoffs", "Playoff Bracket", "Bracket"],
  ["/moves", "Moves"],
  ["/trades/new", "Propose a Trade", "Propose"],
  ["/trades/calculator", "Trade Calculator", "Calculator"],
  ["/trades/block", "Trade Block", "Block"],
  ["/trades/history", "Trade History", "History"],
  ["/transactions", "Transactions"],
  ["/waivers", "Waivers & Budget", "Waivers"],
  ["/draft", "Draft Center"],
  ["/draft/rookie", "Rookie Draft Room", "Draft Room"],
  ["/draft/auction", "Auction Room"],
  ["/draft/board", "My Big Board"],
  ["/draft/results", "Draft Results", "Results"],
  ["/draft/lottery", "Draft Lottery", "Lottery"],
  ["/rookies", "Rookie Rankings", "Rookies"],
  ["/chat", "Message Board"],
  ["/managers", "Managers"],
  ["/rules", "Rules"],
  ["/rules/suggestions", "Rule Suggestions", "Suggestions"],
  ["/recaps", "Weekly Recaps", "Recaps"],
  ["/history", "History"],
  ["/notifications", "Notifications"],
  ["/settings/profile", "Profile & Team", "Profile"],
  ["/settings/notifications", "Alert Settings", "Alerts"],
  ["/commissioner", "Commissioner", "Home"],
  ["/commissioner/settings", "League Settings", "Settings"],
  ["/commissioner/settings/scoring", "Scoring Rules", "Scoring"],
  ["/commissioner/members", "Members"],
  ["/commissioner/rosters", "Rosters"],
  ["/commissioner/trades", "Trade Review", "Trades"],
  ["/commissioner/schedule", "Schedule"],
  ["/commissioner/season", "Season"],
  ["/commissioner/system", "System"],
  ["/commissioner/feedback", "Feedback"],
  ["/commissioner/import", "Import League", "Import"],
  ["/commissioner/import/accuracy", "Import Accuracy", "Accuracy"],
];

test("PAGE_TITLES: every fixed route's one title and short form", () => {
  assert.deepEqual(
    Object.entries(PAGE_TITLES).map(([path, n]) => [path, n.title, ...("short" in n ? [n.short] : [])]),
    TITLES,
  );
  for (const [path, title, short] of TITLES) {
    // Title Case written by hand: every word capitalised except short joining words; no FAB, no sentence case
    assert.match(title, /^[A-Z0-9]/, `${path}: ${title}`);
    for (const w of title.split(" ")) assert.ok(/^[A-Z0-9&]/.test(w) || ["a", "an", "and", "of", "the", "to", "by"].includes(w), `${path}: "${w}" in ${title}`);
    assert.ok(!/\bFAB\b/.test(`${title} ${short ?? ""}`), `${path} has no FAB`);
    // the scrolled top bar's centred slot is 114px at 360 (17px caps): a title over 13 characters needs a short form
    if (title.length > 13) assert.ok(short && short.length <= 11, `${path}: "${title}" needs a short form`);
    if (short) assert.ok(short.length < title.length, `${path}: the short form is shorter`);
  }
  // lookups ignore query, hash and a trailing slash; pages named by their data have no entry
  assert.deepEqual(pageName("/waivers/?x=1#order"), { title: "Waivers & Budget", short: "Waivers" });
  assert.equal(pageName("/commissioner/settings/scoring")!.title, "Scoring Rules");
  for (const p of ["/league", "/teams/t1", "/players/p1", "/managers/u1", "/trades/tr1", "/research/stats", "/"]) assert.equal(pageName(p), null, p);
});

test("Research and commissioner pages: one order, one name, and the menus use them", () => {
  // Research's strip order: News · Injuries · Stats · Rankings · Trends · ADP · Depth Charts
  assert.deepEqual(
    RESEARCH_PAGES.map((p) => [p.title, p.href]),
    [
      ["News", "/research"],
      ["Injuries", "/research/injuries"],
      ["Stats", "/research/stats"],
      ["Rankings", "/research/rankings"],
      ["Trends", "/research/trends"],
      ["ADP", "/research/adp"],
      ["Depth Charts", "/research/depth-charts"],
    ],
  );
  for (const p of RESEARCH_PAGES) assert.ok(isResearchRoot(p.href), `${p.href} is a Research root`);
  // the commissioner's pages, in CommishNav's order everywhere, named by the map
  assert.deepEqual(
    COMMISH_PAGES.map((p) => [p.href, p.short ?? p.title]),
    [
      ["/commissioner", "Home"],
      ["/commissioner/settings", "Settings"],
      ["/commissioner/settings/scoring", "Scoring"],
      ["/commissioner/members", "Members"],
      ["/commissioner/rosters", "Rosters"],
      ["/commissioner/trades", "Trades"],
      ["/commissioner/schedule", "Schedule"],
      ["/commissioner/season", "Season"],
      ["/commissioner/system", "System"],
      ["/commissioner/feedback", "Feedback"],
      ["/commissioner/import", "Import"],
    ],
  );
  for (const p of COMMISH_PAGES) {
    assert.deepEqual({ title: p.title, short: p.short }, { title: pageName(p.href)!.title, short: pageName(p.href)!.short }, p.href);
    assert.ok(p.description?.trim(), `${p.href} keeps its sub-line`);
  }
  assert.deepEqual(
    MAIN_NAV.find((s) => s.key === "commish")!.children!.map((c) => [c.href, c.label]),
    COMMISH_PAGES.map((p) => [p.href, p.title]),
  );
  assert.deepEqual(
    MAIN_NAV.find((s) => s.key === "players")!.children!.slice(0, RESEARCH_PAGES.length).map((c) => [c.href, c.label]),
    RESEARCH_PAGES.map((p) => [p.href, p.title]),
  );
  // every other menu entry whose page is in the map carries the page's title as its label (no second name); Research's
  // sub-tabs are named by RESEARCH_PAGES (above: /research is both the section page and its News tab)
  const tabKeys = new Set(RESEARCH_PAGES.map((p) => p.key));
  for (const s of MAIN_NAV)
    for (const c of s.children ?? []) {
      const name = c.href.includes("?") || tabKeys.has(c.key) ? null : pageName(c.href);
      if (name) assert.equal(c.label, name.title, `${c.key} is named like its page`);
    }
  // nothing lost: every entry keeps a description where it had one before the rename (the sections' sub-lines)
  for (const key of ["players.all", "players.news", "players.injuries", "league.chat", "league.history", "standings.playoffs", "commish.members", "commish.system"])
    assert.ok(MAIN_NAV.flatMap((s) => s.children ?? []).find((c) => c.key === key)!.description, `${key} keeps a description`);
});

test("/settings stays outside every phone tab and desktop section", () => {
  for (const p of ["/settings", "/settings/profile", "/settings/notifications"]) {
    assert.equal(activeTabKey(p), null, p);
    assert.equal(activeSectionKey(p, ""), null, p);
    assert.equal(backRootFor(p), "/", p);
  }
  for (const t of PHONE_TABS) assert.ok(!t.match.some((m) => m === "/settings" || m.startsWith("/settings/")), `${t.key} does not own /settings`);
});

test("activeSectionKey: Moves lights Transactions on Waivers (like /waivers) and Trades on Trades; everything else by the match lists", () => {
  const cases: [string, string, string | null][] = [
    ["/moves", "", "transactions"],
    ["/moves", "seg=waivers", "transactions"],
    ["/moves", "?seg=waivers&pos=RB", "transactions"],
    ["/moves", "seg=trades", "trades"],
    ["/moves", "seg=trades&tab=sent", "trades"],
    ["/moves?seg=trades", "", "trades"],
    ["/moves/", "seg=trades", "trades"],
    ["/moves", "seg=nonsense", "transactions"],
    ["/research", "", "players"],
    ["/research/stats", "status=available", "players"],
    ["/research/injuries", "by=game", "players"],
    ["/players/p1", "", "players"],
    ["/rookies", "", "draft"],
    ["/draft/board", "", "draft"],
    ["/waivers", "", "transactions"],
    ["/waivers/fab/x", "", "transactions"],
    ["/transactions", "", "transactions"],
    ["/trades/new", "", "trades"],
    ["/trades/history", "", "trades"],
    ["/schedule", "view=all", "scoring"],
    ["/league", "", "league"],
    ["/chat", "", "league"],
    ["/team/picks", "", "roster"],
    ["/settings/profile", "", null],
  ];
  for (const [path, search, want] of cases) assert.equal(activeSectionKey(path, search), want, `${path}?${search}`);
  // Moves › Waivers and /waivers light the same section
  assert.equal(activeSectionKey("/moves", "seg=waivers"), activeSectionKey("/waivers", ""));
  // exactly one section lights on either segment, even though Trades' match list includes /moves
  for (const search of ["", "seg=waivers", "seg=trades"]) {
    const key = activeSectionKey("/moves", search);
    assert.ok(key && ["transactions", "trades"].includes(key));
  }
  // with only some sections visible the result is one of them
  assert.equal(activeSectionKey("/moves", "seg=trades", visibleNav(false)), "trades");
  assert.equal(activeSectionKey("/moves", "", visibleNav(false)), "transactions");
});

test("activeChildHref: query hrefs need the page's query, the Moves default segment counts, the exact path beats a prefix", () => {
  const players = MAIN_NAV.find((s) => s.key === "players")!.children!;
  const trades = MAIN_NAV.find((s) => s.key === "trades")!.children!;
  const tx = MAIN_NAV.find((s) => s.key === "transactions")!.children!;
  assert.equal(activeChildHref(players, "/research/stats", ""), "/research/stats");
  assert.equal(activeChildHref(players, "/research", ""), "/research");
  assert.equal(activeChildHref(players, "/research/rankings", "view=talent"), "/research/rankings");
  assert.equal(activeChildHref(players, "/research/adp", ""), "/research/adp");
  assert.equal(activeChildHref(players, "/research/injuries", ""), "/research/injuries");
  assert.equal(activeChildHref(players, "/research/injuries", "by=game&scope=starters"), "/research/injuries?by=game");
  assert.equal(activeChildHref(players, "/research/injuries", "by=team"), "/research/injuries");
  assert.equal(activeChildHref(tx, "/moves", ""), "/moves?seg=waivers");
  assert.equal(activeChildHref(tx, "/moves", "seg=waivers&pos=RB"), "/moves?seg=waivers");
  assert.equal(activeChildHref(tx, "/waivers", ""), "/waivers");
  assert.equal(activeChildHref(trades, "/moves", "seg=trades&tab=sent"), "/moves?seg=trades");
  assert.equal(activeChildHref(trades, "/moves", ""), null);
  assert.equal(activeChildHref(trades, "/trades/history", ""), "/trades/history");
  // without a query (older callers), query hrefs never win
  assert.equal(activeChildHref(players, "/research/injuries"), "/research/injuries");
  assert.equal(activeChildHref(trades, "/moves"), null);
});

test("shell exceptions: the ticker hides where the page shows the week's games; the team chip hides on my own pages", () => {
  assert.deepEqual([...TICKER_HIDDEN], ["/scoring", "/schedule?view=all", "/schedule?view=league", "/league"]);
  for (const [path, search] of [
    ["/scoring", ""],
    ["/scoring/", "week=3"],
    ["/league", ""],
    ["/league#notes", ""],
    ["/schedule", "view=all"],
    ["/schedule", "view=all&week=4"],
    ["/schedule?view=league", ""],
  ])
    assert.equal(tickerHidden(path, search), true, `${path}?${search}`);
  // the matchup pages keep it as their game switcher; every other page shows it
  for (const [path, search] of [
    ["/scoring/my", ""],
    ["/scoring/m1", ""],
    ["/scoring/nfl", ""],
    ["/schedule", ""],
    ["/schedule", "team=t2"],
    ["/league/x", ""],
    ["/leagues", ""],
    ["/team", ""],
    ["/standings", ""],
  ])
    assert.equal(tickerHidden(path, search), false, `${path}?${search}`);

  const me = { myTeamId: "t1", myMatchupId: "m1" };
  for (const p of ["/team", "/team/", "/team/insights", "/team/contracts", "/team/picks", "/team/keepers", "/teams/t1", "/moves", "/moves?seg=trades", "/scoring/my", "/scoring/m1"])
    assert.equal(isOwnTeamPage(p, me), true, p);
  for (const p of ["/teams", "/teams/t2", "/teams/grid", "/scoring/m2", "/scoring", "/league", "/trades/new", "/waivers", "/teamsx"]) assert.equal(isOwnTeamPage(p, me), false, p);
  // FF-18: the schedule on my own games and my manager profile show my record too (the query decides the schedule's view)
  const meU = { ...me, myUserId: "u1" };
  for (const [p, search] of [["/schedule", ""], ["/schedule", "team=t1"], ["/schedule?team=t1", ""], ["/schedule", "team=t1&week=3"], ["/managers/u1", ""]])
    assert.equal(isOwnTeamPage(p!, { ...meU, search }), true, `${p}?${search}`);
  for (const [p, search] of [["/schedule", "view=all"], ["/schedule", "view=league"], ["/schedule?view=all", ""], ["/schedule", "team=t2"], ["/managers/u2", ""], ["/managers", ""]])
    assert.equal(isOwnTeamPage(p!, { ...meU, search }), false, `${p}?${search}`);
  // without a team the schedule opens on All Games
  assert.equal(isOwnTeamPage("/schedule", { myUserId: "u1" }), false);
  // without ids only the fixed own pages count
  assert.equal(isOwnTeamPage("/teams/t1"), false);
  assert.equal(isOwnTeamPage("/scoring/m1"), false);
  assert.equal(isOwnTeamPage("/team/picks"), true);
});

test("old /players and /trades links: where they redirect, with every parameter kept", () => {
  assert.deepEqual([...ACQUIRE_STATUSES], ["available", "fa", "waivers"]);
  // every acquire status → Moves › Waivers
  for (const status of ACQUIRE_STATUSES) {
    assert.equal(isAcquireStatus(status), true);
    assert.equal(playersRedirectTarget({ status }), `/moves?seg=waivers&status=${status}`);
  }
  assert.equal(playersRedirectTarget({ status: "available", pos: "RB" }), "/moves?seg=waivers&status=available&pos=RB");
  assert.equal(playersRedirectTarget({ status: "Waivers", nfl: "AAA", sort: "proj", dir: "desc", page: "2" }), "/moves?seg=waivers&status=Waivers&nfl=AAA&sort=proj&dir=desc&page=2");
  // a repeated key: the last value decides, as in Next's `has` match
  assert.equal(playersRedirectTarget({ status: ["x", "fa"] }), "/moves?seg=waivers&status=x&status=fa");
  assert.equal(playersRedirectTarget({ status: ["fa", "x"] }), "/research/stats?status=fa&status=x");
  // a seg already in the query does not override the segment
  assert.equal(playersRedirectTarget({ status: "fa", seg: "trades" }), "/moves?seg=waivers&status=fa");
  // everything else → Research › Stats, as it was
  assert.equal(playersRedirectTarget({}), "/research/stats");
  assert.equal(playersRedirectTarget({ status: "all" }), "/research/stats?status=all");
  assert.equal(playersRedirectTarget({ status: "rostered" }), "/research/stats?status=rostered");
  assert.equal(playersRedirectTarget({ status: "team:t1", pos: "WR" }), "/research/stats?status=team%3At1&pos=WR");
  assert.equal(playersRedirectTarget({ status: "watch" }), "/research/stats?status=watch");
  assert.equal(playersRedirectTarget({ status: "mine", sort: "stat:pass_yd", dir: "asc", page: "3" }), "/research/stats?status=mine&sort=stat%3Apass_yd&dir=asc&page=3");
  assert.equal(playersRedirectTarget({ q: "smith", tf: "week", wk: "4", health: "injured", rookies: "1" }), "/research/stats?q=smith&tf=week&wk=4&health=injured&rookies=1");
  assert.equal(isAcquireStatus(undefined), false);
  assert.equal(isAcquireStatus("availablex"), false);
  assert.equal(isAcquireStatus("team:cmfa123"), false);
  assert.equal(isAcquireStatus(" FA "), true);
  // the Trade Center → Moves › Trades, tab kept
  assert.equal(tradesRedirectTarget({}), "/moves?seg=trades");
  for (const tab of ["received", "sent", "review", "recent"]) assert.equal(tradesRedirectTarget({ tab }), `/moves?seg=trades&tab=${tab}`);
  assert.equal(tradesRedirectTarget({ tab: "sent", seg: "waivers" }), "/moves?seg=trades&tab=sent");
});

// next.config.ts redirects /players itself (a real 307) before the stub runs, so its `has` pattern must agree with
// isAcquireStatus. Next tests it as new RegExp("^" + value + "$") against the last value of the key.
test("the /players acquire redirect in next.config matches exactly the acquire statuses", async () => {
  const rules = (await nextConfig.redirects!()) as { source: string; has?: { type: string; key: string; value?: string }[]; destination: string }[];
  const players = rules.filter((r) => r.source === "/players");
  assert.equal(players.length, 2);
  const [acquire, rest] = players;
  assert.equal(acquire.destination, "/moves?seg=waivers");
  assert.equal(rest.destination, "/research/stats");
  assert.equal(rest.has, undefined);
  const has = acquire.has?.[0];
  assert.ok(has && has.type === "query" && has.key === "status" && has.value);
  const matcher = new RegExp("^" + has.value + "$");
  const cases = [
    "available", "fa", "waivers", "FA", "Waivers", "AVAILABLE", " fa ",
    "team:cmfa123", "team:xfay", "xfa", "fax", "xwaivers", "rostered waivers", "available_now", "availablex",
    "all", "rostered", "watch", "mine", "", "f", "a",
  ];
  for (const v of cases) assert.equal(matcher.test(v), isAcquireStatus(v), `status=${JSON.stringify(v)}`);
  assert.equal(matcher.test("team:cmfa123"), false);
  assert.equal(matcher.test("fa"), true);
});
