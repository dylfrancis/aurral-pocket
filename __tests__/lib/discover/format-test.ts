import { parseCalendarDate, formatReleaseStatus } from "@/lib/discover/format";

describe("parseCalendarDate", () => {
  it("returns null for null/undefined/empty", () => {
    expect(parseCalendarDate(null)).toBeNull();
    expect(parseCalendarDate(undefined)).toBeNull();
    expect(parseCalendarDate("")).toBeNull();
  });

  it("parses YYYY-MM-DD as local calendar date", () => {
    const d = parseCalendarDate("2024-03-15");
    expect(d?.getFullYear()).toBe(2024);
    expect(d?.getMonth()).toBe(2);
    expect(d?.getDate()).toBe(15);
  });

  it("returns null for unparseable string", () => {
    expect(parseCalendarDate("garbage")).toBeNull();
  });

  it("strips time from full ISO timestamps", () => {
    const d = parseCalendarDate("2024-03-15T23:59:59Z");
    expect(d?.getHours()).toBe(0);
    expect(d?.getMinutes()).toBe(0);
  });
});

describe("formatReleaseStatus", () => {
  it("returns null for null/invalid dates", () => {
    expect(formatReleaseStatus(null)).toBeNull();
    expect(formatReleaseStatus("garbage")).toBeNull();
  });

  it("says 'Released today' when the date matches today", () => {
    const today = new Date(2026, 3, 20);
    expect(formatReleaseStatus("2026-04-20", today)).toBe("Released today");
  });

  // The web's day-unit Intl.RelativeTimeFormat wording, at each unit's edges.
  it.each([
    ["2026-04-19", "Released yesterday"],
    ["2026-04-14", "Released 6 days ago"],
    ["2026-04-13", "Released last week"],
    ["2026-04-07", "Released 2 weeks ago"],
    ["2026-03-22", "Released 4 weeks ago"],
    ["2026-03-21", "Released last month"],
    ["2026-02-19", "Released 2 months ago"],
    ["2025-04-20", "Released last year"],
    ["2024-01-01", "Released 2 years ago"],
  ])("says how long ago %s was", (releaseDate, expected) => {
    const today = new Date(2026, 3, 20);
    expect(formatReleaseStatus(releaseDate, today)).toBe(expected);
  });

  it("says 'Releasing <date>' for future dates", () => {
    const today = new Date(2026, 3, 20);
    const result = formatReleaseStatus("2027-01-01", today);
    expect(result).toMatch(/^Releasing /);
  });
});
