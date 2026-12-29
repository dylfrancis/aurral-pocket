let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  ...jest.requireActual("@/lib/offline/network"),
  isOffline: () => mockOffline,
  useIsOffline: () => mockOffline,
}));

let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  ...require("@/test-support/expo-router-stack"),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({
    setOptions: () => {},
    addListener: () => () => {},
  }),
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("react-native-reanimated", () => {
  const { View, ScrollView } = require("react-native");
  return {
    __esModule: true,
    default: { View, ScrollView },
    useAnimatedReaction: jest.fn(),
    useAnimatedStyle: (style: () => unknown) => style(),
    useReducedMotion: () => false,
    useSharedValue: (value: number) => ({ value }),
    useAnimatedScrollHandler: () => () => {},
  };
});

jest.mock("react-native-worklets", () => ({ scheduleOnRN: jest.fn() }));

jest.mock("expo-router/react-navigation", () => ({
  ...jest.requireActual("expo-router/react-navigation"),
  useHeaderHeight: () => 0,
}));

const mockCoverArt = jest.fn(() => null);
jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: (props: { type: string; coverUrl?: string }) =>
    (mockCoverArt as jest.Mock)(props),
}));

// The server's page has its own tests.
jest.mock("@/components/artist/ArtistDetailLayout", () => {
  const { Text } = require("react-native");
  return { ArtistDetailLayout: () => <Text>From the server</Text> };
});
jest.mock("@/hooks/library/use-library-artist", () => ({
  ...jest.requireActual("@/hooks/library/use-library-artist"),
  useCanonicalArtist: () => ({ data: undefined, isPending: false }),
  useLibraryArtist: () => ({ data: undefined }),
}));
jest.mock("@/hooks/search/use-library-lookup", () => ({
  useLibraryLookup: () => ({ isInLibrary: () => true }),
}));

let mockSections = [{ id: "songs" }, { id: "discography" }];
jest.mock("@/hooks/library/use-artist-page-layout", () => ({
  useArtistPageLayout: () => ({ sections: mockSections }),
}));

jest.mock("@/lib/player/player", () => ({
  ...jest.requireActual("@/lib/player/player"),
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
}));

const mockOpenAlbumActions = jest.fn();
jest.mock("@/components/actions/item-actions-context", () => ({
  useItemActions: () => ({ openAlbum: mockOpenAlbumActions }),
}));
jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  AddToPlaylistSheet: () => null,
  useAddToPlaylist: () => ({ canAddToPlaylist: false, open: jest.fn() }),
}));
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => false,
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import ArtistRoute from "@/app/(app)/(tabs)/(activity,discover,favorites,flow,library,offline,playlists,recent,search)/artist/[mbid]";
import SavedSongsRoute from "@/app/(app)/(tabs)/(activity,discover,favorites,flow,library,offline,playlists,recent,search)/artist/saved-songs";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  forgetSavedLibrary,
  saveAlbum,
  saveSong,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { playQueueFrom } from "@/lib/player/player";
import { libraryKeys } from "@/lib/query-keys";
import type { PlayerTrack } from "@/lib/player/track-item";
import { downloads } from "@/test-support/expo-file-system";
import type { Artist, Track } from "@/lib/types/library";

const QUEEN = "0383dadf-2a4e-4d10-a46a-e9e041da8eb3";
const ARTIST = { mbid: QUEEN, name: "Queen" };

const JAZZ_ROUTE = {
  title: "Jazz",
  artistName: "Queen",
  artistMbid: QUEEN,
  albumMbid: "rg-jazz",
  coverUrl: "",
  libraryAlbumId: "12",
  artistId: "4",
};
const MUSTAPHA = {
  id: "71",
  mbid: "",
  trackName: "Mustapha",
  title: "Mustapha",
  trackNumber: 1,
  hasFile: true,
  size: 1_000,
  quality: "FLAC",
  streamPath: "/library/stream/12/71",
} as Track;

function song(id: string, title: string): PlayerTrack {
  return {
    id,
    title,
    artist: "Queen",
    album: "Singles",
    duration: 0,
    url: "https://music.example/stream",
    artwork: null,
    streamPath: `/library/stream/30/${id}`,
    coverPath: null,
    trackMbid: null,
    artistMbid: QUEEN,
    albumMbid: null,
    favorite: null,
  };
}

async function settle() {
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/**
 * Downloads what's being saved, then loses the connection. Android saves one
 * file at a time, so each lands before the next.
 */
async function finishDownloadsAndDisconnect() {
  await settle();
  while (downloads.length > 0) {
    downloads.shift()!.finish(1_000);
    await settle();
  }
  mockOffline = true;
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity } },
});
const page = (Route: () => React.JSX.Element) => (
  <QueryClientProvider client={client}>
    <Route />
  </QueryClientProvider>
);

/** The songs a play started with, the one it started on, and its options. */
function lastPlay() {
  const [items, startId, context, options] = (
    playQueueFrom as jest.Mock
  ).mock.calls.at(-1);
  return {
    titles: items.map(({ title }: PlayerTrack) => title),
    startId,
    context,
    options,
  };
}

beforeEach(async () => {
  jest.clearAllMocks();
  client.clear();
  mockOffline = false;
  mockParams = ARTIST;
  mockSections = [{ id: "songs" }, { id: "discography" }];
  setBaseUrl("https://music.example");
  setAuthToken("session-token");
  setSavedLibraryUser(1);
  await settle();
});

// The page is still up, and follows the saves as they go.
afterEach(async () => {
  await act(async () => {
    await forgetSavedLibrary();
    await setSavedLibraryUser(null);
  });
  setAuthToken(null);
  setBaseUrl("");
});

describe("the artist page offline", () => {
  it("opens a saved album's page, and its actions without the artist it's on", async () => {
    saveAlbum({ ref: "12", route: JAZZ_ROUTE, tracks: [MUSTAPHA] });
    await finishDownloadsAndDisconnect();
    await render(page(ArtistRoute));

    expect(screen.getByText("Saved Offline")).toBeTruthy();
    await fireEvent.press(screen.getByText("Jazz"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/album/[ref]",
      params: { ref: "12", ...JAZZ_ROUTE },
    });

    await fireEvent(screen.getByText("Jazz"), "longPress");
    expect(mockOpenAlbumActions).toHaveBeenCalledWith(
      expect.objectContaining({ ref: "12", showArtist: false }),
    );
  });

  it("plays the artist's songs from the one tapped, and everything with Play", async () => {
    saveAlbum({ ref: "12", route: JAZZ_ROUTE, tracks: [MUSTAPHA] });
    saveSong(song("s1", "Under Pressure"));
    saveSong(song("s2", "Flash"));
    await finishDownloadsAndDisconnect();
    await render(page(ArtistRoute));

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Flash" }));
      await settle();
    });
    const tapped = lastPlay();
    expect(tapped.startId).toBe("s2");
    expect([...tapped.titles].sort()).toEqual(["Flash", "Under Pressure"]);
    expect(tapped.context).toMatchObject({
      albumTitle: "Queen",
      artistMbid: QUEEN,
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Play Queen"));
      await settle();
    });
    const played = lastPlay();
    expect(played).toMatchObject({
      startId: "71",
      options: { shuffle: false },
    });
    expect(played.titles[0]).toBe("Mustapha");
    expect([...played.titles].sort()).toEqual([
      "Flash",
      "Mustapha",
      "Under Pressure",
    ]);
  });

  it("opens every saved song from Show All", async () => {
    const titles = ["One", "Two", "Three", "Four", "Five", "Six"];
    titles.forEach((title, index) => saveSong(song(`s${index}`, title)));
    await finishDownloadsAndDisconnect();
    const { rerender } = await render(page(ArtistRoute));

    await fireEvent.press(screen.getByText("Show All 6"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/artist/saved-songs",
      params: ARTIST,
    });

    await rerender(page(SavedSongsRoute));
    for (const title of titles) {
      expect(screen.getByRole("button", { name: title })).toBeTruthy();
    }
  });

  it("offers a song's album, and not the artist whose page it's on", async () => {
    saveAlbum({ ref: "12", route: JAZZ_ROUTE, tracks: [MUSTAPHA] });
    saveSong({ ...song("s1", "Bicycle Race"), albumRef: "12" });
    await finishDownloadsAndDisconnect();
    await render(page(ArtistRoute));

    await fireEvent.press(
      screen.getByLabelText("More actions for Bicycle Race"),
    );

    expect(screen.getByRole("button", { name: "Go to Album" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Go to Artist" })).toBeNull();
  });

  it("shows both sections in the order Settings keeps, even a hidden one", async () => {
    mockSections = [
      { id: "tags" },
      { id: "discography" },
      { id: "songs", enabled: false } as (typeof mockSections)[number],
    ];
    saveAlbum({ ref: "12", route: JAZZ_ROUTE, tracks: [MUSTAPHA] });
    saveSong(song("s1", "Flash"));
    await finishDownloadsAndDisconnect();
    await render(page(ArtistRoute));

    const shown = screen
      .getAllByText(/^(Jazz|Flash)$/)
      .map((node) => node.props.children);
    expect(shown).toEqual(["Jazz", "Flash"]);
  });

  it("says when nothing by the artist is on the phone", async () => {
    mockOffline = true;
    await render(page(ArtistRoute));

    expect(
      screen.getByText("Nothing by Queen is saved on this phone"),
    ).toBeTruthy();
  });
});

describe("losing the connection with the page open", () => {
  it("moves to the saved music, and back once it returns", async () => {
    saveSong(song("s1", "Flash"));
    await finishDownloadsAndDisconnect();
    mockOffline = false;
    const { rerender } = await render(page(ArtistRoute));
    expect(screen.getByText("From the server")).toBeTruthy();

    mockOffline = true;
    await rerender(page(ArtistRoute));
    expect(screen.getByText("Flash")).toBeTruthy();
    expect(screen.queryByText("From the server")).toBeNull();

    mockOffline = false;
    await rerender(page(ArtistRoute));
    expect(screen.getByText("From the server")).toBeTruthy();
  });

  it("keeps the photo the server's page showed, even if it opened offline", async () => {
    saveSong(song("s1", "Flash"));
    await finishDownloadsAndDisconnect();
    const { rerender } = await render(page(ArtistRoute));

    mockOffline = false;
    await rerender(page(ArtistRoute));
    await act(async () => {
      client.setQueryData(libraryKeys.canonicalArtist(QUEEN), {
        coverUrl: "/queen.webp",
      } as Artist);
    });
    mockOffline = true;
    await rerender(page(ArtistRoute));

    expect(mockCoverArt).toHaveBeenCalledWith(
      expect.objectContaining({ type: "artist", coverUrl: "/queen.webp" }),
    );
  });

  it("keeps the page it had when nothing by the artist is saved", async () => {
    const { rerender } = await render(page(ArtistRoute));

    mockOffline = true;
    await rerender(page(ArtistRoute));

    expect(screen.getByText("From the server")).toBeTruthy();
  });
});
