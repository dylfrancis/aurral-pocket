import {
  parseQueuePage,
  sourcePage,
  stationPage,
} from "@/lib/player/queue-page";
import type { PlayerTrack } from "@/lib/player/track-item";

const MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

describe("parseQueuePage", () => {
  it("reads a saved page back", () => {
    const page = { pathname: "/flow/[id]", params: { id: "flow-1" } };
    expect(parseQueuePage(JSON.parse(JSON.stringify(page)))).toEqual(page);
  });

  it.each([
    ["a page this version doesn't have", { pathname: "/gone", params: {} }],
    ["a page with no params", { pathname: "/songs" }],
    ["a queue saved without one", undefined],
  ])("is null for %s", (_case, raw) => {
    expect(parseQueuePage(raw)).toBeNull();
  });
});

describe("stationPage", () => {
  const song = { album: "Dummy", albumRef: "30" } as PlayerTrack;

  it.each([
    {
      case: "an album's station",
      station: { seed: { albumIds: ["30"] }, label: "Dummy" },
      page: { pathname: "/album/[ref]", params: { ref: "30", title: "Dummy" } },
    },
    {
      case: "an artist's station",
      station: {
        seed: { artists: [{ id: "7", mbid: MBID }] },
        label: "Portishead",
      },
      page: {
        pathname: "/artist/[mbid]",
        params: { mbid: MBID, name: "Portishead" },
      },
    },
    {
      case: "a song's station, by its album",
      station: { seed: { trackIds: ["81"] }, label: "Roads" },
      first: song,
      page: { pathname: "/album/[ref]", params: { ref: "30", title: "Dummy" } },
    },
    {
      case: "Your Radio, which has none",
      station: { seed: { trackIds: ["81", "82"] }, label: "Your" },
      page: null,
    },
  ])("finds the page of $case", ({ station, first, page }) => {
    expect(stationPage(station, first)).toEqual(page);
  });
});

describe("sourcePage", () => {
  it.each([
    ["album", "30", "/album/[ref]", { ref: "30", title: "Mix" }],
    ["release", MBID, "/release/[mbid]", { mbid: MBID, title: "Mix" }],
    ["artist-all", MBID, "/artist/[mbid]", { mbid: MBID, name: "Mix" }],
    ["playlist", "p1", "/playlist/[id]", { id: "p1" }],
    ["flow", "f1", "/flow/[id]", { id: "f1" }],
    [
      "mix-playlist",
      "daily-1",
      "/editorial/[provider]/[id]",
      { provider: "mix", id: "daily-1", name: "Mix" },
    ],
    [
      "discovery-playlist",
      "genre-rock",
      "/editorial/[provider]/[id]",
      { provider: "discovery", id: "genre-rock", name: "Mix" },
    ],
    ["trending-songs", "x", "/trending/[chart]", { chart: "songs" }],
    ["trending-genre", 132, "/trending/[chart]", { chart: "132" }],
  ])("opens another player's %s", (type, id, pathname, params) => {
    expect(sourcePage({ type, id, label: "Mix" })).toEqual({
      pathname,
      params,
    });
  });

  it("is null for a source with no page here", () => {
    expect(sourcePage({ type: "queue", id: "Mix", label: "Mix" })).toBeNull();
  });
});
