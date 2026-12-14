jest.mock("expo-localization", () => ({
  getCalendars: () => [{ uses24hourClock: false }],
}));

import { formatFlowFreshness, formatNextRefresh } from "@/lib/flow-format";

// Monday 14 December 2026, 10 AM, in the phone's own time zone.
const NOW = new Date(2026, 11, 14, 10).getTime();

describe("formatNextRefresh", () => {
  it.each([
    ["later today", [1], "11:00", "Next refresh today at 11 AM"],
    // Today's hour has passed, so it's next week's Monday.
    ["a week out", [1], "09:00", "Next refresh Monday at 9 AM"],
    ["tomorrow", [2, 5], "00:00", "Next refresh tomorrow at 12 AM"],
    ["across the weekend", [0], "18:00", "Next refresh Sunday at 6 PM"],
  ])("says %s", (_case, days, time, expected) => {
    expect(formatNextRefresh(days, time, NOW)).toBe(expected);
  });
});

describe("formatFlowFreshness", () => {
  const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).getTime();

  it.each([
    ["earlier today", at(14, 1), "Refreshed today"],
    ["yesterday, by the calendar", at(13, 23), "Refreshed yesterday"],
    ["this week", at(10), "Refreshed Thursday"],
    ["before this week", at(2), "Refreshed Dec 2"],
    ["last year", new Date(2025, 10, 30).getTime(), "Refreshed Nov 30, 2025"],
  ])("says %s", (_case, lastRunAt, expected) => {
    expect(formatFlowFreshness(lastRunAt, NOW)).toBe(expected);
  });

  it("says nothing before the first refresh", () => {
    expect(formatFlowFreshness(null, NOW)).toBeNull();
  });
});
