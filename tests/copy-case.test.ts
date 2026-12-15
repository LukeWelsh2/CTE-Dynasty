// Copy case guard (docs/DESIGN.md v5 §4.3 and §0 rule 6; plan issue I-045). Titles, section bars, sheet titles,
// buttons, segments and tabs are Title Case written by hand: the first word and every major word capitalised, short
// articles, conjunctions and prepositions lowercase inside ("Back to Standings", "Week 12 Matchup"). Voice roles may
// set a title in caps with CSS uppercase, but the source text stays Title Case; CSS capitalize is never the fix.
//
// Every .tsx file under src is parsed with the TypeScript compiler and these are checked when they are written in
// place (a string, a template, a ?: / || / ?? of strings, or JSX text; values computed elsewhere are skipped):
//   • title of PageHeader (and shortTitle), SectionBar, Panel, SectionHeader, ListGroup, GreyBox, Modal, EmptyState;
//     the summary of a Collapsible variant="bar"
//   • the text of Button, ButtonLink, SubmitButton (and its pendingText), ActionButton, MoreLink, SeeAll
//   • option / tab labels written inline on SegmentedControl, SegmentedLinks and TabLinks
// ${…} and {…} parts count as a capitalised word. A hit in a file another package owns is that package's follow-up:
// list it in ALLOW (file + the text) so new ones still fail. COPY_CASE_ROOT=/path/to/a/copy (the folder that holds src)
// runs the guard over a copy of the tree without touching the repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

type Hit = { file: string; line: number; where: string; text: string; word: string };
type Allow = { file: string; text: string; why: string };

// ───────── Allowlist (file + the exact text; content, not line numbers) ─────────

const ALLOW: Allow[] = [
  // Draft setup forms (no Press Box package owns this file): follow-up "Create {season} Rookie Draft", "Create Auction".
  { file: "src/components/draft/create-forms.tsx", text: "Create X rookie draft", why: "draft setup button; needs \"Create {season} Rookie Draft\"" },
  { file: "src/components/draft/create-forms.tsx", text: "Create auction", why: "auction setup button; needs \"Create Auction\"" },
];

// ───────── Title Case ─────────

/** Words that stay lowercase inside a title (never as its first word). */
const MINOR = new Set(["a", "an", "the", "and", "but", "or", "nor", "as", "at", "by", "for", "from", "in", "into", "of", "on", "onto", "per", "to", "via", "vs", "vs.", "with"]);

/** The first word that breaks Title Case, or null. `X` stands for a {…} / ${…} part. */
function titleCaseBreak(text: string): string | null {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/^[(["'“‘‹«¿¡#+−–—-]+/, "");
    if (!w || !/^\p{Ll}/u.test(w)) continue;
    const bare = w.replace(/[,.:;!?)\]"'”’…]+$/, "").toLowerCase();
    if (i > 0 && (MINOR.has(bare) || MINOR.has(w.toLowerCase()))) continue;
    return words[i];
  }
  return null;
}

// ───────── Reading text written in place ─────────

/** Possible strings of an expression written in place; null when it is computed elsewhere. */
function variants(e: ts.Expression): string[] | null {
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
  if (ts.isTemplateExpression(e)) return [e.head.text + e.templateSpans.map((s) => "X" + s.literal.text).join("")];
  if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) return variants(e.expression);
  if (ts.isConditionalExpression(e)) return [...(variants(e.whenTrue) ?? ["X"]), ...(variants(e.whenFalse) ?? ["X"])];
  if (ts.isBinaryExpression(e)) {
    const k = e.operatorToken.kind;
    if (k === ts.SyntaxKind.BarBarToken || k === ts.SyntaxKind.QuestionQuestionToken) return [...(variants(e.left) ?? ["X"]), ...(variants(e.right) ?? ["X"])];
    if (k === ts.SyntaxKind.AmpersandAmpersandToken) return variants(e.right);
  }
  if (ts.isJsxElement(e) || ts.isJsxFragment(e)) {
    const extra: string[] = [];
    return [jsxText(e.children, extra), ...extra];
  }
  return null;
}

/** Screen-reader-only text (an icon button's name) is not on screen. */
function srOnly(el: ts.JsxElement): boolean {
  const cls = el.openingElement.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "className");
  return !!cls && /\bsr-only\b/.test(cls.getText());
}

/** The visible text of JSX children ({…} → X); alternatives of a {a ? "…" : "…"} go to `extra`. A plural ending glued
 *  to a word (Year{n === 1 ? "" : "s"}) stays part of that word. */
function jsxText(children: ts.NodeArray<ts.JsxChild>, extra: string[]): string {
  let out = "";
  for (const c of children) {
    if (ts.isJsxText(c)) out += c.text.replace(/\s+/g, " ");
    else if (ts.isJsxExpression(c)) {
      if (!c.expression) continue;
      if (ts.isStringLiteral(c.expression) || ts.isNoSubstitutionTemplateLiteral(c.expression)) out += c.expression.text;
      else {
        const v = variants(c.expression);
        if (v && /\p{L}$/u.test(out) && v.every((s) => /^\p{Ll}{0,3}$/u.test(s))) continue;
        if (v && v.length === 1 && !ts.isJsxElement(c.expression) && !ts.isJsxFragment(c.expression)) out += v[0];
        else {
          if (v) extra.push(...v);
          out += " X ";
        }
      }
    } else if (ts.isJsxElement(c)) out += srOnly(c) ? " " : ` ${jsxText(c.children, extra)} `;
    else if (ts.isJsxFragment(c)) out += ` ${jsxText(c.children, extra)} `;
    else out += " ";
  }
  return out.replace(/\s+/g, " ").trim();
}

function attr(el: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return el.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name);
}

function attrVariants(a: ts.JsxAttribute | undefined): string[] {
  if (!a?.initializer) return [];
  if (ts.isStringLiteral(a.initializer)) return [a.initializer.text];
  if (ts.isJsxExpression(a.initializer) && a.initializer.expression) return variants(a.initializer.expression) ?? [];
  return [];
}

const TITLE_PROPS: Record<string, string[]> = {
  PageHeader: ["title", "shortTitle"],
  SectionBar: ["title"],
  Panel: ["title"],
  SectionHeader: ["title"],
  ListGroup: ["title"],
  GreyBox: ["title"],
  Modal: ["title"],
  EmptyState: ["title"],
};
const BUTTONS = new Set(["Button", "ButtonLink", "SubmitButton", "ActionButton", "MoreLink", "SeeAll"]);
const OPTION_LISTS: Record<string, string> = { SegmentedControl: "options", SegmentedLinks: "options", TabLinks: "tabs" };

/** Every Title Case break in one .tsx source (path relative to the root, forward slashes). */
function scanCopy(file: string, source: string): Hit[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits: Hit[] = [];
  const check = (node: ts.Node, where: string, texts: string[]) => {
    for (const text of texts) {
      const word = titleCaseBreak(text);
      if (word) hits.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, where, text: text.trim(), word });
    }
  };
  const visit = (n: ts.Node): void => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText();
      for (const p of TITLE_PROPS[tag] ?? []) check(n, `${tag} ${p}`, attrVariants(attr(n, p)));
      if (tag === "Collapsible" && attrVariants(attr(n, "variant")).includes("bar")) check(n, "Collapsible summary", attrVariants(attr(n, "summary")));
      if (tag === "SubmitButton") check(n, "SubmitButton pendingText", attrVariants(attr(n, "pendingText")));
      const list = OPTION_LISTS[tag];
      const init = list ? attr(n, list)?.initializer : undefined;
      if (init && ts.isJsxExpression(init) && init.expression && ts.isArrayLiteralExpression(init.expression)) {
        for (const o of init.expression.elements) {
          if (!ts.isObjectLiteralExpression(o)) continue;
          for (const p of o.properties) {
            if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && (p.name.text === "label" || p.name.text === "shortLabel")) check(p, `${tag} ${list} label`, variants(p.initializer) ?? []);
          }
        }
      }
    }
    if (ts.isJsxElement(n) && BUTTONS.has(n.openingElement.tagName.getText())) {
      const extra: string[] = [];
      const main = jsxText(n.children, extra);
      check(n, n.openingElement.tagName.getText(), [main, ...extra].filter((s) => /\p{L}/u.test(s)));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return hits;
}

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full));
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

const ROOT = process.env.COPY_CASE_ROOT || process.cwd();
const rel = (full: string) => relative(ROOT, full).split(sep).join("/");
const allowedBy = (h: Hit) => ALLOW.find((a) => a.file === h.file && a.text === h.text);

test("copy case: titles, section bars, sheet titles, buttons, segments and tabs are Title Case written by hand", (t) => {
  const hits = filesUnder(join(ROOT, "src")).flatMap((f) => scanCopy(rel(f), readFileSync(f, "utf8")));
  const fresh = hits.filter((h) => !allowedBy(h));
  const stale = ALLOW.filter((a) => !hits.some((h) => allowedBy(h) === a));
  if (stale.length) t.diagnostic(`allowlist entries that no longer match anything (delete them):\n${stale.map((a) => `  ${a.file} "${a.text}"`).join("\n")}`);
  assert.equal(
    fresh.length,
    0,
    `Title Case breaks (capitalise every major word; keep ${[...MINOR].join(", ")} lowercase inside):\n` +
      fresh.map((h) => `  ${h.file}:${h.line}  ${h.where}  ${JSON.stringify(h.text)}  ← "${h.word}"`).join("\n"),
  );
});

// ───────── The guard catches what it should (planted copy, in memory) ─────────

const words = (src: string) => scanCopy("x.tsx", src).map((h) => `${h.where}: ${h.word}`);

test("copy case: Title Case rule", () => {
  assert.equal(titleCaseBreak("Back to Standings"), null);
  assert.equal(titleCaseBreak("Week X Matchup"), null);
  assert.equal(titleCaseBreak("Apply 2 Changes"), null);
  assert.equal(titleCaseBreak("Points For & Against"), null);
  assert.equal(titleCaseBreak("Head-to-Head Record"), null);
  assert.equal(titleCaseBreak("Waivers & Budget (Imported)"), null);
  assert.equal(titleCaseBreak("Trade history"), "history");
  assert.equal(titleCaseBreak("the Draft"), "the");
  assert.equal(titleCaseBreak("Save changes…"), "changes…");
});

test("copy case catches a planted sentence-case title, bar, sheet title and button", () => {
  assert.deepEqual(words(`export const A = () => <PageHeader title="Trade history" />;`), ["PageHeader title: history"]);
  assert.deepEqual(words(`export const A = () => <SectionBar title={"Open offers"} value="3" />;`), ["SectionBar title: offers"]);
  assert.deepEqual(words("export const A = ({ w }: { w: number }) => <Modal open title={`Week ${w} recap`} onClose={() => {}} />;"), ["Modal title: recap"]);
  assert.deepEqual(words(`export const A = () => <Button variant="primary">Save changes</Button>;`), ["Button: changes"]);
  assert.deepEqual(words(`export const A = ({ p }: { p: boolean }) => <SubmitButton pendingText="Saving…">{p ? "Send offer" : "Send"}</SubmitButton>;`), ["SubmitButton: offer"]);
  assert.deepEqual(words(`export const A = () => <SegmentedControl value="a" onChange={() => {}} options={[{ value: "a", label: "My team" }]} />;`), ["SegmentedControl options label: team"]);
  // Title Case, computed values and sentences elsewhere pass
  assert.deepEqual(words(`export const A = ({ n }: { n: string }) => <><PageHeader title="Trade History" subtitle="Every deal since 2019" /><Panel title={n} /><Button><Icon name="plus" /> Add to Watch List</Button><span title="Paid in full">x</span></>;`), []);
});
