// Navigation config (src/components/layout/nav-config.ts): which phone tab every route family lights (Stage 4:
// Roster · Matchup · Research · Moves · League), the tab roots the back circle falls back to, a pin of every desktop
// MAIN_NAV section and child by its stable key (not its label, so wording can change without losing an entry), the
// desktop section that lights with the query (activeSectionKey), and where the old list addresses redirect
// (src/lib/players/links.ts, plan §3.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACK_ROOTS,
  LANDING,
  MOVES,
  RESEARCH,
  LEAGUE_HUB,
  MAIN_NAV,
  PHONE_TABS,
  activeChildHref,
  activeSectionKey,
  activeTabKey,
  backRootFor,
  isResearchRoot,
  isTabRoot,
  navItemActive,
  normalizePath,
  tabActive,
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
  ["/schedule", "league"],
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
  assert.equal(backRootFor("/players/p1"), "/research");
  assert.equal(backRootFor("/players/inactives"), "/research");
  assert.equal(backRootFor("/settings/profile"), "/");
  // every route's fallback is its tab's root
  for (const [path, key] of ROUTES) assert.equal(backRootFor(path), key ? BACK_ROOTS[key] : "/", path);
});

// The desktop MAIN_NAV, pinned by key: sections in order, each with its children in order. A wording change keeps
// these; removing or reordering an entry fails here on purpose.
const MAIN_NAV_KEYS: [string, string[]][] = [
  ["home", []],
  ["roster", ["roster.lineup", "roster.insights", "roster.contracts", "roster.picks", "roster.keepers", "roster.all-teams", "roster.grid"]],
  [
    "players",
    [
      "players.all",
      "players.free-agents",
      "players.rankings",
      "players.trends",
      "players.depth-charts",
      "players.news",
      "players.injuries",
      "players.inactives",
      "players.rookies",
    ],
  ],
  ["scoring", ["scoring.scoreboard", "scoring.my-matchup", "scoring.nfl", "scoring.schedule"]],
  ["standings", ["standings.standings", "standings.breakdown", "standings.power", "standings.playoffs"]],
  ["trades", ["trades.center", "trades.propose", "trades.calculator", "trades.block", "trades.history"]],
  ["transactions", ["transactions.log", "transactions.waivers"]],
  ["draft", ["draft.center", "draft.rookie", "draft.auction", "draft.board", "draft.results"]],
  ["league", ["league.chat", "league.managers", "league.rules", "league.suggestions", "league.recaps", "league.history"]],
  [
    "commish",
    [
      "commish.home",
      "commish.settings",
      "commish.scoring",
      "commish.members",
      "commish.import",
      "commish.rosters",
      "commish.trades",
      "commish.schedule",
      "commish.season",
      "commish.system",
      "commish.feedback",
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

test("MAIN_NAV: Home opens the League hub and lights only there; League lights on its sub-pages", () => {
  assert.equal(LEAGUE_HUB, "/league");
  assert.equal(LANDING, "/team");
  const home = MAIN_NAV.find((s) => s.key === "home")!;
  const league = MAIN_NAV.find((s) => s.key === "league")!;
  assert.equal(home.label, "Home");
  assert.equal(home.href, "/league");
  for (const p of ["/league", "/league/", "/league?x=1", "/league#notes"]) {
    assert.equal(navItemActive(home, p), true, `Home on ${p}`);
    assert.equal(navItemActive(league, p), false, `League not on ${p}`);
  }
  for (const p of ["/", "/team", "/chat", "/leagues"]) assert.equal(navItemActive(home, p), false, `Home not on ${p}`);
  for (const p of ["/chat", "/managers/u1", "/rules/suggestions", "/recaps/7", "/history"]) assert.equal(navItemActive(league, p), true, `League on ${p}`);
  // exactly one section lights on the hub
  assert.deepEqual(
    MAIN_NAV.filter((s) => navItemActive(s, "/league")).map((s) => s.key),
    ["home"],
  );
});

test("MAIN_NAV: Stage-4 hrefs (Research and Moves) with every label, and no FAB wording", () => {
  const href = (key: string) => MAIN_NAV.flatMap((s) => [s, ...(s.children ?? [])]).find((x) => x.key === key)!.href;
  assert.deepEqual(
    ["players.all", "players.free-agents", "players.rankings", "players.trends", "players.depth-charts", "players.news", "players.injuries", "players.inactives", "trades.center"].map(href),
    [
      "/research/stats",
      "/moves?seg=waivers",
      "/research/rankings",
      "/research/trends",
      "/research/depth-charts",
      "/research",
      "/research/injuries",
      "/research/injuries?view=inactives",
      "/moves?seg=trades",
    ],
  );
  // unchanged addresses
  assert.equal(href("players.rookies"), "/rookies");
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
  const waivers = MAIN_NAV.find((s) => s.key === "transactions")!.children!.find((c) => c.key === "transactions.waivers")!;
  assert.equal(waivers.label, "Waivers & Budget");
  assert.equal(waivers.description, "Pending claims and waiver budgets");
  assert.equal(MAIN_NAV.find((s) => s.key === "players")!.children!.find((c) => c.key === "players.free-agents")!.description, "Add players & place waiver bids");
});

test("activeSectionKey: Moves lights Players on Waivers and Trades on Trades; everything else by the match lists", () => {
  const cases: [string, string, string | null][] = [
    ["/moves", "", "players"],
    ["/moves", "seg=waivers", "players"],
    ["/moves", "?seg=waivers&pos=RB", "players"],
    ["/moves", "seg=trades", "trades"],
    ["/moves", "seg=trades&tab=sent", "trades"],
    ["/moves?seg=trades", "", "trades"],
    ["/moves/", "seg=trades", "trades"],
    ["/moves", "seg=nonsense", "players"],
    ["/research", "", "players"],
    ["/research/stats", "status=available", "players"],
    ["/research/injuries", "view=inactives", "players"],
    ["/players/p1", "", "players"],
    ["/rookies", "", "players"],
    ["/waivers", "", "transactions"],
    ["/waivers/fab/x", "", "transactions"],
    ["/transactions", "", "transactions"],
    ["/trades/new", "", "trades"],
    ["/trades/history", "", "trades"],
    ["/league", "", "home"],
    ["/chat", "", "league"],
    ["/team/picks", "", "roster"],
    ["/settings/profile", "", null],
  ];
  for (const [path, search, want] of cases) assert.equal(activeSectionKey(path, search), want, `${path}?${search}`);
  // exactly one section lights on either segment, even though Trades' match list includes /moves
  for (const search of ["", "seg=waivers", "seg=trades"]) {
    const key = activeSectionKey("/moves", search);
    assert.ok(key && ["players", "trades"].includes(key));
  }
  // with only some sections visible the result is one of them
  assert.equal(activeSectionKey("/moves", "seg=trades", visibleNav(false)), "trades");
});

test("activeChildHref: query hrefs need the page's query, the Moves default segment counts, the exact path beats a prefix", () => {
  const players = MAIN_NAV.find((s) => s.key === "players")!.children!;
  const trades = MAIN_NAV.find((s) => s.key === "trades")!.children!;
  assert.equal(activeChildHref(players, "/research/stats", ""), "/research/stats");
  assert.equal(activeChildHref(players, "/research", ""), "/research");
  assert.equal(activeChildHref(players, "/research/rankings", "view=talent"), "/research/rankings");
  assert.equal(activeChildHref(players, "/research/injuries", ""), "/research/injuries");
  assert.equal(activeChildHref(players, "/research/injuries", "view=inactives&by=team"), "/research/injuries?view=inactives");
  assert.equal(activeChildHref(players, "/moves", ""), "/moves?seg=waivers");
  assert.equal(activeChildHref(players, "/moves", "seg=waivers&pos=RB"), "/moves?seg=waivers");
  assert.equal(activeChildHref(trades, "/moves", "seg=trades&tab=sent"), "/moves?seg=trades");
  assert.equal(activeChildHref(trades, "/moves", ""), null);
  assert.equal(activeChildHref(trades, "/trades/history", ""), "/trades/history");
  // without a query (older callers), query hrefs never win
  assert.equal(activeChildHref(players, "/research/injuries"), "/research/injuries");
  assert.equal(activeChildHref(trades, "/moves"), null);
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
