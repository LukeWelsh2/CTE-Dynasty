// The League hub's pure value helpers (no React, no database): the header lines, the To Do chips, the slot-B choice,
// the button cards' trailing values and the unread-count arithmetic the live cards share with the top bar.
// tests/league-hub.test.ts pins them with invented fixtures.
import type { Marker } from "@/lib/sim/clinch";
import { pctText } from "@/lib/playoffs/odds-format";
import { roundHeading } from "@/lib/playoffs/structure";
import { seasonLine } from "@/lib/ui/words";
import { fmtMoney, ordinal, record } from "@/lib/utils";

/** "1 trade" / "3 trades". */
export function countWords(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

// ───────── Header ─────────

export interface HubHeaderInput {
  season: number;
  phase: string;
  week: number;
  /** settings.general.firstWeek (default 1): a REGULAR week before it reads "Season starts Week N" */
  firstWeek?: number;
  /** settings.general.firstWeek + regularSeasonWeeks − 1 */
  lastRegularWeek: number;
  /** settings.playoffs.startWeek (0 / no playoff teams: the league has no playoffs) */
  playoffStartWeek: number;
  playoffTeams: number;
  /** the playoff round the week belongs to ("Quarterfinals"), null outside the playoffs */
  roundName: string | null;
  /** the viewer's team, or null (a teamless commissioner or member) */
  team: {
    name: string;
    abbrev: string;
    /** standings place; null before any game is played */
    rank: number | null;
    wins: number;
    losses: number;
    ties: number;
  } | null;
  /** the latest playoff odds for the viewer's team (null when none were run) */
  odds: { marker: Marker | null; playoffPct: number | null; champPct: number | null } | null;
  teamCount: number;
}

export interface HubHeaderLines {
  /** the kicker above the league name: seasonLine()'s hub form, without the week (This Week says it): "Playoffs start
   *  Week 15" / "Last regular-season week · Playoffs start Week 15" / "Playoffs · Semifinals" / "Offseason · 2026" */
  season: string;
  /** the same for narrow screens ("Last regular week · Playoffs Week 15", "Semifinals") */
  seasonShort: string;
  /** "Team Name · 6th · 86% playoffs" / "… · Clinched a bye" / "… · Eliminated"; no team: "12 teams · No team of your own".
   *  The hub header no longer shows it (my place is the Playoff Race's YOU row, R00); kept for the loaders' callers. */
  team: string;
  /** under 375px wide: the abbreviation instead of the name */
  teamShort: string;
}

const PHASE_WORDS: Record<string, string> = {
  PRESEASON: "Preseason",
  REGULAR: "Regular Season",
  PLAYOFFS: "Playoffs",
  OFFSEASON: "Offseason",
  KEEPER: "Keeper Window",
};

/** The phase as a Title Case value ("Keeper Window"; League Info's Phase row). Sentences use seasonLine(). */
export function phaseWords(phase: string): string {
  return PHASE_WORDS[phase] ?? phase.charAt(0) + phase.slice(1).toLowerCase();
}

/** The playoff round a week belongs to ("Quarterfinals"), from the bracket's round weeks; null outside them. */
export function playoffRoundName(roundWeeks: readonly (readonly number[])[], week: number): string | null {
  const i = roundWeeks.findIndex((w) => w.includes(week));
  return i < 0 ? null : roundHeading(i + 1, roundWeeks.length);
}

/** The tail of the team line: a clinch / elimination word, else the playoff (or, in the playoffs, title) chance. */
export function hubTeamStatus(phase: string, odds: HubHeaderInput["odds"], record: string): string {
  if (odds?.marker === "e") return "Eliminated";
  if (phase === "PLAYOFFS") {
    if (odds?.champPct != null && odds.champPct > 0) return `${pctText(odds.champPct)} title`;
    return record;
  }
  if (odds?.marker === "z") return "Clinched a bye";
  if (odds?.marker === "y") return "Clinched division";
  if (odds?.marker === "x") return "Clinched playoffs";
  if (odds?.playoffPct != null) return `${pctText(odds.playoffPct)} playoffs`;
  return record;
}

/** The hub header's lines: the season kicker (seasonLine()'s hub form, full and short) and the team line. */
export function hubHeaderLines(i: HubHeaderInput): HubHeaderLines {
  const line = {
    season: i.season,
    phase: i.phase,
    week: i.week,
    firstWeek: i.firstWeek,
    lastRegularWeek: i.lastRegularWeek,
    playoffStartWeek: i.playoffStartWeek,
    playoffTeams: i.playoffTeams,
    roundName: i.roundName,
  };
  const season = seasonLine(line, "hub");
  const seasonShort = seasonLine(line, "hub", "short");
  if (!i.team) {
    const t = `${countWords(i.teamCount, "team")} · No team of your own`;
    return { season, seasonShort, team: t, teamShort: countWords(i.teamCount, "team") };
  }
  const rec = record(i.team.wins, i.team.losses, i.team.ties);
  const parts = [i.team.rank ? ordinal(i.team.rank) : null, hubTeamStatus(i.phase, i.odds, rec)].filter((x): x is string => !!x);
  // the record repeats nothing: "6th · 6–5" only when there is no chance to show
  const tail = parts.join(" · ");
  return { season, seasonShort, team: `${i.team.name} · ${tail}`, teamShort: `${i.team.abbrev} · ${tail}` };
}

// ───────── To Do chips ─────────

export interface TodoChip {
  key: string;
  label: string;
  href: string;
  /** 0 = a live dot instead of a number (a draft under way) */
  count: number;
  tone: "brand" | "gold" | "red" | "green";
}

export interface TodoInput {
  drafts: { type: string; status: string; name: string }[];
  /** trade offers waiting on my answer */
  offers: number;
  /** league trade votes I have not cast */
  tradeVotes: number;
  /** accepted trades waiting on the commissioner (counted only for a commissioner) */
  approvals: number;
  isCommish: boolean;
  /** my pending waiver claims */
  claims: number;
  /** open rule votes I have not cast */
  ruleVotes: number;
}

const draftHref = (type: string) => (type === "AUCTION" ? "/draft/auction" : type === "ROOKIE" ? "/draft/rookie" : "/draft");

/**
 * The hub's To Do chips, most urgent first: a live or paused draft, trade offers, trade votes, approvals
 * (commissioner), pending claims, rule votes. Empty counts drop out; an empty list hides the row.
 */
export function todoChips(i: TodoInput): TodoChip[] {
  const out: TodoChip[] = [];
  for (const d of i.drafts) {
    if (d.status !== "LIVE" && d.status !== "PAUSED") continue;
    out.push({ key: `draft-${d.type}-${d.name}`, label: d.status === "LIVE" ? `${d.name} Is Live` : `${d.name} Paused`, href: draftHref(d.type), count: 0, tone: "red" });
  }
  if (i.offers > 0) out.push({ key: "offers", label: i.offers === 1 ? "Trade Offer" : "Trade Offers", href: "/trades", count: i.offers, tone: "gold" });
  if (i.tradeVotes > 0) out.push({ key: "trade-votes", label: i.tradeVotes === 1 ? "Trade Vote" : "Trade Votes", href: "/trades", count: i.tradeVotes, tone: "brand" });
  if (i.isCommish && i.approvals > 0) out.push({ key: "commish-trades", label: i.approvals === 1 ? "Trade to Approve" : "Trades to Approve", href: "/commissioner/trades", count: i.approvals, tone: "gold" });
  if (i.claims > 0) out.push({ key: "claims", label: i.claims === 1 ? "Pending Claim" : "Pending Claims", href: "/waivers", count: i.claims, tone: "green" });
  if (i.ruleVotes > 0) out.push({ key: "rules", label: i.ruleVotes === 1 ? "Rule Vote" : "Rule Votes", href: "/rules/suggestions", count: i.ruleVotes, tone: "brand" });
  return out;
}

// ───────── Slot B (the playoff module) ─────────

export type SlotB = "none" | "race" | "bracket";

/**
 * What sits under the button cards: nothing without playoffs; the Playoff Race (plus the title odds tiles) until the
 * bracket is seeded; the bracket preview (odds or results tiles) once the playoffs have started.
 */
export function slotBChoice(i: { playoffTeams: number; teamCount: number; playoffsStarted: boolean }): SlotB {
  if (i.playoffTeams <= 0 || i.teamCount < 2) return "none";
  return i.playoffsStarted ? "bracket" : "race";
}

/** The Playoff Bracket card shows once the league has a bracket to show (playoffs configured, two teams or more). */
export function bracketCardShown(i: { playoffTeams: number; hasPreview: boolean }): boolean {
  return i.playoffTeams > 0 && i.hasPreview;
}

// ───────── Button card values ─────────

/**
 * Schedule: only this week's opponent, "vs ABC" / "at ABC" / "Bye" (I-095: the week is This Week's, the phase the
 * kicker's). Empty outside the season or without a game this week. (`week` is kept for the loader's call.)
 */
export function scheduleValue(i: { week: number; phase: string; opponent: { abbrev: string; home: boolean } | null; bye?: boolean }): { text: string; short: string } {
  if (i.phase !== "REGULAR" && i.phase !== "PLAYOFFS") return { text: "", short: "" };
  const text = i.opponent ? `${i.opponent.home ? "vs" : "at"} ${i.opponent.abbrev}` : i.bye ? "Bye" : "";
  return { text, short: text };
}

/**
 * Standings: a league-level value (I-095; my place is the Playoff Race's YOU row): "4 of 6 clinched" once a playoff
 * spot is clinched, else the leader, "Leader: ABC 9–2". Null without a table (or without anything to say).
 */
export function standingsLeagueValue(i: {
  clinched: number;
  playoffTeams: number;
  leader: { abbrev: string; wins: number; losses: number; ties: number } | null;
}): string | null {
  if (i.playoffTeams > 0 && i.clinched > 0) return `${Math.min(i.clinched, i.playoffTeams)} of ${i.playoffTeams} clinched`;
  return i.leader ? `Leader: ${i.leader.abbrev} ${record(i.leader.wins, i.leader.losses, i.leader.ties)}` : null;
}

export interface WaiverCard {
  title: string;
  href: string;
  text: string;
  short: string;
}

/**
 * Waivers: "Waiver Order" → /waivers#order with "You: 3rd · $87" when the order matters (rolling / reverse-standings
 * priority, or a Waiver Budget that breaks ties by priority); otherwise "Waivers" → /waivers with the budget left.
 */
export function waiverCard(i: { orderRelevant: boolean; priority: number | null; budget: number | null }): WaiverCard {
  const parts = [i.orderRelevant && i.priority ? `You: ${ordinal(i.priority)}` : null, i.budget != null ? fmtMoney(i.budget) : null].filter((x): x is string => !!x);
  return {
    title: i.orderRelevant ? "Waiver Order" : "Waivers",
    href: i.orderRelevant ? "/waivers#order" : "/waivers",
    text: parts.join(" · "),
    short: parts[0] ?? "",
  };
}

const SCORING_WORDS: Record<string, string> = { PPR: "PPR", HALF_PPR: "Half PPR", STANDARD: "Standard", CUSTOM: "Custom Scoring" };

/** Rules: "PPR · $300 cap" (scoring preset, then the salary cap or "No cap"). */
export function rulesValue(i: { preset: string; capEnabled: boolean; cap: number }): string {
  const scoring = SCORING_WORDS[i.preset] ?? i.preset;
  return `${scoring} · ${i.capEnabled ? `${fmtMoney(i.cap)} cap` : "No cap"}`;
}

/** A payout place as a key-tile label: short places as they are, a points prize "Most Points", else the first word. */
export function payoutTileLabel(place: string): string {
  if (place.length <= 12) return place;
  if (/points/i.test(place)) return "Most Points";
  return place.split(/\s+/)[0] ?? place;
}

// ───────── Live unread counts ─────────

/** The detail of the window "cte:notifications-read" event (S3-E's inbox; the bell adds `source: "bell"`). */
export interface NotificationsReadDetail {
  ids: string[] | "all";
  /** the rows' new state */
  unread: boolean;
  source?: string;
}

/** An unread count after a read-state change: "all" read → 0; rows marked read / unread move it by their number. */
export function unreadAfter(count: number, d: NotificationsReadDetail): number {
  if (d.ids === "all") return d.unread ? count : 0;
  return Math.max(0, count + (d.unread ? d.ids.length : -d.ids.length));
}
