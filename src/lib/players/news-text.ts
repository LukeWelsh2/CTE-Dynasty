// Synced injury / news notes as UI text. The feed's comments credit an outlet (", A. Reporter of Some Site reports.")
// and so name real reporters and outlets; the site shows the note without the credit (CLAUDE.md: no outlet names in
// UI text). Pure, so the sync job and the notification lists share it (tests/news-text.test.ts).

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

/** A stored notification's body as shown: injury notes (from the news feed) lose their outlet credits. */
export function notificationBodyText(type: string | null | undefined, body: string | null | undefined): string {
  if (!body) return "";
  return type === "INJURY" ? stripOutletCredit(body) : body;
}
