// Player card (Stage 4, S4-F) data shapes: what @/lib/players/profile loads (server) and the card renders (client).
// The head (band, action pill, compact title) comes with every load; each tab's body loads lazily from
// GET /api/players/[id]/card?tab=<tab> (the sheet) or with the page (/players/[id]?tab=<tab>).
import type { OwnerWord } from "@/lib/players/logic";
import type { CardTab, RankTone } from "./logic";

export interface CardGame {
  week: number;
  /** "vs NO" / "@ WAS" */
  label: string;
  opp: string;
  home: boolean;
  kickoff: string;
  /** "Sun 1:00 PM" in the league time zone */
  kickoffLabel: string;
  /** "Sun, Dec 13 · 1:00 PM" */
  kickoffLong: string;
  state: "pre" | "in" | "post";
  /** live clock ("Q3 8:17") or "Final" */
  statusDetail: string | null;
  /** "W 24–20" / "L 20–22" (an en dash), null before kickoff */
  result: string | null;
  /** this team's score and the opponent's (live and final) */
  score: { us: number; them: number } | null;
  venue: string | null;
  /** TV network (only inside an NFL game's details) */
  broadcast: string | null;
}

export interface CardOwner {
  teamId: string;
  name: string;
  /** the manager's first name shown before the team name ("Avery - Gridiron Gang"); null: none */
  manager: string | null;
  abbrev: string;
  isMine: boolean;
  /** "Starting at Flex" / "On the Bench" / "On Injured Reserve" / "On the Taxi Squad" */
  slotWords: string;
  salary: number;
  contractYears: number;
  /** the last season of the contract */
  thru: number;
  status: string;
  acquiredVia: string;
  acquiredAt: string;
  isRookieContract: boolean;
  isFranchiseTagged: boolean;
}

/** One action in the glass pill; a refused one stays, dimmed, and says why on tap. */
export interface PillAction {
  ok: boolean;
  reason: string | null;
}

export interface CardHead {
  season: number;
  week: number;
  tz: string;
  player: {
    id: string;
    fullName: string;
    firstName: string;
    lastName: string;
    /** "J. Player"; a defense keeps its full name */
    shortName: string;
    /** the position as the app shows it (DEF for a team defense) */
    pos: string;
    team: string | null;
    /** "Cincinnati Bengals" / "Free Agent" */
    teamName: string;
    /** "Cincinnati" */
    city: string | null;
    number: number | null;
    isDef: boolean;
    espnId: string | null;
  };
  owner: CardOwner | null;
  /** a free agent's words: "Free agent", "Waivers · Clears Sat", "Locked" */
  ownerWord: OwnerWord;
  injury: {
    status: string | null;
    /** the short letter state the roster rows use */
    bodyPart: string | null;
    note: string | null;
    returnDate: string | null;
    updatedAt: string | null;
    practice: string | null;
  };
  byeWeek: number | null;
  thisWeek: {
    week: number;
    game: CardGame | null;
    bye: boolean;
    proj: number | null;
    pts: number | null;
  };
  /** the viewer's buttons; `kind` picks the pill (mine: Move · Trade · Drop; fa: Add or Claim · Watch; other: Trade · Watch) */
  actions: {
    kind: "mine" | "fa" | "other" | "none";
    move: PillAction;
    drop: PillAction;
    trade: PillAction & { href: string };
    acquire: PillAction & { mode: "add" | "claim" | "blocked" | null; pendingClaim: { id: string; bid: number } | null };
    watched: boolean;
    /** the viewer manages a team in this league */
    hasTeam: boolean;
  };
  /** the scrolled title's state (compactTitle) */
  reserve: "IR" | "TAXI" | null;
}

// ───────────────────────────── Overview ─────────────────────────────

export interface InjuryHistoryRow {
  id: string;
  status: string;
  bodyPart: string | null;
  comment: string | null;
  reportedAt: string;
  returnDate: string | null;
}

export interface MatchupLines {
  /** the player's team's spread and the opponent's */
  spread: [string, string];
  total: string;
  moneyline: [string, string] | null;
  /** implied team points ("30.3") */
  implied: [string, string] | null;
}

export interface CardMatchup {
  week: number;
  bye: boolean;
  game: CardGame | null;
  /** the opponent's NFL record ("8–5") */
  oppRecord: string | null;
  proj: number | null;
  pts: number | null;
  oprk: { rank: number; of: number; perGame: number; tone: RankTone; words: string; allowed: string } | null;
  lines: MatchupLines | null;
  /** abbreviations for the lines table: [mine, theirs] */
  teams: [string, string] | null;
}

export interface ChartBar {
  week: number;
  pts: number | null;
  proj: number | null;
  /** a fantasy playoff week */
  playoff: boolean;
  /** "@ WAS" / "vs NO" / "Bye" */
  opp: string | null;
}

export interface StatCell {
  key: string;
  short: string;
  label: string;
}

export interface StatsRowData {
  label: string;
  pts: number | null;
  values: (number | null)[];
  /** a projection row (muted) */
  proj?: boolean;
}

export interface NewsLite {
  id: string;
  headline: string;
  summary: string | null;
  body: string | null;
  analysis: string | null;
  url: string | null;
  publishedAt: string;
  /** "2h ago" / "Dec 3" in the league time zone, written on the server so the first client render matches */
  ago: string;
  /** the story is about this player (else it only mentions him) */
  about: boolean;
  players: { id: string; name: string }[];
}

export interface CardOverview {
  kpi: { seasonPts: number; perGame: number | null; games: number; rank: { rank: number; of: number } | null; rankText: string };
  started: { label: string; n: number; m: number } | null;
  injuryHistory: InjuryHistoryRow[];
  matchup: CardMatchup;
  chart: { bars: ChartBar[]; playoffFrom: number | null; currentWeek: number };
  table: { cols: StatCell[]; rows: StatsRowData[] };
  news: NewsLite[];
  newsTotal: number;
  contract: { salary: number; years: number; thru: number; deadNow: number; deadTotal: number; words: string } | null;
  bio: {
    height: string;
    weight: string;
    age: string;
    exp: string;
    college: string | null;
    born: string | null;
    since: string | null;
    depth: string | null;
    status: string | null;
  };
  /** a team defense's tiles */
  defense: { record: string; scored: string; allowed: string; bye: string } | null;
  scoringNote: string;
  upcoming: { week: number; label: string; kickoffLabel: string | null; bye: boolean; proj: number | null }[];
}

// ───────────────────────────── Game Log ─────────────────────────────

export interface LogRow {
  week: number;
  /** "@ WAS" / "vs NO"; null = no game found */
  opp: string | null;
  /** "L 20–22" */
  result: string | null;
  state: "pre" | "in" | "post" | null;
  bye: boolean;
  played: boolean;
  kickoffLabel: string | null;
  statusDetail: string | null;
  /** "21/30 · 245 yds · 2 TD" */
  line: string;
  pts: number | null;
  proj: number | null;
  box: { key: string; label: string; value: string }[];
  breakdown: { label: string; pts: number }[];
  /** started for its fantasy team that week (owned players) */
  started: boolean | null;
  /** the opponent's rank against the position (1 = toughest) */
  oprk: { rank: number; of: number; tone: RankTone; words: string } | null;
  /** the opponent's NFL team (logo) */
  oppTeam: string | null;
}

export interface CardLog {
  thisWeek: LogRow | null;
  coming: LogRow[];
  playoffs: { round: string; weeks: number[]; rows: LogRow[] }[];
  played: LogRow[];
  totals: { pts: number; games: number; avg: number | null };
  cols: StatCell[];
}

// ───────────────────────────── News ─────────────────────────────

export interface CardNews {
  about: NewsLite[];
  mentions: NewsLite[];
  injuryHistory: InjuryHistoryRow[];
}

// ───────────────────────────── Stats ─────────────────────────────

export interface CardStats {
  table: CardOverview["table"];
  ranks: { label: string; value: string; sub: string }[];
  season: { group: string; rows: { key: string; label: string; total: number; perGame: number | null }[] }[];
  /** "Last 3 Games · 29.9 a game", "Home · 30.6 a game · 4 games", best and lowest game */
  splitList: { label: string; value: string }[];
  splits: { cols: StatCell[]; rows: StatsRowData[] };
  /** "Among QBs" */
  among: string;
  weeks: { cols: StatCell[]; rows: (StatsRowData & { opp: string | null })[] };
  projections: {
    cols: StatCell[];
    rows: { week: number; opp: string | null; bye: boolean; kickoffLabel: string | null; pts: number | null; values: (number | null)[]; inSeason: boolean }[];
    rosTotal: number;
    rosFrom: number;
    rosTo: number;
  };
}

// ───────────────────────────── Contract ─────────────────────────────

export interface CardContract {
  owner: CardOwner | null;
  salary: number | null;
  years: number | null;
  endsAfter: number | null;
  chips: string[];
  dead: { rows: { season: number; amount: number }[]; total: number; capNow: number | null; capAfter: number | null; words: string } | null;
  pendingClaim: { bid: number; processAt: string | null } | null;
  history: {
    key: string;
    at: string;
    week: number;
    type: string;
    typeLabel: string;
    team: { id: string; name: string } | null;
    /** plain text; a trade row also carries `trade` (its teams), which the card renders with TeamName */
    description: string;
    trade?: { from: { id: string; name: string }; to: { id: string; name: string }; reversed: boolean };
    tradeId: string | null;
    salary: number | null;
    budget: number | null;
  }[];
  leagueName: string;
}

export type CardTabData =
  | { tab: "overview"; data: CardOverview }
  | { tab: "log"; data: CardLog }
  | { tab: "news"; data: CardNews }
  | { tab: "stats"; data: CardStats }
  | { tab: "contract"; data: CardContract };

export interface CardPayload {
  head: CardHead;
  tab: CardTabData;
}

export type { CardTab };
