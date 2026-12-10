import { test } from "node:test";
import assert from "node:assert/strict";
import { americanOdds, boardRound, formatOdds, MINUS, ODDS_CAP, ODDS_STYLE, oddsMove, oddsWords, pctText } from "@/lib/playoffs/odds-format";

test("odds style: one constant, American by default", () => {
  assert.equal(ODDS_STYLE, "american");
});

test("americanOdds: fair prices with the right sign for favourites and underdogs", () => {
  // 2.5-to-1 long shot ≈ 28.6%; a 125-to-100 favourite ≈ 55.6%
  assert.equal(americanOdds(1 / 3.5), "+250");
  assert.equal(americanOdds(125 / 225), "-125");
  // a coin flip is +100; a rounded −100 also reads +100
  assert.equal(americanOdds(0.5), "+100");
  assert.equal(americanOdds(0.501), "+100");
  assert.equal(americanOdds(0.499), "+100");
  // favourite: negative; underdog: positive
  assert.match(americanOdds(0.7)!, /^-/);
  assert.match(americanOdds(0.3)!, /^\+/);
});

test("boardRound: 5 under 1000, 50 to 4999, 100 from 5000, capped", () => {
  assert.equal(boardRound(334.78), 335);
  assert.equal(boardRound(322.4), 320);
  assert.equal(boardRound(997.6), 1000);
  assert.equal(boardRound(1149), 1150);
  assert.equal(boardRound(1174), 1150);
  assert.equal(boardRound(1176), 1200);
  assert.equal(boardRound(4974), 4950);
  assert.equal(boardRound(5049), 5000);
  assert.equal(boardRound(11_040), 11_000);
  assert.equal(boardRound(80_000), ODDS_CAP);
  // through americanOdds
  assert.equal(americanOdds(0.23), "+335");
  assert.equal(americanOdds(0.08), "+1150");
  assert.equal(americanOdds(0.0091), "+10900");
  assert.equal(americanOdds(0.0001), `+${ODDS_CAP}`);
  assert.equal(americanOdds(0.9999), `-${ODDS_CAP}`);
  assert.equal(americanOdds(0.63), "-170");
});

test("americanOdds: no price at 0%, 100% or for a non-number", () => {
  assert.equal(americanOdds(0), null);
  assert.equal(americanOdds(-0.1), null);
  assert.equal(americanOdds(1), null);
  assert.equal(americanOdds(null), null);
  assert.equal(americanOdds(undefined), null);
  assert.equal(americanOdds(Number.NaN), null);
});

test("formatOdds american: a true minus on screen, dash and Champion at the edges", () => {
  assert.equal(formatOdds(0.63, "american"), `${MINUS}170`);
  assert.equal(formatOdds(0.23, "american"), "+335");
  assert.equal(formatOdds(0, "american"), "—");
  assert.equal(formatOdds(null, "american"), "—");
  assert.equal(formatOdds(1, "american", { decided: "won" }), "Champion");
  assert.equal(formatOdds(0.4, "american", { decided: "out" }), "—");
  // a certain but undecided title still shows a capped price, never "Champion"
  assert.equal(formatOdds(1, "american"), `${MINUS}${ODDS_CAP}`);
  // the default style is the constant
  assert.equal(formatOdds(0.23), formatOdds(0.23, ODDS_STYLE));
});

test("formatOdds percent: whole percents, <1% / >99% until decided", () => {
  assert.equal(formatOdds(0.236, "percent"), "24%");
  assert.equal(formatOdds(0.004, "percent"), "<1%");
  assert.equal(formatOdds(0.997, "percent"), ">99%");
  assert.equal(formatOdds(0, "percent"), "0%");
  assert.equal(formatOdds(1, "percent", { decided: "won" }), "100%");
  assert.equal(formatOdds(0.5, "percent", { decided: "out" }), "0%");
  // no American sign or "Champion" in percent mode
  for (const p of [0.01, 0.2, 0.5, 0.8, 0.99]) assert.match(formatOdds(p, "percent"), /^[<>]?\d+%$/);
});

test("pctText edges", () => {
  assert.equal(pctText(null), "—");
  assert.equal(pctText(0.5), "50%");
  assert.equal(pctText(0.0049), "<1%");
  assert.equal(pctText(0.995), ">99%");
  assert.equal(pctText(1), "100%");
  assert.equal(pctText(0.3, "won"), "100%");
  assert.equal(pctText(0.3, "out"), "0%");
});

test("oddsWords and oddsMove", () => {
  assert.equal(oddsWords("+250"), "plus 250");
  assert.equal(oddsWords(`${MINUS}125`), "minus 125");
  assert.equal(oddsWords("-125"), "minus 125");
  assert.equal(oddsWords("—"), "no odds");
  assert.equal(oddsWords("Champion"), "champion");
  assert.equal(oddsWords("<1%"), "under 1%");
  assert.equal(oddsMove(0.3, 0.2), "up");
  assert.equal(oddsMove(0.2, 0.3), "down");
  assert.equal(oddsMove(0.2301, 0.2302), "same");
  assert.equal(oddsMove(0, 0.2), null);
  assert.equal(oddsMove(0.2, null), null);
});
