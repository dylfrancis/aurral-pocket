jest.mock("expo-localization", () => ({
  getCalendars: () => [{ timeZone: "America/New_York" }],
}));

jest.mock("@/lib/api/client", () => ({
  api: {
    get: jest.fn(() => Promise.resolve({ playlists: [], tracks: [] })),
    post: jest.fn(() => Promise.resolve({ tracks: [] })),
    put: jest.fn(() => Promise.resolve({ location: null })),
  },
}));

import { api } from "@/lib/api/client";
import {
  bridgeSongs,
  getCommunityPlaylists,
  getExploreArtists,
  getExplorePage,
  saveNearbyLocation,
  searchBridgeSongs,
  searchCatalogPlaylists,
} from "@/lib/api/explore";

const mockApi = api as unknown as Record<"get" | "post" | "put", jest.Mock>;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Explore's requests", () => {
  it.each([
    [
      "Explore's home on the phone's clock",
      () => getExplorePage(),
      "get",
      [
        "/discover/playlists/explore",
        {
          params: {
            category: undefined,
            section: undefined,
            timeZone: "America/New_York",
          },
        },
      ],
    ],
    [
      "one row of a genre in full",
      () => getExplorePage("genre-rock", "picks"),
      "get",
      [
        "/discover/playlists/explore",
        {
          params: {
            category: "genre-rock",
            section: "picks",
            timeZone: "America/New_York",
          },
        },
      ],
    ],
    [
      "community playlists with the listener's picks",
      () => getCommunityPlaylists(),
      "get",
      ["/discover/playlists/community", { params: { catalog: "aurral" } }],
    ],
    [
      "Aurral's own playlists by name",
      () => searchCatalogPlaylists("jazz"),
      "get",
      ["/search/playlists", { params: { q: "jazz", catalog: "aurral" } }],
    ],
    [
      "artists related to the shown ones",
      () => getExploreArtists(["a", "b"], 36),
      "get",
      ["/discover/explore", { params: { seeds: "a,b", position: 36 } }],
    ],
    [
      "Library songs to bridge",
      () => searchBridgeSongs("teardrop"),
      "get",
      ["/library/bridge", { params: { q: "teardrop" } }],
    ],
    [
      "a mix between two songs, avoiding the last one's middle",
      () => bridgeSongs({ from: 1, to: 2, length: 5, avoid: [3, 4, 5] }),
      "post",
      ["/library/bridge", { from: 1, to: 2, length: 5, avoid: [3, 4, 5] }],
    ],
    [
      "a ZIP saved as the shows' location",
      () => saveNearbyLocation({ mode: "zip", zip: "75001", country: "FR" }),
      "put",
      [
        "/discover/nearby-shows/location",
        { mode: "zip", zip: "75001", country: "FR" },
      ],
    ],
  ] as const)("asks for %s", async (_name, call, method, args) => {
    await call();
    expect(mockApi[method]).toHaveBeenCalledWith(...args);
  });
});
