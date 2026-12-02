// Test-site features: host detection, SITE_MODE, public URLs, reset-link permissions, feedback logic and the
// /preview wrapper. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appBaseUrl, DEMO_DEFAULT_PASSWORD, demoAccountLocked, demoSignInRefused, effectiveSiteAdmin, HOST_ENV_VARS, isDemoEmail, isTestSite, onHostingPlatform, resetUrl, siteAdminEmail } from "@/lib/site";
import { joinTeamPlan } from "@/lib/auth/join-plan";
import { clientIpFrom, isPrivateIp } from "@/lib/auth/client-ip";
import { resetLinkBlocker, type ResetLinkActor, type ResetLinkTarget } from "@/lib/commissioner/reset-link";
import {
  clip,
  feedbackCounts,
  feedbackHref,
  feedbackSchema,
  feedbackStatusSchema,
  filterStatuses,
  fixedNotice,
  newFeedbackNotice,
  parseFeedbackFilter,
  safeAppPath,
  viewportLabel,
} from "@/lib/feedback/logic";
import { etagMatches, isPreviewDataFile, previewEtag, wrapPreviewHtml } from "@/lib/preview/html";
import { AUDIT_LABELS } from "@/lib/commissioner/audit-labels";

// ───────── hosting / site mode ─────────
test("onHostingPlatform accepts every Railway / Render variable, old and new", () => {
  for (const k of HOST_ENV_VARS) assert.equal(onHostingPlatform({ [k]: "x" }), true, k);
  for (const k of ["RAILWAY_ENVIRONMENT_NAME", "RAILWAY_PROJECT_ID", "RAILWAY_SERVICE_ID"]) assert.equal(onHostingPlatform({ [k]: "abc-123" }), true, k);
  assert.equal(onHostingPlatform({}), false);
  assert.equal(onHostingPlatform({ RAILWAY_PROJECT_ID: "  " }), false, "blank values don't count");
  assert.equal(onHostingPlatform({ APP_URL: "https://example.test" }), false);
  // HOSTED: the owner's switch for any other public deploy (docker compose on a server)
  assert.equal(onHostingPlatform({ HOSTED: "1" }), true);
  assert.equal(onHostingPlatform({ HOSTED: "true" }), true);
  for (const v of ["0", "false", "no", "OFF", " "]) assert.equal(onHostingPlatform({ HOSTED: v }), false, v);
  assert.equal(demoSignInRefused("commish@ctedynasty.local", DEMO_DEFAULT_PASSWORD, { HOSTED: "1" }), true);
});

test("isTestSite only for SITE_MODE=test", () => {
  assert.equal(isTestSite({ SITE_MODE: "test" }), true);
  assert.equal(isTestSite({ SITE_MODE: " TEST " }), true);
  assert.equal(isTestSite({ SITE_MODE: "live" }), false);
  assert.equal(isTestSite({ SITE_MODE: "" }), false);
  assert.equal(isTestSite({}), false);
});

test("appBaseUrl: APP_URL, else the host's domain; localhost ignored on a host", () => {
  assert.equal(appBaseUrl({}), "http://localhost:3000");
  assert.equal(appBaseUrl({ APP_URL: "https://league.example.test/" }), "https://league.example.test");
  assert.equal(appBaseUrl({ APP_URL: "http://localhost:3000" }), "http://localhost:3000", "local dev keeps localhost");
  assert.equal(appBaseUrl({ APP_URL: "http://localhost:3000", RAILWAY_SERVICE_ID: "s", RAILWAY_PUBLIC_DOMAIN: "app-x.up.railway.app" }), "https://app-x.up.railway.app");
  assert.equal(appBaseUrl({ RAILWAY_PUBLIC_DOMAIN: "https://app-y.up.railway.app" }), "https://app-y.up.railway.app");
  assert.equal(appBaseUrl({ APP_URL: "https://custom.example.test", RAILWAY_PUBLIC_DOMAIN: "app-z.up.railway.app" }), "https://custom.example.test");
  assert.equal(appBaseUrl({ RENDER: "true", RENDER_EXTERNAL_URL: "https://app.onrender.example/" }), "https://app.onrender.example");
  assert.equal(appBaseUrl({ RAILWAY_PROJECT_ID: "p", APP_URL: "http://127.0.0.1:3000" }), "http://localhost:3000", "no domain yet: falls back");
});

test("resetUrl builds the /reset link from the base", () => {
  assert.equal(resetUrl("abc_DEF-123", "https://league.example.test/"), "https://league.example.test/reset/abc_DEF-123");
  assert.equal(resetUrl("a/b", "http://localhost:3000"), "http://localhost:3000/reset/a%2Fb");
});

// ───────── reset link permissions ─────────
const L = "league-1";
const OTHER = "league-2";
const commish: ResetLinkActor = { userId: "u-commish", isSiteAdmin: false, fullPowers: true, roles: [{ leagueId: L, role: "COMMISSIONER" }] };
const coFull: ResetLinkActor = { userId: "u-co", isSiteAdmin: false, fullPowers: true, roles: [{ leagueId: L, role: "CO_COMMISSIONER" }] };
const coLimited: ResetLinkActor = { ...coFull, fullPowers: false };
const target = (over: Partial<ResetLinkTarget> = {}): ResetLinkTarget => ({ userId: "u-target", name: "Pat Example", isSiteAdmin: false, roles: [{ leagueId: L, role: "MANAGER" }], ...over });

test("resetLinkBlocker: managers yes, anyone with commissioner powers elsewhere no", () => {
  assert.equal(resetLinkBlocker(commish, target(), L), null);
  assert.equal(resetLinkBlocker(coFull, target(), L), null);
  // a manager who also plays in a league the actor doesn't run: the link would sign in there too
  assert.match(resetLinkBlocker(commish, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /another league on this site that you don't run/);
  assert.match(resetLinkBlocker(coFull, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /don't run/);
  // …fine when the actor is that league's commissioner, not when only its co-commissioner
  const runsBoth: ResetLinkActor = { ...commish, roles: [...commish.roles, { leagueId: OTHER, role: "COMMISSIONER" }] };
  assert.equal(resetLinkBlocker(runsBoth, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L), null);
  const coThere: ResetLinkActor = { ...commish, roles: [...commish.roles, { leagueId: OTHER, role: "CO_COMMISSIONER" }] };
  assert.match(resetLinkBlocker(coThere, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /don't run/);
  // a role here is reported before one elsewhere
  assert.match(resetLinkBlocker(coFull, target({ roles: [{ leagueId: OTHER, role: "MANAGER" }, { leagueId: L, role: "COMMISSIONER" }] }), L) ?? "", /is the commissioner/);
  // self is always fine
  assert.equal(resetLinkBlocker(commish, target({ userId: "u-commish", roles: [{ leagueId: L, role: "COMMISSIONER" }] }), L), null);
  // limited co-commissioner
  assert.match(resetLinkBlocker(coLimited, target(), L) ?? "", /Only the commissioner/);
  // not in this league
  assert.match(resetLinkBlocker(commish, target({ roles: [{ leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /isn't in this league/);
  // site admin target
  assert.match(resetLinkBlocker(commish, target({ isSiteAdmin: true }), L) ?? "", /site admin/);
  // co-commissioner here: the commissioner may, another co-commissioner may not
  const co = target({ roles: [{ leagueId: L, role: "CO_COMMISSIONER" }] });
  assert.equal(resetLinkBlocker(commish, co, L), null);
  assert.match(resetLinkBlocker(coFull, co, L) ?? "", /co-commissioner/);
  // the commissioner can't be reset by a co-commissioner
  assert.match(resetLinkBlocker(coFull, target({ roles: [{ leagueId: L, role: "COMMISSIONER" }] }), L) ?? "", /the commissioner/);
  // commissioner / co-commissioner of another league the actor doesn't run
  assert.match(resetLinkBlocker(commish, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "COMMISSIONER" }] }), L) ?? "", /another league/);
  assert.match(resetLinkBlocker(commish, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "CO_COMMISSIONER" }] }), L) ?? "", /another league/);
  // …unless the actor is that league's commissioner too
  const both: ResetLinkActor = { ...commish, roles: [...commish.roles, { leagueId: OTHER, role: "COMMISSIONER" }] };
  assert.equal(resetLinkBlocker(both, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "CO_COMMISSIONER" }] }), L), null);
  // site admins may reset managers anywhere, and commissioners of the leagues they run…
  const admin: ResetLinkActor = { ...coLimited, isSiteAdmin: true };
  assert.equal(resetLinkBlocker(admin, target({ roles: [{ leagueId: OTHER, role: "MANAGER" }] }), L), null);
  assert.equal(resetLinkBlocker({ ...admin, roles: [{ leagueId: L, role: "COMMISSIONER" }] }, target({ roles: [{ leagueId: L, role: "CO_COMMISSIONER" }] }), L), null);
  // …but never another league's commissioner or co-commissioner
  assert.match(resetLinkBlocker(admin, target({ roles: [{ leagueId: L, role: "COMMISSIONER" }] }), L) ?? "", /commissioner of this league/);
  assert.match(resetLinkBlocker(admin, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "COMMISSIONER" }] }), L) ?? "", /a league you don't run/);
});

test("resetLinkBlocker: a demo site admin gets no pass (the imported league's owner can't be taken over)", () => {
  // the demo commissioner runs the demo league; the owner joined it as a co-commissioner and runs the imported league
  const demoAdmin: ResetLinkActor = { userId: "u-demo", isSiteAdmin: true, demo: true, fullPowers: true, roles: [{ leagueId: L, role: "COMMISSIONER" }] };
  const owner = target({ name: "Owner", roles: [{ leagueId: L, role: "CO_COMMISSIONER" }, { leagueId: OTHER, role: "COMMISSIONER" }] });
  assert.match(resetLinkBlocker(demoAdmin, owner, L) ?? "", /demo accounts can't create reset links for real accounts/);
  // the site admin pass is still off even for a demo target with power elsewhere
  assert.match(resetLinkBlocker(demoAdmin, { ...owner, demo: true }, L) ?? "", /runs another league/);
  // a tester who also manages a team in the imported league
  assert.match(resetLinkBlocker(demoAdmin, target({ roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /real accounts/);
  assert.match(resetLinkBlocker(demoAdmin, target({ demo: true, roles: [{ leagueId: L, role: "MANAGER" }, { leagueId: OTHER, role: "MANAGER" }] }), L) ?? "", /don't run/);
  // demo accounts in the demo league still work (the commissioner's normal powers)…
  assert.equal(resetLinkBlocker(demoAdmin, target({ demo: true }), L), null);
  // …but a real account there never gets a link from a demo account (its password is shared with testers)
  assert.match(resetLinkBlocker(demoAdmin, target(), L) ?? "", /demo accounts can't create reset links for real accounts/);
  assert.match(resetLinkBlocker({ ...demoAdmin, isSiteAdmin: false }, target({ roles: [{ leagueId: L, role: "CO_COMMISSIONER" }] }), L) ?? "", /real accounts/);
  // a real commissioner may still reset a real manager
  assert.equal(resetLinkBlocker(commish, target(), L), null);
});

test("resetLinkBlocker at use time: a link made before the target gained power elsewhere no longer works", () => {
  // a real commissioner created a link for their team-less co-commissioner (allowed then)…
  const before = target({ roles: [{ leagueId: L, role: "CO_COMMISSIONER" }] });
  assert.equal(resetLinkBlocker(commish, before, L), null);
  // …who then imported a league and became its commissioner: resetPasswordAction re-runs the check and refuses
  const after = target({ roles: [{ leagueId: L, role: "CO_COMMISSIONER" }, { leagueId: OTHER, role: "COMMISSIONER" }] });
  assert.match(resetLinkBlocker(commish, after, L) ?? "", /runs another league/);
  // the importer left the creator's league: not in this league any more
  assert.match(resetLinkBlocker(commish, target({ roles: [{ leagueId: OTHER, role: "COMMISSIONER" }] }), L) ?? "", /isn't in this league/);
  // the creator lost their powers since (demoted co-commissioner): refused
  assert.match(resetLinkBlocker({ ...coFull, fullPowers: false, roles: [{ leagueId: L, role: "MANAGER" }] }, target(), L) ?? "", /Only the commissioner/);
});

test("effectiveSiteAdmin / demoAccountLocked / siteAdminEmail: demo accounts never admins on a host", () => {
  const host = { RAILWAY_PROJECT_ID: "p" };
  assert.equal(effectiveSiteAdmin({ email: "commish@ctedynasty.local", isSiteAdmin: true }, host), false);
  assert.equal(effectiveSiteAdmin({ email: "commish@ctedynasty.local", isSiteAdmin: true }, {}), true, "local dev keeps the demo admin");
  assert.equal(effectiveSiteAdmin({ email: "owner@example.test", isSiteAdmin: true }, host), true);
  assert.equal(effectiveSiteAdmin({ email: "owner@example.test", isSiteAdmin: false }, host), false);
  assert.equal(demoAccountLocked("a@ctedynasty.local", host), true);
  assert.equal(demoAccountLocked("a@ctedynasty.local", {}), false);
  assert.equal(demoAccountLocked("owner@example.test", host), false);
  assert.equal(siteAdminEmail({ SITE_ADMIN_EMAIL: " Owner@Example.test " }), "owner@example.test");
  assert.equal(siteAdminEmail({ SITE_ADMIN_EMAIL: "commish@ctedynasty.local" }), null);
  assert.equal(siteAdminEmail({}), null);
});

test("audit labels exist for the new commissioner actions", () => {
  assert.ok(AUDIT_LABELS["member.reset_link"]);
  assert.ok(AUDIT_LABELS["feedback.status"]);
  for (const a of ["league.owner_invite", "league.import", "league.import_delete", "faab.set_remaining"]) assert.ok(AUDIT_LABELS[a], a);
});

// ───────── feedback ─────────
const UPLOAD = `/api/upload/${"a".repeat(32)}.png`;

test("feedbackSchema keeps the answers and drops malformed auto-captured fields", () => {
  const ok = feedbackSchema.parse({
    trying: "  Set my lineup  ",
    happened: "The Save button did nothing",
    path: "/team?week=3",
    viewport: "390x844 @3x",
    userAgent: "Mozilla/5.0 (Example)",
    screenshotUrl: UPLOAD,
    context: { theme: "dark", standalone: true, timezone: "America/Chicago" },
  });
  assert.equal(ok.trying, "Set my lineup");
  assert.equal(ok.path, "/team?week=3");
  assert.equal(ok.viewport, "390x844 @3x");
  assert.equal(ok.screenshotUrl, UPLOAD);
  assert.deepEqual(ok.context, { theme: "dark", standalone: true, timezone: "America/Chicago" });

  const junk = feedbackSchema.parse({ trying: "abc", happened: "def", path: "//evil.example/x", viewport: "huge", context: "nope" as never, screenshotUrl: "" });
  assert.equal(junk.path, undefined, "protocol-relative paths are dropped");
  assert.equal(junk.viewport, undefined);
  assert.equal(junk.screenshotUrl, undefined);
  assert.deepEqual(junk.context, {});
  assert.equal(feedbackSchema.parse({ trying: "abc", happened: "def", path: "/\\evil" }).path, undefined);
  // browsers drop tab / CR / LF while parsing a URL, so these would become "//evil…" in an href
  for (const p of ["/\t/evil.example/x", "/\n/evil", "/\r/evil", "/\t\t/evil", "/ /evil", "/\u00a0/evil", "/\u0000/evil", "/.//evil", "/a/..//evil", "http://evil.example/"]) {
    assert.equal(feedbackSchema.parse({ trying: "abc", happened: "def", path: p }).path, undefined, JSON.stringify(p));
  }
  assert.equal(feedbackSchema.parse({ trying: "abc", happened: "def", context: { theme: "neon" } as never }).context.theme, undefined);
});

test("safeAppPath: same-site paths only, normalised", () => {
  assert.equal(safeAppPath("/team?week=3"), "/team?week=3");
  assert.equal(safeAppPath("  /players?pos=RB  "), "/players?pos=RB");
  assert.equal(safeAppPath("/"), "/");
  assert.equal(safeAppPath("/a/../b"), "/b");
  assert.equal(safeAppPath(safeAppPath("/x/./y?z=1#h")), "/x/y?z=1#h", "idempotent");
  // percent-encoded text that decodes to something harmless stays as it was
  assert.equal(safeAppPath("/players?q=Ja%27Marr%20C"), "/players?q=Ja%27Marr%20C");
  assert.equal(safeAppPath("/players?next=%2Fteam"), "/players?next=%2Fteam", "an encoded slash later on is fine");
  assert.equal(safeAppPath("/teams/abc-123/roster#top"), "/teams/abc-123/roster#top");
  for (const bad of [
    // raw control characters / whitespace (browsers drop tab, CR, LF: "/\t/evil" → "//evil")
    "/\t/evil", "/\n/evil", "/\r/evil", "/\t/evil.example/x", "/a b", "/\x7f", "/\u0085/evil", "/\u2028/evil",
    // protocol-relative and backslash forms, anywhere in the path
    "//evil", "/\\evil", "/a\\b", "/a/\\\\evil", "\\/evil",
    // percent-encoded forms of the same tricks (decoded once or twice)
    "/%09/evil", "/%0a/evil", "/%0D/evil", "/%00", "/%2F/evil", "/%2f%2fevil", "/%5Cevil", "/a%5Cb", "/%252F/evil", "/%255C/evil",
    // malformed escapes
    "/%E0%A4%A", "/%zz", "/%",
    // dot segments that collapse to "//host"
    "/.//evil", "/..//evil", "/.%2e//evil", "/%2e%2e//evil",
    // not a path on this site
    "", "players", "javascript:alert(1)", "https://evil.example/", "http:/evil", "/" + "x".repeat(300),
  ]) {
    assert.equal(safeAppPath(bad), null, JSON.stringify(bad));
  }
  assert.equal(safeAppPath(null), null);
  assert.equal(safeAppPath(42), null);
});

test("feedbackSchema rejects missing answers and foreign screenshot URLs", () => {
  const empty = feedbackSchema.safeParse({ trying: " ", happened: "Something broke" });
  assert.equal(empty.success, false);
  assert.match(empty.error!.issues[0].message, /trying to do/);
  const long = feedbackSchema.safeParse({ trying: "x".repeat(1001), happened: "ok ok" });
  assert.equal(long.success, false);
  const foreign = feedbackSchema.safeParse({ trying: "abc", happened: "def", screenshotUrl: "https://example.test/a.png" });
  assert.equal(foreign.success, false);
});

test("feedbackStatusSchema", () => {
  assert.deepEqual(feedbackStatusSchema.parse({ id: "f1", status: "FIXED", note: "  " }), { id: "f1", status: "FIXED", note: undefined });
  assert.equal(feedbackStatusSchema.parse({ id: "f1", status: "WONT_FIX", note: " dup " }).note, "dup");
  assert.equal(feedbackStatusSchema.safeParse({ id: "f1", status: "DONE" }).success, false);
  assert.equal(feedbackStatusSchema.safeParse({ id: "f1", status: "NEW", note: "x".repeat(501) }).success, false);
});

test("viewportLabel and clip", () => {
  assert.equal(viewportLabel(390, 844, 3), "390x844 @3x");
  assert.equal(viewportLabel(1400.4, 900, 1), "1400x900");
  assert.equal(viewportLabel(412, 915, 2.625), "412x915 @2.63x");
  assert.ok(feedbackSchema.parse({ trying: "abc", happened: "def", viewport: viewportLabel(412, 915, 2.625) }).viewport);
  assert.equal(clip("short", 10), "short");
  assert.equal(clip("one two three four five six", 15), "one two three…");
  assert.ok(clip("x".repeat(50), 10).length <= 10);
  assert.equal(clip("a  b\n c", 10), "a b c");
});

test("inbox filters and counts", () => {
  assert.equal(parseFeedbackFilter(undefined), "open");
  assert.equal(parseFeedbackFilter("FIXED"), "fixed");
  assert.equal(parseFeedbackFilter(["wont_fix"]), "wont_fix");
  assert.equal(parseFeedbackFilter("bogus"), "open");
  assert.deepEqual(filterStatuses("open"), ["NEW", "PLANNED"]);
  assert.deepEqual(filterStatuses("wont_fix"), ["WONT_FIX"]);
  assert.equal(filterStatuses("all"), null);
  const c = feedbackCounts([
    { status: "NEW", count: 3 },
    { status: "PLANNED", count: 1 },
    { status: "FIXED", count: 2 },
    { status: "LEGACY", count: 4 },
  ]);
  assert.deepEqual(c, { NEW: 3, PLANNED: 1, FIXED: 2, WONT_FIX: 0, open: 4, total: 10 });
  assert.equal(feedbackHref("abc"), "/commissioner/feedback?status=all&item=abc#fb-abc");
});

test("notification wording", () => {
  assert.deepEqual(newFeedbackNotice("Pat Example", "Trade a pick"), { title: "Feedback from Pat Example", body: "Trade a pick" });
  assert.deepEqual(fixedNotice("Trade a pick"), { title: "Your feedback was fixed", body: "“Trade a pick”" });
  assert.equal(fixedNotice("Trade a pick", "Works now").body, "“Trade a pick” · Works now");
});

// ───────── /preview ─────────
test("isPreviewDataFile allows plain .json names only", () => {
  for (const ok of ["data.json", "player-detail.json", "player-headshots.json", "playoffs.json", "research.json"]) assert.equal(isPreviewDataFile(ok), true, ok);
  for (const bad of ["index.html", "README.md", ".env.json", "../data.json", "a/b.json", "DATA.JSON", "data.json.bak", ""]) assert.equal(isPreviewDataFile(bad), false, bad);
});

test("wrapPreviewHtml wraps an artifact fragment in a document with a <base>", () => {
  const fragment = [
    "<title>Sample Prototype</title>",
    '<meta name="example:fit" content="cover">',
    '<link rel="stylesheet" href="https://fonts.example.test/css">',
    "<style>body{margin:0}</style>",
    '<div id="app"></div>',
    "<script>fetch('data.json')</script>",
  ].join("\n");
  const html = wrapPreviewHtml(fragment);
  assert.match(html, /^<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<base href="\/preview\/">/);
  const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
  const body = html.slice(html.indexOf("<body>"), html.indexOf("</body>"));
  assert.ok(head.includes("<title>Sample Prototype</title>") && head.includes('content="cover"') && head.includes("fonts.example.test"), "leading head tags move into <head>");
  assert.ok(body.includes("<style>body{margin:0}</style>") && body.includes('<div id="app"></div>') && body.includes("fetch('data.json')"), "the rest is the body");
  assert.ok(html.indexOf("<base") < html.indexOf("<link"), "<base> comes before any relative URL");
  // a fragment with its own viewport keeps it (no duplicate)
  const own = wrapPreviewHtml('<title>T</title>\n<meta name="viewport" content="width=device-width">\n<p>x</p>');
  assert.equal(own.match(/name="viewport"/g)?.length, 1);
  // a full document only gets the <base>
  const full = wrapPreviewHtml('<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>T</title></head><body>x</body></html>');
  assert.ok(full.startsWith('<!doctype html><html><head><base href="/preview/">'));
  assert.equal(full.match(/name="viewport"/g)?.length, 1);
});

test("preview ETags", () => {
  const e = previewEtag(1234, 1700000000123.7);
  assert.match(e, /^W\/"[a-z0-9]+-[a-z0-9]+"$/);
  assert.equal(etagMatches(e, e), true);
  assert.equal(etagMatches(`"x", ${e}`, e), true);
  assert.equal(etagMatches(e.replace(/^W\//, ""), e), true);
  assert.equal(etagMatches(null, e), false);
  assert.equal(etagMatches(previewEtag(1235, 1700000000123), e), false);
});

test("isDemoEmail: the seeded demo accounts (public password) and nothing else", () => {
  assert.equal(isDemoEmail("commish@ctedynasty.local"), true);
  assert.equal(isDemoEmail("  Marcus@cteDYNASTY.LOCAL "), true);
  assert.equal(isDemoEmail("owner@example.com"), false);
  assert.equal(isDemoEmail("ctedynasty.local@example.com"), false);
  assert.equal(isDemoEmail(null), false);
  assert.equal(isDemoEmail(""), false);
});

test("sign-in redirect: safeAppPath keeps pages on this site and drops backslash / encoded host tricks", () => {
  assert.equal(safeAppPath("/join?code=CTE-1234"), "/join?code=CTE-1234");
  assert.equal(safeAppPath("/preview"), "/preview");
  for (const bad of ["/\\evil.example", "/%5Cevil.example", "//evil.example", "/%2F/evil.example", "https://evil.example", "/\t/evil.example", "/.//evil.example"]) assert.equal(safeAppPath(bad), null, bad);
});

test("sign-in guard: a demo account with the public default password is refused on a hosted site only", () => {
  const host = { RAILWAY_PROJECT_ID: "p1" };
  // the hole: SEED_PASSWORD never set on the live site, so the published password still works
  assert.equal(demoSignInRefused("commish@ctedynasty.local", DEMO_DEFAULT_PASSWORD, host), true);
  assert.equal(demoSignInRefused(" Commish@cteDYNASTY.local ", DEMO_DEFAULT_PASSWORD, { RENDER: "true" }), true);
  // once SEED_PASSWORD replaced it, signing in with it works
  assert.equal(demoSignInRefused("commish@ctedynasty.local", "a-long-random-seed-password", host), false);
  // real accounts are never affected, whatever their password
  assert.equal(demoSignInRefused("owner@example.test", DEMO_DEFAULT_PASSWORD, host), false);
  // local development and tests keep the default demo sign-in
  assert.equal(demoSignInRefused("commish@ctedynasty.local", DEMO_DEFAULT_PASSWORD, {}), false);
  assert.equal(demoSignInRefused("commish@ctedynasty.local", DEMO_DEFAULT_PASSWORD, { RAILWAY_ENVIRONMENT: "  " }), false);
  assert.equal(demoSignInRefused(null, DEMO_DEFAULT_PASSWORD, host), false);
});

test("joinTeamPlan: a co-commissioner invite without a team joins without one", () => {
  assert.deepEqual(joinTeamPlan({ teamId: null, role: "CO_COMMISSIONER" }), { kind: "no-team" });
  // a manager invite without a team and the league-wide code keep taking the first open team
  assert.deepEqual(joinTeamPlan({ teamId: null, role: "MANAGER" }), { kind: "open-team" });
  assert.deepEqual(joinTeamPlan(null), { kind: "open-team" });
  assert.deepEqual(joinTeamPlan(undefined), { kind: "open-team" });
  // an invite for a team takes that team, whatever the role
  assert.deepEqual(joinTeamPlan({ teamId: "t1", role: "MANAGER" }), { kind: "invite-team", teamId: "t1" });
  assert.deepEqual(joinTeamPlan({ teamId: "t2", role: "CO_COMMISSIONER" }), { kind: "invite-team", teamId: "t2" });
});

test("clientIpFrom: the proxy-appended (right-most public) X-Forwarded-For entry, not the client's claim", () => {
  // a client can put anything at the front; the edge appends the address it saw
  assert.equal(clientIpFrom("1.1.1.1, 203.0.113.7", null), "203.0.113.7");
  assert.equal(clientIpFrom("9.9.9.9", null), "9.9.9.9");
  // internal hops after the edge are skipped
  assert.equal(clientIpFrom("6.6.6.6, 203.0.113.7, 10.0.0.3, 100.64.1.2", null), "203.0.113.7");
  // rotating the spoofed front entry doesn't change the key
  assert.equal(clientIpFrom("1.2.3.4, 198.51.100.9", null), clientIpFrom("5.6.7.8, 198.51.100.9", null));
  // ports, brackets, IPv4-mapped IPv6
  assert.equal(clientIpFrom("198.51.100.9:5555", null), "198.51.100.9");
  assert.equal(clientIpFrom("::ffff:198.51.100.9", null), "198.51.100.9");
  assert.equal(clientIpFrom("[2001:db8::1]:443", null), "2001:db8::1");
  // only private addresses (local network): the last one
  assert.equal(clientIpFrom("192.168.1.5, 127.0.0.1", null), "127.0.0.1");
  // no header: X-Real-IP, else unknown
  assert.equal(clientIpFrom(null, " 203.0.113.8 "), "203.0.113.8");
  assert.equal(clientIpFrom("", null), "unknown");
  // a padded header stays cheap
  assert.equal(clientIpFrom("1.1.1.1,".repeat(100_000) + "203.0.113.7", null), "203.0.113.7");
  assert.equal(isPrivateIp("172.20.0.1"), true);
  assert.equal(isPrivateIp("172.32.0.1"), false);
});
