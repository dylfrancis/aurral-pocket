// Online unless a test takes the connection away.
let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  isOffline: () => mockOffline,
  useIsOffline: () => mockOffline,
  networkKnown: () => Promise.resolve(),
  onNetworkChange: () => () => {},
  isMetered: () => false,
  onMeteredChange: () => () => {},
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

// Reanimated's shipped mock fails to load under jest-expo. This stand-in renders
// every animated view at rest and finishes every spring at once.
jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  const AnimatedView = React.forwardRef(function AnimatedView(
    { entering, layout, ...props }: any,
    ref: any,
  ) {
    return React.createElement(View, { ...props, ref });
  });
  const fade = { duration: () => fade };
  return {
    __esModule: true,
    default: { View: AnimatedView },
    Easing: { bezier: () => (t: number) => t },
    Extrapolation: { CLAMP: "clamp" },
    FadeIn: fade,
    ReduceMotion: { System: "system" },
    LayoutAnimationConfig: ({ children }: any) => children,
    interpolate: (_value: number, _input: number[], output: number[]) =>
      output[0],
    makeMutable: (initial: unknown) => {
      let current = initial;
      return { get: () => current, set: (next: unknown) => (current = next) };
    },
    useSharedValue: (initial: unknown) => {
      let current = initial;
      return { get: () => current, set: (next: unknown) => (current = next) };
    },
    useAnimatedStyle: (fn: () => object) => fn(),
    useAnimatedReaction: () => {},
    useReducedMotion: () => false,
    withTiming: (
      target: number,
      _config?: object,
      done?: (finished: boolean) => void,
    ) => {
      done?.(true);
      return target;
    },
    // The transcoding placeholder's shimmer.
    withRepeat: (animation: unknown) => animation,
    withSpring: (
      target: number,
      _config?: object,
      done?: (finished: boolean) => void,
    ) => {
      done?.(true);
      return target;
    },
  };
});
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args),
}));
// The drag to close needs a real gesture system, so it is checked on a device,
// as is a swipe on a queue row; its Remove is reached from the row's menu.
jest.mock("react-native-gesture-handler", () => {
  const pan = { activeOffsetY: () => pan };
  return {
    GestureHandlerRootView: ({ children }: any) => children,
    GestureDetector: ({ children }: any) => children,
    usePanGesture: () => ({}),
    Gesture: { Pan: () => pan },
  };
});
// The queue's drag runs on Reanimated as well. The stand-in lists the rows and
// hands out the reorder a drag would report.
let mockReorder: (event: { from: number; to: number }) => void;
// Jest lays nothing out, so the list's stand-in reports every row on screen
// when asked, as the list does once it has drawn them.
let mockRowsOnScreen: () => void;
jest.mock("react-native-reorderable-list", () => {
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: ({
      onReorder,
      onDragStart,
      onIndexChange,
      onViewableItemsChanged,
      ...props
    }: any) => {
      mockReorder = onReorder;
      mockRowsOnScreen = () =>
        onViewableItemsChanged({
          viewableItems: props.data.map((row: unknown, index: number) => ({
            key: props.keyExtractor(row, index),
          })),
        });
      return <FlatList {...props} />;
    },
    reorderItems: jest.requireActual(
      "react-native-reorderable-list/lib/commonjs/utils",
    ).reorderItems,
    useIsActive: () => false,
    useReorderableDrag: () => jest.fn(),
  };
});
const mockOpenAddToPlaylist = jest.fn();
jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  useAddToPlaylist: () => ({
    canAddToPlaylist: true,
    track: null,
    open: mockOpenAddToPlaylist,
    close: jest.fn(),
  }),
  AddToPlaylistSheet: () => null,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: jest.fn(() => ({ top: 0, bottom: 0, left: 0, right: 0 })),
}));

const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: jest.fn(() => ({
    navigate: mockNavigate,
    back: mockBack,
    dismissTo: mockDismissTo,
  })),
  usePreventRemove: () => () => {},
}));

/**
 * iOS closes the player and navigates. On Android, Settings can
 * sit between the player and the tabs, so it pops down to the tabs instead.
 */
function expectLeftFor(href: unknown) {
  if (IS_ANDROID) {
    expect(mockDismissTo).toHaveBeenCalledWith(href);
    expect(mockNavigate).not.toHaveBeenCalled();
  } else {
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(href);
  }
}

// The queue another device left, as the sync lists it.
let mockOtherDevice: unknown = null;
const mockPickUpQueue = jest.fn(() => Promise.resolve());
jest.mock("@/lib/player/queue-sync", () => ({
  useOtherDevice: () => mockOtherDevice,
  pickUpQueue: () => mockPickUpQueue(),
  forgetQueueSync: () => Promise.resolve(),
}));

// The account's other open Aurral players, and what a tap on one asks for.
let mockConnect: { devices: unknown[]; busyId: string | null } = {
  devices: [],
  busyId: null,
};
const mockControlDevice = jest.fn((_id: string) => Promise.resolve());
const mockMoveToDevice = jest.fn((_id: string) => Promise.resolve(true));
const mockMoveHere = jest.fn((_id: string) => Promise.resolve(true));
const mockPlayHere = jest.fn(() => Promise.resolve(true));
const mockStopControlling = jest.fn();
jest.mock("@/lib/player/player-connect", () => ({
  useConnectDevices: () => mockConnect,
  controlDevice: (id: string) => mockControlDevice(id),
  moveToDevice: (id: string) => mockMoveToDevice(id),
  moveHere: (id: string) => mockMoveHere(id),
  playHere: () => mockPlayHere(),
  stopControlling: () => mockStopControlling(),
  setDeviceVolume: jest.fn(),
}));

// iOS lays AirPlay's own button over the label; Android opens the system's
// switcher.
let mockOutput: unknown = null;
let mockOutputListener: ((output: unknown) => void) | null = null;
const mockShowOutputPicker = jest.fn(() => Promise.resolve(true));
jest.mock("@/modules/audio-output", () => {
  const { View } = require("react-native");
  const { IS_IOS } = require("@/constants/platform");
  return {
    outputPicker: IS_IOS ? "view" : "switcher",
    OutputPickerView: IS_IOS ? View : null,
    getCurrentOutput: () => Promise.resolve(mockOutput),
    addOutputListener: (listener: (output: unknown) => void) => {
      mockOutputListener = listener;
      return { remove: () => (mockOutputListener = null) };
    },
    showOutputPicker: () => mockShowOutputPicker(),
  };
});

jest.mock("@/lib/api/lyrics", () => ({ getLyrics: jest.fn() }));

// The holds keeping the phone's screen on, by tag.
const mockAwakeTags = new Set<string>();
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: async (tag: string) => {
    mockAwakeTags.add(tag);
  },
  deactivateKeepAwake: async (tag: string) => {
    mockAwakeTags.delete(tag);
  },
}));
const screenKeptOn = () => mockAwakeTags.size > 0;

jest.mock("@/lib/api/plugins", () => ({
  getPluginActions: jest.fn(),
  runPluginAction: jest.fn(),
}));

const mockGetLibraryRadio = jest.fn((..._args: unknown[]) =>
  Promise.resolve<LibraryQueueTrack[]>([]),
);
jest.mock("@/lib/api/radio", () => ({
  getLibraryRadio: (...args: unknown[]) => mockGetLibraryRadio(...args),
}));

jest.mock("@/components/settings/SettingsSwitch", () =>
  require("@/test-support/settings-switch"),
);

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  deleteLibraryTrack: jest.fn(),
  getCanonicalAlbumTracks: jest.fn(),
  getLibraryFavorites: jest.fn(),
  getReleaseGroup: jest.fn(),
  lookupLibraryAlbums: jest.fn(),
  requestTrackDownload: jest.fn(),
  updateLibraryFavorites: jest.fn(),
}));

// The screen mounts without an AuthProvider, so it may do anything.
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

// Whether this phone can relay to Cast devices, which Android's can. A test
// flips it on the module everything shares.
jest.mock("@/modules/tailscale", () => ({
  ...jest.requireActual("@/modules/tailscale"),
  canRelayToCast: false,
}));
const relayModule = jest.requireMock<{ canRelayToCast: boolean }>(
  "@/modules/tailscale",
);

import { Alert, AppState, type AppStateStatus } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NowPlayingScreen } from "@/components/player/NowPlayingScreen";
import { fetch } from "expo/fetch";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { receivers, RECEIVERS_KEY } from "@/lib/player/dlna-receivers";
import { activeAccountId } from "@/lib/account-scope";
import { connectDlna } from "@/lib/player/dlna-playback";
import { IS_ANDROID } from "@/constants/platform";
import { NowPlayingProvider } from "@/contexts/now-playing-context";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  deleteLibraryTrack,
  getCanonicalAlbumTracks,
  getLibraryFavorites,
  getReleaseGroup,
  lookupLibraryAlbums,
  requestTrackDownload,
  updateLibraryFavorites,
} from "@/lib/api/library";
import { LIBRARY_SHUFFLE } from "@/hooks/library/use-play-library-songs";
import { getLyrics } from "@/lib/api/lyrics";
import { getPluginActions, runPluginAction } from "@/lib/api/plugins";
import { chartContext, editorialContext } from "@/lib/discover/editorial-queue";
import {
  addItemsToQueue,
  addToQueue,
  forgetQueue,
  onTrackStarted,
  playAlbumFromTrack,
  playQueueFrom,
  publishRemotePlayer,
  setRepeatMode,
  setShuffle,
  type RemotePlayer,
} from "@/lib/player/player";
import {
  DEFAULT_PLAYBACK_SETTINGS,
  getPlaybackSettings,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  artistPlayerContext,
  collectionPlayerContext,
  queueTrackToPlayerTrack,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { FlowJob } from "@/lib/types/flow";
import type {
  LibraryQueueTrack,
  ReleaseGroupDetails,
  Track,
} from "@/lib/types/library";
import { flowKeys } from "@/lib/query-keys";
import * as Burnt from "burnt";
import {
  forgetSavedLibrary,
  saveAlbum,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { forgetAudioCache } from "@/lib/offline/audio-cache";
import { downloads } from "@/test-support/expo-file-system";
import { Cast, PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";
import {
  addCastListener,
  discoverDlna,
  discoverWifiDlna,
  stopWifiDlna,
  discoverBonjour,
  stopBonjour,
  connectCastDevice,
  setCastVolume,
  startCastWatch,
  type CastNetwork,
} from "@/modules/cast-devices";

const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;
const mockGetLibraryFavorites = getLibraryFavorites as jest.Mock;
const mockGetCanonicalAlbumTracks = getCanonicalAlbumTracks as jest.Mock;
const mockUpdateLibraryFavorites = updateLibraryFavorites as jest.Mock;
const mockRequestTrackDownload = requestTrackDownload as jest.Mock;
const mockDeleteLibraryTrack = deleteLibraryTrack as jest.Mock;
const mockGetLyrics = getLyrics as jest.Mock;
const mockGetPluginActions = getPluginActions as jest.Mock;
const mockRunPluginAction = runPluginAction as jest.Mock;
const mockLookupAlbums = lookupLibraryAlbums as jest.Mock;
const mockReleaseGroup = getReleaseGroup as jest.Mock;

function track(id: string, name: string): Track {
  return {
    id,
    mbid: `mb-${id}`,
    trackName: name,
    title: name,
    trackNumber: Number(id),
    hasFile: true,
    size: 9_000_000,
    quality: "FLAC",
    streamPath: `/stream/12/${id}`,
    streamFormat: "flac",
    bitrateKbps: 1042,
    available: true,
  };
}

const album = {
  albumTitle: "Kid A",
  artistName: "Radiohead",
  coverPath: null,
  artworkUrl: "https://art.example/kid-a.jpg",
  albumMbid: "album-mb-1",
  artistMbid: "artist-mb-1",
  albumRef: "canonical-album-1",
};

const albumTracks = [
  track("1", "Everything In Its Right Place"),
  track("2", "Kid A"),
  track("3", "The National Anthem"),
];

function favoritesWith(...tracks: Partial<Track>[]) {
  return { artists: [], albums: [], tracks, playlistSongIds: [] };
}

let engine: {
  trackChange: Parameters<typeof manager.subscribeToTrackChange>[0];
  progress: Parameters<typeof manager.subscribeToPlaybackProgressChange>[0];
  stateChange: Parameters<typeof manager.subscribeToPlaybackState>[0];
  sleepTimerEnd: Parameters<typeof player.onSleepTimerEnd>[0];
};

/** The player's Cast listener, kept from before clearAllMocks. */
let castListener: Parameters<typeof Cast.onCastStateChange>[0];

beforeAll(() => {
  onTrackStarted(() => {})();
  engine = {
    trackChange: manager.subscribeToTrackChange.mock.calls[0][0],
    progress: manager.subscribeToPlaybackProgressChange.mock.calls[0][0],
    stateChange: manager.subscribeToPlaybackState.mock.calls[0][0],
    sleepTimerEnd: player.onSleepTimerEnd.mock.calls[0][0],
  };
  castListener = jest.mocked(Cast).onCastStateChange.mock.calls[0][0];
});

beforeEach(() => {
  jest.clearAllMocks();
  mockOtherDevice = null;
  mockConnect = { devices: [], busyId: null };
  mockOutput = null;
  setBaseUrl("https://test.example");
  setAuthToken("test-token-123");
  queue.createPlaylist.mockResolvedValue("playlist-1");
  mockGetLibraryFavorites.mockResolvedValue(favoritesWith());
  mockGetCanonicalAlbumTracks.mockResolvedValue([]);
  mockUpdateLibraryFavorites.mockResolvedValue({ changedIds: [] });
  mockGetLyrics.mockResolvedValue(null);
  mockGetPluginActions.mockResolvedValue({ actions: [], albumGroups: false });
  mockLookupAlbums.mockResolvedValue({});
  mockReleaseGroup.mockRejectedValue(new Error("Metadata unavailable"));
});

// Songs added to the queue would stay for the next test's album.
afterEach(() => act(() => forgetQueue()));

// The providers outlive the player, as the app's do, so it can close and reopen.
async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  const app = (playerOpen: boolean) => (
    <QueryClientProvider client={client}>
      <NowPlayingProvider>
        {playerOpen ? <NowPlayingScreen /> : null}
      </NowPlayingProvider>
    </QueryClientProvider>
  );
  const utils = await render(app(true));
  return {
    ...utils,
    client,
    closePlayer: () => utils.rerender(app(false)),
    reopenPlayer: () => utils.rerender(app(true)),
  };
}

async function renderPlaying() {
  const utils = await renderScreen();
  await act(() => playAlbumFromTrack(albumTracks, albumTracks[0], album));
  return utils;
}

const alison: PlayerTrack = {
  id: "job-1",
  title: "Alison",
  artist: "Slowdive",
  album: "Souvlaki",
  duration: 0,
  url: "https://test.example/api/playlists/stream/job-1",
  artwork: null,
  streamPath: "/playlists/stream/job-1",
  coverPath: null,
  trackMbid: "alison-mb",
  artistMbid: "slowdive-mb",
  albumMbid: null,
  favorite: { kind: "flow-song", key: "flow-1:job-1" },
};

const WEEKLY_FLOW = {
  albumTitle: "Weekly Flow",
  artistName: "",
  coverPath: null,
  artworkUrl: null,
  albumMbid: null,
  artistMbid: null,
};

/** `job` is the flow page's copy of the track. */
async function renderPlayingAlison(job?: Partial<FlowJob>) {
  const utils = await renderScreen();
  if (job) {
    utils.client.setQueryData(flowKeys.jobs("flow-1"), [
      {
        id: "job-1",
        playlistType: "flow-1",
        artistName: "Slowdive",
        trackName: "Alison",
        albumName: "Souvlaki",
        artistMbid: "slowdive-mb",
        albumMbid: null,
        trackMbid: "alison-mb",
        status: "done",
        libraryOwned: false,
        ...job,
      } satisfies FlowJob,
    ]);
  }
  // A new copy, as a flow page builds the track at each tap, so the screen
  // reads the page's job when the playing track changes.
  await act(() => playQueueFrom([{ ...alison }], alison.id, WEEKLY_FLOW));
  return utils;
}

describe("NowPlayingScreen favorite button", () => {
  const nude = { ...track("9", "Nude"), identityKey: "recording:nude" };

  async function renderPlayingNude() {
    const utils = await renderScreen();
    await act(() => playAlbumFromTrack([nude], nude, album));
    return utils;
  }

  it("adds the playing track to favorites", async () => {
    const { findByLabelText } = await renderPlayingNude();

    await fireEvent.press(await findByLabelText("Add Nude to favorites"));

    expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
      ["song:recording:nude"],
      true,
    );
  });

  it("removes a track that is already a favorite", async () => {
    mockGetLibraryFavorites.mockResolvedValue(
      favoritesWith({ identityKey: "recording:nude" }),
    );
    const { findByLabelText } = await renderPlayingNude();

    await fireEvent.press(await findByLabelText("Remove Nude from favorites"));

    expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
      ["song:recording:nude"],
      false,
    );
  });

  it("fills the heart on the tap, before the server answers", async () => {
    let finishToggle = (_value: unknown) => {};
    mockUpdateLibraryFavorites.mockReturnValueOnce(
      new Promise((resolve) => {
        finishToggle = resolve;
      }),
    );
    const { findByLabelText } = await renderPlayingNude();

    await fireEvent.press(await findByLabelText("Add Nude to favorites"));

    expect(await findByLabelText("Remove Nude from favorites")).toBeTruthy();

    // Left pending, the mutation keeps Jest from exiting.
    await act(async () => {
      finishToggle({ changedIds: [] });
    });
  });

  it("empties the heart again when the server refuses", async () => {
    mockUpdateLibraryFavorites.mockRejectedValueOnce(new Error("refused"));
    const { findByLabelText } = await renderPlayingNude();

    await fireEvent.press(await findByLabelText("Add Nude to favorites"));

    expect(await findByLabelText("Add Nude to favorites")).toBeTruthy();
    expect(mockUpdateLibraryFavorites).toHaveBeenCalledTimes(1);
  });

  it("ignores a tap until it knows whether the track is a favorite", async () => {
    mockGetLibraryFavorites.mockReturnValue(new Promise(() => {}));
    const { findByLabelText } = await renderPlayingNude();

    await fireEvent.press(await findByLabelText("Add Nude to favorites"));

    expect(mockUpdateLibraryFavorites).not.toHaveBeenCalled();
  });

  it("shows no heart for a track the favorites API can't address", async () => {
    const { queryByLabelText } = await renderPlaying();

    expect(queryByLabelText(/favorites$/)).toBeNull();
  });

  describe("on a flow's own track", () => {
    it("adds it to favorites by its place in the flow", async () => {
      const { findByLabelText } = await renderPlayingAlison();

      await fireEvent.press(await findByLabelText("Add Alison to favorites"));

      expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
        ["flow-song:flow-1:job-1"],
        true,
      );
    });

    it.each([
      [
        "starred under its own id",
        { ...favoritesWith(), playlistSongIds: ["flow-song:flow-1:job-1"] },
      ],
      // Only the library track is starred.
      [
        "a library favorite",
        favoritesWith({
          identityKey: "recording:alison",
          mbid: "alison-mb",
          available: true,
        }),
      ],
    ])("fills the heart when it's %s", async (_case, favorites) => {
      mockGetLibraryFavorites.mockResolvedValue(favorites);
      const { findByLabelText } = await renderPlayingAlison();

      expect(
        await findByLabelText("Remove Alison from favorites"),
      ).toBeTruthy();
    });
  });
});

describe("NowPlayingScreen", () => {
  it("shows the track and transport, with up next behind the queue button", async () => {
    const { getByText, getByLabelText, queryByText } = await renderPlaying();

    expect(getByText("Everything In Its Right Place")).toBeTruthy();
    expect(getByText("Radiohead")).toBeTruthy();
    expect(getByLabelText("Play")).toBeTruthy();
    expect(getByLabelText("Previous track")).toBeTruthy();
    expect(getByLabelText("Next track")).toBeTruthy();
    expect(queryByText("The National Anthem")).toBeNull();

    await fireEvent.press(getByLabelText("Queue"));

    // Up next counts and lists what follows the current track, in order.
    expect(getByLabelText("Next from Kid A, 2 songs")).toBeTruthy();
    expect(getByText("Kid A")).toBeTruthy();
    expect(getByText("The National Anthem")).toBeTruthy();

    await fireEvent.press(getByLabelText("Queue"));

    expect(queryByText("The National Anthem")).toBeNull();
  });

  it("shows the file's format and bitrate, and reads them out in full", async () => {
    const { getByText, getByLabelText } = await renderPlaying();

    expect(getByText("FLAC · 1042 kbps")).toBeTruthy();
    expect(getByLabelText("FLAC, 1042 kilobits per second")).toBeTruthy();
  });

  it("shows the Preview tag where a file's quality goes", async () => {
    const { getByText, queryByText } = await renderScreen();
    const preview: PlayerTrack = {
      ...alison,
      url: "",
      streamPath: null,
      clipPath: "/api/deezer/preview/1.mp3",
      favorite: null,
      isPreview: true,
    };

    await act(() => playQueueFrom([preview], preview.id, WEEKLY_FLOW));
    expect(getByText("Preview")).toBeTruthy();

    await act(() => playAlbumFromTrack(albumTracks, albumTracks[0], album));
    expect(queryByText("Preview")).toBeNull();
    expect(getByText("FLAC · 1042 kbps")).toBeTruthy();
  });

  it("names the cache before the format of a song fetched ahead", async () => {
    try {
      const { findByText, queryByText } = await renderPlaying();
      await act(async () => {
        engine.stateChange("playing", undefined);
      });
      expect(queryByText(/^Cached/)).toBeNull();

      await act(async () => {
        downloads
          .filter((download) => download.destination.includes("/prefetch/"))
          .forEach((download) => download.finish(1_000));
        for (let i = 0; i < 10; i++) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      });
      await act(async () => {
        engine.trackChange(
          {
            id: "2",
            title: "Kid A",
            artist: "Radiohead",
            album: "Kid A",
            duration: 0,
            url: "https://test.example/2",
            artwork: null,
          },
          "skip",
        );
      });

      expect(await findByText("Cached · FLAC · 1042 kbps")).toBeTruthy();
    } finally {
      await forgetAudioCache();
    }
  });

  it("holds a placeholder where the format goes while the track converts", async () => {
    const { getByLabelText, queryByText } = await renderPlaying();
    try {
      await act(async () =>
        setPlaybackSettings({
          transcoding: {
            ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
            wifi: { format: "aac", kbps: 192, losslessOnly: false },
          },
        }),
      );
      // The engine moves on before the next track's converted file is in.
      await act(async () =>
        engine.trackChange(
          {
            id: "2",
            title: "Kid A",
            artist: "Radiohead",
            album: "Kid A",
            duration: 0,
            url: "",
          },
          "skip",
        ),
      );

      expect(getByLabelText("Transcoding")).toBeTruthy();
      expect(queryByText(/FLAC/)).toBeNull();
    } finally {
      await act(async () => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));
    }
  });

  it("closes from the grabber, for anyone who can't drag it", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("Close player"));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("opens the artist page from the artist line, under the sheet", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("View artist Radiohead"));

    expectLeftFor({
      pathname: "/(app)/(tabs)/(library)/artist/[mbid]",
      params: { mbid: "artist-mb-1", name: "Radiohead" },
    });
  });

  it("opens the album page from the song's title, under the sheet", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("View album Kid A"));

    expectLeftFor({
      pathname: "/(app)/(tabs)/(library)/album/[ref]",
      params: expect.objectContaining({
        ref: "canonical-album-1",
        title: "Kid A",
      }),
    });
  });

  it("opens the album page from the menu, under the player", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("Go to Album"));

    expectLeftFor({
      pathname: "/(app)/(tabs)/(library)/album/[ref]",
      params: expect.objectContaining({
        ref: "canonical-album-1",
        title: "Kid A",
      }),
    });
  });

  it("runs a plugin's track action on the playing Library track", async () => {
    const noteTracks = {
      pluginId: "eden",
      pluginName: "Eden",
      id: "track",
      label: "Note these tracks",
      target: "track",
    };
    mockGetPluginActions.mockResolvedValue({
      actions: [noteTracks],
      albumGroups: false,
    });
    mockRunPluginAction.mockResolvedValue("Noted");
    const airbag = {
      ...track("76", "Airbag"),
      streamPath: "/library/stream/12/76",
    };
    const { findByLabelText } = await renderScreen();
    await act(() => playAlbumFromTrack([airbag], airbag, album));

    await fireEvent.press(await findByLabelText("Note these tracks"));

    expect(mockRunPluginAction).toHaveBeenCalledWith(noteTracks, {
      trackIds: ["76"],
    });
  });

  it("adds the playing track to a playlist from the menu", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("Add to Playlist"));

    expect(mockOpenAddToPlaylist).toHaveBeenCalledWith(
      expect.objectContaining({
        artistName: "Radiohead",
        trackName: "Everything In Its Right Place",
        albumName: "Kid A",
        artistMbid: "artist-mb-1",
      }),
    );
  });

  it("opens a playlist track's own artist, with no album to show", async () => {
    const { getByLabelText, getByText, queryByLabelText } =
      await renderScreen();
    await act(() =>
      playQueueFrom(
        [
          {
            id: "job-1",
            title: "Alison",
            artist: "Slowdive",
            album: "",
            duration: 0,
            url: "https://test.example/api/playlists/stream/job-1",
            artwork: null,
            streamPath: "/playlists/stream/job-1",
            coverPath: null,
            trackMbid: null,
            artistMbid: "slowdive-mb",
            albumMbid: null,
            favorite: null,
          },
        ],
        "job-1",
        {
          albumTitle: "Road Trip",
          artistName: "",
          coverPath: null,
          artworkUrl: null,
          albumMbid: null,
          artistMbid: null,
        },
      ),
    );

    expect(getByText("Slowdive")).toBeTruthy();
    expect(queryByLabelText("Go to Album")).toBeNull();
    expect(queryByLabelText(/^View album/)).toBeNull();
    await fireEvent.press(getByLabelText("View artist Slowdive"));

    expectLeftFor({
      pathname: "/(app)/(tabs)/(library)/artist/[mbid]",
      params: { mbid: "slowdive-mb", name: "Slowdive" },
    });
  });

  it("offers no artist for a song without one, queued behind another artist's album", async () => {
    const { getByText, queryByLabelText } = await renderPlaying();
    await act(() =>
      addItemsToQueue(
        [
          {
            ...alison,
            id: "job-2",
            title: "Eat Your Man",
            artist: "Dom Dolla & Nelly Furtado",
            url: "https://test.example/api/playlists/stream/job-2",
            streamPath: "/playlists/stream/job-2",
            trackMbid: null,
            artistMbid: null,
            favorite: null,
          },
        ],
        {
          albumTitle: "Your Top Songs 2023",
          artistName: "",
          coverPath: null,
          artworkUrl: null,
          albumMbid: null,
          artistMbid: null,
        },
      ),
    );
    await act(async () =>
      engine.trackChange(
        {
          id: "job-2",
          title: "Eat Your Man",
          artist: "Dom Dolla & Nelly Furtado",
          album: "Souvlaki",
          duration: 0,
          url: "",
        },
        "skip",
      ),
    );

    expect(getByText("Eat Your Man")).toBeTruthy();
    expect(getByText("Dom Dolla & Nelly Furtado")).toBeTruthy();
    expect(queryByLabelText("Go to Artist")).toBeNull();
    expect(queryByLabelText(/^View artist/)).toBeNull();
  });

  it("seeks when the scrubber is released", async () => {
    const { getByLabelText } = await renderPlaying();
    await act(async () => {
      engine.progress(30, 240, false);
    });

    await fireEvent(
      getByLabelText("Seek within the track"),
      "slidingComplete",
      120,
    );

    expect(player.seek).toHaveBeenCalledWith(120);
  });

  it("drops the seek target when the track changes", async () => {
    const { getByLabelText, getByText } = await renderPlaying();
    await act(async () => {
      engine.progress(30, 240, false);
    });
    await fireEvent(
      getByLabelText("Seek within the track"),
      "slidingComplete",
      120,
    );
    expect(getByText("2:00")).toBeTruthy();

    await act(async () => {
      engine.trackChange(
        {
          id: "2",
          title: "Kid A",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: "https://test.example/2",
          artwork: null,
        },
        "skip",
      );
    });

    // The new track starts over; 2:00 belonged to the old one.
    expect(getByText("0:00")).toBeTruthy();
  });

  it("lets the ticks take over again when a seek fails", async () => {
    const { getByLabelText, getByText } = await renderPlaying();
    await act(async () => {
      engine.progress(30, 240, false);
    });
    player.seek.mockRejectedValueOnce(new Error("engine gone"));

    await fireEvent(
      getByLabelText("Seek within the track"),
      "slidingComplete",
      120,
    );
    await act(async () => {});

    expect(getByText("0:30")).toBeTruthy();
  });

  it("keeps a newer seek target when an older seek fails late", async () => {
    const { getByLabelText, getByText } = await renderPlaying();
    await act(async () => {
      engine.progress(30, 240, false);
    });

    let rejectFirstSeek!: (error: Error) => void;
    player.seek.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFirstSeek = reject;
        }),
    );

    await fireEvent(
      getByLabelText("Seek within the track"),
      "slidingComplete",
      120,
    );
    await fireEvent(
      getByLabelText("Seek within the track"),
      "slidingComplete",
      200,
    );
    await act(async () => {
      rejectFirstSeek(new Error("engine gone"));
    });

    // The failure belonged to the 2:00 seek; the 3:20 target stays.
    expect(getByText("3:20")).toBeTruthy();
  });

  it("shows nothing up next when the playing item is not in the queue", async () => {
    const { getByText, getByLabelText } = await renderPlaying();
    await fireEvent.press(getByLabelText("Queue"));

    // A clip mid-transition: the engine reports an item the facade never
    // queued, so no queue position exists.
    await act(async () => {
      engine.trackChange(
        {
          id: "unqueued-clip",
          title: "Preview",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: "https://preview.example/9.mp3",
          artwork: null,
        },
        "user_action",
      );
    });

    expect(getByText("Nothing up next.")).toBeTruthy();
  });

  it("hearts an up-next favorite queued without its favorite key, as radio queues one", async () => {
    mockGetLibraryFavorites.mockResolvedValue(favoritesWith({ id: "3" }));
    const libraryTracks = albumTracks.map((entry) => ({
      ...entry,
      streamPath: `/library/stream/12/${entry.id}`,
    }));
    const { getByLabelText, findByLabelText } = await renderScreen();
    await act(() => playAlbumFromTrack(libraryTracks, libraryTracks[0], album));

    await fireEvent.press(getByLabelText("Queue"));

    expect(
      await findByLabelText("Play The National Anthem by Radiohead, Favorite"),
    ).toBeTruthy();
  });

  it("plays a tapped up-next track without rebuilding the queue", async () => {
    const { getByLabelText } = await renderPlaying();
    await fireEvent.press(getByLabelText("Queue"));
    player.playSong.mockClear();
    queue.createPlaylist.mockClear();

    await fireEvent.press(
      getByLabelText("Play The National Anthem by Radiohead"),
    );

    expect(player.playSong).toHaveBeenCalledWith("3", "playlist-1");
    expect(queue.createPlaylist).not.toHaveBeenCalled();
  });

  it("lists a copy of the playing song in up next, and plays that copy", async () => {
    const { getByLabelText } = await renderPlaying();
    await act(() => addToQueue([albumTracks[0]], album));
    await fireEvent.press(getByLabelText("Queue"));
    player.playSong.mockClear();

    expect(getByLabelText("Your Queue, 1 song")).toBeTruthy();
    await fireEvent.press(
      getByLabelText("Play Everything In Its Right Place by Radiohead"),
    );

    expect(player.playSong).toHaveBeenCalledWith("1#2", "playlist-1");
  });

  it.each([
    {
      cleared: "Your Queue",
      left: "Next from Kid A, 2 songs",
      gone: ["Pyramid Song"],
    },
    {
      cleared: "Next from Kid A",
      left: "Your Queue, 1 song",
      gone: ["Kid A", "The National Anthem"],
    },
  ])("clears only $cleared", async ({ cleared, left, gone }) => {
    const { getByLabelText, queryByLabelText } = await renderPlaying();
    await act(() => addToQueue([track("8", "Pyramid Song")], album));
    await fireEvent.press(getByLabelText("Queue"));
    expect(getByLabelText("Your Queue, 1 song")).toBeTruthy();
    expect(getByLabelText("Next from Kid A, 2 songs")).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByLabelText(`Clear ${cleared}`));
    });

    expect(getByLabelText(left)).toBeTruthy();
    for (const song of gone) {
      expect(queryByLabelText(`Play ${song} by Radiohead`)).toBeNull();
    }
  });

  // Rows: Your Queue, Pyramid Song, Next from Kid A, Kid A, The National
  // Anthem, then the Autoplay heading.
  it.each([
    [
      "into Your Queue",
      { from: 3, to: 1 },
      ["Your Queue, 2 songs", "Next from Kid A, 1 song"],
    ],
    [
      "above Your Queue's heading",
      { from: 3, to: 0 },
      ["Your Queue, 2 songs", "Next from Kid A, 1 song"],
    ],
    ["out of Your Queue", { from: 1, to: 4 }, ["Next from Kid A, 3 songs"]],
  ])("a song dragged %s joins where it lands", async (_, drag, headings) => {
    const { getByLabelText, getAllByLabelText } = await renderPlaying();
    await act(() => addToQueue([track("8", "Pyramid Song")], album));
    await fireEvent.press(getByLabelText("Queue"));

    await act(async () => mockReorder(drag));

    expect(
      getAllByLabelText(/^(Your Queue|Next from Kid A),/).map(
        (heading) => heading.props.accessibilityLabel,
      ),
    ).toEqual(headings);
  });

  function upNextLabels(getAllByLabelText: (label: RegExp) => unknown[]) {
    return getAllByLabelText(/^Play .* by Radiohead$/).map(
      (row) =>
        (row as { props: { accessibilityLabel: string } }).props
          .accessibilityLabel,
    );
  }

  it.each([
    { action: "Play Next", song: "The National Anthem" },
    { action: "Move to End", song: "Kid A" },
  ])("moves a song with $action from its menu", async ({ action, song }) => {
    await act(() => setShuffle(false));
    const { getByLabelText, findByLabelText, getAllByLabelText } =
      await renderPlaying();
    await fireEvent.press(getByLabelText("Queue"));
    // The rows' menus mount once the list has kept still.
    await act(() => mockRowsOnScreen());
    const item = await findByLabelText(`${action} (More for ${song})`);

    await act(async () => {
      fireEvent.press(item);
    });

    expect(upNextLabels(getAllByLabelText)).toEqual([
      "Play The National Anthem by Radiohead",
      "Play Kid A by Radiohead",
    ]);
  });

  it("removes a song from its menu", async () => {
    await act(() => setShuffle(false));
    const { getByLabelText, queryByLabelText } = await renderPlaying();
    await fireEvent.press(getByLabelText("Queue"));
    // Before the list has kept still, a press on ⋯ mounts its menu at once.
    await fireEvent.press(getByLabelText("More for Kid A"));

    await act(async () => {
      fireEvent.press(getByLabelText("Remove from Queue (More for Kid A)"));
    });

    expect(queryByLabelText("Play Kid A by Radiohead")).toBeNull();
    expect(getByLabelText("Next from Kid A, 1 song")).toBeTruthy();
  });

  it("saves the playing track from its menu", async () => {
    setSavedLibraryUser(1);
    try {
      const { getByLabelText } = await renderPlaying();

      await act(async () => {
        fireEvent.press(getByLabelText("Save Offline"));
        for (let i = 0; i < 5; i++) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      });

      // Fetching ahead downloads too, into its own folder.
      const saves = downloads.filter((download) =>
        download.destination.includes("/saved-offline/"),
      );
      expect(saves.map((download) => download.url)).toEqual([
        "https://test.example/api/stream/12/1?token=test-token-123",
      ]);
    } finally {
      await forgetSavedLibrary();
      setSavedLibraryUser(null);
    }
  });

  it("saves the playing track as its own file while it plays as a conversion", async () => {
    setSavedLibraryUser(1);
    const flac = {
      ...track("1", "Airbag"),
      streamPath: "/library/stream/12/1",
    };
    try {
      const { getByLabelText, findByText } = await renderScreen();
      await act(async () =>
        setPlaybackSettings({
          transcoding: {
            ...DEFAULT_PLAYBACK_SETTINGS.transcoding,
            wifi: { format: "aac", kbps: 192, losslessOnly: false },
          },
        }),
      );
      await act(() => playAlbumFromTrack([flac], flac, album));
      expect(await findByText("AAC · 192 kbps")).toBeTruthy();
      const earlier = downloads.length;

      await act(async () => {
        fireEvent.press(getByLabelText("Save Offline"));
        for (let i = 0; i < 5; i++) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      });

      const saves = downloads
        .slice(earlier)
        .filter((download) => download.destination.includes("/saved-offline/"));
      expect(saves.map((download) => download.destination)).toEqual([
        expect.stringMatching(/\/saved-offline\/1\.flac$/),
      ]);
    } finally {
      await act(async () => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));
      await forgetSavedLibrary();
      setSavedLibraryUser(null);
    }
  });

  it("offline, shows an unsaved up-next track as unavailable and stays put on a tap", async () => {
    const { getByLabelText } = await renderPlaying();
    mockOffline = true;
    try {
      await fireEvent.press(getByLabelText("Queue"));
      player.playSong.mockClear();

      const row = getByLabelText("Play The National Anthem by Radiohead");
      expect(row.props.accessibilityState).toEqual({ disabled: true });
      await fireEvent.press(row);

      expect(player.playSong).not.toHaveBeenCalled();
      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Not saved on this phone" }),
      );
    } finally {
      mockOffline = false;
    }
  });

  it("cycles repeat from off through the queue to one track", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("Repeat: off"));
    expect(player.setRepeatMode).toHaveBeenLastCalledWith("Playlist");

    await fireEvent.press(getByLabelText("Repeat: all"));
    expect(player.setRepeatMode).toHaveBeenLastCalledWith("track");

    await fireEvent.press(getByLabelText("Repeat: one"));
    expect(player.setRepeatMode).toHaveBeenLastCalledWith("off");
  });

  it("marks shuffle selected once toggled", async () => {
    const { getByLabelText } = await renderPlaying();

    await fireEvent.press(getByLabelText("Shuffle"));

    expect(getByLabelText("Shuffle").props.accessibilityState?.selected).toBe(
      true,
    );
  });

  it("swaps the play control for pause while playing", async () => {
    const { getByLabelText } = await renderPlaying();

    await act(async () => {
      engine.stateChange("playing", undefined);
    });

    await fireEvent.press(getByLabelText("Pause"));
    expect(player.pause).toHaveBeenCalledTimes(1);
  });
});

describe("NowPlayingScreen Next from", () => {
  const inLibrary = (path: string) => `/(app)/(tabs)/(library)${path}`;
  const second = { ...alison, id: "job-2", title: "Souvlaki Space Station" };

  async function openQueue(context: PlayerAlbumContext) {
    const utils = await renderScreen();
    await act(() => playQueueFrom([{ ...alison }, second], "job-1", context));
    await fireEvent.press(utils.getByLabelText("Queue"));
    return utils;
  }

  afterEach(() => {
    mockOffline = false;
  });

  it.each([
    [
      "flow",
      collectionPlayerContext({ kind: "flow", id: "f1", name: "Weekly" }),
      { pathname: inLibrary("/flow/[id]"), params: { id: "f1" } },
    ],
    [
      "playlist",
      collectionPlayerContext({ kind: "shared", id: "p1", name: "Gym" }),
      { pathname: inLibrary("/playlist/[id]"), params: { id: "p1" } },
    ],
    [
      "artist",
      artistPlayerContext("Slowdive", "slowdive-mb"),
      {
        pathname: inLibrary("/artist/[mbid]"),
        params: { mbid: "slowdive-mb", name: "Slowdive" },
      },
    ],
    [
      "Discover playlist",
      editorialContext({
        provider: "discovery",
        id: "genre-rock",
        name: "Rock For You",
      }),
      {
        pathname: inLibrary("/editorial/[provider]/[id]"),
        params: {
          provider: "discovery",
          id: "genre-rock",
          name: "Rock For You",
        },
      },
    ],
    [
      "chart",
      chartContext("132", "Top Pop"),
      { pathname: inLibrary("/trending/[chart]"), params: { chart: "132" } },
    ],
    [
      "shuffled Library",
      LIBRARY_SHUFFLE,
      { pathname: inLibrary(""), params: {} },
    ],
    [
      "Library album",
      album,
      {
        pathname: inLibrary("/album/[ref]"),
        params: expect.objectContaining({
          ref: "canonical-album-1",
          title: "Kid A",
        }),
      },
    ],
  ])("opens the %s the queue came from", async (_case, context, href) => {
    const { getByRole } = await openQueue(context);

    await fireEvent.press(
      getByRole("button", { name: `Next from ${context.albumTitle}, 1 song` }),
    );

    expectLeftFor(href);
  });

  it("opens it from the heading under songs added to the queue", async () => {
    const context = collectionPlayerContext({
      kind: "flow",
      id: "f1",
      name: "Weekly",
    });
    const { getByRole, getByLabelText } = await openQueue(context);
    await act(() => addItemsToQueue([{ ...second, id: "job-3" }], context));
    expect(getByLabelText("Your Queue, 1 song")).toBeTruthy();

    await fireEvent.press(
      getByRole("button", { name: "Next from Weekly, 1 song" }),
    );

    expectLeftFor({
      pathname: inLibrary("/flow/[id]"),
      params: { id: "f1" },
    });
  });

  it("is plain text for a queue with no page", async () => {
    const { getByLabelText, queryByRole } = await openQueue(WEEKLY_FLOW);

    expect(getByLabelText("Next from Weekly Flow, 1 song")).toBeTruthy();
    expect(queryByRole("button", { name: /^Next from/ })).toBeNull();
  });

  it("is plain text offline for a playlist that isn't on the phone", async () => {
    const { getByLabelText, queryByRole } = await openQueue(
      collectionPlayerContext({ kind: "shared", id: "p1", name: "Gym" }),
    );
    mockOffline = true;
    // Closed and opened again, which reads the connection afresh.
    await fireEvent.press(getByLabelText("Queue"));
    await fireEvent.press(getByLabelText("Queue"));

    expect(getByLabelText("Next from Gym, 1 song")).toBeTruthy();
    expect(queryByRole("button", { name: /^Next from/ })).toBeNull();
  });
});

describe("NowPlayingScreen Go to the queue's source", () => {
  const inLibrary = (path: string) => `/(app)/(tabs)/(library)${path}`;
  const GYM = collectionPlayerContext({
    kind: "shared",
    id: "p1",
    name: "Gym",
  });

  async function renderFrom(
    context: PlayerAlbumContext,
    song: PlayerTrack = alison,
  ) {
    const utils = await renderScreen();
    await act(() => playQueueFrom([{ ...song }], song.id, context));
    return utils;
  }

  afterEach(() => {
    mockOffline = false;
  });

  it.each([
    [
      "Go to Playlist",
      GYM,
      { pathname: inLibrary("/playlist/[id]"), params: { id: "p1" } },
    ],
    [
      "Go to Playlist",
      editorialContext({ provider: "mix", id: "daily-1", name: "Daily Mix 1" }),
      {
        pathname: inLibrary("/editorial/[provider]/[id]"),
        params: { provider: "mix", id: "daily-1", name: "Daily Mix 1" },
      },
    ],
    [
      "Go to Flow",
      collectionPlayerContext({ kind: "flow", id: "f1", name: "Weekly" }),
      { pathname: inLibrary("/flow/[id]"), params: { id: "f1" } },
    ],
    [
      "Go to Chart",
      chartContext("132", "Top Pop"),
      { pathname: inLibrary("/trending/[chart]"), params: { chart: "132" } },
    ],
    ["Go to Library", LIBRARY_SHUFFLE, { pathname: inLibrary(""), params: {} }],
  ])("%s opens where the queue came from", async (title, context, href) => {
    const { getByLabelText } = await renderFrom(context);

    await fireEvent.press(getByLabelText(title));

    expectLeftFor(href);
  });

  // Each would sit beside the song's own Go to Album and Go to Artist.
  it.each([
    ["an album", album],
    ["an artist", artistPlayerContext("Slowdive", "slowdive-mb")],
  ])("adds nothing for %s", async (_case, context) => {
    const { getAllByText } = await renderFrom(context);

    const titles = getAllByText(/^Go to /).map((item) => item.props.children);
    expect(new Set(titles).size).toBe(titles.length);
    for (const title of titles) {
      expect(["Go to Album", "Go to Artist"]).toContain(title);
    }
  });

  it("leaves it out for a song Autoplay added", async () => {
    const { queryByLabelText } = await renderFrom(GYM, {
      ...alison,
      autoplay: true,
    });

    expect(queryByLabelText("More actions")).toBeTruthy();
    expect(queryByLabelText("Go to Playlist")).toBeNull();
  });

  it("leaves it out offline for a playlist that isn't on the phone", async () => {
    const { getByLabelText, queryByLabelText } = await renderFrom(GYM);
    expect(getByLabelText("Go to Playlist")).toBeTruthy();
    mockOffline = true;
    // Any render reads the connection afresh.
    await fireEvent.press(getByLabelText("Queue"));

    expect(getByLabelText("More actions")).toBeTruthy();
    expect(queryByLabelText("Go to Playlist")).toBeNull();
  });
});

describe("NowPlayingScreen Go to Album", () => {
  // A flow's or playlist's song names its album only by release group.
  const souvlakiSong: PlayerTrack = { ...alison, albumMbid: "rg-souvlaki" };
  const SOUVLAKI: ReleaseGroupDetails = {
    id: "rg-souvlaki",
    title: "Souvlaki",
    "primary-type": "Album",
    "secondary-types": [],
    "first-release-date": "1993-05-17",
    "artist-credit": [
      { name: "Slowdive", artist: { id: "slowdive-mb", name: "Slowdive" } },
    ],
  };
  const IN_LIBRARY = {
    "rg-souvlaki": {
      libraryAlbumId: "31",
      libraryArtistId: "9",
      status: "available",
      ownedTrackMbids: [],
    },
  };

  /** Holds the album lookup until the test answers it. */
  async function renderPlayingSouvlaki() {
    let answerLookup: (value: object) => void = () => {};
    mockLookupAlbums.mockReturnValue(
      new Promise((resolve) => {
        answerLookup = resolve;
      }),
    );
    mockReleaseGroup.mockResolvedValue(SOUVLAKI);
    const utils = await renderScreen();
    await act(() =>
      playQueueFrom([{ ...souvlakiSong }], souvlakiSong.id, WEEKLY_FLOW),
    );
    return {
      ...utils,
      answerLookup: (value: object) => act(async () => answerLookup(value)),
    };
  }

  it.each([
    {
      when: "the Library has it",
      lookup: IN_LIBRARY,
      href: {
        pathname: "/(app)/(tabs)/(library)/album/[ref]",
        params: expect.objectContaining({
          ref: "31",
          albumMbid: "rg-souvlaki",
          title: "Souvlaki",
        }),
      },
    },
    {
      when: "the Library doesn't",
      lookup: {},
      href: {
        pathname: "/(app)/(tabs)/(library)/release/[mbid]",
        params: expect.objectContaining({
          mbid: "rg-souvlaki",
          title: "Souvlaki",
          artistName: "Slowdive",
        }),
      },
    },
  ])(
    "opens a playlist song's album when $when, under the player, once the lookups answer",
    async ({ lookup, href }) => {
      const { getByLabelText, answerLookup } = await renderPlayingSouvlaki();

      expect(getByLabelText("Go to Album")).toBeDisabled();
      expect(mockLookupAlbums).toHaveBeenCalledWith(["rg-souvlaki"]);
      await answerLookup(lookup);
      await fireEvent.press(getByLabelText("Go to Album"));

      expectLeftFor(href);
    },
  );

  it("opens a playlist song's album from its title once the lookups answer", async () => {
    const { getByLabelText, queryByLabelText, answerLookup } =
      await renderPlayingSouvlaki();

    expect(queryByLabelText("View album Souvlaki")).toBeNull();
    await answerLookup(IN_LIBRARY);
    await fireEvent.press(getByLabelText("View album Souvlaki"));

    expectLeftFor({
      pathname: "/(app)/(tabs)/(library)/album/[ref]",
      params: expect.objectContaining({ ref: "31" }),
    });
  });

  describe("offline", () => {
    const KID_A_ROUTE = {
      title: "Kid A",
      artistName: "Radiohead",
      artistMbid: "artist-mb-1",
      albumMbid: "album-mb-1",
      coverUrl: "",
      libraryAlbumId: "canonical-album-1",
      artistId: "",
    };

    beforeEach(() => setSavedLibraryUser(1));

    // The screen is still up, and follows the saves as they go.
    afterEach(async () => {
      mockOffline = false;
      await act(async () => {
        await forgetSavedLibrary();
        await setSavedLibraryUser(null);
      });
    });

    async function saveKidA() {
      await act(async () => {
        saveAlbum({
          ref: "canonical-album-1",
          route: KID_A_ROUTE,
          tracks: albumTracks,
        });
        await new Promise((resolve) => setImmediate(resolve));
      });
      // Android saves one file at a time, so each lands before the next.
      await act(async () => {
        while (downloads.length > 0) {
          downloads.shift()!.finish(1_000);
          for (let i = 0; i < 10; i++) {
            await new Promise((resolve) => setImmediate(resolve));
          }
        }
      });
    }

    it("opens the album saved on the phone in the Library tab", async () => {
      await saveKidA();
      mockOffline = true;
      const { getByLabelText } = await renderPlaying();

      await fireEvent.press(getByLabelText("Go to Album"));

      expectLeftFor({
        pathname: "/(app)/(tabs)/(library)/album/[ref]",
        params: { ref: "canonical-album-1", ...KID_A_ROUTE },
      });
    });

    it("opens the artist's saved music in the Library tab", async () => {
      await saveKidA();
      mockOffline = true;
      const { getByLabelText } = await renderPlaying();

      await fireEvent.press(getByLabelText("Go to Artist"));

      expectLeftFor({
        pathname: "/(app)/(tabs)/(library)/artist/[mbid]",
        params: { mbid: "artist-mb-1", name: "Radiohead" },
      });
    });

    it("offers no artist with nothing of theirs saved", async () => {
      mockOffline = true;
      const { queryByLabelText } = await renderPlaying();

      expect(queryByLabelText("Go to Artist")).toBeNull();
      expect(queryByLabelText("View artist Radiohead")).toBeNull();
    });
  });
});

describe("NowPlayingScreen Add to Library", () => {
  it("adds a flow track from the menu, by what the player knows of it", async () => {
    mockRequestTrackDownload.mockResolvedValue({
      success: true,
      queued: false,
      reused: true,
    });
    const { findByLabelText } = await renderPlayingAlison();

    await fireEvent.press(await findByLabelText("Add to Library"));

    expect(mockRequestTrackDownload).toHaveBeenCalledWith({
      artistName: "Slowdive",
      trackName: "Alison",
      albumName: "Souvlaki",
      artistMbid: "slowdive-mb",
      albumMbid: null,
      trackMbid: "alison-mb",
    });
  });

  it("sends the release the flow picked, once the flow's page has loaded the track", async () => {
    mockRequestTrackDownload.mockResolvedValue({
      success: true,
      queued: true,
    });
    const { findByLabelText } = await renderPlayingAlison({
      releaseMbid: "souvlaki-1993",
      trackNumber: 2,
    });

    await fireEvent.press(await findByLabelText("Add to Library"));

    expect(mockRequestTrackDownload).toHaveBeenCalledWith(
      expect.objectContaining({
        trackName: "Alison",
        releaseMbid: "souvlaki-1993",
        trackNumber: 2,
      }),
    );
  });

  it("isn't offered for a flow track the Library already has", async () => {
    const { findByLabelText, queryByLabelText } = await renderPlayingAlison({
      libraryOwned: true,
    });

    expect(await findByLabelText("Add to Playlist")).toBeTruthy();
    expect(queryByLabelText("Add to Library")).toBeNull();
  });

  it("isn't offered for a track played from the Library", async () => {
    const airbag = {
      ...track("76", "Airbag"),
      streamPath: "/library/stream/12/76",
    };
    const { getByLabelText, queryByLabelText } = await renderScreen();
    await act(() => playAlbumFromTrack([airbag], airbag, album));

    expect(getByLabelText("Add to Playlist")).toBeTruthy();
    expect(queryByLabelText("Add to Library")).toBeNull();
  });
});

describe("NowPlayingScreen Delete from Library", () => {
  afterEach(() => jest.restoreAllMocks());

  it("deletes the playing song Aurral downloaded, by its Library id, and lets it go from the player", async () => {
    const airbag = {
      ...track("76", "Airbag"),
      streamPath: "/library/stream/12/76",
      sources: ["aurral" as const],
    };
    // The player's track carries no sources, so they come from its album.
    mockGetCanonicalAlbumTracks.mockResolvedValue([airbag]);
    mockDeleteLibraryTrack.mockResolvedValue({ success: true });
    jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) => {
        buttons?.find((button) => button.style === "destructive")?.onPress?.();
      });
    const { findByLabelText, findByText } = await renderScreen();
    await act(() => playAlbumFromTrack([airbag], airbag, album));

    await act(async () => {
      fireEvent.press(await findByLabelText("Delete from Library"));
    });

    expect(mockGetCanonicalAlbumTracks).toHaveBeenCalledWith("12");
    expect(mockDeleteLibraryTrack).toHaveBeenCalledWith("76");
    // It was all the queue held.
    expect(await findByText("Nothing is playing.")).toBeTruthy();
  });
});

describe("NowPlayingScreen autoplay", () => {
  const teardrop: LibraryQueueTrack = {
    id: "91",
    title: "Teardrop",
    artist: "Massive Attack",
    album: "Mezzanine",
    streamPath: "/library/stream/30/91",
    streamFormat: "flac",
    quality: "FLAC",
    durationMs: 330_000,
    artistMbid: "mb-massive",
    albumMbid: "mb-mezzanine",
    trackMbid: null,
    libraryTrackId: 91,
    libraryAlbumId: 30,
    libraryArtistId: 5,
    artworkUrl: "/library/artwork/30",
    artworkSource: "album",
  };

  afterEach(async () => {
    await act(async () => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));
  });

  it("lists Autoplay's tracks under its own heading, and its switch takes them back", async () => {
    mockGetLibraryRadio.mockResolvedValue([teardrop]);
    await act(async () => {
      await setShuffle(false);
      await setRepeatMode("off");
    });
    const { getByText, getByLabelText, getByRole, queryByLabelText } =
      await renderPlaying();
    await act(async () => {
      engine.stateChange("playing", undefined);
      engine.trackChange(
        {
          id: "3",
          title: "The National Anthem",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: "",
          artwork: null,
        },
        "user_action",
      );
    });
    await fireEvent.press(getByLabelText("Queue"));

    // The album is on its last track, so Autoplay's track sits under its own
    // heading, outside the album's count.
    expect(getByLabelText("Next from Kid A")).toBeTruthy();
    expect(getByText("Nothing up next.")).toBeTruthy();
    expect(getByText("Autoplay")).toBeTruthy();
    expect(getByLabelText("Play Teardrop by Massive Attack")).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByRole("switch", { name: "Autoplay" }));
    });

    expect(queryByLabelText("Play Teardrop by Massive Attack")).toBeNull();
    expect(getByRole("switch", { name: "Autoplay" })).not.toBeChecked();
  });

  it("keeps a song dragged below an empty Autoplay heading the listener's", async () => {
    await act(() => setShuffle(false));
    const { getByLabelText, getByRole } = await renderPlaying();
    await fireEvent.press(getByLabelText("Queue"));

    // Rows: Kid A, The National Anthem, then the Autoplay heading.
    await act(async () => mockReorder({ from: 0, to: 2 }));
    await act(async () => {
      fireEvent.press(getByRole("switch", { name: "Autoplay" }));
    });

    expect(getByLabelText("Next from Kid A, 2 songs")).toBeTruthy();
    expect(getByLabelText("Play Kid A by Radiohead")).toBeTruthy();
  });

  it("makes an Autoplay track the listener's when dragged above its heading", async () => {
    mockGetLibraryRadio.mockResolvedValue([teardrop]);
    await act(async () => {
      await setShuffle(false);
      await setRepeatMode("off");
    });
    const { getByLabelText, getByRole } = await renderPlaying();
    await act(async () => {
      engine.stateChange("playing", undefined);
      engine.trackChange(
        {
          id: "3",
          title: "The National Anthem",
          artist: "Radiohead",
          album: "Kid A",
          duration: 0,
          url: "",
          artwork: null,
        },
        "user_action",
      );
    });
    await fireEvent.press(getByLabelText("Queue"));

    // Rows: "Nothing up next.", the Autoplay heading, then Teardrop.
    await act(async () => mockReorder({ from: 2, to: 0 }));

    expect(getByLabelText("Next from Kid A, 1 song")).toBeTruthy();
    // Turning Autoplay off takes back only Autoplay's own tracks.
    await act(async () => {
      fireEvent.press(getByRole("switch", { name: "Autoplay" }));
    });
    expect(getByLabelText("Play Teardrop by Massive Attack")).toBeTruthy();
  });
});

describe("NowPlayingScreen lyrics", () => {
  const syncedLyrics = {
    synced: true,
    lines: [
      { start: 10_000, value: "Everything" },
      { start: 15_000, value: "" },
      { start: 20_000, value: "In its right place" },
    ],
  };

  function engineTrack(item: Track) {
    return {
      id: item.id,
      title: item.title,
      artist: "Radiohead",
      album: "Kid A",
      duration: 0,
      url: `https://test.example/${item.id}`,
      artwork: null,
    };
  }

  async function playTrack(item: Track) {
    await act(async () => {
      engine.trackChange(engineTrack(item), "skip");
    });
  }

  async function playAt(seconds: number) {
    await act(async () => {
      engine.progress(seconds, 240, false);
    });
  }

  async function setState(state: "playing" | "paused") {
    await act(async () => {
      engine.stateChange(state, undefined);
    });
  }

  async function moveApp(state: AppStateStatus) {
    const calls = (AppState.addEventListener as jest.Mock).mock.calls;
    for (const [event, listener] of calls) {
      if (event === "change") await act(async () => listener(state));
    }
  }

  afterEach(async () => {
    jest.useRealTimers();
    await act(async () => setPlaybackSettings(DEFAULT_PLAYBACK_SETTINGS));
  });

  it("shows synced lyrics behind the lyrics button and marks the line being sung", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { getByLabelText, findByLabelText, getByRole } =
      await renderPlaying();
    await playTrack(albumTracks[0]);
    await playAt(12);

    await fireEvent.press(await findByLabelText("Lyrics"));

    expect(getByLabelText("Lyrics")).toBeSelected();
    expect(getByRole("button", { name: "Everything" })).toBeSelected();
    expect(
      getByRole("button", { name: "In its right place" }),
    ).not.toBeSelected();

    await playAt(21);

    expect(getByRole("button", { name: "Everything" })).not.toBeSelected();
    expect(getByRole("button", { name: "In its right place" })).toBeSelected();
  });

  it("moves the line on between the engine's once-a-second reports, and holds it on pause", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { findByLabelText, getByRole } = await renderPlaying();
    await playTrack(albumTracks[0]);
    await fireEvent.press(await findByLabelText("Lyrics"));
    // Paused first, whatever an earlier test left, so the clock starts again
    // on the fake timers.
    await act(async () => {
      engine.stateChange("paused", undefined);
    });

    jest.useFakeTimers({ now: Date.now() });
    await act(async () => {
      engine.stateChange("playing", undefined);
    });
    await playAt(9.5);
    expect(getByRole("button", { name: "Everything" })).not.toBeSelected();

    await act(async () => {
      jest.advanceTimersByTime(750);
    });
    expect(getByRole("button", { name: "Everything" })).toBeSelected();

    await act(async () => {
      engine.stateChange("paused", undefined);
    });
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(getByRole("button", { name: "Everything" })).toBeSelected();
    expect(
      getByRole("button", { name: "In its right place" }),
    ).not.toBeSelected();
  });

  it("reopens on the lyrics if they were open when the player closed, and on the art if not", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const {
      closePlayer,
      reopenPlayer,
      findByLabelText,
      findByText,
      getByLabelText,
      queryByText,
    } = await renderPlaying();
    await playTrack(albumTracks[0]);
    await fireEvent.press(await findByLabelText("Lyrics"));

    await closePlayer();
    await reopenPlayer();

    expect(await findByText("Everything")).toBeTruthy();
    expect(getByLabelText("Lyrics")).toBeSelected();

    await fireEvent.press(getByLabelText("Lyrics"));
    await closePlayer();
    await reopenPlayer();

    expect(await findByLabelText("Lyrics")).not.toBeSelected();
    expect(queryByText("Everything")).toBeNull();
  });

  it("plays from a tapped line", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { findByLabelText, findByRole } = await renderPlaying();
    await playTrack(albumTracks[0]);
    await fireEvent.press(await findByLabelText("Lyrics"));

    await fireEvent.press(
      await findByRole("button", { name: "In its right place" }),
    );

    expect(player.seek).toHaveBeenCalledWith(20);
  });

  it("shows plain lyrics as text", async () => {
    mockGetLyrics.mockResolvedValue({
      synced: false,
      lines: [{ value: "Kid A" }, { value: "" }, { value: "Kid A again" }],
    });
    const { findByLabelText, getByText } = await renderPlaying();
    await playTrack(albumTracks[0]);

    await fireEvent.press(await findByLabelText("Lyrics"));

    expect(getByText("Kid A\n\nKid A again")).toBeTruthy();
  });

  it("keeps the screen on while lyrics show and a song plays", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { closePlayer, findByLabelText, getByLabelText } =
      await renderPlaying();
    await playTrack(albumTracks[0]);
    await setState("playing");
    expect(screenKeptOn()).toBe(false);

    await fireEvent.press(await findByLabelText("Lyrics"));
    expect(screenKeptOn()).toBe(true);

    await setState("paused");
    expect(screenKeptOn()).toBe(false);
    await setState("playing");
    expect(screenKeptOn()).toBe(true);

    await fireEvent.press(getByLabelText("Lyrics"));
    expect(screenKeptOn()).toBe(false);

    await fireEvent.press(getByLabelText("Lyrics"));
    expect(screenKeptOn()).toBe(true);
    await closePlayer();
    expect(screenKeptOn()).toBe(false);
  });

  it("lets the screen go in the background and holds it again on return", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { findByLabelText } = await renderPlaying();
    await playTrack(albumTracks[0]);
    await setState("playing");
    await fireEvent.press(await findByLabelText("Lyrics"));

    await moveApp("background");
    expect(screenKeptOn()).toBe(false);

    await moveApp("active");
    expect(screenKeptOn()).toBe(true);
  });

  it("lets the screen sleep over lyrics once Settings turns that off", async () => {
    mockGetLyrics.mockResolvedValue(syncedLyrics);
    const { findByLabelText } = await renderPlaying();
    await playTrack(albumTracks[0]);
    await setState("playing");
    await fireEvent.press(await findByLabelText("Lyrics"));
    expect(screenKeptOn()).toBe(true);

    await act(async () =>
      setPlaybackSettings({ keepScreenOnWithLyrics: false }),
    );

    expect(screenKeptOn()).toBe(false);
  });

  it("dims the lyrics button for a track without lyrics, and opens nothing", async () => {
    const { findByLabelText, getByLabelText, queryByLabelText } =
      await renderPlaying();
    await playTrack(albumTracks[0]);

    expect(await findByLabelText("Lyrics")).toBeDisabled();
    await fireEvent.press(getByLabelText("Lyrics"));

    expect(getByLabelText("Lyrics")).not.toBeSelected();
    expect(queryByLabelText("Loading lyrics")).toBeNull();
  });

  it("gives way to the art for a track without lyrics, and comes back for the next that has them", async () => {
    mockGetLyrics.mockImplementation(async ({ title }) =>
      title === "Kid A" ? null : syncedLyrics,
    );
    const { findByLabelText, findByText, queryByLabelText, queryByText } =
      await renderPlaying();
    await playTrack(albumTracks[0]);
    await fireEvent.press(await findByLabelText("Lyrics"));
    expect(await findByText("Everything")).toBeTruthy();

    await playTrack(albumTracks[1]);

    expect(await findByLabelText("Lyrics")).toBeDisabled();
    expect(queryByText("Everything")).toBeNull();
    expect(queryByLabelText("Loading lyrics")).toBeNull();

    await playTrack(albumTracks[2]);

    expect(await findByText("Everything")).toBeTruthy();
  });

  describe("on a saved song", () => {
    beforeEach(() => {
      setSavedLibraryUser(1);
    });

    afterEach(async () => {
      await forgetSavedLibrary();
      setSavedLibraryUser(null);
    });

    async function waitForSaves() {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    /** Saves the playing song from its menu, lyrics and all. */
    async function savePlaying() {
      const screen = await renderPlaying();
      await playTrack(albumTracks[0]);
      await act(async () => {
        fireEvent.press(screen.getByLabelText("Save Offline"));
        await new Promise((resolve) => setImmediate(resolve));
      });
      await act(async () => {
        downloads
          .filter((download) =>
            download.destination.includes("/saved-offline/"),
          )
          .forEach((download) => download.finish(1_000));
        // The file lands, then its lyrics are asked for and written.
        await waitForSaves();
      });
      await screen.unmount();
    }

    async function openLyrics() {
      const screen = await renderPlaying();
      await playTrack(albumTracks[0]);
      await fireEvent.press(await screen.findByLabelText("Lyrics"));
      return screen;
    }

    it("marks it as on the phone in its file's line", async () => {
      await savePlaying();

      const { findByLabelText } = await renderPlaying();
      await playTrack(albumTracks[0]);

      expect(
        await findByLabelText("Saved offline, FLAC, 1042 kilobits per second"),
      ).toBeTruthy();
    });

    it("shows its lyrics from the phone when the server can't be reached", async () => {
      mockGetLyrics.mockResolvedValue(syncedLyrics);
      await savePlaying();

      mockGetLyrics.mockRejectedValue(new Error("Network request failed"));
      const { findByText } = await openLyrics();

      expect(await findByText("Everything")).toBeTruthy();
    });

    it("shows the phone's lyrics at once, and Aurral's newer ones the next time", async () => {
      mockGetLyrics.mockResolvedValue(syncedLyrics);
      await savePlaying();

      mockGetLyrics.mockResolvedValue({
        synced: true,
        lines: [
          { start: 10_000, value: "Yesterday I woke up sucking a lemon" },
        ],
      });
      const first = await openLyrics();
      expect(await first.findByText("Everything")).toBeTruthy();
      await act(waitForSaves);
      await first.unmount();

      const { findByText } = await openLyrics();

      expect(
        await findByText("Yesterday I woke up sucking a lemon"),
      ).toBeTruthy();
    });
  });
});

describe("NowPlayingScreen devices", () => {
  const web = () => ({
    name: "Aurral web",
    writerId: "Aurral web 1a2b3c4d",
    track: { ...albumTracks[1], title: "Roads" },
    positionSeconds: 134,
    savedAt: Date.now() - 60_000,
  });

  async function openSheet() {
    mockOutput = { kind: "phone", name: "iPhone" };
    const screen = await renderPlaying();
    const button = await screen.findByLabelText("Audio output");
    await fireEvent.press(button);
    return { ...screen, button };
  }

  it("marks another device's queue on the output button and plays it here", async () => {
    mockOtherDevice = web();
    const { button, getByText, getByTestId } = await openSheet();

    expect(getByTestId("pick-up-dot")).toBeTruthy();
    expect(button.props.accessibilityHint).toBe(
      "Aurral web has a queue to pick up.",
    );
    expect(getByText("Roads · 2:14 · 1 min ago")).toBeTruthy();

    await fireEvent.press(getByText("Aurral web"));
    expect(mockPickUpQueue).toHaveBeenCalledTimes(1);
  });

  it("says when its queue won't play here", async () => {
    mockOtherDevice = web();
    mockPickUpQueue.mockRejectedValueOnce(new Error("engine"));
    const { getByText } = await openSheet();

    await act(async () => {
      await fireEvent.press(getByText("Aurral web"));
    });

    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't play from Aurral web" }),
    );
  });

  it("leaves out a queue whose device is open now, as the web does", async () => {
    mockOtherDevice = web();
    mockConnect = { devices: [webPlayer()], busyId: null };
    const { queryByText, queryByTestId, getByText } = await openSheet();

    expect(queryByText("Pick Up From")).toBeNull();
    expect(queryByTestId("pick-up-dot")).toBeNull();
    // It's listed among the account's players instead.
    expect(getByText("Aurral Devices")).toBeTruthy();
  });

  it("leaves the section and the dot out when there's nothing to pick up", async () => {
    const { queryByText, queryByTestId } = await openSheet();

    expect(queryByText("Pick Up From")).toBeNull();
    expect(queryByTestId("pick-up-dot")).toBeNull();
  });
});

/** One of the account's other open players, as the roster lists it. */
function webPlayer(overrides: Record<string, unknown> = {}) {
  return {
    clientId: "client-web",
    writerId: "Aurral web 1a2b3c4d",
    name: "Chrome on Windows",
    kind: "web",
    canSetVolume: true,
    outputLabel: null,
    hasQueue: true,
    isPlaying: true,
    trackTitle: "Glory Box",
    trackArtist: "Portishead",
    ...overrides,
  };
}

const mac = () =>
  webPlayer({
    clientId: "client-mac",
    writerId: "Aurral desktop 0f0f",
    name: "Aurral on Mac",
    kind: "desktop",
    hasQueue: false,
    isPlaying: false,
    trackTitle: null,
    trackArtist: null,
  });

describe("NowPlayingScreen Aurral devices", () => {
  async function openSheet() {
    mockOutput = { kind: "phone", name: "iPhone" };
    const screen = await renderPlaying();
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    return screen;
  }

  it("lists the account's other players with what each is doing", async () => {
    mockConnect = { devices: [mac(), webPlayer()], busyId: null };
    const { getByText } = await openSheet();

    expect(getByText("Aurral Devices")).toBeTruthy();
    expect(getByText("Aurral on Mac")).toBeTruthy();
    expect(getByText("Move playback here")).toBeTruthy();
    expect(getByText("Chrome on Windows")).toBeTruthy();
    expect(getByText("Playing · Glory Box")).toBeTruthy();
  });

  it("moves the phone's music to an idle player", async () => {
    mockConnect = { devices: [mac()], busyId: null };
    const { getByText } = await openSheet();

    await fireEvent.press(getByText("Aurral on Mac"));
    expect(mockMoveToDevice).toHaveBeenCalledWith("client-mac");
    expect(mockControlDevice).not.toHaveBeenCalled();
  });

  it("asks whether to bring a busy player's music here, send the phone's there or control it", async () => {
    mockConnect = { devices: [webPlayer()], busyId: null };
    const alert = jest.spyOn(Alert, "alert");
    const { getByText } = await openSheet();

    await fireEvent.press(getByText("Chrome on Windows"));
    // Jest's window is tablet-wide on Android.
    const phone = IS_ANDROID ? "this tablet" : "this iPhone";
    expect(alert).toHaveBeenCalledWith(
      "Control “Chrome on Windows”?",
      `It's playing “Glory Box”. Move Playback Here pauses it and plays its music on ${phone}. Move Playback There plays this music there instead.`,
      expect.any(Array),
      { cancelable: true },
    );
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.map((button) => button.text)).toEqual([
      // Android shows three buttons at most, and a tap outside cancels.
      ...(IS_ANDROID ? [] : ["Cancel"]),
      "Move Playback Here",
      "Move Playback There",
      "Control Chrome on Windows",
    ]);
    const press = (text: string) =>
      buttons.find((button) => button.text === text)!.onPress!();
    press("Move Playback Here");
    expect(mockMoveHere).toHaveBeenCalledWith("client-web");
    press("Move Playback There");
    expect(mockMoveToDevice).toHaveBeenCalledWith("client-web");
    press("Control Chrome on Windows");
    expect(mockControlDevice).toHaveBeenCalledWith("client-web");
    alert.mockRestore();
  });

  it("shows a move under way", async () => {
    mockConnect = { devices: [mac()], busyId: "client-mac" };
    const { getByRole } = await openSheet();

    expect(
      getByRole("button", { name: /Aurral on Mac/ }).props.accessibilityState,
    ).toMatchObject({ busy: true });
  });
});

describe("NowPlayingScreen controlling another player", () => {
  const roads = {
    ...albumTracks[1],
    id: "82",
    title: "Roads",
    artist: "Portishead",
  };

  async function control(overrides: Partial<RemotePlayer> = {}) {
    const track = queueTrackToPlayerTrack(
      {
        ...roads,
        streamPath: "/library/stream/30/82",
      } as unknown as LibraryQueueTrack,
      null,
    );
    await act(async () =>
      publishRemotePlayer({
        device: {
          clientId: "client-web",
          writerId: "Aurral web 1a2b3c4d",
          name: "Chrome on Windows",
          kind: "web",
          canSetVolume: true,
          volume: 0.5,
          reconnecting: false,
        },
        track: track && { ...track, queueId: "q82" },
        playbackState: "playing",
        queue: {
          items: track ? [{ ...track, queueId: "q82" }] : [],
          currentId: "q82",
          album: null,
        },
        modes: { shuffle: false, repeat: "off" },
        autoplay: true,
        anchor: { position: 30, duration: 300, at: Date.now(), playing: true },
        ...overrides,
      }),
    );
  }

  afterEach(() => act(async () => publishRemotePlayer(null)));

  it("shows the player's song and names it as the output", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    const screen = await renderScreen();
    await control();

    expect(await screen.findByText("Roads")).toBeTruthy();
    const button = await screen.findByLabelText("Audio output");
    expect(button.props.accessibilityValue).toEqual({
      text: "Chrome on Windows",
    });
  });

  it("offers no sleep timer, which can't stop another device", async () => {
    const screen = await renderScreen();
    await control();

    expect(await screen.findByText("Roads")).toBeTruthy();
    expect(screen.queryByLabelText("End of Song")).toBeNull();
  });

  it("offers to bring the music here or to stop controlling, but no Cast", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    mockConnect = { devices: [webPlayer(), mac()], busyId: null };
    const screen = await renderScreen();
    await control();
    await fireEvent.press(await screen.findByLabelText("Audio output"));

    // Jest's window is tablet-sized on Android.
    expect(
      screen.getByText(/^Controlling from this (iPhone|phone|tablet)$/),
    ).toBeTruthy();
    expect(screen.getByText("Roads – Portishead")).toBeTruthy();
    expect(screen.getByLabelText("Volume")).toBeTruthy();
    // The output button and the card name it; it has no row of its own.
    expect(screen.getAllByText("Chrome on Windows")).toHaveLength(2);
    expect(screen.getByText("Aurral on Mac")).toBeTruthy();
    expect(screen.queryByText("Enable Google Cast")).toBeNull();
    expect(screen.queryByLabelText(/^Bluetooth & /)).toBeNull();

    await fireEvent.press(screen.getByText(/^This (iPhone|phone|tablet)$/));
    expect(mockPlayHere).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText("Stop Controlling"));
    expect(mockStopControlling).toHaveBeenCalledTimes(1);
  });

  it("names the format from the Library where the player's file type can't", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    mockGetCanonicalAlbumTracks.mockResolvedValue([
      {
        ...track("82", "Roads"),
        quality: "ALAC",
        streamFormat: "m4a",
        bitrateKbps: 1050,
      },
    ]);
    const screen = await renderScreen();
    const shown = queueTrackToPlayerTrack(
      {
        ...roads,
        streamPath: "/library/stream/30/82",
      } as unknown as LibraryQueueTrack,
      null,
    )!;
    // As the player shows a device's .m4a.
    await control({ track: { ...shown, audioFormat: null, queueId: "q82" } });

    expect(await screen.findByText("ALAC · 1050 kbps")).toBeTruthy();
    expect(mockGetCanonicalAlbumTracks).toHaveBeenCalledWith("30");
  });

  it("offers to bring a third player's music here when there's nothing to send there", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    mockConnect = {
      devices: [
        webPlayer(),
        webPlayer({
          clientId: "client-mac",
          writerId: "Aurral desktop 0f0f",
          name: "Aurral on Mac",
          kind: "desktop",
          isPlaying: false,
          trackTitle: "Roads",
        }),
      ],
      busyId: null,
    };
    const alert = jest.spyOn(Alert, "alert");
    const screen = await renderScreen();
    await control({
      track: null,
      playbackState: "stopped",
      queue: { items: [], currentId: null, album: null },
    });
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    await fireEvent.press(screen.getByText("Aurral on Mac"));

    // Jest's window is tablet-wide on Android.
    const phone = IS_ANDROID ? "this tablet" : "this iPhone";
    expect(alert).toHaveBeenCalledWith(
      "Control “Aurral on Mac”?",
      `It has “Roads” paused. Move Playback Here pauses it and plays its music on ${phone}.`,
      expect.any(Array),
      { cancelable: true },
    );
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.map((button) => button.text)).toEqual([
      "Cancel",
      "Move Playback Here",
      "Control Aurral on Mac",
    ]);
    buttons[1].onPress!();
    expect(mockMoveHere).toHaveBeenCalledWith("client-mac");
    alert.mockRestore();
  });

  it("keeps the way back when the player has nothing to play", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    const screen = await renderScreen();
    await control({
      track: null,
      playbackState: "stopped",
      queue: { items: [], currentId: null, album: null },
    });

    expect(
      await screen.findByText("Nothing is playing on Chrome on Windows."),
    ).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    expect(screen.getByText("Stop Controlling")).toBeTruthy();
  });
});

describe("NowPlayingScreen audio output", () => {
  const airPods = { kind: "headphones", name: "AirPods Pro" };

  afterEach(() => {
    jest.mocked(TrackPlayer.isAndroidAutoConnected).mockReturnValue(false);
  });

  it("names where the audio plays and offers the system's picker", async () => {
    mockOutput = airPods;
    const { findByLabelText } = await renderPlaying();

    const button = await findByLabelText("Audio output");
    expect(button.props.accessibilityValue).toEqual({ text: "AirPods Pro" });

    await fireEvent.press(button);
    const system = await findByLabelText(/^Bluetooth & /);
    // On iOS that's AirPlay's own button, which takes the tap itself.
    if (IS_ANDROID) {
      await fireEvent.press(system);
      expect(mockShowOutputPicker).toHaveBeenCalledTimes(1);
    }
  });

  it("follows the output when it changes", async () => {
    mockOutput = { kind: "phone", name: "iPhone" };
    const { findByLabelText } = await renderPlaying();
    const spoken = async () =>
      (await findByLabelText("Audio output")).props.accessibilityValue;
    expect(await spoken()).toEqual({ text: "iPhone" });

    await act(async () => mockOutputListener?.(airPods));

    expect(await spoken()).toEqual({ text: "AirPods Pro" });
  });

  if (IS_ANDROID) {
    it("says when the output switcher won't open", async () => {
      mockOutput = airPods;
      mockShowOutputPicker.mockResolvedValueOnce(false);
      const { findByLabelText } = await renderPlaying();

      await fireEvent.press(await findByLabelText("Audio output"));
      await act(async () => {
        await fireEvent.press(await findByLabelText(/^Bluetooth & /));
      });

      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Couldn't open the output switcher" }),
      );
    });

    it("shows Android Auto as the output while the car is connected", async () => {
      mockOutput = { kind: "phone", name: "This phone" };
      jest.mocked(TrackPlayer.isAndroidAutoConnected).mockReturnValue(true);
      const { findByText, queryByText } = await renderPlaying();

      expect(await findByText("Android Auto")).toBeTruthy();
      expect(queryByText("This phone")).toBeNull();
    });
  }
});

describe("NowPlayingScreen Google Cast", () => {
  const cast = jest.mocked(Cast);
  const kitchen = {
    id: "k",
    name: "Kitchen",
    kind: "speaker" as const,
    connected: false,
  };
  const office = { ...kitchen, id: "o", name: "Office", kind: "tv" as const };
  const castNetwork = jest.mocked(addCastListener);

  const report = (network: CastNetwork) =>
    act(async () => castNetwork.mock.lastCall![0](network));

  function castOn(device: string | null) {
    cast.isCasting.mockReturnValue(device !== null);
    cast.getCastDeviceName.mockReturnValue(device);
    return act(async () => castListener("connected", device));
  }

  beforeEach(async () => {
    await receivers.update(activeAccountId(), () => []);
    setPlaybackSettings({ googleCast: true });
  });
  afterEach(async () => {
    await castOn(null);
    await act(async () => setPlaybackSettings({ googleCast: false }));
  });

  async function openSheet() {
    mockOutput = { kind: "phone", name: "iPhone" };
    const screen = await renderPlaying();
    await report({ devices: [kitchen, office], volume: null });
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    return screen;
  }

  async function castToDen() {
    const response = { ok: true, text: async () => "" } as Awaited<
      ReturnType<typeof fetch>
    >;
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce(response);
    await act(async () => {
      expect(
        await connectDlna({
          name: "Den speaker",
          endpoint: "http://192.168.1.5:1400/transport",
          service: "urn:schemas-upnp-org:service:AVTransport:1",
        }),
      ).toBe(true);
    });
  }

  it("automatically finds DLNA receivers with Google Cast off", async () => {
    setPlaybackSettings({ googleCast: false });
    mockOutput = { kind: "phone", name: "Phone" };
    const { findByLabelText, getByText, findByText } = await renderPlaying();
    jest
      .mocked(IS_ANDROID ? discoverDlna : discoverWifiDlna)
      .mockResolvedValueOnce(["http://192.168.1.5:1400/device.xml"]);
    jest.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      text: async () =>
        "<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Den speaker</friendlyName><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/transport</controlURL></service></serviceList></device></root>",
    } as Awaited<ReturnType<typeof fetch>>);
    expect(discoverWifiDlna).not.toHaveBeenCalled();
    expect(discoverBonjour).not.toHaveBeenCalled();
    await fireEvent.press(await findByLabelText("Audio output"));
    expect(discoverBonjour).toHaveBeenCalledTimes(1);
    if (!IS_ANDROID) {
      expect(discoverWifiDlna).toHaveBeenCalledWith();
      expect(discoverDlna).not.toHaveBeenCalled();
    }
    expect(await findByText("Den speaker")).toBeTruthy();
    expect(getByText("192.168.1.5:1400")).toBeTruthy();
    expect(cast.configure).not.toHaveBeenCalled();

    await castToDen();
    await fireEvent.press(getByText(/^This /));
    expect(await findByText("192.168.1.5:1400")).toBeTruthy();
    expect(IS_ANDROID ? discoverDlna : discoverWifiDlna).toHaveBeenCalledTimes(
      1,
    );
    jest.mocked(fetch).mockReset();
  });

  it("restores WiiM under DLNA without scanning, verifies it and connects in one tap", async () => {
    mockOutput = { kind: "phone", name: "Phone" };
    const screen = await renderPlaying();
    const location = "http://192.168.1.25:49152/description.xml";
    const xml =
      "<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>WiiM</friendlyName><UDN>uuid:music</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/transport</controlURL></service></serviceList></device></root>";
    const description = { ok: true, text: async () => xml } as Awaited<
      ReturnType<typeof fetch>
    >;
    jest
      .mocked(IS_ANDROID ? discoverDlna : discoverWifiDlna)
      .mockResolvedValueOnce([location]);
    jest.mocked(fetch).mockResolvedValueOnce(description);
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    expect(await screen.findByText("WiiM")).toBeTruthy();
    expect(screen.queryByLabelText("Looking for Cast devices")).toBeNull();
    expect(screen.getByText("DLNA")).toBeTruthy();
    expect(screen.queryByText("Google Cast")).toBeNull();
    await report({ devices: [kitchen], volume: null });
    expect(screen.getByText("Google Cast")).toBeTruthy();
    expect(screen.getByText("DLNA")).toBeTruthy();
    await report({ devices: [], volume: null });
    expect(screen.queryByText("Google Cast")).toBeNull();
    expect(screen.getByText("DLNA")).toBeTruthy();
    await screen.closePlayer();
    const stored = jest
      .mocked(AsyncStorage.setItem)
      .mock.calls.find(([key]) => key === RECEIVERS_KEY)?.[1];
    expect(stored).toContain("uuid:music");
    expect(stored).not.toContain("test-token");
    receivers.forget(activeAccountId());
    jest
      .mocked(AsyncStorage.getItem)
      .mockImplementation(async (key) =>
        key === RECEIVERS_KEY ? (stored ?? null) : null,
      );
    await screen.reopenPlayer();
    await fireEvent.press(await screen.findByLabelText("Audio output"));
    expect(await screen.findByText("WiiM")).toBeTruthy();
    expect(screen.queryByText("No devices found")).toBeNull();
    expect(discoverBonjour).toHaveBeenCalledTimes(1);
    const alert = jest.spyOn(Alert, "alert");
    try {
      jest
        .mocked(fetch)
        .mockClear()
        .mockResolvedValueOnce({
          ...description,
          text: async () => xml.replace("uuid:music", "uuid:different"),
        } as Awaited<ReturnType<typeof fetch>>);
      await fireEvent.press(screen.getByText("WiiM"));
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledWith(
        location,
        expect.objectContaining({ method: "GET" }),
      );
      expect(screen.getByText("Find Devices")).toBeTruthy();
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(description)
        .mockResolvedValue({ ok: true, text: async () => "" } as Awaited<
          ReturnType<typeof fetch>
        >);
      await fireEvent.press(screen.getByText("WiiM"));
      expect(await screen.findByText(/^This /)).toBeTruthy();
      expect(screen.queryByText("Find Devices")).toBeNull();
      expect(alert).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledWith(
        location,
        expect.objectContaining({ method: "GET" }),
      );
      await fireEvent.press(screen.getByText(/^This /));
      expect(await screen.findByText("Find Devices")).toBeTruthy();
      expect(discoverBonjour).toHaveBeenCalledTimes(1);
    } finally {
      alert.mockRestore();
      jest.mocked(AsyncStorage.getItem).mockReset();
      jest.mocked(fetch).mockReset();
    }
  });

  it("keeps the active DLNA receiver when returning to the phone and searches only on refresh", async () => {
    mockOutput = { kind: "phone", name: "Phone" };
    const { getByText, findByText, findByLabelText, queryByText } =
      await renderPlaying();
    await castToDen();
    await fireEvent.press(await findByLabelText("Audio output"));
    await fireEvent.press(getByText(/^This /));
    expect(await findByText("192.168.1.5:1400")).toBeTruthy();
    expect(getByText("Den speaker")).toBeTruthy();
    expect(queryByText("Finding Devices…")).toBeNull();
    expect(discoverWifiDlna).not.toHaveBeenCalled();
    expect(discoverDlna).not.toHaveBeenCalled();
    expect(discoverBonjour).not.toHaveBeenCalled();
    await fireEvent.press(getByText("Find Devices"));
    expect(discoverBonjour).toHaveBeenCalledTimes(1);
    expect(IS_ANDROID ? discoverDlna : discoverWifiDlna).toHaveBeenCalledTimes(
      1,
    );
    jest.mocked(fetch).mockReset();
  });

  if (!IS_ANDROID) {
    it("cancels the Wi-Fi search when closing the player", async () => {
      jest
        .mocked(discoverWifiDlna)
        .mockImplementationOnce(() => new Promise(() => {}));
      const { getByText, closePlayer } = await openSheet();
      expect(getByText("Finding Devices…")).toBeTruthy();
      await closePlayer();
      expect(stopWifiDlna).toHaveBeenCalled();
      expect(stopBonjour).toHaveBeenCalled();
    });
  }

  it("leaves Google's SDK alone until asked to find Cast devices", async () => {
    setPlaybackSettings({ googleCast: false });
    mockOutput = { kind: "phone", name: "iPhone" };
    const { findByLabelText, getByText, getByLabelText, queryByText } =
      await renderPlaying();
    await fireEvent.press(await findByLabelText("Audio output"));
    expect(cast.configure).not.toHaveBeenCalled();
    expect(queryByText("Add DLNA Device by IP or URL")).toBeNull();
    // On Android it starts the SDK too.
    expect(startCastWatch).not.toHaveBeenCalled();

    await act(async () => fireEvent.press(getByText("Enable Google Cast")));

    expect(cast.configure).toHaveBeenCalled();
    expect(startCastWatch).toHaveBeenCalledTimes(1);
    expect(queryByText("Enable Google Cast")).toBeNull();
    expect(getByLabelText("Looking for Cast devices")).toBeTruthy();
  });

  it("lists the Cast devices around, and says when one won't connect", async () => {
    const { getByText } = await openSheet();

    await act(async () => fireEvent.press(getByText("Kitchen")));

    expect(connectCastDevice).toHaveBeenCalledWith("k");
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't connect to Kitchen" }),
    );
  });

  it("says so when Cast devices can't be looked for", async () => {
    (startCastWatch as jest.Mock).mockRejectedValueOnce(
      new Error("Google Cast hasn't been started."),
    );
    mockOutput = { kind: "phone", name: "iPhone" };
    const { findByLabelText, findByText, queryByLabelText } =
      await renderPlaying();
    await fireEvent.press(await findByLabelText("Audio output"));

    expect(await findByText("Couldn't look for Cast devices")).toBeTruthy();
    expect(queryByLabelText("Looking for Cast devices")).toBeNull();
  });

  it("shows a skeleton until a device is found, or none was in time", async () => {
    const skeleton = "Looking for Cast devices";
    mockOutput = { kind: "phone", name: "iPhone" };
    const found = await renderPlaying();
    await fireEvent.press(await found.findByLabelText("Audio output"));
    expect(found.getByLabelText(skeleton)).toBeTruthy();
    await report({ devices: [kitchen], volume: null });
    expect(found.queryByLabelText(skeleton)).toBeNull();
    expect(found.getByText("Google Cast")).toBeTruthy();
    expect(found.queryByText("DLNA")).toBeNull();
    await found.unmount();

    jest.useFakeTimers();
    try {
      const none = await renderPlaying();
      await fireEvent.press(await none.findByLabelText("Audio output"));
      expect(none.getByLabelText(skeleton)).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(none.queryByLabelText(skeleton)).toBeNull();
      expect(none.getByText("No devices found")).toBeTruthy();
      expect(none.queryByText("Google Cast")).toBeNull();
      expect(none.queryByText("DLNA")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("offers the phone, the volume and the other devices while one plays", async () => {
    const { getByText, getByLabelText, queryByLabelText } = await openSheet();
    const system = /^Bluetooth & /;
    expect(queryByLabelText(system)).toBeTruthy();

    await castOn("Kitchen");
    await report({
      devices: [{ ...kitchen, connected: true }, office],
      volume: 0.4,
    });

    expect(getByLabelText("Audio output").props.accessibilityValue).toEqual({
      text: "Kitchen",
    });
    expect(getByText("Office")).toBeTruthy();
    await fireEvent(getByLabelText("Volume"), "slidingComplete", 0.6);
    expect(setCastVolume).toHaveBeenCalledWith(0.6);
    // They move only the phone's own audio.
    expect(queryByLabelText(system)).toBeNull();

    await fireEvent.press(getByText(/^This /));
    expect(cast.endCastSession).toHaveBeenCalledTimes(1);
  });

  describe("through the in-app Tailscale or a client certificate", () => {
    const relays = () => getPlaybackSettings().castRelayDevices;

    beforeEach(() => setBaseUrl("http://127.0.0.1:47862"));
    afterEach(async () => {
      relayModule.canRelayToCast = false;
      await act(async () => setPlaybackSettings({ castRelayDevices: [] }));
    });

    it("says why there's no Cast on a phone that can't relay", async () => {
      mockOutput = { kind: "phone", name: "iPhone" };
      const { findByLabelText, getByText, queryByText } = await renderPlaying();

      await fireEvent.press(await findByLabelText("Audio output"));

      expect(
        getByText(
          "Cast devices can’t reach Aurral through Tailscale or a client certificate, so Cast isn’t available on this connection.",
        ),
      ).toBeTruthy();
      expect(queryByText("Enable Google Cast")).toBeNull();
      expect(startCastWatch).not.toHaveBeenCalled();
    });

    it("asks once before relaying to a device, and remembers the answer", async () => {
      relayModule.canRelayToCast = true;
      const alert = jest.spyOn(Alert, "alert");
      const answer = (text: string) =>
        alert.mockImplementationOnce((_title, _message, buttons) => {
          buttons?.find((button) => button.text === text)?.onPress?.();
        });
      const { getByText } = await openSheet();

      answer("Cancel");
      await act(async () => fireEvent.press(getByText("Kitchen")));
      expect(alert).toHaveBeenLastCalledWith(
        "Relay to “Kitchen”?",
        expect.stringContaining("uses more battery"),
        expect.anything(),
      );
      expect(connectCastDevice).not.toHaveBeenCalled();
      expect(relays()).toEqual([]);

      answer("Relay");
      await act(async () => fireEvent.press(getByText("Kitchen")));
      expect(connectCastDevice).toHaveBeenCalledWith("k");
      expect(relays()).toEqual(["k"]);

      await act(async () => fireEvent.press(getByText("Kitchen")));
      expect(alert).toHaveBeenCalledTimes(2);
      expect(connectCastDevice).toHaveBeenCalledTimes(2);
    });

    it("turns the relay on and off from a device's menu, and the playing one's", async () => {
      relayModule.canRelayToCast = true;
      const { getByLabelText } = await openSheet();
      const relaySwitch = (device: string) =>
        getByLabelText(`Relay Through This Phone (More for ${device})`);

      await fireEvent.press(relaySwitch("Office"));
      expect(relays()).toEqual(["o"]);
      await fireEvent.press(relaySwitch("Office"));
      expect(relays()).toEqual([]);

      await castOn("Kitchen");
      await report({
        devices: [{ ...kitchen, connected: true }, office],
        volume: null,
      });
      await fireEvent.press(relaySwitch("Kitchen"));
      expect(relays()).toEqual(["k"]);
    });
  });
});

describe("NowPlayingScreen Library details", () => {
  // As the server's play queue and radio send it: no identity key, no bitrate.
  const roads: LibraryQueueTrack = {
    id: "82",
    title: "Roads",
    artist: "Portishead",
    album: "Dummy",
    streamPath: "/library/stream/30/82",
    streamFormat: "flac",
    quality: "FLAC",
    durationMs: 302_000,
    artistMbid: "mb-portishead",
    albumMbid: "mb-dummy",
    trackMbid: null,
    libraryTrackId: 82,
    libraryAlbumId: 30,
    libraryArtistId: 5,
    artworkUrl: "/library/artwork/30",
    artworkSource: "album",
  };

  it("reads a queued Library track's favorite and bitrate from its album", async () => {
    mockGetCanonicalAlbumTracks.mockResolvedValue([
      {
        ...track("82", "Roads"),
        identityKey: "recording:roads",
        bitrateKbps: 1411,
      },
    ]);
    const { findByLabelText, findByText } = await renderScreen();
    const item = queueTrackToPlayerTrack(roads, null)!;
    await act(() => playQueueFrom([item], item.id, album));

    expect(await findByLabelText("Add Roads to favorites")).toBeTruthy();
    expect(await findByText("FLAC · 1411 kbps")).toBeTruthy();
    expect(mockGetCanonicalAlbumTracks).toHaveBeenCalledWith("30");
  });
});

describe("NowPlayingScreen sleep timer", () => {
  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date(2026, 0, 5, 23, 12),
      doNotFake: ["setImmediate", "queueMicrotask", "nextTick"],
    }),
  );
  afterEach(async () => {
    await act(async () => engine.sleepTimerEnd());
    jest.useRealTimers();
  });

  const pass = (minutes: number) =>
    act(async () => {
      jest.advanceTimersByTime(minutes * 60_000);
    });

  it("counts down on the player once a time is picked, and can add to it", async () => {
    const screen = await renderPlaying();
    expect(screen.queryByLabelText(/^Sleep timer/)).toBeNull();

    await fireEvent.press(screen.getByLabelText("30 Minutes"));
    expect(screen.getByText("30 min")).toBeTruthy();
    expect(screen.getByText(/^Stops at 11:42/)).toBeTruthy();

    await pass(6);
    expect(screen.getByLabelText("Sleep timer, 24 minutes left")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Add 5 Minutes"));
    expect(screen.getByText("29 min")).toBeTruthy();
    expect(screen.getByText(/^Stops at 11:47/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Turn Off"));
    expect(screen.queryByLabelText(/^Sleep timer/)).toBeNull();
    expect(player.clearSleepTimer).toHaveBeenCalled();
  });

  it("names the song or album it stops after, and goes once it has", async () => {
    const screen = await renderPlaying();

    await fireEvent.press(screen.getByLabelText("End of Song"));
    expect(screen.getByLabelText("Sleep timer, End of Song")).toBeTruthy();
    expect(
      screen.getByText("Stops after “Everything In Its Right Place”"),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Add 5 Minutes")).toBeNull();

    await fireEvent.press(screen.getByLabelText("End of Album"));
    expect(screen.getByText("Stops after “Kid A”")).toBeTruthy();

    await act(async () => engine.sleepTimerEnd());
    expect(screen.queryByLabelText(/^Sleep timer/)).toBeNull();
  });

  it("starts a custom time, showing when it stops", async () => {
    const screen = await renderPlaying();
    await fireEvent.press(screen.getByLabelText("Custom…"));
    expect(await screen.findByText("1 hr 30 min")).toBeTruthy();

    await fireEvent(
      screen.getByLabelText(/^Time until the music stops/),
      "valueChange",
      79.9999998,
    );
    expect(screen.getByText("1 hr 20 min")).toBeTruthy();
    expect(screen.getByText(/^Stops at 12:32/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Start"));

    expect(player.sleepAfter).toHaveBeenCalledWith(80 * 60, 10);
    expect(screen.queryByText("Custom Timer")).toBeNull();
    expect(screen.getByText("80 min")).toBeTruthy();
  });
});
