import {
  groupHistoryByDay,
  identifiedTime,
  identifiedWhen,
} from "@/lib/shazam/history-sections";
import type { ShazamHistoryEntry } from "@/lib/shazam/history";

function entry(title: string, at: Date): ShazamHistoryEntry {
  return {
    match: {
      title,
      artist: null,
      album: null,
      artworkUrl: null,
      appleMusicUrl: null,
      isrc: null,
      shazamId: null,
    },
    identifiedAt: at.getTime(),
  };
}

it("groups songs by the calendar day they were identified, naming the year only when it isn't this one", () => {
  const now = new Date(2026, 11, 10, 0, 30);

  const sections = groupHistoryByDay(
    [
      entry("a", new Date(2026, 11, 10, 0, 10)),
      // Under an hour before the first, but on the day before.
      entry("b", new Date(2026, 11, 9, 23, 50)),
      entry("c", new Date(2026, 11, 9, 8, 0)),
      entry("d", new Date(2026, 11, 1, 12, 0)),
      entry("e", new Date(2025, 11, 25, 12, 0)),
    ],
    now,
  );

  expect(
    sections.map((section) => section.data.map((e) => e.match.title)),
  ).toEqual([["a"], ["b", "c"], ["d"], ["e"]]);
  expect(sections[0].title).toBe("Today");
  expect(sections[1].title).toBe("Yesterday");
  expect(sections[2].title).not.toContain("2026");
  expect(sections[3].title).toContain("2025");
});

it("names the day instead of the time for a song identified before today, where no heading does", () => {
  const now = new Date(2026, 11, 10, 0, 30);
  const today = new Date(2026, 11, 10, 0, 10).getTime();
  const lastWeek = new Date(2026, 11, 1, 12, 0).getTime();

  expect(identifiedWhen(today, now)).toBe(identifiedTime(today));
  expect(identifiedWhen(new Date(2026, 11, 9, 23, 50).getTime(), now)).toBe(
    "Yesterday",
  );
  expect(identifiedWhen(lastWeek, now)).not.toBe(identifiedTime(lastWeek));
});
