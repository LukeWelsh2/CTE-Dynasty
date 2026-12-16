// Injury / news notes as UI text (src/lib/players/news-text.ts): outlet credits never reach the screen.
// Invented names and outlets only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationBodyText, notificationTitleText, stripOutletCredit } from "@/lib/players/news-text";

test("stripOutletCredit: a trailing 'X of Y reports.' credit goes", () => {
  assert.equal(stripOutletCredit("Player A (knee) did not practice Wednesday, Jane Doe of Example Daily reports."), "Player A (knee) did not practice Wednesday.");
  assert.equal(stripOutletCredit("Ankle — Player A was limited, J. M. Roe Jr. of the Team A official site reports."), "Ankle — Player A was limited.");
  assert.equal(stripOutletCredit("Player A was placed on injured reserve, Jane Doe and John Roe of Radio 870 report."), "Player A was placed on injured reserve.");
  assert.equal(stripOutletCredit("Player A has no set timetable, Jane Doe of ExampleSite.com reported Monday."), "Player A has no set timetable.");
  assert.equal(stripOutletCredit("Player A is questionable, Jane Doe reports."), "Player A is questionable.");
});

test("stripOutletCredit: per / according to / via credits go too", () => {
  assert.equal(stripOutletCredit("Player A was waived, per the league's transaction log."), "Player A was waived.");
  assert.equal(stripOutletCredit("Player A will start, according to Jane Doe of Example Daily."), "Player A will start.");
  assert.equal(stripOutletCredit("According to Jane Doe of Example Daily, Player A will start."), "Player A will start.");
  // ordinary "per" and "of" stay
  assert.equal(stripOutletCredit("Player A averaged 5.1 yards per carry, one of the best marks of the week."), "Player A averaged 5.1 yards per carry, one of the best marks of the week.");
});

test("stripOutletCredit: credits inside a sentence and after a quote", () => {
  assert.equal(
    stripOutletCredit("Player B starts for now, as Jane Doe and John Roe of Example Daily report that Player A (knee) is week-to-week."),
    "Player B starts for now, as Player A (knee) is week-to-week.",
  );
  assert.equal(stripOutletCredit('"He looks ready," Jane Doe of Example Daily reports.'), '"He looks ready."');
  // a credit in the first sentence keeps the second
  assert.equal(
    stripOutletCredit('Player A is likely out, Jane Doe of Example Daily reports. "It will be tough," the coach said.'),
    'Player A is likely out. "It will be tough," the coach said.',
  );
});

test("stripOutletCredit: a sentence that still names an outlet or sportsbook is dropped", () => {
  assert.equal(stripOutletCredit("Player A is out. He told ESPN he hopes to return soon."), "Player A is out.");
  assert.equal(stripOutletCredit("Odds moved at DraftKings. Player A is active."), "Player A is active.");
  // nothing left: the caller falls back to its own line
  assert.equal(stripOutletCredit("Watch on ESPN."), "");
  assert.equal(stripOutletCredit(null), "");
  // a credit cut off by an earlier 240-character trim
  assert.equal(stripOutletCredit("Player A did not practice Thursday, Jane Doe of the Team A offic"), "Player A did not practice Thursday.");
});

test("stripOutletCredit: an abbreviation inside the outlet name does not split the credit", () => {
  assert.equal(
    stripOutletCredit("Player A (back) did not practice Wednesday, Jane Doe of the St. Example Gazette reports."),
    "Player A (back) did not practice Wednesday.",
  );
  assert.equal(
    stripOutletCredit("Player A is questionable, John Roe of the Ft. Example Herald reports. He is expected to play."),
    "Player A is questionable. He is expected to play.",
  );
});

test("stripOutletCredit: text without a credit is unchanged", () => {
  for (const t of ["Knee", "Player A (hamstring) was a limited participant in practice.", "Player A caught four of five targets for 27 yards in the 35-33 loss."]) {
    assert.equal(stripOutletCredit(t), t);
  }
});

test("notification text: stored lineup warnings name slots in words; an older touchdown title in Title Case", () => {
  assert.equal(notificationBodyText("LINEUP_WARNING", "Derrick Henry (W/R/T) is on a bye this week."), "Derrick Henry (Flex) is on a bye this week.");
  assert.equal(notificationBodyText("LINEUP_WARNING", "Your SFLEX slot is empty (next kickoff Sun 1:00 PM)."), "Your Superflex slot is empty (next kickoff Sun 1:00 PM).");
  assert.equal(notificationBodyText("LINEUP_WARNING", "Josh Allen (QB) is Doubtful — kickoff Sun 1:00 PM."), "Josh Allen (QB) is Doubtful — kickoff Sun 1:00 PM.");
  // another type keeps its text
  assert.equal(notificationBodyText("TRADE", "Swap (W/R/T)"), "Swap (W/R/T)");
  assert.equal(notificationTitleText("TOUCHDOWN", "🏈 TOUCHDOWN – Derrick Henry"), "🏈 Touchdown – Derrick Henry");
  assert.equal(notificationTitleText("TOUCHDOWN", "🏈 Touchdown – Derrick Henry"), "🏈 Touchdown – Derrick Henry");
  assert.equal(notificationTitleText("LINEUP_WARNING", "Lineup warning: empty W/R/T slot"), "Lineup warning: empty Flex slot");
  assert.equal(notificationTitleText("LINEUP_WARNING", "Lineup warning: empty QB slot"), "Lineup warning: empty QB slot");
  assert.equal(notificationTitleText("NEWS", null), "");
});

test("notificationBodyText: only injury notes are cleaned", () => {
  assert.equal(notificationBodyText("INJURY", "Player A is out, Jane Doe of Example Daily reports."), "Player A is out.");
  // a commissioner's or a manager's own words are left alone
  assert.equal(notificationBodyText("COMMISSIONER", "Watch the game on ESPN tonight."), "Watch the game on ESPN tonight.");
  assert.equal(notificationBodyText("INJURY", null), "");
});
