// Small fetch wrappers for external data providers (Sleeper, ESPN): fetchJson (timeout + retries) for every sync, and
// fetchConditional (If-None-Match, one short request) for the live-scoring poller.

const HEADERS = { accept: "application/json", "user-agent": "cte-dynasty/1.0" };

export async function fetchJson<T = unknown>(
  url: string,
  opts: { timeoutMs?: number; retries?: number; headers?: Record<string, string> } = {},
): Promise<T> {
  const { timeoutMs = 20_000, retries = 2 } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { ...HEADERS, ...(opts.headers ?? {}) },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export interface ConditionalResponse {
  /** 304 Not Modified: the copy behind the ETag that was sent is still current (there is no body) */
  notModified: boolean;
  /** the response's ETag (a 304 without one keeps the ETag that was sent); null when the server sends none */
  etag: string | null;
  /** the body of a 200, unparsed ("" on a 304): the caller decides whether it is worth parsing */
  text: string;
}

/**
 * One GET of a feed that is polled every few seconds (the live-scoring tick): sends If-None-Match when `etag` is
 * given, takes 304 Not Modified as a normal result (not an error) and returns the response's ETag. No retries and a
 * short timeout (the body read included), so a stalled provider never holds the poller up for long: the next poll is
 * seconds away. Any other status that isn't 2xx throws.
 */
export async function fetchConditional(url: string, opts: { etag?: string | null; timeoutMs?: number } = {}): Promise<ConditionalResponse> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { ...HEADERS, ...(opts.etag ? { "if-none-match": opts.etag } : {}) },
      cache: "no-store",
    });
    const etag = res.headers.get("etag");
    if (res.status === 304) return { notModified: true, etag: etag ?? opts.etag ?? null, text: "" };
    if (!res.ok) {
      // release the connection for the next poll instead of leaving the unread body to the garbage collector
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return { notModified: false, etag, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}
