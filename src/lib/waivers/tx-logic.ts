// Pure helpers for the transaction log: filter vocabulary, grouping trade legs and add/drop pairs into
// single entries, CSV encoding. No database access (safe for tests and client components).

// Labels are the filter chips' words (Title Case, v4); the keys and stored types are the URL / query contract.
export const TX_FILTERS = [
  { key: "all", label: "All Transactions", types: null },
  { key: "adds", label: "Adds", types: ["ADD"] },
  { key: "drops", label: "Drops", types: ["DROP"] },
  { key: "waivers", label: "Waivers", types: ["WAIVER"] },
  { key: "trades", label: "Trades", types: ["TRADE", "TRADE_HISTORY"] },
  { key: "draft", label: "Draft & Auction", types: ["AUCTION", "ROOKIE_DRAFT", "DRAFT"] },
  { key: "keepers", label: "Keepers", types: ["KEEPER"] },
  { key: "contract", label: "Contracts", types: ["CONTRACT"] },
  { key: "roster", label: "IR / Taxi Moves", types: ["IR", "TAXI", "ACTIVATE"] },
  { key: "commissioner", label: "Commissioner", types: ["COMMISSIONER", "FAAB"] },
] as const;

export type TxFilterKey = (typeof TX_FILTERS)[number]["key"];

export function parseTxFilter(raw: string | null | undefined): TxFilterKey {
  return (TX_FILTERS.find((f) => f.key === raw)?.key ?? "all") as TxFilterKey;
}

/** Stored Transaction.type values for a filter key (null = no type filter). */
export function txTypesFor(key: string | null | undefined): string[] | null {
  const f = TX_FILTERS.find((x) => x.key === key);
  return f?.types ? [...f.types] : null;
}

const TYPE_LABELS: Record<string, string> = {
  ADD: "Free-agent add",
  DROP: "Drop",
  WAIVER: "Waiver claim",
  TRADE: "Trade",
  TRADE_HISTORY: "Trade (imported)",
  AUCTION: "Auction",
  ROOKIE_DRAFT: "Rookie draft",
  DRAFT: "Draft",
  KEEPER: "Keeper",
  IR: "Moved to IR",
  TAXI: "Moved to taxi",
  ACTIVATE: "Activated",
  CONTRACT: "Contract",
  FAAB: "FAB adjustment",
  COMMISSIONER: "Commissioner",
};

/** The stored type's words. The CSV export uses these as they are; screens use `txTypeLabel`. */
export function describeTransactionType(type: string): string {
  return TYPE_LABELS[type] ?? type.charAt(0) + type.slice(1).toLowerCase();
}

/**
 * Display-time words for stored text (D-words: "Waiver Budget", never "FAB"). Transaction descriptions written by
 * older code say "for $17 FAB", "FAB adjustment" and the like; the stored rows and the CSV keep that text, and screens
 * show it through this map: "$17 FAB" → "$17 waiver budget", a sentence-leading "FAB" → "Waiver budget", any other
 * "FAB" / "FAAB" → "waiver budget". Words that merely contain the letters (FABRIC, FABULOUS) are left alone.
 */
export function budgetWords(text: string): string {
  if (!text) return text;
  return text.replace(/\bFA{1,2}B\b/g, (_m, offset: number, whole: string) => {
    const before = whole.slice(0, offset);
    const sentenceStart = /^\s*$/.test(before) || /[.!?:]\s*$/.test(before) || /\n\s*$/.test(before);
    return sentenceStart ? "Waiver budget" : "waiver budget";
  });
}

// The screens' words for each stored type: Title Case written by hand (a label face sets them in caps), never "FAB".
// The CSV keeps the stored words (describeTransactionType).
const TYPE_TITLES: Record<string, string> = {
  ADD: "Free-Agent Add",
  DROP: "Drop",
  WAIVER: "Waiver Claim",
  TRADE: "Trade",
  TRADE_HISTORY: "Trade (Imported)",
  AUCTION: "Auction",
  ROOKIE_DRAFT: "Rookie Draft",
  DRAFT: "Draft",
  KEEPER: "Keeper",
  IR: "Moved to IR",
  TAXI: "Moved to Taxi",
  ACTIVATE: "Activated",
  CONTRACT: "Contract",
  FAAB: "Waiver Budget Adjustment",
  COMMISSIONER: "Commissioner",
};

/** A transaction type as the log and the budget ledger show it, in Title Case: "Waiver Claim", "Waiver Budget
 *  Adjustment"; an unknown stored type reads as its words ("SOMETHING_NEW" → "Something New"). */
export function txTypeLabel(type: string): string {
  const known = TYPE_TITLES[type];
  if (known) return known;
  const words = type
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => (/^FA{1,2}B$/i.test(w) ? "Waiver Budget" : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
  return words || type;
}

// ───────── A log row's stored sentence (I-080) ─────────
// The Transaction Log row states the move once: the type, the player (position, NFL team), the bid / salary /
// dead-money chips, the contract years and a roster move ("Active → IR"). The stored sentence is printed only for
// what that line can't say: its extra clause, or the whole sentence for a commissioner action, a row with no player
// or any wording these patterns don't know (so nothing stored is ever hidden by accident).

const ROSTER_STATUS_WORDS: Record<string, string> = { ACTIVE: "Active", IR: "IR", TAXI: "Taxi" };

/** A stored roster status as words: "ACTIVE" → "Active", "IR" → "IR", "TAXI" → "Taxi"; unknown → Title Case. */
export function rosterStatusWord(status: string): string {
  return (
    ROSTER_STATUS_WORDS[status] ??
    status
      .split(/[_\s]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ")
  );
}

/** The roster move a row's details record (`{ from: "ACTIVE", to: "IR" }` → "Active → IR"), or null. */
export function txStatusMove(details: Record<string, unknown> | null | undefined): string | null {
  const from = typeof details?.from === "string" ? details.from : null;
  const to = typeof details?.to === "string" ? details.to : null;
  return from && to ? `${rosterStatusWord(from)} → ${rosterStatusWord(to)}` : null;
}

/** Roster-status enums inside a stored sentence as words: "…on Bell Ringers: ACTIVE → IR" → "…: Active → IR". */
export function statusWords(text: string): string {
  return text.replace(/\b(ACTIVE|IR|TAXI)(\s*→\s*)(ACTIVE|IR|TAXI)\b/g, (_m, a: string, arrow: string, b: string) => `${rosterStatusWord(a)}${arrow}${rosterStatusWord(b)}`);
}

/** The contract years a stored sentence names ("— $1, 1 yr", "— 3 yrs", "2 years left"), or null. */
export function txYears(description: string): number | null {
  const m = /(?:^|[\s,(—])(\d{1,2})[\s-]*(?:yrs?|years?)\b/i.exec(description);
  return m ? Number(m[1]) : null;
}

const capFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// sentences whose one extra clause is all the row lacks: the pattern → the note
const TX_EXTRA: [RegExp, (m: RegExpExecArray) => string][] = [
  // "Dropped X (WR MIA) for waiver claim on Y — $1 dead money" → "For waiver claim on Y"
  [/^Dropped [^()]+?(?: \([^()]*\))? (for waiver claim on [^—]+?|to make room for a trade)(?: — \$\d+ dead money)?$/, (m) => capFirst(m[1])],
  // "Drafted X (WR TEN) with pick 1.03 (autopick) — $15, 4 yrs · taxi squad" → "Pick 1.03 · autopick · taxi squad"
  [/^Drafted [^()]+ \([^()]*\) with pick (\S+)( \(autopick\))? — \$\d+, \d+ yrs?( · taxi squad)?$/, (m) => [`Pick ${m[1]}`, m[2] ? "autopick" : null, m[3] ? "taxi squad" : null].filter(Boolean).join(" · ")],
  // "Kept X (QB BAL) for 2027 — $5, 2 yrs (was $4)" → "For 2027 (was $4)"
  [/^Kept [^()]+?(?: \([^()]*\))? for (\d{4}) — \$\d+, \d+ yrs?(?: \((.+)\))?$/, (m) => `For ${m[1]}${m[2] ? ` (${m[2]})` : ""}`],
];

// sentences the row says in full: the verb, "Player (POS TEAM)", and only the money and years its chips show
const TX_PLAIN: RegExp[] = [
  /^Added [^()]+ \([^()]*\)(?: for \$\d+ (?:FAB|waiver budget))?(?: — \$\d+, \d+ yrs?)?$/,
  /^Dropped [^()]+ \([^()]*\)(?: — \$\d+ dead money)?$/,
  /^Dropped [A-Z][\w.'’-]*(?: [\w.'’-]+){0,3}$/,
  /^Claimed [^()]+ \([^()]*\)(?: off waivers)?(?: for \$\d+ (?:FAB|waiver budget))?(?: \(priority #\d+\))?(?: — \$\d+, \d+ yrs?)?$/,
  /^Won [^()]+ \([^()]*\) at auction for \$\d+(?: — \d+ yrs?)?$/,
  /^Drafted [^()]+ \([^()]*\) — rookie contract$/,
  /^Moved [^()]+(?: \([^()]*\))? to (?:IR|the taxi squad)$/,
  /^Activated [^()]+(?: \([^()]*\))? from IR$/,
  /^Promoted [^()]+(?: \([^()]*\))? from the taxi squad$/,
];

/**
 * What a stored transaction sentence adds to its structured log row (I-080): null when the row already says all of
 * it, the extra clause when only that is new ("For waiver claim on Puka Nacua", "Pick 1.03 · autopick"), else the
 * whole sentence (a commissioner action, a row with no player, any wording not known here), its roster-status enums
 * as words ("ACTIVE → IR" → "Active → IR"). Pass the result through budgetWords for the "FAB" words.
 */
export function txRowNote(row: { type: string; description: string; hasPlayer: boolean }): string | null {
  const d = row.description.trim();
  if (!d) return null;
  if (!row.hasPlayer || row.type === "COMMISSIONER") return statusWords(d);
  for (const [re, note] of TX_EXTRA) {
    const m = re.exec(d);
    if (m) return note(m);
  }
  return TX_PLAIN.some((re) => re.test(d)) ? null : statusWords(d);
}

// ───────── League trades (TradeRow, the Transactions KPI) ─────────

export type TradeAssetKind = "PLAYER" | "PICK" | "BUDGET";

export interface TradeLineAsset {
  kind: TradeAssetKind;
  /** short words kept whole on a line: "D. Example", "2027 2nd", "$10 budget" */
  label: string;
  salary?: number | null;
}

export interface TradeLineSide<A extends TradeLineAsset = TradeLineAsset> {
  team: { id: string; abbrev: string };
  receives: A[];
}

/** The viewer's side first (a two-team trade reads "Mine · Theirs"); otherwise the stored order. */
export function orderTradeSides<S extends TradeLineSide>(sides: readonly S[], myTeamId: string | null | undefined): S[] {
  if (!myTeamId) return [...sides];
  const i = sides.findIndex((s) => s.team.id === myTeamId);
  if (i <= 0) return [...sides];
  return [sides[i]!, ...sides.slice(0, i), ...sides.slice(i + 1)];
}

/** "AAA gets D. Example + 2027 2nd" (players, then picks, then budget; "nothing" for an empty side). */
export function tradeGetsText(side: TradeLineSide): string {
  const order: TradeAssetKind[] = ["PLAYER", "PICK", "BUDGET"];
  const items = [...side.receives].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map((a) => a.label);
  return `${side.team.abbrev} gets ${items.length ? items.join(" + ") : "nothing"}`;
}

/** The player whose photo leads a compact trade row: the highest salary moved (the first listed on a tie). */
export function tradeLeadAsset<A extends TradeLineAsset>(sides: readonly TradeLineSide<A>[]): A | null {
  let best: A | null = null;
  for (const s of sides) for (const a of s.receives) if (a.kind === "PLAYER" && (!best || (a.salary ?? 0) > (best.salary ?? 0))) best = a;
  return best;
}

/** A team as a compact trade row draws it (the logo disc and its words). */
export interface TradeRowTeam {
  id: string;
  name: string;
  abbrev: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  /**
   * the manager's first name shown before the team name ("Avery - Gridiron Gang", managerFirstName); null = none;
   * left out = the league map the app shell provides (<TeamName>)
   */
  manager?: string | null;
}

/** One asset on a compact trade row. `player` is set for PLAYER assets (the lead photo uses it). */
export interface TradeRowAsset extends TradeLineAsset {
  player?: { id: string; fullName: string; position: string; team: string | null; espnId?: string | null } | null;
}

/**
 * Everything a compact trade row shows (TradeRow, `@/components/trades/trade-row`). Plain data, safe to pass from a
 * server component: `date` is already formatted in the league time zone ("Oct 8"), `at` is the ISO time it sorts by.
 */
export interface TradeRowData {
  id: string;
  /** TradeStatus: COMPLETED · REVERSED · ACCEPTED (in league review) · … */
  status: string;
  date: string;
  at: string;
  season: number;
  week: number | null;
  sides: { team: TradeRowTeam; receives: TradeRowAsset[] }[];
}

/** "$10 budget" — a traded waiver-budget amount, as a trade line says it. */
export function budgetAssetLabel(amount: number | null | undefined): string {
  return `$${amount ?? 0} budget`;
}

export interface TradeKpis {
  completed: number;
  reversed: number;
  /** players that moved in completed trades */
  players: number;
  /** picks that moved in completed trades */
  picks: number;
}

/** The Transactions page's four numbers. Players and picks count completed trades only (a reversal sent them back). */
export function tradeKpis(trades: readonly { status: string; sides: readonly TradeLineSide[] }[]): TradeKpis {
  const done = trades.filter((t) => t.status === "COMPLETED");
  const assets = done.flatMap((t) => t.sides.flatMap((s) => s.receives));
  return {
    completed: done.length,
    reversed: trades.filter((t) => t.status === "REVERSED").length,
    players: assets.filter((a) => a.kind === "PLAYER").length,
    picks: assets.filter((a) => a.kind === "PICK").length,
  };
}

/** Badge tone per transaction type */
export function txTone(type: string): "green" | "red" | "brand" | "gold" | "purple" | "amber" | "neutral" {
  switch (type) {
    case "ADD":
    case "WAIVER":
      return "green";
    case "DROP":
      return "red";
    case "TRADE":
    case "TRADE_HISTORY":
      return "brand";
    case "AUCTION":
    case "ROOKIE_DRAFT":
    case "DRAFT":
      return "gold";
    case "KEEPER":
    case "CONTRACT":
      return "purple";
    case "COMMISSIONER":
    case "FAAB":
      return "amber";
    default:
      return "neutral";
  }
}

export interface GroupableTx {
  id: string;
  type: string;
  teamId: string | null;
  tradeId: string | null;
  playerId: string | null;
  createdAt: Date;
  details: unknown;
}

export interface TxEntry {
  kind: "trade" | "single";
  key: string;
  /** primary row first */
  rowIds: string[];
  tradeId: string | null;
  createdAt: Date;
}

function dropPlayerIdOf(details: unknown): string | null {
  if (details && typeof details === "object" && "dropPlayerId" in details) {
    const v = (details as { dropPlayerId?: unknown }).dropPlayerId;
    return typeof v === "string" ? v : null;
  }
  return null;
}

/**
 * Group raw transaction rows (any order) into log entries, newest first:
 *  • all TRADE rows of one trade → one entry
 *  • an ADD / WAIVER with the DROP made for it (same team, declared drop or within a second) → one entry
 */
export function groupTransactions<T extends GroupableTx>(rows: T[]): TxEntry[] {
  const sorted = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1));
  const used = new Set<string>();
  const drops = sorted.filter((r) => r.type === "DROP");
  const entries: TxEntry[] = [];
  const tradeEntry = new Map<string, TxEntry>();
  for (const r of sorted) {
    if (used.has(r.id)) continue;
    if (r.type === "TRADE" && r.tradeId) {
      const e = tradeEntry.get(r.tradeId);
      if (e) {
        e.rowIds.push(r.id);
        used.add(r.id);
        continue;
      }
      const ne: TxEntry = { kind: "trade", key: `trade:${r.tradeId}`, rowIds: [r.id], tradeId: r.tradeId, createdAt: r.createdAt };
      tradeEntry.set(r.tradeId, ne);
      entries.push(ne);
      used.add(r.id);
      continue;
    }
    const entry: TxEntry = { kind: "single", key: r.id, rowIds: [r.id], tradeId: null, createdAt: r.createdAt };
    used.add(r.id);
    if (r.type === "ADD" || r.type === "WAIVER") {
      const declared = dropPlayerIdOf(r.details);
      const pair = drops.find(
        (d) =>
          !used.has(d.id) &&
          d.teamId === r.teamId &&
          (declared ? d.playerId === declared && Math.abs(d.createdAt.getTime() - r.createdAt.getTime()) <= 120_000 : Math.abs(d.createdAt.getTime() - r.createdAt.getTime()) <= 1_500),
      );
      if (pair) {
        entry.rowIds.push(pair.id);
        used.add(pair.id);
      }
    } else if (r.type === "DROP") {
      // a drop listed before its add (same timestamp ordering) — attach to that add instead
      const add = sorted.find(
        (a) =>
          !used.has(a.id) &&
          (a.type === "ADD" || a.type === "WAIVER") &&
          a.teamId === r.teamId &&
          (dropPlayerIdOf(a.details) ? dropPlayerIdOf(a.details) === r.playerId && Math.abs(a.createdAt.getTime() - r.createdAt.getTime()) <= 120_000 : Math.abs(a.createdAt.getTime() - r.createdAt.getTime()) <= 1_500),
      );
      if (add) {
        entry.key = add.id;
        entry.rowIds = [add.id, r.id];
        used.add(add.id);
      }
    }
    entries.push(entry);
  }
  return entries;
}

type Cell = string | number | boolean | null | undefined;

/**
 * RFC 4180 CSV. Text cells that a spreadsheet would run as a formula (=, +, -, @, tab, CR at the start — e.g. a
 * team name typed by a manager) are prefixed with an apostrophe.
 */
export function toCsv(rows: Cell[][]): string {
  return rows
    .map((row) =>
      row
        .map((c) => {
          if (c === null || c === undefined) return "";
          let s = String(c);
          if (typeof c === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
          return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\r\n");
}
