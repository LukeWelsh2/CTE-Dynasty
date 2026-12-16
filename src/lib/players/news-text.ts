// Synced injury / news notes as UI text. The feed's comments credit an outlet (", A. Reporter of Some Site reports.")
// and so name real reporters and outlets; the site shows the note without the credit (CLAUDE.md: no outlet names in
// UI text). Pure, so the sync job and the notification lists share it (tests/news-text.test.ts).
import { slotWord } from "@/lib/ui/words";

/** A credit verb ("…, X of Y reports."). */
const VERB = "(?:reports?|reported|relays|relayed|notes|noted|writes|wrote|tweets|tweeted|hears)";
/** "…reported Monday." / "…reports Sunday morning." */
const WHEN = "(?:\\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|today|tonight|yesterday|morning|afternoon|evening|night)){0,2}";
/** A capitalised name of one to four words ("Jane Doe", "J. M. Doe Jr."). */
const NAME = "(?:[A-Z][\\w.'’-]*\\s+){1,4}";

/** Credits that end a sentence. */
const TRAILING_CREDITS: RegExp[] = [
  // a quote, then its credit: "…ready," Jane Doe of X reports. → "…ready."
  new RegExp(`,(["”])\\s+${NAME}of\\s+[^,"”]*?\\s+${VERB}${WHEN}\\.?\\s*$`),
  // ", Jane Doe of the Team's official site reports." / ", J. Doe Jr. of Some Radio 870 reports."
  new RegExp(`,\\s*[^,]*?\\bof\\s+[^,]*?\\s+${VERB}${WHEN}\\.?\\s*$`, "i"),
  // ", Jane Doe reports." (a capitalised name, no outlet)
  new RegExp(`,\\s*${NAME}${VERB}${WHEN}\\.?\\s*$`),
  // ", according to Jane Doe of X." / ", per the league's transaction log." / " (via X)"
  /,?\s*\(?\b(?:according to|per|via)\s+(?:the\s+)?(?:[A-Z0-9]|team'?s?\b|league'?s?\b|club'?s?\b)[^,()]*\)?\.?\s*$/,
];

/** A credit inside a sentence: "…, as Jane Doe and John Roe of X report that the player is week-to-week." */
const INNER_CREDIT = new RegExp(`${NAME}(?:and\\s+${NAME})?of\\s+[^,.]*?\\s+(?:reports?|reported|relays|relayed|notes|noted)\\s+that\\s+`, "g");

/** A credit that opens a sentence: "According to Jane Doe of X, …" / "Per X, …". */
const LEADING_CREDIT = /^(?:according to|per|via)\s+[^,]{2,80},\s*/i;

/** A credit cut off by an earlier 240-character trim: ", Jane Doe of the Team's offic" (no end punctuation). */
const CUT_CREDIT = /,\s*(?:[A-Z][\w.'’-]*\s+){1,4}of\b[^,]*$/;

/** Outlet and sportsbook names that must not reach UI text. */
const OUTLET = /\b(?:ESPN|CBS|NCAA|DraftKings|FanDuel|BetMGM|Caesars|BetRivers|PointsBet|bet365|sportsbook)/i;

/** Sentence breaks: ". " before a capital, a digit or a quote, but not after a lone initial ("Jane M. Doe"). */
// Abbreviations such as "St." or "Jr." (and single initials) do not end a sentence.
const SENTENCE_BREAK = /(?<=(?<!\b(?:[A-Z]|St|Ft|Mt|Jr|Sr|Dr|Mr|Mrs|Ms))[.!?]["”’')]?)\s+(?=["“‘'(A-Z0-9])/;

const ENDS = /[.!?]["”’')\]]?$/;

function stripSentence(sentence: string, last: boolean): string {
  let s = sentence;
  if (last && !ENDS.test(s)) s = s.replace(CUT_CREDIT, "");
  if (LEADING_CREDIT.test(s)) {
    s = s.replace(LEADING_CREDIT, "");
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  s = s.replace(INNER_CREDIT, "");
  for (let i = 0; i < 3; i++) {
    const before = s;
    for (const re of TRAILING_CREDITS) s = s.replace(re, (_m, q?: string) => (typeof q === "string" && /^["”]$/.test(q) ? `.${q}` : ""));
    s = s.trim();
    if (s === before) break;
  }
  if (s === sentence) return s;
  // something was cut: tidy the new end ("…Thursday," → "…Thursday.")
  s = s.replace(/[\s,;:—–-]+$/, "").trim();
  if (s && !ENDS.test(s)) s += ".";
  return s;
}

/**
 * The note without its outlet credits: each sentence loses a credit clause (trailing, leading or "X of Y reports
 * that"), then any sentence that still names an outlet or sportsbook is dropped. Returns "" when nothing is left
 * (callers fall back to their own line). Text with no credit comes back unchanged (whitespace collapsed).
 */
export function stripOutletCredit(text: string | null | undefined): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const sentences = t.split(SENTENCE_BREAK);
  return sentences
    .map((s, i) => stripSentence(s, i === sentences.length - 1))
    .filter((s) => s && !OUTLET.test(s))
    .join(" ")
    .trim();
}

/** A starter slot's code in a stored lineup warning ("W/R/T", "SFLEX", "DST") as its word; anything else stays. */
function slotCodeWord(code: string): string | null {
  if (/^(IR|TAXI|TX|BN|BENCH)$/i.test(code)) return null;
  const w = slotWord(code);
  return w !== code ? w : null;
}

/** A stored notification's body as shown: injury notes (from the news feed) lose their outlet credits; an older lineup
 *  warning's slot code reads as its word ("Derrick Henry (W/R/T) is on a bye" → "(Flex)"). Stored rows stay as written. */
export function notificationBodyText(type: string | null | undefined, body: string | null | undefined): string {
  if (!body) return "";
  if (type === "INJURY") return stripOutletCredit(body);
  if (type === "LINEUP_WARNING")
    return body
      .replace(/\(([A-Z][A-Z/]{0,9})\)/g, (m: string, code: string) => {
        const w = slotCodeWord(code);
        return w ? `(${w})` : m;
      })
      .replace(/\bYour ([A-Z][A-Z/]{0,9}) slot\b/g, (m: string, code: string) => {
        const w = slotCodeWord(code);
        return w ? `Your ${w} slot` : m;
      });
  return body;
}

/** A stored notification's title as shown: an older touchdown alert's typed caps ("🏈 TOUCHDOWN – …") in Title Case,
 *  and an older lineup warning's slot code as its word ("empty W/R/T slot" → "empty Flex slot"). Stored rows stay. */
export function notificationTitleText(type: string | null | undefined, title: string | null | undefined): string {
  if (!title) return "";
  let t = title.replace(/^([^A-Za-z]*)TOUCHDOWN\b/, "$1Touchdown");
  if (type === "LINEUP_WARNING")
    t = t.replace(/\bempty ([A-Z][A-Z/]{0,9}) slot\b/, (m: string, code: string) => {
      const w = slotCodeWord(code);
      return w ? `empty ${w} slot` : m;
    });
  return t;
}

// ───────── Story grouping (Research › News, I-091) ─────────

/** What grouping needs of a story. */
export interface GroupableStory {
  id: string;
  headline: string;
  body: string | null;
  publishedAt: string;
  /** the head's player (null: a team or league story) */
  playerId: string | null;
  team: string | null;
}

/** One story and the near-copies folded into it ("+1 More Source"). */
export interface StoryGroupItem<T> {
  story: T;
  more: T[];
}

/** Back-to-back stories about one player (or one team, or the league) under one head. */
export interface StoryGroup<T> {
  /** "p:<playerId>", "t:<team>" or "nfl" */
  key: string;
  playerId: string | null;
  team: string | null;
  items: StoryGroupItem<T>[];
}

/** Two feeds' copies of one story arrive within this window of each other. */
export const NEAR_DUPLICATE_MS = 15 * 60 * 1000;

const STOP_WORDS = new Set(
  "the and for with his her him its was were has had have will would could should after before from into over that this than then they their them there what when where who whom which while about against during since until been being are not but also out off per via says said week".split(
    " ",
  ),
);

/** A text's content words: lower case, letters and digits only, three or more characters, no stop words. */
export function storyWords(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const w of (text ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (w.length >= 3 && !STOP_WORDS.has(w)) out.add(w);
  return out;
}

/** |A ∩ B| / min(|A|, |B|): 1 when one text's words all appear in the other. */
export function wordOverlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

const groupKey = (s: GroupableStory) => (s.playerId ? `p:${s.playerId}` : s.team ? `t:${s.team}` : "nfl");

/** The first sentence of a note (where two feeds' copies of a story agree most). */
function firstSentence(text: string | null): string {
  const t = stripOutletCredit(text);
  const m = /^(.{20,}?[.!?])\s/.exec(t);
  return m ? m[1]! : t;
}

/**
 * Whether `b` is another feed's copy of `a`: the same player (or team), published within 15 minutes, and a very
 * similar headline (most of the shorter one's words in the other) or opening sentence.
 */
export function nearDuplicateStories(a: GroupableStory, b: GroupableStory): boolean {
  if (a.id === b.id || groupKey(a) !== groupKey(b)) return false;
  const ta = Date.parse(a.publishedAt);
  const tb = Date.parse(b.publishedAt);
  if (!Number.isFinite(ta) || !Number.isFinite(tb) || Math.abs(ta - tb) > NEAR_DUPLICATE_MS) return false;
  const ha = storyWords(stripOutletCredit(a.headline) || a.headline);
  const hb = storyWords(stripOutletCredit(b.headline) || b.headline);
  if (Math.min(ha.size, hb.size) >= 3 && wordOverlap(ha, hb) >= 0.6) return true;
  const ba = storyWords(firstSentence(a.body));
  const bb = storyWords(firstSentence(b.body));
  return Math.min(ba.size, bb.size) >= 5 && wordOverlap(ba, bb) >= 0.7;
}

/**
 * The feed as groups (stories newest first, as listed): back-to-back stories about the same player (or the same team,
 * or the league) share one head, and a story that copies one already shown within 15 minutes (nearDuplicateStories)
 * folds into it as "+1 More Source", even with another player's story between them. Nothing is dropped: every story
 * is a group item or one of its `more`.
 */
export function groupStories<T extends GroupableStory>(stories: T[]): StoryGroup<T>[] {
  const out: StoryGroup<T>[] = [];
  for (const s of stories) {
    const at = Date.parse(s.publishedAt);
    // a copy of a story already shown (the groups of the last 15 minutes)
    let twin: StoryGroupItem<T> | undefined;
    for (let g = out.length - 1; g >= 0 && !twin; g--) {
      const group = out[g]!;
      // the list runs newest first: once a group's oldest story is over 15 minutes newer, so is every earlier one
      const oldest = Date.parse(group.items[group.items.length - 1]!.story.publishedAt);
      if (Number.isFinite(at) && Number.isFinite(oldest) && oldest - at > NEAR_DUPLICATE_MS) break;
      if (group.key === groupKey(s)) twin = group.items.find((it) => nearDuplicateStories(it.story, s));
    }
    if (twin) {
      twin.more.push(s);
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.key === groupKey(s)) last.items.push({ story: s, more: [] });
    else out.push({ key: groupKey(s), playerId: s.playerId, team: s.playerId ? null : s.team, items: [{ story: s, more: [] }] });
  }
  return out;
}
