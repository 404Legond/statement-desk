/** Per-key promise chain so a later delete waits for that row's earlier edit. */
export function createWriteQueue() {
  const tails = new Map<string, Promise<unknown>>();
  return function enqueue<T>(key: string, job: () => Promise<T>): Promise<T> {
    const prev = tails.get(key) ?? Promise.resolve();
    const run = prev.then(job, job);
    tails.set(key, run.then(() => undefined, () => undefined));
    return run;
  };
}
