# CTE Dynasty — Architecture

## Overview

```
Browser ──HTTP──> Next.js (App Router, Node runtime)
   │                 ├─ server components (pages)  ──> Prisma ──> PostgreSQL
   │                 ├─ server actions (mutations)
   │◄──SSE────────── ├─ /api/stream  (live scores, chat, drafts, notifications)
   │                 └─ instrumentation.ts ─> croner scheduler (in-process jobs)
   │                                              ├─ Sleeper API  (players, stats, projections)
   │◄──Web Push──────  web-push (VAPID)          ├─ ESPN API     (schedule, live games, odds, news, injuries)
                       nodemailer (SMTP)          └─ notify(): in-app + push + email (+ optional Twilio SMS)
```

Single Node process (`next start`) — the in-process event bus means live updates work with one instance.
Deploy with Docker (`Dockerfile`, `docker-compose.yml`) on any VPS / Railway / Fly / Render with Postgres.

## Data sources (no API keys)
| Data | Source | Sync |
|---|---|---|
| Every NFL player (bio, team, injury status, depth chart) | `api.sleeper.app/v1/players/nfl` | daily `sync-players` |
| Weekly stats (live during games) | `api.sleeper.app/stats/nfl/{season}/{week}` | `live-scoring` every 5s while games are live (a conditional request: an unchanged feed is a 304); nightly corrections |
| Weekly projections | `api.sleeper.app/projections/nfl/{season}/{week}` | every 6h |
| NFL schedule, game clock/score, spreads, O/U, moneylines | `site.api.espn.com/.../nfl/scoreboard` | hourly + live poller (every 5s while games are live) |
| News + injury reports | `site.api.espn.com/.../nfl/news`, `/nfl/injuries` | every 10 min |
| Headshots / logos | `sleepercdn.com`, `a.espncdn.com` | — |

## Foundation modules (`src/lib`)
| File | Purpose / key exports |
|---|---|
| `db.ts` | Prisma client `db` |
| `auth/session.ts` | `getCurrentUser`, `requireUser`, `createSession`, `destroySession`, `hashPassword` |
| `auth/actions.ts` | login/signup(invite code)/forgot/reset/change password, `switchLeagueAction` |
| `auth/reset.ts` | `createPasswordResetLink(userId)` (the token store behind Forgot password and the commissioner's "Reset link"; 1-hour, single-use) |
| `site.ts` | Pure deployment facts: `onHostingPlatform` (Railway / Render variables, kept in sync with `scripts/docker-start.sh`), `isTestSite` (`SITE_MODE=test`), `appBaseUrl` (APP_URL, else the host's domain), `resetUrl`, `isDemoEmail`, `demoSignInRefused` (the sign-in guard for the public demo password on a hosted site) |
| `league.ts` | `getLeagueContext()`, `requireCommissioner()`, `assertLeagueMember()`, `assertTeamManager()`, `assertCommissioner()` |
| `league-week.ts` | `leagueWeekFor()`, `lastFantasyWeek()` |
| `settings/schema.ts` | `LeagueSettings` type, `DEFAULT_SETTINGS`, `resolveSettings`, `diffSettings`, `expandSlots` |
| `settings/stat-catalog.ts` | `STAT_CATALOG`, `DEFAULT_STAT_COLUMNS`, `normalizePosition` |
| `scoring/engine.ts` | `calcPoints(stats, position, scoring)` → `{points, breakdown}` (`idp_*` rules apply to DL / LB / DB only); `TOUCHDOWN_KEYS` |
| `points.ts` | `weekPoints`, `seasonPoints`, `restOfSeasonProjection` |
| `roster.ts` | `getTeamRoster`, `capSummary`, `capHit`, `salaryInYear` (raises), `validateRoster` (soft caps, offseason roster limit), `rosterLimitProblems`, `activeRosterLimit`, `isIrEligible`, `isTaxiEligible`, `rosterCounts` |
| `roster-rules.ts` | Pure + client-safe, the one source of cap / roster legality used by every transaction path: `deadMoneyCharges` (incl. preseason cut %), `capLimit` (hard cap or soft-cap ceiling), `capEnforcement(settings, phase)` → BLOCK / WARN / OFF (`enforceInSeason`, `offseasonEnforcement`, `complianceDate`), `capCheck`, `bindingCapRoom`, `activeRosterLimit` (offseason limit until the cutdown), `rosterCheck` / `rosterChangeProblems`, `deadlineInstant` (date-only values end in the league timezone), `isOffseasonPhase`, `isPreseasonPhase` |
| `roster-ops.ts` | `addPlayerToTeam`, `dropPlayerFromTeam` (dead money + waivers; pass `phase`), `movePlayer`, `adjustFaab`, `forgiveRetiredDeadMoney`, `broadcastTransaction` |
| `lineup.ts` | `getLineup` (`lineup.defaultCarryOver`), `isLocked` (lock type + `lockOffsetMinutes`), `canStart` (taxi starters), `isOnBye`, `weekGamesByTeam`, `optimalLineup`, `autoFillLineup`, `saveLineup` (carries changes into untouched later weeks), `validateLineup` |
| `scoreboard.ts` | `buildTeamWeekScore` (pure: best ball, auto-subs, empty-slot penalty, adjustments — shared by every score view), `teamWeekScore`, `winProbability`, `refreshWeekMatchups` (ties / tiebreak chain, reverse-scoring week, forfeits, illegal-roster zero points), `POSITION_SD`, `remainingFraction` |
| `scoreboard-rules.ts` | Pure matchup rules: `decideWinner`, `tiebreakChain` (regular season), `playoffRowWinners` / `rowScoreWinner` / `unbracketedPlayoffWinner` (playoff rows carry the bracket's result on every week of a multi-week game), `planAutoSubs`, `didNotPlay`, `playingStarters` |
| `standings.ts` | `computeStandings` (tiebreakers, all-play, streaks, power rankings, median game), `playoffSeeds`, `leagueSeeds`; `rankTeams` / `rankLeague` — the one pure ranking (group tiebreaks for 3+ tied teams, chain restarts, season coin flip) that the playoff-odds sim also uses; `coinFlipDraw`; `overallTiebreakChain` (configured chain + points-for / coin-flip tail, shared by the ranking and the /standings explainer); `StandingRow.tiebreak` / `divisionTiebreak` (with `TieSplit.h2hSkipped`) record why a team ranks above the next — `playoffs/tiebreak-notes.ts` turns them into the group-aware hover notes |
| `schedule.ts` | `roundRobin`, `generateSchedule` |
| `picks.ts` | `ensureDraftPicks` (3 yrs × 2 rounds), `pickLabel`, `pickShortLabel`, `teamPicks` |
| `chat-system.ts` | `ensureDefaultChannels`, `postSystemMessage` |
| `notify.ts` | `notify()`, `NOTIFICATION_DEFAULTS`, `sendPushToUser`, `leagueUserIds`, `teamUserIds` |
| `email.ts` | `sendEmail()`, `emailLayout()` (no SMTP → saved to `.emails/` + EmailLog PREVIEW) |
| `realtime/bus.ts`, `realtime/client.ts`, `realtime/events.ts` | SSE pub/sub; `useLiveEvents`, `useHydrated` (true once hydration is over) |
| `realtime/live-store.ts` | `liveStore`: the browser's newest live values (score.update by matchup, player.points by player, NFL games by id, each with its event's `at`); `isNewer(at, asOf)` |
| `realtime/live-merge.ts` | Pure overlays and merges of store values over server props: `applyScore`/`applyScoreAndOdds`, `overlayScores`, `overlayGames`/`overlayGameRecord`, `overlayPointsPatch`, `liveRosterRows`/`liveWeekGames`, `mergeArrivedPlays`, `mergeWpPoints` |
| `realtime/refresh.ts` | `requestRefresh` (coalesced live refresh), `armResumeRefresh`, `refreshAfterReconnect`, and the stalled-refresh nudge (`registerRefreshNudge`, `shellRendered`) |
| `nfl/state.ts`, `nfl/teams.ts` | NFL season/week; team metadata/logos |
| `sync/*` | Sleeper + ESPN sync |
| `jobs/registry.ts` | every background job + schedule; `runJob(name)` |
| `jobs/league-refresh.ts` | `refreshAllLeagues` (current week; daily run also rescoring last week until the stat-correction cutoff or while last week is undecided, and retired-player dead-money forgiveness) |

## Feature modules (ownership)
| Module | Routes (`src/app/(league)/…`) | Library |
|---|---|---|
| Players & research | `research/**` (News · Injuries · Stats · Rankings · Trends · ADP · Depth Charts), `players/**`; `news/**` and `injuries/**` redirect to Research (`next.config.ts`) | `lib/players/**`, `lib/sync/news.ts`, `components/players/**`, `components/research/**` |
| My Team & insights | `team/page`, `team/insights`, `team/contracts`, `team/picks`, `teams/**` | `lib/team/**`, `lib/insights/**`, `components/team/**` |
| Live scoring | `scoring/**`, `schedule/**` | `lib/live/**` (incl. `poller.ts` / `cadence.ts`, see Live scoring below, and `game-heal.ts` / `game-freshness.ts`, see Stale game rows below), `components/scoring/**` |
| Standings & playoffs | `standings/**`, `playoffs/**` | `lib/sim/**`, `lib/playoffs/**` (incl. `elimination.ts`: `championshipStatus`, the single "is this team out of the bracket?" answer used by waivers, free agency, trades and draft order), `components/standings/**` |
| Trades | `trades/**`, `commissioner/trades/**` | `lib/trades/**`, `lib/value/**`, `components/trades/**` |
| Drafts & rookies | `draft/**`, `rookies/**` | `lib/draft/**`, `lib/rookies/**`, `components/draft/**` |
| Waivers, keepers, season | `transactions/**`, `waivers/**`, `team/keepers/**`, `commissioner/season/**` | `lib/waivers/**`, `lib/keepers/**`, `lib/season/**`, `components/waivers/**` |
| Commissioner & rules | `commissioner/**` (except trades/season), `rules/page` | `lib/commissioner/**`, `components/commissioner/**` |
| Community | `chat/**`, `managers/**`, `settings/**`, `notifications/**`, `rules/suggestions/**`, `history/**`, `league/**` | `lib/chat/**`, `lib/profiles/**`, `lib/stats/**`, `lib/proposals/**`, `components/community/**`, `app/api/chat/**`, `app/api/upload/**` |
| Weekly recaps | `recaps/**` | `lib/recap/**` |
| Test site & feedback | `commissioner/feedback`, `/preview` (`src/app/preview/**`, outside the league shell) | `lib/feedback/**` (`logic.ts` pure: statuses, schema, filters; `actions.ts`: `sendFeedback`, `setFeedbackStatus`), `lib/preview/**` (bundle wrapper + file access, see `preview/README.md`), `lib/commissioner/reset-link.ts` (who may create reset links), `components/feedback/feedback-dialog.tsx` (`openFeedback()`), `components/layout/test-site-banner.tsx` |
| League home | `page.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx` | `components/home/**`, Docker files |

## Hydration
Next 15.5 bundles React 19.2, which can fail to hydrate a page that is still streaming. A server-made child can reach
the browser as a lazy placeholder that is not ready yet: a route segment waiting for its `error.tsx` chunk, or an
element the RSC encoder moved past the first ~3 KB of a row into a later row. When that placeholder sits directly
under a host element (`<main>`, `<div>`), React pauses on the element and replays it once the child arrives; the
replay finds the child's DOM node where it expects the element's own, throws hydration error #418 and client-renders
the whole page, which removes the hidden streamed segments, so every later streaming script fails with
`Cannot read properties of null (reading 'parentNode')`. A child resolved inside a function component is replayed
without that check.

- **Where the rule applies:** code above the first Suspense boundary, where a failed hydration takes the whole page
  down: the root layout (`src/app/layout.tsx`) and the `(league)` AppShell (`src/components/layout/app-shell.tsx`);
  and a layout whose folder also has an `error.tsx` (its `{children}` waits for that chunk): today
  `src/app/(league)/research/layout.tsx`. Pages and components inside a route segment need nothing.
- **The rule:** there, streamed server content never sits directly under a host element. Wrap it in `HydrationSlot`
  (`src/components/layout/hydration-slot.tsx`: a client component that passes its children through, so they resolve
  inside a function component); the shell's `<main>` is `ShellMain` (a `<main>` whose route content always sits in a
  client-made `HydrationSlot`). The AppShell wraps everything in its root `<div>` (top bar, section nav, ticker,
  banners, `ShellMain`, footer, tab bar, feedback dialog) in one `HydrationSlot`; the Research layout wraps its
  sub-page. The root layout's `<body>` holds `{children}` directly, which is safe while `src/app` has no `error.tsx`
  and the row stays short: a root `error.tsx`, or server content added under `<body>`, needs a `HydrationSlot` too.
- **The other #418:** text that differs between the server and the browser (a relative time, "now", a locale-less
  `toLocaleString`, the viewer's own time zone) renders on the server only, in the league time zone
  (`timeAgo(date, timeZone)`), or in a client effect after mount, never both (`docs/DESIGN.md` §4.1, the kicker).
- **Checking:** every census and dev-check counts #418 and "reading 'parentNode'" errors at every width (the Press
  Box census: 0 in 96 loads, 12 routes at 360–1440). Page content can still meet a deferred row until the exit
  (I-048), so keep counting.
- **Exit:** the Next 16.5.x upgrade (React 19.3, where the bug is fixed) removes the workaround: delete
  `hydration-slot.tsx`, give the AppShell a plain `<main>` again, unwrap the Research layout's `{children}`, and
  confirm with the same census.

## Multi-week playoff games
`settings.playoffs.weeksPerRound` / `championshipWeeks` can make one playoff game span several weeks. Each week is its own `Matchup` row; `bracketGames()` aggregates them and every week's row carries the round winner once all its weeks are final. Helpers: `playoffGameContexts`, `playoffGameWinProb`, `playoffPlacings`, `seasonHistoryRows` (`lib/playoffs/bracket.ts`), `playoffGamesFor` (`lib/live/board.ts`), `components/scoring/playoff-game.tsx`, `gameWeekLabel` (`lib/stats/manager-stats.ts`). `refreshWeekMatchups` stores whole-game odds (`multiWeekGameOdds`) on every week's row of an unfinished game, so live score events, the ticker (`tickerHeader` / `tickerGameLeg` in `components/layout/score-ticker.tsx`) and the bracket all show the same figure. Stats rule: records, playoff W-L, head-to-head and streaks count a multi-week game once (combined points); per-week records (high/low week, points per week) still count each week.

## Live scoring
The `live-scoring` job (`runLiveTick`, `lib/live/poller.ts`; the tick's decisions are in `lib/live/tick.ts`, with the feeds, database reads and pipeline passed in, so tests drive it with stand-ins) ticks every `LIVE_POLL_SECONDS` (5 by default, kept within 5-60 by `livePollSeconds` in `lib/live/cadence.ts`, which the scheduler's start-up log and the NFL Games page also read; `.env.example` and `docker-compose.yml` default to the same value, which a test checks). Every tick starts from the NFL state (`getNflState`, `lib/nfl/state.ts`, cached for 30 minutes; while a state is stored a refresh is one 8 s try, and when it fails the stale state is used for 2 minutes before the next try, so a Sleeper outage costs at most one 8 s wait every 2 minutes, in the tick or page load whose call makes that try; only a cold start with nothing stored keeps the retries). A tick with no game of the current week in progress, kicking off within 5 minutes, or final after a kickoff in the last 4 hours is one query that returns "idle". Otherwise:
- **Both feeds at once.** The ESPN scoreboard (`syncWeekGames(…, { live: true })`) and the Sleeper week stats (`requestLiveWeekStats`) are requested together, each within the tick's budget (`liveFetchBudgets`): normally 8 s and 12 s, one try each (`LIVE_FETCH_BUDGETS`). When either fails, the tick fails once both have settled, and for the 5 minutes after a failure (`SLOW_PROVIDER_MS`) the ticks get longer budgets (`SLOW_FETCH_BUDGETS`: ESPN 20 s with 2 retries, Sleeper 45 s), so a provider that has turned slow stretches the ticks (the scheduler skips its slots while one runs) instead of failing every one; then the short single tries again. The stat lines are applied after the game rows are written (exact missed field goal distances look at the games' states).
- **Conditional stats request.** The request carries `If-None-Match` with the ETag of the feed the last completed tick applied, kept in memory per feed URL with the week's fingerprint (row count + latest `updatedAt`, `weekStatsFingerprint`) and the time of the last full compare. A 304, or the same ETag, while the fingerprint still matches means nothing is parsed, read or written (`liveWeekStats`); when something else wrote the week since (a stat-correction sync, `sync:all` in another process, a simulation reset) the whole feed is fetched again and compared with the stored lines. At least once a minute (`fullCompareDue`, `LIVE_FULL_COMPARE_MS`) the request goes without `If-None-Match` and the whole feed is compared, whatever the ETag says: so the exact missed field goal retries and the check of a game that has ended (`lib/sync/espn-kicks.ts`) still run while Sleeper's feed stands still, and a write the fingerprint can't see (another host's clock stamping an older time, same row count) is repaired within a minute. The mark is kept only once the whole tick has succeeded; a skipped tick keeps the old one.
- **One stat writer per week.** Every stat write of a week in the process (the live tick, `sync-stat-corrections`, `sync-season-stats`, a manual run; not a commissioner simulation's own writes, and the poller leaves a simulated week alone) reads the stored lines, plans and writes inside the week's lock (`withKeyLock` in `lib/keyed-lock.ts`, keyed season:week:season type, on `globalThis`); the live tick keeps it through the fingerprint read that follows its write, and the fetches stay outside it. So a sync that fetched an older feed can't commit it over a newer one unseen: it either waits, or writes later with a newer `updatedAt` that moves the fingerprint. Writers in other processes are covered by the full compare. A batch sync also keeps the lock through its ESPN look-ups for exact missed field goal distances (up to 16 game summaries, 4 at a time, each retried once), so with ESPN slow it can hold a week for about 40 s, and that week's live ticks wait behind it; the scheduled batch syncs run early in the morning (`sync-stat-corrections` daily at 5:30 am ET, `sync-season-stats` Tuesdays at 6:10 am ET), so only a manual run during games can meet them.
- **Changed rows only.** Game rows: the live tick writes a row when ESPN's data differs from it, and an unchanged "in" / "pre" row once a minute so the stale-row rules below still see it watched (`gameRowWriteNeeded`, `LIVE_GAME_REWRITE_MS`); every other games sync writes every row. Stat lines: every Sleeper week-stats sync (the live tick, `sync-stat-corrections`, `sync-season-stats`, `npm run sync:all`, the backfill) writes only new and changed lines (`planWeekStatWrite`: the stat map compared key by key in any key order, plus team, opponent and game) with one `INSERT … ON CONFLICT DO UPDATE` per 500 lines, and deletes the lines the feed no longer has, in one transaction. Unchanged rows keep their id and `updatedAt`, so the Commissioner › System "updated" times show the last change, not the last check. The live tick never removes many lines at once: when a feed lacks max(20, a quarter of the stored lines) or more (an empty or cut-off answer), those lines stay as stored and count as the tick's lines, the feed's changes are still written, and the hold is logged once (`liveRemovalHeld`); the batch syncs apply such removals.
- **Quiet ticks.** No stat change and no game change (state, quarter, clock, status text, kickoff time, score, ball, red zone: `liveGamesKey`): the pipeline (scoring events, matchup recompute, live events, win-probability points, touchdown alerts) is skipped, except on the first tick of a process, after a failed tick and as a heartbeat that keeps the matchup rows at most a minute old (`pipelineDue`, `heartbeatGapMs`: every 55 s at the default interval), so lineup and projection changes still reach them and they stay younger than the page-load recompute gap.
- **A failed tick.** One that fails after writing stat lines (a database error in the pipeline, say) leaves the lines as they were before its write to the next tick (`LiveMemory.carry`, the oldest such snapshot): that tick compares the feed in full and its pipeline diffs against the snapshot, not the database, so the plays' scoring events and touchdown alerts are not lost (scoring events are de-duplicated); the snapshot is dropped once a tick completes. The replay may publish `player.points` again to leagues the failed tick had already handled; they carry absolute points, so the screens show the same numbers. The job is quiet (no JobRun rows), so `runJob` logs a stretch of failures (failures less than a minute of successful runs apart) as its first failure with the stack, then at most one line a minute with the count and the last message, and a line when it works again (`quietFailureStep`, `lib/jobs/failure-log.ts`; the draft clock likewise): a provider that fails every other tick logs one stack and about a line a minute.
- **After the games.** While only final games keep the poller awake (a final game keeps it awake until 4 hours after its kickoff, for late stat changes), a full tick runs every 30 s (`afterGamesTickDue`) and the ticks between return without fetching anything.
- **Publish order.** `processWeekUpdate` (`lib/live/pipeline.ts`), per league: `nfl.games` → scoring events → `player.points` and `scoring.play` → matchup recompute (`refreshWeekMatchups`, with every team's side read in parallel) → `score.update` → win-probability points → touchdown alerts → `scores.refresh`. A touchdown alert is claimed inside the tick (`notifiedAt`, atomically, so it is sent once) and delivered after it (`track` in `lib/background.ts`): a slow mail server or SMS gateway never holds up the scores, and a failed delivery is logged. `npm run job` waits for deliveries still under way before it exits (`settle`), and a simulation reset waits for them (up to 10 s) before it deletes the simulated alerts.
- **Commissioner adjustments.** Adding or removing a score adjustment recomputes the week's matchups and publishes `scores.refresh` for that week (`rescoreAdjustedWeek`, `lib/commissioner/rescore.ts`): the pipeline reads the recomputed rows as its "before" and would publish nothing.
- **Simulation.** A commissioner simulation (`lib/live/simulate.ts`) owns its week's game rows and stat lines: the poller leaves that week alone, and the simulation writes its own lines every 3 s without the conditional request.

## Live values on screen
Live screens patch themselves from SSE events at once. They take fresh server props from a throttled `requestRefresh`, a navigation or the router's back/forward cache. Those props were read from the database at some moment, so an event published after that moment is newer than the props. These rules keep a screen from stepping back:
- **Live store.** `realtime/client.ts` records every event in `liveStore` before any handler runs. It keeps the newest score.update per matchup and player.points per player (newest fantasy week only), and NFL games per id (newest season/week), each with the event's server time `at`. It holds at most 4 leagues, and an older event never replaces a newer one.
- **asOf.** A live page or loader takes `asOf = Date.now()` BEFORE its database reads and passes it with its props. Today: AppShell → ScoreTicker; `loadHub` (`HubWeek.asOf`, `HubNav.chat.asOf`, from `sh.now`); `/scoring`; `/scoring/[id]`; `loadTeamPage` (`LineupEditorData.asOf`); `loadSchedule` (`asOf`). The pipeline publishes a value only after writing it. So a stored value with `at >= asOf` wins over the props: a tie counts, because keeping what is on screen can never step it back. A value with `at < asOf` is already in the props. Pages and events come from the same Next process, so they share one clock.
- **Overlay at render.** Components keep their local state and event handlers. At render they lay the store's values newer than asOf over that state through `realtime/live-merge.ts`, which returns the same object when nothing applies. They read the store only once `useHydrated()` is true: the server render had no store, so reading it while hydrating would be a #418 mismatch.
- **Lists that grow by event merge instead of being replaced.** Big Plays keeps plays that arrived after asOf and are missing from the props (`mergeArrivedPlays`). Win Chance merges its stored, once-a-minute history with the live points (`mergeWpPoints`), keeping only the live points from the history's newest point on (less the 10 s same-update window), so after a refresh the line is the history plus the last few live points however long the page has been open, and the newest value stays last. A stored point and its live twin count once, at the later of the two times. The chart keeps at most 240 live points (`appendLiveWp`, `MAX_LIVE_WP`). The hub's live chat post survives fresh props only while it is newer than asOf.
- **Matchup (`/scoring/[id]`).** Live only for the current season's current week, or a commissioner simulation's season and week (`isLiveMatchupWeek`, `lib/league-week.ts`). Any other matchup, such as the same week number in a past season, ignores player.points: no points overlay from the store and no refresh for them. The Win Chance chart (`WinProbChart`, `components/scoring/wp-chart.tsx`) is `React.memo`, with its geometry, ticks and swings memoized and one date formatter per kind and time zone (`chartDateFormat`), so the page's other live redraws skip it and a redraw late in a game costs what it did at kickoff.
- **Roster (`LineupEditor`).** player.points and nfl.games redraw the rows in place through `liveRosterRows`: points, plus game lines rebuilt with the server's `gameLine`. The redraw happens once per burst (requestAnimationFrame + flushSync), so the Starters/Bench totals never show half an update, and it redraws only the rows the burst changed: each row is a memoized `RosterLine`, `liveRosterRows` hands back the same row object while a row's live values stand, the editor's callbacks are stable and the Move to options compare by value (`sameRowProps`, `components/team/row-memo.ts`).
  - Locks: `clientLocked` (`lib/team/week-sheet.ts`) is the server's lock, the kickoff on the browser's clock and, under PER_GAME, a game that is no longer "pre". Game states come live with nfl.games, so a game that kicks off early locks its players at once, as `isLocked` does on the server (parity test in `tests/team.test.ts`).
  - Refresh: projections, stat lines and locks come with a router refresh, at most every 15 s (`REFRESH_MS`), counted from the last refresh `refresh.ts` issued for any listener (`createRefreshThrottle`). A tab shown again therefore refreshes once, not a second time a few seconds later.
  - The header's team facts sheet (More) lays the store's newer score.update over its matchup line ("vs <team> · score–score", `liveMyMatchup`) while it is open.
  - Matchup › a team (`chrome="rows"`) shows the same live values and never refreshes.
- **Schedule.** On My Games, every row whose game has a part in the current week draws its score column with `LiveGameRight` (client) over `gameRight` (`schedule/game-right.tsx`, shared by server and client), following that part's matchup (`livePartId`). A multi-week playoff game's row from an earlier week therefore moves with the current week's leg: `applyScheduleScore` puts the leg's live score into the combined score and the whole-game odds, oriented by team id, and leaves the row's own week as it is. All Games uses `LiveWeekGames` with asOf.
- **Stalled refreshes (workaround in `realtime/refresh.ts`).**
  - The problem: about a third of `router.refresh()` payloads that had fully arrived did not reach the screen until some unrelated React update ran. That took up to 1.9 s with events every 3 s, and up to 19.8 s at the poller's old 20 s pace.
  - React's root in those cases: the refresh's transition lane is pending, suspended and prewarmed, and never pinged; nothing is scheduled and no commit is waiting.
  - How it is detected: a PerformanceObserver on resource entries sees an `_rsc=` response for the page's path end after a refresh issued by `requestRefresh`. The shell's `RefreshNudge` (inside the AppShell's HydrationSlot) calls `shellRendered(asOf)` on every server render, which tells whether the refresh has already committed.
  - A matching response need not be the refresh's own: a prefetch of the same path (`/scoring?week=N`) looks the same. So a match neither ends the watch nor cancels the fallback. Every matching response schedules its own checks (one set per observer report), and the watch ends only when the shell commits a new server render (or the next refresh starts its own).
  - The fix: if the shell has not committed a new server render since the refresh was issued, `RefreshNudge` gets one trivial state update 250 ms and again 1.5 s after a matching response ended, with a fallback 5 s after the refresh was issued (the only check where PerformanceObserver is missing). A check after the shell has committed does nothing. Any non-idle update clears the suspended lane, and the refresh commits. Tests: `tests/refresh-nudge.test.ts`, `tests/refresh-nudge-fallback.test.ts`.
  - Measured: with the nudge, 0 of 342 refreshes reached the screen more than 0.3 s after their response; without it, 57 of 169 took more than 0.5 s.
  - Controls: localStorage `cte:refresh-nudge` = `off` switches it off. Performance marks `live:shell-commit` and `live:refresh-nudge` show when it acted.
  - Not covered: a user action's own `router.refresh()`.
  - Exit: re-check after the Next 16.5 / React 19.3 upgrade. Switch the nudge off, measure with the live harness, and delete it if the stalls are gone.
- **Refresh-only by design.** These surfaces hold no live patches, so they cannot step back; they take new values only with a router refresh or a navigation:
  - `/playoffs`, the bracket and the odds (`LiveRefresh`, `components/standings/live-refresh.tsx`): a score.update at most every 15 s while games are live, and soon after scores.refresh or playoffs.odds.
  - `/standings`: a score.update at most every 60 s, and after scores.refresh or playoffs.odds.
  - The League hub's playoff odds (PlayoffRace, BracketPreview): with the hub's refresh on scores.refresh.
  - `/scoring/nfl`, the NFL games (`NflWeekRefresh`): at most every 10 s, on nfl.games for the week shown or scores.refresh.
- **Adding a live surface.**
  - Take asOf before its reads and pass it with the props.
  - Handle events into local state as before, and overlay `liveStore` values newer than asOf at render, after `useHydrated()`.
  - Merge lists that grow by event.
  - Refresh only through `requestRefresh`, never a bare `router.refresh()` for live events, and throttle it to what cannot be patched in place.
  - Add the surface to the live harness families.

## Stale game rows
A page load of the current week (scoreboard, matchup) self-heals stale `NflGame` rows: `healStaleWeekGames` (`lib/live/game-heal.ts`, called from `lib/live/queries.ts`) re-syncs the week from ESPN when a row is still "pre" after kickoff or "in" with a frozen clock (rules in `lib/live/game-freshness.ts`: `isStaleGameRow`, `weekMatchupStatus`, `displayMatchupStatus`), throttled per season + week per process (one re-sync at a time) and bounded by a short timeout, so a slow or failing ESPN never hangs the page; it leaves a week alone while a commissioner simulation owns it. The League hub runs the same self-heal before it reads the week (`ensureCurrentWeekFresh`), but recomputes the stored matchup rows only when they are behind the week's games or predate a re-sync (`hubMatchupRefreshDue`), never routinely. The stats jobs re-sync games too (`resyncWeekGames`): `sync-stat-corrections` the two weeks it pulls, `sync-season-stats` the current week; both then refresh the current week's matchups.

## Uploaded images
Profile photos, covers, team and league logos and feedback screenshots are stored in the database (`UploadedImage`), so they survive redeploys: their columns hold `/api/upload/<name>`, which `POST /api/upload` creates (size + magic-byte checks, a body read capped at the size limit, a per-account daily quota `UPLOAD_QUOTA`) and `GET /api/upload/<name>` serves to signed-in users, falling back to a legacy file in `public/uploads` (local dev, or a volume from an older version) that it copies into the table. `lib/profiles/upload-store.ts` is the only reader of the bytes; `UPLOAD_URL_COLUMNS` (pure helpers: `lib/profiles/images.ts`) is the one list of columns that can reference an upload, and `tests/uploads.test.ts` fails when a new `*Url` column isn't classified. A replaced or removed image is deleted once nothing references it, and the nightly `cleanup` job (`lib/profiles/uploads-cleanup.ts`) sweeps orphan rows and legacy files, copying the legacy files it keeps into the table. Stored weekly recaps show each team's current logo (`withLiveLogos`), since the logo a recap saw may have been deleted. An image that fails to load (deleted, or lost on a deploy before uploads moved into the database) shows its fallback via `FallbackImg`: initials (`Avatar`), the team monogram (`TeamLogo`) or the CTE mark (`LeagueMark`).

Lost uploads can come back from a browser that still has them (`lib/profiles/restore.ts`). Uploads are served `private, max-age=31536000, immutable`, so a device that showed an image before a deploy wiped it keeps a saved copy and keeps showing it (the loss shows only on other devices). `UploadRestorer` (app shell, draws nothing) runs a few seconds after the site opens, when a check is due for this user and league in this browser (localStorage `cte.uploadRestore.next:<user>:<league>`: 6 hours after a check that went through, 10 minutes after one that didn't; `lib/profiles/restore-client.ts`). A check claims the next 10 minutes before its round, so another tab doesn't run a second one; a page that finds such a short wait pending (another tab's round, or one a reload cut short) looks again when it runs out (`retryAt`), three looks per page at most:
- It asks `GET /api/upload/restore` for the images that are stored nowhere (`missingUploads`: no row, no legacy file) and that this user may restore (`restorableUploads`): a name some row points at, where **every** row pointing at it, in any column and any league (`uploadRefs`), is one the user may fill in (`canRestoreRef`: their own photo and cover and their teams' logos in any of their leagues; with full commissioner powers also every team logo of the active league, those teams' managers' photos and the league logo; never a feedback screenshot). A restore therefore never puts an image anywhere its sender couldn't have put one. Other people's images need full powers (not just a commissioner seat) because a restore's bytes can't be checked against the lost image and a device that still has the real copy keeps showing it, so a swap would go unnoticed there.
- It reads each from its own HTTP cache with `cache: "only-if-cached"` (`savedCopyInit`; `force-cache` where a browser lacks it), which never asks the server: a lost image's 404 would push a copy the browser does have out of its cache. It posts the bytes to `POST /api/upload/restore/<name>` (`restoreFromSaved`): a final refusal (400, 403, 413, 415) is skipped, any other failure is tried again 10 minutes later, and 401, 409 or 429 ends the round.
- Both requests name the league the page was rendered for (`?league=`, `restoreListUrl` / `restoreSendUrl`); the routes answer 409 when the session's active league is another (`restoreForOtherLeague`), since the active league is a cookie every tab shares and may change mid-round.
- The server repeats the check, applies the upload checks (size, magic bytes that must match the name's type, a rate limit; no daily quota, since a restore adds no new image) and stores the image under its old name with no uploader, never replacing a stored one (`restoreUpload`), with an audit row (`upload.restore`, naming what it filled in, in the active league; another league's team isn't named) in the same transaction. The restoring device shows a toast that also counts the images it had no copy of (`restoredMessage`); a device that restores nothing stays quiet.
- The profile, team logo, league logo and feedback actions refuse a new pointer to a lost image (`uploadIsStored`), so nobody can make a lost name theirs to fill in; `tests/upload-restore.test.ts` checks that every action saving an image URL does.

A missing image's 404 (and the 401) is `no-store`, so a restored image shows on the next load everywhere. A hard reload or clearing the cache on a device fetches its images again, so a lost image's saved copy is gone from that device after one.

## Cap and money display
Client-side cap checks mirror the server: `acquireCapVerdict` (`lib/players/logic.ts`, add/claim dialog), `acceptDropTally` and `tradeCapRuleText` (`components/trades/trade-nav.tsx`, trade accept + rules chip), `tradeCapReference` (`lib/trades/assets.ts`). Format money with `fmtMoney` from `@/lib/utils` (negative values render as "-$5").

## League rules catalog
`src/lib/commissioner/settings-meta.ts` is the single catalog of every editable rule (labels, help, validation). Settings or option values the code does not apply yet are marked there (`notEnforced`, `Opt.legacy` for kept-for-compatibility values), and the public rulebook (`src/lib/commissioner/rulebook.ts`, `/rules`) is generated from the settings and only describes what the code does — `tests/commissioner.test.ts` pins the prose to the code paths it describes, so a behavior change fails a test that points at the sentence to update.

## Dynasty rules model
- **Contracts**: `RosterSpot.salary` (whole $) + `contractYears` remaining (incl. current season). Cap = `settings.salaryCap.cap`.
  Dead money on cuts: `settings.salaryCap.deadMoney` (stored per player in `LeaguePlayerState.deadCap`).
- **Draft picks**: `DraftPick` rows exist for the next `trades.futurePickYears` (3) seasons × `draft.rookie.rounds` (2). They are tradable assets (`TradeAsset.type = "PICK"`). The season rollover creates the new third year.
- **FAB**: `FaabLedger` is the source of truth; `Team.faabBalance` is a cached sum. FAB can be traded.
- **Keepers**: designated in the `KEEPER` phase (`KeeperDesignation`), salary escalates per `settings.keepers.escalation`.
- **Phases**: `League.phase` ∈ PRESEASON → REGULAR → PLAYOFFS → OFFSEASON → KEEPER → (rollover) PRESEASON.

## Conferences, CBS-style playoffs and imported results
- **Conferences**: `settings.general.conferences` (`{id, name, divisionIds[]}`; default none) group divisions. Helpers in
  `lib/conferences.ts` (`conferenceOf`, `conferencePlayoffs`, `divisionsByConference`, `conferenceIssues`). Standings
  rank each conference with the overall chain among its own teams (`StandingRow.conferenceRank`); the division views
  group divisions by conference.
- **Tiebreakers**: `standings.divisionRecordSameDivisionOnly` skips DIVISION_RECORD for a tie that spans divisions.
- **Conference playoffs**: `playoffs.seeding = "CONFERENCE"`: each conference sends `teams / conferences` teams
  (division winners guaranteed, top seeds with `divisionWinnersTopSeeds`), seeded by `conferenceSeedOrder`
  (`lib/standings.ts`, shared with `sim/core.ts seedsFromOrder`; division winners and wildcard candidates are each
  ranked among their own pool, `StandingRow.seedPoolRank`, as the NFL breaks wildcard ties) and interleaved by `interleaveConferenceSeeds`
  (`lib/playoffs/structure.ts`) so each conference fills one bracket half; the bracket stores `conferenceMode` and shows
  conference seeds; reseeding is forced off. Clinch math runs per conference (`clinchFor`).
- **Rookie-pick brackets**: `playoffs.rookiePickBrackets` replaces the consolation / toilet bowl with two winners-advance
  brackets of the non-playoff teams (worse half → first picks), seeded worst record then fewest points, each with a 3rd
  place game (slot 2 of its final round, `SIDE_THIRD_SLOT`). `draft/order.ts rookieBracketPools` +
  `draft/logic.ts composeBracketRookieOrder` turn the results (or the projection) into the rookie order: brackets, then
  the teams knocked out before the semifinals (placement games), then the final four in reverse finish.
- **Payouts**: `general.payouts[].award` ties a prize to a result; `lib/payouts.ts payoutStatuses` names the leader /
  winner (standings + league hub; the other-conference prize goes to that conference's `conferenceRank` 1),
  `prizePot` subtracts `general.platformFeePerTeam`.
- **Imported results**: `Matchup.locked` (+ `source`) marks official imported scores. `refreshWeekMatchups` never
  touches locked rows (so no job, lineup change, recalculation, score adjustment or scoring change rewrites them);
  schedule edits / regeneration refuse locked weeks, and the season schedule writers skip them (`lib/matchup-lock.ts`).
  Everything else reads stored scores; the matchup page shows a locked game's final score only (no player rows).
- **Preset**: `lib/settings/presets/cte-cbs.ts` (`CTE_CBS_RULES`, `ctePresetSettings()`) is the league's CBS rules as
  a settings patch; store it with `withTombstones`.

## League import (moving a league from CBS)
- **Input**: a league bundle (`format: "cte-league-bundle"`, version 1; zod schema + cross-checks in
  `lib/import/bundle.ts`): league (name, season, current week, conferences / divisions, commissioners), teams with
  their CBS standings, rosters (ACTIVE / BENCH / IR, slot, salary, contract years incl. this season, extended),
  the schedule (final scores as `[away, home]`, upcoming pairs, playoff weeks), picks with statuses and notes,
  trade-history lines and FAB. `lib/import/csv.ts` reads CBS's "Roster Overview (all teams)" CSV into bundle rosters.
- **Planning (pure)**: `lib/import/plan.ts` builds the dry run — settings (the CTE preset + the file's teams,
  divisions, conferences and FAB budget), team plans, roster rows with player matches (`lib/import/match.ts`:
  normalized name / nickname alias + position + NFL team → Sure; team changed, last name only or a two-way player →
  Probably; else Needs you with candidates; defenses by team code), FLEX resolution (`resolveLineup`: most restrictive
  slots first, so the extra RB / WR / TE becomes FLEX), the standings check (W-L-T exact, PF / PA within 0.6), the
  pick ledger, waiver order (known values kept, the rest reverse standings) and `importBlockers`.
- **Writing**: `lib/import/server.ts` stores an `ImportRun` draft (bundle + the commissioner's resolutions), then
  `executeImport` creates a NEW league in one transaction: teams (with `placeholderManager` until each manager joins),
  the importer as manager + COMMISSIONER, one invite per other team (the file's other commissioners as
  CO_COMMISSIONER), roster spots + contracts (extended → note + a CONTRACT/EXTENSION transaction), this week's lineup
  slots, locked FINAL matchups (`source: "CBS_IMPORT"`) + upcoming ones, picks (`note`, `conditional`,
  `needsReview`), trade history (`Transaction.type = "TRADE_HISTORY"`, read-only text), the FAB ledger (unknown FAB →
  `Team.faabUnknown`, held at $0 and shown as "—"), an AuditLog row; then projections and playoff odds. A second
  import of the same file / league name is blocked until `deleteImportedLeague` removes the first (that league only).
- **UI**: `commissioner/import` (upload, runs), `commissioner/import/[id]` (review → import; result, invite links,
  delete), `commissioner/import/accuracy` (standings / rosters vs the file, picks to confirm, remaining FAB).
  CLI: `npm run import:league -- <bundle.json> [--dry-run] [--user email] [--team key] [--resolve row=id] [--csv file]`.
- **Who can import**: never a demo account (`isDemoEmail`, public password). A demo commissioner instead gets
  "Create your own account to import with" (`lib/import/owner-invite.ts`, `createOwnerSignupLinkAction`): a one-use
  CO_COMMISSIONER invite with no team, valid 24 hours (an open one is shown again; at most 3 a day; AuditLog
  `league.owner_invite`). Signing up or joining with a co-commissioner invite that names no team creates a member with
  no team (`lib/auth/join-plan.ts`). On a hosting platform `loginAction` refuses a demo account still on the default
  password (`demoSignInRefused` in `lib/site.ts`) until SEED_PASSWORD replaces it.
