// Navigation config (src/components/layout/nav-config.ts): which phone tab every route family lights, the tab roots
// the back circle falls back to, and a pin of every desktop MAIN_NAV section and child by its stable key (not its
// label, so wording can change without losing an entry).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACK_ROOTS,
  LANDING,
  LEAGUE_HUB,
  MAIN_NAV,
  PHONE_TABS,
  activeTabKey,
  backRootFor,
  isTabRoot,
  navItemActive,
  normalizePath,
  tabActive,
  visibleNav,
  type TabKey,
} from "@/components/layout/nav-config";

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
  // Players
  ["/players", "players"],
  ["/players/p1", "players"],
  ["/players/rankings", "players"],
  ["/players/trends", "players"],
  ["/players/depth-charts", "players"],
  ["/players/inactives", "players"],
  ["/news", "players"],
  ["/injuries", "players"],
  // Trades
  ["/trades", "trades"],
  ["/trades/tr1", "trades"],
  ["/trades/new", "trades"],
  ["/trades/calculator", "trades"],
  ["/trades/block", "trades"],
  ["/trades/history", "trades"],
  ["/waivers", "trades"],
  ["/waivers/fab/x", "trades"],
  // none
  ["/settings", null],
  ["/settings/profile", null],
  ["/settings/notifications", null],
  ["/preview", null],
  ["/login", null],
  ["/x", null],
];

test("phone tabs: the Stage-1 set, in order, with their roots", () => {
  assert.deepEqual(
    PHONE_TABS.map((t) => [t.key, t.href]),
    [
      ["roster", "/team"],
      ["matchup", "/scoring/my"],
      ["players", "/players"],
      ["trades", "/trades"],
      ["league", "/league"],
    ],
  );
  for (const t of PHONE_TABS) assert.ok(t.label.trim().length > 0, `${t.key} has a label`);
  assert.deepEqual(BACK_ROOTS, { roster: "/team", matchup: "/scoring/my", players: "/players", trades: "/trades", league: "/league" });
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
  assert.equal(tabActive("/tradesy", tab("trades")), false);
  assert.equal(tabActive("/leagues", tab("league")), false);
  assert.equal(activeTabKey("/scoringx"), null);
  // normalisation
  assert.equal(normalizePath("/team/?week=3#x"), "/team");
  assert.equal(normalizePath(""), "/");
  assert.equal(activeTabKey("/waivers#results"), "trades");
  assert.equal(activeTabKey("/team/keepers#league"), "roster");
  assert.equal(activeTabKey("/players?status=available"), "players");
  assert.equal(activeTabKey("/?tab=x"), null);
  assert.equal(activeTabKey("/league?x=1#notes"), "league");
  // the legacy argument order (tab, path) still works
  assert.equal(tabActive(tab("roster"), "/team/picks"), true);
  assert.equal(tabActive({ href: "/", match: [] }, "/"), true);
  assert.equal(tabActive({ href: "/", match: [] }, "/team"), false);
});

test("tab roots and the back circle's fallback", () => {
  for (const p of ["/", "/league", "/team", "/scoring/my", "/players", "/trades", "/team/", "/team?week=4"]) assert.equal(isTabRoot(p), true, p);
  for (const p of ["/standings", "/team/contracts", "/trades/history", "/scoring", "/scoring/m1", "/players/p1", "/settings/profile", "/chat"])
    assert.equal(isTabRoot(p), false, p);
  // the viewer's own matchup is the Matchup root (where /scoring/my lands); another game is not
  assert.equal(isTabRoot("/scoring/m1", { myMatchupId: "m1" }), true);
  assert.equal(isTabRoot("/scoring/m2", { myMatchupId: "m1" }), false);
  assert.equal(isTabRoot("/scoring/m1", { myMatchupId: null }), false);

  assert.equal(backRootFor("/standings"), "/league");
  assert.equal(backRootFor("/commissioner/import/accuracy"), "/league");
  assert.equal(backRootFor("/chat"), "/league");
  assert.equal(backRootFor("/team/contracts"), "/team");
  assert.equal(backRootFor("/teams/grid"), "/team");
  assert.equal(backRootFor("/trades/history"), "/trades");
  assert.equal(backRootFor("/waivers/fab/x"), "/trades");
  assert.equal(backRootFor("/scoring/nfl"), "/scoring/my");
  assert.equal(backRootFor("/players/inactives"), "/players");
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
