jest.mock("burnt", () => ({ toast: jest.fn() }));

// Online unless a test takes the connection away.
let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockOffline,
  useIsOffline: () => mockOffline,
  onNetworkChange: () => () => {},
  networkKnown: () => Promise.resolve(),
  isMetered: () => false,
  onMeteredChange: () => () => {},
}));

let mockUser: {
  id?: number;
  role: string;
  permissions: {
    accessPlaylists: boolean;
    addAlbum?: boolean;
    deleteAlbum?: boolean;
    deleteTrack?: boolean;
  };
};
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    serverUrl: "http://server",
    token: "token",
    user: mockUser,
  }),
}));

jest.mock("@/lib/api/flow", () => ({
  ...jest.requireActual("@/lib/api/flow"),
  addSharedPlaylistTracks: jest.fn(() =>
    Promise.resolve({ playlistId: "pl-1", operationId: "op-2" }),
  ),
  getPlaylistRecommendations: jest.fn(),
  deleteSharedPlaylist: jest.fn(() => Promise.resolve()),
  deleteSharedPlaylistTrack: jest.fn(() => Promise.resolve()),
  cancelTrackJob: jest.fn(),
  getFlowStatus: jest.fn(),
  getPlaylistJobs: jest.fn(),
  researchFlowTrack: jest.fn(() => Promise.resolve()),
  researchSharedPlaylistTrack: jest.fn(() => Promise.resolve()),
  setPlaylistRecordHistory: jest.fn(() => Promise.resolve()),
  setPlaylistTrackAvailability: jest.fn(() => Promise.resolve()),
  updateSharedPlaylist: jest.fn(() =>
    Promise.resolve({ playlistId: "pl-1", operationId: "op-1" }),
  ),
  getPublicPlaylists: jest.fn(() =>
    Promise.resolve({ available: false, handle: null, playlistIds: [] }),
  ),
  makePlaylistPublic: jest.fn(),
  getPlaylistPeople: jest.fn(() => Promise.resolve([])),
  addPlaylistMember: jest.fn(),
  removePlaylistMember: jest.fn(() => Promise.resolve([])),
}));

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getAlbumCover: jest.fn(() => Promise.resolve({ images: [] })),
  getActiveLibraryDownloads: jest.fn(() =>
    Promise.resolve({ albums: [], artists: [], tracks: [] }),
  ),
  getLibraryFavorites: jest.fn(() =>
    Promise.resolve({
      artists: [],
      albums: [],
      tracks: [],
      playlistSongIds: [],
    }),
  ),
  requestTrackDownload: jest.fn(),
}));

let mockCurrentTrackId: string | null = null;
jest.mock("@/lib/player/player", () => ({
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
  playItemsNext: jest.fn(() => Promise.resolve(1)),
  addItemsToQueue: jest.fn(() => Promise.resolve(1)),
  setQueuedAlbumCovers: jest.fn(() => Promise.resolve()),
  isPlayerOn: (id: string) => id === mockCurrentTrackId,
  usePlaybackStateOf: (id: string) =>
    id === mockCurrentTrackId ? "playing" : null,
}));

jest.mock("@/components/library/PlayingBars", () => ({
  PlayingBars: () => {
    const { Text } = require("react-native");
    return <Text>Now playing</Text>;
  },
}));

// The test's Reanimated stub has none of what the skeleton animates with.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

// A test id carrying the URL, so a test can tell which image a row loaded.
jest.mock("expo-image", () => {
  const { View } = require("react-native");
  return {
    Image: ({ source }: { source?: { uri?: string } }) => (
      <View testID={`image:${source?.uri}`} />
    ),
  };
});

let mockSearchBar: {
  onChangeText: (event: { nativeEvent: { text: string } }) => void;
};
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text, View } = require("react-native");
  // The native menu renders nothing under Jest, so each action renders as a
  // pressable labelled by its title, inside a group named like the menu.
  const { isMenuActionOn } = require("@/test-support/menu-action");
  const MenuAction = ({ children, onPress, isOn, icon, disabled }: any) =>
    React.createElement(
      Pressable,
      {
        accessibilityRole: "menuitem",
        accessibilityState: {
          checked: isMenuActionOn({ isOn, icon }),
          disabled: !!disabled,
        },
        onPress: disabled ? undefined : onPress,
      },
      React.createElement(Text, null, children),
    );
  const Menu = ({ accessibilityLabel, children }: any) =>
    React.createElement(View, { accessibilityLabel }, children);
  const Passthrough = ({ children }: any) =>
    React.createElement(React.Fragment, null, children);
  // A toolbar button renders as a pressable named by its label.
  const Button = ({ accessibilityLabel, disabled, onPress }: any) =>
    React.createElement(Pressable, {
      accessibilityRole: "button",
      accessibilityLabel,
      accessibilityState: { disabled: !!disabled },
      onPress: disabled ? undefined : onPress,
    });
  const Toolbar = Object.assign(Passthrough, {
    Button,
    Menu,
    MenuAction,
  });
  return {
    useFocusEffect: jest.fn(),
    useLocalSearchParams: () => ({ id: "pl-1" }),
    useNavigation: () => ({ setOptions: jest.fn() }),
    useRouter: () => ({ back: mockBack, push: mockPush }),
    Stack: {
      Screen: () => null,
      Toolbar,
      SearchBar: (props: any) => {
        mockSearchBar = props;
        return null;
      },
    },
  };
});

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
  useIsFocused: () => true,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@/lib/api/search", () => ({
  ...jest.requireActual("@/lib/api/search"),
  getEditorialLinks: jest.fn(() =>
    Promise.resolve({ artistMbid: "artist-mbid", albumMbid: "album-mbid" }),
  ),
}));

// A layout runs its check at once, and finds the view on the screen.
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args),
  scheduleOnUI: (fn: () => void) => fn(),
}));

jest.mock("react-native-reanimated", () => {
  const { FlatList, View } = require("react-native");
  return {
    __esModule: true,
    default: { FlatList, View },
    useSharedValue: (value: unknown) => {
      const shared = {
        value,
        get: () => shared.value,
        set: (next: unknown) => {
          shared.value = next;
        },
      };
      return shared;
    },
    useAnimatedScrollHandler: () => () => {},
    useAnimatedRef: () => ({ current: null }),
    useAnimatedReaction: jest.fn(),
    measure: () => ({
      x: 0,
      y: 0,
      width: 400,
      height: 600,
      pageX: 0,
      pageY: 300,
    }),
  };
});

jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  AddToPlaylistSheet: () => null,
  useAddToPlaylist: () => ({
    canAddToPlaylist: false,
    track: null,
    open: jest.fn(),
    close: jest.fn(),
  }),
}));

jest.mock("@/components/detail/ScrollHeaderTitle", () => ({
  ScrollHeaderTitle: () => null,
}));

jest.mock("@/components/player/CoverTintBackdrop", () => ({
  CoverTintBackdrop: () => null,
}));

import React from "react";
import { Alert } from "react-native";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { PlaylistDetailScreen } from "@/components/flow/PlaylistDetailScreen";
import {
  addPlaylistMember,
  addSharedPlaylistTracks,
  cancelTrackJob,
  deleteSharedPlaylist,
  deleteSharedPlaylistTrack,
  getFlowStatus,
  getPlaylistJobs,
  getPlaylistPeople,
  getPlaylistRecommendations,
  getPublicPlaylists,
  makePlaylistPublic,
  removePlaylistMember,
  researchFlowTrack,
  researchSharedPlaylistTrack,
  setPlaylistRecordHistory,
  setPlaylistTrackAvailability,
  updateSharedPlaylist,
} from "@/lib/api/flow";
import { ApiError, setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  getAlbumCover,
  getLibraryFavorites,
  requestTrackDownload,
} from "@/lib/api/library";
import {
  playItemsNext,
  playQueueFrom,
  setQueuedAlbumCovers,
} from "@/lib/player/player";
import { getEditorialLinks } from "@/lib/api/search";
import type {
  FlowJob,
  FlowStatusSnapshot,
  PlaylistRecommendation,
} from "@/lib/types/flow";
import {
  forgetSavedLibrary,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import {
  downloads,
  fakeFileText,
  resetFileSystem,
} from "@/test-support/expo-file-system";

/** The saves record as the last write left it. */
function savedRecord() {
  return JSON.parse(
    fakeFileText("file:///documents/saved-offline.json") ?? "{}",
  );
}

const mockPlayQueueFrom = playQueueFrom as jest.Mock;
const mockGetAlbumCover = getAlbumCover as jest.Mock;
const mockSetQueuedAlbumCovers = setQueuedAlbumCovers as jest.Mock;

function job(id: string, overrides: Partial<FlowJob> = {}): FlowJob {
  return {
    id,
    playlistType: "pl-1",
    artistName: `Artist ${id}`,
    trackName: `Track ${id}`,
    albumName: `Album ${id}`,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    status: "done",
    libraryOwned: false,
    favoriteId: `shared-song:pl-1:${id}`,
    ...overrides,
  };
}

const PLAYLIST = {
  id: "pl-1",
  name: "Road Trip",
  sourceName: "Chill",
  sourceFlowId: "flow-1",
  trackCount: 3,
  recordHistory: true,
};

function serve({
  jobs = [job("a"), job("b", { status: "downloading" }), job("c")],
  stats = { done: 2, total: 3 },
  playlist = {},
}: { jobs?: FlowJob[]; stats?: object; playlist?: object } = {}) {
  (getFlowStatus as jest.Mock).mockResolvedValue({
    flows: [],
    staticPlaylists: [{ ...PLAYLIST, ...playlist }],
    staticPlaylistStats: { "pl-1": stats },
  } as unknown as FlowStatusSnapshot);
  (getPlaylistJobs as jest.Mock).mockResolvedValue(jobs);
}

const clients: QueryClient[] = [];

async function renderPage() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(client);
  await render(
    <QueryClientProvider client={client}>
      <React.Suspense fallback={null}>
        <PlaylistDetailScreen />
      </React.Suspense>
    </QueryClientProvider>,
  );
}

async function open() {
  await renderPage();
  await screen.findByText("Track a");
}

/** Opens a track's sheet from its ⋯. */
function openTrackSheet(trackName: string) {
  return fireEvent.press(
    screen.getByLabelText(`More actions for ${trackName}`),
  );
}

async function pressTrackMenu(trackName: string, action: string) {
  await openTrackSheet(trackName);
  return fireEvent.press(screen.getByRole("button", { name: action }));
}

function suggestion(
  id: string,
  overrides: Partial<PlaylistRecommendation> = {},
): PlaylistRecommendation {
  return {
    artistName: `Suggested Artist ${id}`,
    trackName: `Suggested ${id}`,
    albumName: `Suggested Album ${id}`,
    durationMs: 180000,
    preview_url: `/api/preview/${id}`,
    artworkUrl: null,
    deezerAlbumId: null,
    artistMbid: `artist-${id}`,
    albumMbid: `album-${id}`,
    trackMbid: `track-${id}`,
    owned: null,
    ...overrides,
  };
}

/** A suggestion the Library has, which plays as the Library's song. */
function ownedSuggestion(id: string) {
  return suggestion(id, {
    owned: {
      id: `lib-${id}`,
      title: `Suggested ${id}`,
      artist: `Suggested Artist ${id}`,
      album: `Suggested Album ${id}`,
      streamPath: `/library/stream/lib-${id}`,
      streamFormat: null,
      quality: null,
      durationMs: 180000,
      artistMbid: `artist-${id}`,
      albumMbid: `album-${id}`,
      trackMbid: `track-${id}`,
      libraryTrackId: 7,
      libraryAlbumId: 3,
      libraryArtistId: null,
      artworkUrl: null,
      artworkSource: "album",
    },
  });
}

function suggest(
  tracks: PlaylistRecommendation[],
  source: "playlist" | "discover" = "playlist",
) {
  (getPlaylistRecommendations as jest.Mock).mockResolvedValue({
    source,
    tracks,
  });
}

function numbered(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) =>
    suggestion(`${prefix}${index + 1}`),
  );
}

/** Lays the section out, which finds it on the screen. */
function layOutRecommended() {
  // Layout doesn't bubble, so it goes to the view that listens for it.
  let target = screen.getByText("Recommended");
  while (!target.props.onLayout && target.parent) target = target.parent;
  return fireEvent(target, "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } },
  });
}

async function openRecommended() {
  await open();
  await layOutRecommended();
}

function confirmAlert(buttonText: string) {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] ?? [];
  const button = buttons.find(
    (entry: { text: string }) => entry.text === buttonText,
  );
  return act(async () => button.onPress());
}

beforeEach(() => {
  jest.clearAllMocks();
  setBaseUrl("http://server");
  setAuthToken("token");
  mockUser = {
    role: "user",
    permissions: { accessPlaylists: true, addAlbum: true },
  };
  mockCurrentTrackId = null;
  mockOffline = false;
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  serve();
  suggest([]);
});

afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

describe("PlaylistDetailScreen", () => {
  it("refuses a deep link without accessPlaylists, requesting nothing", async () => {
    mockUser = { role: "user", permissions: { accessPlaylists: false } };

    await renderPage();

    expect(screen.getByText("You don't have access to Playlists")).toBeTruthy();
    expect(getFlowStatus).not.toHaveBeenCalled();
    expect(getPlaylistJobs).not.toHaveBeenCalled();
  });

  it("says so when the playlist no longer exists", async () => {
    (getFlowStatus as jest.Mock).mockResolvedValue({
      flows: [],
      staticPlaylists: [],
    });

    await renderPage();

    expect(
      await screen.findByText("This playlist no longer exists"),
    ).toBeTruthy();
  });

  it("shows the playlist's source and how much of it is ready", async () => {
    await open();

    expect(screen.getByText("from Chill")).toBeTruthy();
    expect(screen.getByText("3 tracks · 2 ready")).toBeTruthy();
    expect(screen.getByText("Downloading")).toBeTruthy();
  });

  it("lists a track with no file under its badge and as a preview", async () => {
    serve({ jobs: [job("a"), job("b", { status: "failed" })] });
    await open();

    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getAllByText("Preview")).toHaveLength(1);
  });

  it("hearts only the tracks starred as this playlist's songs", async () => {
    (getLibraryFavorites as jest.Mock).mockResolvedValueOnce({
      artists: [],
      albums: [],
      tracks: [],
      playlistSongIds: ["shared-song:pl-1:c"],
    });
    await open();

    expect(await screen.findByLabelText("Favorite")).toBeTruthy();
    expect(screen.getAllByLabelText("Favorite")).toHaveLength(1);
  });

  it("claims no ready count when the server sent no stats", async () => {
    (getFlowStatus as jest.Mock).mockResolvedValue({
      flows: [],
      staticPlaylists: [PLAYLIST],
    });

    await open();

    expect(screen.getByText("3 tracks")).toBeTruthy();
  });

  it("drops the ready count once every track is ready", async () => {
    serve({ stats: { done: 3, total: 3 } });

    await open();

    expect(screen.getByText("3 tracks")).toBeTruthy();
  });

  describe("album covers", () => {
    const coverUrl = (mbid: string) => `https://img.example/${mbid}.jpg`;
    const coverOf = (mbid: string) => ({
      images: [{ image: coverUrl(mbid), front: true }],
    });

    beforeEach(() => {
      mockGetAlbumCover.mockImplementation((mbid: string) =>
        Promise.resolve(coverOf(mbid)),
      );
    });

    afterEach(() => {
      mockGetAlbumCover.mockReset();
      mockGetAlbumCover.mockResolvedValue({ images: [] });
    });

    it("shows each track's own album cover in its row", async () => {
      serve({
        jobs: [
          job("a", { albumMbid: "album-a" }),
          job("c", { albumMbid: "album-c" }),
        ],
      });

      await open();

      expect(
        await screen.findByTestId(`image:${coverUrl("album-a")}`),
      ).toBeTruthy();
      expect(
        await screen.findByTestId(`image:${coverUrl("album-c")}`),
      ).toBeTruthy();
      expect(mockGetAlbumCover).toHaveBeenCalledWith("album-a", {
        artistName: "Artist a",
        albumTitle: "Album a",
      });
    });

    it("shows artwork uploaded for a track rather than its album's", async () => {
      serve({
        jobs: [
          job("a", {
            albumMbid: "album-a",
            artworkUrl: "/api/playlists/track-artwork/a?v=1",
          }),
        ],
      });

      await open();

      expect(
        await screen.findByTestId(
          "image:http://server/api/playlists/track-artwork/a?v=1&w=128",
        ),
      ).toBeTruthy();
      expect(mockGetAlbumCover).not.toHaveBeenCalled();
    });

    it("starts a track with the cover its row loaded, not the playlist's", async () => {
      serve({ jobs: [job("a", { albumMbid: "album-a" })] });
      await open();
      await screen.findByTestId(`image:${coverUrl("album-a")}`);

      await fireEvent.press(screen.getByText("Play"));

      const [track] = mockPlayQueueFrom.mock.calls[0][0];
      expect(track.artwork).toBe(coverUrl("album-a"));
      expect(track.coverPath).toBeNull();
    });

    it("plays without waiting for a cover, then hands it to the player", async () => {
      let release = () => {};
      const arrived = new Promise<void>((resolve) => {
        release = resolve;
      });
      mockGetAlbumCover.mockImplementation(async (mbid: string) => {
        await arrived;
        return coverOf(mbid);
      });
      serve({ jobs: [job("a", { albumMbid: "album-a" })] });
      await open();

      await fireEvent.press(screen.getByText("Play"));

      expect(mockPlayQueueFrom).toHaveBeenCalledTimes(1);
      expect(mockSetQueuedAlbumCovers).not.toHaveBeenCalled();

      await act(async () => release());

      await waitFor(() =>
        expect(mockSetQueuedAlbumCovers).toHaveBeenCalledWith(
          new Map([["album-a", coverUrl("album-a")]]),
        ),
      );
    });

    it("gets to every album in a big playlist", async () => {
      const mbids = Array.from({ length: 13 }, (_, i) => `album-${i}`);
      let release = () => {};
      const arrived = new Promise<void>((resolve) => {
        release = resolve;
      });
      mockGetAlbumCover.mockImplementation(async (mbid: string) => {
        await arrived;
        return coverOf(mbid);
      });
      serve({
        jobs: mbids.map((albumMbid) => job(albumMbid, { albumMbid })),
      });
      await renderPage();
      await screen.findByText("Track album-0");

      await fireEvent.press(screen.getByText("Play"));
      await act(async () => release());

      await waitFor(() => {
        const handedOver = mockSetQueuedAlbumCovers.mock.calls.flatMap(
          ([covers]: [Map<string, string>]) => [...covers.keys()],
        );
        expect(handedOver.sort()).toEqual([...mbids].sort());
      });
    });
  });

  describe("playing", () => {
    const queuedIds = () =>
      mockPlayQueueFrom.mock.calls[0][0].map((item: { id: string }) => item.id);

    it("plays every track in order from the first, with shuffle off", async () => {
      await open();

      await fireEvent.press(screen.getByText("Play"));

      expect(queuedIds()).toEqual(["a", "b", "c"]);
      expect(mockPlayQueueFrom.mock.calls[0][1]).toBe("a");
      expect(mockPlayQueueFrom.mock.calls[0][3]).toEqual({ shuffle: false });
      // The context is what keeps the queue playing once the page closes.
      expect(mockPlayQueueFrom.mock.calls[0][2]).toMatchObject({
        albumTitle: "Road Trip",
      });
    });

    it("plays from a tapped track, with the rest queued around it and shuffle as it was", async () => {
      await open();

      await fireEvent.press(screen.getByText("Track c"));

      expect(queuedIds()).toEqual(["a", "b", "c"]);
      expect(mockPlayQueueFrom.mock.calls[0][1]).toBe("c");
      expect(mockPlayQueueFrom.mock.calls[0][3].shuffle).toBeUndefined();
    });

    it.each(["saved", "pending", "downloading", "failed"] as const)(
      "plays a preview of a tapped %s track",
      async (status) => {
        serve({ jobs: [job("a"), job("s", { status })] });
        await open();

        await fireEvent.press(screen.getByText("Track s"));

        const [queue, startId] = mockPlayQueueFrom.mock.calls[0];
        expect(startId).toBe("s");
        expect(queue[1]).toMatchObject({
          id: "s",
          artist: "Artist s",
          isPreview: true,
        });
      },
    );

    it("does nothing for a blocked track, and leaves it out of the queue", async () => {
      serve({ jobs: [job("a"), job("b", { status: "blocked" })] });
      await open();

      await fireEvent.press(screen.getByText("Track b"));
      expect(mockPlayQueueFrom).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByText("Play"));
      expect(queuedIds()).toEqual(["a"]);
    });

    it("turns shuffle on for the new queue", async () => {
      await open();

      await fireEvent.press(screen.getByLabelText("Shuffle Road Trip"));

      await waitFor(() => expect(mockPlayQueueFrom).toHaveBeenCalled());
      expect(mockPlayQueueFrom.mock.calls[0][3]).toEqual({ shuffle: true });
    });

    it("can't play a playlist with only blocked tracks", async () => {
      serve({ jobs: [job("a", { status: "blocked" })], stats: { done: 0 } });
      await open();

      await fireEvent.press(screen.getByText("Play"));

      expect(mockPlayQueueFrom).not.toHaveBeenCalled();
    });

    it("reads the session token when tapped, not when the page opened", async () => {
      await open();
      setAuthToken("rotated-token");

      await fireEvent.press(screen.getByText("Play"));

      expect(mockPlayQueueFrom.mock.calls[0][0][0].url).toContain(
        "token=rotated-token",
      );
    });

    it("says so when playback fails", async () => {
      mockPlayQueueFrom.mockRejectedValueOnce(new Error("engine said no"));
      await open();

      await fireEvent.press(screen.getByText("Play"));

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Playback failed",
          message: "engine said no",
          preset: "error",
        }),
      );
    });

    it("marks the track the player is on", async () => {
      mockCurrentTrackId = "c";

      await open();

      expect(screen.getByText("Now playing")).toBeTruthy();
    });
  });

  describe("searching", () => {
    const search = (text: string) =>
      act(async () => mockSearchBar.onChangeText({ nativeEvent: { text } }));

    it.each([
      ["track", "track c"],
      ["artist", "ARTIST C"],
      ["album", " album c "],
    ])("finds a track by its %s", async (_field, query) => {
      await open();

      await search(query);

      expect(screen.getByText("Track c")).toBeTruthy();
      expect(screen.queryByText("Track a")).toBeNull();
    });

    it("keeps a result's number from the whole playlist", async () => {
      await open();

      await search("track c");

      expect(screen.getByText("3")).toBeTruthy();
      expect(screen.queryByText("1")).toBeNull();
    });

    it("queues the whole playlist when a result is played", async () => {
      await open();
      await search("track c");

      await fireEvent.press(screen.getByText("Track c"));

      expect(
        mockPlayQueueFrom.mock.calls[0][0].map(
          (item: { id: string }) => item.id,
        ),
      ).toEqual(["a", "b", "c"]);
      expect(mockPlayQueueFrom.mock.calls[0][1]).toBe("c");
    });

    it("hides the cover and play row while searching, so results show", async () => {
      await open();

      await search("track");

      expect(screen.queryByText("Play")).toBeNull();
      await search("");
      expect(screen.getByText("Play")).toBeTruthy();
    });

    it("says so when nothing matches", async () => {
      await open();

      await search("polka");

      expect(screen.getByText("No results matching “polka”")).toBeTruthy();
    });

    it("keeps its handler stable, so typing can't rebuild the header", async () => {
      await open();
      const before = mockSearchBar.onChangeText;

      await search("track");

      expect(mockSearchBar.onChangeText).toBe(before);
    });
  });

  it("opens the editor for this playlist", async () => {
    await open();

    await fireEvent.press(screen.getByLabelText("Edit Road Trip"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/playlist-edit",
      params: { id: "pl-1" },
    });
  });

  describe("removing a track", () => {
    it("asks first, then removes the track", async () => {
      await open();

      await pressTrackMenu("Track a", "Remove Track");
      expect(deleteSharedPlaylistTrack).not.toHaveBeenCalled();
      await confirmAlert("Remove");

      expect(deleteSharedPlaylistTrack).toHaveBeenCalledWith("pl-1", "a");
    });

    it("removes a failed track too, which can't be played", async () => {
      serve({ jobs: [job("a"), job("b", { status: "failed" })] });
      await open();

      await pressTrackMenu("Track b", "Remove Track");
      await confirmAlert("Remove");

      expect(deleteSharedPlaylistTrack).toHaveBeenCalledWith("pl-1", "b");
    });
  });

  // A shared playlist imported without its files arrives as saved tracks.
  it("downloads a saved track through the playlist's own route", async () => {
    serve({ jobs: [job("a"), job("s", { status: "saved" })] });
    await open();

    await pressTrackMenu("Track s", "Download");

    expect(researchSharedPlaylistTrack).toHaveBeenCalledWith("pl-1", "s");
    expect(researchFlowTrack).not.toHaveBeenCalled();
  });

  describe("stopping a download", () => {
    it("asks first, then shows the track cancelling before the server answers", async () => {
      let answer!: (result: object) => void;
      (cancelTrackJob as jest.Mock).mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      await open();

      await pressTrackMenu("Track b", "Stop Download");
      expect(cancelTrackJob).not.toHaveBeenCalled();
      await confirmAlert("Stop");

      expect(cancelTrackJob).toHaveBeenCalledWith("b");
      expect(screen.getByText("Cancelling")).toBeTruthy();
      expect(screen.queryByText("Downloading")).toBeNull();
      serve({
        jobs: [job("a"), job("b", { status: "cancelled" }), job("c")],
      });
      await act(async () => answer({ jobId: "b", status: "cancelled" }));
      expect(await screen.findByText("Cancelled")).toBeTruthy();
    });

    it("names the server's reason when it refuses", async () => {
      const reason = "Track download is already finished";
      (cancelTrackJob as jest.Mock).mockRejectedValueOnce(
        new ApiError(409, reason, { error: reason, status: "done" }),
      );
      await open();

      await pressTrackMenu("Track b", "Stop Download");
      await confirmAlert("Stop");

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: reason,
          message: undefined,
          preset: "error",
        }),
      );
    });
  });

  describe("the toolbar menu", () => {
    it("says the tracks stay, then leaves the page and deletes once confirmed", async () => {
      await open();

      await fireEvent.press(screen.getByText("Delete Playlist"));
      expect((Alert.alert as jest.Mock).mock.calls.at(-1)?.slice(0, 2)).toEqual(
        ["Delete “Road Trip”?", "Its tracks stay in the Library."],
      );
      expect(deleteSharedPlaylist).not.toHaveBeenCalled();
      expect(mockBack).not.toHaveBeenCalled();
      await confirmAlert("Delete");

      expect(mockBack).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(deleteSharedPlaylist).toHaveBeenCalled());
      expect(deleteSharedPlaylist).toHaveBeenCalledWith("pl-1", {
        deleteTracks: false,
      });
    });

    describe("with a delete permission", () => {
      const pressDelete = async () => {
        await fireEvent.press(screen.getByText("Delete Playlist"));
        const buttons: { text: string }[] = (
          Alert.alert as jest.Mock
        ).mock.calls.at(-1)[2];
        return buttons.map(({ text }) => text);
      };

      it.each([
        ["deleteTrack", "Delete Playlist and Songs", true],
        ["deleteAlbum", "Delete Playlist and Songs", true],
        ["deleteTrack", "Delete Playlist", false],
      ])(
        "offers the songs too with %s, and answers %s",
        async (permission, answer, deleteTracks) => {
          mockUser.permissions = { accessPlaylists: true, [permission]: true };
          await open();

          await pressDelete();
          await confirmAlert(answer);

          expect(mockBack).toHaveBeenCalledTimes(1);
          await waitFor(() =>
            expect(deleteSharedPlaylist).toHaveBeenCalledWith("pl-1", {
              deleteTracks,
            }),
          );
        },
      );

      it("offers no songs for a smart playlist, whose songs Aurral keeps", async () => {
        mockUser.permissions = { accessPlaylists: true, deleteTrack: true };
        serve({ playlist: { importSource: { provider: "smart" } } });
        await open();

        expect(await pressDelete()).toEqual(["Cancel", "Delete"]);
      });

      it("offers no songs for an empty playlist", async () => {
        mockUser.permissions = { accessPlaylists: true, deleteTrack: true };
        serve({
          playlist: { trackCount: 0 },
          jobs: [],
          stats: { done: 0, total: 0 },
        });
        await renderPage();
        await screen.findByText("No tracks yet");

        expect(await pressDelete()).toEqual(["Cancel", "Delete"]);
      });
    });

    describe("for the owner", () => {
      beforeEach(() => {
        mockUser = {
          id: 7,
          role: "user",
          permissions: { accessPlaylists: true },
        };
      });

      const OWNED = { ownerUserId: 7, ownerUsername: "dylan" };
      const SPOTIFY = {
        provider: "spotify-playlist",
        externalId: "abc",
        syncEnabled: true,
        syncIntervalHours: 24,
        keepRemovedTracks: true,
      };
      const item = (name: string) =>
        screen.getByRole("menuitem", { name: new RegExp(`^${name}$`) });
      const checked = (name: string) =>
        item(name).props.accessibilityState.checked;

      it("turns Scrobble Songs off and Show Track Availability on", async () => {
        serve({ playlist: { ...OWNED, showTrackAvailability: false } });
        await open();

        expect(checked("Scrobble Songs")).toBe(true);
        await fireEvent.press(item("Scrobble Songs"));
        await fireEvent.press(item("Show Track Availability"));

        await waitFor(() => expect(checked("Scrobble Songs")).toBe(false));
        expect(setPlaylistRecordHistory).toHaveBeenCalledWith("pl-1", false);
        expect(setPlaylistTrackAvailability).toHaveBeenCalledWith("pl-1", true);
        await waitFor(() =>
          expect(checked("Show Track Availability")).toBe(true),
        );
      });

      it("sets how often an import syncs, and whether it keeps removed songs", async () => {
        serve({ playlist: { ...OWNED, importSource: SPOTIFY } });
        await open();

        expect(checked("Every 24 Hours")).toBe(true);
        await fireEvent.press(item("Every 6 Hours"));
        await fireEvent.press(item("Keep Songs Spotify Removes"));

        expect(updateSharedPlaylist).toHaveBeenCalledWith("pl-1", {
          importSource: { syncIntervalHours: 6, syncEnabled: true },
        });
        expect(updateSharedPlaylist).toHaveBeenCalledWith("pl-1", {
          importSource: { keepRemovedTracks: false },
        });
      });

      it("offers no syncing once the playlist has collaborators", async () => {
        serve({
          playlist: {
            ...OWNED,
            importSource: SPOTIFY,
            members: [{ id: 9, username: "sam", handle: null }],
          },
        });
        await open();

        expect(screen.queryByText("Every 24 Hours")).toBeNull();
        expect(screen.getByText("Scrobble Songs")).toBeTruthy();
      });

      it("asks before making it public, then publishes", async () => {
        (getPublicPlaylists as jest.Mock).mockResolvedValue({
          available: true,
          handle: "dyl",
          playlistIds: [],
        });
        (makePlaylistPublic as jest.Mock).mockResolvedValue({
          available: true,
          handle: "dyl",
          playlistIds: ["pl-1"],
        });
        serve({ playlist: OWNED });
        await open();

        await fireEvent.press(await screen.findByText("Public"));
        expect((Alert.alert as jest.Mock).mock.calls.at(-1)?.[0]).toBe(
          "Make “Road Trip” Public?",
        );
        expect(makePlaylistPublic).not.toHaveBeenCalled();
        await confirmAlert("Make Public");

        await waitFor(() => expect(checked("Public")).toBe(true));
        expect(makePlaylistPublic).toHaveBeenCalledWith("pl-1");
      });

      it("offers a rename when aurral.org refuses the name", async () => {
        (getPublicPlaylists as jest.Mock).mockResolvedValue({
          available: true,
          handle: "dyl",
          playlistIds: [],
        });
        (makePlaylistPublic as jest.Mock).mockRejectedValue(
          new ApiError(422, "Pick a more specific name."),
        );
        serve({ playlist: OWNED });
        await open();

        await fireEvent.press(await screen.findByText("Public"));
        await confirmAlert("Make Public");

        await waitFor(() =>
          expect((Alert.alert as jest.Mock).mock.calls.at(-1)?.[1]).toBe(
            "Pick a more specific name.",
          ),
        );
        await confirmAlert("Edit Playlist");
        expect(mockPush).toHaveBeenCalledWith({
          pathname: "/playlist-edit",
          params: { id: "pl-1" },
        });
      });

      it("hides Public while the server can't publish", async () => {
        (getPublicPlaylists as jest.Mock).mockResolvedValue({
          available: false,
          handle: null,
          playlistIds: [],
        });
        serve({ playlist: OWNED });
        await open();

        await waitFor(() => expect(getPublicPlaylists).toHaveBeenCalled());
        expect(screen.queryByText("Public")).toBeNull();
      });

      it("adds someone found on this server as a collaborator", async () => {
        (getPlaylistPeople as jest.Mock).mockResolvedValue([
          { id: 5, username: "alex", handle: null },
          { id: 6, username: "sam", handle: "sammy" },
        ]);
        const sam = { id: 6, username: "sam", handle: "sammy" };
        // The server lists the new collaborator from then on.
        (addPlaylistMember as jest.Mock).mockImplementation(async () => {
          serve({ playlist: { ...OWNED, members: [sam] } });
          return [sam];
        });
        serve({ playlist: OWNED });
        await open();

        await fireEvent.press(screen.getByText("Collaborators…"));
        await screen.findByLabelText("Add alex");
        await fireEvent.changeText(
          screen.getByLabelText("Find people on this server"),
          "@sam",
        );
        expect(screen.queryByLabelText("Add alex")).toBeNull();
        await fireEvent.press(screen.getByLabelText("Add sam"));

        await waitFor(() =>
          expect(addPlaylistMember).toHaveBeenCalledWith("pl-1", "sam"),
        );
        expect(await screen.findByLabelText("Remove sam")).toBeTruthy();
        expect(screen.getByText("Owner")).toBeTruthy();
      });
    });

    it("gives a collaborator Leave Playlist instead of Delete, and leaves once confirmed", async () => {
      mockUser = {
        id: 9,
        role: "user",
        permissions: { accessPlaylists: true },
      };
      serve({
        playlist: {
          ownerUserId: 7,
          ownerUsername: "dylan",
          members: [{ id: 9, username: "sam", handle: null }],
        },
      });
      await open();

      expect(screen.queryByText("Delete Playlist")).toBeNull();
      expect(screen.queryByText("Collaborators…")).toBeNull();
      await fireEvent.press(screen.getByText("Leave Playlist"));
      expect((Alert.alert as jest.Mock).mock.calls.at(-1)?.[1]).toBe(
        "dylan can add you back.",
      );
      await confirmAlert("Leave");

      expect(mockBack).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(removePlaylistMember).toHaveBeenCalledWith("pl-1", 9),
      );
    });

    it("says why when a delete fails", async () => {
      (deleteSharedPlaylist as jest.Mock).mockRejectedValueOnce(
        new Error("Playlist not found"),
      );
      await open();

      await fireEvent.press(screen.getByText("Delete Playlist"));
      await confirmAlert("Delete");

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Couldn't delete playlist",
          message: "Playlist not found",
          preset: "error",
        }),
      );
    });
  });
});

describe("a track's sheet", () => {
  it("has an album song's actions, then the playlist's own", async () => {
    await open();

    await openTrackSheet("Track a");
    expect(screen.getByText("Remove Track")).toBeTruthy();
    await fireEvent.press(screen.getByText("Play Next"));

    expect(playItemsNext).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "a" })],
      expect.objectContaining({ albumTitle: "Road Trip" }),
    );
  });

  it("queues a preview of a track still downloading", async () => {
    await open();

    await openTrackSheet("Track b");

    expect(screen.getByText("Stop Download")).toBeTruthy();
    await fireEvent.press(screen.getByText("Play Next"));
    expect(playItemsNext).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "b", isPreview: true })],
      expect.objectContaining({ albumTitle: "Road Trip" }),
    );
  });

  it("offers only the playlist's own actions for a track that can't play", async () => {
    serve({ jobs: [job("a"), job("b", { status: "blocked" })] });
    await open();

    await openTrackSheet("Track b");

    expect(screen.queryByText("Play Next")).toBeNull();
    expect(screen.getByText("Remove Track")).toBeTruthy();
  });
});

describe("adding a track to the Library", () => {
  it("offers it for a track the Library lacks, and sends the track's own details", async () => {
    mockUser = {
      role: "user",
      permissions: { accessPlaylists: true, addAlbum: true },
    };
    serve({
      jobs: [
        job("a", { albumMbid: "rg-a", trackMbid: "rec-a" }),
        // The playlist's own download is still running.
        job("b", { status: "downloading" }),
        job("c", { libraryOwned: true }),
      ],
    });
    // Aurral moves the finished file into the Library.
    (requestTrackDownload as jest.Mock).mockResolvedValue({
      success: true,
      reused: true,
    });
    await open();

    expect(screen.queryByLabelText("Add Track b to Library")).toBeNull();
    expect(screen.queryByLabelText("Add Track c to Library")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Add Track a to Library"));

    expect(requestTrackDownload).toHaveBeenCalledWith(
      expect.objectContaining({
        artistName: "Artist a",
        trackName: "Track a",
        albumName: "Album a",
        albumMbid: "rg-a",
        trackMbid: "rec-a",
      }),
    );
    // Owned once moved, before the scan that makes the server say so.
    await waitFor(() => {
      expect(
        screen.queryByLabelText("Adding Track a to your Library"),
      ).toBeNull();
      expect(screen.queryByLabelText("Add Track a to Library")).toBeNull();
    });
  });
});

describe("saving a playlist offline", () => {
  /** Lets the saved library's reads, writes and downloads land. */
  async function settle() {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  beforeEach(async () => {
    setSavedLibraryUser(1);
    await settle();
  });

  afterEach(async () => {
    mockOffline = false;
    await forgetSavedLibrary();
    setSavedLibraryUser(null);
    resetFileSystem();
  });

  /** Picks a choice from the toolbar's ↓ menu, then lets each file finish. */
  async function saveFromToolbar(choice = "Save Offline") {
    await fireEvent.press(
      within(screen.getByLabelText("Save offline")).getByText(choice),
    );
    await act(settle);
    const asked: string[] = [];
    await act(async () => {
      while (downloads.length > 0) {
        const download = downloads.shift()!;
        asked.push(download.url);
        download.finish(1_000);
        await settle();
      }
    });
    return asked;
  }

  it("saves one finished track from its menu, and says a saved playlist's tracks go with it", async () => {
    await open();
    // Still downloading to the server, so there's no file to save yet.
    await openTrackSheet("Track b");
    expect(screen.queryByRole("button", { name: "Save Offline" })).toBeNull();

    await pressTrackMenu("Track a", "Save Offline");
    await act(settle);
    expect(downloads.map((download) => download.url)).toEqual([
      expect.stringContaining("/stream/a?token=token"),
    ]);
    await act(async () => {
      downloads.shift()!.finish(1_000);
      await settle();
    });
    await openTrackSheet("Track a");
    expect(
      screen.getByRole("button", { name: "Remove from Phone" }),
    ).toBeTruthy();

    await saveFromToolbar();
    await openTrackSheet("Track c");
    expect(screen.getByText("Saved with “Road Trip”")).toBeTruthy();
  });

  it("keeps the cover the page found on a song saved from its row, for offline", async () => {
    const cover = "https://img.example/album-a.jpg";
    (getAlbumCover as jest.Mock).mockResolvedValue({
      images: [{ image: cover, front: true }],
    });
    try {
      serve({ jobs: [job("a", { albumMbid: "album-a" })] });
      await open();
      await screen.findByTestId(`image:${cover}`);

      await pressTrackMenu("Track a", "Save Offline");
      await act(settle);

      const record = savedRecord();
      expect(record.items).toEqual([
        expect.objectContaining({
          kind: "song",
          id: "a",
          track: expect.objectContaining({ artwork: cover }),
        }),
      ]);
    } finally {
      (getAlbumCover as jest.Mock).mockReset();
      (getAlbumCover as jest.Mock).mockResolvedValue({ images: [] });
    }
  });

  it("saves only the finished tracks", async () => {
    await open();

    const asked = await saveFromToolbar();

    expect(asked).toEqual([
      expect.stringContaining("/stream/a?token=token"),
      expect.stringContaining("/stream/c?token=token"),
    ]);
    expect(screen.getByLabelText("Saved offline")).toBeTruthy();
  });

  it("follows the playlist when saved with Keep Updated, and can stop following", async () => {
    await open();

    await saveFromToolbar("Save Offline and Keep Updated");

    const keepUpdated = () =>
      within(screen.getByLabelText("Saved offline")).getByRole("menuitem", {
        name: "Keep Updated",
      });
    expect(keepUpdated().props.accessibilityState.checked).toBe(true);
    const keepsUpdated = async () => savedRecord().items[0].keepUpdated;
    expect(await keepsUpdated()).toBe(true);

    await fireEvent.press(keepUpdated());
    await act(settle);
    expect(keepUpdated().props.accessibilityState.checked).toBe(false);
    expect(await keepsUpdated()).toBeUndefined();
  });

  it("marks the tracks a save without Keep Updated holds once the playlist gains one", async () => {
    await open();
    await saveFromToolbar();
    // Fully saved, the toolbar alone says so.
    expect(screen.getAllByLabelText("Saved offline")).toHaveLength(1);
    await cleanup();

    serve({ jobs: [job("new"), job("a"), job("c")] });
    await open();

    // The toolbar, then Track a and Track c. Track new isn't on the phone.
    expect(await screen.findAllByLabelText("Saved offline")).toHaveLength(3);
  });

  it("opens from the phone with no connection, without asking the server", async () => {
    await open();
    await saveFromToolbar();
    await cleanup();
    jest.clearAllMocks();

    // A track added since the save, ahead of the saved ones.
    serve({ jobs: [job("new"), job("a"), job("c")] });
    mockOffline = true;
    await renderPage();

    expect(await screen.findByText("Track a")).toBeTruthy();
    expect(screen.getByText("Track c")).toBeTruthy();
    expect(getFlowStatus).not.toHaveBeenCalled();

    // Play starts at the first track the phone has.
    await fireEvent.press(screen.getByText("Play"));
    expect(mockPlayQueueFrom).toHaveBeenCalledWith(
      expect.any(Array),
      "a",
      expect.anything(),
      { shuffle: false },
    );
  });

  // As with a VPN up in airplane mode, which the phone counts as a connection.
  describe("while the phone is connected but the server isn't answering", () => {
    async function reopen() {
      await open();
      await saveFromToolbar();
      await cleanup();
      jest.clearAllMocks();
    }

    it("opens the saved copy at once, then takes the server's once it answers", async () => {
      await reopen();
      let answer!: (status: unknown) => void;
      (getFlowStatus as jest.Mock).mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      (getPlaylistJobs as jest.Mock).mockReturnValue(new Promise(() => {}));
      await renderPage();

      expect(screen.getByText("Road Trip")).toBeTruthy();
      expect(screen.getByText("Track a")).toBeTruthy();
      expect(screen.getByText("Track c")).toBeTruthy();
      // Suggestions come from the server too.
      expect(screen.queryByText("Recommended")).toBeNull();
      await fireEvent.press(screen.getByText("Play"));
      expect(mockPlayQueueFrom).toHaveBeenCalledWith(
        expect.any(Array),
        "a",
        expect.anything(),
        { shuffle: false },
      );

      await act(async () =>
        answer({
          flows: [],
          staticPlaylists: [{ ...PLAYLIST, name: "Long Road Trip" }],
        }),
      );

      expect(await screen.findByText("Long Road Trip")).toBeTruthy();
    });

    it("keeps the saved copy open when the server can't be reached", async () => {
      await reopen();
      const unreachable = new ApiError(0, "Unable to reach server.");
      (getFlowStatus as jest.Mock).mockRejectedValue(unreachable);
      (getPlaylistJobs as jest.Mock).mockRejectedValue(unreachable);
      await renderPage();
      await act(settle);

      expect(getFlowStatus).toHaveBeenCalled();
      expect(screen.getByText("Track a")).toBeTruthy();
      expect(screen.queryByText("Recommended")).toBeNull();
    });

    it("says a saved playlist is gone once the server no longer lists it", async () => {
      await reopen();
      (getFlowStatus as jest.Mock).mockResolvedValue({
        flows: [],
        staticPlaylists: [],
      });
      await renderPage();

      expect(
        await screen.findByText("This playlist no longer exists"),
      ).toBeTruthy();
    });
  });
});

describe("PlaylistDetailScreen's Recommended section", () => {
  it("asks for suggestions only once the section comes near the screen", async () => {
    suggest([suggestion("1")]);
    await open();

    expect(screen.getByText("Recommended")).toBeTruthy();
    expect(getPlaylistRecommendations).not.toHaveBeenCalled();

    await layOutRecommended();

    expect(await screen.findByText("Suggested 1")).toBeTruthy();
    expect(getPlaylistRecommendations).toHaveBeenCalledWith("pl-1", {
      refresh: false,
    });
  });

  it("leaves out the playlist's own songs, and marks the ones that play a preview", async () => {
    // With no preview of its own in the playlist.
    serve({ jobs: [job("a")] });
    suggest([
      suggestion("1"),
      // Track a, already in the playlist under another case.
      suggestion("dup", { artistName: "artist A", trackName: "TRACK A" }),
      ownedSuggestion("2"),
    ]);
    await openRecommended();

    expect(await screen.findByLabelText("Suggested 1, preview")).toBeTruthy();
    expect(screen.getByLabelText("Suggested 2")).toBeTruthy();
    expect(screen.getAllByText("Preview")).toHaveLength(1);
    expect(screen.queryByText("TRACK A")).toBeNull();
    expect(screen.getByText("Based on what's in this playlist")).toBeTruthy();
  });

  it("says an empty playlist's suggestions come from Discover", async () => {
    serve({ jobs: [] });
    suggest([suggestion("1")], "discover");
    await renderPage();
    await screen.findByText("No tracks yet");
    await layOutRecommended();

    expect(await screen.findByText("Suggested 1")).toBeTruthy();
    expect(
      screen.getByText("Based on your Discover recommendations"),
    ).toBeTruthy();
  });

  it("shows ten at a time, and asks for a new set only after the last ten", async () => {
    suggest(numbered("", 25));
    await openRecommended();
    const refresh = () =>
      fireEvent.press(screen.getByLabelText("Refresh recommendations"));

    expect(await screen.findByText("Suggested 10")).toBeTruthy();
    expect(screen.queryByText("Suggested 11")).toBeNull();

    await refresh();
    expect(screen.getByText("Suggested 11")).toBeTruthy();
    expect(screen.getByText("Suggested 20")).toBeTruthy();
    expect(screen.queryByText("Suggested 10")).toBeNull();

    // The last five, then the first five again to fill the ten.
    await refresh();
    expect(screen.getByText("Suggested 25")).toBeTruthy();
    expect(screen.getByText("Suggested 5")).toBeTruthy();
    expect(screen.queryByText("Suggested 6")).toBeNull();
    expect(getPlaylistRecommendations).toHaveBeenCalledTimes(1);

    suggest(numbered("New ", 10));
    await refresh();
    expect(await screen.findByText("Suggested New 1")).toBeTruthy();
    expect(getPlaylistRecommendations).toHaveBeenLastCalledWith("pl-1", {
      refresh: true,
    });
  });

  it("lists an added song in the playlist at once, until the server lists it", async () => {
    suggest(numbered("", 11));
    let finishAdd!: () => void;
    (addSharedPlaylistTracks as jest.Mock).mockReturnValueOnce(
      new Promise((resolve) => {
        finishAdd = () => resolve({ playlistId: "pl-1", operationId: "op-3" });
      }),
    );
    await openRecommended();

    await fireEvent.press(
      await screen.findByLabelText("Add Suggested 1 to Road Trip"),
    );

    // Before the server has answered: at the end, queued, and not yet a job
    // to act on. The next suggestion takes its place.
    expect(screen.getByText("Suggested 1")).toBeTruthy();
    expect(screen.getByText("Queued")).toBeTruthy();
    expect(screen.queryByLabelText("Add Suggested 1 to Road Trip")).toBeNull();
    expect(screen.queryByLabelText("More actions for Suggested 1")).toBeNull();
    expect(screen.getByText("4 tracks · 2 ready")).toBeTruthy();
    expect(screen.getByText("Suggested 11")).toBeTruthy();
    expect(addSharedPlaylistTracks).toHaveBeenCalledWith("pl-1", [
      {
        artistName: "Suggested Artist 1",
        trackName: "Suggested 1",
        albumName: "Suggested Album 1",
        artistMbid: "artist-1",
        albumMbid: "album-1",
        trackMbid: "track-1",
        durationMs: 180000,
      },
    ]);

    // The server runs the add, and the playlist lists the song once.
    serve({
      jobs: [
        job("a"),
        job("b", { status: "downloading" }),
        job("c"),
        job("d", {
          artistName: "Suggested Artist 1",
          trackName: "Suggested 1",
          status: "pending",
        }),
      ],
      playlist: { trackCount: 4 },
    });
    await act(async () => finishAdd());

    await waitFor(() =>
      expect(
        screen.getByLabelText("More actions for Suggested 1"),
      ).toBeTruthy(),
    );
    expect(screen.getAllByText("Suggested 1")).toHaveLength(1);
    expect(screen.getByText("4 tracks · 2 ready")).toBeTruthy();
    expect(Burnt.toast).toHaveBeenCalledWith({
      title: 'Added "Suggested 1" to "Road Trip"',
      message: undefined,
      preset: "done",
    });
  });

  it("offers more once every suggestion in the set is added", async () => {
    suggest([suggestion("1")]);
    await openRecommended();

    await fireEvent.press(
      await screen.findByLabelText("Add Suggested 1 to Road Trip"),
    );

    expect(
      await screen.findByText("You added all of these. Refresh for more."),
    ).toBeTruthy();
    suggest([suggestion("2")]);
    await fireEvent.press(screen.getByLabelText("Refresh recommendations"));
    expect(await screen.findByText("Suggested 2")).toBeTruthy();
    expect(getPlaylistRecommendations).toHaveBeenLastCalledWith("pl-1", {
      refresh: true,
    });
  });

  it("takes the song back off the playlist and says so when the add fails", async () => {
    suggest([suggestion("1")]);
    (addSharedPlaylistTracks as jest.Mock).mockRejectedValueOnce(
      new Error("server said no"),
    );
    await openRecommended();

    await fireEvent.press(
      await screen.findByLabelText("Add Suggested 1 to Road Trip"),
    );

    await waitFor(() =>
      expect(Burnt.toast).toHaveBeenCalledWith({
        title: "Couldn't add track",
        message: "server said no",
        preset: "error",
      }),
    );
    expect(screen.queryByText("Queued")).toBeNull();
    expect(screen.getByLabelText("Add Suggested 1 to Road Trip")).toBeTruthy();
  });

  it("plays on from the tapped song through the ones shown", async () => {
    suggest([...numbered("", 11), ownedSuggestion("12")]);
    await openRecommended();

    await fireEvent.press(await screen.findByLabelText("Suggested 3, preview"));

    await waitFor(() => expect(mockPlayQueueFrom).toHaveBeenCalledTimes(1));
    const [queue, startId, context] = mockPlayQueueFrom.mock.calls[0];
    expect(queue.map((item: { title: string }) => item.title)).toEqual(
      numbered("", 10).map(({ trackName }) => trackName),
    );
    expect(queue[2]).toMatchObject({
      id: startId,
      clipPath: "/api/preview/3",
      duration: 180,
      isPreview: true,
    });
    expect(context).toMatchObject({ albumTitle: "Road Trip · Recommended" });
  });

  it("looks up a preview's album by name when it has no MusicBrainz id", async () => {
    suggest([suggestion("1", { albumMbid: null, deezerAlbumId: "99" })]);
    await openRecommended();
    await screen.findByText("Suggested 1");

    await pressTrackMenu("Suggested 1", "Go to Album");

    await waitFor(() =>
      expect(getEditorialLinks).toHaveBeenCalledWith({
        artist: "Suggested Artist 1",
        album: "Suggested Album 1",
        albumId: "99",
      }),
    );
  });

  it("offers Try Again when the suggestions don't load", async () => {
    (getPlaylistRecommendations as jest.Mock).mockRejectedValueOnce(
      new Error("down"),
    );
    suggest([suggestion("1")]);
    await openRecommended();

    await fireEvent.press(await screen.findByText("Try Again"));

    expect(await screen.findByText("Suggested 1")).toBeTruthy();
  });

  it("hides the section when there's nothing to suggest", async () => {
    await openRecommended();

    await waitFor(() => expect(screen.queryByText("Recommended")).toBeNull());
    expect(getPlaylistRecommendations).toHaveBeenCalled();
  });

  it("leaves the section off a synced playlist", async () => {
    serve({
      playlist: {
        importSource: {
          provider: "spotify",
          externalId: "abc",
          syncEnabled: true,
          syncIntervalHours: 24,
          keepRemovedTracks: false,
        },
      },
    });
    await open();

    expect(screen.queryByText("Recommended")).toBeNull();
  });
});
