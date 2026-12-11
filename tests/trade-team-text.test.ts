import { test } from "node:test";
import assert from "node:assert/strict";
import { labelTeamText, splitTeamText } from "@/lib/trades/format";

// made-up teams: one name sits inside another ("Gang" / "Gridiron Gang")
const TEAMS = [
  { id: "t1", name: "Gridiron Gang", manager: "Avery" },
  { id: "t2", name: "Gang", manager: "Blake" },
  { id: "t3", name: "Blitz Bunch", manager: null },
];

test("splitTeamText: a pick label's team, with the words around it", () => {
  const hit = splitTeamText("2027 2nd (via Gridiron Gang)", TEAMS);
  assert.ok(hit);
  assert.equal(hit.team.id, "t1");
  assert.equal(hit.before, "2027 2nd (via ");
  assert.equal(hit.after, ")");
});

test("splitTeamText: a verdict ending in the team name", () => {
  const hit = splitTeamText("Lopsided for Blitz Bunch", TEAMS);
  assert.deepEqual(hit && { before: hit.before, id: hit.team.id, after: hit.after }, { before: "Lopsided for ", id: "t3", after: "" });
});

test("splitTeamText: the longest name wins and a short name matches only as whole words", () => {
  assert.equal(splitTeamText("2027 1st (Gridiron Gang)", TEAMS)?.team.id, "t1");
  assert.equal(splitTeamText("2027 1st (Gang)", TEAMS)?.team.id, "t2");
  assert.equal(splitTeamText("2027 1st (Gangsters)", TEAMS), null);
  assert.equal(splitTeamText("Originally Gridiron Gang’s pick", TEAMS)?.after, "’s pick");
});

test("splitTeamText: no listed team (a label stored before a rename, a plain verdict) → null", () => {
  assert.equal(splitTeamText("2027 2nd (Old Name FC)", TEAMS), null);
  assert.equal(splitTeamText("Fair trade", TEAMS), null);
  assert.equal(splitTeamText("", TEAMS), null);
  assert.equal(splitTeamText("Lopsided for Gridiron Gang", [{ name: "" }, { name: "  " }]), null);
});

test("labelTeamText: the plain-string form for <option>s and titles", () => {
  const labelOf = (t: (typeof TEAMS)[number]) => (t.manager ? `${t.manager} - ${t.name}` : t.name);
  assert.equal(labelTeamText("2027 2nd (via Gridiron Gang)", TEAMS, labelOf), "2027 2nd (via Avery - Gridiron Gang)");
  assert.equal(labelTeamText("2027 2nd (Blitz Bunch)", TEAMS, labelOf), "2027 2nd (Blitz Bunch)");
  assert.equal(labelTeamText("2027 2nd (Old Name FC)", TEAMS, labelOf), "2027 2nd (Old Name FC)");
});
