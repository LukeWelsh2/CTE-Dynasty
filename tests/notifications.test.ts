import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMISSIONER_NOTES_HREF, notificationHref } from "@/lib/notifications/href";

test("a commissioner announcement stored with url '/' opens the hub notes", () => {
  assert.equal(notificationHref({ type: "COMMISSIONER", url: "/" }), "/league#notes");
  assert.equal(COMMISSIONER_NOTES_HREF, "/league#notes");
});

test("other commissioner urls are returned unchanged", () => {
  for (const url of ["/rules", "/league#notes", "/league", "/?tab=1", "/#notes", " /", "//", "/commissioner/system"]) {
    assert.equal(notificationHref({ type: "COMMISSIONER", url }), url);
  }
});

test("a '/' url on any other type is returned unchanged", () => {
  for (const type of ["TRADE", "WAIVER_RESULT", "CHAT", "RECAP", "RULE_PROPOSAL", "commissioner", "COMMISSIONER_NOTE"]) {
    assert.equal(notificationHref({ type, url: "/" }), "/");
  }
});

test("missing urls stay missing", () => {
  assert.equal(notificationHref({ type: "COMMISSIONER", url: null }), null);
  assert.equal(notificationHref({ type: "COMMISSIONER" }), null);
  assert.equal(notificationHref({ type: "TRADE", url: undefined }), null);
  assert.equal(notificationHref({ type: "COMMISSIONER", url: "" }), "");
});

test("deep links keep their anchors", () => {
  assert.equal(notificationHref({ type: "RULE_PROPOSAL", url: "/rules/suggestions/abc#comments" }), "/rules/suggestions/abc#comments");
  assert.equal(notificationHref({ type: "WAIVER_RESULT", url: "/waivers#results" }), "/waivers#results");
});
