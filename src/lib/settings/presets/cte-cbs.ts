// "CTE (CBS rules)" settings preset: every rule of the league's CBS settings and constitution that the app can
// apply, as a patch over DEFAULT_SETTINGS (resolveSettings deep-merges it: arrays replace, maps merge key by key, a
// `null` map entry is a tombstone that removes a default entry such as the TE reception premium). League data only:
// no people, teams or league credentials. Apply with ctePresetSettings() and store withTombstones(...).
//
// Not expressible in settings (handled by the commissioner or listed as custom rules in niche.custom):
//  - extension prices (+$4 / +$12 / +$24 / +$40 for 1-4 years once the original contract is up): extensions are
//    turned off for self-service and recorded by a commissioner;
//  - franchise tag only after an extension is up; removing a tag means a release;
//  - $0 waiver pickups must be released before keepers are due;
//  - at most 5 rule proposals a year, due the first Sunday in May; lineup / core scoring can't be voted on;
//  - the constitution's playoff tiebreaker (total TDs, offensive TDs, defensive TDs, …): the higher seed advances
//    unless a commissioner adjusts the score (CBS: "broken by the commissioner");
//  - kicking: special-teams one-point safeties and fumble-recovery two-point conversions have no stat and score 0;
//  - "illegal rosters score zero": the app counts IR players toward position limits (CBS doesn't), so the preset
//    blocks illegal moves instead of zeroing a week's score.
//
// Scoring notes (CBS wording in quotes):
//  - "0+ PaYds / RuYds / ReYds": passing, rushing and receiving yards count from zero, so a game below 0 yards scores
//    0 for that stat (scoring.countFromZero); every other stat scores negative values as they are;
//  - "DFR Defensive/ST Fumble Recovered (ID/DT/DST) 2 points": the stat feed keeps the team's special-teams
//    recoveries (def_st_fum_rec) apart from its defensive ones (fum_rec), so both score 2;
//  - missed field goals: -3 from 0-19 yards, -2 from 20-29, -1 from 30-45, 0 from 46+. Exact kick distances come from
//    the NFL play-by-play (fgmiss_at_<yards> on the stat line, scoring.missedFieldGoalsByDistance); the per-stat
//    fgmiss_* bucket rules are the fallback when it is unavailable (projections, or a game the play-by-play doesn't
//    account for), and there a 46-49 yard miss scores -1 like the rest of the 40-49 bucket.
//
// Commissioner steps every offseason (dates change each year, so the preset leaves them unset):
//  - set keepers.deadline and salaryCap.complianceDate to the keeper deadline (7 days before the auction). Until
//    complianceDate is set the "hard before the auction" cap only warns in the offseason; the commissioner
//    dashboard's Deadlines panel lists it as "Not set" until then (commissioner/deadlines.ts).
import { DEFAULT_SETTINGS, deepMerge, resolveSettings, type LeagueSettings } from "@/lib/settings/schema";

/** A settings patch: any subset of LeagueSettings; null removes a default map entry (tombstone). */
export type SettingsPatch = { [K in keyof LeagueSettings]?: Patch<LeagueSettings[K]> };
type Patch<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Patch<T[K]> | null } : T;

export const CTE_CBS_PRESET_ID = "CTE_CBS";
export const CTE_CBS_PRESET_LABEL = "CTE rules";

export const CTE_CBS_RULES = {
  general: {
    leagueName: "The CTE Dynasty",
    shortName: "CTE",
    leagueType: "DYNASTY",
    teamCount: 16,
    // two conferences of two 4-team divisions (realigned every 3 seasons: edit names / members, keep the ids)
    // placeholder names: an import takes the real divisions and conferences from the league file
    divisions: [
      { id: "div-a", name: "Division A" },
      { id: "div-b", name: "Division B" },
      { id: "div-c", name: "Division C" },
      { id: "div-d", name: "Division D" },
    ],
    conferences: [
      { id: "north", name: "North", divisionIds: ["div-a", "div-b"] },
      { id: "south", name: "South", divisionIds: ["div-c", "div-d"] },
    ],
    timezone: "America/New_York",
    regularSeasonWeeks: 14,
    firstWeek: 1,
    leagueDues: 110,
    platformFeePerTeam: 10,
    payouts: [
      { place: "1st place", amount: 600, award: "FINISH_1" },
      { place: "2nd place", amount: 400, award: "FINISH_2" },
      { place: "3rd place", amount: 250, award: "FINISH_3" },
      { place: "4th place", amount: 100, award: "FINISH_4" },
      { place: "Best regular-season record", amount: 150, award: "BEST_RECORD" },
      { place: "Best record, other conference", amount: 100, award: "BEST_RECORD_OTHER_CONFERENCE" },
    ],
    championTrophyName: "The CTE Dynasty Trophy",
  },
  roster: {
    // QB, RB, WR, WR, TE, FLEX (RB/WR/TE), K, DST
    slots: [
      { key: "QB", label: "QB", count: 1, eligible: ["QB"] },
      { key: "RB", label: "RB", count: 1, eligible: ["RB"] },
      { key: "WR", label: "WR", count: 2, eligible: ["WR"] },
      { key: "TE", label: "TE", count: 1, eligible: ["TE"] },
      { key: "FLEX", label: "FLEX", count: 1, eligible: ["RB", "WR", "TE"] },
      { key: "K", label: "K", count: 1, eligible: ["K"] },
      { key: "DEF", label: "DST", count: 1, eligible: ["DEF"] },
    ],
    benchSize: 12,
    maxActiveRoster: 20, // 8 starters + 12 bench; IR is extra
    minActiveRoster: 0,
    offseasonMaxActiveRoster: null,
    irSlots: 1,
    irRequireInjuryStatus: true,
    irEligibleStatuses: ["IR", "PUP"],
    irCountsAgainstCap: true,
    irAllowInOffseason: false, // the IR spot must be empty from the keeper deadline through the auction
    irActivationPolicy: "BLOCK_MOVES",
    taxiSlots: 0,
    // all six keys: maps merge key by key, so a missing one would keep the default
    positionLimits: {
      QB: { min: 0, max: 4 },
      RB: { min: 0, max: null },
      WR: { min: 0, max: null },
      TE: { min: 0, max: null },
      K: { min: 0, max: 2 },
      DEF: { min: 0, max: 2 },
    },
    idpEnabled: false,
    allowEmptyStarterSlots: true,
    illegalRosterPolicy: "BLOCK_MOVES",
  },
  scoring: {
    preset: "CUSTOM",
    decimals: 2,
    roundToDecimals: true,
    negativePointsFloor: null,
    rules: {
      // passing
      pass_yd: 0.05,
      pass_td: 4,
      pass_int: -2,
      pass_2pt: 2,
      // rushing / receiving (non-PPR)
      rush_yd: 0.1,
      rush_td: 6,
      rush_2pt: 2,
      rec: 0,
      rec_yd: 0.1,
      rec_td: 6,
      rec_2pt: 2,
      // misc offense: fumbles lost (incl. special teams) -2; no individual return / recovery TD line on CBS
      fum: 0,
      fum_lost: -2,
      fum_rec_td: 0,
      st_td: 0,
      // kicking: 3 per FG + 0.1 per yard past 30 (capped at +2 by fieldGoalYardBonusMax); misses by distance (these
      // buckets apply only without exact distances: see missedFieldGoalsByDistance)
      fgm: 3,
      fgm_yds_over_30: 0.1,
      fgmiss: 0,
      fgmiss_0_19: -3,
      fgmiss_20_29: -2,
      fgmiss_30_39: -1,
      fgmiss_40_49: -1,
      fgmiss_50p: 0,
      fg_blkd: 0,
      xpm: 1,
      xpmiss: -1,
      xp_blkd: 0,
      // team defense / special teams
      sack: 1,
      int: 2,
      fum_rec: 2,
      def_st_fum_rec: 2,
      def_td: 6,
      def_st_td: 6,
      safe: 2,
      blk_kick: 1,
      def_2pt: 2,
      ff: 0,
      // no individual defensive players on CBS: every IDP rule off (rules merge key by key, so the defaults' IDP
      // values would otherwise stay in the rulebook and the scoring editor)
      idp_tkl_solo: 0,
      idp_tkl_ast: 0,
      idp_tkl_loss: 0,
      idp_sack: 0,
      idp_qb_hit: 0,
      idp_int: 0,
      idp_ff: 0,
      idp_fum_rec: 0,
      idp_pass_def: 0,
      idp_def_td: 0,
      idp_safe: 0,
      idp_blk_kick: 0,
    },
    positionOverrides: { TE: null },
    bonuses: [],
    longTdBonuses: [],
    useFieldGoalDistance: false,
    fieldGoalsByDistance: [],
    fieldGoalYardBonusMax: 2,
    // "0+ PaYds / RuYds / ReYds": a game below 0 yards scores 0 for that stat
    countFromZero: ["pass_yd", "rush_yd", "rec_yd"],
    // exact miss distances (46+ matches no range: 0)
    missedFieldGoalsByDistance: [
      { min: 0, max: 19, points: -3 },
      { min: 20, max: 29, points: -2 },
      { min: 30, max: 45, points: -1 },
    ],
    // points against the DST (DSTPA)
    pointsAllowedTiers: [
      { max: 0, points: 10 },
      { max: 6, points: 8 },
      { max: 13, points: 5 },
      { max: 20, points: 2 },
      { max: 27, points: -1 },
      { max: 34, points: -3 },
      { max: 999, points: -5 },
    ],
    yardsAllowedTiers: [],
  },
  lineup: {
    lockType: "PER_GAME",
    lockOffsetMinutes: 5,
    benchPointsTiebreaker: false,
  },
  matchups: {
    format: "H2H",
    allowTies: true,
    tiebreaker: "NONE",
    scheduleType: "MANUAL",
    divisionGamesTwice: true,
    divisionGamesLate: true,
  },
  standings: {
    // win %, head-to-head, division record (same division only), total points
    tiebreakers: ["H2H", "DIVISION_RECORD", "POINTS_FOR"],
    divisionTiebreakers: ["H2H", "DIVISION_RECORD", "POINTS_FOR"],
    divisionRecordSameDivisionOnly: true,
    divisionWinnersTopSeeds: true,
    playoffMatchupTiebreakers: ["HIGHER_SEED"],
    // consolation seeding / rookie order ties: fewer points for picks first
    draftOrderTiebreakers: ["POINTS_FOR", "COIN_FLIP"],
  },
  playoffs: {
    teams: 8,
    startWeek: 15,
    weeksPerRound: 1,
    championshipWeeks: 1,
    byes: 0,
    reseed: false,
    seeding: "CONFERENCE",
    divisionWinnersQualify: true,
    wildcardsByPoints: 0,
    thirdPlaceGame: true,
    consolationBracket: true,
    toiletBowl: false,
    placementGames: ["FIFTH", "SEVENTH"],
    consolationStakes: "ROOKIE_PICK",
    rookiePickBrackets: true,
    rookieBracketWinnerBestPick: true,
    manualSeedingAllowed: true,
    lockRostersInPlayoffs: false,
  },
  salaryCap: {
    enabled: true,
    cap: 200,
    floor: 0,
    minSalary: 0,
    maxSalary: null,
    capType: "HARD",
    // hard before the auction, soft in season: trades and waiver pickups may go over $200
    enforceInSeason: false,
    offseasonEnforcement: "ALLOW_UNTIL_COMPLIANCE_DATE",
    complianceDate: null, // set each year to the keeper deadline (7 days before the draft)
    annualCapIncrease: 0,
    deadMoney: { enabled: false },
  },
  contracts: {
    enabled: true,
    minYears: 1,
    maxYears: 4,
    defaultFreeAgentYears: 3,
    inSeasonPickupMaxYears: 3,
    auctionWinnerChoosesYears: false,
    annualRaisePercent: 0,
    // extension prices are a flat table the app can't apply yet: commissioners record extensions
    extensionsAllowed: false,
    extensionRaisePercent: 0,
    extensionMaxYearsAdded: 4,
    franchiseTag: { enabled: true, perTeam: 1, costMethod: "TOP5_AVG_AT_POSITION", topN: 5, eligibility: "EXPIRING_ONLY", consecutiveMultiplier: 1, maxConsecutive: 3, years: 1 },
    rookieContractYears: 3,
    rookieFourthYearOption: false,
    // picks 1-8 $8, 9-16 $6, 17-24 $4, 25-32 $2
    rookieScale: {
      "1": [8, 8, 8, 8, 8, 8, 8, 8, 6, 6, 6, 6, 6, 6, 6, 6],
      "2": [4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 2, 2, 2, 2, 2, 2],
    },
    expiredContractsBecome: "FREE_AGENT",
  },
  keepers: {
    enabled: true,
    selectionBy: "OWNERS",
    maxKeepers: null,
    minKeepers: 0,
    deadline: null, // 7 days before the draft: set each year
    requireContractYears: true,
    escalation: { type: "NONE", value: 0, minIncrease: 0 },
    maxYearsKept: null,
    allowKeepingIR: false,
    mustBeCapCompliant: true,
    releasedPlayersReturnTo: "AUCTION_POOL",
  },
  waivers: {
    type: "FAB",
    faabBudget: 50,
    faabRollover: false,
    weeklyFaabAllowance: 0,
    minBid: 0,
    allowZeroBids: true,
    bidIncrement: 1,
    tiebreaker: "PRIORITY",
    priorityType: "RESET_WEEKLY_BY_RECORD",
    waiverPeriodHours: 24,
    processDays: ["WED", "SAT"],
    processHour: 23,
    continuousFreeAgency: false,
    offseasonWaivers: true,
    lockPlayersAfterGameStart: true,
    salaryEqualsBid: true,
    salaryMultiplier: 1,
    signedContractYears: 3,
    revealBids: "WINNING_ONLY",
  },
  trades: {
    enabled: true,
    reviewType: "COMMISSIONER",
    commissionerTradesReviewedBy: "CO_COMMISSIONER",
    deadlineWeek: 10,
    allowDuringPlayoffs: false,
    allowOffseasonTrades: true,
    allowDraftPickTrading: true,
    futurePickYears: 3,
    requireCapCompliance: true,
  },
  draft: {
    rookie: {
      rounds: 2,
      style: "LINEAR",
      orderMethod: "REVERSE_STANDINGS",
      playoffTeamsByFinish: true,
      consolationWinnerPick: "NONE",
      eligibility: "ROOKIES_ONLY",
    },
    auction: {
      budget: 200,
      nominationOrder: "REVERSE_STANDINGS",
      maxBidRule: "BUDGET_MINUS_OPEN_SLOTS",
      rosterSpotsToFill: 20,
      contractYearsMode: "FIXED",
      fixedContractYears: 3,
      includesRookies: true,
    },
  },
  commissioner: {
    // 9 yes votes of 16
    voteThresholdPercent: 56,
    lockedSectionsInSeason: ["roster", "scoring"],
  },
  niche: {
    tacoTrophy: false,
    lastPlacePunishment: "",
    custom: [
      {
        id: "extensions",
        title: "Contract extensions",
        description:
          "After a player's original 3-year contract is up he may be extended: 1 year = original salary + $4, 2 years = + $12, 3 years = + $24, 4 years = + $40. Send extensions and franchise tags to the commissioners 7 days before the draft; a commissioner records them.",
        enabled: true,
        since: null,
      },
      {
        id: "franchise",
        title: "Franchise tag",
        description:
          "Once a player's extension is up he may be franchised. One franchised player per team when keepers are due (more may be acquired by trade). The price is based on the top 5 highest-paid players at his position the previous season. Removing a tag means the player must be dropped.",
        enabled: true,
        since: null,
      },
      { id: "zero-dollar-pickups", title: "$0 waiver pickups", description: "Players signed for $0 off waivers must be dropped before keepers are due the next season.", enabled: true, since: null },
      {
        id: "rule-changes",
        title: "Rule changes",
        description:
          "Up to 5 proposals a year (the first 5 submitted), due to the commissioners by the first Sunday in May at 11 PM; voting runs Monday to Friday 11 PM that week and 9 yes votes pass a rule. Lineup structure and core scoring can't be voted on. Changes that affect keepers, the draft or franchised players start the following season.",
        enabled: true,
        since: null,
      },
      {
        id: "playoff-tiebreak",
        title: "Playoff tiebreaker",
        description: "A tied playoff game goes to: total TDs, offensive TDs, defensive TDs, total turnovers, total yards. The commissioners apply it.",
        enabled: true,
        since: null,
      },
      {
        id: "conferences",
        title: "Conferences and schedule",
        description:
          "Two conferences of two 4-team divisions, assigned randomly and changed every 3 seasons. Each team plays its division twice, the other division in its conference once and one division of the other conference once (alternating yearly). Weeks 1-3 and 12-14 are division games.",
        enabled: true,
        since: null,
      },
      {
        id: "trade-deadline",
        title: "Trade deadline",
        description: "Trades close at the end of Week 10 (11:59 PM ET on the Monday of Week 10, 11/16 in 2026). One of the commissioners approves every trade.",
        enabled: true,
        since: null,
      },
      { id: "orphans", title: "Orphan teams", description: "A new owner adopts a departing owner's team with all contracts, salaries and rookie picks. If two new owners pick the same team, a coin flip decides.", enabled: true, since: null },
      { id: "collusion", title: "Collusion", description: "Suspected collusion: both teams are punished the first time; a second time both are banned from the league.", enabled: true, since: null },
    ],
  },
} satisfies SettingsPatch;

/** Full league settings with the CTE (CBS rules) preset applied over `stored` (default: a fresh league). */
export function ctePresetSettings(stored?: unknown): LeagueSettings {
  return resolveSettings(deepMerge((stored ?? {}) as Record<string, unknown>, CTE_CBS_RULES as unknown as Record<string, unknown>));
}

/** The preset's defaults for reference (e.g. tests): DEFAULT_SETTINGS with the preset applied. */
export const CTE_CBS_SETTINGS: LeagueSettings = resolveSettings(deepMerge(DEFAULT_SETTINGS as unknown as Record<string, unknown>, CTE_CBS_RULES as unknown as Record<string, unknown>));
