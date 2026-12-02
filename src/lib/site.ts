// Deployment facts read from the environment (pure: every helper takes the env, defaulting to process.env).
//   onHostingPlatform  running on Railway / Render, or HOSTED=1 (scripts/docker-start.sh checks the same variables)
//   isTestSite         SITE_MODE=test: the "Test site · data may be reset" banner on every signed-in page
//   appBaseUrl         the public URL for links people copy or receive (invites, password resets, emails)
//   resetUrl           the password reset link for a raw token
//   isDemoEmail        an account made by scripts/seed.ts (public default password: never trusted with real data)
//   demoSignInRefused  the sign-in guard: no demo account with the public default password on a hosted site
//   effectiveSiteAdmin a demo account is never a site admin on a hosted site, whatever the database says
//   demoAccountLocked  a demo account's password can't be changed on a hosted site (bootstrap sets it from SEED_PASSWORD)
//   siteAdminEmail     SITE_ADMIN_EMAIL: the real account scripts/bootstrap.ts makes the site admin on every start

type Env = Record<string, string | undefined>;

/**
 * Variables a hosting platform sets on every deploy. Railway has used RAILWAY_ENVIRONMENT and
 * RAILWAY_PUBLIC_DOMAIN (only once a domain is generated); newer projects expose RAILWAY_ENVIRONMENT_NAME,
 * RAILWAY_PROJECT_ID and RAILWAY_SERVICE_ID instead. HOSTED=1 is the owner's own switch for any other public
 * deploy (docker compose on a server, another host). Keep in sync with scripts/docker-start.sh.
 */
export const HOST_ENV_VARS = ["RAILWAY_ENVIRONMENT", "RAILWAY_ENVIRONMENT_NAME", "RAILWAY_PROJECT_ID", "RAILWAY_SERVICE_ID", "RAILWAY_PUBLIC_DOMAIN", "RENDER", "HOSTED"] as const;

/** Set and not blank, "0", "false", "no" or "off". */
const isSet = (v: string | undefined) => !!v?.trim() && !/^(0|false|no|off)$/i.test(v.trim());

export function onHostingPlatform(env: Env = process.env): boolean {
  return HOST_ENV_VARS.some((k) => isSet(env[k]));
}

/** SITE_MODE=test marks a shared test site (banner + feedback prompts). Anything else is the live site. */
export function isTestSite(env: Env = process.env): boolean {
  return (env.SITE_MODE ?? "").trim().toLowerCase() === "test";
}

const isLocal = (url: string) => /\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(url);

/**
 * Public base URL without a trailing slash: APP_URL, else the host's own domain (Railway, Render), else
 * http://localhost:3000. A localhost APP_URL (the .env.example placeholder) is ignored on a hosting platform,
 * matching scripts/docker-start.sh.
 */
export function appBaseUrl(env: Env = process.env): string {
  const host = onHostingPlatform(env);
  let url = (env.APP_URL ?? "").trim();
  if (url && host && isLocal(url)) url = "";
  if (!url && env.RAILWAY_PUBLIC_DOMAIN?.trim()) url = `https://${env.RAILWAY_PUBLIC_DOMAIN.trim().replace(/^https?:\/\//, "")}`;
  if (!url && env.RENDER_EXTERNAL_URL?.trim()) url = env.RENDER_EXTERNAL_URL.trim();
  if (!url) url = "http://localhost:3000";
  return url.replace(/\/+$/, "");
}

/** Full password reset link for a raw token (tokens are created by @/lib/auth/reset). */
export function resetUrl(token: string, base: string = appBaseUrl()): string {
  return `${base.replace(/\/+$/, "")}/reset/${encodeURIComponent(token)}`;
}

/**
 * Domain of the demo accounts scripts/seed.ts creates. Their default password is published in the repo, so a demo
 * account must never own real data: the league importer refuses them, and scripts/bootstrap.ts takes away their site
 * admin flag on a hosted site that still uses the default password.
 */
export const DEMO_EMAIL_DOMAIN = "@ctedynasty.local";

export function isDemoEmail(email: string | null | undefined): boolean {
  return !!email && email.trim().toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}

/** The password scripts/seed.ts gives every demo account. It is published in the repo, so it is never a secret. */
export const DEMO_DEFAULT_PASSWORD = "ctedynasty";

export const DEMO_SIGN_IN_REFUSED =
  "Demo accounts can't sign in with the default password on this site. The site owner must set SEED_PASSWORD (a long random string) in the host's variables and redeploy, then sign in with that password.";

/**
 * Sign-in guard (loginAction, after the password checked out): on a hosting platform a demo account still on the
 * public default password is refused, so a live site whose owner never set SEED_PASSWORD can't be entered with the
 * published password. Once SEED_PASSWORD is set, scripts/bootstrap.ts replaces the default and this never fires.
 * Local and test runs (no hosting platform) are unaffected.
 */
export function demoSignInRefused(email: string | null | undefined, password: string, env: Env = process.env): boolean {
  return onHostingPlatform(env) && isDemoEmail(email) && password === DEMO_DEFAULT_PASSWORD;
}

/**
 * Site admin as the app applies it. On a hosting platform a demo account never counts as a site admin, even when its
 * row still has the flag (scripts/bootstrap.ts also clears it on every start): its password is shared with testers
 * (SEED_PASSWORD), so it must not reach other leagues (reset links for anyone, the NFL-wide simulation, any league's
 * matchups). Local runs keep the demo commissioner as the site admin for development.
 */
export function effectiveSiteAdmin(user: { email: string; isSiteAdmin: boolean }, env: Env = process.env): boolean {
  return user.isSiteAdmin && !(onHostingPlatform(env) && isDemoEmail(user.email));
}

/** On a hosted site a demo account's password comes from SEED_PASSWORD only: changing or resetting it is refused. */
export function demoAccountLocked(email: string | null | undefined, env: Env = process.env): boolean {
  return onHostingPlatform(env) && isDemoEmail(email);
}

export const DEMO_PASSWORD_LOCKED = "Demo accounts' passwords are set by the site owner (SEED_PASSWORD) and can't be changed here.";

/** SITE_ADMIN_EMAIL, lower-cased, or null when unset or a demo address (a demo account is never made a site admin). */
export function siteAdminEmail(env: Env = process.env): string | null {
  const e = (env.SITE_ADMIN_EMAIL ?? "").trim().toLowerCase();
  return e && e.includes("@") && !isDemoEmail(e) ? e : null;
}
