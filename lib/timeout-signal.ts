/**
 * A signal that aborts after `ms`, or as soon as `signal` does. Call `clear`
 * once the work is done, so the timer stops and `signal` lets go of it.
 */
export function timeoutSignal(
  ms: number,
  signal?: AbortSignal,
): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, ms);
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    },
  };
}
