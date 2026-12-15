import type { NextConfig } from "next";

// Next tests a `has` value as new RegExp("^" + value + "$") against the whole query value (the last one when the key
// repeats), so the alternation needs its own group or "^available|fa|waivers$" would match "fa" anywhere. Each word is
// matched in any letter case, with spaces around it allowed, exactly like isAcquireStatus in src/lib/players/links.ts.
const anyCase = (word: string) => [...word].map((c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).join("");
const ACQUIRE_STATUS_PATTERN = `\\s*(?:${["available", "fa", "waivers"].map(anyCase).join("|")})\\s*`;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // the dev-only "N" indicator covers the mobile tab bar in screenshots
  devIndicators: false,
  // Long-running jobs (live scoring poller, waivers, recaps) run inside the Node server via src/instrumentation.ts
  serverExternalPackages: ["web-push", "nodemailer", "@prisma/client", "bcryptjs"],
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "sleepercdn.com" },
      { protocol: "https", hostname: "a.espncdn.com" },
    ],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Stage 4 (plan §3.4): the old list addresses open their new homes on Research and Moves. Temporary (307), so stored
  // notification URLs and bookmarks keep working; the request's query is appended unchanged (no parameter renamed).
  // The page-level stubs (players/page.tsx, trades/page.tsx, news/page.tsx, …) stay as a safety net.
  async redirects() {
    return [
      { source: "/news", destination: "/research", permanent: false },
      { source: "/injuries", destination: "/research/injuries", permanent: false },
      { source: "/players/rankings", destination: "/research/rankings", permanent: false },
      { source: "/players/trends", destination: "/research/trends", permanent: false },
      { source: "/players/depth-charts", destination: "/research/depth-charts", permanent: false },
      // Injuries is one view (I-050): the old Inactives view is its Group By Game ("Out & Questionable" in the menus)
      { source: "/players/inactives", destination: "/research/injuries?by=game", permanent: false },
      // …and an old ?view=inactives address opens it too (`missing: by` keeps the appended query from matching again;
      // the page drops the leftover `view`)
      { source: "/research/injuries", has: [{ type: "query", key: "view", value: "inactives" }], missing: [{ type: "query", key: "by" }], destination: "/research/injuries?by=game", permanent: false },
      // the acquire views (status=available|fa|waivers, any case) are Moves › Waivers; every other /players query is
      // Research › Stats (e.g. status=team:<id>, even when the id contains "fa")
      { source: "/players", has: [{ type: "query", key: "status", value: ACQUIRE_STATUS_PATTERN }], destination: "/moves?seg=waivers", permanent: false },
      { source: "/players", destination: "/research/stats", permanent: false },
      { source: "/trades", destination: "/moves?seg=trades", permanent: false },
    ];
  },
};

export default nextConfig;
