# CTE Dynasty 🏈

A private fantasy football website for the **CTE Dynasty** league: a dynasty, salary-cap league with every NFL player available. The page layout follows CBS Sports Fantasy league pages, with a few UX upgrades: a sticky live scoreboard, ⌘K search, a mobile tab bar, dark mode and one-tap lineup moves.

## Features

| Area | What you get |
|---|---|
| **Login & profiles** | Email/password accounts, invite-code signup that claims a team, password reset by email. Each manager edits their own profile (bio, avatar, favorite team, socials, team branding). |
| **League home** | Your matchup with live win probability, lineup alerts, the week's scoreboard, standings, upcoming schedule and key dates, transactions, news on your players, a chat preview and the latest recap. |
| **Scoreboard everywhere** | A live score ticker under the nav on every page, one click from each matchup and the full schedule. |
| **Players** | All ~8,000 NFL players from Sleeper, with filters, stat timeframes, projections, add/drop, FAB claims and a watch list. |
| **Player profiles** | Bio, injury and practice status, depth chart, contract and owner, game log with scoring breakdown, season stats, projections, news, injury history and league transaction history. |
| **News & injuries** | ESPN news and injury reports synced every 10 minutes. Injury alerts go to the managers who roster the player. |
| **Roster** | Tap-to-move lineup editor, Optimize button, game-time locks, IR/taxi moves, cap and roster counts, contracts (extensions, franchise tag, rookie options) and draft picks. |
| **Manager insights** | Start/sit suggestions with the change in win probability, injury and bye replacements, matchup difficulty, waiver targets, lineup efficiency history and a bye planner. |
| **Live scoring** | Stats update about every 5 seconds during games. Matchup pages update instantly, with live projections and a win-probability chart. |
| **Touchdown phone alerts** | Web Push to iPhone (16.4+, once added to the Home Screen), Android and desktop. Each manager picks who triggers alerts: their starters, their roster, their matchup, or the whole league. |
| **Standings & playoffs** | Configurable tiebreakers, all-play records, power rankings and a live playoff bracket. Playoff and championship odds come from a 10,000-run simulation, refreshed daily. |
| **Trades** | Trades can include players, rookie picks (3 seasons × 2 rounds per team) and FAB dollars. Counter-offers, multi-team trades, commissioner or league-vote review, a trade block and a full trade history. |
| **Trade calculator** | Dynasty values that account for production, age, salary vs. contract value, injuries, record (contender vs. rebuilder) and draft-pick value. |
| **Waivers & FAB** | Blind FAB bidding or rolling priority, processed on a configurable schedule, with a complete FAB ledger. |
| **Drafts** | Live salary auction room (nominations, bids, timers, max-bid rule, proxy bids) and live rookie draft room (pick clock, queue, big board, autopick). Also: lottery, draft results and rookie rankings updated through the offseason. |
| **Keepers & contracts** | End-of-season keeper designation with salary increases, dead money on cuts, and a season rollover that keeps each team at three years of picks. |
| **Commissioner** | Every rule is editable, including per-position scoring (e.g. TE premium), bonuses, defense and kicking tiers, roster slots, cap, contracts, waivers, trades, drafts, playoffs and custom rules. Also: settings history with revert, member invites, roster/score edits, schedule tools, jobs and email log. |
| **Community** | Live league chat with channels, DMs, @mentions and reactions. Also a rule-suggestion board with voting, in-depth manager stats (head-to-head, luck, lineup efficiency) and league history/records. |
| **Weekly recap emails** | An automatic Tuesday email: awards, matchup of the week, best and worst lineup decisions, standings movement, playoff-odds movers and next week's preview. |

## Tech stack
Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · Prisma · PostgreSQL. Live updates use Server-Sent Events, phone alerts use Web Push (VAPID), and email goes over SMTP (nodemailer). Background jobs run inside the server process (croner). NFL data comes from the free public **Sleeper** and **ESPN** endpoints, so no API keys are needed.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how the pieces fit together.

## Quick start (local)

```bash
# 1. Postgres 14+ running locally, then:
cp .env.example .env              # set DATABASE_URL and AUTH_SECRET
npm install
npx prisma db push                # create tables
npm run sync:all                  # pull every NFL player, schedule, stats, projections, news (~30s)
npm run db:seed                   # demo CTE Dynasty league (12 teams, rosters, contracts, picks)
npm run dev                       # http://localhost:3000
```

Demo login: `commish@ctedynasty.local` / `ctedynasty` (commissioner). The other demo managers use `<name>@ctedynasty.local` with the same password.

### Start your real league
To move an existing league in with its rosters, contracts, scores and picks, see [Import your real league](#import-your-real-league). To start one from scratch:
1. Sign in as the commissioner and go to **Commish → Members & Invites**.
2. Rename the teams and send each manager an invite link (`/signup?code=…`). Signing up with a code claims that team.
3. Change the demo commissioner's email and password, or invite yourself and promote that account.
4. Set every rule under **Commish → League Settings** and **Scoring Rules**.
5. Run the startup **Salary Auction** and the **Rookie Draft** from **Draft → Draft Center**.

## Phone notifications (touchdown alerts)
1. Run `npm run vapid`, paste `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` into `.env`, then restart.
2. Each manager opens **Notifications & phone alerts** and taps **Enable alerts**.
   * **iPhone:** in Safari, tap Share → **Add to Home Screen**, open CTE Dynasty from the home screen, then enable alerts (iOS 16.4+).
   * **Android / desktop:** enable alerts straight from the browser.
3. Optional SMS fallback: set the `TWILIO_*` variables.

Web Push needs HTTPS in production.

## Weekly recap emails
Set the `SMTP_*` variables (Resend, Postmark, SendGrid, a Gmail app password, etc.) and `EMAIL_FROM`. Day and time are configurable under **Commish → League Settings → Notifications**. Without SMTP, emails are saved as previews you can read in **Commish → System → Email log**.

## Deploy
The app is one long-running Node process (live scoring and jobs run inside it), so use a host that keeps a server running. Serverless hosting (e.g. Vercel) won't work: the live-scoring poller and job scheduler need a process that stays up.

On first start with an empty database, the container pulls the NFL data and builds the demo league (about 30 seconds; `SEED_DEMO=false` skips this). After that it only applies schema changes and starts the server.

### Railway (recommended, about 5 minutes)
1. Sign in at railway.com with GitHub, then **New Project → Deploy from GitHub repo** and pick this repo. `railway.json` tells Railway to build the `Dockerfile`.
2. In the project, **+ Create → Database → PostgreSQL**.
3. Open the app service → **Variables** → add `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`, and `SEED_PASSWORD` = a long random password (12+ characters) for the demo accounts. Set it **before** the first deploy of this version: without it the demo accounts are locked.
4. App service → **Settings → Networking → Generate Domain**. `APP_URL` is picked up from Railway's domain automatically.
5. Wait for the deploy to turn green, open the domain and sign in as `commish@ctedynasty.local` with your `SEED_PASSWORD`.

**Demo accounts on a public site.** The default demo password (`ctedynasty`) is in this public README, and on a test site the testers share `SEED_PASSWORD`, so on Railway or Render the demo accounts (`…@ctedynasty.local`) are kept on a short leash:
* On every start each demo account's password is set to `SEED_PASSWORD` (12+ characters). Any account whose password differs (the default, or one somebody changed) gets it and is signed out. Demo accounts can't change or reset their password on the site.
* Without a usable `SEED_PASSWORD` every demo account is locked and signed out; signing in with the default password says to set `SEED_PASSWORD` and redeploy.
* A demo account is never a site admin, whatever the database says. To have a site admin, set `SITE_ADMIN_EMAIL` to **your own** account's email once that account exists (step 2 of the import below) and redeploy or restart. The deploy log says what it did (it never prints the password).

### Import your real league
The importer moves a whole league in from a league file (the `cte-league-bundle` JSON built from the old site's exports): teams with divisions and conferences, rosters with salaries and contracts, the schedule with final scores, rookie picks, the trade history, FAB and the waiver order. It always creates a new league; the demo league stays as it is. Demo accounts can't import (their password is public), so you import with your own account.

1. **Sign in as the demo commissioner**: `commish@ctedynasty.local` with your `SEED_PASSWORD` (set it and redeploy first; see above).
2. **Make your own account.** Open **Commish → Import League**. Under the demo-account warning, tap **Make my sign-up link** and copy it (it works once, for 24 hours). Open the link in a private window, or here after signing out, and create your account with your own email. You join the demo league as a co-commissioner without a team. Then set `SITE_ADMIN_EMAIL` to that email and redeploy **before you import**: a site admin's account can't get a password reset link from a commissioner.
3. **Import as yourself.** Signed in with your own account, open **Commish → Import League** and upload the league file. Review it: match the players it couldn't, pick **your team**, check FAB and waiver order, then tap **Import**. You become the new league's commissioner and the manager of the team you picked, and you leave the demo league (demo passwords are shared, so your account keeps no ties to it). If you later delete the imported league you'll need a new sign-up link to get back in.
4. **Invite the managers.** In the new league, open **Commish → Import League → Accuracy report**. Under **Invite links**, copy each team's link (or **Copy all**) and text it. A link claims its team; the other commissioners' links give co-commissioner powers.
5. **Set remaining FAB.** Teams whose FAB wasn't in the file show "—" and can only bid $0 until you set it on the accuracy report (once per team; later changes go through **Commish → Rosters & Contracts**).
6. **Check the week.** The **Week** tile on **Commish** home should read "regular". If it reads "pinned", open **Commish → Season & Phases** and set **Current fantasy week** to **Follow the NFL**.

From a terminal instead: `npm run import:league -- league.json --dry-run` to review, then `--user you@example.com` (required; demo accounts are refused) to import.

Every push to the deployed branch redeploys. Add the optional `SMTP_*` and `VAPID_*` variables when you want email and phone alerts. Uploaded images (profile pictures, logos and feedback screenshots) are stored in the database, so they survive redeploys without a volume. Images an older version saved in `/app/public/uploads` (on a volume) are copied into the database the first time they're shown, or by the nightly cleanup job. **Rolling back** to a commit from before images moved into the database: the start-up `prisma db push` refuses to drop the `UploadedImage` table once it holds images, so that deploy never starts. Keep `model UploadedImage` in `prisma/schema.prisma` in the commit you deploy, or set `SKIP_DB_PUSH=true` for that deploy. Never add `--accept-data-loss`.

**Deploy-night checklist.**
1. Before pushing: `SEED_PASSWORD` (12+ characters) is set on the app service, and `git ls-files preview` lists `preview/README.md` (the Dockerfile copies `preview/`, so the build fails without it).
2. Give the service at least 2 GB of memory, or watch Railway's memory graph after the deploy: it idles near 300 MB, reaches about 700 MB after a busy session and peaked near 1.2 GB with three people browsing at once; an import running in the server adds more. On a smaller instance set `NODE_OPTIONS=--max-old-space-size=768`.
3. After the first boot, the deploy log shows `demo accounts: …` (SEED_PASSWORD applied, sessions ended, site admin removed). Once your own account exists, set `SITE_ADMIN_EMAIL` and restart, before you import.
4. Right after an import the hourly jobs act on the new league: the waiver run keeps the imported order for the imported week, and the weekly recap may build a recap for the imported week.

### Test site for commissioners
A shared site where the league's commissioners try the app before it replaces CBS: the demo league plus practice
imports of the real league. Everything on it may be reset.

**Set it up (Railway).** Deploy as above, then add these variables to the app service:

| Variable | Value |
|---|---|
| `SITE_MODE` | `test`: every signed-in page shows a slim "Test site · data may be reset" banner with a **Send feedback** button |
| `SEED_PASSWORD` | a long random password (12+ characters). Replaces the public demo password on every `…@ctedynasty.local` account at start-up. Sign in as `commish@ctedynasty.local` with it. |
| `APP_URL` | optional: the public URL used in invite and reset links. Defaults to the Railway domain. |

The start script recognises Railway by any of `RAILWAY_ENVIRONMENT`, `RAILWAY_ENVIRONMENT_NAME`, `RAILWAY_PROJECT_ID`,
`RAILWAY_SERVICE_ID` or `RAILWAY_PUBLIC_DOMAIN` (Render by `RENDER`; any other host by `HOSTED=1`). That enables the localhost checks, the
`SEED_PASSWORD` warning and the refusal of the default demo password at sign-in.

**Give each tester a demo team.** There is no email on the test site, so you copy links and text them:
1. **Commish → Members**, find the demo team the tester will run and choose **Replace**. Leave the email blank and tick
   **Remove … from the league**. The team keeps its roster, contracts and picks, and gets an invite valid for 14 days.
2. **Copy link** and text it. The tester opens `/signup?code=…`, creates an account and takes over that team.
   For a team that already has no manager, use **Invite a manager** and pick the team.

**Tester forgot their password.** On **Commish → Members**, tap **Reset link** on their row (on phones, open the team
first). This copies a one-time link (it's also shown in case copying fails). The link expires in 1 hour and leaves the
password unchanged until they pick a new one. Each link is written to the action log; the link itself isn't stored.
A link is checked again when it's used: if the account has since become a commissioner or joined another league, the
link no longer works. Demo accounts (anyone with `SEED_PASSWORD` can sign in as one) only get links for other demo
accounts, never for a tester's own account: for those, the site admin creates the link from a league they belong to, or
the tester signs up again from a new invite.
Co-commissioners' links can only be created by the commissioner. A commissioner can't create links for site admins, or
for anyone who also belongs to another league on the site that this commissioner doesn't run (as a manager or a
commissioner there), because the link would sign in to that league too. For those accounts, sign in as the site admin
(`SITE_ADMIN_EMAIL`, your own account; demo accounts are never site admins), which can create a link for any manager,
but never for another league's commissioner or co-commissioner. **Forgot password** is
not a way out on a test site without SMTP: password-reset emails are deliberately left out of
**Commish → System → Email log** and are only written to the server's `.emails` folder.

**Feedback inbox.** Any member can send feedback from the account menu (desktop), the phone menu, or the test-site
banner. The form asks two questions, takes an optional screenshot, and records the page, screen size, device, theme and
time zone. Commissioners and co-commissioners get an in-app and phone alert with a link to **Commish → Feedback**. There
you filter reports by status (New, Planned, Fixed, Won't fix) and change their status. Each change is written to the
action log. Marking a report **Fixed** alerts the sender, includes your note, and links back to the page they reported.

**New design preview.** Members of the real league open the prototype from the menu (**New design preview**, at
`/preview`): the league in `PREVIEW_LEAGUE_ID`, or else the first league imported on the site. Demo accounts can't.
The bundle files are not in this public repo. Copy them into `preview/` as described in
[`preview/README.md`](preview/README.md), or point `PREVIEW_DIR` at a folder that holds them. Until then the page says
"Preview not installed yet".

### Any Docker host
```bash
docker compose up -d --build      # app + Postgres (see docker-compose.yml)
```
Set `APP_URL` to your public HTTPS URL. On a server other people can reach, also set `HOSTED=1` and `SEED_PASSWORD`
(12+ characters): Railway and Render are detected on their own, any other host isn't, and without `HOSTED=1` the demo
accounts keep the public default password and the demo commissioner stays a site admin.

## Background jobs
| Job | When | What it does |
|---|---|---|
| live-scoring | every 5s (every 30s once the games are over; does nothing when no games are on) | Pulls in-game stats, updates matchups, sends TD alerts |
| sync-news | every 10 min | ESPN news and injury reports |
| sync-games | hourly | NFL schedule, game state, betting lines |
| sync-projections | every 6h | Weekly projections |
| sync-players | daily | Player teams, injuries, depth charts (an injury status change is timestamped, so the newer of it and the injury feed is shown everywhere) |
| sync-trending | hourly at :25 | League-wide adds and drops for **Players → Trends** (also once per 10 min while that page has no data) |
| playoff-odds | daily | Playoff odds simulation and bracket updates |
| process-waivers | hourly check | Runs FAB/waivers on the configured day and time |
| trade-review | every 5 min | Finishes trades once review ends, expires stale offers |
| draft-clock | every 2s during live drafts | Pick timers, auction lot closing, autopick |
| weekly-recap | hourly check | Builds and emails the recap on the configured day |
| lineup-warnings, keeper-deadlines, rookie-rankings, cleanup | various | Reminders and housekeeping |

Run any job once with `npm run job -- <name>`. Set `JOBS_ENABLED=false` to disable the scheduler.

## Development
* `npm run typecheck` · `npm test` · `node scripts/dev-check.mjs /players /team --shots ./shots` (loads pages as a logged-in user and reports errors)
* Conventions are in [`CLAUDE.md`](CLAUDE.md).
