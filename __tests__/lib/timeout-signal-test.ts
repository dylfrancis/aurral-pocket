import { timeoutSignal } from "@/lib/timeout-signal";

afterEach(() => jest.useRealTimers());

it("aborts once the time is up", () => {
  jest.useFakeTimers();
  const timeout = timeoutSignal(1_000);

  jest.advanceTimersByTime(999);
  expect(timeout.signal.aborted).toBe(false);
  jest.advanceTimersByTime(1);
  expect(timeout.signal.aborted).toBe(true);
});

it("follows the caller's signal until cleared, then lets go of it", () => {
  jest.useFakeTimers();
  const aborted = new AbortController();
  aborted.abort();
  expect(timeoutSignal(1_000, aborted.signal).signal.aborted).toBe(true);

  const following = new AbortController();
  const followed = timeoutSignal(1_000, following.signal);
  following.abort();
  expect(followed.signal.aborted).toBe(true);

  const caller = new AbortController();
  const cleared = timeoutSignal(1_000, caller.signal);
  cleared.clear();
  caller.abort();
  jest.advanceTimersByTime(1_000);
  expect(cleared.signal.aborted).toBe(false);
});
