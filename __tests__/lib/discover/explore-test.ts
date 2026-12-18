import {
  appendArtists,
  artistsToExplore,
  channelPicks,
  hiddenArtistKeys,
  libraryMixes,
  matchingExploreTopics,
  playlistsForYou,
  untilNextListeningPeriod,
} from "@/lib/discover/explore";
import type { ExplorePage } from "@/lib/types/explore";
import type {
  DiscoveryArtist,
  EditorialPlaylistSummary,
} from "@/lib/types/search";

const playlist = (
  id: string,
  extra: Partial<EditorialPlaylistSummary> = {},
): EditorialPlaylistSummary => ({
  provider: "discovery",
  id,
  name: id,
  description: null,
  trackCount: 30,
  artworkUrl: null,
  curator: "Aurral",
  ...extra,
});

const ids = (playlists: EditorialPlaylistSummary[]) =>
  playlists.map((p) => p.id);

const page = (extra: Partial<ExplorePage>): ExplorePage => ({
  name: "Rock",
  genres: [],
  forYou: [],
  genreCount: 0,
  decades: [],
  moods: [],
  scenes: [],
  labels: [],
  hasEditorialCatalog: true,
  sections: [],
  songs: [],
  music: [],
  ...extra,
});

describe("playlistsForYou", () => {
  it("puts a personal playlist in every third place, then each community pick in every fourth from the third", () => {
    const mixed = playlistsForYou(
      ["r1", "r2", "r3", "r4", "r5"].map((id) => playlist(id)),
      [playlist("new-to-you"), playlist("new-releases")],
      {
        playlists: [playlist("c1"), playlist("c2")],
        recommended: ["c2", "gone", "c1"],
      },
    );

    expect(ids(mixed)).toEqual([
      "new-to-you",
      "r1",
      "c2",
      "r2",
      "new-releases",
      "r3",
      "r4",
      "r5",
      "c1",
    ]);
  });
});

describe("libraryMixes", () => {
  it("leads with the time-of-day, On Repeat and era mixes, and leaves out empty ones", () => {
    const mixes = libraryMixes({
      discovery: [],
      canBridge: false,
      mixes: [
        playlist("daily-1"),
        playlist("rewind"),
        playlist("time-evening-rock"),
        playlist("on-repeat", { trackCount: 0 }),
        playlist("era-2000-rock"),
        playlist("unplayed"),
      ],
    });

    expect(ids(mixes)).toEqual([
      "time-evening-rock",
      "era-2000-rock",
      "rewind",
      "unplayed",
      "daily-1",
    ]);
  });
});

describe("artistsToExplore", () => {
  it("leads with each genre's best-ranked artist, then the rest in order", () => {
    const artist = (name: string, genre: string): DiscoveryArtist => ({
      id: "",
      name,
      tags: [genre],
      matchedTags: [],
      sourceArtist: null,
      sourceArtists: [],
      supportingSeeds: [],
      discoveryTier: null,
      discoveryDepth: 1,
      firstDiscoveredAt: null,
    });

    const row = artistsToExplore(
      [artist("A", "rock"), artist("B", "jazz"), artist("C", "rock")],
      new Set(),
    );

    expect(row.map(({ name }) => name)).toEqual(["A", "B", "C"]);
  });
});

describe("appendArtists", () => {
  const MBID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const artist = (name: string, id = ""): DiscoveryArtist => ({
    id,
    name,
    matchedTags: [],
    sourceArtist: null,
    sourceArtists: [],
    supportingSeeds: [],
    discoveryTier: null,
    discoveryDepth: 1,
    firstDiscoveredAt: null,
  });
  const entry = (
    action: "block_artist" | "less_like_this",
    artistName: string,
    artistId: string | null,
    sourceContext: string | null = null,
  ) => ({ id: artistName, action, artistName, artistId, sourceContext });

  it("leaves out blocked and turned-down artists and repeats, by MBID or by name", () => {
    const hidden = hiddenArtistKeys([
      entry("block_artist", "Blocked", MBID(1)),
      entry("less_like_this", "Turned Down", null, "dont_recommend"),
      entry("less_like_this", "Less Like", null, "discover"),
      entry("block_artist", "Same Name", MBID(2)),
    ]);
    const artists: DiscoveryArtist[] = [];

    appendArtists(
      artists,
      new Set(),
      [
        artist("Blocked", MBID(1)),
        artist("Turned Down"),
        artist("Less Like"),
        artist("Same Name", MBID(3)),
        artist("less like"),
      ],
      hidden,
    );

    expect(artists.map((a) => a.name)).toEqual(["Less Like", "Same Name"]);
  });
});

describe("channelPicks", () => {
  it("mixes in one community playlist of the page's genre per curator", () => {
    const picks = channelPicks(
      page({
        genre: "rock",
        sections: [
          {
            id: "picks",
            name: "Rock Picks",
            total: 3,
            playlists: [playlist("e1"), playlist("e2"), playlist("e3")],
          },
        ],
      }),
      {
        playlists: [
          playlist("c1", { provider: "community", curator: "@a" }),
          playlist("c2", { provider: "community", curator: "@a" }),
          playlist("c3", { provider: "community", curator: "@b" }),
          playlist("c4", { provider: "community", curator: "@c" }),
        ],
        recommended: [],
        styles: {
          c1: { genres: ["rock"], decades: [] },
          c2: { genres: ["rock"], decades: [] },
          c3: { genres: ["jazz"], decades: [] },
          c4: { genres: ["punk", "rock"], decades: [] },
        },
      },
    );

    expect(ids(picks)).toEqual(["e1", "e2", "c1", "e3", "c4"]);
  });
});

describe("matchingExploreTopics", () => {
  it("puts an exact name first and lists each topic once", () => {
    const topics = matchingExploreTopics(
      "rock",
      page({
        genres: [
          { id: "genre-indierock", name: "Indie Rock", image: null },
          { id: "genre-rock", name: "Rock", image: "/cover" },
        ],
      }),
      [
        { key: "rock", name: "Rock", decades: [] },
        { key: "punkrock", name: "Punk Rock", decades: [] },
        { key: "jazz", name: "Jazz", decades: [] },
      ],
    );

    expect(topics).toEqual([
      { id: "genre-rock", name: "Rock", image: "/cover" },
      { id: "genre-indierock", name: "Indie Rock", image: null },
      { id: "genre-punkrock", name: "Punk Rock", image: null },
    ]);
  });
});

describe("untilNextListeningPeriod", () => {
  const HOUR = 60 * 60 * 1000;

  it.each([
    ["4:30", 4, 30, 0.5 * HOUR],
    ["noon", 12, 0, 5 * HOUR],
    ["22:00", 22, 0, 7 * HOUR],
    ["23:30, to 5:00 the next day", 23, 30, 5.5 * HOUR],
  ])(
    "waits from %s until the next period starts",
    (_at, hours, minutes, ms) => {
      const now = new Date(2026, 11, 17, hours, minutes);
      expect(untilNextListeningPeriod(now)).toBe(ms);
    },
  );
});
