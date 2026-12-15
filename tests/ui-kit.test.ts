// UI kit logic: the theme preference (ThemeToggle + the inline theme script) and the sheet history contract
// (src/components/ui/sheet-history.ts: browser Back closes the top sheet and passes over closed sheets' entries).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { parseThemePref, resolveTheme, THEME_COLOR, THEME_OPTIONS, THEME_STORAGE_KEY } from "@/lib/ui/theme";
import { carryHistoryKeys, historyIdx, historySheetId, sheetHistoryStep, sheetMarkerState } from "@/components/ui/sheet-history";
import { labelText, segmentedBudget, segmentedFits } from "@/lib/ui/segmented";

// ───────── Theme ─────────

test("parseThemePref: dark and system kept, anything else is light", () => {
  assert.equal(parseThemePref("dark"), "dark");
  assert.equal(parseThemePref("system"), "system");
  assert.equal(parseThemePref("light"), "light");
  assert.equal(parseThemePref(null), "light");
  assert.equal(parseThemePref(undefined), "light");
  assert.equal(parseThemePref("Dark"), "light");
  assert.equal(parseThemePref(""), "light");
});

test("resolveTheme: light, dark and match phone", () => {
  for (const os of [false, true]) {
    assert.equal(resolveTheme("light", os), "light");
    assert.equal(resolveTheme("dark", os), "dark");
    assert.equal(resolveTheme(null, os), "light");
    assert.equal(resolveTheme("bogus", os), "light");
  }
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
});

test("theme options: three choices in order, Title Case labels, page colours", () => {
  assert.deepEqual(
    THEME_OPTIONS.map((o) => o.value),
    ["light", "dark", "system"],
  );
  assert.deepEqual(
    THEME_OPTIONS.map((o) => o.label),
    ["Light", "Dark", "Match Phone"],
  );
  assert.equal(THEME_STORAGE_KEY, "cte-theme");
  assert.deepEqual(THEME_COLOR, { light: "#ffffff", dark: "#0b0b0c" });
});

test("the inline theme script in the root layout gives the same answer as resolveTheme", () => {
  const src = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
  const m = /const themeScript = `([^`]*)`/.exec(src);
  assert.ok(m, "themeScript not found in src/app/layout.tsx");
  const script = m[1];
  for (const stored of [null, "light", "dark", "system", "junk"]) {
    for (const os of [false, true]) {
      const classes = new Set<string>();
      let meta: { id: string; name: string; content: string } | null = null;
      const document = {
        documentElement: { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) } },
        getElementById: (id: string) => (meta && meta.id === id ? meta : null),
        createElement: () => ({ id: "", name: "", content: "" }),
        head: { firstChild: null, insertBefore: (el: { id: string; name: string; content: string }) => (meta = el) },
      };
      const mq = { matches: os, addEventListener: () => undefined };
      const ctx = vm.createContext({
        document,
        localStorage: { getItem: (k: string) => (k === THEME_STORAGE_KEY ? stored : null) },
        matchMedia: () => mq,
        window: { matchMedia: () => mq },
      });
      vm.runInContext(script, ctx);
      const want = resolveTheme(stored, os);
      assert.equal(classes.has("dark"), want === "dark", `stored=${stored} os=${os}`);
      assert.equal((meta as { content: string } | null)?.content, THEME_COLOR[want], `meta colour stored=${stored} os=${os}`);
    }
  }
});

// ───────── Sheet history ─────────
// Invented entries: page P (idx 0) with sheet markers above it, and another page Q pushed after.
const nx = (extra: Record<string, unknown> = {}) => ({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["tree"], ...extra });
const P = nx({ cteIdx: 0 });
const marker = (id: string, idx: number, base = 0) => nx({ cteIdx: idx, cteSheet: { id, idx }, cteDead: false, cteBase: base });
const dead = (idx: number, base = 0) => nx({ cteIdx: idx, cteSheet: null, cteDead: true, cteBase: base });
const Q = (idx: number) => nx({ cteIdx: idx });

test("history helpers read the position and the sheet id", () => {
  assert.equal(historyIdx(marker("a", 1)), 1);
  assert.equal(historySheetId(marker("a", 1)), "a");
  assert.equal(historyIdx(null), undefined);
  assert.equal(historyIdx({ cteIdx: "1" }), undefined);
  assert.equal(historySheetId(dead(1)), undefined);
  assert.equal(historySheetId("text"), undefined);
});

test("sheetHistoryStep: Back with a sheet open closes it", () => {
  assert.equal(sheetHistoryStep(marker("a", 1), P, ["a"]), "close-top");
  // no position on either side (an entry this tab never stamped) is read as Back
  assert.equal(sheetHistoryStep(nx({ cteSheet: { id: "a", idx: 1 } }), nx(), ["a"]), "close-top");
});

test("sheetHistoryStep: Back from a dead entry onto its page keeps going (no dead press)", () => {
  assert.equal(sheetHistoryStep(dead(1), P, []), "skip-back");
  // a stale marker (its sheet closed without a history write) behaves the same
  assert.equal(sheetHistoryStep(marker("a", 1), P, []), "skip-back");
  // but not when the entry below is another page (it is not where the sheet sat)
  assert.equal(sheetHistoryStep(dead(3, 2), Q(1), []), "none");
});

test("sheetHistoryStep: Back from a new page onto a stale marker passes over it to the previous page", () => {
  // a confirm sheet on P navigated to Q: the marker under Q is stale
  const Qn = Q(2);
  assert.equal(sheetHistoryStep(Qn, marker("a", 1), []), "skip-back");
  // the chain keeps the origin (Q): landing on P is a normal stop
  assert.equal(sheetHistoryStep(Qn, P, []), "none");
  // the same over a dead entry (the sheet was closed from the UI before navigating)
  assert.equal(sheetHistoryStep(Qn, dead(1), []), "skip-back");
  assert.equal(sheetHistoryStep(Qn, P, []), "none");
});

test("sheetHistoryStep: Forward onto a stale marker or dead entry keeps going forward", () => {
  assert.equal(sheetHistoryStep(P, marker("a", 1), []), "skip-forward");
  assert.equal(sheetHistoryStep(P, dead(1), []), "skip-forward");
  // the chain from P lands on Q: a normal stop
  assert.equal(sheetHistoryStep(P, Q(2), []), "none");
  // Forward onto the marker of a sheet that is open (cannot normally happen) is not a close
  assert.equal(sheetHistoryStep(P, marker("a", 1), ["a"]), "none");
});

test("sheetHistoryStep: stacked sheets close one per Back", () => {
  const m1 = marker("a", 1);
  const m2 = marker("b", 2);
  assert.equal(sheetHistoryStep(m2, m1, ["a", "b"]), "close-top");
  assert.equal(sheetHistoryStep(m1, P, ["a"]), "close-top");
  // the top sheet was closed with × (its entry is dead): Back closes the sheet under it
  assert.equal(sheetHistoryStep(dead(2), m1, ["a"]), "close-top");
  // then Back from that (now stale) marker onto the page keeps going
  assert.equal(sheetHistoryStep(m1, P, []), "skip-back");
  // both closed from the UI: Back passes the stale marker, then the page it sat on
  assert.equal(sheetHistoryStep(dead(2), m1, []), "skip-back");
  assert.equal(sheetHistoryStep(dead(2), P, []), "skip-back");
});

test("sheetHistoryStep: ordinary entries are left alone", () => {
  assert.equal(sheetHistoryStep(Q(3), Q(2), []), "none");
  assert.equal(sheetHistoryStep(Q(2), Q(3), []), "none");
  assert.equal(sheetHistoryStep(nx(), nx(), []), "none");
  assert.equal(sheetHistoryStep(null, null, []), "none");
  // a sheet that registered without history (no marker) is not closed by an unrelated Back
  assert.equal(sheetHistoryStep(Q(3), Q(2), ["x"]), "none");
});

test("sheetMarkerState: a Back the owner refused puts the marker back, and the next Back is the sheet's again", () => {
  // sheet "a" open on P; Back landed on P but the owner kept the sheet open (a save in flight)
  const again = sheetMarkerState(P, "a");
  assert.deepEqual(again, marker("a", 1));
  assert.equal(sheetHistoryStep(again, P, ["a"]), "close-top");
  // Next's private keys ride along (pushState with them and no URL never navigates)
  assert.equal((again as Record<string, unknown>).__NA, true);
  // a stacked sheet "b" over "a": the chain keeps P as its base
  const over = sheetMarkerState(marker("a", 1), "b");
  assert.deepEqual(over, marker("b", 2, 0));
  assert.equal(sheetHistoryStep(over, marker("a", 1), ["a", "b"]), "close-top");
  // an entry this tab never stamped starts at 0
  assert.equal(historyIdx(sheetMarkerState(nx(), "c")), 1);
});

test("carryHistoryKeys: Next's replaceState keeps the sheet keys on the same URL, only the position on a new one", () => {
  const current = marker("a", 1);
  const fromNext = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["tree-2"] };
  const same = carryHistoryKeys(fromNext, current, true) as Record<string, unknown>;
  assert.deepEqual(same, { ...fromNext, cteIdx: 1, cteSheet: { id: "a", idx: 1 }, cteDead: false, cteBase: 0 });
  assert.deepEqual(same.__PRIVATE_NEXTJS_INTERNALS_TREE, ["tree-2"]);
  const moved = carryHistoryKeys(fromNext, current, false) as Record<string, unknown>;
  assert.deepEqual(moved, { ...fromNext, cteIdx: 1 });
  // keys the new data sets win
  assert.deepEqual(carryHistoryKeys({ ...fromNext, cteDead: true, cteSheet: null }, current, true), {
    ...fromNext,
    cteDead: true,
    cteSheet: null,
    cteIdx: 1,
    cteBase: 0,
  });
  // nothing to carry: the same object back
  assert.equal(carryHistoryKeys(fromNext, nx(), true), fromNext);
  // not a plain object: untouched
  assert.equal(carryHistoryKeys(null, current, true), null);
  assert.equal(carryHistoryKeys("x", current, true), "x");
  const arr: unknown[] = [];
  assert.equal(carryHistoryKeys(arr, current, true), arr);
});

// ───────── Class merging (src/lib/ui/tw-merge.ts, behind the app-wide cn) ─────────

test("cn keeps v4 type roles next to colours and merges them as font sizes", async () => {
  const { cn } = await import("@/lib/utils");
  const { TYPE_ROLES } = await import("@/lib/ui/tw-merge");
  for (const role of TYPE_ROLES) {
    assert.equal(cn(`text-${role} text-muted`), `text-${role} text-muted`, role);
    assert.equal(cn(`text-muted text-${role}`), `text-muted text-${role}`, role);
  }
  // a later role or hand-typed size wins over an earlier one; weights and colours are their own groups
  assert.equal(cn("text-footnote text-callout"), "text-callout");
  assert.equal(cn("text-[13px] text-footnote"), "text-footnote");
  assert.equal(cn("text-headline font-bold text-ink", "text-loss"), "text-headline font-bold text-loss");
});

test("cn knows the v4 radii, shadows and layers", async () => {
  const { cn } = await import("@/lib/utils");
  assert.equal(cn("rounded-xl rounded-card"), "rounded-card");
  assert.equal(cn("rounded-card", "rounded-full"), "rounded-full");
  assert.equal(cn("shadow-card ring-1"), "shadow-card ring-1");
  assert.equal(cn("shadow-raised shadow-card"), "shadow-card");
  assert.equal(cn("z-40 z-sheet"), "z-sheet");
  assert.equal(cn("opacity-50 opacity-dim"), "opacity-dim");
});

// ───────── Score tile state line (src/components/league/score-strip.tsx) ─────────

test("score tile: live, final, tie and upcoming state lines", async () => {
  const { scoreTileState, favouritePct } = await import("@/components/league/score-strip");
  const side = (name: string, abbrev: string, score?: number) => ({ team: { name, abbrev }, score });
  const game = (p: { status: string; homeWinProb?: number; label?: string | null; hs?: number; as?: number }) => ({
    status: p.status,
    homeWinProb: p.homeWinProb,
    label: p.label ?? null,
    home: side("Team A", "TMA", p.hs),
    away: side("Team B", "TMB", p.as),
  });

  // before and during the game: the favourite's chance, never 100% while undecided
  assert.deepEqual(scoreTileState(game({ status: "UPCOMING", homeWinProb: 0.62 })), {
    kind: "upcoming",
    leg: null,
    odds: { pct: "62%", abbrev: "TMA", name: "Team A" },
    result: null,
    tie: false,
  });
  assert.deepEqual(scoreTileState(game({ status: "LIVE", homeWinProb: 0.2 })).odds, { pct: "80%", abbrev: "TMB", name: "Team B" });
  assert.equal(scoreTileState(game({ status: "LIVE", homeWinProb: 0.2 })).kind, "live");
  assert.equal(favouritePct(0.999), ">99%");
  assert.equal(favouritePct(1), "100%");
  // no odds stored yet: no favourite line
  assert.equal(scoreTileState(game({ status: "UPCOMING" })).odds, null);

  // a final single-week game: the winner and margin, no odds
  const fin = scoreTileState(game({ status: "FINAL", homeWinProb: 1, hs: 101.5, as: 110.25 }));
  assert.equal(fin.kind, "final");
  assert.equal(fin.odds, null);
  assert.deepEqual(fin.result, { abbrev: "TMB", name: "Team B", margin: 8.75 });
  // a tie
  const tie = scoreTileState(game({ status: "FINAL", hs: 99.1, as: 99.1 }));
  assert.equal(tie.tie, true);
  assert.equal(tie.result, null);

  // one week of an undecided multi-week game keeps the whole game's odds after that week is final
  const leg = scoreTileState(game({ status: "FINAL", homeWinProb: 0.7, label: "Final Round (Wk 1 of 2)", hs: 120, as: 100 }));
  assert.equal(leg.leg, "Wk 1/2");
  assert.deepEqual(leg.odds, { pct: "70%", abbrev: "TMA", name: "Team A" });
  assert.equal(leg.result, null);
  // a bye: no odds
  assert.equal(scoreTileState({ ...game({ status: "UPCOMING", homeWinProb: 0.5 }), away: null }).odds, null);
});

// ───────── Segmented control or chips (src/lib/ui/segmented.ts) ─────────

test("segmentedFits: short labels make a segmented control, long ones a chip row", () => {
  // the 360px budget shrinks as segments are added (each pads 24px)
  assert.ok(segmentedBudget(2) > segmentedBudget(3) && segmentedBudget(3) > segmentedBudget(4));
  assert.equal(segmentedFits(["Lineup", "Insights", "Contracts", "Picks"]), true);
  assert.equal(segmentedFits(["All", "Unread"]), true);
  // four long labels overflow a 328px track: chips instead
  assert.equal(segmentedFits(["Inbox", "Alert Settings", "Profile & Team", "Public Profile"]), false);
  // five or more are always chips, none is nothing
  assert.equal(segmentedFits(["A", "B", "C", "D", "E"]), false);
  assert.equal(segmentedFits([]), false);
  // rich labels count their text only
  assert.equal(labelText(["Review ", 2]), "Review 2");
  assert.equal(segmentedFits([{ type: "span", props: { children: "Team A" }, key: null } as never, "Matchup", "Team B"]), true);
});

// ───────── Section anchors after an in-app push (src/components/layout/scroll-title.tsx) ─────────

test("hashTargetId: the element id a link's #hash names", async () => {
  const { hashTargetId } = await import("@/components/layout/scroll-title");
  assert.equal(hashTargetId("#results"), "results");
  assert.equal(hashTargetId("league"), "league");
  assert.equal(hashTargetId("#a%20b"), "a b");
  assert.equal(hashTargetId("#%E0%A4%A"), "%E0%A4%A"); // malformed escape: used as written
  assert.equal(hashTargetId("#"), "");
  assert.equal(hashTargetId(""), "");
});

test("fitTitle: centred only within twice the smaller half-room, else slid inside the room, else over", async () => {
  const { fitTitle } = await import("@/components/layout/scroll-title");
  // a 360px phone bar: chrome edges ± 8 → room 69 … 237, centre 180, smaller half-room 57 (the centred slot: 114)
  const [L, R, c] = [69, 237, 180];
  assert.deepEqual(fitTitle(100, L, R, c), { mode: "centre" });
  assert.deepEqual(fitTitle(114, L, R, c), { mode: "centre" });
  // a sub-pixel overflow of the centred slot is slid (and shown whole), never left to clip inside the slot
  assert.deepEqual(fitTitle(114.4, L, R, c), { mode: "shift", left: 122 });
  // a wider title (a manager's first name + team name, 148px) slides away from the pill group, inside the room
  assert.deepEqual(fitTitle(148, L, R, c), { mode: "shift", left: 89 });
  // the whole room, and no more
  assert.deepEqual(fitTitle(168, L, R, c), { mode: "shift", left: 69 });
  assert.deepEqual(fitTitle(169, L, R, c), { mode: "over" });
});

// ───────── Press Box roles and bundles (tailwind.config.ts, src/lib/ui/tw-merge.ts, src/app/globals.css) ─────────

test("cn keeps the Press Box roles, voice faces, demi weight and tracking keys apart", async () => {
  const { cn } = await import("@/lib/utils");
  // the phone tab bar role and the tab strip role are two sizes of one group: the later one wins
  assert.equal(cn("text-tab", "text-tabbar"), "text-tabbar");
  assert.equal(cn("text-tabbar text-tab"), "text-tab");
  // roles stay next to colours; bundles (t-*) are not tailwind classes and are always kept
  assert.equal(cn("t-head", "text-ink"), "t-head text-ink");
  assert.equal(cn("text-figure", "text-loss"), "text-figure text-loss");
  assert.equal(cn("t-figure text-figure-lg text-ink", "text-win"), "t-figure text-figure-lg text-win");
  // the voice family and the 600 weight are different groups (font-demi is not a family)
  assert.equal(cn("font-voice", "font-demi"), "font-voice font-demi");
  assert.equal(cn("font-voice font-bold", "font-demi"), "font-voice font-demi");
  assert.equal(cn("font-sans", "font-voice"), "font-voice");
  assert.equal(cn("font-voice", "font-score"), "font-score");
  // tracking keys: the last one wins
  assert.equal(cn("tracking-label", "tracking-normal"), "tracking-normal");
  assert.equal(cn("tracking-normal tracking-head"), "tracking-head");
  // figure-md is the one 16/20 figure (figure-proj merged into it): a later figure size replaces it
  assert.equal(cn("text-figure-md", "text-figure"), "text-figure");
  assert.equal(cn("text-figure-lg sm:text-figure", "sm:text-figure-lg"), "text-figure-lg sm:text-figure-lg");
});

test("type roles: the Press Box sizes match the token table", async () => {
  const { TYPE_ROLES } = await import("@/lib/ui/tw-merge");
  const mod = await import("../tailwind.config");
  const config = (mod as { default: { theme: { extend: Record<string, Record<string, unknown>> } } }).default;
  const fs = config.theme.extend.fontSize as Record<string, [string, { lineHeight: string; fontWeight?: string; letterSpacing?: string }]>;
  const px = (rem: string) => Math.round(parseFloat(rem) * 16 * 100) / 100;
  const role = (k: string) => {
    const [size, o] = fs[k]!;
    return [px(size), px(o.lineHeight), o.fontWeight, o.letterSpacing ?? "0"];
  };
  assert.deepEqual(role("display"), [38, 40, "700", "0"]);
  assert.deepEqual(role("display-lg"), [48, 50, "700", "0"]);
  assert.deepEqual(role("kicker"), [13, 16, "600", "0.07em"]);
  assert.deepEqual(role("head"), [20, 24, "700", "0.03em"]);
  assert.deepEqual(role("sbar"), [15, 18, "700", "0.07em"]);
  assert.deepEqual(role("chip"), [15, 20, "600", "0.04em"]);
  assert.deepEqual(role("tab"), [14, 16, "600", "0.02em"]);
  assert.deepEqual(role("tabbar"), [12, 14, "600", "0.04em"]);
  assert.deepEqual(role("switch"), [13, 16, "600", "0.02em"]);
  assert.deepEqual(role("figure-lg"), [28, 30, "600", "0"]);
  assert.deepEqual(role("figure"), [17, 20, "600", "0"]);
  assert.deepEqual(role("figure-md"), [16, 20, "600", "0"]);
  assert.deepEqual(role("score-lg"), [40, 42, "800", "0"]);
  assert.deepEqual(role("score-xl"), [48, 50, "800", "0"]);
  // every role is known to cn(); there is no figure-proj and no display font family
  for (const k of Object.keys(fs)) assert.ok((TYPE_ROLES as readonly string[]).includes(k), `${k} is in TYPE_ROLES`);
  assert.ok(!(TYPE_ROLES as readonly string[]).includes("figure-proj"));
  const families = config.theme.extend.fontFamily as Record<string, unknown>;
  assert.ok(families.voice && families.score && !families.display);
  assert.equal((config.theme.extend.fontWeight as Record<string, string>).demi, "600");
  assert.equal((config.theme.extend.colors as Record<string, string>).accent, "rgb(var(--c-accent) / <alpha-value>)");
});

test("globals.css: the lean dial, the accent blue in both themes and the bundles the kit uses", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  assert.match(css, /--lean:\s*-18deg/);
  assert.match(css, /--c-accent:\s*8 102 214/, "#0866D6 light");
  assert.match(css, /--c-accent:\s*91 155 247/, "#5B9BF7 dark");
  for (const cls of [".t-display", ".t-display-sm", ".t-display-xs", ".t-kicker", ".t-head", ".t-sbar", ".t-sbar-sm", ".t-label", ".t-tab", ".t-tile", ".t-status", ".t-figure", ".slash", ".ruled", ".segmented-switch", ".input-sm", ".kbd"])
    assert.ok(css.includes(cls), cls);
  // the page names lean with the dial; the slash and the heads survive forced colours and print
  assert.match(css, /skewX\(var\(--lean\)\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /@media print/);
  // the 16px field floor covers touch tablets too
  assert.match(css, /@media \(max-width: 767px\), \(pointer: coarse\)/);
});

// ───────── Tabs and switches (src/lib/ui/segmented.ts) ─────────

test("segmentedFits: tabs and switches have their own budgets; long team-name tabs scroll", () => {
  // the tab strip keeps the pins above (four tabs: 29 characters)
  assert.equal(segmentedBudget(4), 29);
  assert.equal(segmentedBudget(4, "tabs"), 29);
  // the switch's 13px caps are narrower: more characters fit
  assert.ok(segmentedBudget(2, "switch") > segmentedBudget(2, "tabs"));
  assert.equal(segmentedFits(["My Games", "All Games"], "switch"), true);
  assert.equal(segmentedFits(["Week", "Season", "Career"], "switch"), true);
  // the matchup's team-name tabs do not share a 360px row: the strip scrolls (tabs) instead
  assert.equal(segmentedFits(["Marcus - Helmet to Helmet", "Matchup", "Ryan - Sideline Tent"]), false);
  assert.equal(segmentedFits(["Marcus", "Matchup", "Ryan"]), true);
  // five or more never share the width, as tabs or as a switch
  assert.equal(segmentedFits(["A", "B", "C", "D", "E"], "switch"), false);
});

// ───────── Crests and initials (src/components/ui/core.tsx) ─────────

test("monogramFont: the Saira ladder, never under 12px, letterless under 24px", async () => {
  const { monogramFont, crestStep, CREST_MIN_FONT } = await import("@/components/ui/core");
  // the step table (0.4 × the disc), interpolated between steps, × 0.39 above 64
  assert.deepEqual(monogramFont(24, "ABC"), { letters: "ABC", fontSize: 12, tracking: 0 });
  assert.deepEqual(monogramFont(40, "ABC"), { letters: "ABC", fontSize: 16, tracking: 0.02 });
  assert.deepEqual(monogramFont(64, "ABC"), { letters: "ABC", fontSize: 25, tracking: 0.02 });
  assert.equal(crestStep(26), 12);
  assert.equal(crestStep(30), 12);
  assert.equal(crestStep(32), 13);
  assert.equal(crestStep(34), 13.5);
  assert.equal(crestStep(48), 19);
  assert.equal(crestStep(52), 20.5);
  assert.equal(crestStep(96), 37);
  // four letters keep their size (no shrink for four letters): a 4-letter code fits a 24px disc at 12px
  assert.deepEqual(monogramFont(24, "STNG"), { letters: "STNG", fontSize: 12, tracking: 0 });
  // wide glyphs: shrink to fit while 12px or more, else drop letters from the end
  const wide24 = monogramFont(24, "MMWW");
  assert.equal(wide24.fontSize, 12);
  assert.equal(wide24.letters, "MM");
  assert.equal(monogramFont(24, "WWW").letters, "WW");
  const wide64 = monogramFont(64, "MMWW");
  assert.equal(wide64.letters, "MMWW");
  assert.ok(wide64.fontSize < 25 && wide64.fontSize >= CREST_MIN_FONT, String(wide64.fontSize));
  assert.equal(monogramFont(40, "MMWW").letters, "MMWW");
  // under 24px: no letters (the code or the name sits beside the disc)
  assert.deepEqual(monogramFont(22, "HTH"), { letters: "", fontSize: 0, tracking: 0 });
  assert.deepEqual(monogramFont(14, "GG"), { letters: "", fontSize: 0, tracking: 0 });
  // never under 12px, whatever the code
  for (const size of [24, 26, 28, 30, 32, 34, 36, 40, 44, 48, 52, 56, 64, 80, 92])
    for (const code of ["HTH", "MW", "MMWW", "WWW", "MMW", "STNG", "BLTZ", "GG", "I", "IIII", "1999"]) {
      const c = monogramFont(size, code);
      assert.ok(c.letters.length > 0 && c.fontSize >= CREST_MIN_FONT, `${code} @ ${size}: ${JSON.stringify(c)}`);
    }
});

test("avatarFont: initials on the same ladder, one initial when two do not fit at 12px", async () => {
  const { avatarFont } = await import("@/components/ui/core");
  assert.deepEqual(avatarFont(24, "AB"), { letters: "AB", fontSize: 12 });
  assert.deepEqual(avatarFont(40, "AB"), { letters: "AB", fontSize: 16 });
  assert.deepEqual(avatarFont(24, "MW"), { letters: "M", fontSize: 12 });
  assert.deepEqual(avatarFont(18, "AB"), { letters: "A", fontSize: 12 });
  assert.deepEqual(avatarFont(32, ""), { letters: "", fontSize: 0 });
});

// ───────── ⓘ button names (src/components/ui/info-button.tsx) ─────────

test("infoLabel: 'About <title>' as written, never 'About about', 'More info' without words", async () => {
  const { infoLabel } = await import("@/components/ui/info-button");
  assert.equal(infoLabel("NFL Games"), "About NFL Games");
  assert.equal(infoLabel("Marcus - Helmet to Helmet"), "About Marcus - Helmet to Helmet");
  assert.equal(infoLabel("About the draft order"), "About the draft order");
  assert.equal(infoLabel("about Waiver Budget"), "About Waiver Budget");
  assert.equal(infoLabel("About"), "More info");
  assert.equal(infoLabel(""), "More info");
  assert.equal(infoLabel(null), "More info");
});
