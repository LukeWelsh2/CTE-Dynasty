// Old site's "Roster Overview, all teams" CSV → bundle roster rows (pure + client-safe). Tolerant of the export's quirks:
// a title row per team ("Owner- Team name Players"), a group-header row, a column-header row starting with "Pos",
// "Reserves" / "Injured" section rows, an "Active: … Total Salary: N" summary row, quoted cells, extra spaces and
// missing trailing columns. Columns are found by their header names (Players, Salary, Contract, Extended).
import { BUNDLE_LIMITS, type BundleRosterRow, type BundleTeam } from "@/lib/import/bundle";
import { nameWords, normalizeNflTeam } from "@/lib/import/names";
import { resolveOwnerName } from "@/lib/import/plan";

/** Split CSV text into rows of cells (RFC 4180 quotes; CRLF or LF). */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const PLAYER_CELL = /^\s*(.+?)\s+(QB|RB|WR|TE|K|DST|DEF|D\/ST|PK)\s*\|\s*([A-Za-z]{2,4})?\s*$/;
/** Longest player cell we read ("Name POS | TEAM" is far shorter); longer cells are skipped before the regex. */
const PLAYER_CELL_MAX = 200;

/** "Name POS | TEAM" → its parts, or null. Linear time whatever the input: long cells never reach the regex. */
export function parsePlayerCell(cell: string): { name: string; pos: string; team: string | null } | null {
  if (!cell || cell.length > PLAYER_CELL_MAX || !cell.includes("|")) return null;
  const m = PLAYER_CELL.exec(cell);
  return m ? { name: m[1]!.trim(), pos: m[2]!, team: m[3] ?? null } : null;
}

export type CsvParse =
  | { ok: true; rosters: Record<string, BundleRosterRow[]>; players: number; warnings: string[] }
  | { ok: false; error: string };

/** Longest team title row we read ("Owner- Team name Players" is far shorter); longer labels match no team. */
export const TITLE_MAX = 200;

/** Which team a roster title names: "Owner- Team name Players" → the team whose owner or name matches. Linear time:
 *  long labels are refused before any regex, and the "Players" suffix is cut without one. */
export function teamForTitle(title: string, teams: readonly Pick<BundleTeam, "key" | "ownerFirstName" | "teamName">[]): string | null {
  if (title.length > TITLE_MAX) return null;
  let t = title.trim();
  if (t.toLowerCase().endsWith("players")) t = t.slice(0, -"players".length).trim();
  const dash = t.indexOf("-");
  const owner = dash >= 0 ? t.slice(0, dash).trim() : "";
  const name = (dash >= 0 ? t.slice(dash + 1) : t).trim();
  const norm = (x: string) => nameWords(x).join(" ");
  const byName = teams.filter((x) => norm(x.teamName) === norm(name));
  if (byName.length === 1) return byName[0]!.key;
  if (owner) {
    const byOwner = resolveOwnerName(owner, teams);
    if (byOwner) return byOwner;
  }
  const byWhole = teams.filter((x) => norm(x.teamName) === norm(t));
  return byWhole.length === 1 ? byWhole[0]!.key : null;
}

export function parseRosterCsv(text: string, teams: readonly Pick<BundleTeam, "key" | "ownerFirstName" | "teamName">[]): CsvParse {
  const rows = csvRows(text);
  const out: Record<string, BundleRosterRow[]> = {};
  const totals: Record<string, number> = {};
  const warnings: string[] = [];
  let cur: string | null = null;
  let section: BundleRosterRow["section"] = "ACTIVE";
  let col = { players: 1, salary: 10, contract: 11, extended: 12 };
  let players = 0;
  for (const r of rows) {
    const cells = r.map((c) => c.trim());
    const nonEmpty = cells.filter(Boolean);
    if (!nonEmpty.length) continue;
    const first = cells[0] ?? "";
    if (nonEmpty.length === 1 && (cells.length <= 2 || first)) {
      const label = nonEmpty[0]!;
      // a real title / section label is short: a huge one-cell label is refused before any regex
      if (label.length > TITLE_MAX) return { ok: false, error: `The CSV has a roster for a team the file doesn't know: "${label.slice(0, 60)}".` };
      if (/^(reserves?|bench)$/i.test(label)) section = "BENCH";
      else if (/^(injured( reserve)?|ir)$/i.test(label)) section = "IR";
      else if (/^active\s*:/i.test(label)) {
        const m = /Total Salary:\s*\$?([\d.]+)/i.exec(label);
        if (cur && m) totals[cur] = Number(m[1]);
      } else {
        const key = teamForTitle(label, teams);
        if (!key) return { ok: false, error: `The CSV has a roster for a team the file doesn't know: "${label.slice(0, 60)}".` };
        cur = key;
        section = "ACTIVE";
        out[key] = [];
      }
      continue;
    }
    if (/^pos$/i.test(first)) {
      const find = (re: RegExp, d: number) => {
        const i = cells.findIndex((c) => re.test(c));
        return i >= 0 ? i : d;
      };
      col = { players: find(/^players?$/i, 1), salary: find(/^salary$/i, 10), contract: find(/^contract$/i, 11), extended: find(/^extended$/i, 12) };
      continue;
    }
    if (!first && !cells[col.players]) continue; // group-header row ("Schedule", "Odds", …)
    const m = parsePlayerCell(cells[col.players] ?? "");
    if (!m) continue;
    if (!cur) return { ok: false, error: "The CSV lists players before any team title row." };
    if (out[cur]!.length >= BUNDLE_LIMITS.rosterRows) return { ok: false, error: `A roster in the CSV has more than ${BUNDLE_LIMITS.rosterRows} players.` };
    const salary = Number((cells[col.salary] ?? "").replace(/[$,]/g, "")) || 0;
    const years = Number(cells[col.contract] ?? "");
    const pos = m.pos.toUpperCase();
    out[cur]!.push({
      cbsName: m.name,
      pos: pos === "D/ST" || pos === "DEF" ? "DST" : pos,
      nflTeam: normalizeNflTeam(m.team),
      section,
      slot: section === "ACTIVE" ? (first || m.pos).slice(0, BUNDLE_LIMITS.text) : section,
      salary,
      contractYears: Number.isFinite(years) && years > 0 ? Math.round(years) : null,
      extended: /^y(es)?$/i.test(cells[col.extended] ?? ""),
    });
    players++;
  }
  if (!players) return { ok: false, error: "No players found: is this the Roster Overview (all teams) CSV?" };
  for (const [k, total] of Object.entries(totals)) {
    const sum = (out[k] ?? []).reduce((a, r) => a + r.salary, 0);
    if (Math.abs(sum - total) > 0.01) warnings.push(`One roster's salaries add up to $${sum}, but its CSV total says $${total}.`);
  }
  return { ok: true, rosters: out, players, warnings };
}
