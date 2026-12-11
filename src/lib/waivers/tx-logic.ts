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

/** A transaction type as the log shows it ("Waiver claim", "Waiver budget adjustment"). */
export function txTypeLabel(type: string): string {
  return budgetWords(describeTransactionType(type));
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
