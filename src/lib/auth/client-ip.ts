// The client address for rate limits (pure + unit-tested). X-Forwarded-For is "client, proxy1, proxy2": a client
// can put anything at the front, but each proxy appends the address it saw at the end. So the address is read from
// the right: the last entry that isn't a private / internal one (a platform's internal hops) is the one the public
// edge saw. Without the header, X-Real-IP, then "unknown".

const PRIVATE = [
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // carrier-grade NAT, used for internal networks
  /^::1$/,
  /^f[cd][0-9a-f]{2}:/i, // unique local IPv6
  /^fe80:/i,
];

function clean(ip: string): string {
  let s = ip.trim().replace(/^"|"$/g, "");
  if (s.startsWith("[")) s = s.slice(1, s.indexOf("]") > 0 ? s.indexOf("]") : undefined); // "[::1]:443"
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(":")); // "1.2.3.4:5678"
  if (s.toLowerCase().startsWith("::ffff:")) s = s.slice(7); // IPv4-mapped IPv6
  return s.slice(0, 64);
}

export function isPrivateIp(ip: string): boolean {
  return PRIVATE.some((re) => re.test(ip));
}

/** Rate-limit key for a request from its X-Forwarded-For and X-Real-IP headers. */
export function clientIpFrom(xff: string | null | undefined, realIp: string | null | undefined): string {
  const hops = (xff ?? "")
    .split(",")
    .slice(-20) // a real chain is a few hops; a padded header can't make this slow
    .map(clean)
    .filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i--) if (!isPrivateIp(hops[i]!)) return hops[i]!;
  if (hops.length) return hops[hops.length - 1]!;
  return clean(realIp ?? "") || "unknown";
}
