// First boot on an empty database: pull the NFL data (players, schedule, stats, projections, news) and build the
// demo CTE Dynasty league, so a fresh deployment is usable straight away. Does nothing once a league exists.
//   tsx scripts/bootstrap.ts     (run by scripts/docker-start.sh before the server starts; SEED_DEMO=false runs only the
//                                 demo account check below, with --protect-only)
//
// Every start also protects the demo accounts (…@ctedynasty.local). Their default password is in the public README, and on
// a test site testers share SEED_PASSWORD, so on a hosting platform (Railway / Render):
//   - no demo account is ever a site admin (the flag is cleared; the app also ignores it, see effectiveSiteAdmin);
//   - every demo account's password is set to SEED_PASSWORD (12+ characters). An account whose password differs (the
//     default, or one somebody changed) gets SEED_PASSWORD and is signed out. Without a usable SEED_PASSWORD every
//     demo account is locked (an unguessable password) and signed out until it's set;
//   - SITE_ADMIN_EMAIL (a real, non-demo account that already exists) is made the site admin.
// Locally (no hosting platform) only the default password is replaced, when SEED_PASSWORD is set. The check also runs
// right after a first boot builds the demo league.
import { spawnSync } from "node:child_process";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { DEMO_DEFAULT_PASSWORD, DEMO_EMAIL_DOMAIN, isDemoEmail, onHostingPlatform, siteAdminEmail } from "@/lib/site";

const STEPS: [label: string, args: string[]][] = [
  ["NFL data sync", ["scripts/sync.ts", "all"]],
  ["demo league", ["scripts/seed.ts"]],
];

/** SEED_PASSWORD when it's usable for the demo accounts: set, not the public default, 12+ characters. */
function usableSeedPassword(): string | null {
  const next = process.env.SEED_PASSWORD ?? "";
  if (!next || next === DEMO_DEFAULT_PASSWORD) return null;
  if (next.length < 12) {
    console.warn("[cte] SEED_PASSWORD is shorter than 12 characters, so it isn't used. Use a longer one.");
    return null;
  }
  return next;
}

async function protectDemoAccounts() {
  const next = usableSeedPassword();
  const onHost = onHostingPlatform();
  const demo = await db.user.findMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } }, select: { id: true, passwordHash: true, isSiteAdmin: true } });
  if (!demo.length) return;

  if (!onHost) {
    // local: only replace the published default, and only when SEED_PASSWORD is set
    if (!next) return;
    const stillDefault: string[] = [];
    for (const u of demo) if (await bcrypt.compare(DEMO_DEFAULT_PASSWORD, u.passwordHash)) stillDefault.push(u.id);
    if (!stillDefault.length) return;
    const passwordHash = await bcrypt.hash(next, 11);
    await db.$transaction([db.user.updateMany({ where: { id: { in: stillDefault } }, data: { passwordHash } }), db.session.deleteMany({ where: { userId: { in: stillDefault } } })]);
    console.log(`[cte] demo accounts: replaced the default password on ${stillDefault.length} account(s) and signed them out`);
    return;
  }

  // hosted: a demo account is never a site admin
  const demoted = await db.user.updateMany({ where: { id: { in: demo.map((u) => u.id) }, isSiteAdmin: true }, data: { isSiteAdmin: false } });
  if (demoted.count) console.log(`[cte] demo accounts: removed site admin from ${demoted.count} account(s) (set SITE_ADMIN_EMAIL to your own account instead)`);

  if (!next) {
    // no usable SEED_PASSWORD: lock every demo account and end its sessions
    const ids = demo.map((u) => u.id);
    const locked = await bcrypt.hash(crypto.randomBytes(32).toString("base64url"), 11);
    const [, sessions] = await db.$transaction([db.user.updateMany({ where: { id: { in: ids } }, data: { passwordHash: locked } }), db.session.deleteMany({ where: { userId: { in: ids } } })]);
    console.warn(`[cte] WARNING: SEED_PASSWORD isn't set (12+ characters), so the ${ids.length} demo account(s) are locked and ${sessions.count} session(s) were ended.`);
    console.warn("[cte]   Set SEED_PASSWORD (a long random string) in this service's variables and redeploy to sign in to them.");
    return;
  }

  // every demo account uses SEED_PASSWORD; any other password (the default, or one somebody changed) is replaced
  const differs: string[] = [];
  for (const u of demo) if (!(await bcrypt.compare(next, u.passwordHash))) differs.push(u.id);
  if (differs.length) {
    const passwordHash = await bcrypt.hash(next, 11);
    const [, sessions] = await db.$transaction([db.user.updateMany({ where: { id: { in: differs } }, data: { passwordHash } }), db.session.deleteMany({ where: { userId: { in: differs } } })]);
    console.log(`[cte] demo accounts: set SEED_PASSWORD on ${differs.length} account(s) and ended ${sessions.count} session(s)`);
  } else console.log(`[cte] demo accounts: all ${demo.length} use SEED_PASSWORD`);
}

/** SITE_ADMIN_EMAIL: make that real account the site admin (it must exist; demo addresses are ignored). */
async function grantSiteAdmin() {
  const raw = (process.env.SITE_ADMIN_EMAIL ?? "").trim();
  if (!raw) return;
  const email = siteAdminEmail();
  if (!email) {
    console.warn(isDemoEmail(raw) ? "[cte] SITE_ADMIN_EMAIL is a demo account; it's ignored (demo accounts are never site admins)." : "[cte] SITE_ADMIN_EMAIL isn't an email address; ignored.");
    return;
  }
  const user = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, isSiteAdmin: true } });
  if (!user) {
    console.log("[cte] SITE_ADMIN_EMAIL: no account with that email yet. Create it, then redeploy (or restart) to make it the site admin.");
    return;
  }
  if (!user.isSiteAdmin) {
    await db.user.update({ where: { id: user.id }, data: { isSiteAdmin: true } });
    console.log("[cte] SITE_ADMIN_EMAIL: that account is now the site admin");
  }
}

async function main() {
  // --protect-only (SEED_DEMO=false): no first boot, but demo accounts left by an earlier seed are still protected
  const protectOnly = process.argv.includes("--protect-only");
  const leagues = protectOnly ? 0 : await db.league.count();
  if (protectOnly) {
    // nothing to set up
  } else if (leagues > 0) {
    console.log("[cte] league found, skipping first-boot setup");
  } else {
    await db.$disconnect();
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    for (const [label, args] of STEPS) {
      const t0 = Date.now();
      console.log(`[cte] first boot: ${label}…`);
      const r = spawnSync(tsx, args, { stdio: "inherit", env: process.env });
      if (r.status !== 0) throw new Error(`${label} failed (exit ${r.status ?? r.signal})`);
      console.log(`[cte] first boot: ${label} done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
  }
  // every start, and right after the first boot seeds them: never block the site from starting over this check
  await protectDemoAccounts().catch((e) => console.error("[cte] demo account check failed:", e instanceof Error ? e.message : e));
  await grantSiteAdmin().catch((e) => console.error("[cte] SITE_ADMIN_EMAIL check failed:", e instanceof Error ? e.message : e));
  await db.$disconnect();
}

main().catch((e) => {
  console.error("[cte] first-boot setup failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
