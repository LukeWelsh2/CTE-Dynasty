// Name and code normalization for league imports (pure, client-safe). Player names from another site are matched
// against our Player table (Sleeper ids) by a normalized key: accents stripped, lower case, punctuation removed and
// generational suffixes (Jr, Sr, II-V) dropped. Common first-name nicknames share one canonical form so
// "Kenny Smith" and "Kenneth Smith" produce the same alias key.

const SUFFIX = /\b(jr|sr|ii|iii|iv|v)\b/g;

/** Lower-case ASCII words: accents stripped, punctuation removed, suffixes dropped, single spaces. */
export function nameWords(name: string): string[] {
  const ascii = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    // apostrophes and periods join ("D'Andre" → "dandre", "A.J." → "aj"); other punctuation separates
    .replace(/['’`.]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(SUFFIX, " ");
  return ascii.split(/\s+/).filter(Boolean);
}

/** Normalized full-name key ("De'Von Achane Jr." → "devonachane"). */
export function normalizeName(name: string): string {
  return nameWords(name).join("");
}

// Common first-name nickname groups (generic English nicknames, not tied to any person). The first entry is the
// canonical form used in alias keys.
const NICKNAME_GROUPS: string[][] = [
  ["kenneth", "kenny", "ken"],
  ["chigoziem", "chig"],
  ["joshua", "josh"],
  ["christopher", "chris"],
  ["mitchell", "mitch"],
  ["gabriel", "gabe"],
  ["cameron", "cam"],
  ["nathaniel", "nate", "nathan"],
  ["benjamin", "ben"],
  ["michael", "mike"],
  ["jacob", "jake"],
  ["daniel", "danny", "dan"],
  ["matthew", "matt"],
  ["william", "will", "bill", "billy"],
  ["robert", "rob", "bob", "bobby"],
  ["joseph", "joe", "joey"],
  ["anthony", "tony"],
  ["nicholas", "nick"],
  ["jonathan", "jon"],
  ["zachary", "zach", "zack"],
  ["alexander", "alex"],
  ["andrew", "andy", "drew"],
  ["samuel", "sam"],
  ["thomas", "tom", "tommy"],
  ["timothy", "tim"],
  ["patrick", "pat"],
  ["stephen", "steven", "steve"],
  ["gregory", "greg"],
  ["jeffrey", "jeff"],
  ["dwayne", "duane"],
  ["deandre", "dre"],
  ["isaiah", "ike"],
  ["olabisi", "bisi"],
];

const CANONICAL = new Map<string, string>();
for (const g of NICKNAME_GROUPS) for (const n of g) if (!CANONICAL.has(n)) CANONICAL.set(n, g[0]!);

/** Canonical first name for nickname matching ("kenny" → "kenneth"; unknown names stay as they are). */
export function canonicalFirst(word: string): string {
  return CANONICAL.get(word) ?? word;
}

/** Name key with the first name replaced by its canonical nickname form. */
export function aliasKey(name: string): string {
  const w = nameWords(name);
  if (!w.length) return "";
  return [canonicalFirst(w[0]!), ...w.slice(1)].join("");
}

/** Last name key (the last word after suffixes are dropped). */
export function lastNameKey(name: string): string {
  const w = nameWords(name);
  return w[w.length - 1] ?? "";
}

// Abbreviations other sites use for NFL teams → ours (Sleeper's).
const NFL_TEAM_ALIASES: Record<string, string> = {
  JAC: "JAX",
  WSH: "WAS",
  LA: "LAR",
  STL: "LAR",
  OAK: "LV",
  LVR: "LV",
  SD: "LAC",
  GNB: "GB",
  KAN: "KC",
  NWE: "NE",
  NOR: "NO",
  SFO: "SF",
  TAM: "TB",
  ARZ: "ARI",
  HST: "HOU",
  BLT: "BAL",
  CLV: "CLE",
};

/** Our NFL team abbreviation for another site's code ("JAC" → "JAX"); null for free agents / blanks. */
export function normalizeNflTeam(code: string | null | undefined): string | null {
  const c = (code ?? "").trim().toUpperCase();
  if (!c || c === "FA" || c === "--" || c === "---") return null;
  return NFL_TEAM_ALIASES[c] ?? c;
}

/** Our fantasy position for another site's position label ("DST", "D/ST", "DEF" → "DEF"; "PK" → "K"). */
export function normalizeImportPosition(pos: string | null | undefined): string {
  const p = (pos ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (p === "DST" || p === "D/ST" || p === "DEF" || p === "D") return "DEF";
  if (p === "PK") return "K";
  return p;
}

/** A short team abbreviation (2-4 letters) from a team name, unique among `taken`. */
export function teamAbbrev(name: string, taken: Set<string>): string {
  const words = nameWords(name).map((w) => w.toUpperCase());
  const candidates: string[] = [];
  if (words.length >= 2) candidates.push(words.map((w) => w[0]).join("").slice(0, 4));
  if (words[0]) candidates.push(words[0].slice(0, 4), words[0].slice(0, 3));
  const base = (candidates.find((c) => c.length >= 2) ?? "TM").replace(/[^A-Z0-9]/g, "") || "TM";
  let out = base;
  for (let i = 2; taken.has(out); i++) out = `${base.slice(0, 3)}${i}`;
  taken.add(out);
  return out;
}
