// The League hub's pure helpers (src/lib/hub/values.ts, src/lib/hub/landing.ts): the header lines, the To Do chips,
// the slot-B choice, the button cards' values, the unread-count arithmetic and where "/" lands. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bracketCardShown,
  countWords,
  hubHeaderLines,
  hubTeamStatus,
  payoutTileLabel,
  phaseWords,
  playoffRoundName,
  recordText,
  rulesValue,
  scheduleValue,
  slotBChoice,
  todoChips,
  unreadAfter,
  waiverCard,
  type HubHeaderInput,
  type TodoInput,
} from "@/lib/hub/values";
import { ANNOUNCEMENT_LANDING_DAYS, announcementSince, announcementWhere, landingFor, searchString } from "@/lib/hub/landing";

const TEAM = { name: "Puddle Jumpers", abbrev: "PUD", rank: 6, wins: 6, losses: 5, ties: 0 };

function header(over: Partial<HubHeaderInput> = {}): HubHeaderInput {
  return {
    season: 2031,
    phase: "REGULAR",
    week: 12,
    lastRegularWeek: 14,
    playoffStartWeek: 15,
    playoffTeams: 6,
    roundName: null,
    team: TEAM,
    odds: { marker: null, playoffPct: 0.86, champPct: 0.12 },
    teamCount: 10,
    ...over,
  };
}

test("header: where the season stands", () => {
  const h = hubHeaderLines(header());
  assert.equal(h.season, "Week 12 of 14 · Playoffs start Week 15");
  assert.equal(h.seasonShort, "Week 12 of 14 · Playoffs Wk 15");
  // no playoffs configured: the week alone
  assert.equal(hubHeaderLines(header({ playoffTeams: 0 })).season, "Week 12 of 14");
  // the playoffs: the round name
  const p = hubHeaderLines(header({ phase: "PLAYOFFS", week: 16, roundName: "Semifinals" }));
  assert.equal(p.season, "Semifinals · Week 16");
  assert.equal(p.seasonShort, p.season);
  assert.equal(hubHeaderLines(header({ phase: "PLAYOFFS", week: 16, roundName: null })).season, "Playoffs · Week 16");
  // other phases: the phase and the season
  assert.equal(hubHeaderLines(header({ phase: "OFFSEASON" })).season, "Offseason · 2031 Season");
  assert.equal(hubHeaderLines(header({ phase: "KEEPER" })).season, "Keeper Window · 2031 Season");
});

test("header: my team's line (place, then the chance or the clinch word)", () => {
  const h = hubHeaderLines(header());
  assert.equal(h.team, "Puddle Jumpers · 6th · 86% playoffs");
  assert.equal(h.teamShort, "PUD · 6th · 86% playoffs");
  assert.equal(hubHeaderLines(header({ odds: { marker: "z", playoffPct: 1, champPct: 0.3 } })).team, "Puddle Jumpers · 6th · Clinched a bye");
  assert.equal(hubHeaderLines(header({ odds: { marker: "y", playoffPct: 1, champPct: 0.3 } })).team, "Puddle Jumpers · 6th · Clinched division");
  assert.equal(hubHeaderLines(header({ odds: { marker: "x", playoffPct: 1, champPct: 0.3 } })).team, "Puddle Jumpers · 6th · Clinched playoffs");
  assert.equal(hubHeaderLines(header({ odds: { marker: "e", playoffPct: 0, champPct: 0 } })).team, "Puddle Jumpers · 6th · Eliminated");
  // no odds run yet: the record (en dash)
  assert.equal(hubHeaderLines(header({ odds: null })).team, "Puddle Jumpers · 6th · 6–5");
  // before any game: no place
  assert.equal(hubHeaderLines(header({ team: { ...TEAM, rank: null, wins: 0, losses: 0 }, odds: null })).team, "Puddle Jumpers · 0–0");
  // in the playoffs: the title chance
  assert.equal(hubHeaderLines(header({ phase: "PLAYOFFS", roundName: "Quarterfinals" })).team, "Puddle Jumpers · 6th · 12% title");
  // no team of your own
  const none = hubHeaderLines(header({ team: null, odds: null }));
  assert.equal(none.team, "10 teams · No team of your own");
  assert.equal(none.teamShort, "10 teams");
});

test("header helpers", () => {
  assert.equal(recordText(7, 3), "7–3");
  assert.equal(recordText(7, 3, 1), "7–3–1");
  assert.equal(countWords(1, "trade"), "1 trade");
  assert.equal(countWords(3, "trade"), "3 trades");
  assert.equal(countWords(2, "open team"), "2 open teams");
  assert.equal(phaseWords("REGULAR"), "Regular Season");
  assert.equal(phaseWords("SOMETHING"), "Something");
  assert.equal(hubTeamStatus("REGULAR", { marker: null, playoffPct: null, champPct: null }, "5–5"), "5–5");
  const weeks = [[15], [16], [17]];
  assert.equal(playoffRoundName(weeks, 15), "Quarterfinals");
  assert.equal(playoffRoundName(weeks, 17), "Championship");
  assert.equal(playoffRoundName(weeks, 12), null);
});

const TODO: TodoInput = { drafts: [], offers: 0, tradeVotes: 0, approvals: 0, isCommish: false, claims: 0, ruleVotes: 0 };

test("to do: nothing to do hides the row", () => {
  assert.deepEqual(todoChips(TODO), []);
  // finished or scheduled drafts don't count
  assert.deepEqual(todoChips({ ...TODO, drafts: [{ type: "ROOKIE", status: "SCHEDULED", name: "Rookie Draft" }] }), []);
});

test("to do: chips in urgency order with Title Case labels and their pages", () => {
  const chips = todoChips({
    drafts: [{ type: "AUCTION", status: "LIVE", name: "Summer Auction" }],
    offers: 2,
    tradeVotes: 1,
    approvals: 3,
    isCommish: true,
    claims: 1,
    ruleVotes: 2,
  });
  assert.deepEqual(
    chips.map((c) => [c.label, c.href, c.count]),
    [
      ["Summer Auction Is Live", "/draft/auction", 0],
      ["Trade Offers", "/trades", 2],
      ["Trade Vote", "/trades", 1],
      ["Trades to Approve", "/commissioner/trades", 3],
      ["Pending Claim", "/waivers", 1],
      ["Rule Votes", "/rules/suggestions", 2],
    ],
  );
  assert.equal(chips[0]!.tone, "red");
  // approvals only for a commissioner; a paused rookie draft
  const mgr = todoChips({ ...TODO, approvals: 3, drafts: [{ type: "ROOKIE", status: "PAUSED", name: "Rookie Draft" }] });
  assert.deepEqual(
    mgr.map((c) => [c.label, c.href]),
    [["Rookie Draft Paused", "/draft/rookie"]],
  );
});

test("slot B: the race, then the bracket, nothing without playoffs", () => {
  assert.equal(slotBChoice({ playoffTeams: 6, teamCount: 10, playoffsStarted: false }), "race");
  assert.equal(slotBChoice({ playoffTeams: 6, teamCount: 10, playoffsStarted: true }), "bracket");
  assert.equal(slotBChoice({ playoffTeams: 0, teamCount: 10, playoffsStarted: false }), "none");
  assert.equal(slotBChoice({ playoffTeams: 4, teamCount: 1, playoffsStarted: false }), "none");
  assert.equal(bracketCardShown({ playoffTeams: 6, hasPreview: true }), true);
  assert.equal(bracketCardShown({ playoffTeams: 6, hasPreview: false }), false);
  assert.equal(bracketCardShown({ playoffTeams: 0, hasPreview: true }), false);
});

test("button card values", () => {
  assert.deepEqual(scheduleValue({ week: 12, phase: "REGULAR", opponent: { abbrev: "QRS", home: true } }), { text: "Week 12 · vs QRS", short: "Week 12" });
  assert.equal(scheduleValue({ week: 12, phase: "REGULAR", opponent: { abbrev: "QRS", home: false } }).text, "Week 12 · at QRS");
  assert.equal(scheduleValue({ week: 9, phase: "REGULAR", opponent: null, bye: true }).text, "Week 9 · Bye");
  assert.equal(scheduleValue({ week: 1, phase: "OFFSEASON", opponent: null }).text, "Offseason");

  assert.deepEqual(waiverCard({ orderRelevant: true, priority: 3, budget: 87 }), { title: "Waiver Order", href: "/waivers#order", text: "You: 3rd · $87", short: "You: 3rd" });
  assert.deepEqual(waiverCard({ orderRelevant: false, priority: 3, budget: 40 }), { title: "Waivers", href: "/waivers", text: "$40", short: "$40" });
  assert.equal(waiverCard({ orderRelevant: true, priority: null, budget: null }).text, "");

  assert.equal(rulesValue({ preset: "PPR", capEnabled: true, cap: 300 }), "PPR · $300 cap");
  assert.equal(rulesValue({ preset: "HALF_PPR", capEnabled: false, cap: 0 }), "Half PPR · No cap");

  assert.equal(payoutTileLabel("Champion"), "Champion");
  assert.equal(payoutTileLabel("Most regular-season points"), "Most Points");
  assert.equal(payoutTileLabel("Best record in the other conference"), "Best");
});

test("unread counts follow read-state changes", () => {
  assert.equal(unreadAfter(5, { ids: "all", unread: false }), 0);
  assert.equal(unreadAfter(5, { ids: ["a", "b"], unread: false }), 3);
  assert.equal(unreadAfter(1, { ids: ["a", "b"], unread: false }), 0);
  assert.equal(unreadAfter(1, { ids: ["a"], unread: true }), 2);
  assert.equal(unreadAfter(4, { ids: "all", unread: true }), 4);
});

test("landing: team → Roster, no team → hub, a recent unread '/' announcement → the hub's notes", () => {
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: false }), "/team");
  assert.equal(landingFor({ hasTeam: false, recentAnnouncement: false }), "/league");
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: true }), "/league#notes");
  assert.equal(landingFor({ hasTeam: false, recentAnnouncement: true }), "/league#notes");
  // the query string is kept (before the hash)
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: false, search: "week=3" }), "/team?week=3");
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: false, search: "?week=3" }), "/team?week=3");
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: true, search: "a=1&b=2" }), "/league?a=1&b=2#notes");
  assert.equal(landingFor({ hasTeam: false, recentAnnouncement: false, search: "" }), "/league");
  assert.equal(landingFor({ hasTeam: true, recentAnnouncement: false, landing: "/scoring/my" }), "/scoring/my");
  assert.equal(searchString({ a: "1", b: ["x", "y"], c: undefined }), "a=1&b=x&b=y");
  assert.equal(searchString({}), "");
});

test("landing: only an unread, recent, '/' commissioner notification counts (old or read ones don't)", () => {
  const now = new Date("2031-11-20T12:00:00Z");
  const w = announcementWhere("u1", "lg1", now);
  assert.equal(w.userId, "u1");
  assert.equal(w.readAt, null, "read notifications never count");
  assert.equal(w.type, "COMMISSIONER");
  assert.equal(w.url, "/", "only the old '/' links (new ones point at /league#notes)");
  assert.deepEqual(w.OR, [{ leagueId: "lg1" }, { leagueId: null }]);
  assert.equal(ANNOUNCEMENT_LANDING_DAYS, 7);
  const since = w.createdAt.gte;
  assert.equal(since.toISOString(), "2031-11-13T12:00:00.000Z");
  assert.equal(announcementSince(now).getTime(), since.getTime());
  // an 8-day-old one falls before the cut; a 6-day-old one after it
  const isRecent = (d: Date) => d.getTime() >= since.getTime();
  assert.equal(isRecent(new Date("2031-11-12T12:00:00Z")), false);
  assert.equal(isRecent(new Date("2031-11-14T12:00:00Z")), true);
});
