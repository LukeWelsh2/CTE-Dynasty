#!/bin/sh
# Container start (Dockerfile CMD): apply the Prisma schema, set up an empty database on first boot, then serve.
#   SKIP_DB_PUSH=true   manage the schema yourself
#   SEED_DEMO=false     start with an empty database instead of the demo league
set -e
cd "${APP_DIR:-/app}"

# On a hosting platform? Railway sets RAILWAY_ENVIRONMENT (older projects) or RAILWAY_ENVIRONMENT_NAME /
# RAILWAY_PROJECT_ID / RAILWAY_SERVICE_ID (newer ones); RAILWAY_PUBLIC_DOMAIN only once a domain exists.
# Keep in sync with HOST_ENV_VARS in src/lib/site.ts.
# HOSTED=1 marks any other public deploy (docker compose on a server); 0 / false / no / off don't count.
on_host=""
[ -n "${RAILWAY_ENVIRONMENT:-}${RAILWAY_ENVIRONMENT_NAME:-}${RAILWAY_PROJECT_ID:-}${RAILWAY_SERVICE_ID:-}${RAILWAY_PUBLIC_DOMAIN:-}${RENDER:-}" ] && on_host=1
case "$(printf '%s' "${HOSTED:-}" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')" in
  ""|0|false|no|off) ;;
  *) on_host=1 ;;
esac

# DATABASE_URL must name your database. Empty usually means a Railway reference (${{Postgres.DATABASE_URL}}) whose
# service name doesn't match the database service; localhost on a host is the .env.example placeholder.
if [ -z "${DATABASE_URL:-}" ]; then
  echo "[cte] DATABASE_URL is empty. On Railway: open the Postgres service → Variables, copy DATABASE_URL, and paste" >&2
  echo "[cte]   it as the app's DATABASE_URL (or use a reference whose service name matches, e.g. \${{Postgres.DATABASE_URL}})." >&2
  exit 1
fi
case "${DATABASE_URL:-}" in
  *localhost*|*127.0.0.1*)
    if [ -n "$on_host" ]; then
      echo "[cte] DATABASE_URL points at localhost, which is the .env.example placeholder. On Railway set it to" >&2
      echo "[cte]   \${{Postgres.DATABASE_URL}}   (app service → Variables), and add a PostgreSQL database first." >&2
    fi
    ;;
esac

# Public URL for links in emails and push alerts: APP_URL, else the host's own (Railway, Render).
# A localhost APP_URL (the .env.example placeholder) is ignored on a hosting platform.
case "${APP_URL:-}" in *localhost*|*127.0.0.1*) [ -n "$on_host" ] && APP_URL="" ;; esac
if [ -z "${APP_URL:-}" ]; then
  if [ -n "${RAILWAY_PUBLIC_DOMAIN:-}" ]; then
    APP_URL="https://${RAILWAY_PUBLIC_DOMAIN}"
  elif [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
    APP_URL="${RENDER_EXTERNAL_URL}"
  fi
  [ -n "${APP_URL:-}" ] && export APP_URL
fi

# Schema: db push refuses changes that would lose data.
if [ "${SKIP_DB_PUSH:-false}" != "true" ]; then
  attempt=1
  until node_modules/.bin/prisma db push --skip-generate; do
    if [ "$attempt" -ge "${DB_PUSH_RETRIES:-10}" ]; then
      echo "[cte] prisma db push failed after $attempt attempts; is DATABASE_URL reachable?" >&2
      exit 1
    fi
    echo "[cte] database not ready (attempt $attempt), retrying in 3s…"
    attempt=$((attempt + 1))
    sleep 3
  done
fi

# First boot: NFL data + the demo league (skipped once a league exists).
if [ "${SEED_DEMO:-true}" = "true" ]; then
  node_modules/.bin/tsx scripts/bootstrap.ts
else
  # no demo league, but demo accounts from an earlier seed still get the public-password check
  node_modules/.bin/tsx scripts/bootstrap.ts --protect-only || true
fi

echo "[cte] starting CTE Dynasty on port ${PORT:-3000}${APP_URL:+ ($APP_URL)}"
exec node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
