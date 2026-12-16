// Stage 4 shared player pieces (S4-A): owner words, waiver labels in the league time zone, the search order and the
// search sheet's position control. Invented fixtures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, type LeagueSettings } from "@/lib/settings/schema";
import {
  bidProblem,
  claimDateShort,
  claimRunLabel,
  nameMatchTier,
  ownerLine,
  ownerWord,
  positionWord,
  searchPositionOptions,
  searchRank,
  validateBid,
  waiverClearsLabel,
  type SearchRankable,
} from "@/lib/players/logic";

// one run time seen from different zones: Tue 10 PM in New York, Wed 3 AM in London, Wed noon in Tokyo
const RUN = new Date("2026-12-16T03:00:00Z");
const SAT = new Date("2026-12-12T12:00:00Z");
const space = (s: string | null) => (s ?? "").replace(/\s/g, " ");

const TEAM_A = { teamId: "t-a", name: "Team A", abbrev: "AAA", isMine: true };
const TEAM_B = { teamId: "t-b", name: "Team B", abbrev: "BBB", isMine: false };

test("ownerWord: your team carries YOU, another team its name and code", () => {
  const mine = ownerWord({ owner: TEAM_A, tz: "America/New_York" });
  assert.deepEqual(mine, { kind: "mine", text: "Team A", short: "AAA", you: true, teamId: "t-a" });
  const theirs = ownerWord({ owner: TEAM_B, tz: "America/New_York" });
  assert.deepEqual(theirs, { kind: "team", text: "Team B", short: "BBB", you: false, teamId: "t-b" });
  // a rostered player never reads as a claim, whatever the claim input says
  assert.equal(ownerWord({ owner: TEAM_B, claim: { why: "waivers", processAt: RUN }, tz: "UTC" }).kind, "team");
});

test("ownerWord: a player on waivers names the day he clears, in the league time zone", () => {
  const ny = ownerWord({ owner: null, claim: { why: "waivers", processAt: RUN }, tz: "America/New_York", now: SAT });
  assert.equal(ny.kind, "waivers");
  assert.equal(ny.text, "Waivers · Clears Tue");
  // cut short, the word keeps the day he clears
  assert.equal(ny.short, "Clears Tue");
  assert.equal(ny.you, false);
  const london = ownerWord({ owner: null, claim: { why: "waivers", processAt: RUN.toISOString() }, tz: "Europe/London", now: SAT });
  assert.equal(london.text, "Waivers · Clears Wed");
  const tokyo = ownerWord({ owner: null, claim: { why: "waivers", processAt: RUN }, tz: "Asia/Tokyo", now: SAT });
  assert.equal(tokyo.text, "Waivers · Clears Wed");
  // the day he clears waivers wins over the claim run (claims placed now run at the first run after he clears)
  const clearsSat = ownerWord({ owner: null, claim: { why: "waivers", processAt: RUN, clearsAt: "2026-12-12T17:11:00Z" }, tz: "America/New_York", now: new Date("2026-12-10T17:11:00Z") });
  assert.equal(clearsSat.text, "Waivers · Clears Sat");
  // no time known
  assert.equal(ownerWord({ owner: null, claim: { why: "waivers", processAt: null }, tz: "UTC" }).text, "On waivers");
  assert.equal(ownerWord({ owner: null, claim: { why: "waivers", processAt: null }, tz: "UTC" }).short, "Waivers");
});

test("ownerWord: locked and free agents", () => {
  const locked = ownerWord({ owner: null, claim: { why: "locked", processAt: RUN }, tz: "America/Chicago", now: SAT });
  assert.deepEqual(locked, { kind: "locked", text: "Locked", short: "Locked", you: false, teamId: null });
  // a league whose every add is a claim: still a free agent on line 2 (the ⊕ shows the claim date)
  const league = ownerWord({ owner: null, claim: { why: "league", processAt: RUN }, tz: "UTC", now: SAT });
  assert.deepEqual(league, { kind: "fa", text: "Free agent", short: "FA", you: false, teamId: null });
  assert.equal(ownerWord({ owner: null, tz: "UTC" }).kind, "fa");
});

test("ownerLine: the card's owner line for an unrostered player", () => {
  assert.equal(ownerLine(ownerWord({ owner: null, claim: { why: "waivers", processAt: RUN }, tz: "America/Los_Angeles", now: SAT })), "Free agent · Waivers · Clears Tue");
  assert.equal(ownerLine(ownerWord({ owner: null, claim: { why: "locked", processAt: RUN }, tz: "UTC" })), "Free agent · Locked until waivers run");
  assert.equal(ownerLine(ownerWord({ owner: TEAM_B, tz: "UTC" })), "Team B");
});

test("waiverClearsLabel: today, a weekday, a date, soon — by the league's calendar day", () => {
  assert.equal(waiverClearsLabel(RUN, "America/New_York", SAT), "Clears Tue");
  assert.equal(waiverClearsLabel(RUN, "Europe/London", SAT), "Clears Wed");
  assert.equal(waiverClearsLabel(RUN, "Pacific/Auckland", SAT), "Clears Wed");
  // late on Tuesday evening: still Tuesday in New York (today), already Wednesday's run in London (tomorrow)
  const tueNight = new Date("2026-12-15T23:30:00Z");
  assert.equal(waiverClearsLabel(RUN, "America/New_York", tueNight), "Clears Today");
  assert.equal(waiverClearsLabel(RUN, "Europe/London", tueNight), "Clears Wed");
  // more than six days away: the date
  assert.equal(waiverClearsLabel("2026-12-30T08:00:00Z", "America/New_York", SAT), "Clears Dec 30");
  // six days out is still a weekday; a week out (the same weekday again) is a date
  assert.equal(waiverClearsLabel("2026-12-18T03:00:00Z", "Asia/Tokyo", SAT), "Clears Fri");
  assert.equal(waiverClearsLabel("2026-12-19T03:00:00Z", "Asia/Tokyo", SAT), "Clears Dec 19");
  // the run time has passed but the run hasn't happened yet
  assert.equal(waiverClearsLabel(RUN, "America/New_York", new Date("2026-12-16T03:05:00Z")), "Clears Soon");
  // nothing to say
  assert.equal(waiverClearsLabel(null, "UTC", SAT), null);
  assert.equal(waiverClearsLabel("not a date", "UTC", SAT), null);
  // an unknown zone falls back to UTC rather than throwing
  assert.equal(waiverClearsLabel(RUN, "Not/AZone", SAT), "Clears Wed");
});

test("claimDateShort / claimRunLabel: the ⊕'s date and the claim run, in the league time zone", () => {
  // more than a week ahead (or past): the month and day
  const early = new Date("2026-12-01T12:00:00Z");
  assert.equal(claimDateShort(RUN, "America/New_York", early), "Dec 15");
  assert.equal(claimDateShort(RUN, "Europe/London", early), "Dec 16");
  // within a week: the weekday
  const near = new Date("2026-12-13T12:00:00Z");
  assert.equal(claimDateShort(RUN, "America/New_York", near), "Tue");
  assert.equal(claimDateShort(RUN, "Europe/London", near), "Wed");
  assert.equal(claimDateShort(RUN, "Europe/London", new Date("2026-12-20T00:00:00Z")), "Dec 16");
  assert.equal(claimDateShort(null, "UTC"), null);
  assert.equal(space(claimRunLabel(RUN, "America/New_York")), "Tue, Dec 15, 10:00 PM");
  assert.equal(space(claimRunLabel(RUN, "Asia/Tokyo")), "Wed, Dec 16, 12:00 PM");
});

test("nameMatchTier: whole name, a whole word or the NFL team code, a prefix, anywhere", () => {
  const p = { fullName: "Jordan Example", team: "ZZZ" };
  assert.equal(nameMatchTier("jordan example", p), 0);
  assert.equal(nameMatchTier("JordanExample", p), 0);
  assert.equal(nameMatchTier("example", p), 1);
  assert.equal(nameMatchTier("exa", p), 2);
  assert.equal(nameMatchTier("jordan ex", p), 2);
  assert.equal(nameMatchTier("zzz", p), 1);
  assert.equal(nameMatchTier("dan ex", p), 3);
  // a team code outranks names that only start with it
  assert.ok(nameMatchTier("ZZZ", p)! < nameMatchTier("zzz", { fullName: "Zzzach Sample", team: "YYY" })!);
  assert.equal(nameMatchTier("qqq", p), null);
  assert.equal(nameMatchTier("", p), 0);
  // accents and punctuation don't matter
  assert.equal(nameMatchTier("jose", { fullName: "José Sample-Name Jr.", team: null }), 1);
  assert.equal(nameMatchTier("o'neil", { fullName: "Pat O'Neil", team: null }), 1);
});

test("searchRank: name match first, then (free agents) projection, then the prominence tiebreak, then the name", () => {
  const sort = (list: SearchRankable[], q: string, mode: "all" | "fa" = "all") => [...list].sort((a, b) => searchRank(a, b, { q, mode })).map((p) => p.fullName);
  const exWord: SearchRankable = { fullName: "Ex Ample", team: "AAA", searchRank: 400 };
  const exInside: SearchRankable = { fullName: "Rex Tower", team: "AAA", searchRank: 1 };
  assert.deepEqual(sort([exInside, exWord], "ex"), ["Ex Ample", "Rex Tower"]);

  const a: SearchRankable = { fullName: "Alpha Player", team: "AAA", searchRank: 30, proj: 8.1 };
  const b: SearchRankable = { fullName: "Bravo Player", team: "BBB", searchRank: 10, proj: 11.4 };
  const c: SearchRankable = { fullName: "Charlie Player", team: "CCC", searchRank: null, proj: null };
  const d: SearchRankable = { fullName: "Delta Player", team: "DDD", searchRank: 20, proj: 11.4 };
  // every player: the feed's prominence (lower first, unranked last)
  assert.deepEqual(sort([c, a, d, b], ""), ["Bravo Player", "Delta Player", "Alpha Player", "Charlie Player"]);
  // free agents: this week's projection (none last), ties by prominence
  assert.deepEqual(sort([c, a, d, b], "", "fa"), ["Bravo Player", "Delta Player", "Alpha Player", "Charlie Player"]);
  assert.deepEqual(sort([a, c, { ...b, proj: 1 }], "", "fa"), ["Alpha Player", "Bravo Player", "Charlie Player"]);
  // same everything: the name
  const e: SearchRankable = { fullName: "Echo Player", team: "EEE", searchRank: null };
  const f: SearchRankable = { fullName: "Foxtrot Player", team: "FFF", searchRank: null };
  assert.deepEqual(sort([f, e], "player"), ["Echo Player", "Foxtrot Player"]);
});

test("searchPositionOptions: All, then the positions the league's slots hold; a defense reads DST", () => {
  const all = searchPositionOptions(DEFAULT_SETTINGS);
  assert.deepEqual(
    all.map((o) => o.label),
    ["All", "QB", "RB", "WR", "TE", "K", "DST"],
  );
  assert.equal(all.find((o) => o.label === "DST")?.value, "DEF");
  const noKicker: LeagueSettings = { ...DEFAULT_SETTINGS, roster: { ...DEFAULT_SETTINGS.roster, slots: DEFAULT_SETTINGS.roster.slots.filter((s) => !s.eligible.includes("K")) } };
  assert.deepEqual(
    searchPositionOptions(noKicker).map((o) => o.value),
    ["ALL", "QB", "RB", "WR", "TE", "DEF"],
  );
  const idp: LeagueSettings = { ...DEFAULT_SETTINGS, roster: { ...DEFAULT_SETTINGS.roster, idpEnabled: true } };
  assert.deepEqual(searchPositionOptions(idp).slice(-3).map((o) => o.value), ["DL", "LB", "DB"]);
  assert.equal(positionWord("K"), "kicker");
  assert.equal(positionWord("??"), "player");
});

test("bidProblem: the claim sheet's reasons match the server's (validateBid)", () => {
  const rule = { min: 1, step: 1, balance: 40 };
  assert.equal(bidProblem(0, rule), "The minimum bid is $1.");
  assert.equal(bidProblem(41, rule), "You only have $40 of waiver budget left.");
  assert.equal(bidProblem(2.5, rule), "Bid must be a whole number of dollars.");
  assert.equal(bidProblem(7, { ...rule, step: 5 }), "Bids go up in $5 increments.");
  assert.equal(bidProblem(40, rule), null);
  const s: LeagueSettings = { ...DEFAULT_SETTINGS, waivers: { ...DEFAULT_SETTINGS.waivers, minBid: 3, allowZeroBids: false, bidIncrement: 1 } };
  for (const bid of [0, 2, 3, 50, 51]) assert.equal(validateBid(s, bid, 50), bidProblem(bid, { min: 3, step: 1, balance: 50 }));
  // UI words: never the stored "FAB"
  assert.doesNotMatch(bidProblem(99, rule) ?? "", /FAB/);
});
