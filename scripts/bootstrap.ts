// First boot on an empty database: pull the NFL data (players, schedule, stats, projections, news) and build the
// demo CTE Dynasty league, so a fresh deployment is usable straight away. Does nothing once a league exists.
//   tsx scripts/bootstrap.ts     (run by scripts/docker-start.sh before the server starts; SEED_DEMO=false skips it)
//
// Every start also protects the demo accounts (…@ctedynasty.local). Their default password is in the public README, so on
// a public site anyone could sign in as the demo commissioner. Set SEED_PASSWORD (a long random string) in the host's
// variables: each demo account still on the default gets SEED_PASSWORD instead, and its sessions are ended. Accounts whose
// password was already changed are left alone. On a hosting platform without SEED_PASSWORD the log says so.
import { spawnSync } from "node:child_process";
import path from "node:path";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";

const STEPS: [label: string, args: string[]][] = [
  ["NFL data sync", ["scripts/sync.ts", "all"]],
  ["demo league", ["scripts/seed.ts"]],
];

const DEFAULT_DEMO_PASSWORD = "ctedynasty";
const DEMO_DOMAIN = "@ctedynasty.local";

async function protectDemoAccounts() {
  const next = process.env.SEED_PASSWORD ?? "";
  const onHost = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RENDER);
  const demo = await db.user.findMany({ where: { email: { endsWith: DEMO_DOMAIN } }, select: { id: true, passwordHash: true } });
  if (!demo.length) return;
  const stillDefault: string[] = [];
  for (const u of demo) if (await bcrypt.compare(DEFAULT_DEMO_PASSWORD, u.passwordHash)) stillDefault.push(u.id);
  if (!stillDefault.length) return;
  if (!next || next === DEFAULT_DEMO_PASSWORD) {
    if (onHost) {
      console.warn(`[cte] WARNING: ${stillDefault.length} demo account(s) still use the public default password. Anyone can sign in as them.`);
      console.warn("[cte]   Set SEED_PASSWORD (a long random string) in this service's variables and redeploy to replace it.");
    }
    return;
  }
  if (next.length < 12) {
    console.warn("[cte] SEED_PASSWORD is shorter than 12 characters; demo passwords were NOT changed. Use a longer one.");
    return;
  }
  const passwordHash = await bcrypt.hash(next, 11);
  await db.$transaction([
    db.user.updateMany({ where: { id: { in: stillDefault } }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: { in: stillDefault } } }),
  ]);
  console.log(`[cte] demo accounts: replaced the default password on ${stillDefault.length} account(s) and signed them out`);
}

async function main() {
  const leagues = await db.league.count();
  if (leagues > 0) {
    // never block the site from starting over this check
    await protectDemoAccounts().catch((e) => console.error("[cte] demo account check failed:", e instanceof Error ? e.message : e));
    await db.$disconnect();
    console.log("[cte] league found, skipping first-boot setup");
    return;
  }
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

main().catch((e) => {
  console.error("[cte] first-boot setup failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
