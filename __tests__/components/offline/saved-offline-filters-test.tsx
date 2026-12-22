const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  ...require("@/test-support/expo-router-stack"),
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({}),
}));
jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));
jest.mock("@/lib/player/player", () => ({
  ...jest.requireActual("@/lib/player/player"),
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@/components/flow/CollectionArtwork", () => ({
  CollectionArtwork: () => null,
}));

jest.mock("@/hooks/use-view-mode", () => require("@/test-support/view-mode"));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockOffline,
  useIsOffline: () => mockOffline,
  onNetworkChange: () => () => {},
  networkKnown: () => Promise.resolve(),
  isMetered: () => false,
  onMeteredChange: () => () => {},
}));

// What the server lists. Each screen's own hook is stood in for, so these
// tests are about the filter, not the server's paging or sorting.
let mockLibraryAlbums: unknown[] = [];
let mockTypedQuery = "";
jest.mock("@/hooks/library/use-album-grid", () => ({
  useAlbumGrid: () => {
    const { view, setShow, setStatus } =
      require("@/test-support/library-view").useLibraryView("albums", [
        "name-asc",
      ]);
    return {
      show: view.show,
      setShow,
      status: view.status,
      setStatus,
      items: mockLibraryAlbums,
      isLoading: false,
      refreshing: false,
      handleRefresh: jest.fn(),
      loadMore: jest.fn(),
      isFetchingNextPage: false,
      sortMode: "name-asc",
      setSortMode: jest.fn(),
      sortOptions: [],
      setSearchQuery: jest.fn(),
      typedQuery: mockTypedQuery,
      settledQuery: mockTypedQuery,
      hasUnderlyingItems: mockLibraryAlbums.length > 0,
    };
  },
}));

let mockArtistAlbums: unknown[] = [];
jest.mock("@/hooks/library/use-release-grid", () => ({
  useReleaseGrid: () => ({
    items: mockArtistAlbums,
    isLoading: false,
    refreshing: false,
    handleRefresh: jest.fn(),
    sortMode: "date-desc",
    setSortMode: jest.fn(),
    sortOptions: [],
    searchQuery: "",
    setSearchQuery: jest.fn(),
    hasUnderlyingItems: mockArtistAlbums.length > 0,
    artistName: "Radiohead",
    artistMbid: "artist-mb",
    rawAlbums: mockArtistAlbums,
  }),
}));
jest.mock("@/hooks/library/use-download-statuses", () => ({
  useDownloadStatuses: () => ({ data: undefined }),
}));

let mockPlaylists: unknown[] = [];
jest.mock("@/hooks/flow", () => ({
  useFlowStatusSuspense: () => {
    // As the real read ends with no connection.
    if (mockOffline) throw new Error("Network Error");
    return {
      data: {
        flows: [],
        flowStats: {},
        staticPlaylists: mockPlaylists,
        staticPlaylistStats: {},
      },
      refetch: jest.fn(),
    };
  },
}));

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render as renderScreen,
  screen,
} from "@testing-library/react-native";
import { AlbumsGridScreen } from "@/components/artist/AlbumsGridScreen";
import { LibraryAlbumsScreen } from "@/components/library/LibraryAlbumsScreen";
import LibraryPlaylistsScreen from "@/app/(app)/(tabs)/(library)/playlists";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  applyFavorites,
  forgetSavedLibrary,
  saveAlbum,
  savePlaylist,
  setFavoritesSave,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { playQueueFrom } from "@/lib/player/player";
import { downloads } from "@/test-support/expo-file-system";
import type { FlowJob, SharedPlaylist } from "@/lib/types/flow";
import type { Album, Track } from "@/lib/types/library";

/** Lets the saved library's reads, writes and downloads land. */
async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function finishDownloads() {
  await settle();
  while (downloads.length > 0) {
    downloads.shift()!.finish(1_000);
    await settle();
  }
}

/** Renders inside a query client, as the app always does. */
function render(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return renderScreen(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

function album(id: string, albumName: string): Album {
  return {
    id,
    canonicalId: id,
    artistId: "7",
    artistName: "Radiohead",
    mbid: `rg-${id}`,
    albumName,
    title: albumName,
    releaseDate: "2000-10-02",
    monitored: true,
    statistics: { trackCount: 1, sizeOnDisk: 1, percentOfTracks: 100 },
  };
}

function track(id: string): Track {
  return {
    id,
    mbid: `mb-${id}`,
    trackName: `Track ${id}`,
    title: `Track ${id}`,
    trackNumber: 1,
    hasFile: true,
    size: 1_000,
    quality: "FLAC",
    streamPath: `/library/canonical-stream/x/${id}`,
    streamFormat: "flac",
  };
}

function route(title: string) {
  return {
    title,
    artistName: "Radiohead",
    artistMbid: "artist-mb",
    albumMbid: "",
    coverUrl: "",
    libraryAlbumId: "",
    artistId: "",
  };
}

function playlist(id: string, name: string): SharedPlaylist {
  return {
    id,
    name,
    sourceName: null,
    sourceFlowId: null,
    trackCount: 1,
    recordHistory: true,
    ownerUserId: 1,
    showTrackAvailability: false,
    importSource: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

const KID_A = album("12", "Kid A");
const HAIL = album("14", "Hail to the Thief");

async function saveEverything() {
  // One with the library's record, one from what the page was opened with.
  saveAlbum({
    ref: "12",
    route: route("Kid A"),
    tracks: [track("71")],
    album: KID_A,
  });
  saveAlbum({ ref: "13", route: route("OK Computer"), tracks: [track("81")] });
  savePlaylist({
    playlist: playlist("pl-1", "Road Trip"),
    jobs: [{ id: "job-1", status: "done" } as FlowJob],
  });
  await finishDownloads();
}

async function pick(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
}

beforeEach(async () => {
  setBaseUrl("https://music.example");
  setAuthToken("session-token");
  setSavedLibraryUser(1);
  await settle();
  await saveEverything();
  mockLibraryAlbums = [HAIL];
  mockArtistAlbums = [KID_A, HAIL];
  mockPlaylists = [playlist("pl-1", "Road Trip"), playlist("pl-2", "Gym")];
  mockTypedQuery = "";
});

afterEach(async () => {
  mockOffline = false;
  mockPush.mockClear();
  await forgetSavedLibrary();
  setSavedLibraryUser(null);
});

describe("Library › Albums", () => {
  it("lists the saved albums from the phone, searched there, and opens the page each was saved from", async () => {
    await render(<LibraryAlbumsScreen />);
    expect(screen.getByText("Hail to the Thief")).toBeTruthy();

    await pick("Saved Offline");

    // The server's page doesn't hold them; the phone does.
    expect(screen.queryByText("Hail to the Thief")).toBeNull();
    expect(screen.getByText("Kid A")).toBeTruthy();
    expect(screen.getByText("OK Computer")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByText("Kid A"));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/album/[ref]",
      params: { ref: "12", ...route("Kid A") },
    });
  });

  it("searches the saved albums on the phone", async () => {
    mockTypedQuery = "comp";
    await render(<LibraryAlbumsScreen />);

    await pick("Saved Offline");

    expect(screen.getByText("OK Computer")).toBeTruthy();
    expect(screen.queryByText("Kid A")).toBeNull();
  });

  it("with no connection, shows the saved albums by itself and holds All Albums back", async () => {
    mockOffline = true;
    await render(<LibraryAlbumsScreen />);

    expect(screen.getByText("Kid A")).toBeTruthy();
    expect(screen.queryByText("Hail to the Thief")).toBeNull();
    expect(
      screen.getByLabelText("Saved Offline").props.accessibilityState,
    ).toEqual({ checked: true, disabled: false });
    expect(
      screen.getByLabelText("All Albums").props.accessibilityState,
    ).toEqual({ checked: false, disabled: true });
  });

  it("offers no Saved Offline view for a genre, whose saves aren't known", async () => {
    await render(<LibraryAlbumsScreen genre="Electronic" />);

    expect(screen.queryByLabelText("Saved Offline")).toBeNull();
  });
});

describe("Favorite Albums", () => {
  it("with no connection, lists only the favorite albums on the phone and plays their files", async () => {
    await setFavoritesSave("songs-and-albums");
    await applyFavorites({
      songs: [],
      albums: [
        {
          ref: "15",
          route: route("Amnesiac"),
          album: album("15", "Amnesiac"),
          tracks: [track("91")],
        },
      ],
    });
    await finishDownloads();
    mockOffline = true;

    await render(<LibraryAlbumsScreen favorites />);

    expect(screen.getByText("Amnesiac")).toBeTruthy();
    // Saved by hand, and not favorites.
    expect(screen.queryByText("Kid A")).toBeNull();

    await pick("Play Favorite Albums");

    const [queue, , context] = (playQueueFrom as jest.Mock).mock.calls[0];
    expect(queue.map((item: { title: string }) => item.title)).toEqual([
      "Track 91",
    ]);
    expect(context).toMatchObject({ albumTitle: "Favorite Albums" });
  });
});

describe("Artist › Albums", () => {
  it("narrows the artist's albums to the saved ones", async () => {
    await render(<AlbumsGridScreen />);

    await pick("Saved Offline");

    expect(screen.getByText("Kid A")).toBeTruthy();
    expect(screen.queryByText("Hail to the Thief")).toBeNull();
  });
});

describe("Library › Playlists", () => {
  it("narrows the playlists to the saved ones", async () => {
    await render(<LibraryPlaylistsScreen />);
    expect(screen.getByText("Gym")).toBeTruthy();

    await pick("Saved Offline");

    expect(screen.getByText("Road Trip")).toBeTruthy();
    expect(screen.queryByText("Gym")).toBeNull();
  });

  it("with no connection, lists the saved playlists from the phone and holds All Playlists back", async () => {
    mockOffline = true;
    await render(<LibraryPlaylistsScreen />);

    expect(screen.getByText("Road Trip")).toBeTruthy();
    expect(screen.queryByText("Gym")).toBeNull();
    // How far the server got with its downloads isn't known offline.
    expect(screen.queryByText(/ ready$/)).toBeNull();
    expect(
      screen.getByLabelText("Saved Offline").props.accessibilityState,
    ).toEqual({ checked: true, disabled: false });
    expect(
      screen.getByLabelText("All Playlists").props.accessibilityState,
    ).toEqual({ checked: false, disabled: true });

    await act(async () => {
      fireEvent.press(screen.getByText("Road Trip"));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/playlist/[id]",
      params: { id: "pl-1" },
    });
  });

  it("with no connection, shows the saved playlists as a grid too", async () => {
    mockOffline = true;
    await render(<LibraryPlaylistsScreen />);
    expect(screen.getByText("Playlist")).toBeTruthy();

    await pick("Grid");

    // A card has no kind chip, and keeps the saved mark.
    expect(screen.queryByText("Playlist")).toBeNull();
    expect(screen.getByText("Road Trip")).toBeTruthy();
    expect(screen.getByText("1 track")).toBeTruthy();
    expect(screen.getByLabelText("Saved offline")).toBeTruthy();
    expect(screen.queryByText("Gym")).toBeNull();
  });
});
