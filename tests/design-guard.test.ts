// Design guard (docs/DESIGN.md v5 "Press Box", §10 checklist; plan issue I-045). Every .ts / .tsx file under src is
// parsed with the TypeScript compiler and only what a reader can see is checked: JSX text and string literals
// (template literal parts included). Comments, identifiers, regex literals, imports and type positions are skipped,
// and every .css file under src is checked for the same classes in @apply lines.
//
//   fab        "Waiver Budget" on screen, never "FAB" / "FAAB". A bare "FAB" used as a stored value is fine
//              (=== "FAB", type: "FAB", z.enum([...]), an option's value); on screen (JSX text or a JSX attribute,
//              a label / title / … property) it is not.
//   raw-hue    Theme tokens only: no raw Tailwind palette hues (text-red-500, bg-blue-50, border-gray-200 …).
//   gold       gold (text-gold, text-gold-700, bg-gold …) only on trophy glyphs: <Icon name="trophy">, <Trophy>.
//   raw-size   Type roles only: no hand-typed text-[13px] / text-[0.8rem].
//   capitalize Title Case is written by hand: no CSS capitalize.
//   you        A YOU tag (YouTag), never "(you)".
//
// A hit in a file another package owns is that package's follow-up: it goes in ALLOW below with the file, the text it
// matches and why, so it stays visible while any NEW hit fails. DESIGN_GUARD_ROOT=/path/to/a/copy (the folder that
// holds src, CLAUDE.md and docs) runs the guard over a copy of the tree, e.g. to watch it fail on a planted violation
// without touching the repo.
//
// Kit names in the docs: every name CLAUDE.md gives a module ("`@/components/ui/core` (Panel, PageFrame `width`, …)",
// "`cn` (`@/lib/utils`)", "`notify(…)` from `@/lib/notify`") and every backticked name in the first column of a
// DESIGN.md §7 table (the module in that cell's parentheses, else the one in the table's heading) must be a real export
// of that module, so the kit lists cannot drift from the code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import ts from "typescript";

type Rule = "fab" | "raw-hue" | "gold" | "raw-size" | "capitalize" | "you";
type Hit = { rule: Rule; file: string; line: number; text: string };
type Allow = { rule: Rule; file: string; includes: string; why: string };

// ───────── Allowlist (file + the text the hit contains; content, not line numbers, so edits nearby don't break it) ─────────

const ALLOW: Allow[] = [
  // OQ17: the weekly recap email keeps its words ("$12 FAB spent"); emails are outside this design pass.
  { rule: "fab", file: "src/lib/recap/html.ts", includes: "FAB spent", why: "recap email words unchanged (OQ17)" },
  // The CSV export's stored type words (describeTransactionType); screens use txTypeLabel / budgetWords.
  { rule: "fab", file: "src/lib/waivers/tx-logic.ts", includes: "FAB adjustment", why: "CSV-only TYPE_LABELS; screens use txTypeLabel" },
  // Settings editor conditions ("enable this field when type=FAB"): code, never shown.
  { rule: "fab", file: "src/lib/commissioner/settings-meta.ts", includes: "type=FAB", why: "enabledWhen condition, not UI text" },
  // Gold on trophy glyphs that the guard cannot see from the class string's own element:
  { rule: "gold", file: "src/app/(league)/recaps/_components/bits.tsx", includes: "bg-sunken text-gold", why: "AwardIcon TOP_SCORE disc draws the Trophy glyph" },
  { rule: "gold", file: "src/app/(league)/schedule/page.tsx", includes: "text-gold-700 dark:text-gold-400", why: "Disc tone=\"gold\" wraps a <Trophy> (championship rows)" },
];

// ───────── Class and word patterns ─────────

const COLOR_UTILS = "text|bg|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|to|via|divide|outline|decoration|placeholder|caret|accent|shadow";
const HUES = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const SHADE = "(?:50|[1-9]00|950)";
const ALPHA = "(?:\\/(?:\\d{1,3}|\\[[^\\]]+\\]))?";
const RAW_HUE = new RegExp(`^(?:${COLOR_UTILS})-(?:${HUES})-${SHADE}${ALPHA}$`);
const GOLD = new RegExp(`^(?:(?:${COLOR_UTILS})-gold(?:-${SHADE})?${ALPHA}|shadow-glow-gold)$`);
const RAW_SIZE = /^text-\[\d*\.?\d+(?:px|rem)\]$/;
const FAB = /\bFA{1,2}B\b/;
const FAB_TOKEN = /^\s*FA{1,2}B\s*$/;
const YOU = /\(\s*you\s*\)/i;

/** Properties whose string value is put on screen (a bare "FAB" there is UI text, not a stored value). */
const UI_KEYS = new Set([
  "label", "shortLabel", "title", "shortTitle", "subtitle", "kicker", "heading", "header", "caption", "placeholder",
  "description", "sub", "hint", "tooltip", "message", "body", "error", "text", "alt", "ariaLabel", "aria-label",
]);

/** The bare utilities of a class string: variants (hover:, dark:, max-sm:, [&>svg]:) and ! / - prefixes dropped. */
function utilities(text: string): string[] {
  const out: string[] = [];
  for (const tok of text.split(/\s+/)) {
    if (!tok) continue;
    let depth = 0;
    let last = -1;
    for (let i = 0; i < tok.length; i++) {
      const c = tok[i];
      if (c === "[") depth++;
      else if (c === "]") depth--;
      else if (c === ":" && depth === 0) last = i;
    }
    let u = tok.slice(last + 1);
    if (u.startsWith("!")) u = u.slice(1);
    if (u.startsWith("-")) u = u.slice(1);
    if (u.endsWith("!")) u = u.slice(0, -1);
    if (u) out.push(u);
  }
  return out;
}

// ───────── Source walking ─────────

type Piece = { text: string; node: ts.Node; jsx: boolean };

function pieces(sf: ts.SourceFile): Piece[] {
  const out: Piece[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n) || ts.isExternalModuleReference(n)) return;
    if (ts.isJsxText(n)) {
      if (n.text.trim()) out.push({ text: n.text, node: n, jsx: true });
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      out.push({ text: n.text, node: n, jsx: false });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** Climb through ?:, ||, ??, && (its right side), ( ), as and satisfies to where the value lands. */
function landing(n: ts.Node): ts.Node {
  let cur: ts.Node = n;
  for (;;) {
    const p = cur.parent;
    if (!p) return cur;
    const op = ts.isBinaryExpression(p) ? p.operatorToken.kind : null;
    const climbs =
      (ts.isConditionalExpression(p) && p.condition !== cur) ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      (op === ts.SyntaxKind.AmpersandAmpersandToken && (p as ts.BinaryExpression).right === cur) ||
      ts.isParenthesizedExpression(p) ||
      ts.isAsExpression(p) ||
      ts.isSatisfiesExpression(p);
    if (!climbs) return cur;
    cur = p;
  }
}

function propName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return null;
}

/** Is this literal put on screen as it is (JSX text, a JSX attribute or child, a label/title/… property)? */
function onScreen(piece: Piece): boolean {
  if (piece.jsx) return true;
  const at = landing(piece.node);
  const p = at.parent;
  if (!p) return false;
  if (ts.isJsxAttribute(p) || ts.isJsxExpression(p)) return true;
  if (ts.isPropertyAssignment(p) && p.initializer === at) {
    const k = propName(p.name);
    return k != null && UI_KEYS.has(k);
  }
  return false;
}

/** The JSX element whose attribute holds this node (null when the node is not inside a JSX attribute). */
function attributeOwner(n: ts.Node): ts.JsxOpeningLikeElement | null {
  for (let cur: ts.Node | undefined = n; cur; cur = cur.parent) {
    if (ts.isJsxAttribute(cur)) {
      const owner = cur.parent.parent;
      return ts.isJsxOpeningElement(owner) || ts.isJsxSelfClosingElement(owner) ? owner : null;
    }
    if (ts.isFunctionLike(cur) || ts.isSourceFile(cur)) return null;
  }
  return null;
}

function isTrophyGlyph(el: ts.JsxOpeningLikeElement): boolean {
  const tag = el.tagName.getText();
  if (/(^|\.)Trophy(Icon)?$/.test(tag)) return true;
  if (tag !== "Icon") return false;
  return el.attributes.properties.some(
    (a) => ts.isJsxAttribute(a) && a.name.getText() === "name" && !!a.initializer && ts.isStringLiteral(a.initializer) && a.initializer.text === "trophy",
  );
}

/** Every guard hit in one source file (path relative to the root, with forward slashes). */
function scanSource(file: string, source: string): Hit[] {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  const hits: Hit[] = [];
  const add = (rule: Rule, node: ts.Node, text: string) =>
    hits.push({ rule, file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: text.trim().slice(0, 120) });
  for (const piece of pieces(sf)) {
    const { text, node } = piece;
    if (FAB.test(text) && (!FAB_TOKEN.test(text) || onScreen(piece))) add("fab", node, text);
    if (YOU.test(text)) add("you", node, text);
    if (piece.jsx) continue;
    let gold = false;
    for (const u of utilities(text)) {
      if (RAW_HUE.test(u)) add("raw-hue", node, u);
      else if (RAW_SIZE.test(u)) add("raw-size", node, u);
      else if (u === "capitalize") add("capitalize", node, u);
      else if (GOLD.test(u)) gold = true;
    }
    if (gold) {
      const owner = attributeOwner(node);
      if (!owner || !isTrophyGlyph(owner)) add("gold", node, text);
    }
  }
  return hits;
}

/** Guard hits in a stylesheet: the same classes in @apply lines, and text-transform: capitalize. */
function scanCss(file: string, css: string): Hit[] {
  const hits: Hit[] = [];
  const lines = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
  lines.forEach((line, i) => {
    if (/text-transform\s*:\s*capitalize/.test(line)) hits.push({ rule: "capitalize", file, line: i + 1, text: line.trim() });
    const apply = /@apply\s+([^;]+)/.exec(line);
    if (!apply) return;
    for (const u of utilities(apply[1])) {
      const rule: Rule | null = RAW_HUE.test(u) ? "raw-hue" : RAW_SIZE.test(u) ? "raw-size" : u === "capitalize" ? "capitalize" : GOLD.test(u) ? "gold" : null;
      if (rule) hits.push({ rule, file, line: i + 1, text: u });
    }
  });
  return hits;
}

function filesUnder(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full, exts));
    else if (exts.some((e) => name.endsWith(e)) && !name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

const ROOT = process.env.DESIGN_GUARD_ROOT || process.cwd();
const rel = (full: string) => relative(ROOT, full).split(sep).join("/");
const allowedBy = (h: Hit) => ALLOW.find((a) => a.rule === h.rule && a.file === h.file && h.text.includes(a.includes));
const show = (hs: Hit[]) => hs.map((h) => `  ${h.file}:${h.line}  [${h.rule}]  ${JSON.stringify(h.text)}`).join("\n");

function scanTree(): Hit[] {
  const src = join(ROOT, "src");
  const hits: Hit[] = [];
  for (const f of filesUnder(src, [".ts", ".tsx"])) hits.push(...scanSource(rel(f), readFileSync(f, "utf8")));
  for (const f of filesUnder(src, [".css"])) hits.push(...scanCss(rel(f), readFileSync(f, "utf8")));
  return hits;
}

// ───────── The guard ─────────

const RULE_WORDS: Record<Rule, string> = {
  fab: "say \"Waiver Budget\" / \"waiver budget\" (fmtBudget, budgetWords), never FAB",
  "raw-hue": "use theme tokens (text-ink/muted, text-win/loss/warn/live, bg-sunken, brand-*), not raw palette hues",
  gold: "gold is for trophy glyphs only (<Icon name=\"trophy\">, <Trophy>)",
  "raw-size": "use a type role (text-footnote, text-callout, text-label, …), not text-[Npx]",
  capitalize: "write Title Case by hand; CSS capitalize is banned",
  you: "use <YouTag />, never \"(you)\"",
};

test("design guard: src has no FAB on screen, raw palette hues, misused gold, raw text sizes, capitalize or \"(you)\"", (t) => {
  const hits = scanTree();
  const fresh = hits.filter((h) => !allowedBy(h));
  const stale = ALLOW.filter((a) => !hits.some((h) => allowedBy(h) === a));
  if (stale.length) t.diagnostic(`allowlist entries that no longer match anything (delete them):\n${stale.map((a) => `  ${a.file} "${a.includes}"`).join("\n")}`);
  const rules = [...new Set(fresh.map((h) => h.rule))];
  assert.equal(fresh.length, 0, `design guard hits:\n${show(fresh)}\n\n${rules.map((r) => `${r}: ${RULE_WORDS[r]}`).join("\n")}`);
});

// ───────── The guard catches what it should (planted violations, in memory) ─────────

const rules = (file: string, src: string) => scanSource(file, src).map((h) => h.rule);

test("design guard catches a planted FAB on screen and lets stored values through", () => {
  assert.deepEqual(rules("x.tsx", `export const A = () => <p>Bid with your FAB</p>;`), ["fab"]);
  assert.deepEqual(rules("x.tsx", `export const A = () => <Stat label="FAB" value={1} />;`), ["fab"]);
  assert.deepEqual(rules("x.ts", `export const o = { label: "FAB" };`), ["fab"]);
  assert.deepEqual(rules("x.ts", "export const s = (n: number) => `$${n} FAB left`;"), ["fab"]);
  assert.deepEqual(rules("x.tsx", `export const A = ({ f }: { f: boolean }) => <span>{f ? "FAB" : "Priority"}</span>;`), ["fab"]);
  // stored values, comments, types and regexes are not on screen
  assert.deepEqual(rules("x.ts", `// FAB budget\nexport const fab = (t: string) => t === "FAB" ? "FAB" : "PRIORITY";`), []);
  assert.deepEqual(rules("x.ts", `export type W = "FAB" | "PRIORITY"; export const w = { type: "FAB" as W, value: "FAAB" };`), []);
  assert.deepEqual(rules("x.ts", `export const r = /\\bFA{1,2}B\\b/g; export const e = ["PLAYER", "FAAB"];`), []);
  assert.deepEqual(rules("x.ts", `export const fabric = "FABRIC"; export const path = "/waivers/fab";`), []);
});

test("design guard catches a planted raw palette hue, raw text size and capitalize", () => {
  assert.deepEqual(rules("x.tsx", `export const A = () => <p className="text-red-500">x</p>;`), ["raw-hue"]);
  assert.deepEqual(rules("x.tsx", `export const A = () => <p className={cn("px-2", ok && "dark:hover:!bg-emerald-50/40")}>x</p>;`), ["raw-hue"]);
  assert.deepEqual(rules("x.ts", `export const TONE = { bad: "border-l-rose-600" };`), ["raw-hue"]);
  assert.deepEqual(rules("x.tsx", `export const A = () => <p className="md:text-[13px]">x</p>;`), ["raw-size"]);
  assert.deepEqual(rules("x.tsx", `export const A = () => <h2 className="capitalize">x</h2>;`), ["capitalize"]);
  // tokens and roles pass
  assert.deepEqual(rules("x.tsx", `export const A = () => <p className="text-loss bg-sunken text-footnote text-[0.85em] border-brand-600 text-pos-rb">x</p>;`), []);
});

test("design guard catches gold off a trophy glyph", () => {
  assert.deepEqual(rules("x.tsx", `export const A = () => <span className="text-gold">Champion</span>;`), ["gold"]);
  assert.deepEqual(rules("x.tsx", `export const A = () => <div className="rounded bg-gold-100 p-2">1st</div>;`), ["gold"]);
  assert.deepEqual(rules("x.ts", `export const TONES = { first: "bg-sunken text-gold-700" };`), ["gold"]);
  // trophy glyphs keep it
  assert.deepEqual(rules("x.tsx", `export const A = ({ g }: { g: boolean }) => <Icon name="trophy" filled className={g ? "text-gold" : "text-muted"} />;`), []);
  assert.deepEqual(rules("x.tsx", `export const A = () => <Trophy aria-hidden size={15} className="shrink-0 text-gold-700 dark:text-gold-400" />;`), []);
  assert.deepEqual(rules("x.tsx", `export const A = () => <Badge tone="gold" icon={<Icon name="trophy" className="text-gold" />}>Champion</Badge>;`), []);
});

test("design guard catches a planted \"(you)\"", () => {
  assert.deepEqual(rules("x.tsx", `export const A = ({ n }: { n: string }) => <span>{n} (you)</span>;`), ["you"]);
  assert.deepEqual(rules("x.ts", "export const s = (n: string) => `${n} (You)`;"), ["you"]);
});

test("design guard reads stylesheets: raw hues, gold and capitalize in @apply, text-transform: capitalize", () => {
  const css = `.a { @apply text-red-500 px-2; }\n/* @apply text-blue-500 in a comment */\n.b { text-transform: capitalize; }\n.c { @apply text-ink; }`;
  assert.deepEqual(scanCss("x.css", css).map((h) => `${h.rule}:${h.line}`), ["raw-hue:1", "capitalize:3"]);
});

// ───────── Kit names in CLAUDE.md and DESIGN.md §7 are real exports ─────────

type DocRef = { doc: string; line: number; name: string; modules: string[] };

/** A module path as the docs write it: `@/components/ui/core`, `src/components/home/logic.ts` (not a route glob). */
const isModuleSpec = (s: string) => /^(?:@\/|src\/)[\w./-]+$/.test(s);

/** The name a backticked span gives: `Panel`, `numColWidth(wide)`, `notify({ … })`, `const ctx = await getLeagueContext()`.
 *  Class names (`.tbl`), paths, props objects and other code are not names. */
function spanName(span: string): string | null {
  const s = span.trim();
  if (!/^[A-Za-z_$]/.test(s) || isModuleSpec(s)) return null;
  const call = /([A-Za-z_$][\w$]*)\s*\(/.exec(s);
  if (call) return call[1];
  return /^([A-Za-z_$][\w$]*)/.exec(s)?.[1] ?? null;
}

/** Backticked spans of a text, in order, with their offsets. */
function spansOf(text: string): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  const re = /`([^`\n]+)`/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push({ text: m[1], start: m.index, end: m.index + m[0].length });
  return out;
}

const lineAt = (text: string, offset: number) => text.slice(0, offset).split("\n").length;

/** The names a markdown text gives modules: "`@/m` (A, B/C `prop`, D = words)" lists, and "`a`, `b()` (`@/m`)" /
 *  "`a`/`b` from `@/m`" mentions. */
function moduleListRefs(doc: string, text: string): DocRef[] {
  const refs: DocRef[] = [];
  const spans = spansOf(text);
  spans.forEach((span, k) => {
    if (!isModuleSpec(span.text)) return;
    const module = span.text;
    // "`@/m` (A, B, …)": the parenthesised list after the module (nested ( ) and `…` skipped)
    const open = /^\s*\(/.exec(text.slice(span.end));
    if (open) {
      let depth = 1;
      let tick = false;
      let from = span.end + open[0].length;
      const items: [number, string][] = [];
      for (let i = from; i < text.length && depth > 0; i++) {
        const c = text[i];
        if (c === "`") tick = !tick;
        else if (tick) continue;
        else if (c === "(") depth++;
        else if (c === ")" || (c === "," && depth === 1)) {
          if (c === ")") depth--;
          if (depth === 0 || c === ",") {
            items.push([from, text.slice(from, i)]);
            from = i + 1;
          }
        }
      }
      // a list of names starts with one ("(Panel `variant`, …)", "(`weekPoints`, …)"), not with prose ("(the group …)")
      const NAMES = /^`?([A-Za-z_$][\w$]*(?:\/[A-Za-z_$][\w$]*)*)`?(?=\s+`|\s*=|\s*$)/;
      if (items.length && NAMES.test(items[0][1].trim())) {
        for (const [at, item] of items) {
          const lead = /^([A-Za-z_$][\w$]*(?:\/[A-Za-z_$][\w$]*)*)/.exec(item.trim().replace(/^`/, ""));
          if (lead) for (const name of lead[1].split("/")) refs.push({ doc, line: lineAt(text, at), name, modules: [module] });
        }
      }
    }
    // "`a`, `b` (`@/m`)" or "`a`/`b` from `@/m`": the chain of names right before the module
    const gap = text.slice(k > 0 ? spans[k - 1].end : 0, span.start);
    if (k === 0 || !/^\s*\(\s*$|^\s+from\s+$/.test(gap)) return;
    for (let j = k - 1; j >= 0; j--) {
      const name = spanName(spans[j].text);
      if (name) refs.push({ doc, line: lineAt(text, spans[j].start), name, modules: [module] });
      if (j === 0 || !/^\s*(?:\/|,|and|or)\s*$/.test(text.slice(spans[j - 1].end, spans[j].start))) break;
    }
  });
  return refs;
}

/** DESIGN.md §7: each table row's first-column names, with the module named in that cell (a module closes the names
 *  before it) or else the module(s) in the table's heading. */
function kitTableRefs(doc: string, text: string): DocRef[] {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^## 7\./.test(l));
  const refs: DocRef[] = [];
  if (start < 0) return refs;
  const sepRow = (l: string | undefined) => !!l && /^\|\s*:?-{3}/.test(l);
  let heading: string[] = [];
  for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
    const l = lines[i];
    if (/^### /.test(l)) {
      heading = spansOf(l).map((s) => s.text).filter(isModuleSpec);
      continue;
    }
    if (!l.startsWith("|") || sepRow(l) || sepRow(lines[i + 1])) continue;
    const cell = l.slice(1).split(/(?<!\\)\|/)[0];
    let pending: string[] = [];
    for (const span of spansOf(cell)) {
      if (isModuleSpec(span.text)) {
        for (const name of pending) refs.push({ doc, line: i + 1, name, modules: [span.text] });
        pending = [];
      } else {
        const name = spanName(span.text);
        if (name) pending.push(name);
      }
    }
    for (const name of pending) refs.push({ doc, line: i + 1, name, modules: heading });
  }
  return refs;
}

/** A module path ("@/components/ui/core", "src/components/home/logic.ts", "./viz" from a file) → its file. */
function resolveModule(spec: string, fromFile?: string): string | null {
  const base = spec.startsWith("@/")
    ? join(ROOT, "src", spec.slice(2))
    : spec.startsWith("src/")
      ? join(ROOT, spec)
      : spec.startsWith(".") && fromFile
        ? join(dirname(fromFile), spec)
        : null;
  if (!base) return null;
  for (const f of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}

const exportCache = new Map<string, Set<string>>();

/** Every name a module exports (values and types), following `export … from` and `export * from`. */
function exportsOf(file: string, busy = new Set<string>()): Set<string> {
  const hit = exportCache.get(file);
  if (hit) return hit;
  const names = new Set<string>();
  if (busy.has(file)) return names;
  busy.add(file);
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const bind = (n: ts.BindingName) => {
    if (ts.isIdentifier(n)) names.add(n.text);
    else for (const el of n.elements) if (!ts.isOmittedExpression(el)) bind(el.name);
  };
  for (const st of sf.statements) {
    if (ts.isExportDeclaration(st)) {
      if (st.exportClause && ts.isNamedExports(st.exportClause)) for (const el of st.exportClause.elements) names.add(el.name.text);
      else if (st.exportClause) names.add(st.exportClause.name.text);
      else if (st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
        const target = resolveModule(st.moduleSpecifier.text, file);
        if (target) for (const n of exportsOf(target, busy)) names.add(n);
      }
      continue;
    }
    const mods = ts.canHaveModifiers(st) ? (ts.getModifiers(st) ?? []) : [];
    if (!mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) bind(d.name);
    else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) && st.name) names.add(st.name.text);
  }
  exportCache.set(file, names);
  return names;
}

/** The refs that do not hold: no module named, a module that is missing, or a name it does not export. */
function badRefs(refs: DocRef[]): string[] {
  const out: string[] = [];
  for (const r of refs) {
    const where = `  ${r.doc}:${r.line}  ${r.name}`;
    if (!r.modules.length) {
      out.push(`${where}  names no module (put it in the cell, e.g. \`${r.name}\` (\`@/…\`))`);
      continue;
    }
    const files = r.modules.map((m) => resolveModule(m));
    const missing = r.modules.filter((_, i) => !files[i]);
    if (missing.length) out.push(`${where}  module not found: ${missing.join(", ")}`);
    else if (!files.some((f) => exportsOf(f!).has(r.name))) out.push(`${where}  is not exported by ${r.modules.join(" or ")}`);
  }
  return out;
}

function docRefs(): DocRef[] {
  const read = (p: string) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : "");
  return [...moduleListRefs("CLAUDE.md", read("CLAUDE.md")), ...kitTableRefs("docs/DESIGN.md", read("docs/DESIGN.md"))];
}

test("design guard: every kit name in CLAUDE.md and DESIGN.md §7 is a real export of the module it names", (t) => {
  const refs = docRefs();
  const count = (doc: string) => refs.filter((r) => r.doc === doc).length;
  t.diagnostic(`checked ${count("CLAUDE.md")} names in CLAUDE.md and ${count("docs/DESIGN.md")} in DESIGN.md §7`);
  // the readers found the lists (a reader that finds nothing would pass silently)
  assert.ok(count("CLAUDE.md") >= 60, "CLAUDE.md: expected the kit lists (`@/components/ui/core` (…))");
  assert.ok(count("docs/DESIGN.md") >= 150, "docs/DESIGN.md: expected the §7 kit tables");
  const bad = badRefs(refs);
  assert.equal(bad.length, 0, `kit names that are not real exports (fix the doc, or the export):\n${bad.join("\n")}`);
});

test("design guard catches a planted kit name that is not an export", () => {
  const claude = [
    "- **Kit.** `@/components/ui/core` (Panel `variant`/`info`, ListGroup/ListRow, ClientTabs),",
    "  `@/components/ui/client` (SegmentedControl `variant` switch|tabs + `idBase`, tabPanelProps, Modal = the bottom sheet). Combine classes with `cn`",
    "  (`@/lib/utils`); `assertCommissioner()`, `notAHelper(x)` from `@/lib/league`; `Thing` (`@/components/ui/nope`).",
  ].join("\n");
  const refs = moduleListRefs("CLAUDE.md", claude);
  assert.deepEqual(refs.map((r) => r.name).sort(), ["ClientTabs", "ListGroup", "ListRow", "Modal", "Panel", "SegmentedControl", "Thing", "assertCommissioner", "cn", "notAHelper", "tabPanelProps"]);
  assert.deepEqual(badRefs(refs).map((s) => s.trim().split(/\s+/)[1]).sort(), ["ClientTabs", "Thing", "notAHelper"]);

  const design = [
    "## 7. Kit API index",
    "### Server-safe: `@/components/ui/core` (and `./viz`)",
    "| Component | Props |",
    "|---|---|",
    "| `Panel` / `SectionBar` · `numColWidth(wide)` | … |",
    "| `ScoreNumberXl` | `value` |",
    "### Page-level pieces",
    "| Piece | Use |",
    "|---|---|",
    "| `fmtProb` (`src/components/standings/bits.tsx`) · `pctLabel` (`src/components/home/logic.ts`) | odds |",
    "| `landingFor` (`@/lib/hub/landing`) · `orphan` | … |",
    "## 8. Do / don't",
    "| `NotInSeven` (`@/components/ui/core`) | … |",
  ].join("\n");
  const rows = kitTableRefs("docs/DESIGN.md", design);
  assert.deepEqual(rows.map((r) => r.name), ["Panel", "SectionBar", "numColWidth", "ScoreNumberXl", "fmtProb", "pctLabel", "landingFor", "orphan"]);
  assert.deepEqual(badRefs(rows).map((s) => s.trim().split(/\s+/)[1]), ["ScoreNumberXl", "orphan"]);
});
