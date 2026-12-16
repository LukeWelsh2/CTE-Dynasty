// Work a caller starts without waiting for it, such as touchdown alerts, which are delivered after the live tick that
// claimed them so a slow mail server or SMS gateway never holds up the scores. Each piece is tracked until it settles
// and a failure is logged, never thrown. A process that is about to exit (a CLI job run) waits for it with settle()
// instead of cutting it off. On globalThis so every server bundle of the process shares one list.

const g = globalThis as unknown as { __cteBackground?: Set<Promise<void>> };
const pending: Set<Promise<void>> = (g.__cteBackground ??= new Set());

/** Start `work` without waiting for it; a failure (thrown or rejected) is logged as "[label] message". */
export function track(label: string, work: () => Promise<unknown>): void {
  let started: Promise<unknown>;
  try {
    started = work();
  } catch (e) {
    started = Promise.reject(e);
  }
  const p: Promise<void> = started
    .then(
      () => undefined,
      (e: unknown) => console.error(`[${label}]`, (e as Error)?.message ?? e),
    )
    .finally(() => pending.delete(p));
  pending.add(p);
}

/** How many tracked pieces of work have not settled yet. */
export function pendingCount(): number {
  return pending.size;
}

/**
 * Wait until every tracked piece of work has settled, including work started meanwhile. With `timeoutMs`, give up
 * after that long; resolves true when nothing is left pending.
 */
export async function settle(timeoutMs?: number): Promise<boolean> {
  const deadline = timeoutMs === undefined ? Infinity : Date.now() + timeoutMs;
  while (pending.size) {
    const all = Promise.all(pending).then(() => true);
    if (deadline === Infinity) {
      await all;
      continue;
    }
    const left = deadline - Date.now();
    if (left <= 0) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finished = await Promise.race([all, new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), left)))]);
    clearTimeout(timer);
    if (!finished) return false;
  }
  return true;
}
