// Team monogram fill (src/lib/ui/team-color.ts): white letters on every disc must pass WCAG 4.5:1, whatever colour a
// team picks. Invented colours only (no real team data).
import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, MONOGRAM_FALLBACK, parseHexColor, teamMonogramFill } from "@/lib/ui/team-color";

const WHITE: [number, number, number] = [255, 255, 255];
const whiteOn = (hex: string) => contrastRatio(WHITE, parseHexColor(hex)!);

// ten invented team colours: light, dark, mid and invalid / empty input
const COLOURS: { name: string; input: string | null | undefined }[] = [
  { name: "light: near white", input: "#fafafa" },
  { name: "light: pale yellow", input: "#ffe66d" },
  { name: "light: neon green (short form)", input: "#3f6" },
  { name: "dark: navy", input: "#0b1f4a" },
  { name: "dark: near black", input: "#111111" },
  { name: "mid: brick red", input: "#b8432f" },
  { name: "mid: teal, no hash", input: "2a9d8f" },
  { name: "mid: violet with alpha", input: "#7b5cd6cc" },
  { name: "invalid: a word", input: "blue" },
  { name: "empty", input: "" },
];

for (const c of COLOURS) {
  test(`teamMonogramFill gives white letters ≥ 4.5:1 — ${c.name}`, () => {
    const fill = teamMonogramFill(c.input);
    assert.match(fill, /^#[0-9a-f]{6}$/, "a #rrggbb hex");
    assert.ok(whiteOn(fill) >= 4.5, `${c.input} → ${fill} gives ${whiteOn(fill).toFixed(2)}:1`);
  });
}

test("teamMonogramFill: null, undefined and malformed input fall back to the neutral fill", () => {
  for (const bad of [null, undefined, "", "#12", "#12345", "rgb(1,2,3)", "#gggggg"]) assert.equal(teamMonogramFill(bad), MONOGRAM_FALLBACK);
  assert.ok(whiteOn(MONOGRAM_FALLBACK) >= 4.5);
});

test("teamMonogramFill keeps the team's hue and only darkens as far as it must", () => {
  const dark = "#0b1f4a";
  const fill = parseHexColor(teamMonogramFill(dark))!;
  // a colour that already passes is only lightly touched (the first 18% step of ink, plus the 45% desaturation)
  assert.ok(whiteOn(teamMonogramFill(dark)) < 18, "not crushed to black");
  assert.ok(fill[2] >= fill[0], "a blue stays blue-ish");
  // a pale colour needs much more ink than a mid one
  assert.ok(whiteOn(teamMonogramFill("#ffe66d")) >= 4.5);
  const red = parseHexColor(teamMonogramFill("#b8432f"))!;
  assert.ok(red[0] > red[1] && red[0] > red[2], "a red stays red-ish");
});

test("teamMonogramFill is stable (same input, same output) and case-insensitive", () => {
  assert.equal(teamMonogramFill("#B8432F"), teamMonogramFill("#b8432f"));
  assert.equal(teamMonogramFill("#3f6"), teamMonogramFill("#33ff66"));
});

test("parseHexColor reads 3, 6 and 8 digit hex with or without #", () => {
  assert.deepEqual(parseHexColor("#abc"), [0xaa, 0xbb, 0xcc]);
  assert.deepEqual(parseHexColor("a1b2c3"), [0xa1, 0xb2, 0xc3]);
  assert.deepEqual(parseHexColor("#a1b2c3ff"), [0xa1, 0xb2, 0xc3]);
  assert.equal(parseHexColor("#abcd"), null);
});
