import {
  groupAlbumRows,
  hasAlbumGroupMatches,
  isAlbumGroupsView,
  numberLines,
} from "@/lib/album-groups";
import type { AlbumGroup } from "@/lib/types/plugins";

type Row = { id: string | null; durationMs: number };

const row = (id: string | null, durationMs = 0): Row => ({ id, durationMs });

function group(
  rows: readonly Row[],
  groups: AlbumGroup[],
  discs?: (string | null)[],
) {
  return groupAlbumRows(
    rows,
    discs ?? rows.map(() => null),
    groups,
    (r) => r.id,
    (r) => r.durationMs,
  );
}

const SYMPHONY: AlbumGroup = {
  label: "Johannes Brahms",
  title: "Symphony No. 4 in E minor, Op. 98",
  tracks: [
    { trackId: 101, number: "I", title: "Allegro non troppo" },
    { trackId: 102, number: "II", title: "Andante moderato", artist: "" },
  ],
};

describe("groupAlbumRows", () => {
  it("heads a group where it starts, with its tracks' total length", () => {
    const rows = [row("101", 754_000), row("102", 690_000)];

    const grouped = group(rows, [SYMPHONY]);

    expect(grouped.map(({ section }) => section)).toEqual([
      { kind: "group", group: SYMPHONY, durationMs: 1_444_000 },
      { kind: "disc", title: null },
    ]);
  });

  it("keeps album order, so a group split by another track heads each run", () => {
    const overture: AlbumGroup = {
      title: "Academic Festival Overture",
      tracks: [{ trackId: 103 }],
    };
    const rows = [row("101"), row("103"), row("102")];

    const grouped = group(rows, [SYMPHONY, overture]);

    expect(grouped.map(({ row }) => row.id)).toEqual(["101", "103", "102"]);
    expect(grouped.map(({ section }) => section.kind)).toEqual([
      "group",
      "group",
      "group",
    ]);
  });

  it("marks tracks in no group as Other tracks after a group", () => {
    const rows = [row("101"), row("102"), row("200"), row("201")];

    const grouped = group(rows, [SYMPHONY]);

    expect(grouped.map(({ section }) => section)).toEqual([
      expect.objectContaining({ kind: "group" }),
      { kind: "disc", title: null },
      { kind: "other" },
      { kind: "disc", title: null },
    ]);
  });

  it("keeps the disc headings of tracks before any group", () => {
    const rows = [row("200"), row("201"), row("101")];

    const grouped = group(rows, [SYMPHONY], ["Disc 1", null, "Disc 2"]);

    expect(grouped.map(({ section }) => section)).toEqual([
      { kind: "disc", title: "Disc 1" },
      { kind: "disc", title: null },
      expect.objectContaining({ kind: "group" }),
    ]);
  });

  it("lists a group's title, number and artist in place of the track's own", () => {
    const grouped = group([row("101"), row("102"), row("200")], [SYMPHONY]);

    expect(grouped.map(({ override }) => override)).toEqual([
      { title: "Allegro non troppo", number: "I" },
      // "" removes the artist line rather than keeping the track's own.
      { title: "Andante moderato", number: "II", artist: "" },
      {},
    ]);
  });

  it("leaves a missing track, which has no Library id, out of every group", () => {
    const grouped = group([row("101"), row(null)], [SYMPHONY]);

    expect(grouped[1]).toEqual({
      row: row(null),
      section: { kind: "other" },
      override: {},
    });
  });
});

describe("hasAlbumGroupMatches", () => {
  it("is true only when the page lists a grouped track", () => {
    expect(hasAlbumGroupMatches([SYMPHONY], new Set(["102"]))).toBe(true);
    expect(hasAlbumGroupMatches([SYMPHONY], new Set(["999"]))).toBe(false);
    expect(hasAlbumGroupMatches([], new Set(["101"]))).toBe(false);
  });
});

describe("isAlbumGroupsView", () => {
  it("accepts only the two tabs", () => {
    expect(isAlbumGroupsView("groups")).toBe(true);
    expect(isAlbumGroupsView("tracks")).toBe(true);
    expect(isAlbumGroupsView("grid")).toBe(false);
    expect(isAlbumGroupsView(null)).toBe(false);
  });
});

describe("numberLines", () => {
  it("breaks a range after its dash", () => {
    expect(numberLines("XXIII–XXIV")).toEqual(["XXIII–", "XXIV"]);
    expect(numberLines("3-4")).toEqual(["3-", "4"]);
  });

  it("keeps a single number on one line", () => {
    expect(numberLines("XIX")).toEqual(["XIX"]);
  });
});
