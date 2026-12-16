// The manager first name in front of team names (src/lib/manager-label.ts, the kit's TeamName; docs/DESIGN.md §4.4).
// Invented people and teams only.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { firstNameOf, managerFirstName, managerFirstNameMap, TEAM_MANAGER_INCLUDE, TEAM_MANAGER_SELECT, teamLabel } from "@/lib/manager-label";

// the kit's .tsx compiles to React.createElement under tsx: give it the global React, then load it
async function kit() {
  (globalThis as { React?: typeof React }).React = React;
  const { TeamName } = await import("@/components/ui/core");
  const { ManagerNamesProvider } = await import("@/components/ui/manager-names");
  return { TeamName, ManagerNamesProvider };
}

test("firstNameOf: the first word of a trimmed name, null when empty", () => {
  assert.equal(firstNameOf("Avery Quinn"), "Avery");
  assert.equal(firstNameOf("  Rowan   de la Cruz "), "Rowan");
  assert.equal(firstNameOf("Prince"), "Prince");
  assert.equal(firstNameOf("Mary-Jo Fenwick"), "Mary-Jo");
  assert.equal(firstNameOf("   "), null);
  assert.equal(firstNameOf(""), null);
  assert.equal(firstNameOf(null), null);
  assert.equal(firstNameOf(undefined), null);
});

test("firstNameOf: a nickname that starts with 'The' is the whole name; short real names stay (I-047)", () => {
  assert.equal(firstNameOf("The Commish"), "The Commish");
  assert.equal(firstNameOf("  the   Commish "), "the Commish");
  assert.equal(teamLabel("Concussion Protocol", firstNameOf("The Commish")), "The Commish - Concussion Protocol");
  // "The" alone, and names that only start with the letters
  assert.equal(firstNameOf("The"), "The");
  assert.equal(firstNameOf("Theo Park"), "Theo");
  // no article or honorific list and no length rule
  assert.equal(firstNameOf("An Nguyen"), "An");
  assert.equal(firstNameOf("Al Smith"), "Al");
  assert.equal(firstNameOf("A. J. Brown"), "A.");
  assert.equal(managerFirstName({ owner: { name: "The Commish" } }), "The Commish");
});

test("managerFirstName: owner's first word, else the import placeholder, else none — never invented", () => {
  assert.equal(managerFirstName({ owner: { name: "Avery Quinn" }, placeholderManager: "Blake" }), "Avery", "the owner wins over a stale placeholder");
  assert.equal(managerFirstName({ owner: null, placeholderManager: "  Blake " }), "Blake", "an unclaimed import team: its placeholder, trimmed");
  assert.equal(managerFirstName({ owner: null, placeholderManager: null }), null);
  assert.equal(managerFirstName({ owner: null, placeholderManager: "   " }), null);
  assert.equal(managerFirstName({ owner: { name: "   " }, placeholderManager: "Blake" }), "Blake", "a blank owner name falls through");
  assert.equal(managerFirstName({}), null);
  assert.equal(managerFirstName(null), null);
  assert.equal(managerFirstName(undefined), null);
  // the owner passed apart from the team row
  assert.equal(managerFirstName({ placeholderManager: "Blake" }, { name: "Casey Moreau" }), "Casey");
  assert.equal(managerFirstName({ placeholderManager: "Blake" }, null), "Blake");
});

test("teamLabel: the plain string 'First - Team', the name alone without a first name", () => {
  assert.equal(teamLabel("Gridiron Gang", "Avery"), "Avery - Gridiron Gang");
  assert.equal(teamLabel("Gridiron Gang", " Avery "), "Avery - Gridiron Gang");
  assert.equal(teamLabel("Gridiron Gang", null), "Gridiron Gang");
  assert.equal(teamLabel("Gridiron Gang", ""), "Gridiron Gang");
  assert.equal(teamLabel("Gridiron Gang"), "Gridiron Gang");
});

test("managerFirstNameMap: teamId → first name for teams that have one", () => {
  const map = managerFirstNameMap([
    { id: "t1", owner: { name: "Avery Quinn" }, placeholderManager: null },
    { id: "t2", owner: null, placeholderManager: "Blake" },
    { id: "t3", owner: null, placeholderManager: null },
  ]);
  assert.deepEqual(map, { t1: "Avery", t2: "Blake" });
});

test("the Prisma fragments load the owner's name and the placeholder", () => {
  assert.deepEqual(TEAM_MANAGER_SELECT, { placeholderManager: true, owner: { select: { name: true } } });
  assert.deepEqual(TEAM_MANAGER_INCLUDE, { owner: { select: { name: true } } });
});

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]+>/g, "");

test("TeamName: the league map gives the first name, set smaller in front of the truncating team name", async () => {
  const { TeamName, ManagerNamesProvider } = await kit();
  const out = html(createElement(ManagerNamesProvider, { names: { t1: "Avery" }, children: createElement(TeamName, { team: { id: "t1", name: "Gridiron Gang" }, className: "text-headline" }) }));
  assert.equal(text(out), "Avery - Gridiron Gang");
  assert.match(out, /<span class="[^"]*text-manager[^"]*">Avery - <\/span>/, "the prefix carries the manager role");
  assert.match(out, /<span class="min-w-0 truncate">Gridiron Gang<\/span>/, "only the team name truncates");
  assert.match(out, /^<span class="[^"]*inline-flex[^"]*text-headline/, "className reaches the outer span");
});

test("TeamName: an explicit first name wins over the map; null shows none; no id and no map shows the name alone", async () => {
  const { TeamName, ManagerNamesProvider } = await kit();
  const inMap = (el: ReturnType<typeof createElement>) => html(createElement(ManagerNamesProvider, { names: { t1: "Avery" }, children: el }));
  assert.equal(text(inMap(createElement(TeamName, { team: { id: "t1", name: "Gridiron Gang" }, manager: "Casey" }))), "Casey - Gridiron Gang");
  const none = inMap(createElement(TeamName, { team: { id: "t1", name: "Gridiron Gang" }, manager: null }));
  assert.equal(text(none), "Gridiron Gang");
  assert.doesNotMatch(none, /text-manager/);
  assert.equal(text(html(createElement(TeamName, { team: { id: "t1", name: "Gridiron Gang" } }))), "Gridiron Gang", "no provider: no prefix");
  assert.equal(text(inMap(createElement(TeamName, { team: { id: "t9", name: "Harbor Hawks" } }))), "Harbor Hawks", "a team without a manager: no dash");
});

test("TeamName wrap: inline text that keeps the first name with the team name's first word", async () => {
  const { TeamName } = await kit();
  const out = html(createElement(TeamName, { team: { name: "Gridiron Gang Of Five" }, manager: "Avery", wrap: true }));
  assert.equal(text(out), "Avery - Gridiron Gang Of Five");
  // the glued chunk takes the one-line pattern (V1): the first name never shrinks, the head word truncates before the
  // chunk can overflow a narrow column ("The Commish - Concussi…" rather than a clipped "Concussio")
  assert.match(
    out,
    /<span class="inline-flex max-w-full items-baseline whitespace-nowrap align-baseline"><span class="shrink-0 whitespace-pre text-manager">Avery - <\/span><span class="min-w-0 truncate">Gridiron<\/span><\/span> Gang Of Five/,
  );
  assert.equal(text(html(createElement(TeamName, { team: { name: "Solo" }, manager: "Avery", wrap: true }))), "Avery - Solo");
  assert.equal(text(html(createElement(TeamName, { team: { name: "Solo" }, wrap: true }))), "Solo");
});
