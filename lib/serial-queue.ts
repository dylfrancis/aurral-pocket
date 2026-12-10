/**
 * Runs each task once the one before it has settled, in the order they were
 * given. A task that fails doesn't hold up the next: only its own caller
 * hears about it.
 */
export function createSerialQueue(): <T>(
  task: () => T | PromiseLike<T>,
) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (task) => {
    const result = last.then(task);
    last = result.catch(() => {});
    return result;
  };
}
