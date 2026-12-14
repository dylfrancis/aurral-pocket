import {
  comparePopularReleases,
  groupReleasesBySection,
  librarySection,
  singleOrEpLabel,
  type ReleaseSection,
} from "@/lib/release-groups";
import type {
  Album,
  PrimaryReleaseType,
  ReleaseGroup,
  SecondaryReleaseType,
} from "@/lib/types/library";

function release(
  title: string,
  primary: PrimaryReleaseType,
  date: string | null,
  {
    secondary = [],
    listeners,
  }: { secondary?: SecondaryReleaseType[]; listeners?: number } = {},
): ReleaseGroup {
  return {
    id: title,
    title,
    "first-release-date": date,
    "primary-type": primary,
    "secondary-types": secondary,
    ...(listeners === undefined ? {} : { listenerCount: listeners }),
  };
}

const titles = (releases: ReleaseGroup[] = []) =>
  releases.map((rg) => rg.title);

const RELEASES = [
  release("Studio", "Album", "2020-05-01", { listeners: 500 }),
  release("Classic", "Album", "1997-05-21", { listeners: 900 }),
  release("Hits", "Album", "2008-01-01", {
    secondary: ["Compilation"],
    listeners: 800,
  }),
  release("Box Set", "Compilation", "2012-01-01"),
  release("Concert", "Album", "2006-06-01", {
    secondary: ["Live"],
    listeners: 100,
  }),
  release("Early EP", "EP", "2001-03-01", { listeners: 500 }),
  release("Lead Single", "Single", "2022-09-01"),
  release("B-Sides", "Single", "2010-01-01", { secondary: ["Compilation"] }),
  release("Radio Show", "Broadcast", "2015-01-01"),
  release("Oddity", "Other", null),
];

describe("groupReleasesBySection", () => {
  it.each<[ReleaseSection, string[]]>([
    ["albums", ["Studio", "Concert", "Classic"]],
    ["singles-eps", ["Lead Single", "Early EP"]],
    ["compilations", ["Box Set", "B-Sides", "Hits"]],
    ["broadcasts", ["Radio Show"]],
    ["other", ["Oddity"]],
  ])("lists the %s row's releases in order", (section, expected) => {
    expect(titles(groupReleasesBySection(RELEASES).get(section))).toEqual(
      expected,
    );
  });

  it("leaves out a section with no releases", () => {
    const grouped = groupReleasesBySection([RELEASES[0]]);

    expect([...grouped.keys()]).toEqual(["albums"]);
  });
});

describe("comparePopularReleases", () => {
  it("puts the most listeners first, with no listener count as 0", () => {
    expect(titles([...RELEASES].sort(comparePopularReleases))).toEqual([
      "Classic",
      "Hits",
      "Studio",
      "Early EP",
      "Concert",
      "Lead Single",
      "Radio Show",
      "Box Set",
      "B-Sides",
      "Oddity",
    ]);
  });

  it("breaks a listener tie by kind before date, and only then newest first", () => {
    const tied = [
      release("Remix Album", "Album", "2024-01-01", {
        secondary: ["Remix"],
        listeners: 10,
      }),
      release("Single", "Single", "2023-01-01", { listeners: 10 }),
      release("EP", "EP", "2022-01-01", { listeners: 10 }),
      release("Old Album", "Album", "2020-01-01", { listeners: 10 }),
      release("New Album", "Album", "2021-01-01", { listeners: 10 }),
    ];

    expect(titles(tied.sort(comparePopularReleases))).toEqual([
      "New Album",
      "Old Album",
      "EP",
      "Single",
      "Remix Album",
    ]);
  });
});

describe("librarySection", () => {
  it.each<
    [string, Pick<Album, "albumType" | "secondaryTypes">, ReleaseSection]
  >([
    ["a plain album", { albumType: "Album", secondaryTypes: [] }, "albums"],
    ["a plain EP", { albumType: "EP", secondaryTypes: [] }, "singles-eps"],
    [
      "a plain single",
      { albumType: "Single", secondaryTypes: [] },
      "singles-eps",
    ],
    ["an album with no types yet", {}, "albums"],
    [
      "an album that is also a compilation",
      { albumType: "Album", secondaryTypes: ["Compilation"] },
      "compilations",
    ],
    [
      "an EP that is also a compilation",
      { albumType: "EP", secondaryTypes: ["Compilation"] },
      "compilations",
    ],
    [
      "a compilation by primary type",
      { albumType: "Compilation", secondaryTypes: [] },
      "compilations",
    ],
    [
      "a live album",
      { albumType: "Album", secondaryTypes: ["Live"] },
      "albums",
    ],
  ])("places %s", (_, types, expected) => {
    expect(librarySection(types as Album)).toBe(expected);
  });
});

describe("singleOrEpLabel", () => {
  it.each<
    [string, Pick<Album, "albumType" | "secondaryTypes">, string | undefined]
  >([
    ["an EP", { albumType: "EP", secondaryTypes: [] }, "EP"],
    ["a single", { albumType: "Single", secondaryTypes: [] }, "Single"],
    ["an album", { albumType: "Album", secondaryTypes: [] }, undefined],
    [
      "an EP filed under Compilations",
      { albumType: "EP", secondaryTypes: ["Compilation"] },
      undefined,
    ],
  ])("names %s", (_, types, expected) => {
    expect(singleOrEpLabel(types as Album)).toBe(expected);
  });
});
