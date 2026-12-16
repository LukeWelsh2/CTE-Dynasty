// One holder at a time per key, within this process (pure; no database). A call waits until the key's previous holder
// has finished, whether that one succeeded or failed, then runs. The map holds only the keys in use: an entry is
// removed once its last holder has finished, so it never grows with the keys ever locked. Not a lock between processes.

/** Per key, the promise that settles when the key's last holder so far has finished (never rejects). */
export type LockTails = Map<string, Promise<void>>;

const done = () => undefined;

/** Run `fn` once every earlier holder of `key` in `tails` has finished; resolves or rejects as `fn` does. */
export function withKeyLock<T>(tails: LockTails, key: string, fn: () => Promise<T>): Promise<T> {
  const before = tails.get(key) ?? Promise.resolve();
  const run = before.then(() => fn());
  const tail = run.then(done, done);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
